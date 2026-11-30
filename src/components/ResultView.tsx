import { useState } from 'react';
import type { Analysis } from '../../shared/schema';
import { downloadJson } from '../lib/files';
import type { PipelineResult } from '../lib/pipeline';
import { WarningIcon } from './icons';
import { Notice } from './Notice';
import { SecurityBanner } from './SecurityBanner';

interface Props {
  analysis: Analysis;
  details: PipelineResult | null;
  onReset: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  faktura: 'Faktura',
  umowa: 'Umowa',
  oferta: 'Oferta',
  raport: 'Raport',
  inne: 'Inne',
};

function formatAmount(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('pl-PL', {
      style: 'currency',
      currency,
    }).format(value);
  } catch {
    return `${value.toLocaleString('pl-PL')} ${currency}`;
  }
}

export function ResultView({ analysis, details, onReset }: Props) {
  const [copied, setCopied] = useState(false);
  const json = JSON.stringify(analysis, null, 2);
  const { document: doc } = analysis;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="result">
      <div className="result-head">
        <div>
          <h2>{doc.title}</h2>
          <p className="result-file">{doc.fileName}</p>
          <ul className="meta">
            <li>{TYPE_LABELS[doc.type] ?? doc.type}</li>
            <li>{doc.pages} str.</li>
            <li>język: {doc.language}</li>
            {doc.date !== null && <li>data: {doc.date}</li>}
          </ul>
        </div>
        <div className="actions">
          <button
            type="button"
            className="button primary"
            onClick={() => {
              downloadJson(doc.fileName, analysis);
            }}
          >
            Pobierz JSON
          </button>
          <button type="button" className="button" onClick={onReset}>
            Nowy plik
          </button>
        </div>
      </div>

      <SecurityBanner security={analysis.security} details={details} />

      {details !== null &&
        details.warnings.map((warning) => (
          <Notice
            key={warning}
            tone="warn"
            role="status"
            icon={<WarningIcon />}
          >
            <p>{warning}</p>
          </Notice>
        ))}

      <section className="panel" aria-labelledby="summary-title">
        <h3 id="summary-title">Podsumowanie</h3>
        <p className="summary">{analysis.summary}</p>
      </section>

      <section className="panel" aria-labelledby="points-title">
        <h3 id="points-title">Kluczowe punkty</h3>
        <ul className="bullets">
          {analysis.keyPoints.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      <div className="grid-2">
        <section className="panel" aria-labelledby="orgs-title">
          <h3 id="orgs-title">Organizacje</h3>
          {analysis.entities.organizations.length === 0 ? (
            <p className="muted">Brak danych.</p>
          ) : (
            <ul className="bullets">
              {analysis.entities.organizations.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel" aria-labelledby="people-title">
          <h3 id="people-title">Osoby</h3>
          {analysis.entities.people.length === 0 ? (
            <p className="muted">Brak danych.</p>
          ) : (
            <ul className="bullets">
              {analysis.entities.people.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="amounts-title">
        <h3 id="amounts-title">Kwoty</h3>
        {analysis.amounts.length === 0 ? (
          <p className="muted">Brak danych.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Kwota</th>
                  <th scope="col">Kontekst</th>
                </tr>
              </thead>
              <tbody>
                {analysis.amounts.map((amount) => (
                  <tr
                    key={`${String(amount.value)}-${amount.currency}-${amount.context}`}
                  >
                    <td className="num">
                      {formatAmount(amount.value, amount.currency)}
                    </td>
                    <td>{amount.context}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="dates-title">
        <h3 id="dates-title">Daty</h3>
        {analysis.dates.length === 0 ? (
          <p className="muted">Brak danych.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Kontekst</th>
                </tr>
              </thead>
              <tbody>
                {analysis.dates.map((entry) => (
                  <tr key={`${entry.date}-${entry.context}`}>
                    <td className="num">{entry.date}</td>
                    <td>{entry.context}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="keywords-title">
        <h3 id="keywords-title">Słowa kluczowe</h3>
        {analysis.keywords.length === 0 ? (
          <p className="muted">Brak danych.</p>
        ) : (
          <ul className="chips">
            {analysis.keywords.map((word) => (
              <li key={word}>{word}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="json-title">
        <div className="panel-head">
          <h3 id="json-title">Podgląd JSON</h3>
          <button
            type="button"
            className="button small"
            onClick={() => void copy()}
          >
            {copied ? 'Skopiowano' : 'Kopiuj'}
          </button>
        </div>
        <pre className="json" tabIndex={0} aria-label="Wynik w formacie JSON">
          <code>{json}</code>
        </pre>
      </section>
    </div>
  );
}
