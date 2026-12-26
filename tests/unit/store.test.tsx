import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { Changes, Row, Table } from '@/data/database-types';
import { planImport } from '@/data/importer';
import { planRestore, backupJson } from '@/data/backup';
import { toDayKey } from '@/data/dates';
import { bookCodes, findSameBook } from '@/data/library';
import { StoreProvider, useStore } from '@/data/store';

import { book, child, fixture, reads, shelved, state } from './helpers';

// The device database, in memory: what the store loads at startup and every write it makes.
const mockDb = {
  tables: {} as Record<Table, Map<string, Row>>,
  meta: {} as Record<string, string>,
  writes: [] as Changes[],
};
jest.mock('@/data/database', () => ({
  loadSaved: async () => ({
    tables: Object.fromEntries(Object.entries(mockDb.tables).map(([t, rows]) => [t, [...rows.values()]])),
    meta: { ...mockDb.meta },
  }),
  saveChanges: async (changes: Changes) => {
    mockDb.writes.push(changes);
    for (const [t, rows] of Object.entries(changes.put)) for (const r of rows!) mockDb.tables[t as Table].set(r.id, r);
    for (const [t, ids] of Object.entries(changes.remove)) for (const id of ids!) mockDb.tables[t as Table].delete(id);
    Object.assign(mockDb.meta, changes.meta);
  },
}));

function resetDb(seed = state()) {
  mockDb.tables = {
    children: new Map(seed.children.map((r) => [r.id, r])),
    books: new Map(seed.books.map((r) => [r.id, r])),
    shelf: new Map(seed.shelf.map((r) => [r.id, r])),
    logs: new Map(seed.logs.map((r) => [r.id, r])),
    imports: new Map(seed.imports.map((r) => [r.id, r])),
    topics: new Map(seed.topics.map((r) => [r.id, r])),
  };
  mockDb.meta = { migrated: '1', activeChildId: seed.activeChildId ?? '' };
  mockDb.writes = [];
}

const wrapper = ({ children }: { children: ReactNode }) => <StoreProvider>{children}</StoreProvider>;

async function openStore(seed = state()) {
  resetDb(seed);
  const hook = await renderHook(() => useStore(), { wrapper });
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  return hook;
}

/** Lets queued database writes finish. */
const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

const twoKids = state({ children: [child('k1', '小明'), child('k2', '小美')], activeChildId: 'k1' });

test('a child added to an empty app becomes the active child and is saved', async () => {
  const { result } = await openStore();
  await act(() => result.current.addChild({ name: '小明', avatar: '🐛' }));
  expect(result.current.activeChild?.name).toBe('小明');
  await flush();
  expect([...mockDb.tables.children.values()]).toHaveLength(1);
  expect(mockDb.meta.activeChildId).toBe(result.current.activeChild?.id);
});

test('a book a sibling already has is shared, not added twice', async () => {
  const { result } = await openStore(twoKids);
  await act(() =>
    result.current.addBook({ title: 'Moon', author: '', language: 'en', isbn: '111', status: 'reading' }),
  );
  await act(() => result.current.setActiveChild('k2'));
  expect(result.current.books[0]).toMatchObject({ title: 'Moon', shelved: false });
  await act(() => result.current.addBook({ title: 'moon!', author: 'X', language: 'en', isbn: '111', status: 'want' }));
  expect(result.current.library).toHaveLength(1);
  expect(result.current.library[0].author).toBe('X');
  expect(result.current.state.shelf.map((e) => e.id).sort()).toEqual([
    `k1:${result.current.library[0].id}`,
    `k2:${result.current.library[0].id}`,
  ]);
});

test('a book added without a status joins the family shelf only, for every child', async () => {
  const { result } = await openStore(twoKids);
  await act(() => result.current.addBook({ title: 'Ours', author: '', language: 'zh' }));
  expect(result.current.library.map((b) => b.title)).toEqual(['Ours']);
  expect(result.current.state.shelf).toEqual([]);
  await act(() => result.current.setActiveChild('k2'));
  expect(result.current.books).toMatchObject([{ title: 'Ours', shelved: false }]);
  await flush();
  expect([...mockDb.tables.books.values()]).toHaveLength(1);
});

