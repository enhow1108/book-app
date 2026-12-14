/**
 * Page colours a child can have, so it is clear whose books are on screen.
 * The first six are given out in turn, alternating warm and cool, until a parent picks one.
 */
export const CHILD_COLORS = [
  { key: 'orange', label: '橘', light: '#F3E5DA', dark: '#2E221A' },
  { key: 'blue', label: '藍', light: '#E3EBF0', dark: '#1B252E' },
  { key: 'yellow', label: '黃', light: '#F2ECD9', dark: '#2E2A1A' },
  { key: 'green', label: '綠', light: '#E3ECE4', dark: '#1B291F' },
  { key: 'pink', label: '粉', light: '#F1E4E7', dark: '#2F1E23' },
  { key: 'purple', label: '紫', light: '#E9E5F0', dark: '#241F2E' },
  { key: 'teal', label: '青', light: '#E0ECEB', dark: '#182A2A' },
  { key: 'red', label: '紅', light: '#F2E3E1', dark: '#301E1D' },
  { key: 'sand', label: '米', light: '#ECE6DA', dark: '#2A251D' },
  { key: 'gray', label: '灰', light: '#E6E4DF', dark: '#242321' },
] as const;

const DEFAULT_ORDER = 6;

/** The colour a child shows: the one picked for them, else one by their place among the children. */
export function childColor(children: { id: string; color?: string }[], childId: string) {
  const index = children.findIndex((c) => c.id === childId);
  if (index < 0) return undefined;
  return CHILD_COLORS.find((c) => c.key === children[index].color) ?? CHILD_COLORS[index % DEFAULT_ORDER];
}
