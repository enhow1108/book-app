import type { BookStatus, ReadingMode } from './types';

export const STATUSES: { value: BookStatus; label: string }[] = [
  { value: 'reading', label: '在讀' },
  { value: 'done', label: '讀完了' },
  { value: 'want', label: '想讀' },
  { value: 'avoid', label: '避雷' },
];

const MODE_LABELS: Record<ReadingMode, string> = {
  self: '自己看',
  mom: '大人唸',
  together: '一起看',
};

export const READING_MODES: { value: ReadingMode; label: string }[] = [
  { value: 'self', label: MODE_LABELS.self },
  { value: 'mom', label: MODE_LABELS.mom },
];

export const ALL_READING_MODES: { value: ReadingMode; label: string }[] = [
  { value: 'self', label: MODE_LABELS.self },
  { value: 'mom', label: MODE_LABELS.mom },
  { value: 'together', label: MODE_LABELS.together },
];

export const modeLabel = (mode?: ReadingMode) => (mode ? MODE_LABELS[mode] : undefined);
