import type { HoldingStatus } from './types';

export const HOLDING_STATUSES: readonly { value: HoldingStatus; label: string; shortLabel: string }[] = [
  { value: 'owned', label: '在家（買的）', shortLabel: '在家' },
  { value: 'library', label: '圖書館借閱中', shortLabel: '圖書館借閱' },
  { value: 'gone', label: '已離家', shortLabel: '已離家' },
  { value: 'unknown', label: '未標記', shortLabel: '未標記' },
];

const VALID = new Set<HoldingStatus>(['owned', 'library', 'gone', 'unknown']);

/** Resolves a book's holding status; older books missing the field count as 'unknown'. */
export function bookHoldingStatus(book?: { holdingStatus?: HoldingStatus }): HoldingStatus {
  const s = book?.holdingStatus;
  return s && VALID.has(s) ? s : 'unknown';
}

export function holdingLabel(status?: HoldingStatus): string {
  const resolved = status && VALID.has(status) ? status : 'unknown';
  return HOLDING_STATUSES.find((h) => h.value === resolved)?.label ?? '未標記';
}

export function holdingShortLabel(status?: HoldingStatus): string {
  const resolved = status && VALID.has(status) ? status : 'unknown';
  return HOLDING_STATUSES.find((h) => h.value === resolved)?.shortLabel ?? '未標記';
}

/** True when the book is currently physically on hand (`owned` or `library`, excluding `gone` and `unknown`). */
export function isOnHand(book?: { holdingStatus?: HoldingStatus }): boolean {
  const status = bookHoldingStatus(book);
  return status === 'owned' || status === 'library';
}

/** Parses a holding status from CSV cells in English or Chinese. */
export function parseHoldingStatus(raw: string): HoldingStatus | undefined {
  const v = raw.trim().toLowerCase();
  if (!v) return undefined;
  if (['owned', '在家', '在家（買的）', '在家(買的)', '在家(买的)', '買的', '自有'].includes(v)) return 'owned';
  if (['library', '圖書館', '圖書館借閱中', '圖書館借閱', '图书馆', '借閱', '借閱中'].includes(v)) return 'library';
  if (['gone', '已離家', '已离家', '已歸還', '已归还', '已送出', '已賣出'].includes(v)) return 'gone';
  if (['unknown', '未標記', '未标记'].includes(v)) return 'unknown';
  return undefined;
}
