import type { SecurityReport } from '../../shared/schema';
import type { PipelineResult } from '../lib/pipeline';

interface Props {
  security: SecurityReport | undefined;
  details: PipelineResult | null;
}

export function SecurityBanner({ security, details }: Props) {
  if (security === undefined) return null;
  const flagged =
    security.hiddenTextRemoved > 0 || security.suspiciousLinesRemoved > 0;
  return (
    <>
      {flagged && (
        <section className="notice danger" role="alert">
          <strong>Wykryto ukrytą lub podejrzaną treść w dokumencie.</strong>
          <p>
            Dokument zawiera fragmenty, które wyglądają na próbę sterowania
            modelem AI (prompt injection). Zostały usunięte przed analizą i nie
            wpłynęły na wynik.
          </p>
          <ul>
            {security.hiddenTextRemoved > 0 && (
              <li>
                Ukryty tekst (biały, bardzo mały lub poza stroną):{' '}
                {security.hiddenTextRemoved}
              </li>
            )}
            {security.suspiciousLinesRemoved > 0 && (
              <li>
                Zdania przypominające polecenia dla AI:{' '}
                {security.suspiciousLinesRemoved}
              </li>
            )}
          </ul>
          {details !== null && (
            <details>
              <summary>Pokaż usunięte fragmenty</summary>
              <ul className="removed">
                {details.hiddenSpans.map((span) => (
                  <li key={`${String(span.page)}-${span.text}`}>
                    <span className="muted">
                      str. {span.page}, {span.fontSizePt} pt:
                    </span>{' '}
                    <q>{span.text}</q>
                  </li>
                ))}
                {details.suspiciousLines.map((line) => (
                  <li key={line}>
                    <q>{line}</q>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
      {security.piiMasked > 0 && (
        <p className="notice info" role="status">
          Przed wysłaniem do modelu AI zamaskowano {security.piiMasked} danych
          osobowych (imiona i nazwiska, e-mail, telefon, PESEL, NIP, IBAN).
          Wartości zostały przywrócone w wyniku lokalnie, w Twojej przeglądarce.
        </p>
      )}
      {security.ocrPages.length > 0 && (
        <p className="notice info" role="status">
          Strony rozpoznane przez OCR (skan bez warstwy tekstowej):{' '}
          {security.ocrPages.join(', ')}. Wartości z OCR mogą zawierać błędy
          rozpoznania.
        </p>
      )}
    </>
  );
}
