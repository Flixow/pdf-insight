import { describe, expect, it } from 'vitest';
import { extractJson, normalizeModelOutput } from '../shared/normalize';
import { splitIntoChunks } from '../src/lib/chunk';
import { groundAmounts } from '../src/lib/grounding';
import { addEntry, HISTORY_LIMIT, parseHistory } from '../src/lib/history';
import { validateFileMeta } from '../src/lib/files';

describe('normalizeModelOutput and extractJson', () => {
  it('repairs typical free-model quirks before validation', () => {
    const raw = extractJson(
      '```json\n{"keyPoints":["a","A","b","c","d","e","f","g","h"],"amounts":[{"value":"184 500,00","currency":"zł","context":"x"},{"value":2150,"currency":"€","context":"y"}],"document":{"language":"PL","type":"Umowa","date":"null"}}\n```',
    );
    const normalized = normalizeModelOutput(raw) as {
      keyPoints: string[];
      amounts: { value: number; currency: string }[];
      document: { language: string; type: string; date: string | null };
    };
    expect(normalized.keyPoints).toHaveLength(7);
    expect(
      normalized.keyPoints.filter((p) => p.toLowerCase() === 'a'),
    ).toHaveLength(1);
    expect(normalized.amounts[0]).toMatchObject({
      value: 184500,
      currency: 'PLN',
    });
    expect(normalized.amounts[1]).toMatchObject({ currency: 'EUR' });
    expect(normalized.document).toMatchObject({
      language: 'pl',
      type: 'umowa',
      date: null,
    });
  });

  it('throws on text without JSON', () => {
    expect(() => extractJson('Przepraszam, nie mogę.')).toThrow();
  });
});

describe('groundAmounts', () => {
  const text =
    'Wynagrodzenie 184 500,00 zł netto, VAT 42 435,00 zł. Licencje 2 150 EUR. Abonament 12.300 PLN. Stawka 240 zł.';

  it('keeps amounts present in the source and drops invented ones', () => {
    const result = groundAmounts(
      [
        { value: 184500, currency: 'PLN', context: 'wdrożenie' },
        { value: 2150, currency: 'EUR', context: 'licencja' },
        { value: 12300, currency: 'PLN', context: 'abonament' },
        { value: 999999, currency: 'PLN', context: 'wymyślona' },
      ],
      text,
    );
    expect(result.amounts.map((a) => a.value)).toEqual([184500, 2150, 12300]);
    expect(result.dropped.map((a) => a.value)).toEqual([999999]);
  });
});

describe('splitIntoChunks', () => {
  it('keeps short text whole and splits long text on paragraph boundaries', () => {
    expect(splitIntoChunks('krótki', 100)).toEqual(['krótki']);
    const paragraph = 'x'.repeat(60);
    const chunks = splitIntoChunks(
      [paragraph, paragraph, paragraph].join('\n\n'),
      130,
    );
    expect(chunks).toHaveLength(2);
    expect(chunks.every((chunk) => chunk.length <= 130)).toBe(true);
    expect(chunks.join('')).toContain(paragraph);
  });

  it('hard-splits a single oversized block', () => {
    const chunks = splitIntoChunks('y'.repeat(250), 100);
    expect(chunks).toHaveLength(3);
  });
});

describe('history', () => {
  it('ignores corrupt storage and caps the entry count', () => {
    expect(parseHistory('{not json')).toEqual([]);
    expect(parseHistory(JSON.stringify([{ id: 1 }]))).toEqual([]);
    const analysis = {
      document: {
        fileName: 'a.pdf',
        pages: 1,
        language: 'pl',
        type: 'inne' as const,
        title: 't',
        date: null,
      },
      summary:
        'Pierwsze zdanie o umowie. Drugie zdanie o kwocie. Trzecie zdanie o terminie.',
      keyPoints: ['a', 'b', 'c'],
      entities: { organizations: [], people: [] },
      amounts: [],
      dates: [],
      keywords: [],
    };
    let entries = parseHistory(null);
    for (let index = 0; index < HISTORY_LIMIT + 3; index += 1) {
      entries = addEntry(entries, analysis, new Date(2026, 0, 1, 0, 0, index));
    }
    expect(entries).toHaveLength(HISTORY_LIMIT);
    expect(parseHistory(JSON.stringify(entries))).toHaveLength(HISTORY_LIMIT);
  });
});

describe('validateFileMeta', () => {
  it('rejects non-PDF, empty and oversized files', () => {
    expect(
      validateFileMeta({ name: 'a.txt', type: 'text/plain', size: 10 }).ok,
    ).toBe(false);
    expect(
      validateFileMeta({ name: 'a.pdf', type: 'application/pdf', size: 0 }).ok,
    ).toBe(false);
    expect(
      validateFileMeta({
        name: 'a.pdf',
        type: 'application/pdf',
        size: 10 * 1024 * 1024 + 1,
      }).ok,
    ).toBe(false);
    expect(
      validateFileMeta({ name: 'a.pdf', type: 'application/pdf', size: 1024 })
        .ok,
    ).toBe(true);
  });
});
