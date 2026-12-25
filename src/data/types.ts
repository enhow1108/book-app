export type BookLanguage = 'zh' | 'en' | 'ja' | 'nan' | 'unassigned';

/** Current physical holding status of a book; older books without it count as 'unknown'. */
export type HoldingStatus = 'owned' | 'library' | 'gone' | 'unknown';

/** Series / book set metadata; `volume` is optional and used for ascending order within a series. */
export type BookSeries = {
  name: string;
  volume?: number | null;
};

/** Where a book is in the child's reading; books saved before statuses existed count as reading. */
export type BookStatus = 'want' | 'reading' | 'done';

/** Who did the reading. */
export type ReadingMode = 'self' | 'mom' | 'together';

/** A child profile under the parent's account. Kept minimal on purpose: no photos, no birthdays. */
export type Child = {
  id: string;
  name: string;
  age?: number;
  /** One of AVATARS. */
  avatar: string;
  /** Key of the page colour picked for this child, one of CHILD_COLORS; unset means one by their order. */
  color?: string;
};

/** A topic tag definition: short name stored on books, plus an optional reference hint shown when picking tags. */
export type TopicTag = {
  id: string;
  /** Short tag name stored on books, e.g. '情緒', '民主', '數學'. */
  name: string;
  /** Reference description shown only when selecting/managing tags, never stored in `book.topics`. */
  hint?: string;
  /** Display order; built-in topics use 0..9, custom topics append after. */
  order?: number;
  /** Marks a built-in topic as deleted so it stays hidden across sessions and cloud sync. */
  deleted?: boolean;
};

/** A book in the family library, shared by all children. */
export type LibraryBook = {
  id: string;
  title: string;
  author: string;
  /** Primary language used for 100%-sum monthly stats; missing values count as 'unassigned'. */
  language?: BookLanguage;
  /** Display-only flag for bilingual books; never double-counted in language stats. */
  isBilingual?: boolean;
  /** Current physical holding status; missing values count as 'unknown'. */
  holdingStatus?: HoldingStatus;
  isbn?: string;
  /** Other barcodes typed in for this book, e.g. another edition's ISBN or a magazine code, so scanning them finds it. */
  codes?: string[];
  /** A web address, or a cover photo stored as a JPEG data URI. */
  coverUrl?: string;
  publisher?: string;
  /** YYYY, YYYY-MM or YYYY-MM-DD. */
  publishedAt?: string;
  /** A reading level from another app, such as 小花生's 花生級別, kept as written. */
  level?: string;
  /** Topic tags for this book, stored strictly as short tag names (e.g. ['情緒', '數學']). */
  topics?: string[];
  /** Series / book set (`{ name, volume? }`); also accepts legacy plain strings transparently. */
  series?: BookSeries | string;
  /** When Google Books was last asked for a cover and had none, so it isn't asked again every time. */
  coverCheckedAt?: string;
  addedAt: string;
  /** Set when the book came from an import, so undoing the import can remove it. */
  importId?: string;
};

/** A book on one child's bookshelf. */
export type ShelfEntry = {
  /** `${childId}:${bookId}` */
  id: string;
  childId: string;
  bookId: string;
  status?: BookStatus;
  addedAt: string;
  importId?: string;
};

/** A library book as it sits on the active child's shelf. */
/** A family book as seen by one child; `shelved` is false for a book only a sibling has read so far. */
export type Book = LibraryBook & { childId: string; status?: BookStatus; shelved?: boolean };

export type ReadingLog = {
  id: string;
  childId: string;
  bookId: string;
  /** How many times the book was read; older logs without it count as once. */
  times?: number;
  mode?: ReadingMode;
  /** No longer recorded; kept so older logs still load. */
  minutes?: number;
  note?: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  importId?: string;
};

/** One run of the importer, kept so it can be undone. */
export type ImportRecord = {
  id: string;
  at: string;
  fileNames: string[];
  books: number;
  logs: number;
};
