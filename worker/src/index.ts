import { analyzeRequestSchema, LIMITS } from '../../shared/api';
import { formatIssues } from '../../shared/schema';
import { runAnalysis } from './analyze';
import { OpenRouterProvider } from './openrouter';
import { ProviderError } from './provider';
import {
  cacheKey,
  CACHE_TTL_SECONDS,
  DAILY_LIMIT_PER_IP,
  dailyKey,
  dailyUsage,
  recordUsage,
  type KvStore,
} from './quota';
import { MemoryRateLimiter } from './ratelimit';

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  OPENROUTER_API_KEY: string;
  ALLOWED_ORIGINS: string;
  MODELS: string;
  RATE_LIMITER?: RateLimitBinding;
  CACHE?: KvStore;
}

const memoryLimiter = new MemoryRateLimiter(12, 60_000);

function allowedOrigins(env: Env): string[] {
  return env.ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(
  body: unknown,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

function failure(
  code: string,
  message: string,
  status: number,
  headers: Record<string, string>,
): Response {
  return json({ ok: false, error: { code, message } }, status, headers);
}

async function rateLimited(request: Request, env: Env): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!memoryLimiter.allow(ip, Date.now())) return true;
  if (env.RATE_LIMITER) {
    const result = await env.RATE_LIMITER.limit({ key: ip });
    return !result.success;
  }
  return false;
}

async function handleAnalyze(
  request: Request,
  env: Env,
  headers: Record<string, string>,
): Promise<Response> {
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > LIMITS.maxBodyBytes) {
    return failure('too_large', 'Żądanie jest zbyt duże.', 413, headers);
  }
  if (await rateLimited(request, env)) {
    return failure(
      'rate_limited',
      'Zbyt wiele żądań. Odczekaj chwilę i spróbuj ponownie.',
      429,
      headers,
    );
  }
  const raw = await request.text();
  if (raw.length > LIMITS.maxBodyBytes) {
    return failure('too_large', 'Żądanie jest zbyt duże.', 413, headers);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return failure('bad_json', 'Niepoprawny JSON w żądaniu.', 400, headers);
  }
  const parsed = analyzeRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return failure(
      'bad_request',
      `Niepoprawne żądanie: ${formatIssues(parsed.error)}`,
      400,
      headers,
    );
  }
  if (!env.OPENROUTER_API_KEY) {
    return failure(
      'misconfigured',
      'Serwer nie jest skonfigurowany.',
      500,
      headers,
    );
  }
  const store = env.CACHE;
  const cacheId = store ? await cacheKey(parsed.data) : null;
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  let usageKey: string | null = null;
  let used = 0;
  if (store && cacheId !== null) {
    const hit = await store.get(cacheId);
    if (hit !== null) return json(JSON.parse(hit), 200, headers);
    usageKey = await dailyKey(ip, new Date());
    used = await dailyUsage(store, usageKey);
    if (used >= DAILY_LIMIT_PER_IP) {
      return failure(
        'daily_limit',
        'Dzienny limit analiz dla Twojego adresu został wykorzystany (darmowe modele mają ograniczoną liczbę zapytań). Spróbuj jutro.',
        429,
        headers,
      );
    }
  }
  try {
    const provider = new OpenRouterProvider(
      env.OPENROUTER_API_KEY,
      env.MODELS,
      allowedOrigins(env)[0] ?? 'https://openrouter.ai',
    );
    const outcome = await runAnalysis(parsed.data, provider);
    const body = {
      ok: true,
      mode: parsed.data.mode,
      data: outcome.data,
      model: outcome.model,
      security: {
        suspiciousLinesRemoved: outcome.suspiciousLinesRemoved,
        piiRedacted: outcome.piiRedacted,
      },
    };
    if (store && cacheId !== null && usageKey !== null) {
      await store.put(cacheId, JSON.stringify(body), {
        expirationTtl: CACHE_TTL_SECONDS,
      });
      await recordUsage(store, usageKey, used);
    }
    return json(body, 200, headers);
  } catch (error) {
    if (error instanceof ProviderError) {
      return failure('provider_error', error.message, error.status, headers);
    }
    return failure('internal', 'Wystąpił błąd serwera.', 500, headers);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return json({ ok: true }, 200, {});
    }
    const origin = request.headers.get('Origin');
    if (origin === null || !allowedOrigins(env).includes(origin)) {
      return failure(
        'forbidden_origin',
        'Niedozwolone źródło żądania.',
        403,
        {},
      );
    }
    const headers = corsHeaders(origin);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
    if (url.pathname !== '/analyze' || request.method !== 'POST') {
      return failure('not_found', 'Nie znaleziono.', 404, headers);
    }
    return handleAnalyze(request, env, headers);
  },
};
