import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../worker/src/index';

const ORIGIN = 'https://flixow.github.io';

const modelReply = {
  document: { language: 'pl', type: 'umowa', title: 'Umowa', date: null },
  summary:
    'Umowa dotyczy wdrożenia systemu. Wykonawca dostarcza oprogramowanie. Zamawiający płaci wynagrodzenie.',
  keyPoints: ['Wdrożenie', 'Płatność', 'Wsparcie'],
  entities: { organizations: [], people: [] },
  amounts: [],
  dates: [],
  keywords: [],
};

function env(overrides: Partial<Env> = {}): Env {
  return {
    OPENROUTER_API_KEY: 'test-secret-key',
    ALLOWED_ORIGINS: ORIGIN,
    MODELS: 'openai/gpt-4o,vendor/some-model:free',
    ...overrides,
  };
}

function analyzeRequest(
  body: unknown,
  origin: string | null = ORIGIN,
  ip = '203.0.113.1',
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'CF-Connecting-IP': ip,
  };
  if (origin !== null) headers['Origin'] = origin;
  return new Request('https://api.example/analyze', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

const goodBody = { mode: 'single', pages: 2, text: 'Treść dokumentu.' };

function stubUpstream() {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(modelReply) } }],
          }),
          { status: 200 },
        ),
      );
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('worker access control', () => {
  it('rejects other origins and requests without Origin before touching upstream', async () => {
    const calls = stubUpstream();
    const foreign = await worker.fetch(
      analyzeRequest(goodBody, 'https://evil.example'),
      env(),
    );
    const missing = await worker.fetch(analyzeRequest(goodBody, null), env());
    expect(foreign.status).toBe(403);
    expect(missing.status).toBe(403);
    expect(foreign.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('answers the preflight only for the demo origin', async () => {
    const response = await worker.fetch(
      new Request('https://api.example/analyze', {
        method: 'OPTIONS',
        headers: { Origin: ORIGIN },
      }),
      env(),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  it('caps the request size', async () => {
    const calls = stubUpstream();
    const response = await worker.fetch(
      analyzeRequest(
        { ...goodBody, text: 'x'.repeat(450_000) },
        ORIGIN,
        '203.0.113.2',
      ),
      env(),
    );
    expect(response.status).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it('rate limits a single IP while another IP is still served', async () => {
    stubUpstream();
    const statuses: number[] = [];
    for (let index = 0; index < 14; index += 1) {
      const response = await worker.fetch(
        analyzeRequest(goodBody, ORIGIN, '198.51.100.7'),
        env(),
      );
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 12).every((status) => status === 200)).toBe(true);
    expect(statuses.slice(12)).toEqual([429, 429]);
    const other = await worker.fetch(
      analyzeRequest(goodBody, ORIGIN, '198.51.100.8'),
      env(),
    );
    expect(other.status).toBe(200);
  });
});

describe('worker upstream call', () => {
  it('uses only the server allowlist of free models and ignores a client-chosen model', async () => {
    const calls = stubUpstream();
    const response = await worker.fetch(
      analyzeRequest(
        { ...goodBody, model: 'openai/gpt-4o', models: ['anthropic/claude'] },
        ORIGIN,
        '203.0.113.9',
      ),
      env(),
    );
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(1);
    const upstream = JSON.parse(calls[0]?.init.body as string) as {
      model: string;
    };
    expect(upstream.model).toBe('vendor/some-model:free');
    expect(calls[0]?.url).toBe('https://openrouter.ai/api/v1/chat/completions');
  });

  it('refuses to run when the allowlist has no free model', async () => {
    const calls = stubUpstream();
    const response = await worker.fetch(
      analyzeRequest(goodBody, ORIGIN, '203.0.113.10'),
      env({ MODELS: 'openai/gpt-4o,anthropic/claude' }),
    );
    expect(response.status).toBe(500);
    expect(calls).toHaveLength(0);
  });

  it('never echoes the API key back to the browser', async () => {
    stubUpstream();
    const response = await worker.fetch(
      analyzeRequest(goodBody, ORIGIN, '203.0.113.11'),
      env(),
    );
    expect(await response.text()).not.toContain('test-secret-key');
  });
});

class FakeKv {
  readonly data = new Map<string, string>();

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.data.get(key) ?? null);
  }

  put(key: string, value: string): Promise<void> {
    this.data.set(key, value);
    return Promise.resolve();
  }
}

describe('worker quota protection', () => {
  it('serves a repeated identical request from the cache without spending upstream quota', async () => {
    const calls = stubUpstream();
    const kv = new FakeKv();
    const first = await worker.fetch(
      analyzeRequest(goodBody, ORIGIN, '192.0.2.1'),
      env({ CACHE: kv }),
    );
    const second = await worker.fetch(
      analyzeRequest(goodBody, ORIGIN, '192.0.2.2'),
      env({ CACHE: kv }),
    );
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(JSON.stringify([...kv.data.keys()])).not.toContain('192.0.2');
  });

  it('stops one visitor after the daily cap but keeps others working', async () => {
    const calls = stubUpstream();
    const kv = new FakeKv();
    const results: { status: number; code?: string }[] = [];
    for (let index = 0; index < 11; index += 1) {
      const response = await worker.fetch(
        analyzeRequest(
          { ...goodBody, text: `Dokument numer ${String(index)}` },
          ORIGIN,
          '192.0.2.100',
        ),
        env({ CACHE: kv }),
      );
      const body = (await response.json()) as { error?: { code: string } };
      results.push({ status: response.status, code: body.error?.code });
    }
    expect(results.slice(0, 10).every((entry) => entry.status === 200)).toBe(
      true,
    );
    expect(results[10]).toEqual({ status: 429, code: 'daily_limit' });
    expect(calls).toHaveLength(10);

    const other = await worker.fetch(
      analyzeRequest(
        { ...goodBody, text: 'Inny dokument' },
        ORIGIN,
        '192.0.2.200',
      ),
      env({ CACHE: kv }),
    );
    expect(other.status).toBe(200);
  });
});
