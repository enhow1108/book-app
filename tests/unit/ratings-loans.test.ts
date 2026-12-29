import {
  bookAuthors,
  bookRatingFor,
  hasLoveRating,
  lovedByNames,
  normalizeAvoidInfo,
  normalizeLibraryInfo,
  parseAuthors,
  ratingKeyForChild,
  ratingSlots,
  readBooksByAuthor,
} from '@/data/book-meta';
import {
  addDays,
  loanCutoffs,
  organizeTpmlLoans,
  renewDueDate,
  resolveLoanCutoffs,
  unreadChildrenByBook,
} from '@/data/library-loans';

import { book, child } from './helpers';

describe('authors parsing and plain-text read list', () => {
  test('splits multi-author strings cleanly and prefers explicit authors[] when set', () => {
    expect(parseAuthors('Valerie Thomas, Korky Paul')).toEqual(['Valerie Thomas', 'Korky Paul']);
    expect(parseAuthors('山田花子、田中一郎')).toEqual(['山田花子', '田中一郎']);
    expect(parseAuthors('Eric Carle / Bill Martin Jr.')).toEqual(['Eric Carle', 'Bill Martin Jr.']);
    expect(parseAuthors('Valerie Thomas and Korky Paul')).toEqual(['Valerie Thomas', 'Korky Paul']);
    expect(bookAuthors(book('1', 'Winnie', { author: 'ignored', authors: ['Valerie Thomas', 'Korky Paul'] }))).toEqual([
      'Valerie Thomas',
      'Korky Paul',
    ]);
  });

  test('readBooksByAuthor returns only read books by that author sorted by title', () => {
    const library = [
      book('1', 'Winnie in Winter', { author: 'Valerie Thomas, Korky Paul' }),
      book('2', 'Winnie Flies Again', { author: 'Valerie Thomas, Korky Paul' }),
      book('3', 'Winnie at the Seaside', { author: 'Valerie Thomas, Korky Paul' }),
      book('4', 'Other Book', { author: 'Arnold Lobel' }),
    ];
    const readIds = new Set(['1', '2', '4']);
    const list = readBooksByAuthor(library, 'valerie thomas', (id) => readIds.has(id));
    expect(list.map((b) => b.title)).toEqual(['Winnie Flies Again', 'Winnie in Winter']);
  });
});

describe('per-child quick ratings', () => {
  test('maps 心譯/瀚瀚 to canonical keys, defaults missing ratings to neutral, and detects ❤️ love', () => {
    const kids = [child('c1', '心譯'), child('c2', '瀚瀚')];
    expect(ratingKeyForChild(kids[0])).toBe('xinyi');
    expect(ratingKeyForChild(kids[1])).toBe('hanhan');
    expect(ratingSlots(kids)).toEqual([
      { key: 'xinyi', label: '心譯' },
      { key: 'hanhan', label: '瀚瀚' },
    ]);
    // Empty children still yields default 心譯 & 瀚瀚 rows.
    expect(ratingSlots([]).map((s) => s.key)).toEqual(['xinyi', 'hanhan']);

    const b = book('1', 'Winnie Flies Again', { ratings: { xinyi: 'love' } });
    expect(bookRatingFor(b, 'xinyi')).toBe('love');
    expect(bookRatingFor(b, 'hanhan')).toBe('neutral');
    expect(hasLoveRating(b)).toBe(true);
    expect(lovedByNames(b, kids)).toEqual(['心譯']);
    expect(hasLoveRating(book('2', 'Plain'))).toBe(false);
  });
});

