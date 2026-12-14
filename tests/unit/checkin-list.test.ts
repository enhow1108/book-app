import {
  addCodeItem,
  addLibraryItem,
  addTitleItem,
  looksLikeCode,
  markCodeMissing,
  pickShelfBookForItem,
  readyCheckinItems,
} from '@/data/checkin-list';

import { book } from './helpers';

test('looksLikeCode tells barcodes/ISBNs apart from book titles', () => {
  expect(looksLikeCode('9786660000000')).toBe(true);
  expect(looksLikeCode('978-666-000-001-7')).toBe(true);
  expect(looksLikeCode('4910123450650')).toBe(true);
  expect(looksLikeCode('006444021X')).toBe(true);

  expect(looksLikeCode('1984')).toBe(false);
  expect(looksLikeCode('100層樓的家')).toBe(false);
  expect(looksLikeCode('Frog and Toad')).toBe(false);
  expect(looksLikeCode('')).toBe(false);
});

test('mixing barcodes and titles builds one list without duplicating the same book', () => {
  const shelf = [
    book('b1', '月亮晚安', { isbn: '9780000000011' }),
    book('b2', '好餓的毛毛蟲'),
  ];

  // Scan a shelf book by barcode -> immediately known, no lookup needed.
  const r1 = addCodeItem([], '978-0-00-000001-1', shelf);
  expect(r1.addedCode).toBeUndefined();
  expect(r1.items).toHaveLength(1);
  expect(r1.items[0]).toMatchObject({ status: 'known', times: 1, book: { title: '月亮晚安' } });

  // Scanning the same barcode again does not duplicate or bump count.
  const r2 = addCodeItem(r1.items, '9780000000011', shelf);
  expect(r2.items).toHaveLength(1);
  expect(r2.items[0].times).toBe(1);

  // Typing a new book title adds a manual item.
  const l3 = addTitleItem(r2.items, '手寫新書', shelf);
  expect(l3).toHaveLength(2);
  expect(l3[0]).toMatchObject({ status: 'manual', times: 1, book: { title: '手寫新書', language: 'zh' } });

  // Typing a shelf book title matches the existing shelf book; picking it again bumps times.
  const l4 = addTitleItem(l3, '好餓的毛毛蟲', shelf);
  expect(l4).toHaveLength(3);
  expect(l4[0]).toMatchObject({ status: 'known', times: 1, book: { title: '好餓的毛毛蟲' } });
  const l5 = addLibraryItem(l4, shelf[1]);
  expect(l5).toHaveLength(3);
  expect(l5[0].times).toBe(2);

  // Ready items are returned oldest-added first.
  const ready = readyCheckinItems(l5);
  expect(ready.map((r) => [r.book.title, r.times])).toEqual([
    ['月亮晚安', 1],
    ['手寫新書', 1],
    ['好餓的毛毛蟲', 2],
  ]);
});

test('an unknown barcode can be matched to a shelf book and keeps its barcode', () => {
  const shelf = [book('b1', '寒冬的書', { isbn: '9780000000011' })];
  const r1 = addCodeItem([], '4910123450650', shelf);
  expect(r1.addedCode).toBe('4910123450650');
  expect(r1.items[0].status).toBe('looking');

  const missing = markCodeMissing(r1.items, '4910123450650');
  expect(missing[0]).toMatchObject({ status: 'missing', missingKind: 'other', book: { language: 'ja' } });

  const matched = pickShelfBookForItem(missing, missing[0].id, shelf[0]);
  expect(matched[0].status).toBe('known');
  expect(matched[0].book.title).toBe('寒冬的書');
  expect(matched[0].book.codes).toContain('4910123450650');
});

test('readyCheckinItems skips looking/blank items and merges duplicates by title', () => {
  const r1 = addCodeItem([], '9786660000000', []);
  const r2 = addCodeItem(r1.items, '9786660000017', []);
  let list = markCodeMissing(r2.items, '9786660000000');
  // One stays looking, one is missing with blank title, two manual/title items have the same book.
  list = addTitleItem(list, '小熊上學', []);
  list = [
    {
      id: 'extra',
      code: '9786660000024',
      status: 'missing',
      book: { title: '小熊上學', author: '作者A', language: 'zh', isbn: '9786660000024' },
      times: 2,
    },
    ...list,
  ];
  const ready = readyCheckinItems(list);
  expect(ready).toHaveLength(1);
  expect(ready[0]).toMatchObject({
    times: 3,
    book: { title: '小熊上學', author: '作者A', isbn: '9786660000024' },
  });
});
