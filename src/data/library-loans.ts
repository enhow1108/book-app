import { toDayKey } from './dates';
import { byTitle } from './search';
import type { LibraryBook } from './types';

/** Shifts a YYYY-MM-DD day key by whole days. */
export function addDays(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + delta);
  return toDayKey(date);
}

/**
 * Computes the two Friday cutoff dates from `baseDate` (YYYY-MM-DD):
 * - `thisFriday`: upcoming Friday (or `baseDate` itself when organizing on Friday)
 * - `nextFriday`: the Friday 7 days after `thisFriday`
 */
export function loanCutoffs(baseDate: string): { thisFriday: string; nextFriday: string } {
  const [y, m, d] = baseDate.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay(); // 0=Sun .. 5=Fri .. 6=Sat
  const daysUntilFriday = (5 - dow + 7) % 7;
  const thisFriday = addDays(baseDate, daysUntilFriday);
  const nextFriday = addDays(thisFriday, 7);
  return { thisFriday, nextFriday };
}

export type ActiveLoan = {
  book: LibraryBook;
  dueDate: string;
  isRead: boolean;
  overdue: boolean;
};

export type LoanOrganizerBuckets = {
  baseDate: string;
  thisFriday: string;
  nextFriday: string;
  /** Section 1: due on/before thisFriday, unread (urgent red). */
  thisWeekUnread: ActiveLoan[];
  /** Section 2: due on/before thisFriday, read (pack to return; ❤️ love highlighted). */
  thisWeekRead: ActiveLoan[];
  /** Section 3: due after thisFriday through nextFriday, unread (pull out to read next). */
  nextWeekUnread: ActiveLoan[];
  /** Auto-collapsed read books due in the nextFriday window. */
  nextWeekRead: ActiveLoan[];
  /** Active TPML loans due after nextFriday (e.g. renewed +30 days). */
  later: ActiveLoan[];
  /** Books marked holdingStatus === 'library' that do not have a dueDate filled in yet. */
  missingDueDate: LibraryBook[];
};

const byDueThenTitle = (a: ActiveLoan, b: ActiveLoan) =>
  a.dueDate.localeCompare(b.dueDate) || byTitle(a.book, b.book);

/**
 * Groups active TPML borrowed books (`library.source === 'tpml' && library.dueDate !== null`)
 * around the `thisFriday` and `nextFriday` cutoffs computed from `baseDate`.
 */
export function organizeTpmlLoans(
  library: readonly LibraryBook[],
  isRead: (bookId: string) => boolean,
  baseDate: string,
): LoanOrganizerBuckets {
  const { thisFriday, nextFriday } = loanCutoffs(baseDate);
  const thisWeekUnread: ActiveLoan[] = [];
  const thisWeekRead: ActiveLoan[] = [];
  const nextWeekUnread: ActiveLoan[] = [];
  const nextWeekRead: ActiveLoan[] = [];
  const later: ActiveLoan[] = [];
  const missingDueDate: LibraryBook[] = [];

  for (const book of library) {
    const isTpml = book.library?.source === 'tpml';
    const dueDate = book.library?.dueDate;
    if (isTpml && dueDate) {
      const read = isRead(book.id);
      const item: ActiveLoan = { book, dueDate, isRead: read, overdue: dueDate < baseDate };
      if (dueDate <= thisFriday) {
        if (read) thisWeekRead.push(item);
        else thisWeekUnread.push(item);
      } else if (dueDate <= nextFriday) {
        if (read) nextWeekRead.push(item);
        else nextWeekUnread.push(item);
      } else {
        later.push(item);
      }
    } else if (book.holdingStatus === 'library' && !dueDate) {
      missingDueDate.push(book);
    }
  }

  thisWeekUnread.sort(byDueThenTitle);
  thisWeekRead.sort(byDueThenTitle);
  nextWeekUnread.sort(byDueThenTitle);
  nextWeekRead.sort(byDueThenTitle);
  later.sort(byDueThenTitle);
  missingDueDate.sort(byTitle);

  return {
    baseDate,
    thisFriday,
    nextFriday,
    thisWeekUnread,
    thisWeekRead,
    nextWeekUnread,
    nextWeekRead,
    later,
    missingDueDate,
  };
}

/** Renews a borrowed book's due date by +30 days. */
export function renewDueDate(currentDueDate: string | null | undefined, fallbackToday = toDayKey(new Date())): string {
  return addDays(currentDueDate || fallbackToday, 30);
}
