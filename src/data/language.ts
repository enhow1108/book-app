import type { BookLanguage, LibraryBook } from './types';

export const LANGUAGES: readonly { value: BookLanguage; label: string; color: string }[] = [
  { value: 'zh', label: '中文', color: '#E2B74B' },
  { value: 'en', label: '英文', color: '#7DA39B' },
  { value: 'ja', label: '日文', color: '#D48A75' },
  { value: 'nan', label: '台語', color: '#9C89B8' },
  { value: 'unassigned', label: '未分類', color: '#CEC7B8' },
];

/** The four concrete languages offered for quick picking (excluding 未分類). */
export const ASSIGNED_LANGUAGES = LANGUAGES.filter((l) => l.value !== 'unassigned');

const VALID = new Set<BookLanguage>(['zh', 'en', 'ja', 'nan', 'unassigned']);

/** Resolves a book's primary language; missing or unknown values strictly count as 'unassigned', never 'zh'. */
export function bookLanguage(book?: { language?: BookLanguage }): BookLanguage {
  const l = book?.language;
  return l && VALID.has(l) ? l : 'unassigned';
}

export const languageLabel = (language?: BookLanguage) =>
  LANGUAGES.find((l) => l.value === bookLanguage({ language }))?.label ?? '未分類';

export const languageColor = (language?: BookLanguage) =>
  LANGUAGES.find((l) => l.value === bookLanguage({ language }))?.color ?? '#CEC7B8';

const KANA_RE = /[\u3040-\u30ff]/;
const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

/**
 * Classifies a book title into a primary language for one-time migration of `unassigned` books:
 * - Hiragana / Katakana -> 'ja'
 * - No CJK ideographs and nearly all non-punctuation/digit characters are Latin letters -> 'en'
 * - Any other title with CJK ideographs -> 'zh' (Taiwanese books can be adjusted manually later)
 * - Otherwise stays 'unassigned'
 */
export function autoClassifyLanguageByTitle(title: string): BookLanguage {
  if (KANA_RE.test(title)) return 'ja';
  const hasCjk = CJK_RE.test(title);
  const stripped = title.normalize('NFKC').replace(/[\s\d\p{P}\p{S}]+/gu, '');
  if (!hasCjk && stripped.length > 0) {
    const latin = (stripped.match(/\p{Script=Latin}/gu) ?? []).length;
    if (latin / stripped.length >= 0.8) return 'en';
  }
  if (hasCjk) return 'zh';
  return 'unassigned';
}

/** Kana means Japanese; other CJK characters mean Chinese; anything else counts as English. */
export function guessLanguage(text: string): BookLanguage {
  const classified = autoClassifyLanguageByTitle(text);
  return classified === 'unassigned' ? 'en' : classified;
}

/** Turns a language code from a book database (zh-TW, ja, en-US, ...) into ours, guessing from the title when unsure. */
export function fromLanguageCode(code: string | undefined, title: string): BookLanguage {
  const c = code?.toLowerCase() ?? '';
  if (c.startsWith('ja') || c === 'jpn') return 'ja';
  if (c === 'nan' || c.startsWith('nan-') || c === 'tw') return 'nan';
  if (c.startsWith('zh') || c === 'chi' || c === 'zho') return 'zh';
  if (c.startsWith('en') || c === 'eng') return 'en';
  return guessLanguage(title);
}

export type AutoClassifyPlan = {
  /** Total books currently marked 'unassigned' (or missing language). */
  unassignedTotal: number;
  /** Map of bookId -> newly classified language (only books that would change from 'unassigned'). */
  updates: Map<string, BookLanguage>;
  counts: Record<'zh' | 'en' | 'ja', number>;
  /** Books that remain 'unassigned' even after title rules (e.g. purely numeric titles). */
  remaining: number;
};

/**
 * Computes a safe one-time classification plan that ONLY inspects books currently at 'unassigned',
 * never overwriting books whose language is already set.
 */
export function planAutoClassifyLanguages(books: readonly LibraryBook[]): AutoClassifyPlan {
  const updates = new Map<string, BookLanguage>();
  const counts = { zh: 0, en: 0, ja: 0 };
  let unassignedTotal = 0;
  let remaining = 0;
  for (const b of books) {
    if (bookLanguage(b) !== 'unassigned') continue;
    unassignedTotal++;
    const next = autoClassifyLanguageByTitle(b.title);
    if (next === 'zh' || next === 'en' || next === 'ja') {
      updates.set(b.id, next);
      counts[next]++;
    } else {
      remaining++;
    }
  }
  return { unassignedTotal, updates, counts, remaining };
}
