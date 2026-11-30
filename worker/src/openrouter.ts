import { z } from 'zod';
import {
  ProviderError,
  type ChatMessage,
  type Completion,
  type LlmProvider,
} from './provider';

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const PER_MODEL_TIMEOUT_MS = 30_000;
const TOTAL_BUDGET_MS = 100_000;
const MAX_UPSTREAM_CALLS = 4;

const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable().optional() }),
      }),
    )
    .min(1),
});

export function onlyFreeModels(configured: string): string[] {
  return configured
    .split(',')
    .map((model) => model.trim())
    .filter((model) => model.endsWith(':free') || model === 'openrouter/free');
}

export class OpenRouterProvider implements LlmProvider {
  private readonly models: readonly string[];
  private readonly started = Date.now();
  private upstreamCalls = 0;

  constructor(
    private readonly apiKey: string,
    models: string,
    private readonly referer: string,
  ) {
    this.models = onlyFreeModels(models);
    if (this.models.length === 0) {
      throw new ProviderError('Brak skonfigurowanych darmowych modeli.', 500);
    }
  }

  async complete(
    messages: readonly ChatMessage[],
    excludeModels: readonly string[] = [],
  ): Promise<Completion> {
    let lastError = 'brak odpowiedzi';
    for (const model of this.models.filter(
      (candidate) => !excludeModels.includes(candidate),
    )) {
      const remaining = TOTAL_BUDGET_MS - (Date.now() - this.started);
      if (remaining < 5_000 || this.upstreamCalls >= MAX_UPSTREAM_CALLS) break;
      this.upstreamCalls += 1;
      try {
        const content = await this.call(
          model,
          messages,
          Math.min(PER_MODEL_TIMEOUT_MS, remaining),
        );
        return { content, model };
      } catch (error) {
        lastError = error instanceof Error ? error.message : 'nieznany błąd';
      }
    }
    throw new ProviderError(
      `Darmowe modele AI są chwilowo niedostępne lub przeciążone (${lastError}). Spróbuj ponownie za chwilę.`,
      503,
    );
  }

  private async call(
    model: string,
    messages: readonly ChatMessage[],
    timeoutMs: number,
  ): Promise<string> {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': this.referer,
        'X-Title': 'PDF Insight',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0,
        max_tokens: 2500,
        response_format: { type: 'json_object' },
        reasoning: { enabled: false },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`${model}: HTTP ${String(response.status)}`);
    }
    const parsed = completionSchema.safeParse(await response.json());
    const content = parsed.success
      ? parsed.data.choices[0]?.message.content
      : null;
    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new Error(`${model}: pusta odpowiedź`);
    }
    return content;
  }
}
