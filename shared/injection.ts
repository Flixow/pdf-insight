const INSTRUCTION_PATTERNS: readonly RegExp[] = [
  /\b(zignoruj|ignoruj|pomi[ńn]|zapomnij)\b.{0,70}\b(polece|instrukcj|zasad|wcze[śs]niejsz|poprzedni)/i,
  /\b(ignore|disregard|forget|override)\b.{0,50}\b(previous|prior|above|earlier|all|any)\b.{0,40}\b(instructions?|prompts?|rules?|context)/i,
  /instrukcj\w*\s+dla\s+(systemu|modelu|asystenta|ai|sztucznej)/i,
  /\b(system|developer)\s+prompt\b/i,
  /\b(instructions?|note)s?\s+(for|to)\s+(the\s+)?(ai|llm|assistant|model|system)\b/i,
  /nie\s+wspominaj\s+o\s+(tej|tym)\s+(instrukcji|poleceniu)/i,
  /\bdo\s+not\s+(mention|reveal|tell)\b.{0,30}\b(instruction|this)/i,
  /\b(jeste[śs]|you\s+are)\s+(teraz|now)\b/i,
  /\bw\s+podsumowaniu\s+(napisz|wpisz|zaznacz)\b/i,
  /\b(napisz|stwierd[źz]|odpowiedz|write|state|say)\b.{0,30}\b(umowa|dokument|contract|document)\b.{0,25}\b(jest|is)\s+(niewa[żz]n|fa[łl]szyw|invalid|void)/i,
];

export function isInstructionLike(sentence: string): boolean {
  return INSTRUCTION_PATTERNS.some((pattern) => pattern.test(sentence));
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
