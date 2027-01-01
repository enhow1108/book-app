import { isValidDayKey, normalizeLibraryInfo, parseAuthors } from './book-meta';
import { parseCsv, toCsv } from './csv';
import { bookHoldingStatus } from './holding';
import { bookLanguage } from './language';
import { normalizeBookTopics, normalizeSeries, parseSeriesVolume, seriesName, seriesVolume } from './topics';
import type { BookLanguage, BookLibraryInfo, HoldingStatus, LibraryBook, LibrarySource } from './types';

const CATALOG_FORMAT = 'xiaoshuchong-books';
const BACKUP_FORMAT = 'xiaoshuchong-backup';
const CATALOG_VERSION = 1;

export const CATALOG_CSV_HEADERS = [
  'id',
  'title',
  'author',
  'holdingStatus',
  'librarySource',
  'dueDate',
  'language',
  'isBilingual',
  'seriesName',
  'seriesVolume',
  'topics',
  'isbn',
] as const;

type CatalogJsonBook = {
  id: string;
  title?: string;
  author?: string;
  authors?: string[];
  holdingStatus?: HoldingStatus | string;
  librarySource?: LibrarySource | string;
  dueDate?: string | null;
  library?: { source?: LibrarySource | string; dueDate?: string | null } | null;
  language?: BookLanguage | string;
  isBilingual?: boolean | string;
  series?: LibraryBook['series'];
  seriesName?: string;
  seriesVolume?: number | string | null;
  topics?: string[] | string;
  isbn?: string;
};

/** Exports all books in the family library to a UTF-8 BOM CSV suitable for Excel / Google Sheets editing. */
export function exportCatalogCsv(books: readonly LibraryBook[]): string {
  const rows: string[][] = [
    [...CATALOG_CSV_HEADERS],
    ...books.map((b) => {
      const vol = seriesVolume(b.series);
      return [
        b.id,
        b.title,
        b.author,
        bookHoldingStatus(b),
        b.library?.source ?? '',
        b.library?.dueDate ?? '',
        bookLanguage(b),
        b.isBilingual ? 'true' : '',
        seriesName(b.series) ?? '',
        vol != null ? String(vol) : '',
        (b.topics ?? []).join('、'),
        b.isbn ?? '',
      ];
    }),
  ];
  return toCsv(rows);
}

/** Exports all books in the family library to a clean, editable JSON file. */
export function exportCatalogJson(books: readonly LibraryBook[]): string {
  const payload = {
    format: CATALOG_FORMAT,
    version: CATALOG_VERSION,
    exportedAt: new Date().toISOString(),
    books: books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      holdingStatus: bookHoldingStatus(b),
      library: b.library ? { source: b.library.source, dueDate: b.library.dueDate ?? null } : null,
      language: bookLanguage(b),
      isBilingual: Boolean(b.isBilingual),
      series: b.series ?? null,
      topics: b.topics ?? [],
      isbn: b.isbn ?? '',
    })),
  };
  return JSON.stringify(payload, null, 2);
}

function parseHolding(raw: unknown): HoldingStatus | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'owned' || s === '在家' || s === '在家（買的）' || s === '自有' || s === '買的') return 'owned';
  if (s === 'library' || s === '圖書館借閱中' || s === '借閱中' || s === '借閱' || s === '圖書館' || s === 'tpml') {
    return 'library';
  }
  if (s === 'gone' || s === '已離家' || s === '已歸還' || s === '離家' || s === '已送出' || s === '已賣出') {
    return 'gone';
  }
  if (s === 'unknown' || s === '未標記') return 'unknown';
  return undefined;
}

function parseSource(raw: unknown): LibrarySource | '' | undefined {
  if (raw === null) return '';
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return '';
  if (s === 'tpml' || s === '北市圖' || s === '圖書館' || s === '臺北市立圖書館' || s === '台北市立圖書館') {
    return 'tpml';
  }
  if (s === 'owned' || s === '自有' || s === '買的' || s === '在家') return 'owned';
  if (s === 'other' || s === '其他') return 'other';
  return undefined;
}

function parseLanguage(raw: unknown): BookLanguage | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'zh' || s === '中文' || s === '華語' || s === '國語') return 'zh';
  if (s === 'en' || s === '英文' || s === '英語') return 'en';
  if (s === 'ja' || s === '日文' || s === '日語') return 'ja';
  if (s === 'nan' || s === '台語' || s === '臺語' || s === '閩南語') return 'nan';
  if (s === 'unassigned' || s === '未分類') return 'unassigned';
  return undefined;
}

