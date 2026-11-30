const CURRENCY_ALIASES: Readonly<Record<string, string>> = {
  zł: 'PLN',
  zl: 'PLN',
  pln: 'PLN',
  '€': 'EUR',
  euro: 'EUR',
  eur: 'EUR',
  $: 'USD',
  usd: 'USD',
  '£': 'GBP',
  gbp: 'GBP',
  chf: 'CHF',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseLooseNumber(raw: string): number | null {
  const compact = raw.replace(/[\s\u00a0]/g, '');
  if (!/^-?[\d.,]+$/.test(compact)) return null;
  let normalized = compact;
  if (compact.includes(',') && compact.includes('.')) {
    normalized =
      compact.lastIndexOf(',') > compact.lastIndexOf('.')
        ? compact.replace(/\./g, '').replace(',', '.')
        : compact.replace(/,/g, '');
  } else if (compact.includes(',')) {
    normalized = compact.replace(',', '.');
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function normalizeAmount(entry: unknown): unknown {
  if (!isRecord(entry)) return entry;
  const next: Record<string, unknown> = { ...entry };
  if (typeof next['value'] === 'string') {
    const parsed = parseLooseNumber(next['value']);
    if (parsed !== null) next['value'] = parsed;
  }
  if (typeof next['currency'] === 'string') {
    const key = next['currency'].trim().toLowerCase();
    next['currency'] =
      CURRENCY_ALIASES[key] ?? next['currency'].trim().toUpperCase();
  }
  return next;
}

function uniqueStrings(values: unknown): unknown {
  if (!Array.isArray(values)) return values;
  const seen = new Set<string>();
  const result: unknown[] = [];
  for (const value of values) {
    if (typeof value !== 'string') {
      result.push(value);
      continue;
    }
    const trimmed = value.trim();
    const key = trimmed.toLowerCase();
    if (trimmed.length === 0 || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function normalizeModelOutput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const next: Record<string, unknown> = { ...raw };
  if (Array.isArray(next['keyPoints'])) {
    next['keyPoints'] = (uniqueStrings(next['keyPoints']) as unknown[]).slice(
      0,
      7,
    );
  }
  if (Array.isArray(next['amounts'])) {
    next['amounts'] = next['amounts'].map(normalizeAmount);
  }
  if (Array.isArray(next['keywords'])) {
    next['keywords'] = uniqueStrings(next['keywords']);
  }
  if (isRecord(next['entities'])) {
    next['entities'] = {
      ...next['entities'],
      organizations: uniqueStrings(next['entities']['organizations'] ?? []),
      people: uniqueStrings(next['entities']['people'] ?? []),
    };
  }
  if (isRecord(next['document'])) {
    const document: Record<string, unknown> = { ...next['document'] };
    if (typeof document['language'] === 'string') {
      document['language'] = document['language'].trim().toLowerCase();
    }
    if (typeof document['type'] === 'string') {
      document['type'] = document['type'].trim().toLowerCase();
    }
    if (document['date'] === '' || document['date'] === 'null') {
      document['date'] = null;
    }
    next['document'] = document;
  }
  return next;
}

export function extractJson(content: string): unknown {
  const withoutFences = content
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '');
  const start = withoutFences.indexOf('{');
  const end = withoutFences.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new SyntaxError('Brak obiektu JSON w odpowiedzi modelu.');
  }
  return JSON.parse(withoutFences.slice(start, end + 1));
}
