import { describe, expect, it } from 'vitest';
import { analyzePii, maskPii, restoreDeep } from '../shared/pii';
import {
  isValidIban,
  isValidNip,
  isValidPesel,
} from '../shared/pii/validators';
import { runAnalysis } from '../worker/src/analyze';
import type {
  ChatMessage,
  Completion,
  LlmProvider,
} from '../worker/src/provider';

const PII_VALUES = [
  'Jan Kowalski',
  'Agnieszka Wiśniewska',
  'jan.kowalski@firma.example',
  'a.wisniewska@klient.example',
  '44051401359',
  '526-025-09-95',
  'PL61 1090 1014 0000 0712 1981 2874',
  '+48 600 123 456',
  '22 123 45 67',
];

const SAMPLE = [
  'Umowa nr 14/2026 z dnia 12.03.2026 r. pomiędzy Nordwave Logistics sp. z o.o. (NIP: 526-025-09-95) a Kwadrat Software S.A.',
  'Zamawiającego reprezentuje Jan Kowalski, e-mail: jan.kowalski@firma.example, tel. 22 123 45 67.',
  'Osoba kontaktowa po stronie klienta: Agnieszka Wiśniewska (a.wisniewska@klient.example), telefon +48 600 123 456.',
  'PESEL pełnomocnika: 44051401359. Rachunek: PL61 1090 1014 0000 0712 1981 2874.',
  'Wynagrodzenie wynosi 184 500,00 zł netto, licencje 2 150 EUR rocznie, hosting 890 USD miesięcznie.',
  'Pan Wiśniewska podpisze aneks do 31.03.2027 r. Kontakt z Janem Kowalskim w sprawie SLA 99,5%.',
].join('\n');

class RecordingProvider implements LlmProvider {
  readonly sent: string[] = [];

  constructor(private readonly reply: unknown) {}

  complete(messages: readonly ChatMessage[]): Promise<Completion> {
    this.sent.push(...messages.map((message) => message.content));
    return Promise.resolve({
      content: JSON.stringify(this.reply),
      model: 'test:free',
    });
  }
}

const reply = {
  document: {
    language: 'pl',
    type: 'umowa',
    title: 'Umowa 14/2026',
    date: '2026-03-12',
  },
  summary:
    'Umowa dotyczy współpracy firm. Klientem kontaktuje się [PERSON_2]. Wynagrodzenie wynosi 184 500 zł netto.',
  keyPoints: ['Kontakt: [PERSON_1]', 'Wynagrodzenie 184 500 zł', 'SLA 99,5%'],
  entities: {
    organizations: ['Nordwave Logistics sp. z o.o.', 'Kwadrat Software S.A.'],
    people: ['[PERSON_1]', '[PERSON_2]'],
  },
  amounts: [{ value: 184500, currency: 'PLN', context: 'wynagrodzenie' }],
  dates: [],
  keywords: ['SLA'],
};

describe('PII validators', () => {
  it('accept the sample identifiers and reject corrupted ones', () => {
    expect(isValidPesel('44051401359')).toBe(true);
    expect(isValidPesel('44051401358')).toBe(false);
    expect(isValidNip('526-025-09-95')).toBe(true);
    expect(isValidNip('526-025-09-96')).toBe(false);
    expect(isValidIban('PL61 1090 1014 0000 0712 1981 2874')).toBe(true);
    expect(isValidIban('PL62 1090 1014 0000 0712 1981 2874')).toBe(false);
  });
});

describe('analyzePii', () => {
  it('detects every entity type in the sample', () => {
    const types = new Set(analyzePii(SAMPLE).map((match) => match.entity));
    expect(types).toEqual(
      new Set([
        'PERSON',
        'EMAIL_ADDRESS',
        'PHONE_NUMBER',
        'PL_PESEL',
        'PL_NIP',
        'IBAN_CODE',
      ]),
    );
  });

  it('leaves amounts, dates, contract numbers and company names untouched', () => {
    const masked = maskPii(SAMPLE, 'reversible').text;
    for (const keep of [
      '184 500,00 zł',
      '2 150 EUR',
      '890 USD',
      '12.03.2026',
      '31.03.2027',
      'nr 14/2026',
      '99,5%',
      'Nordwave Logistics sp. z o.o.',
      'Kwadrat Software S.A.',
    ]) {
      expect(masked).toContain(keep);
    }
  });
});

describe('reversible masking', () => {
  it('gives one placeholder per person across inflected forms and restores the nominative', () => {
    const result = maskPii(
      'Zawarta przez Annę Kowalczyk. Podpis: Anna Kowalczyk. Rozmowa z Marka Zielińskiego, Kowalczyk potwierdza.',
      'reversible',
    );
    const placeholders = result.text.match(/\[PERSON_\d+\]/g) ?? [];
    expect(new Set(placeholders.slice(0, 2)).size).toBe(1);
    expect(placeholders).toHaveLength(4);
    expect(Object.values(result.mapping)).toEqual(
      expect.arrayContaining(['Anna Kowalczyk', 'Marek Zieliński']),
    );
  });

  it('restores placeholders in the model output everywhere', () => {
    const { mapping } = maskPii(SAMPLE, 'reversible');
    const restored = restoreDeep(reply, mapping);
    const people = restored.entities.people;
    expect(people).toEqual(
      expect.arrayContaining(['Jan Kowalski', 'Agnieszka Wiśniewska']),
    );
    expect(JSON.stringify(restored)).not.toMatch(/\[PERSON_\d+\]/);
  });
});

describe('PII never reaches the upstream model', () => {
  it('holds when the browser masked the text first', async () => {
    const provider = new RecordingProvider(reply);
    const masked = maskPii(SAMPLE, 'reversible');
    await runAnalysis(
      { mode: 'single', pages: 3, text: masked.text },
      provider,
    );
    const upstream = provider.sent.join('\n');
    for (const value of PII_VALUES) expect(upstream).not.toContain(value);
    expect(upstream).toContain('Nordwave Logistics sp. z o.o.');
    expect(upstream).toContain('184 500,00 zł');
  });

  it('holds even when a client skips masking and posts raw text', async () => {
    const provider = new RecordingProvider(reply);
    const outcome = await runAnalysis(
      { mode: 'single', pages: 3, text: SAMPLE },
      provider,
    );
    const upstream = provider.sent.join('\n');
    for (const value of PII_VALUES) expect(upstream).not.toContain(value);
    expect(outcome.piiRedacted).toBeGreaterThan(5);
  });

  it('also covers the retry request that repeats the document', async () => {
    const provider = new RecordingProvider({ nope: true });
    await expect(
      runAnalysis({ mode: 'single', pages: 3, text: SAMPLE }, provider),
    ).rejects.toThrow();
    expect(provider.sent.length).toBeGreaterThan(2);
    for (const value of PII_VALUES) {
      expect(provider.sent.join('\n')).not.toContain(value);
    }
  });
});
