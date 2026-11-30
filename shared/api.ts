import { z } from 'zod';
import {
  mergeOutputSchema,
  modelOutputSchema,
  securityReportSchema,
} from './schema';

export const LIMITS = {
  maxFileBytes: 10 * 1024 * 1024,
  maxTextCharsPerRequest: 40_000,
  singleRequestChars: 28_000,
  chunkChars: 14_000,
  maxTotalChars: 150_000,
  maxPartials: 12,
  maxBodyBytes: 400_000,
} as const;

const baseRequest = z.object({
  fileName: z.string().trim().min(1).max(255),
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
    security: securityReportSchema.pick({ suspiciousLinesRemoved: true }),
  }),
  z.object({
    ok: z.literal(false),
    error: z.object({ code: z.string(), message: z.string() }),
  }),
]);

export { mergeOutputSchema, modelOutputSchema };
