import { baseFirstName } from './names';
import {
  isValidIban,
  isValidLuhn,
  isValidNip,
  isValidPesel,
  isValidPolishAccount,
  isValidRegon,
} from './validators';

export type PiiEntity =
  | 'PERSON'
  | 'EMAIL_ADDRESS'
  | 'PHONE_NUMBER'
  | 'PL_PESEL'
  | 'PL_NIP'
  | 'PL_REGON'
  | 'IBAN_CODE'
  | 'CREDIT_CARD';

export interface PiiMatch {
  entity: PiiEntity;
  start: number;
  end: number;
  text: string;
  score: number;
  identity?: string;
  canonical?: string;
}

interface Recognizer {
  entity: PiiEntity;
  analyze: (text: string) => PiiMatch[];
}

const ENTITIES: readonly PiiEntity[] = [
  'PERSON',
  'EMAIL_ADDRESS',
  'PHONE_NUMBER',
  'PL_PESEL',
  'PL_NIP',
  'PL_REGON',
  'IBAN_CODE',
  'CREDIT_CARD',
];

const CONTEXT_WINDOW = 32;

function hasContext(
  text: string,
  start: number,
  words: readonly RegExp[],
): boolean {
  const before = text.slice(Math.max(0, start - CONTEXT_WINDOW), start);
  return words.some((word) => word.test(before));
}

function regexRecognizer(
  entity: PiiEntity,
  pattern: RegExp,
  decide: (matched: string, text: string, start: number) => number,
): Recognizer {
  return {
    entity,
    analyze: (text) => {
      const found: PiiMatch[] = [];
      for (const match of text.matchAll(pattern)) {
        const matched = match[0];
        const start = match.index;
        const score = decide(matched, text, start);
        if (score > 0) {
          found.push({
            entity,
            start,
            end: start + matched.length,
            text: matched,
            score,
          });
        }
      }
      return found;
    },
  };
}

const PHONE_CONTEXT = [
  /tel(?:efon\w*|\.)?[\s:.\-–]*\w{0,12}\s*$/i,
  /kom(?:\.|órk\w*)?[\s:]*$/i,
  /(?:mobile|phone|fax|numer(?:em)? telefonu)[\s:]*$/i,
];
const NIP_CONTEXT = [/\bnip[\s:.\-–]*(?:pl)?\s*$/i, /\bvat[\s-]*id[\s:]*$/i];
const PESEL_CONTEXT = [/\bpesel[\s:.\-–]*$/i];
const REGON_CONTEXT = [/\bregon[\s:.\-–]*$/i];
const ACCOUNT_CONTEXT = [
  /(?:konto|rachunek|rachunku|iban|nrb|account)[^\n]{0,18}$/i,
];

const recognizers: readonly Recognizer[] = [
  regexRecognizer(
    'EMAIL_ADDRESS',
    /[\p{L}\d._%+'-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/gu,
    () => 1,
  ),
  regexRecognizer('PL_PESEL', /(?<!\d)\d{11}(?!\d)/g, (matched, text, start) =>
    isValidPesel(matched)
      ? 1
      : hasContext(text, start, PESEL_CONTEXT)
        ? 0.7
        : 0,
  ),
  regexRecognizer(
    'PL_NIP',
    /(?<![\d-])(?:\d{3}[- ]\d{3}[- ]\d{2}[- ]\d{2}|\d{3}-\d{2}-\d{2}-\d{3}|\d{10})(?![\d-])/g,
    (matched, text, start) =>
      hasContext(text, start, NIP_CONTEXT)
        ? 0.9
        : isValidNip(matched)
          ? 0.8
          : 0,
  ),
  regexRecognizer(
    'PL_REGON',
    /(?<!\d)(?:\d{14}|\d{9})(?!\d)/g,
    (matched, text, start) =>
      hasContext(text, start, REGON_CONTEXT)
        ? 0.9
        : isValidRegon(matched) && matched.length === 14
          ? 0.6
          : 0,
  ),
  regexRecognizer(
    'IBAN_CODE',
    /(?<![\p{L}\d])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,4})?(?![\p{L}\d])/gu,
    (matched) => (isValidIban(matched) ? 1 : 0),
  ),
  regexRecognizer(
    'IBAN_CODE',
    /(?<!\d)\d{2}(?: ?\d{4}){6}(?!\d)/g,
    (matched, text, start) =>
      isValidPolishAccount(matched)
        ? 1
        : hasContext(text, start, ACCOUNT_CONTEXT)
          ? 0.8
          : 0,
  ),
  regexRecognizer(
    'CREDIT_CARD',
    /(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g,
    (matched) => (isValidLuhn(matched) ? 0.7 : 0),
  ),
  regexRecognizer(
    'PHONE_NUMBER',
    /(?<![\d+])(?:\+\d{1,3}|00\d{2,3}(?=[ -]))(?:[ -]?\(?\d{1,4}\)?){2,6}(?!\d)/g,
    (matched) => {
      const digits = matched.replace(/\D/g, '');
      return digits.length >= 9 && digits.length <= 15 ? 0.9 : 0;
    },
  ),
  regexRecognizer(
    'PHONE_NUMBER',
    /(?<![\d+])(?:\d{3}[ -]?\d{3}[ -]?\d{3}|\d{2}[ -]\d{3}[ -]\d{2}[ -]\d{2})(?!\d)/g,
    (_matched, text, start) =>
      hasContext(text, start, PHONE_CONTEXT) ? 0.8 : 0,
  ),
];

