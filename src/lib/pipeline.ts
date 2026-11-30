import { LIMITS } from '../../shared/api';
import { neutralizeInstructions } from '../../shared/injection';
import {
  analysisSchema,
  type Analysis,
  type AmountEntry,
  type DateEntry,
  type ModelOutput,
} from '../../shared/schema';
import { analyzeText, mergePartials } from '../api/client';
import { maskPii, restoreDeep } from '../../shared/pii';
import { splitIntoChunks } from './chunk';
import { droppedAmountsWarning } from './format';
import { hasPdfSignature } from './files';
import { groundAmounts } from './grounding';
import { extractAllPages, openPdf, PdfReadError, type HiddenSpan } from './pdf';
import { needsOcr } from './hidden';

export type Step = 'reading' | 'ocr' | 'analysis' | 'merge';

export interface Progress {
  step: Step;
  message: string;
  fraction: number | null;
}

export interface PipelineResult {
  analysis: Analysis;
  warnings: string[];
  hiddenSpans: HiddenSpan[];
  suspiciousLines: string[];
}

const CHUNK_CONCURRENCY = 2;
const KEYWORD_LIMIT = 15;

interface MergedLists {
  amounts: AmountEntry[];
  dates: DateEntry[];
  entities: { organizations: string[]; people: string[] };
  keywords: string[];
}

function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const id = key(item);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(item);
  }
  return result;
}

