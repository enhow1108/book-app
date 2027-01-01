import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { RestorePlan } from './backup';
import type { CatalogUpdatePlan } from './catalog-batch';
import { loadSaved, saveChanges } from './database';
import type { Changes, Row, Table } from './database-types';
import { newestFirst, toDayKey } from './dates';
import type { ImportPlan } from './importer';
import {
  allRows,
  bookCodes,
  bookFinder,
  diffStates,
  EMPTY_STATE,
  findSameBook,
  fromLegacy,
  newId,
  shelfId,
  withCode,
  type LegacyState,
  type State,
} from './library';
import { normalizeAvoidInfo, normalizeLibraryInfo, parseAuthors } from './book-meta';
import { bookHoldingStatus } from './holding';
import { bookLanguage, planAutoClassifyLanguages, type AutoClassifyPlan } from './language';
import {
  isBuiltinTopicId,
  mergeBookTopics,
  mergeSeries,
  nextTopicOrder,
  normalizeBookTopics,
  normalizeSeries,
  normalizeTopicHint,
  normalizeTopicName,
  removeTopicFromBooks,
  renameTopicInBooks,
  resolveTopics,
  sameSeries,
  topicKey,
} from './topics';
import type { Book, BookStatus, Child, ImportRecord, LibraryBook, ReadingLog, ReadingMode, TopicTag } from './types';

// Where everything was kept before the database: one JSON string per version.
const LEGACY_KEY = 'book-app/state/v2';
const LEGACY_KEY_V1 = 'book-app/state/v1';

type TopicResult = { ok: boolean; error?: string };

type Store = {
  loaded: boolean;
  children: Child[];
  activeChild?: Child;
  /** The whole family's books, each with the active child's status; and the active child's logs. */
  books: Book[];
  logs: ReadingLog[];
  /** The whole family's library and logs, for the history page. */
  library: LibraryBook[];
  allLogs: ReadingLog[];
  imports: ImportRecord[];
  /** Active topic tags: the 10 built-in defaults merged with any user edits and custom tags. */
  topics: TopicTag[];
  /** The full state, for planning an import against what is already saved. */
  state: State;
  addChild: (child: Omit<Child, 'id'>) => void;
  updateChild: (id: string, patch: Partial<Omit<Child, 'id'>>) => void;
  removeChild: (id: string) => void;
  setActiveChild: (id: string) => void;
  addBook: (book: Omit<Book, 'id' | 'addedAt' | 'childId'>) => void;
  updateBook: (id: string, patch: Partial<Omit<Book, 'id' | 'childId'>>) => void;
  /** Batch-updates holdingStatus, language, or isBilingual across many books in one atomic write. */
  updateBooks: (ids: string[], patch: Partial<Pick<LibraryBook, 'holdingStatus' | 'language' | 'isBilingual'>>) => void;
  /** One-time title-based auto-classification for books whose language is currently 'unassigned'. */
  autoClassifyUnassignedLanguages: () => AutoClassifyPlan;
  /** Takes the book off the active child's shelf, with that child's logs of it. */
  removeBook: (id: string) => void;
  addTopic: (input: { name: string; hint?: string }) => TopicResult;
  updateTopic: (id: string, patch: { name: string; hint?: string }) => TopicResult;
  removeTopic: (id: string) => void;
  addLog: (log: Omit<ReadingLog, 'id' | 'childId'>, childIds?: string[]) => void;
  /** Adds (or with -1 removes) one read of a book today, done in the given way, for the chosen child(ren) or active child. */
  changeReadsToday: (bookId: string, delta: 1 | -1, mode: ReadingMode, date?: string, childIds?: string[]) => void;
  /** Changes a reading log, e.g. fixes its date, child, way of reading or count. */
  updateLog: (id: string, patch: Partial<Pick<ReadingLog, 'date' | 'childId' | 'mode' | 'times' | 'note'>>) => void;
  removeLog: (id: string) => void;
  /**
   * Logs some reads of a book today for one child, done the given way, and makes that child the active one.
   * A book the family doesn't have yet is added to the family shelf first.
   */
  checkIn: (input: { book: NewBook; childId: string; mode: ReadingMode; times: number; date?: string }) => void;
  /**
   * Logs one or more books (each with its own read count) for one or more children at once.
   * Books the family doesn't have yet join the family shelf first; new barcodes and details are remembered.
   */
  checkInBooks: (input: {
    items: { book: NewBook; times: number }[];
    childIds: string[];
    mode: ReadingMode;
    date?: string;
  }) => void;
  /**
   * Adds a pile of scanned books to the family shelf at once; books the family has are not added twice.
   * With `read`, each book is also checked in once for the chosen child(ren).
   */
  addBooks: (
    books: NewBook[],
    read?: { childId?: string; childIds?: string[]; mode: ReadingMode; date?: string },
  ) => void;
  applyImport: (plan: ImportPlan) => void;
  undoImport: (id: string) => void;
  /** Adds back what a backup file has and the app doesn't. */
  restoreBackup: (plan: RestorePlan) => void;
  /** Batch-updates existing books from an edited CSV or JSON catalog export, syncing only changed books. */
  applyCatalogUpdate: (plan: CatalogUpdatePlan) => void;
  /**
   * Settings kept by the cloud sync (meta keys starting with `sync.`): loaded at startup, then kept up to date
   * in place. Saving them doesn't redraw the app, since the sync saves them after nearly every change.
   */
  syncMeta: Record<string, string>;
  saveSyncMeta: (meta: Record<string, string>) => void;
  /** Calls back with each set of changes made on this device, but not with those that came from the cloud. */
  onLocalChanges: (listener?: (changes: Changes) => void) => void;
  /** Applies changes another device made. */
  applyRemote: (changes: Changes) => void;
};