test('+1 / −1 reads today share one log per reading mode', async () => {
  const seed = { ...twoKids, books: [book('a', 'A')] };
  const { result } = await openStore(seed);
  await act(() => result.current.changeReadsToday('a', 1, 'mom'));
  await act(() => result.current.changeReadsToday('a', 1, 'mom'));
  await act(() => result.current.changeReadsToday('a', 1, 'self'));
  expect(result.current.logs).toHaveLength(2);
  expect(reads(result.current.logs)).toBe(3);
  expect(result.current.logs.every((l) => l.date === toDayKey(new Date()))).toBe(true);
  // Reading puts the book on the child's shelf.
  expect(result.current.books[0].shelved).toBe(true);
  await act(() => result.current.changeReadsToday('a', -1, 'self'));
  await act(() => result.current.changeReadsToday('a', -1, 'self'));
  await act(() => result.current.changeReadsToday('a', -1, 'self'));
  expect(reads(result.current.logs)).toBe(0);
  await act(() => result.current.changeReadsToday('a', -1, 'mom'));
  expect(result.current.logs).toEqual([]);
});

test('a scanned book is checked in for the chosen child, joining the family shelf only once', async () => {
  const { result } = await openStore(twoKids);
  const scanned = { title: 'Moon', author: '', language: 'en' as const, isbn: '111' };
  await act(() => result.current.checkIn({ book: scanned, childId: 'k2', mode: 'mom', times: 3 }));
  expect(result.current.activeChild?.id).toBe('k2');
  expect(result.current.library).toHaveLength(1);
  expect(result.current.logs).toMatchObject([{ childId: 'k2', mode: 'mom', times: 3, date: toDayKey(new Date()) }]);
  expect(result.current.books[0].shelved).toBe(true);

  // The same book scanned again for the other child is read again, not added twice.
  await act(() => result.current.checkIn({ book: scanned, childId: 'k1', mode: 'self', times: 1 }));
  await act(() => result.current.checkIn({ book: scanned, childId: 'k1', mode: 'self', times: 2 }));
  expect(result.current.library).toHaveLength(1);
  expect(result.current.logs).toMatchObject([{ childId: 'k1', mode: 'self', times: 3 }]);
  expect(reads(result.current.allLogs)).toBe(6);
});

test('reads can be logged on a past day, then corrected or deleted', async () => {
  const seed = { ...twoKids, books: [book('a', 'A')] };
  const { result } = await openStore(seed);
  await act(() => result.current.changeReadsToday('a', 1, 'mom', '2026-10-01'));
  await act(() => result.current.changeReadsToday('a', 1, 'mom', '2026-10-01'));
  await act(() =>
    result.current.checkIn({ book: { title: 'B', author: '', language: 'zh' }, childId: 'k1', mode: 'self', times: 1, date: '2026-10-02' }),
  );
  expect(result.current.logs.map((l) => [l.date, l.times]).sort()).toEqual([
    ['2026-10-01', 2],
    ['2026-10-02', 1],
  ]);

  // Moving a read to the other child also puts the book on that child's shelf.
  const log = result.current.logs.find((l) => l.bookId === 'a')!;
  await act(() => result.current.updateLog(log.id, { childId: 'k2', mode: 'together', times: 3, date: '2026-09-30' }));
  expect(result.current.allLogs.find((l) => l.id === log.id)).toMatchObject({
    childId: 'k2',
    mode: 'together',
    times: 3,
    date: '2026-09-30',
  });
  expect(result.current.state.shelf.some((e) => e.id === 'k2:a')).toBe(true);
  // A count below one is refused rather than saved.
  await act(() => result.current.updateLog(log.id, { times: 0 }));
  expect(result.current.allLogs.find((l) => l.id === log.id)?.times).toBe(3);

  await act(() => result.current.removeLog(log.id));
  expect(result.current.allLogs.some((l) => l.id === log.id)).toBe(false);
  await flush();
  expect(mockDb.tables.logs.has(log.id)).toBe(false);
});