describe('avoidInfo & library normalization', () => {
  test('normalizes avoidInfo and clears revisitAfter for permanent avoid', () => {
    expect(normalizeAvoidInfo({ type: 'permanent', reason: ' 字太多 ', revisitAfter: '2027-06-01' })).toEqual({
      type: 'permanent',
      reason: '字太多',
    });
    expect(normalizeAvoidInfo({ type: 'too_early', reason: '字太多', revisitAfter: '2027-06-01' })).toEqual({
      type: 'too_early',
      reason: '字太多',
      revisitAfter: '2027-06-01',
    });
    expect(normalizeLibraryInfo({ source: 'tpml', dueDate: '2027-01-08' })).toEqual({
      source: 'tpml',
      dueDate: '2027-01-08',
    });
    expect(normalizeLibraryInfo({ source: 'tpml', dueDate: '2027-02-30' })).toEqual({
      source: 'tpml',
      dueDate: null,
    });
  });
});

describe('TPML library loan cutoffs and grouping', () => {
  test('computes upcoming Friday and following Friday from any day of the week', () => {
    // Sun 2026-12-27 -> Fri 2027-01-01 & Fri 2027-01-08
    expect(loanCutoffs('2026-12-27')).toEqual({ thisFriday: '2027-01-01', nextFriday: '2027-01-08' });
    // Wed 2026-12-30 -> Fri 2027-01-01 & Fri 2027-01-08
    expect(loanCutoffs('2026-12-30')).toEqual({ thisFriday: '2027-01-01', nextFriday: '2027-01-08' });
    // Fri 2027-01-01 -> Fri 2027-01-01 (today) & Fri 2027-01-08
    expect(loanCutoffs('2027-01-01')).toEqual({ thisFriday: '2027-01-01', nextFriday: '2027-01-08' });
    // Sat 2027-01-02 -> Fri 2027-01-08 & Fri 2027-01-15
    expect(loanCutoffs('2027-01-02')).toEqual({ thisFriday: '2027-01-08', nextFriday: '2027-01-15' });
    expect(addDays('2027-01-08', 30)).toBe('2027-02-07');
    expect(renewDueDate('2027-01-08')).toBe('2027-02-07');
  });

  test('organizeTpmlLoans groups active TPML loans into the 3 sections and collapses next-week read & later', () => {
    const library = [
      book('u1', '本週未讀逾期', { library: { source: 'tpml', dueDate: '2026-12-25' } }),
      book('u2', '本週未讀', { library: { source: 'tpml', dueDate: '2027-01-01' } }),
      book('r1', '本週已讀超愛', { library: { source: 'tpml', dueDate: '2026-12-30' }, ratings: { xinyi: 'love' } }),
      book('nu1', '下週未讀', { library: { source: 'tpml', dueDate: '2027-01-08' } }),
      book('nr1', '下週已讀', { library: { source: 'tpml', dueDate: '2027-01-05' } }),
      book('later1', '剛續借的書', { library: { source: 'tpml', dueDate: '2027-02-01' } }),
      book('ret1', '已歸還的書', { library: { source: 'tpml', dueDate: null }, holdingStatus: 'gone' }),
      book('own1', '自有書', { library: { source: 'owned', dueDate: null }, holdingStatus: 'owned' }),
      book('miss1', '缺到期日借書', { holdingStatus: 'library' }),
    ];
    const readIds = new Set(['r1', 'nr1']);
    const res = organizeTpmlLoans(library, (id) => readIds.has(id), '2026-12-27');

    expect(res.thisFriday).toBe('2027-01-01');
    expect(res.nextFriday).toBe('2027-01-08');
    expect(res.thisWeekUnread.map((l) => [l.book.id, l.overdue])).toEqual([
      ['u1', true],
      ['u2', false],
    ]);
    expect(res.thisWeekRead.map((l) => l.book.id)).toEqual(['r1']);
    expect(res.nextWeekUnread.map((l) => l.book.id)).toEqual(['nu1']);
    expect(res.nextWeekRead.map((l) => l.book.id)).toEqual(['nr1']);
    expect(res.later.map((l) => l.book.id)).toEqual(['later1']);
    expect(res.missingDueDate.map((b) => b.id)).toEqual(['miss1']);
    expect(res.isCustom).toBe(false);
  });

  test('supports custom first and second cutoff overrides and regroups loans accordingly', () => {
    // Only first cutoff overridden -> second follows as first + 7 days.
    expect(resolveLoanCutoffs('2026-12-27', { first: '2027-01-03' })).toEqual({
      thisFriday: '2027-01-03',
      nextFriday: '2027-01-10',
      isCustom: true,
    });
    // Both overridden -> exact custom dates respected; inverted second clamps to first.
    expect(resolveLoanCutoffs('2026-12-27', { first: '2027-01-03', second: '2027-01-12' })).toEqual({
      thisFriday: '2027-01-03',
      nextFriday: '2027-01-12',
      isCustom: true,
    });
    expect(resolveLoanCutoffs('2026-12-27', { first: '2027-01-05', second: '2027-01-02' })).toEqual({
      thisFriday: '2027-01-05',
      nextFriday: '2027-01-05',
      isCustom: true,
    });

    const library = [
      book('b1', '週五到期', { library: { source: 'tpml', dueDate: '2027-01-01' } }),
      book('b2', '週日到期', { library: { source: 'tpml', dueDate: '2027-01-03' } }),
      book('b3', '下週三到期', { library: { source: 'tpml', dueDate: '2027-01-13' } }),
    ];
    // With default cutoffs (1/1, 1/8): b1 in thisWeek, b2 in nextWeek, b3 in later.
    const def = organizeTpmlLoans(library, () => false, '2026-12-27');
    expect(def.thisWeekUnread.map((l) => l.book.id)).toEqual(['b1']);
    expect(def.nextWeekUnread.map((l) => l.book.id)).toEqual(['b2']);
    expect(def.later.map((l) => l.book.id)).toEqual(['b3']);

    // Customizing cutoffs to (1/3, 1/13) pulls b2 into Section 1 and b3 into Section 3.
    const custom = organizeTpmlLoans(library, () => false, '2026-12-27', {
      first: '2027-01-03',
      second: '2027-01-13',
    });
    expect(custom.isCustom).toBe(true);
    expect(custom.thisWeekUnread.map((l) => l.book.id)).toEqual(['b1', 'b2']);
    expect(custom.nextWeekUnread.map((l) => l.book.id)).toEqual(['b3']);
    expect(custom.later).toEqual([]);
  });

  test('requires ALL children to have read a book and reports which children have not read it yet', () => {
    const kids = [child('c1', '心譯'), child('c2', '瀚瀚')];
    const library = [
      book('none', '都沒看', { library: { source: 'tpml', dueDate: '2027-01-01' } }),
      book('only1', '只看過一人', { library: { source: 'tpml', dueDate: '2027-01-01' } }),
      book('both', '兩人都看過', { library: { source: 'tpml', dueDate: '2027-01-01' } }),
      book('shelfDone', '一人打卡一人讀完', { library: { source: 'tpml', dueDate: '2027-01-05' } }),
    ];
    const logs = [
      { childId: 'c1', bookId: 'only1' },
      { childId: 'c1', bookId: 'both' },
      { childId: 'c2', bookId: 'both' },
      { childId: 'c1', bookId: 'shelfDone' },
    ];
    const shelf = [{ childId: 'c2', bookId: 'shelfDone', status: 'done' }];

    const unreadOf = unreadChildrenByBook(kids, logs, shelf);
    const res = organizeTpmlLoans(library, () => false, '2026-12-27', undefined, unreadOf);

    expect(res.thisWeekUnread.map((l) => [l.book.id, l.unreadChildren.map((c) => c.name)])).toEqual([
      ['only1', ['瀚瀚']],
      ['none', ['心譯', '瀚瀚']],
    ]);
    expect(res.thisWeekRead.map((l) => [l.book.id, l.unreadChildren])).toEqual([['both', []]]);
    expect(res.nextWeekRead.map((l) => l.book.id)).toEqual(['shelfDone']);
  });
});
