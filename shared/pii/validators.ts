function digitsOf(value: string): number[] {
  return Array.from(value.replace(/\D/g, ''), Number);
}

function weightedSum(digits: readonly number[], weights: readonly number[]) {
  return weights.reduce(
    (sum, weight, index) => sum + weight * (digits[index] ?? 0),
    0,
  );
}

export function isValidPesel(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length !== 11) return false;
  const month = (digits[2] ?? 0) * 10 + (digits[3] ?? 0);
  const monthInCentury = month % 20;
  if (monthInCentury < 1 || monthInCentury > 12) return false;
  const checksum =
    (10 - (weightedSum(digits, [1, 3, 7, 9, 1, 3, 7, 9, 1, 3]) % 10)) % 10;
  return checksum === digits[10];
}

export function isValidNip(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length !== 10) return false;
  const checksum = weightedSum(digits, [6, 5, 7, 2, 3, 4, 5, 6, 7]) % 11;
  return checksum !== 10 && checksum === digits[9];
}

export function isValidRegon(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length === 9) {
    const checksum = (weightedSum(digits, [8, 9, 2, 3, 4, 5, 6, 7]) % 11) % 10;
    return checksum === digits[8];
  }
  if (digits.length === 14) {
    const checksum =
      (weightedSum(digits, [2, 4, 8, 5, 0, 9, 7, 3, 6, 1, 2, 4, 8]) % 11) % 10;
    return checksum === digits[13];
  }
  return false;
}

export function isValidIban(value: string): boolean {
  const compact = value.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(compact)) return false;
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const code = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of code) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

export function isValidPolishAccount(value: string): boolean {
  const digits = value.replace(/\s/g, '');
  return /^\d{26}$/.test(digits) && isValidIban(`PL${digits}`);
}

export function isValidLuhn(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  digits
    .slice()
    .reverse()
    .forEach((digit, index) => {
      let current = digit;
      if (index % 2 === 1) {
        current *= 2;
        if (current > 9) current -= 9;
      }
      sum += current;
    });
  return sum % 10 === 0;
}