test('removing a book takes it off one shelf; the family keeps it while a sibling has it', async () => {
  const seed = {
    ...twoKids,
    books: [book('a', 'A'), book('b', 'B')],
    shelf: [shelved('k1', 'a'), shelved('k2', 'a'), shelved('k1', 'b')],
  };
  const { result } = await openStore(seed);
  await act(() => result.current.removeBook('a'));
  await act(() => result.current.removeBook('b'));
  expect(result.current.library.map((b) => b.id)).toEqual(['a']);
  expect(result.current.state.shelf.map((e) => e.id)).toEqual(['k2:a']);
  await flush();
  expect(mockDb.tables.books.has('b')).toBe(false);
});

test('an import can be undone, keeping books the child has read in the app since', async () => {
  const { result } = await openStore();
  await act(() => result.current.applyImport(planImport([fixture('sample-import.csv')], result.current.state)));
  expect(result.current.children).toHaveLength(2);
  expect(reads(result.current.allLogs)).toBe(6);
  const id = result.current.imports[0].id;

  const kid = result.current.children.find((c) => c.name === '小明')!;
  const moon = result.current.library.find((b) => b.title === '月亮晚安')!;
  await act(() => result.current.setActiveChild(kid.id));
  await act(() => result.current.changeReadsToday(moon.id, 1, 'self'));

  await act(() => result.current.undoImport(id));
  expect(result.current.imports).toEqual([]);
  expect(reads(result.current.allLogs)).toBe(1);
  expect(result.current.library.map((b) => b.title)).toEqual(['月亮晚安']);
  await flush();
  expect(mockDb.tables.logs.size).toBe(1);
  expect(mockDb.tables.books.size).toBe(1);
});

test('restoring a backup adds what is missing and is saved', async () => {
  const backup = backupJson({ ...twoKids, books: [book('a', 'A')], shelf: [shelved('k1', 'a')] });
  const { result } = await openStore();
  await act(() => result.current.restoreBackup(planRestore(backup, result.current.state)));
  expect(result.current.children).toHaveLength(2);
  await flush();
  expect(mockDb.tables.shelf.has('k1:a')).toBe(true);
});

test('saved data loads back after a restart', async () => {
  const first = await openStore(twoKids);
  await act(() => first.result.current.addBook({ title: 'Kept', author: '', language: 'zh' }));
  await flush();
  await first.unmount();
  const tables = mockDb.tables;
  const meta = mockDb.meta;
  const second = await renderHook(() => useStore(), { wrapper });
  mockDb.tables = tables;
  mockDb.meta = meta;
  await waitFor(() => expect(second.result.current.loaded).toBe(true));
  expect(second.result.current.books.map((b) => b.title)).toEqual(['Kept']);
});

describe('what cloud sync sees', () => {
  test('local changes are reported; changes that came from the cloud are not sent back', async () => {
    const { result } = await openStore(twoKids);
    const sent: Changes[] = [];
    await act(() => result.current.onLocalChanges((c) => sent.push(c)));

    await act(() => result.current.addBook({ title: 'Mine', author: '', language: 'en' }));
    expect(sent).toHaveLength(1);
    expect(sent[0].put.books?.[0]).toMatchObject({ title: 'Mine' });

    await act(() =>
      result.current.applyRemote({
        put: { books: [book('r', 'Theirs')], shelf: [shelved('k2', 'r')] },
        remove: { children: ['k1'] },
      }),
    );
    expect(result.current.library.map((b) => b.title).sort()).toEqual(['Mine', 'Theirs']);
    // The removed active child is replaced by the one left.
    expect(result.current.activeChild?.id).toBe('k2');
    expect(sent).toHaveLength(1);
    await flush();
    // ...but they are saved on the device.
    expect(mockDb.tables.books.has('r')).toBe(true);
    expect(mockDb.tables.children.has('k1')).toBe(false);
  });

  test('saving sync settings is kept but redraws nothing', async () => {
    const { result } = await openStore(twoKids);
    const before = result.current;
    await act(() => result.current.saveSyncMeta({ 'sync.outbox': '[]', 'sync.lastSeen': 'x' }));
    // The same store object: screens reading it don't redraw after every sync bookkeeping write.
    expect(result.current).toBe(before);
    expect(result.current.syncMeta['sync.lastSeen']).toBe('x');
    await flush();
    expect(mockDb.meta['sync.lastSeen']).toBe('x');
  });
});

