import { WarningIcon } from './icons';

interface Props {
  message: string;
  onRetry: (() => void) | null;
  onReset: () => void;
}

export function ErrorPanel({ message, onRetry, onReset }: Props) {
  return (
    <section className="panel error-panel" role="alert">
      <span className="error-icon">
        <WarningIcon size={26} />
      </span>
      <h2 tabIndex={-1}>Coś poszło nie tak</h2>
      <p>{message}</p>
      <div className="actions">
        {onRetry !== null && (
          <button type="button" className="button primary" onClick={onRetry}>
            Spróbuj ponownie
          </button>
        )}
        <button type="button" className="button" onClick={onReset}>
          Wybierz inny plik
        </button>
      </div>
    </section>
  );
}
