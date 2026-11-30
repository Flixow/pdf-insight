import { z } from 'zod';
import { analysisSchema, type Analysis } from '../../shared/schema';

const STORAGE_KEY = 'pdf-insight:history:v1';
export const HISTORY_LIMIT = 10;

const entrySchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  analysis: analysisSchema,
});

export type HistoryEntry = z.infer<typeof entrySchema>;

export function parseHistory(raw: string | null): HistoryEntry[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const entries: HistoryEntry[] = [];
    for (const candidate of parsed) {
      const result = entrySchema.safeParse(candidate);
      if (result.success) entries.push(result.data);
    }
    return entries.slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

export function addEntry(
  entries: readonly HistoryEntry[],
  analysis: Analysis,
  now: Date,
): HistoryEntry[] {
  const entry: HistoryEntry = {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now.toISOString(),
    analysis,
  };
  return [entry, ...entries].slice(0, HISTORY_LIMIT);
}

export function loadHistory(): HistoryEntry[] {
  try {
    return parseHistory(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveHistory(entries: readonly HistoryEntry[]): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}
