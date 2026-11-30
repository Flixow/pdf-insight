export function splitIntoChunks(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const blocks = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';
  const flush = () => {
    if (current.trim().length > 0) chunks.push(current.trim());
    current = '';
  };
  for (const block of blocks) {
    if (block.length > maxChars) {
      flush();
      for (let offset = 0; offset < block.length; offset += maxChars) {
        chunks.push(block.slice(offset, offset + maxChars));
      }
      continue;
    }
    if (current.length + block.length + 2 > maxChars) flush();
    current += (current.length > 0 ? '\n\n' : '') + block;
  }
  flush();
  return chunks;
}
