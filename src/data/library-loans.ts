import { isValidDayKey } from './book-meta';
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
 * Computes the default two Friday cutoff dates from `baseDate` (YYYY-MM-DD):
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

export type LoanCutoffOverrides = {
  /** Optional custom first cutoff date (YYYY-MM-DD) for "本週必還". */
  first?: string | null;
  /** Optional custom second cutoff date (YYYY-MM-DD) for "下週到期". */
  second?: string | null;
};

/**
 * Resolves effective first/second cutoffs from `baseDate` plus optional user overrides.
 * When only `first` is overridden, `second` automatically follows as `first + 7` days.
 */
export function resolveLoanCutoffs(
  baseDate: string,
  overrides?: LoanCutoffOverrides,
): { thisFriday: string; nextFriday: string; isCustom: boolean } {
  const defaults = loanCutoffs(baseDate);
  const first = overrides?.first && isValidDayKey(overrides.first) ? overrides.first : defaults.thisFriday;
  const fallbackSecond = addDays(first, 7);
  let second = overrides?.second && isValidDayKey(overrides.second) ? overrides.second : fallbackSecond;
  if (second < first) second = first;
  const isCustom = first !== defaults.thisFriday || second !== defaults.nextFriday;
  return { thisFriday: first, nextFriday: second, isCustom };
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
  isCustom: boolean;
  /** Section 1: due on/before first cutoff, unread (urgent red). */
  thisWeekUnread: ActiveLoan[];
  /** Section 2: due on/before first cutoff, read (pack to return; ❤️ love highlighted). */
  thisWeekRead: ActiveLoan[];
  /** Section 3: due after first cutoff through second cutoff, unread (pull out to read next). */
  nextWeekUnread: ActiveLoan[];
  /** Auto-collapsed read books due in the second cutoff window. */
  nextWeekRead: ActiveLoan[];
  /** Active TPML loans due after second cutoff (e.g. renewed +30 days). */
  later: ActiveLoan[];
  /** Books marked holdingStatus === 'library' that do not have a dueDate filled in yet. */
  missingDueDate: LibraryBook[];
};

const byDueThenTitle = (a: ActiveLoan, b: ActiveLoan) =>
  a.dueDate.localeCompare(b.dueDate) || byTitle(a.book, b.book);

/**
 * Groups active TPML borrowed books (`library.source === 'tpml' && library.dueDate !== null`)
 * around the first and second cutoffs computed from `baseDate` (with optional user overrides).
 */
export function organizeTpmlLoans(
  library: readonly LibraryBook[],
  isRead: (bookId: string) => boolean,
  baseDate: string,
  cutoffs?: LoanCutoffOverrides,
): LoanOrganizerBuckets {
  const { thisFriday, nextFriday, isCustom } = resolveLoanCutoffs(baseDate, cutoffs);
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
    isCustom,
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
