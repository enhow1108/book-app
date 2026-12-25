import { bookStats } from '@/data/history';
import { bookHoldingStatus, isOnHand } from '@/data/holding';
import { autoClassifyLanguageByTitle, bookLanguage, planAutoClassifyLanguages } from '@/data/language';
import { availableMonths, formatPercent, monthlyLanguageStats } from '@/data/language-stats';
import { countActiveFilters, EMPTY_SHELF_FILTER, filterAndSortShelfBooks } from '@/data/shelf-filter';
import type { Book } from '@/data/types';

import { book, log } from './helpers';

describe('backward-compatible defaults for existing books', () => {
  test('missing holdingStatus defaults to unknown and missing language defaults to unassigned (never zh)', () => {
    const legacy = book('old', '舊書', { language: undefined, holdingStatus: undefined });
    expect(bookHoldingStatus(legacy)).toBe('unknown');
    expect(isOnHand(legacy)).toBe(false);
    expect(bookLanguage(legacy)).toBe('unassigned');
  });

  test('isOnHand includes owned and library, excluding gone and unknown', () => {
    expect(isOnHand({ holdingStatus: 'owned' })).toBe(true);
    expect(isOnHand({ holdingStatus: 'library' })).toBe(true);
    expect(isOnHand({ holdingStatus: 'gone' })).toBe(false);
    expect(isOnHand({ holdingStatus: 'unknown' })).toBe(false);
    expect(isOnHand({})).toBe(false);
  });
});

describe('title-based language auto-classification', () => {
  test('classifies kana as ja, Latin-only as en, CJK as zh, and purely numeric as unassigned', () => {
    expect(autoClassifyLanguageByTitle('ノンタン ぶらんこのせて')).toBe('ja');
    expect(autoClassifyLanguageByTitle('おばけの天ぷら')).toBe('ja');
    expect(autoClassifyLanguageByTitle('100 Things to Know About Space!')).toBe('en');
    expect(autoClassifyLanguageByTitle('Café at the Corner')).toBe('en');
    expect(autoClassifyLanguageByTitle('100層樓的家')).toBe('zh');
    expect(autoClassifyLanguageByTitle('ABC 動物認知書')).toBe('zh');
    expect(autoClassifyLanguageByTitle('12345')).toBe('unassigned');
  });

  test('planAutoClassifyLanguages only updates unassigned books and never overwrites assigned ones', () => {
    const books = [
      book('1', 'おふねにのって', { language: 'unassigned' }),
      book('2', 'Frog and Toad', { language: undefined }),
      book('3', '月亮晚安', { language: 'nan' }), // manually set to Taiwanese
      book('4', '生氣王子', { language: 'unassigned' }),
    ];
    const plan = planAutoClassifyLanguages(books);
    expect(plan.unassignedTotal).toBe(3);
    expect(plan.counts).toEqual({ zh: 1, en: 1, ja: 1 });
    expect(plan.updates.has('3')).toBe(false);
    expect(plan.updates.get('1')).toBe('ja');
    expect(plan.updates.get('2')).toBe('en');
    expect(plan.updates.get('4')).toBe('zh');
  });
});

