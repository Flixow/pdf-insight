import type { z } from 'zod';
import type { AnalyzeRequest } from '../../shared/api';
import { neutralizeInstructions } from '../../shared/injection';
import { maskPii } from '../../shared/pii';
import { extractJson, normalizeModelOutput } from '../../shared/normalize';
import {
  formatIssues,
  mergeOutputSchema,
  modelOutputSchema,
} from '../../shared/schema';
import {
  buildAnalysisMessages,
  buildMergeMessages,
  buildRepairMessages,
} from './prompt';
import { ProviderError, type ChatMessage, type LlmProvider } from './provider';

export interface AnalyzeOutcome {
  data: unknown;
  model: string;
  suspiciousLinesRemoved: number;
  piiRedacted: number;
}

// Brief, section 04: an invalid AI answer gets exactly one retry (on the next model), then an error.
const MAX_ATTEMPTS = 2;

function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

async function completeValidated<T>(
  provider: LlmProvider,
  messages: readonly ChatMessage[],
  schema: z.ZodType<T>,
): Promise<{ data: T; model: string }> {
  let conversation = messages;
  let problem = '';
  const failedModels: string[] = [];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const completion = await provider.complete(conversation, failedModels);
    try {
      const raw = normalizeModelOutput(extractJson(completion.content));
      const parsed = schema.safeParse(raw);
      if (parsed.success) {
        return { data: parsed.data, model: completion.model };
      }
      problem = formatIssues(parsed.error);
    } catch (error) {
      problem =
        error instanceof Error ? error.message : 'niepoprawny format JSON';
    }
    failedModels.push(completion.model);
    conversation = buildRepairMessages(messages, completion.content, problem);
  }
  throw new ProviderError(
    'Modele AI zwróciły niepoprawny wynik. Spróbuj ponownie.',
    502,
  );
}

export async function runAnalysis(
  request: AnalyzeRequest,
  provider: LlmProvider,
): Promise<AnalyzeOutcome> {
  const nonce = newNonce();
  if (request.mode === 'merge') {
    const messages = buildMergeMessages(request.partials, nonce);
    const result = await completeValidated(
      provider,
      messages,
      mergeOutputSchema,
    );
    return {
      data: result.data,
      model: result.model,
      suspiciousLinesRemoved: 0,
      piiRedacted: 0,
    };
  }
  const cleaned = neutralizeInstructions(request.text);
  const masked = maskPii(cleaned.text, 'redact');
  const part =
    request.mode === 'chunk' &&
    request.chunkIndex !== undefined &&
    request.chunkCount !== undefined
      ? { index: request.chunkIndex, count: request.chunkCount }
      : null;
  const messages = buildAnalysisMessages(
    request.pages,
    masked.text,
    nonce,
    part,
  );
  const result = await completeValidated(provider, messages, modelOutputSchema);
  return {
    data: result.data,
    model: result.model,
    suspiciousLinesRemoved: cleaned.removed.length,
    piiRedacted: masked.total,
  };
}
