import type { HistoryEntry } from '../lib/history';

interface Props {
  entries: readonly HistoryEntry[];
  onOpen: (entry: HistoryEntry) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

const formatter = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'short',
  timeStyle: 'short',
});

export function HistoryPanel({ entries, onOpen, onRemove, onClear }: Props) {
  if (entries.length === 0) {
    return (
      <section className="panel empty" aria-labelledby="history-title">
        <h2 id="history-title">Historia analiz</h2>
        <p className="muted">
          Brak zapisanych analiz. Wyniki zapisują się tylko w tej przeglądarce.
        </p>
      </section>
    );
  }
  return (
    <section className="panel" aria-labelledby="history-title">
      <div className="panel-head">
        <h2 id="history-title">Historia analiz</h2>
        <button type="button" className="button small" onClick={onClear}>
          Wyczyść historię
        </button>
      </div>
      <ul className="history-list">
        {entries.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className="history-open"
              onClick={() => {
                onOpen(entry);
              }}
            >
              <span className="history-name">
                {entry.analysis.document.title}
              </span>
              <span className="muted">
                {entry.analysis.document.fileName} ·{' '}
                {formatter.format(new Date(entry.createdAt))}
              </span>
            </button>
            <button
              type="button"
              className="button small"
              aria-label={`Usuń z historii: ${entry.analysis.document.fileName}`}
              onClick={() => {
                onRemove(entry.id);
              }}
            >
              Usuń
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