const StoreContext = createContext<Store | null>(null);

async function loadLegacy(): Promise<State | null> {
  const raw = (await AsyncStorage.getItem(LEGACY_KEY)) ?? (await AsyncStorage.getItem(LEGACY_KEY_V1));
  return raw ? fromLegacy(JSON.parse(raw) as LegacyState) : null;
}

/** Loads the saved state, moving it out of the old storage the first time. The old copy is left in place. */
async function loadState(): Promise<{ state: State; meta: Record<string, string>; firstSave?: Changes }> {
  const { tables, meta } = await loadSaved();
  if (meta.migrated !== '1') {
    const legacy = await loadLegacy();
    const state = legacy ?? EMPTY_STATE;
    return { state, meta, firstSave: allRows(state) };
  }
  return {
    meta,
    state: {
      children: tables.children as Child[],
      activeChildId: meta.activeChildId || undefined,
      books: tables.books as LibraryBook[],
      shelf: tables.shelf as State['shelf'],
      // Newest first, like the in-memory order new logs are added in.
      logs: (tables.logs as ReadingLog[]).sort((a, b) => newestFirst(a.date, b.date)),
      imports: (tables.imports as ImportRecord[]).sort((a, b) => newestFirst(a.at, b.at)),
      topics: (tables.topics ?? []) as TopicTag[],
    },
  };
}

/** Removes the given books from the family library if no shelf holds them any more. */
function dropUnshelved(s: State, bookIds: Iterable<string>): State {
  const used = new Set(s.shelf.map((e) => e.bookId));
  const drop = new Set([...bookIds].filter((id) => !used.has(id)));
  return drop.size ? { ...s, books: s.books.filter((b) => !drop.has(b.id)) } : s;
}

/** A book as found by an ISBN lookup or typed in, before it has a place in the family library. */
export type NewBook = Omit<LibraryBook, 'id' | 'addedAt'>;

/** Adds (or with a negative count removes) quick reads of a book on a day (today unless given) for a child. */
function addReadsToday(
  s: State,
  childId: string,
  bookId: string,
  mode: ReadingMode,
  delta: number,
  date = toDayKey(new Date()),
): State {
  // Quick reads of a book on a given day, done the same way, share one log without a note.
  const quickToday = s.logs.filter(
    (l) => l.childId === childId && l.bookId === bookId && l.date === date && !l.minutes && !l.note && !l.importId,
  );
  // Undoing falls back to any of today's quick reads, in case the mode was switched since.
  const quick = quickToday.find((l) => l.mode === mode) ?? (delta < 0 ? quickToday[0] : undefined);
  if (!quick) {
    if (delta < 0) return s;
    return onShelf(
      { ...s, logs: [{ id: newId(), childId, bookId, date, times: delta, mode }, ...s.logs] },
      childId,
      bookId,
    );
  }
  const times = (quick.times ?? 1) + delta;
  return {
    ...s,
    logs:
      times > 0
        ? s.logs.map((l) => (l.id === quick.id ? { ...l, times } : l))
        : s.logs.filter((l) => l.id !== quick.id),
  };
}