test('a pile of scanned books is added at once, without doubling books the family has', async () => {
  const { result } = await openStore(state({ ...twoKids, books: [book('b1', '月亮晚安', { isbn: '9780000000011' })] }));
  await act(() =>
    result.current.addBooks([
      { title: '月亮晚安', author: '', language: 'zh', isbn: '9780000000011', coverUrl: 'https://example.com/c.jpg' },
      { title: '好餓的毛毛蟲', author: '', language: 'zh', isbn: '9780000000028' },
      { title: '好餓的毛毛蟲', author: '', language: 'zh', isbn: '9780000000028' },
    ]),
  );
  expect(result.current.library.map((b) => b.title).sort()).toEqual(['好餓的毛毛蟲', '月亮晚安']);
  expect(result.current.library.find((b) => b.id === 'b1')?.coverUrl).toBe('https://example.com/c.jpg');
  // Only joining the family shelf: nobody has read them yet.
  expect(result.current.allLogs).toHaveLength(0);
  expect(result.current.state.shelf).toHaveLength(0);
});

test('a pile of scanned books can be checked in for one child at once', async () => {
  const { result } = await openStore(state({ ...twoKids, books: [book('b1', '月亮晚安', { isbn: '9780000000011' })] }));
  await act(() =>
    result.current.addBooks(
      [
        { title: '月亮晚安', author: '', language: 'zh', isbn: '9780000000011' },
        { title: '好餓的毛毛蟲', author: '', language: 'zh', isbn: '9780000000028' },
      ],
      { childId: 'k2', mode: 'mom' },
    ),
  );
  expect(result.current.activeChild?.id).toBe('k2');
  expect(result.current.allLogs).toHaveLength(2);
  expect(result.current.allLogs.every((l) => l.childId === 'k2' && l.mode === 'mom' && l.times === 1)).toBe(true);
  expect(reads(result.current.logs)).toBe(2);
  await flush();
  expect(mockDb.tables.logs.size).toBe(2);
  expect(mockDb.tables.books.size).toBe(2);
});

test('a barcode scanned for a family book it was not known by is remembered for the next scan', async () => {
  const { result } = await openStore(
    state({ ...twoKids, books: [book('old', '寒冬用品店'), book('ed1', 'Moon', { isbn: '9780000000011' })] }),
  );
  // Check-in: the title typed for an unknown barcode matches an imported book without an ISBN.
  await act(() =>
    result.current.checkIn({
      book: { title: '寒冬用品店', author: '', language: 'zh', isbn: '9789990000019' },
      childId: 'k1',
      mode: 'self',
      times: 1,
    }),
  );
  expect(result.current.library).toHaveLength(2);
  expect(result.current.library.find((b) => b.id === 'old')?.isbn).toBe('9789990000019');

  // A different edition's ISBN, added from the shelf, joins the book as another code.
  await act(() => result.current.addBook({ title: 'Moon', author: '', language: 'en', isbn: '9780000000028' }));
  const moon = result.current.library.find((b) => b.id === 'ed1')!;
  expect(bookCodes(moon)).toEqual(['9780000000011', '9780000000028']);
  expect(findSameBook(result.current.library, { title: '', isbn: '978-0-00-000002-8' })?.id).toBe('ed1');

  // Many at once: a magazine code typed with a known title is remembered too.
  await act(() => result.current.addBooks([{ title: 'moon', author: '', language: 'en', isbn: '4910123450650' }]));
  expect(bookCodes(result.current.library.find((b) => b.id === 'ed1')!)).toContain('4910123450650');
  expect(result.current.library).toHaveLength(2);
});

