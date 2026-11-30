import { useCallback, useEffect, useRef, useState } from 'react';
import type { Analysis } from '../shared/schema';
import { ApiError } from './api/client';
import { ErrorPanel } from './components/ErrorPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { DocumentIcon } from './components/icons';
import { ProgressPanel } from './components/ProgressPanel';
import { ResultView } from './components/ResultView';
import { UploadZone } from './components/UploadZone';
import { validateFileMeta } from './lib/files';
import {
  addEntry,
  loadHistory,
  saveHistory,
  type HistoryEntry,
} from './lib/history';
import { analyzePdf, type PipelineResult, type Progress } from './lib/pipeline';
import { PdfReadError } from './lib/pdf';

type ViewState =
  | { status: 'idle' }
  | { status: 'loading'; progress: Progress; fileName: string }
  | { status: 'error'; message: string; retryable: boolean }
  | { status: 'done'; analysis: Analysis; details: PipelineResult | null };

function describeError(error: unknown): {
  message: string;
  retryable: boolean;
} {
  if (error instanceof PdfReadError) {
    return { message: error.message, retryable: error.kind === 'unreadable' };
  }
  if (error instanceof ApiError) {
    return { message: error.message, retryable: error.retryable };
  }
  return {
    message: 'Wystąpił nieoczekiwany błąd. Spróbuj ponownie.',
    retryable: true,
  };
}

export function App() {
  const [view, setView] = useState<ViewState>({ status: 'idle' });
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const lastFile = useRef<File | null>(null);
  const runId = useRef(0);
  const mainRef = useRef<HTMLElement>(null);
  const shownStatus = useRef(view.status);

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  useEffect(() => {
    if (shownStatus.current === view.status) return;
    shownStatus.current = view.status;
    // The old view is gone; move focus into the new one so keyboard and screen-reader users are not left on <body>.
    mainRef.current
      ?.querySelector<HTMLElement>(view.status === 'idle' ? '.dropzone' : 'h2')
      ?.focus();
  }, [view.status]);

  const run = useCallback(async (file: File) => {
    lastFile.current = file;
    runId.current += 1;
    const current = runId.current;
    setView({
      status: 'loading',
      fileName: file.name,
      progress: { step: 'reading', message: 'Odczyt pliku…', fraction: null },
    });
    try {
      const result = await analyzePdf(file, (progress) => {
        if (runId.current !== current) return;
        setView({ status: 'loading', fileName: file.name, progress });
      });
      if (runId.current !== current) return;
      setHistory((entries) => addEntry(entries, result.analysis, new Date()));
      setView({ status: 'done', analysis: result.analysis, details: result });
    } catch (error) {
      if (runId.current !== current) return;
      setView({ status: 'error', ...describeError(error) });
    }
  }, []);

  const handleFile = useCallback(
    (file: File) => {
      const check = validateFileMeta(file);
      if (!check.ok) {
        lastFile.current = null;
        runId.current += 1;
        setView({ status: 'error', message: check.message, retryable: false });
        return;
      }
      void run(file);
    },
    [run],
  );

  const reset = useCallback(() => {
    runId.current += 1;
    lastFile.current = null;
    setView({ status: 'idle' });
  }, []);

  const retry = useCallback(() => {
    if (lastFile.current !== null) void run(lastFile.current);
    else reset();
  }, [reset, run]);

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <DocumentIcon size={20} />
          </span>
          <h1>PDF Insight</h1>
        </div>
      </header>

      <main className="app-main" id="main" ref={mainRef}>
        {view.status === 'idle' && (
          <>
            <p className="tagline">
              Wgraj PDF i zobacz podsumowanie oraz dane w formacie JSON.
            </p>
            <UploadZone onFile={handleFile} />
            <HistoryPanel
              entries={history}
              onOpen={(entry) => {
                setView({
                  status: 'done',
                  analysis: entry.analysis,
                  details: null,
                });
              }}
              onRemove={(id) => {
                setHistory((entries) =>
                  entries.filter((entry) => entry.id !== id),
                );
              }}
              onClear={() => {
                setHistory([]);
              }}
            />
          </>
        )}
        {view.status === 'loading' && (
          <ProgressPanel
            fileName={view.fileName}
            progress={view.progress}
            onCancel={reset}
          />
        )}
        {view.status === 'error' && (
          <ErrorPanel
            message={view.message}
            onRetry={view.retryable ? retry : null}
            onReset={reset}
          />
        )}
        {view.status === 'done' && (
          <ResultView
            analysis={view.analysis}
            details={view.details}
            onReset={reset}
          />
        )}
      </main>

      <footer className="app-footer">
        <p>
          Treść pliku jest wysyłana do zewnętrznego modelu AI (OpenRouter,
          darmowe modele) w celu analizy. Nie przesyłaj dokumentów, których nie
          możesz udostępniać. Tekst ze skanów jest rozpoznawany lokalnie w
          przeglądarce.
        </p>
        <p className="made-by">
          Zbudowane przez <strong>SyncGrowth</strong>
        </p>
      </footer>
    </div>
  );
}