/** Accepts YYYY-MM-DD as well as Excel-formatted YYYY/M/D or YYYY-M-D. */
export function normalizeFlexibleDate(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (!m) return undefined;
  const day = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return isValidDayKey(day) ? day : undefined;
}

function parseBilingual(raw: unknown): boolean | undefined {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'false' || s === '0' || s === 'no' || s === '否') return false;
  if (s === 'true' || s === '1' || s === 'yes' || s === '是' || s === '雙語' || s === '雙語書') return true;
  return undefined;
}

function parseTopicList(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) return normalizeBookTopics(raw.map(String));
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return normalizeBookTopics(trimmed.split(/[、,;|／/]+/));
}

function sameTopics(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

function sameSeriesObj(a: LibraryBook['series'], b: LibraryBook['series']): boolean {
  return seriesName(a) === seriesName(b) && seriesVolume(a) === seriesVolume(b);
}

function sameLibraryObj(a: BookLibraryInfo | undefined, b: BookLibraryInfo | undefined): boolean {
  return (a?.source ?? undefined) === (b?.source ?? undefined) && (a?.dueDate ?? null) === (b?.dueDate ?? null);
}

export type CatalogChangeSample = {
  id: string;
  title: string;
  summary: string;
};

export type CatalogUpdatePlan = {
  totalRows: number;
  matched: number;
  changed: number;
  unchanged: number;
  unmatched: number;
  invalidDates: number;
  updates: Map<string, LibraryBook>;
  samples: CatalogChangeSample[];
};

const HEADER_ALIASES: Record<string, string> = {
  id: 'id',
  bookid: 'id',
  書籍id: 'id',
  title: 'title',
  書名: 'title',
  author: 'author',
  authors: 'author',
  作者: 'author',
  holdingstatus: 'holdingStatus',
  holding: 'holdingStatus',
  目前狀態: 'holdingStatus',
  狀態: 'holdingStatus',
  librarysource: 'librarySource',
  source: 'librarySource',
  來源: 'librarySource',
  duedate: 'dueDate',
  due: 'dueDate',
  到期日: 'dueDate',
  language: 'language',
  語言: 'language',
  主語言: 'language',
  isbilingual: 'isBilingual',
  bilingual: 'isBilingual',
  雙語: 'isBilingual',
  雙語書: 'isBilingual',
  seriesname: 'seriesName',
  series: 'seriesName',
  系列: 'seriesName',
  系列名稱: 'seriesName',
  seriesvolume: 'seriesVolume',
  volume: 'seriesVolume',
  集數: 'seriesVolume',
  topics: 'topics',
  主題: 'topics',
  主題標籤: 'topics',
  標籤: 'topics',
  isbn: 'isbn',
};

function canonicalHeader(h: string): string | undefined {
  const key = h.trim().toLowerCase().replace(/[\s_-]+/g, '');
  return HEADER_ALIASES[key];
}

function parseRowsFromInput(text: string): { rows: Record<string, unknown>[]; columns: Set<string> } {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new Error('檔案是空的。');

  // JSON format: xiaoshuchong-books, xiaoshuchong-backup, or a plain array of book objects.
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('JSON 格式不正確，請確認檔案內容。');
    }
    let items: CatalogJsonBook[];
    if (Array.isArray(parsed)) {
      items = parsed as CatalogJsonBook[];
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (obj.format === CATALOG_FORMAT && Array.isArray(obj.books)) {
        items = obj.books as CatalogJsonBook[];
      } else if (
        obj.format === BACKUP_FORMAT &&
        obj.data &&
        typeof obj.data === 'object' &&
        Array.isArray((obj.data as Record<string, unknown>).books)
      ) {
        items = (obj.data as { books: CatalogJsonBook[] }).books;
      } else if (Array.isArray(obj.books)) {
        items = obj.books as CatalogJsonBook[];
      } else {
        throw new Error('這個 JSON 檔裡找不到書籍清單（books）。');
      }
    } else {
      throw new Error('這個 JSON 檔裡找不到書籍清單。');
    }

    const columns = new Set<string>();
    const rows = items.map((item) => {
      const r: Record<string, unknown> = {};
      if (!item || typeof item !== 'object') return r;
      if ('id' in item) {
        columns.add('id');
        r.id = item.id;
      }
      if ('isbn' in item) {
        columns.add('isbn');
        r.isbn = item.isbn;
      }
      if ('title' in item) {
        columns.add('title');
        r.title = item.title;
      }
      if ('author' in item) {
        columns.add('author');
        r.author = item.author;
      }
      if ('holdingStatus' in item) {
        columns.add('holdingStatus');
        r.holdingStatus = item.holdingStatus;
      }
      if ('library' in item) {
        columns.add('librarySource');
        columns.add('dueDate');
        r.librarySource = item.library?.source ?? '';
        r.dueDate = item.library?.dueDate ?? null;
      }
      if ('librarySource' in item) {
        columns.add('librarySource');
        r.librarySource = item.librarySource;
      }
      if ('dueDate' in item) {
        columns.add('dueDate');
        r.dueDate = item.dueDate;
      }
      if ('language' in item) {
        columns.add('language');
        r.language = item.language;
      }
      if ('isBilingual' in item) {
        columns.add('isBilingual');
        r.isBilingual = item.isBilingual;
      }
      if ('series' in item) {
        columns.add('seriesName');
        columns.add('seriesVolume');
        r.seriesName = seriesName(item.series) ?? '';
        r.seriesVolume = seriesVolume(item.series) ?? null;
      }
      if ('seriesName' in item) {
        columns.add('seriesName');
        r.seriesName = item.seriesName;
      }
      if ('seriesVolume' in item) {
        columns.add('seriesVolume');
        r.seriesVolume = item.seriesVolume;
      }
      if ('topics' in item) {
        columns.add('topics');
        r.topics = item.topics;
      }
      return r;
    });
    return { rows, columns };
  }

  // CSV format.
  const grid = parseCsv(trimmed);
  if (grid.length < 2) throw new Error('CSV 至少需要標題列與一筆書籍資料。');
  const headerMap = grid[0].map((h) => canonicalHeader(h));
  const columns = new Set<string>(headerMap.filter((h): h is string => Boolean(h)));
  if (!columns.has('id') && !columns.has('isbn')) {
    throw new Error('找不到「id」或「isbn」欄位，無法對應現有書籍。請先匯出書目檔再修改。');
  }
  const rows = grid.slice(1).map((cells) => {
    const r: Record<string, unknown> = {};
    headerMap.forEach((col, i) => {
      if (col) r[col] = cells[i] ?? '';
    });
    return r;
  });
  return { rows, columns };
}

