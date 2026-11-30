export function pluralPl(
  count: number,
  one: string,
  few: string,
  many: string,
): string {
  if (count === 1) return one;
  const lastDigit = count % 10;
  const lastTwo = count % 100;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return few;
  }
  return many;
}

export function formatAmount(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('pl-PL', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      useGrouping: 'always',
    }).format(value);
  } catch {
    return `${value.toLocaleString('pl-PL')} ${currency}`;
  }
}

export function droppedAmountsWarning(count: number): string {
  const noun = pluralPl(count, 'kwotę', 'kwoty', 'kwot');
  const relative = pluralPl(count, 'której', 'których', 'których');
  return `Pominięto ${String(count)} ${noun}, ${relative} nie ma w tekście dokumentu (możliwa halucynacja modelu).`;
}
