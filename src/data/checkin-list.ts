import { isBookBarcode, isIsbn13, isJapaneseProductCode } from './barcode';
import { bookCodes, findSameBook, isbnKey, newId, titleKey, withCode } from './library';
import type { NewBook } from './store';
import { mergeBookTopics, mergeSeries, normalizeBookTopics, normalizeSeries } from './topics';
import type { HoldingStatus, LibraryBook } from './types';

export const MAX_CHECKIN_TIMES = 20;

/** One book queued in the unified check-in list (1 to many books, via barcode scan or title). */
export type CheckinItem = {
  id: string;
  code?: string;
  /**
   * looking: barcode lookup running
   * known: already on the family shelf
   * found: looked up online (new book)
   * missing: barcode lookup failed; needs a title (or picking a shelf book to remember this barcode)
   * manual: new book added by typing its title
   */
  status: 'looking' | 'known' | 'found' | 'missing' | 'manual';
  /** When status is 'missing', distinguishes a non-ISBN barcode (e.g. Japanese magazine code) from an ISBN. */
  missingKind?: 'isbn' | 'other';
  /** Whether the inline detail editor (title, author, cover, language, series, topics) is expanded. */
  editing?: boolean;
  book: NewBook;
  times: number;
};

function toNewBook(book: LibraryBook): NewBook {
  const { id: _id, addedAt: _addedAt, ...rest } = book;
  return rest;
}

/** True when typed text looks like an ISBN or EAN barcode (8–13 digits, optional hyphens or trailing X). */
export function looksLikeCode(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || !/^[\d\s-]+[\dXx]$/.test(trimmed)) return false;
  const clean = isbnKey(trimmed) ?? '';
  return clean.length >= 8 && clean.length <= 13;
}

/**
 * Adds a scanned or typed barcode to the top of the list unless that barcode is already listed.
 * Returns `addedCode` when an online lookup should run for the newly added barcode.
 */
export function addCodeItem(
  items: CheckinItem[],
  raw: string,
  library: LibraryBook[],
  defaultHolding: HoldingStatus = 'owned',
  defaultDueDate?: string | null,
): { items: CheckinItem[]; addedCode?: string } {
  const code = isbnKey(raw);
  if (!code) return { items };
  if (items.some((i) => i.code === code || bookCodes(i.book).includes(code))) return { items };

  const own = library.find((b) => bookCodes(b).includes(code));
  if (own) {
    const key = titleKey(own.title);
    const sameIdx = items.findIndex((i) => i.book.title && titleKey(i.book.title) === key);
    if (sameIdx >= 0) {
      const next = items.map((item, idx) => {
        if (idx !== sameIdx) return item;
        const merged = withCode(withCode(own, item.code), code);
        return {
          ...item,
          code: item.code ?? code,
          status: 'known' as const,
          book: { ...toNewBook(merged), coverUrl: merged.coverUrl ?? item.book.coverUrl },
        };
      });
      return { items: next };
    }
    return {
      items: [
        {
          id: `code:${code}`,
          code,
          status: 'known',
          book: toNewBook(withCode(own, code)),
          times: 1,
        },
        ...items,
      ],
    };
  }

  return {
    items: [
      {
        id: `code:${code}`,
        code,
        status: 'looking',
        book: {
          title: '',
          author: '',
          language: isJapaneseProductCode(code) ? 'ja' : 'zh',
          holdingStatus: defaultHolding,
          library:
            defaultHolding === 'library'
              ? { source: 'tpml', dueDate: defaultDueDate ?? null }
              : defaultHolding === 'owned'
                ? { source: 'owned', dueDate: null }
                : undefined,
          isbn: code,
        },
        times: 1,
      },
      ...items,
    ],
    addedCode: code,
  };
}

/**
 * Adds a book already on the family shelf to the check-in list.
 * If the same book is already in the list, bumps its read count by 1 (up to MAX_CHECKIN_TIMES).
 */
export function addLibraryItem(items: CheckinItem[], book: LibraryBook): CheckinItem[] {
  const codes = bookCodes(book);
  const key = titleKey(book.title);
  const existingIdx = items.findIndex(
    (i) => (i.book.title && titleKey(i.book.title) === key) || (i.code !== undefined && codes.includes(i.code)),
  );
  if (existingIdx >= 0) {
    return items.map((item, idx) =>
      idx === existingIdx ? { ...item, times: Math.min(MAX_CHECKIN_TIMES, item.times + 1) } : item,
    );
  }
  return [{ id: `lib:${book.id}`, code: book.isbn, status: 'known', book: toNewBook(book), times: 1 }, ...items];
}

/**
 * Adds a book by typed title: matches an existing family book when the title matches,
 * otherwise adds it as a new manual book (defaulting to `holdingStatus: 'owned'` and `language: 'zh'`).
 */
