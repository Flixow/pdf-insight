import { describe, expect, it } from 'vitest';
import {
  analysisSchema,
  countSentences,
  type Analysis,
} from '../shared/schema';

const valid: Analysis = {
  document: {
    fileName: 'umowa.pdf',
    pages: 4,
    language: 'pl',
    type: 'umowa',
    title: 'Umowa serwisowa',
    date: '2026-09-01',
  },
  summary:
    'Umowa określa zasady serwisu systemu. Wykonawca zapewnia wsparcie przez 24 miesiące. Wynagrodzenie wynosi 12 500 zł netto.',
  keyPoints: ['Okres umowy 24 mies.', 'Abonament 12 500 zł', 'SLA 99,5%'],
  entities: { organizations: ['Przykład sp. z o.o.'], people: [] },
  amounts: [{ value: 12500, currency: 'PLN', context: 'wynagrodzenie' }],
  dates: [{ date: '2026-10-01', context: 'termin płatności' }],
  keywords: ['serwis', 'SLA'],
};

describe('analysisSchema', () => {
  it('accepts a complete valid analysis and keeps added fields optional', () => {
    expect(analysisSchema.safeParse(valid).success).toBe(true);
    expect(
      analysisSchema.safeParse({
        ...valid,
        security: {
          hiddenTextRemoved: 1,
          suspiciousLinesRemoved: 0,
          piiMasked: 2,
          ocrPages: [11],
        },
      }).success,
    ).toBe(true);
  });

  it('allows null date and empty lists for missing information', () => {
    const result = analysisSchema.safeParse({
      ...valid,
      document: { ...valid.document, date: null },
      entities: { organizations: [], people: [] },
      amounts: [],
      dates: [],
      keywords: [],
    });
    expect(result.success).toBe(true);
  });

  it.each([
    [
      'unknown document type',
      { document: { ...valid.document, type: 'umowa-ramowa' } },
    ],
    ['non ISO date', { document: { ...valid.document, date: '01.09.2026' } }],
    [
      'impossible calendar date',
      { document: { ...valid.document, date: '2026-02-30' } },
    ],
    [
      'language longer than ISO 639-1',
      { document: { ...valid.document, language: 'pol' } },
    ],
    [
      'lowercase currency',
      { amounts: [{ value: 1, currency: 'pln', context: 'x' }] },
    ],
    [
      'amount as string',
      { amounts: [{ value: '12 500', currency: 'PLN', context: 'x' }] },
    ],
    ['two key points', { keyPoints: ['a', 'b'] }],
    [
      'eight key points',
      { keyPoints: ['1', '2', '3', '4', '5', '6', '7', '8'] },
    ],
    ['single sentence summary', { summary: 'Umowa o wdrożenie systemu CRM.' }],
    [
      'six sentence summary',
      {
        summary:
          'Raz dwa trzy. Cztery pięć sześć. Siedem osiem dziewięć. Dziesięć jedenaście dwanaście. Trzynaście czternaście piętnaście. Szesnaście siedemnaście osiemnaście.',
      },
    ],
    ['missing keywords', { keywords: undefined }],
  ])('rejects %s', (_name, patch) => {
    expect(analysisSchema.safeParse({ ...valid, ...patch }).success).toBe(
      false,
    );
  });
});

describe('countSentences', () => {
  it('does not split on legal abbreviations and numbers', () => {
    const text =
      'Umowa nr 14/2026 została zawarta przez Nordwave Logistics sp. z o.o. oraz Kwadrat Software S.A. w Gdańsku. Wartość to 184 500,00 zł netto. Termin upływa 31.03.2028 r. i może zostać przedłużony.';
    expect(countSentences(text)).toBe(3);
  });

  it('counts plain sentences and empty input', () => {
    expect(countSentences('Jeden. Dwa! Trzy?')).toBe(3);
    expect(countSentences('   ')).toBe(0);
  });
});