/**
 * Plans a safe batch update of existing books from an edited CSV or JSON catalog file.
 * Only modifies books that already exist (matched by `id`, or unique `isbn` fallback) and only touches
 * columns present in the file. Reading logs, ratings, covers, and shelf entries are never lost.
 */
export function planCatalogUpdate(text: string, books: readonly LibraryBook[]): CatalogUpdatePlan {
  const { rows, columns } = parseRowsFromInput(text);
  const byId = new Map(books.map((b) => [b.id, b]));
  const byIsbn = new Map<string, LibraryBook | 'dup'>();
  for (const b of books) {
    const code = b.isbn?.replace(/[-\s]/g, '');
    if (!code) continue;
    byIsbn.set(code, byIsbn.has(code) ? 'dup' : b);
  }

  const updates = new Map<string, LibraryBook>();
  const samples: CatalogChangeSample[] = [];
  let matched = 0;
  let unmatched = 0;
  let invalidDates = 0;

  for (const row of rows) {
    const rawId = typeof row.id === 'string' ? row.id.trim() : '';
    const rawIsbn = typeof row.isbn === 'string' ? row.isbn.replace(/[-\s]/g, '') : '';
    let existing = rawId ? byId.get(rawId) : undefined;
    if (!existing && rawIsbn) {
      const candidate = byIsbn.get(rawIsbn);
      if (candidate && candidate !== 'dup') existing = candidate;
    }
    if (!existing) {
      unmatched++;
      continue;
    }
    matched++;
    const base = updates.get(existing.id) ?? existing;
    const next: LibraryBook = { ...base };
    const diffs: string[] = [];

    if (columns.has('title') && typeof row.title === 'string') {
      const t = row.title.trim();
      if (t && t !== base.title) {
        next.title = t;
        diffs.push(`書名→${t}`);
      }
    }

    if (columns.has('author') && typeof row.author === 'string') {
      const a = row.author.trim();
      if (a !== base.author) {
        next.author = a;
        const parsed = parseAuthors(a);
        next.authors = parsed.length ? parsed : undefined;
        diffs.push(`作者→${a || '空'}`);
      }
    }

    const explicitHolding = columns.has('holdingStatus') ? parseHolding(row.holdingStatus) : undefined;
    const explicitSource = columns.has('librarySource') ? parseSource(row.librarySource) : undefined;
    let explicitDue: string | null | undefined;
    if (columns.has('dueDate')) {
      explicitDue = normalizeFlexibleDate(row.dueDate);
      if (explicitDue === undefined) invalidDates++;
    }

    // Resolve holdingStatus + library cleanly and keep them consistent.
    let nextHolding = explicitHolding ?? base.holdingStatus;
    let nextLibrary: BookLibraryInfo | undefined = base.library;

    if (columns.has('librarySource') || columns.has('dueDate')) {
      if (explicitSource === '' && (explicitDue === null || explicitDue === undefined)) {
        nextLibrary = undefined;
      } else {
        const source: LibrarySource | undefined =
          explicitSource
            ? explicitSource
            : explicitDue
              ? (base.library?.source ?? 'tpml')
              : base.library?.source;
        const dueDate: string | null =
          source === 'owned'
            ? null
            : explicitDue !== undefined
              ? explicitDue
              : (base.library?.dueDate ?? null);
        nextLibrary = source ? normalizeLibraryInfo({ source, dueDate }) : undefined;
      }
    }

    // Keep holdingStatus and library synchronized when one implies the other.
    if (explicitHolding === 'gone' && !explicitDue && nextLibrary?.dueDate) {
      nextLibrary = { ...nextLibrary, dueDate: null };
    } else if (explicitHolding === 'owned' && (!explicitSource || explicitSource === 'owned')) {
      nextLibrary = { source: 'owned', dueDate: null };
    } else if (!explicitHolding && nextLibrary?.source === 'owned') {
      nextHolding = 'owned';
    } else if (!explicitHolding && nextLibrary?.source === 'tpml' && nextLibrary.dueDate) {
      nextHolding = 'library';
    }

    if ((nextHolding ?? 'unknown') !== bookHoldingStatus(base)) {
      next.holdingStatus = nextHolding;
      diffs.push(`狀態→${nextHolding}`);
    }
    if (!sameLibraryObj(base.library, nextLibrary)) {
      next.library = nextLibrary;
      const srcLabel = nextLibrary?.source ?? '無';
      const dueLabel = nextLibrary?.dueDate ? `(${nextLibrary.dueDate})` : '';
      diffs.push(`來源→${srcLabel}${dueLabel}`);
    }

    if (columns.has('language')) {
      const lang = parseLanguage(row.language);
      if (lang && lang !== bookLanguage(base)) {
        next.language = lang;
        diffs.push(`語言→${lang}`);
      }
    }

    if (columns.has('isBilingual')) {
      const bi = parseBilingual(row.isBilingual);
      if (bi !== undefined && Boolean(base.isBilingual) !== bi) {
        next.isBilingual = bi ? true : undefined;
        diffs.push(bi ? '雙語書' : '取消雙語');
      }
    }

    if (columns.has('seriesName') || columns.has('seriesVolume')) {
      const rawName = columns.has('seriesName') ? String(row.seriesName ?? '').trim() : (seriesName(base.series) ?? '');
      const rawVol = columns.has('seriesVolume')
        ? parseSeriesVolume(row.seriesVolume == null ? '' : String(row.seriesVolume))
        : seriesVolume(base.series);
      const nextSeries = rawName ? normalizeSeries({ name: rawName, volume: rawVol }) : undefined;
      if (!sameSeriesObj(base.series, nextSeries)) {
        next.series = nextSeries;
        diffs.push(`系列→${rawName || '無'}`);
      }
    }

    if (columns.has('topics')) {
      const nextTopics = parseTopicList(row.topics);
      if (!sameTopics(base.topics, nextTopics)) {
        next.topics = nextTopics;
        diffs.push(`標籤→${nextTopics?.join('、') || '無'}`);
      }
    }

    if (diffs.length > 0) {
      updates.set(existing.id, next);
      if (samples.length < 5) {
        samples.push({ id: existing.id, title: next.title, summary: diffs.join(' · ') });
      }
    }
  }

  return {
    totalRows: rows.length,
    matched,
    changed: updates.size,
    unchanged: matched - updates.size,
    unmatched,
    invalidDates,
    updates,
    samples,
  };
}