describe('shelf multi-criteria filtering & series volume sorting', () => {
  const shelfBook = (id: string, title: string, extra: Partial<Book> = {}): Book => ({
    ...book(id, title, extra),
    childId: 'k1',
    shelved: true,
  });

  const books: Book[] = [
    shelfBook('a', '神奇樹屋 番外', {
      holdingStatus: 'owned',
      language: 'zh',
      series: { name: '神奇樹屋', volume: null },
      topics: ['幽默冒險', '歷史文化'],
    }),
    shelfBook('b', '神奇樹屋 10', {
      holdingStatus: 'library',
      language: 'en',
      series: { name: '神奇樹屋', volume: 10 },
      topics: ['幽默冒險'],
    }),
    shelfBook('c', '神奇樹屋 2', {
      holdingStatus: 'gone',
      language: 'zh',
      series: { name: '神奇樹屋', volume: 2 },
      topics: ['幽默冒險', '數學'],
    }),
    shelfBook('d', '生氣王子', {
      holdingStatus: 'owned',
      language: 'nan',
      topics: ['情緒', '品格成長'],
    }),
    shelfBook('e', '舊書無分類', {
      holdingStatus: undefined,
      language: undefined,
    }),
  ];
  const logs = [log('k1', 'a', '2026-12-10', { times: 2 }), log('k1', 'c', '2026-12-08', { times: 1 })];
  const stats = bookStats(logs);
  const isRead = (id: string) => stats.has(id);

  test('onHandOnly excludes gone and unknown, and intersects with languages and topics', () => {
    const f = {
      ...EMPTY_SHELF_FILTER,
      onHandOnly: true,
      languages: ['zh' as const, 'en' as const],
      topics: ['幽默冒險'],
    };
    expect(countActiveFilters(f)).toBe(4);
    const out = filterAndSortShelfBooks(books, f, 'recent', '', isRead, logs, stats);
    expect(out.map((b) => b.id)).toEqual(['a', 'b']);
  });

  test('selecting a series sorts by volume ascending with unnumbered books last', () => {
    const f = { ...EMPTY_SHELF_FILTER, series: '神奇樹屋' };
    const out = filterAndSortShelfBooks(books, f, 'recent', '', isRead, logs, stats);
    expect(out.map((b) => b.id)).toEqual(['c', 'b', 'a']);
  });

  test('readStatus filter distinguishes read vs unread even for gone library books', () => {
    const f = { ...EMPTY_SHELF_FILTER, holdingStatus: 'gone' as const, readStatus: 'read' as const };
    const out = filterAndSortShelfBooks(books, f, 'recent', '', isRead, logs, stats);
    expect(out.map((b) => b.id)).toEqual(['c']);
  });
});

describe('monthly language statistics', () => {
  const library = [
    book('zh1', '中文書', { language: 'zh', isBilingual: true }),
    book('en1', 'English Book', { language: 'en' }),
    book('ja1', 'にほんご', { language: 'ja' }),
    book('nan1', '台語冊', { language: 'nan' }),
    book('old1', '未標語言書', { language: undefined }),
  ];

  const logs = [
    log('k1', 'zh1', '2026-12-01', { times: 3 }),
    log('k1', 'zh1', '2026-12-05', { times: 1 }),
    log('k1', 'en1', '2026-12-02', { times: 2 }),
    log('k1', 'old1', '2026-12-03', { times: 2 }),
    log('k1', 'nan1', '2026-11-15', { times: 1 }),
  ];

  test('availableMonths returns distinct months newest first', () => {
    expect(availableMonths(logs)).toEqual(['2026-12', '2026-11']);
  });

  test('reads metric sums check-in times, keeps unassigned separate, does not double-count bilingual, and sums to 100%', () => {
    const res = monthlyLanguageStats(logs, library, '2026-12', 'reads');
    expect(res.total).toBe(8);
    const map = new Map(res.items.map((i) => [i.language, i]));
    expect(map.get('zh')).toMatchObject({ count: 4, percent: 50 });
    expect(map.get('en')).toMatchObject({ count: 2, percent: 25 });
    expect(map.get('unassigned')).toMatchObject({ count: 2, percent: 25 });
    expect(res.items.reduce((sum, i) => sum + i.percent, 0)).toBeCloseTo(100, 5);
  });

  test('books metric counts each book once per month and largest-remainder sums strictly to 100%', () => {
    const res = monthlyLanguageStats(logs, library, '2026-12', 'books');
    // zh1 (read 4 times -> 1 book), en1 (1 book), old1 (1 book) => 3 unique books = 33.4% + 33.3% + 33.3% = 100%
    expect(res.total).toBe(3);
    const nonZero = res.items.filter((i) => i.count > 0);
    expect(nonZero).toHaveLength(3);
    const totalPct = Math.round(nonZero.reduce((sum, i) => sum + i.percent, 0) * 10) / 10;
    expect(totalPct).toBe(100);
    expect(formatPercent(50)).toBe('50%');
    expect(formatPercent(33.3)).toBe('33.3%');
  });
});
