import type { Progress, Step } from '../lib/pipeline';

interface Props {
  fileName: string;
  progress: Progress;
  onCancel: () => void;
}

const STEPS: { id: Step; label: string }[] = [
  { id: 'reading', label: 'Odczyt tekstu' },
  { id: 'ocr', label: 'OCR skanów' },
  { id: 'analysis', label: 'Analiza AI' },
  { id: 'merge', label: 'Łączenie wyników' },
];

export function ProgressPanel({ fileName, progress, onCancel }: Props) {
  const activeIndex = STEPS.findIndex((step) => step.id === progress.step);
  return (
    <section className="panel" aria-live="polite" aria-busy="true">
      <h2>Analizuję: {fileName}</h2>
      <div className="spinner" role="status" aria-label="Trwa analiza" />
      <p className="progress-message">{progress.message}</p>
      {progress.fraction !== null && (
        <progress
          className="progress-bar"
          value={Math.round(progress.fraction * 100)}
          max={100}
          aria-label="Postęp"
        />
      )}
      <ol className="steps">
        {STEPS.map((step, index) => (
          <li
            key={step.id}
            className={
              index < activeIndex
                ? 'done'
                : index === activeIndex
                  ? 'active'
                  : undefined
            }
            aria-current={index === activeIndex ? 'step' : undefined}
          >
            {step.label}
          </li>
        ))}
      </ol>
      <button type="button" className="button" onClick={onCancel}>
        Anuluj
      </button>
    </section>
  );
}
