/**
 * Page colours a child can have, so it is clear whose books are on screen.
 * The first six are given out in turn, alternating warm and cool, until a parent picks one.
 */
export const CHILD_COLORS = [
  { key: 'orange', label: '橘', light: '#EFE5DD', dark: '#2E251E' },
  { key: 'blue', label: '藍', light: '#E3EAEC', dark: '#1D272B' },
  { key: 'yellow', label: '黃', light: '#F1EDE0', dark: '#2E2B1E' },
  { key: 'green', label: '綠', light: '#E7EAE0', dark: '#23281E' },
  { key: 'pink', label: '粉', light: '#F0E6E5', dark: '#2F2222' },
  { key: 'purple', label: '紫', light: '#E9E5F0', dark: '#24202E' },
  { key: 'teal', label: '青', light: '#E1EBEB', dark: '#1B2A2A' },
  { key: 'red', label: '紅', light: '#EFE3DF', dark: '#30211D' },
  { key: 'sand', label: '米', light: '#ECE6DF', dark: '#2B2620' },
  { key: 'gray', label: '灰', light: '#E9E9E9', dark: '#262726' },
] as const;

const DEFAULT_ORDER = 6;

/** The colour a child shows: the one picked for them, else one by their place among the children. */
export function childColor(children: { id: string; color?: string }[], childId: string) {
  const index = children.findIndex((c) => c.id === childId);
  if (index < 0) return undefined;
  return CHILD_COLORS.find((c) => c.key === children[index].color) ?? CHILD_COLORS[index % DEFAULT_ORDER];
}