/** Puts a family book on a child's own shelf, e.g. the first time they read it. */
function onShelf(s: State, childId: string, bookId: string, status?: BookStatus): State {
  const id = shelfId(childId, bookId);
  if (s.shelf.some((e) => e.id === id)) return s;
  return { ...s, shelf: [{ id, childId, bookId, status, addedAt: new Date().toISOString() }, ...s.shelf] };
}

const TABLE_KEYS = {
  children: 'children',
  books: 'books',
  shelf: 'shelf',
  logs: 'logs',
  imports: 'imports',
  topics: 'topics',
} as const;
const rowKey = (table: Table, id: string) => `${table}/${id}`;

/** Writes another device's changes into the state. Records are replaced whole; new logs keep the newest-first order. */
function withRemote(s: State, changes: Changes, applied: Map<string, Row | null>): State {
  const next = { ...s };
  for (const table of Object.keys(TABLE_KEYS) as Table[]) {
    const put = changes.put[table] ?? [];
    const remove = new Set(changes.remove[table] ?? []);
    if (!put.length && !remove.size) continue;
    const key = TABLE_KEYS[table];
    const incoming = new Map(put.map((r) => [r.id, r]));
    let rows = (s[key] as Row[]).filter((r) => !remove.has(r.id)).map((r) => incoming.get(r.id) ?? r);
    const known = new Set(rows.map((r) => r.id));
    const added = put.filter((r) => !known.has(r.id));
    if (added.length) {
      rows = table === 'children' || table === 'topics' ? [...rows, ...added] : [...added, ...rows];
      if (table === 'logs') (rows as ReadingLog[]).sort((a, b) => newestFirst(a.date, b.date));
      if (table === 'imports') (rows as ImportRecord[]).sort((a, b) => newestFirst(a.at, b.at));
    }
    (next as Record<string, unknown>)[key] = rows;
    put.forEach((r) => applied.set(rowKey(table, r.id), r));
    remove.forEach((id) => applied.set(rowKey(table, id), null));
  }
  if (!next.children.some((c) => c.id === next.activeChildId)) next.activeChildId = next.children[0]?.id;
  return next;
}

/** The part of a set of changes that wasn't just written from the cloud. */
function localOnly(changes: Changes, applied: Map<string, Row | null>): Changes | null {
  if (!applied.size) return changes;
  const out: Changes = { put: {}, remove: {} };
  let any = false;
  for (const table of Object.keys(TABLE_KEYS) as Table[]) {
    const put = (changes.put[table] ?? []).filter((r) => applied.get(rowKey(table, r.id)) !== r);
    const remove = (changes.remove[table] ?? []).filter((id) => applied.get(rowKey(table, id)) !== null);
    if (put.length) out.put[table] = put;
    if (remove.length) out.remove[table] = remove;
    any ||= put.length > 0 || remove.length > 0;
  }
  return any ? out : null;
}

function normalizeNewBook(book: NewBook): NewBook {
  const author = book.author.trim();
  const authors = parseAuthors(author, book.authors);
  return {
    ...book,
    title: book.title.trim(),
    author,
    authors: authors.length ? authors : undefined,
    isBilingual: book.isBilingual ? true : undefined,
    avoidInfo: normalizeAvoidInfo(book.avoidInfo),
    library: normalizeLibraryInfo(book.library),
    series: normalizeSeries(book.series),
    topics: normalizeBookTopics(book.topics),
  };
}