function mergeLists(partials: readonly ModelOutput[]): MergedLists {
  const amounts: AmountEntry[] = uniqueBy(
    partials.flatMap((partial) => partial.amounts),
    (item) =>
      `${String(item.value)}|${item.currency}|${item.context.toLowerCase()}`,
  );
  const dates: DateEntry[] = uniqueBy(
    partials.flatMap((partial) => partial.dates),
    (item) => `${item.date}|${item.context.toLowerCase()}`,
  );
  const lower = (value: string) => value.toLowerCase();
  return {
    amounts,
    dates,
    entities: {
      organizations: uniqueBy(
        partials.flatMap((partial) => partial.entities.organizations),
        lower,
      ),
      people: uniqueBy(
        partials.flatMap((partial) => partial.entities.people),
        lower,
      ),
    },
    keywords: uniqueBy(
      partials.flatMap((partial) => partial.keywords),
      lower,
    ).slice(0, KEYWORD_LIMIT),
  };
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        const item = items[index] as T;
        results[index] = await task(item, index);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

export async function analyzePdf(
  file: File,
  onProgress: (progress: Progress) => void,
): Promise<PipelineResult> {
  const warnings: string[] = [];
  onProgress({
    step: 'reading',
    message: 'Odczyt tekstu z PDF…',
    fraction: 0,
  });
  if (!(await hasPdfSignature(file))) {
    throw new PdfReadError(
      'invalid',
      'Ten plik nie jest prawidłowym dokumentem PDF.',
    );
  }
  const pdf = await openPdf(await file.arrayBuffer());
  const pageCount = pdf.numPages;
  const pages = await extractAllPages(pdf, (current, total) => {
    onProgress({
      step: 'reading',
      message: `Odczyt tekstu: strona ${String(current)} z ${String(total)}`,
      fraction: current / total,
    });
  });

  const hiddenSpans = pages.flatMap((page) => page.hidden);
  const suspiciousLines: string[] = [];
  const ocrPages: number[] = [];

  const scanned = pages.filter((page) => needsOcr(page.text));
  if (scanned.length > 0) {
    onProgress({
      step: 'ocr',
      message: `Rozpoznawanie tekstu (OCR) na skanowanych stronach: ${scanned
        .map((page) => String(page.pageNumber))
        .join(', ')}…`,
      fraction: null,
    });
    try {
      const { startOcr } = await import('./ocr');
      const session = await startOcr(pdf, (fraction) => {
        onProgress({
          step: 'ocr',
          message: 'Rozpoznawanie tekstu (OCR)…',
          fraction,
        });
      });
      try {
        for (const page of scanned) {
          const recognized = await session.recognize(page.pageNumber);
          if (recognized.length > 0) {
            page.text = recognized;
            ocrPages.push(page.pageNumber);
          }
        }
      } finally {
        await session.close();
      }
    } catch {
      warnings.push(
        `Nie udało się wykonać OCR dla stron: ${scanned
          .map((page) => String(page.pageNumber))
          .join(', ')}. Ich treść nie została uwzględniona.`,
      );
    }
  }
  // Text and OCR are done; release the parsed document and its pdf.js worker.
  void pdf.loadingTask.destroy();

  const assembled = pages
    .map((page) => {
      const neutral = neutralizeInstructions(page.text);
      suspiciousLines.push(...neutral.removed);
      return neutral.text.trim().length > 0
        ? `[[Strona ${String(page.pageNumber)}]]\n${neutral.text.trim()}`
        : '';
    })
    .filter((block) => block.length > 0)
    .join('\n\n');

  if (assembled.replace(/\[\[Strona \d+\]\]/g, '').trim().length === 0) {
    throw new PdfReadError(
      'unreadable',
      'Nie znaleziono tekstu w tym pliku. Jeśli to skan, OCR mógł się nie powieść.',
    );
  }

  let text = assembled;
  if (text.length > LIMITS.maxTotalChars) {
    text = text.slice(0, LIMITS.maxTotalChars);
    warnings.push(
      'Dokument jest bardzo długi: analizie podlega tylko jego początkowa część.',
    );
  }
  const masked = maskPii(text, 'reversible');
  const modelText = masked.text;

  let analysisPart: {
    document: ModelOutput['document'];
    summary: string;
    keyPoints: string[];
    lists: MergedLists;
  };

  if (modelText.length <= LIMITS.singleRequestChars) {
    onProgress({
      step: 'analysis',
      message: 'Analiza AI… zwykle kilka do kilkunastu sekund',
      fraction: null,
    });
    const single = await analyzeText('single', pageCount, modelText);
    analysisPart = {
      document: single.document,
      summary: single.summary,
      keyPoints: single.keyPoints,
      lists: mergeLists([single]),
    };
  } else {
    const chunks = splitIntoChunks(modelText, LIMITS.chunkChars);
    let done = 0;
    onProgress({
      step: 'analysis',
      message: `Analiza AI: fragment 0 z ${String(chunks.length)}`,
      fraction: 0,
    });
    const partials = await runWithConcurrency(
      chunks,
      CHUNK_CONCURRENCY,
      async (chunk, index) => {
        const result = await analyzeText(
          'chunk',
          pageCount,
          chunk,
          index,
          chunks.length,
        );
        done += 1;
        onProgress({
          step: 'analysis',
          message: `Analiza AI: fragment ${String(done)} z ${String(chunks.length)}`,
          fraction: done / chunks.length,
        });
        return result;
      },
    );
    onProgress({
      step: 'merge',
      message: 'Łączenie wyników…',
      fraction: null,
    });
    const merged =
      partials.length > 1
        ? await mergePartials(pageCount, partials)
        : (partials[0] as ModelOutput);
    analysisPart = {
      document: merged.document,
      summary: merged.summary,
      keyPoints: merged.keyPoints,
      lists: mergeLists(partials),
    };
  }
  analysisPart = restoreDeep(analysisPart, masked.mapping);

  const grounded = groundAmounts(analysisPart.lists.amounts, text);
  if (grounded.dropped.length > 0) {
    warnings.push(droppedAmountsWarning(grounded.dropped.length));
  }

  const candidate = {
    document: {
      fileName: file.name,
      pages: pageCount,
      ...analysisPart.document,
    },
    summary: analysisPart.summary,
    keyPoints: analysisPart.keyPoints,
    entities: analysisPart.lists.entities,
    amounts: grounded.amounts,
    dates: analysisPart.lists.dates,
    keywords: analysisPart.lists.keywords,
    security: {
      hiddenTextRemoved: hiddenSpans.length,
      suspiciousLinesRemoved: suspiciousLines.length,
      piiMasked: masked.total,
      ocrPages,
    },
  };
  const parsed = analysisSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new PdfReadError(
      'unreadable',
      'Wynik analizy nie przeszedł walidacji schematu. Spróbuj ponownie.',
    );
  }
  return {
    analysis: parsed.data,
    warnings,
    hiddenSpans,
    suspiciousLines,
  };
}
