import type { SecurityReport } from '../../shared/schema';
import type { PipelineResult } from '../lib/pipeline';
import { LockIcon, ScanIcon, ShieldIcon } from './icons';
import { Notice } from './Notice';

interface Props {
  security: SecurityReport | undefined;
  details: PipelineResult | null;
}

interface RemovedGroup {
  key: string;
  label: string;
  text: string;
}

function groupHiddenSpans(
  spans: PipelineResult['hiddenSpans'],
): RemovedGroup[] {
  const groups = new Map<string, RemovedGroup>();
  for (const span of spans) {
    const key = `${String(span.page)}-${String(span.fontSizePt)}`;
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, {
        key,
        label: `str. ${String(span.page)}, ${String(span.fontSizePt)} pt`,
        text: span.text,
      });
    } else {
      existing.text = `${existing.text} ${span.text}`;
    }
  }
  return [...groups.values()];
}

export function SecurityBanner({ security, details }: Props) {
  if (security === undefined) return null;
  const flagged =
    security.hiddenTextRemoved > 0 || security.suspiciousLinesRemoved > 0;
  const removedCount =
    security.hiddenTextRemoved + security.suspiciousLinesRemoved;
  return (
    <>
      {flagged && (
        <Notice
          tone="danger"
          role="alert"
          icon={<ShieldIcon />}
          title="Wykryto ukrytą lub podejrzaną treść w dokumencie."
        >
          <p>
            Dokument zawiera fragmenty, które wyglądają na próbę sterowania
            modelem AI (prompt injection). Zostały usunięte przed analizą i nie
            wpłynęły na wynik.
          </p>
          <ul className="stats">
            {security.hiddenTextRemoved > 0 && (
              <li>
                <strong>{security.hiddenTextRemoved}</strong>
                <span>Ukryty tekst (biały, bardzo mały lub poza stroną)</span>
              </li>
            )}
            {security.suspiciousLinesRemoved > 0 && (
              <li>
                <strong>{security.suspiciousLinesRemoved}</strong>
                <span>Zdania przypominające polecenia dla AI</span>
              </li>
            )}
          </ul>
          {details !== null && (
            <details className="disclosure">
              <summary>Pokaż usunięte fragmenty ({removedCount})</summary>
              <ul className="removed">
                {groupHiddenSpans(details.hiddenSpans).map((group) => (
                  <li key={group.key}>
                    <span className="removed-label">{group.label}</span>
                    <q>{group.text}</q>
                  </li>
                ))}
                {details.suspiciousLines.map((line) => (
                  <li key={line}>
                    <span className="removed-label">zdanie-polecenie</span>
                    <q>{line}</q>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Notice>
      )}
      {security.piiMasked > 0 && (
        <Notice tone="info" role="status" icon={<LockIcon />}>
          <p>
            Przed wysłaniem do modelu AI zamaskowano {security.piiMasked} danych
            osobowych (imiona i nazwiska, e-mail, telefon, PESEL, NIP, IBAN).
            Wartości zostały przywrócone w wyniku lokalnie, w Twojej
            przeglądarce.
          </p>
        </Notice>
      )}
      {security.ocrPages.length > 0 && (
        <Notice tone="info" role="status" icon={<ScanIcon />}>
          <p>
            Strony rozpoznane przez OCR (skan bez warstwy tekstowej):{' '}
            {security.ocrPages.join(', ')}. Wartości z OCR mogą zawierać błędy
            rozpoznania.
          </p>
        </Notice>
      )}
    </>
  );
}