test('checkInBooks logs one or more books with per-book counts for multiple children at once', async () => {
  const { result } = await openStore(
    state({ ...twoKids, books: [book('b1', '月亮晚安', { isbn: '9780000000011' })] }),
  );
  await act(() =>
    result.current.checkInBooks({
      items: [
        { book: { title: '月亮晚安', author: '', language: 'zh', isbn: '9780000000011', codes: ['4910123450650'] }, times: 2 },
        { book: { title: '手寫繪本', author: '作者', language: 'zh' }, times: 1 },
      ],
      childIds: ['k1', 'k2'],
      mode: 'together',
      date: '2026-10-20',
    }),
  );
  expect(result.current.activeChild?.id).toBe('k1');
  expect(result.current.library).toHaveLength(2);
  expect(bookCodes(result.current.library.find((b) => b.id === 'b1')!)).toContain('4910123450650');
  expect(result.current.allLogs).toHaveLength(4);
  const k1Logs = result.current.allLogs.filter((l) => l.childId === 'k1');
  const k2Logs = result.current.allLogs.filter((l) => l.childId === 'k2');
  expect(reads(k1Logs)).toBe(3);
  expect(reads(k2Logs)).toBe(3);
  expect(result.current.allLogs.every((l) => l.mode === 'together' && l.date === '2026-10-20')).toBe(true);
});

test('addBooks can check in scanned books for multiple children at once', async () => {
  const { result } = await openStore(twoKids);
  await act(() =>
    result.current.addBooks(
      [
        { title: '書一', author: '', language: 'zh', isbn: '9780000000011' },
        { title: '書二', author: '', language: 'zh', isbn: '9780000000028' },
      ],
      { childIds: ['k1', 'k2'], mode: 'mom' },
    ),
  );
  expect(result.current.allLogs).toHaveLength(4);
  expect(reads(result.current.allLogs.filter((l) => l.childId === 'k1'))).toBe(2);
  expect(reads(result.current.allLogs.filter((l) => l.childId === 'k2'))).toBe(2);
});

test('topics start with 10 defaults, support adding/editing/renaming/deleting and sync to books', async () => {
  const { result } = await openStore(twoKids);
  expect(result.current.topics).toHaveLength(10);
  expect(result.current.topics[0]).toMatchObject({
    name: '情緒',
    hint: '情緒覺察、自信、害怕、同理心、人際與友誼',
  });

  // Add a book with short topic names and a series.
  await act(() =>
    result.current.addBook({
      title: '生氣王子',
      author: '賴馬',
      language: 'zh',
      series: ' 賴馬繪本 ',
      topics: ['情緒', '品格成長', '情緒'],
    }),
  );
  const bookId = result.current.library[0].id;
  expect(result.current.library[0]).toMatchObject({
    series: { name: '賴馬繪本', volume: null },
    topics: ['情緒', '品格成長'],
  });

  // Reject duplicate topic name, allow adding custom topic.
  expect(result.current.addTopic({ name: '情緒' }).ok).toBe(false);
  let res: { ok: boolean; error?: string } = { ok: false };
  await act(() => {
    res = result.current.addTopic({ name: '睡前晚安', hint: '舒緩入睡' });
  });
  expect(res.ok).toBe(true);
  expect(result.current.topics).toHaveLength(11);
  expect(result.current.topics.at(-1)).toMatchObject({ name: '睡前晚安', hint: '舒緩入睡' });

  // Renaming a built-in topic updates books referencing it.
  await act(() => {
    res = result.current.updateTopic('builtin:emotion', { name: '情緒覺察', hint: '新參考說明' });
  });
  expect(res.ok).toBe(true);
  expect(result.current.topics[0]).toMatchObject({ name: '情緒覺察', hint: '新參考說明' });
  expect(result.current.library.find((b) => b.id === bookId)?.topics).toEqual(['情緒覺察', '品格成長']);

  // Deleting a built-in topic hides it and removes it from books; re-adding revives cleanly.
  await act(() => result.current.removeTopic('builtin:emotion'));
  expect(result.current.topics.some((t) => t.id === 'builtin:emotion')).toBe(false);
  expect(result.current.library.find((b) => b.id === bookId)?.topics).toEqual(['品格成長']);

  await act(() => {
    res = result.current.addTopic({ name: '情緒覺察', hint: '重新加回' });
  });
  expect(res.ok).toBe(true);
  expect(result.current.topics.some((t) => t.name === '情緒覺察' && t.hint === '重新加回')).toBe(true);

  await flush();
  expect(mockDb.tables.topics.size).toBeGreaterThanOrEqual(2);
});

