import { LIMITS } from '../../shared/api';

export type FileValidation = { ok: true } | { ok: false; message: string };

const PDF_MAGIC = '%PDF-';

export function validateFileMeta(file: {
  name: string;
  type: string;
  size: number;
}): FileValidation {
  const looksLikePdf =
    file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!looksLikePdf) {
    return { ok: false, message: 'Dozwolone są tylko pliki PDF.' };
  }
  if (file.size === 0) {
    return { ok: false, message: 'Plik jest pusty.' };
  }
  if (file.size > LIMITS.maxFileBytes) {
    return {
      ok: false,
      message: 'Plik jest za duży. Maksymalny rozmiar to 10 MB.',
    };
  }
  return { ok: true };
}

export async function hasPdfSignature(file: Blob): Promise<boolean> {
  const head = await file.slice(0, 1024).text();
  return head.includes(PDF_MAGIC);
}

export function downloadName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, '').replace(/[^\w.-]+/g, '_');
  return `${base || 'dokument'}.analiza.json`;
}

export function downloadJson(fileName: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = downloadName(fileName);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
