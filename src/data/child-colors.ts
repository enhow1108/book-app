/**
 * Page colours a child can have, so it is clear whose books are on screen.
 * The first six are given out in turn, alternating warm and cool, until a parent picks one.
 */
export const CHILD_COLORS = [
  { key: 'orange', label: '橘', light: '#FFF9EC', dark: '#2E261B' },
  { key: 'blue', label: '藍', light: '#F5F9FC', dark: '#1C252C' },
  { key: 'yellow', label: '黃', light: '#FFFCEB', dark: '#2E2B1A' },
  { key: 'green', label: '綠', light: '#F5FAF4', dark: '#1D291E' },
  { key: 'pink', label: '粉', light: '#FEF5F7', dark: '#2F2024' },
  { key: 'purple', label: '紫', light: '#F7F4FC', dark: '#25202E' },
  { key: 'teal', label: '青', light: '#F3FAFA', dark: '#1A2A2A' },
  { key: 'red', label: '紅', light: '#FEF4F2', dark: '#30201D' },
  { key: 'sand', label: '米', light: '#FCF9F0', dark: '#2B271E' },
  { key: 'gray', label: '灰', light: '#F8F8F6', dark: '#262624' },
] as const;

const DEFAULT_ORDER = 6;

/** The colour a child shows: the one picked for them, else one by their place among the children. */
export function childColor(children: { id: string; color?: string }[], childId: string) {
  const index = children.findIndex((c) => c.id === childId);
  if (index < 0) return undefined;
  return CHILD_COLORS.find((c) => c.key === children[index].color) ?? CHILD_COLORS[index % DEFAULT_ORDER];
}