const TITLE_BEFORE =
  /(?:^|[\s(])(?:pan|pani|panem|panią|panu|pana|p\.|mgr|dr|inż\.|prof\.|mr|mrs|ms)\s+$/i;
const SURNAME_ENDING =
  /(?:ski|ska|skiego|ską|cki|cka|dzki|dzka|wicz|wiczowa|czyk|ewski|owski)$/i;
const CAPITALISED = /^\p{Lu}[\p{Ll}'’-]+$|^\p{Lu}{2,}$/u;
const WORD = /\p{L}[\p{L}'’-]*/gu;
const NAME_GAP = /^[ \u00a0]$/;

interface Word {
  text: string;
  start: number;
  end: number;
}

function wordsOf(text: string): Word[] {
  return Array.from(text.matchAll(WORD), (match) => ({
    text: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

export function lemmatizeSurname(surname: string): string {
  const replaced = surname
    .replace(/(sk|ck|dzk)iego$/i, '$1i')
    .replace(/(sk|ck|dzk)iemu$/i, '$1i')
    .replace(/(sk|ck|dzk)im$/i, '$1i')
    .replace(/(sk|ck|dzk)ą$/i, '$1a')
    .replace(/(sk|ck|dzk)iej$/i, '$1a');
  return replaced;
}

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function canonicalPerson(first: string, last: string): string {
  const base = baseFirstName(first) ?? capitalise(first);
  const lemma = lemmatizeSurname(last);
  const surname = /^\p{Lu}{2,}$/u.test(lemma) ? capitalise(lemma) : lemma;
  return `${base} ${surname}`;
}

function personMatch(
  text: string,
  first: Word,
  last: Word,
  score: number,
): PiiMatch {
  const canonical = canonicalPerson(first.text, last.text);
  return {
    entity: 'PERSON',
    start: first.start,
    end: last.end,
    text: text.slice(first.start, last.end),
    score,
    identity: canonical.toLowerCase(),
    canonical,
  };
}

function personRecognizer(text: string): PiiMatch[] {
  const words = wordsOf(text);
  const found: PiiMatch[] = [];
  const known: { root: string; canonical: string }[] = [];

  for (let index = 0; index + 1 < words.length; index += 1) {
    const first = words[index];
    const next = words[index + 1];
    if (first === undefined || next === undefined) continue;
    if (!NAME_GAP.test(text.slice(first.end, next.start))) continue;
    if (!CAPITALISED.test(first.text) || !CAPITALISED.test(next.text)) continue;

    const firstIsName = baseFirstName(first.text) !== null;
    const nextIsName = baseFirstName(next.text) !== null;
    const titled = TITLE_BEFORE.test(text.slice(0, first.start));

    if (firstIsName && next.text.length >= 2) {
      found.push(personMatch(text, first, next, 0.7));
    } else if (nextIsName && SURNAME_ENDING.test(first.text)) {
      found.push(personMatch(text, next, first, 0.6));
    } else if (titled && !firstIsName) {
      found.push(personMatch(text, first, next, 0.6));
    }
  }

  for (const match of found) {
    const surname = (match.canonical ?? '').split(' ').pop() ?? '';
    if (surname.length >= 4) {
      known.push({
        root: surname.toLowerCase().slice(0, Math.max(4, surname.length - 1)),
        canonical: match.canonical ?? surname,
      });
    }
  }

  const covered = found.map((match) => [match.start, match.end] as const);
  for (const word of words) {
    if (!CAPITALISED.test(word.text) || word.text.length < 4) continue;
    if (covered.some(([start, end]) => word.start >= start && word.end <= end))
      continue;
    const lower = word.text.toLowerCase();
    const owner = known.find((entry) => lower.startsWith(entry.root));
    if (owner !== undefined) {
      found.push({
        entity: 'PERSON',
        start: word.start,
        end: word.end,
        text: word.text,
        score: 0.5,
        identity: owner.canonical.toLowerCase(),
        canonical: owner.canonical,
      });
    }
  }
  return found;
}

const personRecognizerEntry: Recognizer = {
  entity: 'PERSON',
  analyze: personRecognizer,
};

const ALL_RECOGNIZERS: readonly Recognizer[] = [
  ...recognizers,
  personRecognizerEntry,
];

export function analyzePii(text: string): PiiMatch[] {
  const candidates = ALL_RECOGNIZERS.flatMap((recognizer) =>
    recognizer.analyze(text),
  ).sort(
    (a, b) =>
      b.score - a.score ||
      b.end - b.start - (a.end - a.start) ||
      a.start - b.start,
  );
  const accepted: PiiMatch[] = [];
  for (const candidate of candidates) {
    const overlaps = accepted.some(
      (other) => candidate.start < other.end && candidate.end > other.start,
    );
    if (!overlaps) accepted.push(candidate);
  }
  return accepted.sort((a, b) => a.start - b.start);
}

export type MaskMode = 'reversible' | 'redact';

export interface MaskResult {
  text: string;
  mapping: Readonly<Record<string, string>>;
  counts: Readonly<Partial<Record<PiiEntity, number>>>;
  total: number;
}

export function maskPii(text: string, mode: MaskMode): MaskResult {
  const matches = analyzePii(text);
  const mapping: Record<string, string> = {};
  const counts: Partial<Record<PiiEntity, number>> = {};
  const placeholders = new Map<string, string>();
  const preferred = new Map<string, PiiMatch>();
  const next: Partial<Record<PiiEntity, number>> = {};

  const identityOf = (match: PiiMatch) =>
    `${match.entity}|${match.identity ?? match.text.replace(/\s+/g, ' ').toLowerCase()}`;

  for (const match of matches) {
    const key = identityOf(match);
    if (!placeholders.has(key)) {
      const ordinal = (next[match.entity] ?? 0) + 1;
      next[match.entity] = ordinal;
      placeholders.set(key, `[${match.entity}_${String(ordinal)}]`);
    }
    const current = preferred.get(key);
    if (current === undefined) preferred.set(key, match);
    counts[match.entity] = (counts[match.entity] ?? 0) + 1;
  }

  let output = '';
  let cursor = 0;
  for (const match of matches) {
    output += text.slice(cursor, match.start);
    const key = identityOf(match);
    const placeholder = placeholders.get(key) ?? `[${match.entity}]`;
    if (mode === 'redact') {
      output += `[REDACTED_${match.entity}]`;
    } else {
      output += placeholder;
      mapping[placeholder] =
        preferred.get(key)?.canonical ?? preferred.get(key)?.text ?? match.text;
    }
    cursor = match.end;
  }
  output += text.slice(cursor);
  return { text: output, mapping, counts, total: matches.length };
}

const PLACEHOLDER = new RegExp(`\\[(?:${ENTITIES.join('|')})_\\d+\\]`, 'g');

export function restorePlaceholders(
  value: string,
  mapping: Readonly<Record<string, string>>,
): string {
  return value.replace(
    PLACEHOLDER,
    (placeholder) => mapping[placeholder] ?? placeholder,
  );
}

export function restoreDeep<T>(
  value: T,
  mapping: Readonly<Record<string, string>>,
): T {
  if (typeof value === 'string') {
    return restorePlaceholders(value, mapping) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown) => restoreDeep(item, mapping)) as T;
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        restoreDeep(item, mapping),
      ]),
    ) as T;
  }
  return value;
}