test('updateBooks batch-edits holdingStatus and language, and autoClassifyUnassignedLanguages only touches unassigned books', async () => {
  const { result } = await openStore(
    state({
      ...twoKids,
      books: [
        book('b1', 'おふねにのって', { language: 'unassigned' }),
        book('b2', 'Frog and Toad', { language: undefined }),
        book('b3', '100層樓的家', { language: 'unassigned' }),
        book('b4', '台語繪本', { language: 'nan', holdingStatus: 'library' }),
        book('b5', '12345', { language: 'unassigned' }),
      ],
    }),
  );

  let plan!: ReturnType<typeof result.current.autoClassifyUnassignedLanguages>;
  await act(() => {
    plan = result.current.autoClassifyUnassignedLanguages();
  });
  expect(plan.unassignedTotal).toBe(4);
  expect(plan.counts).toEqual({ zh: 1, en: 1, ja: 1 });
  expect(plan.remaining).toBe(1);
  expect(result.current.library.find((b) => b.id === 'b1')?.language).toBe('ja');
  expect(result.current.library.find((b) => b.id === 'b2')?.language).toBe('en');
  expect(result.current.library.find((b) => b.id === 'b3')?.language).toBe('zh');
  // Already-assigned Taiwanese book is NEVER overwritten.
  expect(result.current.library.find((b) => b.id === 'b4')?.language).toBe('nan');
  // Purely numeric title remains unassigned.
  expect(result.current.library.find((b) => b.id === 'b5')?.language).toBe('unassigned');

  // Batch update holdingStatus and language in one atomic call.
  await act(() => result.current.updateBooks(['b1', 'b4'], { holdingStatus: 'gone' }));
  expect(result.current.library.find((b) => b.id === 'b1')?.holdingStatus).toBe('gone');
  expect(result.current.library.find((b) => b.id === 'b4')?.holdingStatus).toBe('gone');
  expect(result.current.library.find((b) => b.id === 'b2')?.holdingStatus).toBeUndefined();
});

test('updateBook persists ratings, avoidInfo (cleared when leaving avoid), authors[], and library dueDate', async () => {
  const { result } = await openStore(twoKids);
  await act(() =>
    result.current.addBook({
      title: 'Winnie Flies Again',
      author: 'Valerie Thomas, Korky Paul',
      language: 'en',
    }),
  );
  const id = result.current.library[0].id;
  expect(result.current.library[0].authors).toEqual(['Valerie Thomas', 'Korky Paul']);

  await act(() =>
    result.current.updateBook(id, {
      ratings: { xinyi: 'love', hanhan: 'like' },
      status: 'avoid',
      avoidInfo: { type: 'too_early', reason: '字太多', revisitAfter: '2027-06-01' },
      library: { source: 'tpml', dueDate: '2027-01-08' },
      holdingStatus: 'library',
    }),
  );
  expect(result.current.library[0]).toMatchObject({
    ratings: { xinyi: 'love', hanhan: 'like' },
    avoidInfo: { type: 'too_early', reason: '字太多', revisitAfter: '2027-06-01' },
    library: { source: 'tpml', dueDate: '2027-01-08' },
  });
  expect(result.current.books[0].status).toBe('avoid');

  // Switching status away from avoid clears avoidInfo; marking holdingStatus gone clears active dueDate.
  await act(() => result.current.updateBook(id, { status: 'reading', holdingStatus: 'gone' }));
  expect(result.current.library[0].avoidInfo).toBeUndefined();
  expect(result.current.library[0].library).toEqual({ source: 'tpml', dueDate: null });
});



