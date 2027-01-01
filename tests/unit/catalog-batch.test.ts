import {
  exportCatalogCsv,
  exportCatalogJson,
  normalizeFlexibleDate,
  planCatalogUpdate,
} from '@/data/catalog-batch';

import { book } from './helpers';

describe('catalog CSV/JSON export and batch update', () => {
  test('normalizes standard YYYY-MM-DD and Excel YYYY/M/D dates', () => {
    expect(normalizeFlexibleDate('2027-01-08')).toBe('2027-01-08');
    expect(normalizeFlexibleDate('2027/1/8')).toBe('2027-01-08');
    expect(normalizeFlexibleDate('')).toBeNull();
    expect(normalizeFlexibleDate(null)).toBeNull();
    expect(normalizeFlexibleDate('2027-02-30')).toBeUndefined();
    expect(normalizeFlexibleDate('not-a-date')).toBeUndefined();
  });

  test('exports CSV with BOM and round-trips edits including Chinese aliases and Excel dates', () => {
    const books = [
      book('b1', '小企鵝搭火車', { author: '工藤紀子', holdingStatus: 'unknown', language: 'zh', ratings: { xinyi: 'love' } }),
      book('b2', 'Winnie Flies Again', {
        author: 'Valerie Thomas, Korky Paul',
        holdingStatus: 'library',
        library: { source: 'tpml', dueDate: '2027-01-08' },
        language: 'en',
        topics: ['幽默冒險'],
      }),
    ];

    const csv = exportCatalogCsv(books);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    // Unedited round-trip reports 0 changes.
    expect(planCatalogUpdate(csv, books).changed).toBe(0);

    // Partial-column CSV using Chinese labels + Excel slash date:
    const editedCsv = [
      'id,目前狀態,來源,到期日,語言,標籤',
      'b1,圖書館借閱中,北市圖,2027/1/15,中文,幽默冒險、情緒',
      'b2,已離家,北市圖,,,',
      'missing_id,在家,自有,,,',
    ].join('\n');

    const plan = planCatalogUpdate(editedCsv, books);
    expect(plan.totalRows).toBe(3);
    expect(plan.matched).toBe(2);
    expect(plan.changed).toBe(2);
    expect(plan.unmatched).toBe(1);

    const updated1 = plan.updates.get('b1')!;
    expect(updated1.holdingStatus).toBe('library');
    expect(updated1.library).toEqual({ source: 'tpml', dueDate: '2027-01-15' });
    expect(updated1.topics).toEqual(['幽默冒險', '情緒']);
    // Untouched fields like ratings and title are preserved!
    expect(updated1.ratings).toEqual({ xinyi: 'love' });
    expect(updated1.title).toBe('小企鵝搭火車');

    const updated2 = plan.updates.get('b2')!;
    expect(updated2.holdingStatus).toBe('gone');
    expect(updated2.library).toEqual({ source: 'tpml', dueDate: null });
    // Title/author untouched since columns were omitted.
    expect(updated2.title).toBe('Winnie Flies Again');
  });

  test('exports and imports JSON catalog (and also supports full backup JSON format)', () => {
    const books = [
      book('b1', '神奇樹屋 1', { isbn: '9789861111111', holdingStatus: 'unknown', language: 'zh' }),
      book('b2', 'Frog and Toad', { holdingStatus: 'library', library: { source: 'tpml', dueDate: '2027-01-10' }, language: 'en' }),
    ];

    const exported = JSON.parse(exportCatalogJson(books));
    expect(exported.format).toBe('xiaoshuchong-books');
    exported.books[0].holdingStatus = 'owned';
    exported.books[1].library = { source: 'tpml', dueDate: '2027-02-09' };

    const plan = planCatalogUpdate(JSON.stringify(exported), books);
    expect(plan.changed).toBe(2);
    expect(plan.updates.get('b1')?.holdingStatus).toBe('owned');
    expect(plan.updates.get('b1')?.library).toEqual({ source: 'owned', dueDate: null });
    expect(plan.updates.get('b2')?.library).toEqual({ source: 'tpml', dueDate: '2027-02-09' });

    // Also supports modifying books inside a full backup JSON (`xiaoshuchong-backup`)!
    const backup = {
      format: 'xiaoshuchong-backup',
      version: 1,
      exportedAt: '2027-01-01T00:00:00.000Z',
      data: {
        books: [{ id: 'b1', library: { source: 'tpml', dueDate: '2027-01-20' } }],
      },
    };
    const fromBackup = planCatalogUpdate(JSON.stringify(backup), books);
    expect(fromBackup.changed).toBe(1);
    expect(fromBackup.updates.get('b1')?.holdingStatus).toBe('library');
    expect(fromBackup.updates.get('b1')?.library).toEqual({ source: 'tpml', dueDate: '2027-01-20' });
  });
});