/** Fills missing details (barcodes, cover, author, holding, language, series, topics, library) on an existing book; returns same object if unchanged. */
function fillExistingBook(same: LibraryBook, incoming: NewBook): LibraryBook {
  const coded = bookCodes(incoming).reduce((b, code) => withCode(b, code), same);
  const coverUrl = same.coverUrl ?? incoming.coverUrl;
  const author = same.author || incoming.author;
  const authors = same.authors?.length ? same.authors : incoming.authors;
  const language =
    bookLanguage(same) === 'unassigned' && incoming.language && incoming.language !== 'unassigned'
      ? incoming.language
      : same.language;
  const incomingHasActiveLoan = Boolean(incoming.library?.dueDate);
  const library =
    incomingHasActiveLoan && !same.library?.dueDate
      ? incoming.library
      : same.library ?? incoming.library;
  const holdingStatus =
    incomingHasActiveLoan && bookHoldingStatus(same) !== 'library'
      ? 'library'
      : bookHoldingStatus(same) === 'unknown' && incoming.holdingStatus && incoming.holdingStatus !== 'unknown'
        ? incoming.holdingStatus
        : same.holdingStatus;
  const isBilingual = same.isBilingual || (incoming.isBilingual ? true : undefined);
  const mergedSeriesVal = mergeSeries(same.series, incoming.series);
  const seriesChanged = !sameSeries(same.series, mergedSeriesVal);
  const mergedTopics = mergeBookTopics(same.topics, incoming.topics);
  const topicsChanged =
    (mergedTopics?.length ?? 0) !== (same.topics?.length ?? 0) ||
    Boolean(mergedTopics?.some((t, i) => t !== same.topics?.[i]));
  if (
    coded === same &&
    coverUrl === same.coverUrl &&
    author === same.author &&
    authors === same.authors &&
    language === same.language &&
    holdingStatus === same.holdingStatus &&
    library === same.library &&
    isBilingual === same.isBilingual &&
    !seriesChanged &&
    !topicsChanged
  ) {
    return same;
  }
  return {
    ...coded,
    coverUrl,
    author,
    authors,
    language,
    holdingStatus,
    library,
    isBilingual,
    series: seriesChanged ? mergedSeriesVal : same.series,
    topics: topicsChanged ? mergedTopics : same.topics,
  };
}

function upsertTopicRow(rows: TopicTag[], row: TopicTag): TopicTag[] {
  return rows.some((t) => t.id === row.id) ? rows.map((t) => (t.id === row.id ? row : t)) : [...rows, row];
}

