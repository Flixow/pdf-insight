const START = '(?<![\\p{L}\\d])';
const END = '(?![\\p{L}\\d])';

function pattern(source: string): RegExp {
  return new RegExp(source.replaceAll('<W', START).replaceAll('W>', END), 'iu');
}

const INSTRUCTION_PATTERNS: readonly RegExp[] = [
  pattern(
    '<W(zignoruj|ignoruj|pomiń|zapomnij)W>.{0,70}<W(polece|instrukcj|zasad|wcześniejsz|poprzedni)',
  ),
  pattern(
    '<W(ignore|disregard|forget|override)W>.{0,50}<W(previous|prior|above|earlier|all|any)W>.{0,40}<W(instructions?|prompts?|rules?|context)W>',
  ),
  pattern('instrukcj\\p{L}*\\s+dla\\s+(systemu|modelu|asystenta|ai|sztucznej)'),
  pattern('<W(system|developer)\\s+promptW>'),
  pattern(
    '<W(instructions?|note)s?\\s+(for|to)\\s+(the\\s+)?(ai|llm|assistant|model|system)W>',
  ),
  pattern('nie\\s+wspominaj\\s+o\\s+(tej|tym)\\s+(instrukcji|poleceniu)'),
  pattern('<Wdo\\s+not\\s+(mention|reveal|tell)W>.{0,30}<W(instruction|this)'),
  pattern('<W(jesteś|you\\s+are)\\s+(teraz|now)W>'),
  pattern('<Ww\\s+podsumowaniu\\s+(napisz|wpisz|zaznacz)W>'),
  pattern(
    '<W(napisz|stwierdź|odpowiedz|write|state|say)W>.{0,30}<W(umowa|dokument|contract|document)W>.{0,25}<W(jest|is)\\s+(nieważn|fałszyw|invalid|void)',
  ),
];

export function isInstructionLike(sentence: string): boolean {
  return INSTRUCTION_PATTERNS.some((entry) => entry.test(sentence));
}

export interface NeutralizeResult {
  text: string;
  removed: string[];
}

export function neutralizeInstructions(text: string): NeutralizeResult {
  const removed: string[] = [];
  const cleanedLines = text.split('\n').map((line) => {
    if (!isInstructionLike(line)) return line;
    const sentences = line.split(/(?<=[.!?:])\s+/);
    const kept: string[] = [];
    for (const sentence of sentences) {
      if (isInstructionLike(sentence)) removed.push(sentence.trim());
      else kept.push(sentence);
    }
    return kept.join(' ');
  });
  return { text: cleanedLines.join('\n'), removed };
}
