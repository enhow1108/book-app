import { byTitle } from './search';
import type {
  AvoidInfo,
  AvoidType,
  BookLibraryInfo,
  BookRating,
  Child,
  LibraryBook,
  LibrarySource,
} from './types';

export const RATINGS: readonly { value: BookRating; emoji: string; label: string }[] = [
  { value: 'love', emoji: '❤️', label: '超愛' },
  { value: 'like', emoji: '👍', label: '喜歡' },
  { value: 'neutral', emoji: '😐', label: '普通' },
  { value: 'dislike', emoji: '👎', label: '不愛' },
];

export const AVOID_TYPES: readonly { value: AvoidType; label: string }[] = [
  { value: 'permanent', label: '永久避雷' },
  { value: 'too_early', label: '太早，之後再看' },
];

export const LIBRARY_SOURCES: readonly { value: LibrarySource; label: string }[] = [
  { value: 'tpml', label: '北市圖' },
  { value: 'owned', label: '自有' },
  { value: 'other', label: '其他' },
];

const DEFAULT_RATING_SLOTS: readonly { key: string; label: string }[] = [
  { key: 'xinyi', label: '心譯' },
  { key: 'hanhan', label: '瀚瀚' },
];

/** Stable rating key for a child profile: maps 心譯 → 'xinyi', 瀚瀚 → 'hanhan', other children → child.id. */
export function ratingKeyForChild(child: Pick<Child, 'id' | 'name'>): string {
  const name = child.name.trim();
  if (name.includes('心譯') || name.includes('大心')) return 'xinyi';
  if (name.includes('瀚') || name.includes('中心')) return 'hanhan';
  return child.id;
}

/** Rating rows shown in BookDetail: one row per child profile, defaulting to 心譯 & 瀚瀚 when empty. */
export function ratingSlots(children: readonly Pick<Child, 'id' | 'name'>[]): { key: string; label: string }[] {
  if (children.length === 0) return [...DEFAULT_RATING_SLOTS];
  const seen = new Set<string>();
  const out: { key: string; label: string }[] = [];
  for (const child of children) {
    const key = ratingKeyForChild(child);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label: child.name });
  }
  return out;
}

/** Resolves a child's rating on a book, defaulting to 'neutral' (普通). */
export function bookRatingFor(book: Pick<LibraryBook, 'ratings'>, key: string): BookRating {
  return book.ratings?.[key] ?? 'neutral';
}

/** True when any child has rated this book 'love' (❤️ 超愛). */
export function hasLoveRating(book: Pick<LibraryBook, 'ratings'>): boolean {
  return Object.values(book.ratings ?? {}).includes('love');
}

/** Names of children who rated this book ❤️ 超愛. */
export function lovedByNames(book: Pick<LibraryBook, 'ratings'>, children: readonly Pick<Child, 'id' | 'name'>[]): string[] {
  const slots = ratingSlots(children);
  const slotByKey = new Map(slots.map((s) => [s.key, s.label]));
  const out: string[] = [];
  for (const [key, value] of Object.entries(book.ratings ?? {})) {
    if (value !== 'love') continue;
    const label = slotByKey.get(key) ?? (key === 'xinyi' ? '心譯' : key === 'hanhan' ? '瀚瀚' : undefined);
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}

/** Splits an author string (e.g. "Valerie Thomas, Korky Paul" or "山田花子、田中一郎") into clean individual author names. */
export function parseAuthors(author?: string, authors?: readonly string[]): string[] {
  const rawList = authors?.length ? [...authors] : (author ?? '').split(/[、，,/／&＆;；]+|\s+and\s+/i);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of rawList) {
    const name = part.trim();
    if (!name) continue;
    const key = authorKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export const authorKey = (name: string) => name.normalize('NFKC').trim().toLowerCase();

/** Individual clickable author names for any book (supports both `authors[]` and legacy `author` string). */
export function bookAuthors(book: Pick<LibraryBook, 'author' | 'authors'>): string[] {
  return parseAuthors(book.author, book.authors);
}

/** Plain-text list of read books by a given author, sorted alphabetically by title (no covers). */
export function readBooksByAuthor<B extends LibraryBook>(
  library: readonly B[],
  authorName: string,
  isRead: (bookId: string) => boolean,
): B[] {
  const target = authorKey(authorName);
  if (!target) return [];
  return library
    .filter((b) => isRead(b.id) && bookAuthors(b).some((a) => authorKey(a) === target))
    .sort(byTitle);
}

export function isValidDayKey(raw?: string | null): raw is string {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function normalizeAvoidInfo(info?: AvoidInfo | null): AvoidInfo | undefined {
  if (!info) return undefined;
  const type: AvoidType = info.type === 'too_early' ? 'too_early' : 'permanent';
  const reason = info.reason?.trim() || undefined;
  const revisitAfter = type === 'too_early' && isValidDayKey(info.revisitAfter?.trim()) ? info.revisitAfter!.trim() : undefined;
  return { type, ...(reason ? { reason } : {}), ...(revisitAfter ? { revisitAfter } : {}) };
}

export function normalizeLibraryInfo(info?: BookLibraryInfo | null): BookLibraryInfo | undefined {
  if (!info) return undefined;
  const source: LibrarySource = info.source === 'tpml' || info.source === 'owned' || info.source === 'other' ? info.source : 'other';
  const dueDate = isValidDayKey(info.dueDate?.trim()) ? info.dueDate!.trim() : null;
  return { source, dueDate };
}

/** Resolves effective library source, falling back cleanly from legacy holdingStatus. */
export function bookLibrarySource(book: Pick<LibraryBook, 'library' | 'holdingStatus'>): LibrarySource | undefined {
  if (book.library?.source) return book.library.source;
  if (book.holdingStatus === 'owned') return 'owned';
  if (book.holdingStatus === 'library') return 'tpml';
  return undefined;
}

/** True when a book should display the minimal library icon badge on its cover. */
export function isCurrentlyBorrowed(book: Pick<LibraryBook, 'holdingStatus' | 'library'>): boolean {
  return book.holdingStatus === 'library' || (book.library?.source === 'tpml' && Boolean(book.library?.dueDate));
}
