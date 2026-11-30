import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import type {
  PDFDocumentProxy,
  PDFPageProxy,
} from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  appendHiddenFragment,
  classifyHidden,
  luminanceRange,
  type HiddenFragment,
} from './hidden';

GlobalWorkerOptions.workerSrc = workerUrl;

const VISIBILITY_SCALE = 1.5;
const VISIBILITY_PAGE_LIMIT = 60;

type Matrix = readonly [number, number, number, number, number, number];

export type HiddenSpan = HiddenFragment;

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  hidden: HiddenSpan[];
}

export class PdfReadError extends Error {
  readonly kind: 'invalid' | 'password' | 'unreadable';

  constructor(kind: 'invalid' | 'password' | 'unreadable', message: string) {
    super(message);
    this.name = 'PdfReadError';
    this.kind = kind;
  }
}

function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function toMatrix(values: readonly number[]): Matrix {
  return [
    values[0] ?? 1,
    values[1] ?? 0,
    values[2] ?? 0,
    values[3] ?? 1,
    values[4] ?? 0,
    values[5] ?? 0,
  ];
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  try {
    return await getDocument({ data: new Uint8Array(data) }).promise;
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'PasswordException') {
      throw new PdfReadError(
        'password',
        'Plik jest zabezpieczony hasłem. Zdejmij zabezpieczenie i spróbuj ponownie.',
      );
    }
    if (name === 'InvalidPDFException' || name === 'FormatError') {
      throw new PdfReadError(
        'invalid',
        'Nie udało się odczytać pliku. Wygląda na uszkodzony lub nie jest dokumentem PDF.',
      );
    }
    throw new PdfReadError(
      'unreadable',
      'Nie udało się otworzyć pliku PDF. Spróbuj z innym plikiem.',
    );
  }
}

export function createPageCanvas(
  page: PDFPageProxy,
  scale: number,
): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) {
    throw new PdfReadError('unreadable', 'Przeglądarka nie obsługuje canvas.');
  }
  return { canvas, context };
}

export async function renderPage(
  page: PDFPageProxy,
  scale: number,
): Promise<HTMLCanvasElement> {
  const { canvas, context } = createPageCanvas(page, scale);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({
    canvas,
    canvasContext: context,
    viewport: page.getViewport({ scale }),
  }).promise;
  return canvas;
}

function sampleLuminance(
  context: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  const left = Math.max(0, Math.floor(x0));
  const top = Math.max(0, Math.floor(y0));
  const right = Math.min(context.canvas.width, Math.ceil(x1));
  const bottom = Math.min(context.canvas.height, Math.ceil(y1));
  if (right - left < 1 || bottom - top < 1) return null;
  const image = context.getImageData(left, top, right - left, bottom - top);
  return luminanceRange(image.data);
}

export async function extractPage(
  page: PDFPageProxy,
  pageNumber: number,
  measureVisibility: boolean,
): Promise<ExtractedPage> {
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: VISIBILITY_SCALE });
  const pageWidth = viewport.width;
  const pageHeight = viewport.height;
  let context: CanvasRenderingContext2D | null = null;
  if (measureVisibility) {
    context = (await renderPage(page, VISIBILITY_SCALE)).getContext('2d', {
      willReadFrequently: true,
    });
  }

  const hidden: HiddenSpan[] = [];
  let text = '';
  let previousEnd: { x: number; y: number; height: number } | null = null;
  let previousHiddenEnd: { x: number; height: number } | null = null;

  for (const item of content.items) {
    if (!('str' in item) || item.str.length === 0) continue;
    const matrix = multiply(
      toMatrix(viewport.transform),
      toMatrix(item.transform),
    );
    const heightPx = Math.hypot(matrix[2], matrix[3]);
    const widthPx = item.width * VISIBILITY_SCALE;
    const baselineY = matrix[5];
    const x = matrix[4];

    if (item.str.trim().length > 0) {
      const luminance =
        context === null
          ? null
          : sampleLuminance(
              context,
              x,
              baselineY - heightPx * 0.85,
              x + widthPx,
              baselineY + heightPx * 0.2,
            );
      const reason = classifyHidden(
        {
          x,
          baselineY,
          width: widthPx,
          heightPt: heightPx / VISIBILITY_SCALE,
          pageWidth,
          pageHeight,
        },
        luminance,
      );
      if (reason !== null) {
        const spaced =
          previousHiddenEnd !== null &&
          x - previousHiddenEnd.x >
            Math.max(previousHiddenEnd.height, heightPx, 1) * 0.15;
        appendHiddenFragment(
          hidden,
          {
            page: pageNumber,
            text: spaced ? ` ${item.str}` : item.str,
            reason,
            fontSizePt: Math.round((heightPx / VISIBILITY_SCALE) * 10) / 10,
          },
          previousHiddenEnd !== null,
        );
        previousHiddenEnd = { x: x + widthPx, height: heightPx };
        continue;
      }
      previousHiddenEnd = null;
    }

    if (previousEnd !== null) {
      const sameLine =
        Math.abs(baselineY - previousEnd.y) <
        Math.max(previousEnd.height, heightPx) * 0.5;
      if (!sameLine) {
        text += '\n';
      } else {
        const gap = x - previousEnd.x;
        const reference = Math.max(previousEnd.height, heightPx, 1);
        if (gap > reference * 2) text += ' | ';
        else if (gap > reference * 0.15) text += ' ';
      }
    }
    text += item.str;
    previousEnd = { x: x + widthPx, y: baselineY, height: heightPx };
    if (item.hasEOL) {
      text += '\n';
      previousEnd = null;
    }
  }

  for (const fragment of hidden) fragment.text = fragment.text.trim();
  return { pageNumber, text: text.replace(/[ \t]+\n/g, '\n').trim(), hidden };
}

export async function extractAllPages(
  pdf: PDFDocumentProxy,
  onPage: (pageNumber: number, total: number) => void,
): Promise<ExtractedPage[]> {
  const pages: ExtractedPage[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    onPage(number, pdf.numPages);
    const page = await pdf.getPage(number);
    pages.push(
      await extractPage(page, number, number <= VISIBILITY_PAGE_LIMIT),
    );
    page.cleanup();
  }
  return pages;
}
