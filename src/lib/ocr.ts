import { createWorker, type Worker } from 'tesseract.js';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import { renderPage } from './pdf';

const OCR_SCALE = 2.2;
export interface OcrSession {
  recognize: (pageNumber: number) => Promise<string>;
  close: () => Promise<void>;
}

export async function startOcr(
  pdf: PDFDocumentProxy,
  onProgress: (fraction: number) => void,
): Promise<OcrSession> {
  const worker: Worker = await createWorker(['pol', 'eng'], 1, {
    logger: (message) => {
      if (message.status === 'recognizing text') {
        onProgress(message.progress);
      }
    },
  });
  return {
    recognize: async (pageNumber) => {
      const page = await pdf.getPage(pageNumber);
      const canvas = await renderPage(page, OCR_SCALE);
      page.cleanup();
      const result = await worker.recognize(canvas);
      return result.data.text.trim();
    },
    close: async () => {
      await worker.terminate();
    },
  };
}