export function addTitleItem(
  items: CheckinItem[],
  rawTitle: string,
  library: LibraryBook[],
  defaultHolding: HoldingStatus = 'owned',
  defaultDueDate?: string | null,
): CheckinItem[] {
  const title = rawTitle.trim();
  if (!title) return items;
  const own = findSameBook(library, { title });
  if (own) return addLibraryItem(items, own);

  const key = titleKey(title);
  const existingIdx = items.findIndex((i) => i.book.title && titleKey(i.book.title) === key);
  if (existingIdx >= 0) {
    return items.map((item, idx) =>
      idx === existingIdx ? { ...item, times: Math.min(MAX_CHECKIN_TIMES, item.times + 1) } : item,
    );
  }
  return [
    {
      id: `manual:${newId()}`,
      status: 'manual',
      book: {
        title,
        author: '',
        language: 'zh',
        holdingStatus: defaultHolding,
        library:
          defaultHolding === 'library'
            ? { source: 'tpml', dueDate: defaultDueDate ?? null }
            : defaultHolding === 'owned'
              ? { source: 'owned', dueDate: null }
              : undefined,
      },
      times: 1,
    },
    ...items,
  ];
}

/** Marks a barcode item as missing after lookup fails, noting non-ISBN barcodes (e.g. magazine codes). */
export function markCodeMissing(items: CheckinItem[], code: string): CheckinItem[] {
  const other = isBookBarcode(code) && !isIsbn13(code);
  return items.map((item) =>
    item.code === code && item.status === 'looking'
      ? {
          ...item,
          status: 'missing',
          missingKind: other ? 'other' : 'isbn',
          book: { ...item.book, language: isJapaneseProductCode(code) ? 'ja' : item.book.language },
        }
      : item,
  );
}

/** Assigns a family shelf book to an unfound barcode item while preserving its barcode for future scans. */
export function pickShelfBookForItem(items: CheckinItem[], itemId: string, picked: LibraryBook): CheckinItem[] {
  return items.map((item) => {
    if (item.id !== itemId) return item;
    const merged = withCode(picked, item.code);
    return {
      ...item,
      status: 'known',
      missingKind: undefined,
      editing: false,
      book: { ...toNewBook(merged), coverUrl: merged.coverUrl ?? item.book.coverUrl },
    };
  });
}

/**
 * Books ready to check in, ordered oldest-added first.
 * Items that resolve to the same book (by title or barcode) are merged with their read counts summed.
 */
export function readyCheckinItems(items: CheckinItem[]): { book: NewBook; times: number }[] {
  const byKey = new Map<string, number>();
  const out: { book: NewBook; times: number }[] = [];
  for (const item of [...items].reverse()) {
    const title = item.book.title.trim();
    if (item.status === 'looking' || !title) continue;
    const tKey = `t:${titleKey(title)}`;
    const codes = bookCodes(item.book).map((c) => `i:${c}`);
    let existing = byKey.get(tKey);
    if (existing === undefined) {
      for (const k of codes) {
        existing = byKey.get(k);
        if (existing !== undefined) break;
      }
    }
    if (existing !== undefined) {
      const target = out[existing];
      target.times = Math.min(MAX_CHECKIN_TIMES, target.times + item.times);
      const extraCodes = bookCodes(item.book).filter((c) => !bookCodes(target.book).includes(c));
      if (extraCodes.length) {
        if (!target.book.isbn) {
          target.book.isbn = extraCodes[0];
          const rest = extraCodes.slice(1);
          if (rest.length) target.book.codes = [...(target.book.codes ?? []), ...rest];
        } else {
          target.book.codes = [...(target.book.codes ?? []), ...extraCodes];
        }
      }
      if (!target.book.coverUrl && item.book.coverUrl) target.book.coverUrl = item.book.coverUrl;
      if (!target.book.author && item.book.author.trim()) target.book.author = item.book.author.trim();
      if (!target.book.holdingStatus && item.book.holdingStatus) target.book.holdingStatus = item.book.holdingStatus;
      if (!target.book.isBilingual && item.book.isBilingual) target.book.isBilingual = true;
      const mergedSeries = mergeSeries(target.book.series, item.book.series);
      if (mergedSeries) target.book.series = mergedSeries;
      const mergedTopics = mergeBookTopics(target.book.topics, item.book.topics);
      if (mergedTopics) target.book.topics = mergedTopics;
      byKey.set(tKey, existing);
      for (const k of codes) byKey.set(k, existing);
      continue;
    }
    const idx = out.length;
    byKey.set(tKey, idx);
    for (const k of codes) byKey.set(k, idx);
    out.push({
      book: {
        ...item.book,
        title,
        author: item.book.author.trim(),
        series: normalizeSeries(item.book.series),
        topics: normalizeBookTopics(item.book.topics),
      },
      times: item.times,
    });
  }
  return out;
}
