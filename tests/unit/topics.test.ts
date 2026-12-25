import {
  allSeries,
  compareBySeriesVolume,
  DEFAULT_TOPICS,
  formatSeries,
  mergeBookTopics,
  normalizeBookTopics,
  normalizeSeries,
  parseTopicCell,
  removeTopicFromBooks,
  renameTopicInBooks,
  resolveTopics,
} from '@/data/topics';

import { book } from './helpers';

describe('DEFAULT_TOPICS', () => {
  test('contains the exact 10 built-in topics with short names and reference hints', () => {
    expect(DEFAULT_TOPICS).toHaveLength(10);
    expect(DEFAULT_TOPICS.map((t) => [t.name, t.hint])).toEqual([
      ['情緒', '情緒覺察、自信、害怕、同理心、人際與友誼'],
      ['民主', '公民意識、平等、多元尊重、環保、社會議題'],
      ['數學', '數感、空間、邏輯、時間、規律、圖形'],
      ['科普自然', '動物、植物、天文、身體、交通工具、科學原理'],
      ['生活習慣', '作息、刷牙如廁、飲食、安全、禮貌、手足相處'],
      ['幽默冒險', '純趣味、想像力、偵探懸疑、日常搞笑、冒險故事'],
      ['品格成長', '誠實、勇氣、分享、合作、面對失敗與挫折'],
      ['歷史文化', '節慶習俗、世界各國、歷史人物、神話傳說'],
      ['藝術美感', '顏色形狀、音樂、繪畫、創意、觀察力'],
      ['語文認知', '字彙啟蒙、注音韻文、找找書、翻翻書、互動遊戲書'],
    ]);
  });
});

describe('topic & series normalization helpers', () => {
  test('normalizeBookTopics trims, deduplicates and returns undefined when empty', () => {
    expect(normalizeBookTopics([])).toBeUndefined();
    expect(normalizeBookTopics(['  ', ''])).toBeUndefined();
    expect(normalizeBookTopics([' 情緒 ', '數學', '情緒'])).toEqual(['情緒', '數學']);
  });

  test('mergeBookTopics preserves existing order and appends unique incoming tags', () => {
    expect(mergeBookTopics(['情緒'], ['數學', '情緒', '品格成長'])).toEqual(['情緒', '數學', '品格成長']);
    expect(mergeBookTopics(undefined, undefined)).toBeUndefined();
  });

  test('normalizeSeries accepts both structured BookSeries and legacy plain strings', () => {
    expect(normalizeSeries('  屁屁偵探  ')).toEqual({ name: '屁屁偵探', volume: null });
    expect(normalizeSeries({ name: ' 神奇樹屋 ', volume: 3 })).toEqual({ name: '神奇樹屋', volume: 3 });
    expect(formatSeries({ name: '神奇樹屋', volume: 3 })).toBe('神奇樹屋 第3集');
    expect(formatSeries('屁屁偵探')).toBe('屁屁偵探');
    expect(normalizeSeries('   ')).toBeUndefined();
    expect(normalizeSeries(undefined)).toBeUndefined();
  });

  test('compareBySeriesVolume sorts ascending by volume with null volumes last', () => {
    const list = [
      book('u', '神奇樹屋 番外', { series: { name: '神奇樹屋', volume: null } }),
      book('v10', '神奇樹屋10', { series: { name: '神奇樹屋', volume: 10 } }),
      book('v2', '神奇樹屋2', { series: { name: '神奇樹屋', volume: 2 } }),
      book('v1', '神奇樹屋1', { series: { name: '神奇樹屋', volume: 1 } }),
    ];
    expect([...list].sort(compareBySeriesVolume).map((b) => b.id)).toEqual(['v1', 'v2', 'v10', 'u']);
  });

  test('parseTopicCell splits multi-tag CSV strings cleanly', () => {
    expect(parseTopicCell('情緒、品格成長 / 幽默冒險')).toEqual(['情緒', '品格成長', '幽默冒險']);
    expect(parseTopicCell('  ')).toBeUndefined();
  });

  test('allSeries lists unique series sorted by book count then name', () => {
    const books = [
      book('1', '屁屁偵探1', { series: { name: '屁屁偵探', volume: 1 } }),
      book('2', '神奇樹屋1', { series: '神奇樹屋' }),
      book('3', '屁屁偵探2', { series: ' 屁屁偵探 ' }),
      book('4', '單本繪本'),
    ];
    expect(allSeries(books)).toEqual(['屁屁偵探', '神奇樹屋']);
  });
});

describe('resolveTopics and book propagation', () => {
  test('empty storage resolves to all 10 built-in topics; overrides, deletions and custom tags apply in order', () => {
    expect(resolveTopics([]).map((t) => t.name)).toEqual(DEFAULT_TOPICS.map((t) => t.name));

    const resolved = resolveTopics([
      { id: 'builtin:emotion', name: '情緒覺察', hint: '新說明', order: 0 },
      { id: 'builtin:democracy', name: '民主', deleted: true, order: 1 },
      { id: 'custom-1', name: '睡前晚安', hint: '舒緩、入睡', order: 10 },
    ]);
    expect(resolved.map((t) => t.name)).toEqual([
      '情緒覺察',
      '數學',
      '科普自然',
      '生活習慣',
      '幽默冒險',
      '品格成長',
      '歷史文化',
      '藝術美感',
      '語文認知',
      '睡前晚安',
    ]);
    expect(resolved[0].hint).toBe('新說明');
  });

  test('renameTopicInBooks and removeTopicFromBooks leave untouched books identical by reference', () => {
    const b1 = book('1', '生氣王子', { topics: ['情緒', '品格成長'] });
    const b2 = book('2', '數學繪本', { topics: ['數學'] });
    const renamed = renameTopicInBooks([b1, b2], '情緒', '情緒管理');
    expect(renamed[0].topics).toEqual(['情緒管理', '品格成長']);
    expect(renamed[1]).toBe(b2);

    const removed = removeTopicFromBooks(renamed, '數學');
    expect(removed[0]).toBe(renamed[0]);
    expect(removed[1].topics).toBeUndefined();
  });
});
