import { parseLooseNumber } from '../../shared/normalize';
import type { AmountEntry } from '../../shared/schema';

const NUMBER_PATTERN = /\d{1,3}(?:[\s\u00a0.]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/g;

export function collectNumbers(text: string): number[] {
  const values: number[] = [];
  for (const match of text.matchAll(NUMBER_PATTERN)) {
    const raw = match[0];
    const parsed = parseLooseNumber(raw);
    if (parsed !== null) values.push(parsed);
    if (/^\d{1,3}\.\d{3}$/.test(raw)) values.push(Number(raw.replace('.', '')));
  }
  return values;
}

export interface GroundingResult {
  amounts: AmountEntry[];
  dropped: AmountEntry[];
}

export function groundAmounts(
  amounts: readonly AmountEntry[],
  sourceText: string,
): GroundingResult {
  const numbers = collectNumbers(sourceText);
  const kept: AmountEntry[] = [];
  const dropped: AmountEntry[] = [];
  for (const amount of amounts) {
    const found = numbers.some(
      (candidate) => Math.abs(candidate - amount.value) < 0.005,
    );
    (found ? kept : dropped).push(amount);
  }
  return { amounts: kept, dropped };
}
