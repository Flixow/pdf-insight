import { z } from 'zod';
import { mergeOutputSchema, modelOutputSchema } from './schema';

export const LIMITS = {
  maxFileBytes: 10 * 1024 * 1024,
  maxTextCharsPerRequest: 40_000,
  singleRequestChars: 28_000,
  // As large as a single request: the longest document then needs at most ~8 requests, within the Worker's 10 per minute.
  chunkChars: 28_000,
  maxTotalChars: 150_000,
  maxPartials: 12,
  maxBodyBytes: 400_000,
} as const;

const baseRequest = z.object({
  pages: z.number().int().positive().max(2000),
});

export const analyzeRequestSchema = z.discriminatedUnion('mode', [
  baseRequest.extend({
    mode: z.enum(['single', 'chunk']),
    text: z.string().min(1).max(LIMITS.maxTextCharsPerRequest),
    chunkIndex: z.number().int().nonnegative().optional(),
    chunkCount: z.number().int().positive().optional(),
  }),
  baseRequest.extend({
    mode: z.literal('merge'),
    partials: z.array(modelOutputSchema).min(2).max(LIMITS.maxPartials),
  }),
]);

export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;

export const analyzeResponseSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    mode: z.enum(['single', 'chunk', 'merge']),
    data: z.unknown(),
    model: z.string(),
    security: z.object({
      suspiciousLinesRemoved: z.number().int().nonnegative(),
      piiRedacted: z.number().int().nonnegative(),
    }),
  }),
  z.object({
    ok: z.literal(false),
    error: z.object({ code: z.string(), message: z.string() }),
  }),
]);

export { mergeOutputSchema, modelOutputSchema };
