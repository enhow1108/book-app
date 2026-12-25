import { bookLanguage, LANGUAGES } from './language';
import type { BookLanguage, LibraryBook, ReadingLog } from './types';

export type LanguageMetric = 'reads' | 'books';

export type LanguageStatItem = {
  language: BookLanguage;
  label: string;
  color: string;
  count: number;
  /** Exact share in [0, 1] for proportional bar width. */
  ratio: number;
  /** Rounded percentage (to 0.1%) adjusted via largest-remainder so non-zero items sum strictly to 100.0%. */
  percent: number;
};

export type MonthlyLanguageSummary = {
  month: string;
  metric: LanguageMetric;
  total: number;
  items: LanguageStatItem[];
};

/** Distinct YYYY-MM months present in the given logs, sorted newest first. */
export function availableMonths(logs: readonly ReadingLog[]): string[] {
  const months = new Set<string>();
  for (const l of logs) {
    if (l.date.length >= 7) months.add(l.date.slice(0, 7));
  }
  return [...months].sort((a, b) => b.localeCompare(a));
}

/** Formats YYYY-MM as "YYYY 年 M 月". */
export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-');
  return `${y} 年 ${Number(m)} 月`;
}

/** Formats a percentage with at most 1 decimal (e.g. 60 -> "60%", 33.3 -> "33.3%"). */
export function formatPercent(percent: number): string {
  return Number.isInteger(percent) ? `${percent}%` : `${percent.toFixed(1)}%`;
}

/**
 * Computes monthly primary-language breakdown for either:
 * - 'reads': total reading check-in times in that month
 * - 'books': distinct books read in that month (reading the same book multiple times counts once)
 *
 * Unassigned books strictly count under 'unassigned' (never defaulted to 'zh').
 * `isBilingual` is display-only and never double-counted; percentages sum cleanly to 100%.
 */
export function monthlyLanguageStats(
  logs: readonly ReadingLog[],
  library: readonly LibraryBook[],
  month: string,
  metric: LanguageMetric,
): MonthlyLanguageSummary {
  const byId = new Map(library.map((b) => [b.id, b]));
  const counts = new Map<BookLanguage, number>();
  for (const l of LANGUAGES) counts.set(l.value, 0);

  const seenBooks = new Set<string>();
  let total = 0;

  for (const log of logs) {
    if (!log.date.startsWith(month)) continue;
    const book = byId.get(log.bookId);
    if (!book) continue;
    const lang = bookLanguage(book);
    if (metric === 'books') {
      if (seenBooks.has(book.id)) continue;
      seenBooks.add(book.id);
      counts.set(lang, (counts.get(lang) ?? 0) + 1);
      total += 1;
    } else {
      const times = log.times ?? 1;
      counts.set(lang, (counts.get(lang) ?? 0) + times);
      total += times;
    }
  }

  // Largest-remainder method in tenths of a percent (total = 1000 => 100.0%).
  const raw = LANGUAGES.map((l) => {
    const count = counts.get(l.value) ?? 0;
    const exactTenths = total > 0 ? (count / total) * 1000 : 0;
    const floor = Math.floor(exactTenths);
    return { ...l, count, exactTenths, floor, remainder: exactTenths - floor };
  });

  if (total > 0) {
    let leftover = 1000 - raw.reduce((s, r) => s + r.floor, 0);
    const order = raw
      .map((r, idx) => ({ idx, remainder: r.remainder, count: r.count }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.remainder - a.remainder || b.count - a.count);
    for (let i = 0; i < leftover && i < order.length; i++) {
      raw[order[i].idx].floor += 1;
    }
  }

  const items: LanguageStatItem[] = raw.map((r) => ({
    language: r.value,
    label: r.label,
    color: r.color,
    count: r.count,
    ratio: total > 0 ? r.count / total : 0,
    percent: r.floor / 10,
  }));

  return { month, metric, total, items };
}
