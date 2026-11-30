import { z } from 'zod';
import {
  analyzeResponseSchema,
  mergeOutputSchema,
  modelOutputSchema,
  type AnalyzeRequest,
} from '../../shared/api';
import type { MergeOutput, ModelOutput } from '../../shared/schema';

const REQUEST_TIMEOUT_MS = 90_000;

export class ApiError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    this.name = 'ApiError';
    this.retryable = retryable;
  }
}

function apiBase(): string {
  const value: unknown = import.meta.env.VITE_API_URL;
  if (typeof value !== 'string' || value.length === 0) {
    throw new ApiError(
      'Brak konfiguracji adresu API (VITE_API_URL). Skontaktuj się z autorem aplikacji.',
      false,
    );
  }
  return value.replace(/\/+$/, '');
}

async function post(request: AnalyzeRequest): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${apiBase()}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('Analiza trwa zbyt długo. Spróbuj ponownie.');
    }
    throw new ApiError(
      'Nie można połączyć się z serwerem analizy. Sprawdź połączenie i spróbuj ponownie.',
    );
  } finally {
    clearTimeout(timer);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(
      `Serwer zwrócił nieprawidłową odpowiedź (${String(response.status)}).`,
    );
  }
  const parsed = analyzeResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError(
      `Serwer zwrócił nieprawidłową odpowiedź (${String(response.status)}).`,
    );
  }
  if (!parsed.data.ok) {
    throw new ApiError(
      parsed.data.error.message,
      response.status !== 400 && response.status !== 413,
    );
  }
  return parsed.data.data;
}

function parseData<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ApiError(
      'Odpowiedź modelu AI nie przeszła walidacji schematu. Spróbuj ponownie.',
    );
  }
  return result.data;
}

export async function analyzeText(
  mode: 'single' | 'chunk',
  fileName: string,
  pages: number,
  text: string,
  chunkIndex?: number,
  chunkCount?: number,
): Promise<ModelOutput> {
  const data = await post({
    mode,
    fileName,
    pages,
    text,
    ...(chunkIndex === undefined ? {} : { chunkIndex }),
    ...(chunkCount === undefined ? {} : { chunkCount }),
  });
  return parseData(modelOutputSchema, data);
}

export async function mergePartials(
  fileName: string,
  pages: number,
  partials: ModelOutput[],
): Promise<MergeOutput> {
  const data = await post({ mode: 'merge', fileName, pages, partials });
  return parseData(mergeOutputSchema, data);
}
