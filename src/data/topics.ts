import { byTitle } from './search';
import type { BookSeries, TopicTag } from './types';

/**
 * Built-in default topic tags (`topics` initial options).
 * Reference hints are displayed only while picking/managing tags;
 * books strictly store the short `name` (e.g. '情緒', '民主', '數學').
 * Series / book sets must NOT be added as topic tags — they belong in `book.series`.
 */
export const DEFAULT_TOPICS: readonly TopicTag[] = [
  { id: 'builtin:emotion', name: '情緒', hint: '情緒覺察、自信、害怕、同理心、人際與友誼', order: 0 },
  { id: 'builtin:democracy', name: '民主', hint: '公民意識、平等、多元尊重、環保、社會議題', order: 1 },
  { id: 'builtin:math', name: '數學', hint: '數感、空間、邏輯、時間、規律、圖形', order: 2 },
  { id: 'builtin:science', name: '科普自然', hint: '動物、植物、天文、身體、交通工具、科學原理', order: 3 },
  { id: 'builtin:habits', name: '生活習慣', hint: '作息、刷牙如廁、飲食、安全、禮貌、手足相處', order: 4 },
  { id: 'builtin:adventure', name: '幽默冒險', hint: '純趣味、想像力、偵探懸疑、日常搞笑、冒險故事', order: 5 },
  { id: 'builtin:character', name: '品格成長', hint: '誠實、勇氣、分享、合作、面對失敗與挫折', order: 6 },
  { id: 'builtin:history', name: '歷史文化', hint: '節慶習俗、世界各國、歷史人物、神話傳說', order: 7 },
  { id: 'builtin:art', name: '藝術美感', hint: '顏色形狀、音樂、繪畫、創意、觀察力', order: 8 },
  { id: 'builtin:language', name: '語文認知', hint: '字彙啟蒙、注音韻文、找找書、翻翻書、互動遊戲書', order: 9 },
];

const BUILTIN_IDS = new Set(DEFAULT_TOPICS.map((t) => t.id));

export const isBuiltinTopicId = (id: string) => BUILTIN_IDS.has(id);

/** Loose comparison key for topic names so full-width / case / extra spaces don't create duplicates. */
export const topicKey = (name: string) => name.normalize('NFKC').trim().toLowerCase();

export const normalizeTopicName = (raw: string) => raw.trim();

export const normalizeTopicHint = (raw?: string) => raw?.trim() || undefined;

/** Trims and deduplicates a book's short topic names; returns undefined when empty. */
export function normalizeBookTopics(topics?: readonly string[]): string[] | undefined {
  if (!topics?.length) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of topics) {
    const name = normalizeTopicName(raw);
    if (!name) continue;
    const key = topicKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.length ? out : undefined;
}

/** Merges two topic lists into one deduplicated short-name list (preserving existing order first). */
export function mergeBookTopics(a?: readonly string[], b?: readonly string[]): string[] | undefined {
  if (!a?.length && !b?.length) return undefined;
  return normalizeBookTopics([...(a ?? []), ...(b ?? [])]);
}

/** Parses an optional volume string or number into a non-negative number or null. */
export function parseSeriesVolume(raw?: number | string | null): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;
  const clean = raw.normalize('NFKC').trim();
  if (!clean) return null;
  const num = Number(clean);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

/**
 * Normalizes a book's series value (supporting both the structured `{ name, volume }` object
 * and legacy plain-string series values transparently).
 */
export function normalizeSeries(raw?: BookSeries | string | null): BookSeries | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') {
    const name = raw.trim();
    return name ? { name, volume: null } : undefined;
  }
  const name = raw.name?.trim();
  if (!name) return undefined;
  return { name, volume: parseSeriesVolume(raw.volume) };
}

export const seriesName = (raw?: BookSeries | string | null): string | undefined => normalizeSeries(raw)?.name;

export const seriesVolume = (raw?: BookSeries | string | null): number | null => normalizeSeries(raw)?.volume ?? null;

export function formatSeries(raw?: BookSeries | string | null): string | undefined {
  const s = normalizeSeries(raw);
  if (!s) return undefined;
  return s.volume !== null && s.volume !== undefined ? `${s.name} 第${s.volume}集` : s.name;
}

