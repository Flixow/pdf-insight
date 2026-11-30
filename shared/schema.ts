import { z } from 'zod';

export const DOCUMENT_TYPES = [
  'faktura',
  'umowa',
  'oferta',
  'raport',
  'inne',
] as const;

const ABBREVIATIONS = new Set([
  'sp',
  'z',
  'o',
  's',
  'a',
  'ul',
  'nr',
  'r',
  'ok',
  'tj',
  'np',
  'm',
  'in',
  'art',
  'ust',
  'pkt',
  'zł',
  'tzw',
  'godz',
  'al',
  'pl',
  'ww',
  'wg',
  'dr',
  'inż',
  'mgr',
  'prof',
  'św',
  'ds',
  'tys',
  'mln',
  'mld',
  'dot',
  'tel',
  'lp',
  'zob',
  'por',
  'itd',
  'itp',
  'etc',
  'vs',
  'mr',
  'mrs',
  'inc',
  'ltd',
  'co',
]);

export function countSentences(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  let count = 1;
  const boundary = /([.!?…]+)(\s+)(?=[A-ZĄĆĘŁŃÓŚŹŻ0-9„"'(])/g;
  for (const match of trimmed.matchAll(boundary)) {
    const index = match.index;
    const before = trimmed.slice(0, index);
    const lastToken = before.split(/\s+/).pop() ?? '';
    const word = lastToken.replace(/^[^\p{L}]+/u, '').toLowerCase();
    const segments = word.split('.');
    const tail = segments[segments.length - 1] ?? '';
    const endsAbbreviation =
      match[1] === '.' &&
      (ABBREVIATIONS.has(tail) || (tail.length === 1 && segments.length > 1));
    if (!endsAbbreviation) count += 1;
  }
  return count;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, 'Data musi mieć format ISO 8601 (RRRR-MM-DD).');

export const documentMetaSchema = z.object({
  language: z.string().regex(/^[a-z]{2}$/, 'Język musi być kodem ISO 639-1.'),
  type: z.enum(DOCUMENT_TYPES),
  title: z.string().trim().min(1),
  date: isoDateSchema.nullable(),
});

export const documentSchema = documentMetaSchema.extend({
  fileName: z.string().min(1),
  pages: z.number().int().positive(),
});

export const summarySchema = z
  .string()
  .trim()
  .min(20)
  .max(1800)
  .refine((value) => {
    const sentences = countSentences(value);
    return sentences >= 3 && sentences <= 5;
  }, 'Podsumowanie musi mieć od 3 do 5 zdań.');

export const keyPointsSchema = z
  .array(z.string().trim().min(1))
  .min(3, 'Potrzebne są co najmniej 3 kluczowe punkty.')
  .max(7, 'Dozwolone jest najwyżej 7 kluczowych punktów.');

export const entitiesSchema = z.object({
  organizations: z.array(z.string().trim().min(1)),
  people: z.array(z.string().trim().min(1)),
});

export const amountSchema = z.object({
  value: z.number(),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Waluta musi być kodem ISO 4217.'),
  context: z.string().trim().min(1),
});

export const dateEntrySchema = z.object({
  date: isoDateSchema,
  context: z.string().trim().min(1),
});

export const securityReportSchema = z.object({
  hiddenTextRemoved: z.number().int().nonnegative(),
  suspiciousLinesRemoved: z.number().int().nonnegative(),
  piiMasked: z.number().int().nonnegative(),
  ocrPages: z.array(z.number().int().positive()),
});

export const modelOutputSchema = z.object({
  document: documentMetaSchema,
  summary: summarySchema,
  keyPoints: keyPointsSchema,
  entities: entitiesSchema,
  amounts: z.array(amountSchema),
  dates: z.array(dateEntrySchema),
  keywords: z.array(z.string().trim().min(1)),
});

export const analysisSchema = z.object({
  document: documentSchema,
  summary: summarySchema,
  keyPoints: keyPointsSchema,
  entities: entitiesSchema,
  amounts: z.array(amountSchema),
  dates: z.array(dateEntrySchema),
  keywords: z.array(z.string().trim().min(1)),
  security: securityReportSchema.optional(),
});

export const mergeOutputSchema = z.object({
  document: documentMetaSchema,
  summary: summarySchema,
  keyPoints: keyPointsSchema,
});

export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export type ModelOutput = z.infer<typeof modelOutputSchema>;
export type MergeOutput = z.infer<typeof mergeOutputSchema>;
export type Analysis = z.infer<typeof analysisSchema>;
export type AmountEntry = z.infer<typeof amountSchema>;
export type DateEntry = z.infer<typeof dateEntrySchema>;
export type SecurityReport = z.infer<typeof securityReportSchema>;

export function formatIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
}
