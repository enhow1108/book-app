import { newestFirst, recentBooks } from './dates';
import type { BookStats } from './history';
import { bookHoldingStatus, isOnHand } from './holding';
import { bookLanguage } from './language';
import { byTitle, searchKey } from './search';
import { compareBySeriesVolume, seriesName } from './topics';
import type { Book, BookLanguage, HoldingStatus, ReadingLog } from './types';

export type ShelfSort = 'recent' | 'added' | 'most' | 'title';

export const SHELF_SORTS: readonly { value: ShelfSort; label: string }[] = [
  { value: 'recent', label: '最近讀的' },
  { value: 'added', label: '最新加入' },
  { value: 'most', label: '讀最多次' },
  { value: 'title', label: '書名順序' },
];

export type ShelfFilterState = {
  /** Shortcut: holdingStatus is 'owned' or 'library' (excludes 'gone' and 'unknown'). */
  onHandOnly: boolean;
  holdingStatus: 'all' | HoldingStatus;
  readStatus: 'all' | 'read' | 'unread';
  /** Multi-select primary languages (union within languages). */
  languages: BookLanguage[];
  /** Multi-select topic tags (intersection across chosen tags). */
  topics: string[];
  /** Single-select series name; when chosen, results sort by volume ascending. */
  series?: string;
};

export const EMPTY_SHELF_FILTER: ShelfFilterState = {
  onHandOnly: false,
  holdingStatus: 'all',
  readStatus: 'all',
  languages: [],
  topics: [],
  series: undefined,
};

/** Number of active filter selections (used for the `篩選 (N)` badge). */
export function countActiveFilters(filter: ShelfFilterState): number {
  return (
    (filter.onHandOnly ? 1 : 0) +
    (filter.holdingStatus !== 'all' ? 1 : 0) +
    (filter.readStatus !== 'all' ? 1 : 0) +
    filter.languages.length +
    filter.topics.length +
    (filter.series ? 1 : 0)
  );
}

/** Tests whether one book matches all active shelf filter criteria (intersection across categories). */
export function matchesShelfFilter(
  book: Book,
  filter: ShelfFilterState,
  isRead: (id: string) => boolean,
  query: string,
): boolean {
  if (filter.onHandOnly && !isOnHand(book)) return false;
  if (filter.holdingStatus !== 'all' && bookHoldingStatus(book) !== filter.holdingStatus) return false;
  if (filter.readStatus !== 'all' && (filter.readStatus === 'read') !== isRead(book.id)) return false;
  if (filter.languages.length > 0 && !filter.languages.includes(bookLanguage(book))) return false;
  if (filter.topics.length > 0) {
    const bookTopics = book.topics ?? [];
    if (!filter.topics.every((t) => bookTopics.includes(t))) return false;
  }
  const bookSeries = seriesName(book.series);
  if (filter.series && bookSeries !== filter.series) return false;
  if (query) {
    const haystack = searchKey(
      `${book.title} ${book.author} ${book.isbn ?? ''} ${bookSeries ?? ''} ${(book.topics ?? []).join(' ')}`,
    );
    if (!haystack.includes(query)) return false;
  }
  return true;
}

/**
 * Sorts and filters bookshelf books.
 * When a specific `series` is selected, results are sorted by `series.volume` ascending (nulls last).
 */
export function filterAndSortShelfBooks(
  books: readonly Book[],
  filter: ShelfFilterState,
  sort: ShelfSort,
  search: string,
  isRead: (id: string) => boolean,
  allLogs: ReadingLog[],
  stats: Map<string, BookStats>,
): Book[] {
  const query = searchKey(search);
  const filtered = books.filter((b) => matchesShelfFilter(b, filter, isRead, query));
  if (filter.series) return [...filtered].sort(compareBySeriesVolume);
  if (sort === 'title') return [...filtered].sort(byTitle);
  if (sort === 'recent') return recentBooks(filtered, allLogs);
  if (sort === 'added') return [...filtered].sort((a, b) => newestFirst(a.addedAt, b.addedAt));
  return [...filtered].sort((a, b) => (stats.get(b.id)?.times ?? 0) - (stats.get(a.id)?.times ?? 0));
}