export function sameSeries(a?: BookSeries | string | null, b?: BookSeries | string | null): boolean {
  const na = normalizeSeries(a);
  const nb = normalizeSeries(b);
  if (!na && !nb) return true;
  if (!na || !nb) return false;
  return na.name === nb.name && (na.volume ?? null) === (nb.volume ?? null);
}

/** Merges existing and incoming series, filling missing series name or volume without clobbering existing data. */
export function mergeSeries(
  existing?: BookSeries | string | null,
  incoming?: BookSeries | string | null,
): BookSeries | undefined {
  const a = normalizeSeries(existing);
  const b = normalizeSeries(incoming);
  if (!a) return b;
  if (!b) return a;
  if (a.name === b.name && (a.volume === null || a.volume === undefined) && b.volume !== null && b.volume !== undefined) {
    return { name: a.name, volume: b.volume };
  }
  return a;
}

/** Sorts books inside a series by volume ascending (books without a volume go last), then by title. */
export function compareBySeriesVolume<B extends { title: string; series?: BookSeries | string }>(a: B, b: B): number {
  const va = seriesVolume(a.series);
  const vb = seriesVolume(b.series);
  if (va !== null && vb !== null && va !== vb) return va - vb;
  if (va !== null && vb === null) return -1;
  if (va === null && vb !== null) return 1;
  return byTitle(a, b);
}

/** Parses a multi-tag CSV cell such as "情緒、品格成長" or "數學/科普自然". */
export function parseTopicCell(raw: string): string[] | undefined {
  if (!raw.trim()) return undefined;
  return normalizeBookTopics(raw.split(/[、,，/|；;]+/));
}

/**
 * Resolves the active topic tag list from the built-in defaults plus any user overrides / custom tags.
 * Keeping only user modifications in storage avoids unnecessary writes/sync ops on fresh installs.
 */
export function resolveTopics(stored: readonly TopicTag[]): TopicTag[] {
  const byId = new Map(stored.map((t) => [t.id, t]));
  const out: TopicTag[] = [];
  for (const builtin of DEFAULT_TOPICS) {
    const override = byId.get(builtin.id);
    if (override?.deleted) continue;
    out.push(override ? { ...builtin, ...override, deleted: undefined } : builtin);
  }
  for (const row of stored) {
    if (BUILTIN_IDS.has(row.id) || row.deleted) continue;
    out.push(row);
  }
  return out.sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER));
}

/** Next display order value for appending a newly created topic tag. */
export function nextTopicOrder(stored: readonly TopicTag[]): number {
  const all = [...DEFAULT_TOPICS, ...stored];
  return all.reduce((max, t) => Math.max(max, t.order ?? -1), -1) + 1;
}

/** Renames a topic tag across books, keeping untouched book objects identical for minimal diffs/sync. */
export function renameTopicInBooks<B extends { topics?: string[] }>(books: B[], oldName: string, newName: string): B[] {
  if (oldName === newName) return books;
  let changed = false;
  const next = books.map((book) => {
    if (!book.topics?.includes(oldName)) return book;
    changed = true;
    const topics = normalizeBookTopics(book.topics.map((t) => (t === oldName ? newName : t)));
    return { ...book, topics };
  });
  return changed ? next : books;
}

/** Removes a deleted topic tag from books, keeping untouched book objects identical. */
export function removeTopicFromBooks<B extends { topics?: string[] }>(books: B[], name: string): B[] {
  let changed = false;
  const next = books.map((book) => {
    if (!book.topics?.includes(name)) return book;
    changed = true;
    const topics = normalizeBookTopics(book.topics.filter((t) => t !== name));
    return { ...book, topics };
  });
  return changed ? next : books;
}

/** Unique non-empty series names across a library, sorted by book count (most used first) then name. */
export function allSeries(books: readonly { series?: BookSeries | string }[]): string[] {
  const counts = new Map<string, number>();
  for (const b of books) {
    const name = seriesName(b.series);
    if (!name) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hant'))
    .map(([name]) => name);
}
