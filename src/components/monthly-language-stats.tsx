import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { planAutoClassifyLanguages } from '@/data/language';
import {
  availableMonths,
  formatMonthLabel,
  formatPercent,
  monthlyLanguageStats,
  type LanguageMetric,
} from '@/data/language-stats';
import { useStore } from '@/data/store';
import type { LibraryBook, ReadingLog } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

/**
 * Monthly primary-language ratio card for the History tab:
 * - Switch between months with recorded reads
 * - Toggle metric between 依打卡次數 (reads) and 依不重複書本數 (unique books)
 * - Horizontal stacked bar chart + percentage list (strictly 100%, unassigned kept separate)
 */
export function MonthlyLanguageStats({
  logs,
  library,
}: {
  logs: readonly ReadingLog[];
  library: readonly LibraryBook[];
}) {
  const theme = useTheme();
  const months = useMemo(() => availableMonths(logs), [logs]);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => months[0] ?? '');
  const [metric, setMetric] = useState<LanguageMetric>('reads');

  useEffect(() => {
    if (!months.length) {
      setSelectedMonth('');
    } else if (!months.includes(selectedMonth)) {
      setSelectedMonth(months[0]);
    }
  }, [months, selectedMonth]);

  const monthIndex = months.indexOf(selectedMonth);
  const activeMonth = monthIndex >= 0 ? selectedMonth : months[0];

  const summary = useMemo(
    () => (activeMonth ? monthlyLanguageStats(logs, library, activeMonth, metric) : undefined),
    [logs, library, activeMonth, metric],
  );

  if (!activeMonth || !summary || summary.total === 0) return null;

  const nonZero = summary.items.filter((i) => i.count > 0);
  const unit = metric === 'reads' ? '次' : '本';
  const hasOlder = monthIndex < months.length - 1;
  const hasNewer = monthIndex > 0;
  const unassigned = summary.items.find((i) => i.language === 'unassigned');

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.headerRow}>
        <ThemedText type="smallBold">每月語言比例</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          共 {summary.total} {unit}
        </ThemedText>
      </View>

      <View style={styles.monthRow}>
        <Button
          title="‹ 上個月"
          disabled={!hasOlder}
          onPress={() => hasOlder && setSelectedMonth(months[monthIndex + 1])}
        />
        <ThemedText type="smallBold" style={styles.monthLabel}>
          {formatMonthLabel(activeMonth)}
        </ThemedText>
        <Button
          title="下個月 ›"
          disabled={!hasNewer}
          onPress={() => hasNewer && setSelectedMonth(months[monthIndex - 1])}
        />
      </View>

      <View style={styles.chips}>
        <Button
          title="依打卡次數"
          selected={metric === 'reads'}
          onPress={() => setMetric('reads')}
        />
        <Button
          title="依不重複書本數"
          selected={metric === 'books'}
          onPress={() => setMetric('books')}
        />
      </View>

      {/* Horizontal stacked bar chart */}
      <View
        style={[styles.barTrack, { borderColor: theme.border, backgroundColor: theme.backgroundControl }]}
        accessibilityLabel={`${formatMonthLabel(activeMonth)}語言比例長條圖`}>
        {nonZero.map((item) => (
          <View
            key={item.language}
            style={[
              styles.barSegment,
              {
                flex: item.count,
                backgroundColor: item.color,
              },
            ]}
          />
        ))}
      </View>

      {/* Percentage breakdown list */}
      <View style={styles.breakdown}>
        {nonZero.map((item) => (
          <View key={item.language} style={styles.statRow}>
            <View style={[styles.dot, { backgroundColor: item.color }]} />
            <ThemedText type="small" style={styles.grow}>
              {item.label}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {item.count} {unit}
            </ThemedText>
            <ThemedText type="smallBold" style={styles.pct}>
              {formatPercent(item.percent)}
            </ThemedText>
          </View>
        ))}
      </View>

      {unassigned && unassigned.count > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          尚未設定主語言的書會歸類在「未分類」，可使用下方的「依書名自動初分語言」一次整理。
        </ThemedText>
      ) : null}
    </ThemedView>
  );
}

/**
 * One-time manual utility to auto-classify `unassigned` books by title without overwriting
 * any book that already has a language assigned.
 */
export function LanguageAutoClassifier() {
  const { library, autoClassifyUnassignedLanguages } = useStore();
  const [doneText, setDoneText] = useState<string>();

  const plan = useMemo(() => planAutoClassifyLanguages(library), [library]);

  function onRun() {
    const result = autoClassifyUnassignedLanguages();
    if (result.updates.size === 0) {
      setDoneText('沒有可依書名自動初分的未分類書籍。');
      return;
    }
    const parts = [
      result.counts.zh ? `中文 ${result.counts.zh} 本` : '',
      result.counts.en ? `英文 ${result.counts.en} 本` : '',
      result.counts.ja ? `日文 ${result.counts.ja} 本` : '',
    ].filter(Boolean);
    setDoneText(
      `已完成自動初分 ${result.updates.size} 本（${parts.join('、')}）${
        result.remaining ? `，另有 ${result.remaining} 本維持未分類` : ''
      }。台語書可之後再手動調整。`,
    );
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="smallBold">舊資料語言自動初分</ThemedText>
      {plan.unassignedTotal === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          {doneText ?? '目前所有書本都已設定主語言（沒有「未分類」書籍）。'}
        </ThemedText>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {`目前有 ${plan.unassignedTotal} 本「未分類」書籍；僅會更新未分類的書，不會覆蓋已手動設定的語言。`}
          </ThemedText>
          {plan.updates.size > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {`預計初分：中文 ${plan.counts.zh} 本 · 英文 ${plan.counts.en} 本 · 日文 ${plan.counts.ja} 本${
                plan.remaining ? `（${plan.remaining} 本維持未分類）` : ''
              }`}
            </ThemedText>
          ) : null}
          {doneText ? (
            <ThemedText type="small" themeColor="textSelected">
              {doneText}
            </ThemedText>
          ) : null}
          <View style={styles.chips}>
            <Button
              title="依書名自動初分語言"
              variant="primary"
              disabled={plan.updates.size === 0}
              onPress={onRun}
            />
          </View>
        </>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: 8, gap: Spacing.two },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  monthLabel: { flex: 1, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  barTrack: {
    flexDirection: 'row',
    height: 20,
    borderRadius: 6,
    borderWidth: 1,
    overflow: 'hidden',
  },
  barSegment: { height: '100%' },
  breakdown: { gap: Spacing.one },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 10, height: 10, borderRadius: 5 },
  grow: { flex: 1, minWidth: 0 },
  pct: { minWidth: 48, textAlign: 'right' },
});