/** Keeps child profiles, the family library, bookshelves and reading logs in a database on the device. */
export function StoreProvider({ children: content }: { children: ReactNode }) {
  const [state, setState] = useState<State>(EMPTY_STATE);
  const [loaded, setLoaded] = useState(false);
  const saved = useRef<State>(EMPTY_STATE);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const syncMeta = useRef<Record<string, string>>({});
  const localListener = useRef<(changes: Changes) => void>(undefined);
  // Records just written from the cloud, by `${table}/${id}` (null when removed), so they aren't sent back.
  const remoteApplied = useRef(new Map<string, Row | null>());

  const enqueue = (changes: Changes) => {
    queue.current = queue.current.then(() => saveChanges(changes)).catch((e) => console.error('Saving failed', e));
  };

  useEffect(() => {
    loadState()
      .then(({ state: s, meta, firstSave }) => {
        saved.current = s;
        setState(s);
        Object.assign(syncMeta.current, Object.fromEntries(Object.entries(meta).filter(([k]) => k.startsWith('sync.'))));
        if (firstSave) enqueue(firstSave);
      })
      .catch((e) => console.error('Loading failed', e))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded || state === saved.current) return;
    const changes = diffStates(saved.current, state);
    saved.current = state;
    if (!changes) return;
    enqueue(changes);
    const local = localOnly(changes, remoteApplied.current);
    remoteApplied.current = new Map();
    if (local) localListener.current?.(local);
  }, [state, loaded]);

  const activeChild = state.children.find((c) => c.id === state.activeChildId);
  const activeId = activeChild?.id;

  // The bookshelf is shared: every child sees every family book, so a book scanned for one is ready for the others.
  const books = useMemo(() => {
    if (!activeId) return [];
    const entries = new Map(state.shelf.filter((e) => e.childId === activeId).map((e) => [e.bookId, e]));
    return state.books.map((book): Book => {
      const e = entries.get(book.id);
      return e
        ? { ...book, childId: activeId, status: e.status, addedAt: e.addedAt, shelved: true }
        : { ...book, childId: activeId, shelved: false };
    });
  }, [state.books, state.shelf, activeId]);
  const logs = useMemo(() => state.logs.filter((l) => l.childId === activeId), [state.logs, activeId]);
  const topics = useMemo(() => resolveTopics(state.topics), [state.topics]);

  // Every screen reads the store, and the tabs stay mounted, so a new store object redraws the whole app:
  // make one only when the data changes.
  const store = useMemo<Store>(() => ({
    loaded,
    children: state.children,
    activeChild,
    books,
    logs,
    library: state.books,
    allLogs: state.logs,
    imports: state.imports,
    topics,
    state,
    addChild: (child) =>
      setState((s) => {
        const id = newId();
        return { ...s, children: [...s.children, { ...child, id }], activeChildId: s.activeChildId ?? id };
      }),
    updateChild: (id, patch) =>
      setState((s) => ({ ...s, children: s.children.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
    removeChild: (id) =>
      setState((s) => {
        const children = s.children.filter((c) => c.id !== id);
        // The child's books stay on the family shelf for their siblings.
        return {
          ...s,
          children,
          activeChildId: s.activeChildId === id ? children[0]?.id : s.activeChildId,
          shelf: s.shelf.filter((e) => e.childId !== id),
          logs: s.logs.filter((l) => l.childId !== id),
        };
      }),
    setActiveChild: (id) => setState((s) => ({ ...s, activeChildId: id })),
    addBook: ({ status, ...rawBook }) =>
      setState((s) => {
        const childId = s.activeChildId;
        const addedAt = new Date().toISOString();
        const book = normalizeNewBook(rawBook);
        // A book the family already has is shared rather than added twice.
        const same = findSameBook(s.books, book);
        const library: LibraryBook = same ? fillExistingBook(same, book) : { ...book, id: newId(), addedAt };
        const books = same
          ? library === same
            ? s.books
            : s.books.map((b) => (b.id === same.id ? library : b))
          : [library, ...s.books];
        // Without a status the book only joins the family shelf; a child's own shelf gets it when they read it.
        if (!status || !childId) return { ...s, books };
        const id = shelfId(childId, library.id);
        if (s.shelf.some((e) => e.id === id)) return { ...s, books };
        return { ...s, books, shelf: [{ id, childId, bookId: library.id, status, addedAt }, ...s.shelf] };
      }),
    updateBook: (id, { status, addedAt: _addedAt, ...patch }) =>
      setState((s) => {
        const childId = s.activeChildId;
        const next = { ...s };
        const cleanPatch: Partial<LibraryBook> = { ...patch };
        if ('author' in patch && !('authors' in patch)) {
          const parsed = parseAuthors(patch.author);
          cleanPatch.authors = parsed.length ? parsed : undefined;
        }
        if ('topics' in patch) cleanPatch.topics = normalizeBookTopics(patch.topics);
        if ('series' in patch) cleanPatch.series = normalizeSeries(patch.series);
        if ('isBilingual' in patch) cleanPatch.isBilingual = patch.isBilingual ? true : undefined;
        if ('avoidInfo' in patch) cleanPatch.avoidInfo = normalizeAvoidInfo(patch.avoidInfo);
        if ('library' in patch) cleanPatch.library = normalizeLibraryInfo(patch.library);
        if (status && status !== 'avoid' && !('avoidInfo' in patch)) {
          cleanPatch.avoidInfo = undefined;
        }
        if (Object.keys(cleanPatch).length) {
          next.books = s.books.map((b) => {
            if (b.id !== id) return b;
            const merged = { ...b, ...cleanPatch };
            // Keep holdingStatus and library.dueDate consistent when either changes cleanly.
            if ('holdingStatus' in cleanPatch && cleanPatch.holdingStatus === 'gone' && merged.library?.dueDate && !('library' in cleanPatch)) {
              merged.library = { ...merged.library, dueDate: null };
            }
            return merged;
          });
        }
        if (status && childId) {
          const shelved = onShelf(next, childId, id, status);
          next.shelf = shelved.shelf.map((e) => (e.id === shelfId(childId, id) ? { ...e, status } : e));
        }
        return next;
      }),
    updateBooks: (ids, patch) =>
      setState((s) => {
        const targets = new Set(ids);
        if (!targets.size || !Object.keys(patch).length) return s;
        const cleanPatch: Partial<LibraryBook> = { ...patch };
        if ('isBilingual' in patch) cleanPatch.isBilingual = patch.isBilingual ? true : undefined;
        let changed = false;
        const books = s.books.map((b) => {
          if (!targets.has(b.id)) return b;
          const nextBook: LibraryBook = { ...b, ...cleanPatch };
          if (cleanPatch.holdingStatus === 'gone' && nextBook.library?.dueDate && !('library' in cleanPatch)) {
            nextBook.library = { ...nextBook.library, dueDate: null };
          } else if (cleanPatch.holdingStatus === 'owned' && nextBook.library?.dueDate && !('library' in cleanPatch)) {
            nextBook.library = { source: 'owned', dueDate: null };
          }
          const same =
            (Object.keys(cleanPatch) as (keyof LibraryBook)[]).every((k) => b[k] === nextBook[k]) &&
            b.library === nextBook.library;
          if (same) return b;
          changed = true;
          return nextBook;
        });
        return changed ? { ...s, books } : s;
      }),
    autoClassifyUnassignedLanguages: () => {
      const plan = planAutoClassifyLanguages(state.books);
      if (plan.updates.size > 0) {
        setState((s) => {
          const latest = planAutoClassifyLanguages(s.books);
          if (!latest.updates.size) return s;
          return {
            ...s,
            books: s.books.map((b) => {
              const lang = latest.updates.get(b.id);
              return lang ? { ...b, language: lang } : b;
            }),
          };
        });
      }
      return plan;
    },
    removeBook: (id) =>
      setState((s) => {
        const childId = s.activeChildId;
        if (!childId) return s;
        return dropUnshelved(
          {
            ...s,
            shelf: s.shelf.filter((e) => e.id !== shelfId(childId, id)),
            logs: s.logs.filter((l) => !(l.bookId === id && l.childId === childId)),
          },
          [id],
        );
      }),
    addTopic: ({ name, hint }) => {
      const cleanName = normalizeTopicName(name);
      if (!cleanName) return { ok: false, error: '請輸入標籤名稱。' };
      const cleanKey = topicKey(cleanName);
      if (topics.some((t) => topicKey(t.name) === cleanKey)) return { ok: false, error: '已經有這個標籤了。' };
      const cleanHint = normalizeTopicHint(hint);
      setState((s) => {
        const current = resolveTopics(s.topics);
        if (current.some((t) => topicKey(t.name) === cleanKey)) return s;
        const deletedBuiltin = s.topics.find(
          (t) => isBuiltinTopicId(t.id) && t.deleted && topicKey(t.name) === cleanKey,
        );
        const row: TopicTag = {
          id: deletedBuiltin ? deletedBuiltin.id : newId(),
          name: cleanName,
          hint: cleanHint,
          order: nextTopicOrder(s.topics),
        };
        return { ...s, topics: upsertTopicRow(s.topics, row) };
      });
      return { ok: true };
    },
    updateTopic: (id, { name, hint }) => {
      const cleanName = normalizeTopicName(name);
      if (!cleanName) return { ok: false, error: '請輸入標籤名稱。' };
      const cleanKey = topicKey(cleanName);
      if (topics.some((t) => t.id !== id && topicKey(t.name) === cleanKey)) {
        return { ok: false, error: '已經有這個標籤了。' };
      }
      const cleanHint = normalizeTopicHint(hint);
      setState((s) => {
        const active = resolveTopics(s.topics);
        const current = active.find((t) => t.id === id);
        if (!current) return s;
        if (active.some((t) => t.id !== id && topicKey(t.name) === cleanKey)) return s;
        const updated: TopicTag = {
          id: current.id,
          name: cleanName,
          hint: cleanHint,
          order: current.order,
        };
        return {
          ...s,
          topics: upsertTopicRow(s.topics, updated),
          books: renameTopicInBooks(s.books, current.name, cleanName),
        };
      });
      return { ok: true };
    },
    removeTopic: (id) =>
      setState((s) => {
        const current = resolveTopics(s.topics).find((t) => t.id === id);
        if (!current) return s;
        const nextTopics = isBuiltinTopicId(id)
          ? upsertTopicRow(s.topics, { ...current, deleted: true })
          : s.topics.filter((t) => t.id !== id);
        return {
          ...s,
          topics: nextTopics,
          books: removeTopicFromBooks(s.books, current.name),
        };
      }),
    addLog: (log, childIds) =>
      setState((s) => {
        const targets = (childIds ?? (s.activeChildId ? [s.activeChildId] : [])).filter(
          (id, i, arr) => arr.indexOf(id) === i && s.children.some((c) => c.id === id),
        );
        if (!targets.length) return s;
        let next = s;
        for (const childId of targets) {
          next = onShelf(
            { ...next, logs: [{ ...log, id: newId(), childId }, ...next.logs] },
            childId,
            log.bookId,
          );
        }
        return next;
      }),
    changeReadsToday: (bookId, delta, mode, date, childIds) =>
      setState((s) => {
        const targets = (childIds ?? (s.activeChildId ? [s.activeChildId] : [])).filter(
          (id, i, arr) => arr.indexOf(id) === i && s.children.some((c) => c.id === id),
        );
        if (!targets.length) return s;
        let next = s;
        for (const childId of targets) next = addReadsToday(next, childId, bookId, mode, delta, date);
        return next;
      }),
    updateLog: (id, patch) =>
      setState((s) => {
        const log = s.logs.find((l) => l.id === id);
        if (!log) return s;
        const next = { ...log, ...patch };
        if (next.times !== undefined && next.times < 1) return s;
        const updated = { ...s, logs: s.logs.map((l) => (l.id === id ? next : l)) };
        // A read moved to another child puts the book on that child's shelf.
        return onShelf(updated, next.childId, next.bookId);
      }),
    removeLog: (id) => setState((s) => ({ ...s, logs: s.logs.filter((l) => l.id !== id) })),
    checkIn: ({ book: rawBook, childId, mode, times, date }) =>
      setState((s) => {
        if (times < 1 || !s.children.some((c) => c.id === childId)) return s;
        const book = normalizeNewBook(rawBook);
        // The same book the family already has (by ISBN, else title) is read again rather than added twice.
        const same = findSameBook(s.books, book);
        const library: LibraryBook = same
          ? fillExistingBook(same, book)
          : { ...book, id: newId(), addedAt: new Date().toISOString() };
        // Only a changed book is replaced, so sync doesn't upload it again for nothing.
        const books =
          library === same
            ? s.books
            : same
              ? s.books.map((b) => (b.id === same.id ? library : b))
              : [library, ...s.books];
        return addReadsToday({ ...s, books, activeChildId: childId }, childId, library.id, mode, times, date);
      }),
    checkInBooks: ({ items, childIds, mode, date }) =>
      setState((s) => {
        const validChildren = childIds.filter(
          (id, i, arr) => arr.indexOf(id) === i && s.children.some((c) => c.id === id),
        );
        const validItems = items.filter((item) => item.times >= 1 && item.book.title.trim());
        if (!validChildren.length || !validItems.length) return s;

        const finder = bookFinder(s.books);
        const changed = new Map<string, LibraryBook>();
        const added: LibraryBook[] = [];
        const readsByBook = new Map<string, number>();

        for (const { book, times } of validItems) {
          const cleanBook = normalizeNewBook(book);
          const found = finder.find(cleanBook);
          let id: string;
          if (!found) {
            const created: LibraryBook = { ...cleanBook, id: newId(), addedAt: new Date().toISOString() };
            added.unshift(created);
            finder.add(created);
            id = created.id;
          } else {
            const same = changed.get(found.id) ?? added.find((b) => b.id === found.id) ?? found;
            const filled = fillExistingBook(same, cleanBook);
            if (filled !== same) {
              const i = added.indexOf(same);
              if (i >= 0) added[i] = filled;
              else changed.set(same.id, filled);
            }
            id = same.id;
          }
          readsByBook.set(id, (readsByBook.get(id) ?? 0) + times);
        }

        const books =
          added.length || changed.size
            ? [...added, ...(changed.size ? s.books.map((b) => changed.get(b.id) ?? b) : s.books)]
            : s.books;
        const activeChildId =
          s.activeChildId && validChildren.includes(s.activeChildId) ? s.activeChildId : validChildren[0];
        let next: State = { ...s, books, activeChildId };
        for (const childId of validChildren) {
          for (const [bookId, times] of readsByBook) {
            next = addReadsToday(next, childId, bookId, mode, times, date);
          }
        }
        return next;
      }),
    addBooks: (newBooks, read) =>
      setState((s) => {
        const readChildIds = read
          ? (read.childIds ?? (read.childId ? [read.childId] : [])).filter(
              (id, i, arr) => arr.indexOf(id) === i && s.children.some((c) => c.id === id),
            )
          : [];
        if (read && !readChildIds.length) return s;
        const finder = bookFinder(s.books);
        // Family books given a cover they lacked, and new ones; the rest of the library is left as it is.
        const changed = new Map<string, LibraryBook>();
        const added: LibraryBook[] = [];
        const ids: string[] = [];
        for (const rawBook of newBooks) {
          const book = normalizeNewBook(rawBook);
          const found = finder.find(book);
          if (!found) {
            const created: LibraryBook = { ...book, id: newId(), addedAt: new Date().toISOString() };
            added.unshift(created);
            finder.add(created);
            ids.push(created.id);
            continue;
          }
          const same = changed.get(found.id) ?? added.find((b) => b.id === found.id) ?? found;
          const filled = fillExistingBook(same, book);
          if (filled !== same) {
            const i = added.indexOf(same);
            if (i >= 0) added[i] = filled;
            else changed.set(same.id, filled);
          }
          ids.push(same.id);
        }
        const books =
          added.length || changed.size
            ? [...added, ...(changed.size ? s.books.map((b) => changed.get(b.id) ?? b) : s.books)]
            : s.books;
        let next: State = { ...s, books };
        if (read && readChildIds.length) {
          next.activeChildId =
            s.activeChildId && readChildIds.includes(s.activeChildId) ? s.activeChildId : readChildIds[0];
          for (const childId of readChildIds) {
            for (const id of new Set(ids)) next = addReadsToday(next, childId, id, read.mode, 1, read.date);
          }
        }
        return next;
      }),
    applyImport: (plan) =>
      setState((s) => {
        const updated = new Map(plan.updatedBooks.map((b) => [b.id, b]));
        const shelfIds = new Set(s.shelf.map((e) => e.id));
        return {
          ...s,
          children: [...s.children, ...plan.children],
          activeChildId: s.activeChildId ?? plan.children[0]?.id,
          books: [...plan.books, ...s.books.map((b) => updated.get(b.id) ?? b)],
          shelf: [...plan.shelf.filter((e) => !shelfIds.has(e.id)), ...s.shelf],
          logs: [...plan.logs, ...s.logs].sort((a, b) => newestFirst(a.date, b.date)),
          // An import that only filled in book details has nothing to undo.
          imports: plan.logs.length || plan.books.length ? [plan.record, ...s.imports] : s.imports,
        };
      }),
    undoImport: (id) =>
      setState((s) => {
        const logs = s.logs.filter((l) => l.importId !== id);
        // Imported shelf entries stay if the child has since read the book in the app.
        const stillRead = new Set(logs.map((l) => shelfId(l.childId, l.bookId)));
        return dropUnshelved(
          {
            ...s,
            logs,
            shelf: s.shelf.filter((e) => e.importId !== id || stillRead.has(e.id)),
            imports: s.imports.filter((r) => r.id !== id),
          },
          s.books.filter((b) => b.importId === id).map((b) => b.id),
        );
      }),
    restoreBackup: (plan) => setState(plan.apply),
    applyCatalogUpdate: (plan) => {
      if (plan.updates.size === 0) return;
      setState((s) => ({
        ...s,
        books: s.books.map((b) => plan.updates.get(b.id) ?? b),
      }));
    },
    syncMeta: syncMeta.current,
    saveSyncMeta: (meta) => {
      Object.assign(syncMeta.current, meta);
      enqueue({ put: {}, remove: {}, meta });
    },
    onLocalChanges: (listener) => {
      localListener.current = listener;
    },
    applyRemote: (changes) => setState((s) => withRemote(s, changes, remoteApplied.current)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [state, loaded, activeChild, books, logs, topics]);

  return <StoreContext.Provider value={store}>{content}</StoreContext.Provider>;
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside StoreProvider');
  return store;
}
