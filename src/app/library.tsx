import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookDetail } from '@/components/book-detail';
import { DayPicker } from '@/components/day-picker';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { bookAuthors, hasLoveRating, lovedByNames } from '@/data/book-meta';
import { toDayKey } from '@/data/dates';
import { bookStats } from '@/data/history';
import { organizeTpmlLoans, renewDueDate, type ActiveLoan } from '@/data/library-loans';
import { useStore } from '@/data/store';
import { formatSeries } from '@/data/topics';
import type { LibraryBook } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

const WEEKDAYS = '日一二三四五六';

function shortDay(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  const w = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  return `${m}/${d}（${w}）`;
}

/**
 * Library borrow/return organizer for active TPML loans (`source === 'tpml' && dueDate !== null`).
 * Automatically computes this Friday & next Friday cutoffs from an adjustable reference date,
 * and allows manually adjusting both cutoffs when needed.
 */
export default function LibraryOrganizerScreen() {
  const theme = useTheme();
  const { children, library, allLogs, state, updateBook } = useStore();
  const [baseDate, setBaseDate] = useState(() => toDayKey(new Date()));
  const [customFirstCutoff, setCustomFirstCutoff] = useState<string>();
  const [customSecondCutoff, setCustomSecondCutoff] = useState<string>();
  const [adjustingDates, setAdjustingDates] = useState(false);
  const [showNextWeekRead, setShowNextWeekRead] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const [showMissingDue, setShowMissingDue] = useState(false);
  const [openBookId, setOpenBookId] = useState<string>();

  const stats = useMemo(() => bookStats(allLogs), [allLogs]);
  const finishedIds = useMemo(() => {
    const set = new Set<string>();
    for (const e of state.shelf) if (e.status === 'done') set.add(e.bookId);
    return set;
  }, [state.shelf]);

  const buckets = useMemo(
    () =>
      organizeTpmlLoans(library, (id) => stats.has(id) || finishedIds.has(id), baseDate, {
        first: customFirstCutoff,
        second: customSecondCutoff,
      }),
    [library, stats, finishedIds, baseDate, customFirstCutoff, customSecondCutoff],
  );

  function onChangeFirstCutoff(next: string) {
    setCustomFirstCutoff(next);
    // If the second cutoff was manually set earlier than the new first cutoff, let it follow as +7 days.
    if (customSecondCutoff && next > customSecondCutoff) {
      setCustomSecondCutoff(undefined);
    }
  }

  function onChangeSecondCutoff(next: string) {
    setCustomSecondCutoff(next < buckets.thisFriday ? buckets.thisFriday : next);
  }

  function resetCutoffs() {
    setCustomFirstCutoff(undefined);
    setCustomSecondCutoff(undefined);
  }

  const activeTotal =
    buckets.thisWeekUnread.length +
    buckets.thisWeekRead.length +
    buckets.nextWeekUnread.length +
    buckets.nextWeekRead.length +
    buckets.later.length;

  function onRenew(book: LibraryBook) {
    const nextDate = renewDueDate(book.library?.dueDate, baseDate);
    updateBook(book.id, {
      library: { source: 'tpml', dueDate: nextDate },
      holdingStatus: 'library',
    });
  }

  function onReturn(book: LibraryBook) {
    updateBook(book.id, {
      library: { source: 'tpml', dueDate: null },
      holdingStatus: 'gone',
    });
  }

  function subtitleOf(loan: ActiveLoan) {
    const authors = bookAuthors(loan.book).join('、');
    const series = formatSeries(loan.book.series);
    return [`到期 ${shortDay(loan.dueDate)}`, series ? `系列：${series}` : '', authors].filter(Boolean).join(' · ');
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <ThemedText type="subtitle">圖書館借還書整理</ThemedText>
            <Button
              title={adjustingDates ? '收起調整' : '調整基準日與切點'}
              selected={adjustingDates}
              onPress={() => setAdjustingDates((v) => !v)}
            />
          </View>

          <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
            <ThemedText type="smallBold">
              基準日：{baseDate}（{WEEKDAYS[new Date(`${baseDate}T00:00:00`).getDay()]}） · 北市圖借閱中 {activeTotal} 本
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {`本週切點：${shortDay(buckets.thisFriday)} · 下週切點：${shortDay(buckets.nextFriday)}${
                buckets.isCustom ? '（自訂）' : ''
              }`}
            </ThemedText>
            {adjustingDates ? (
              <View style={styles.adjustPanel}>
                <View testID="base-date-picker" style={[styles.adjustBlock, { borderTopColor: theme.border }]}>
                  <ThemedText type="smallBold">基準日</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    用於判斷逾期與計算預設週五切點
                  </ThemedText>
                  <DayPicker allowFuture day={baseDate} onChange={setBaseDate} />
                </View>

                <View testID="first-cutoff-picker" style={[styles.adjustBlock, { borderTopColor: theme.border }]}>
                  <ThemedText type="smallBold">本週切點（第 1、2 區截止日）</ThemedText>
                  <DayPicker
                    allowFuture
                    showToday={false}
                    day={buckets.thisFriday}
                    onChange={onChangeFirstCutoff}
                  />
                </View>

                <View testID="second-cutoff-picker" style={[styles.adjustBlock, { borderTopColor: theme.border }]}>
                  <ThemedText type="smallBold">下週切點（第 3 區截止日）</ThemedText>
                  <DayPicker
                    allowFuture
                    showToday={false}
                    minDay={buckets.thisFriday}
                    day={buckets.nextFriday}
                    onChange={onChangeSecondCutoff}
                  />
                </View>

                {buckets.isCustom ? (
                  <View style={styles.actions}>
                    <Button title="恢復預設週五切點" onPress={resetCutoffs} />
                  </View>
                ) : null}
              </View>
            ) : null}
          </ThemedView>

          {activeTotal === 0 ? (
            <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
              <ThemedText type="small" themeColor="textSecondary">
                目前沒有設定到期日的北市圖借閱書。到任一本書的詳情頁把來源設為「北市圖」並填上到期日，就會自動出現在這裡整理。
              </ThemedText>
            </ThemedView>
          ) : null}

          {/* Section 1: This week due — UNREAD (urgent red) */}
          <ThemedView
            type="dangerBackground"
            style={[styles.sectionCard, { borderColor: theme.dangerBorder }]}>
            <View style={styles.sectionHeader}>
              <ThemedText type="smallBold" themeColor="danger">
                1. 本週必還 — 未讀（{shortDay(buckets.thisFriday)} 前到期）
              </ThemedText>
              <ThemedText type="smallBold" themeColor="danger">
                {buckets.thisWeekUnread.length} 本
              </ThemedText>
            </View>
            {buckets.thisWeekUnread.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                本週沒有未讀的到期書。
              </ThemedText>
            ) : (
              buckets.thisWeekUnread.map((loan) => (
                <ThemedView
                  key={loan.book.id}
                  type="backgroundControl"
                  style={[styles.bookCard, { borderColor: theme.dangerBorder }]}>
                  <Pressable onPress={() => setOpenBookId(loan.book.id)} style={styles.grow}>
                    <View style={styles.titleRow}>
                      <ThemedText type="smallBold" style={styles.grow}>
                        {loan.book.title}
                      </ThemedText>
                      {loan.overdue ? (
                        <ThemedText type="smallBold" themeColor="danger">
                          已逾期
                        </ThemedText>
                      ) : null}
                    </View>
                    <ThemedText type="small" themeColor="textSecondary">
                      {subtitleOf(loan)}
                    </ThemedText>
                  </Pressable>
                  <View style={styles.actions}>
                    <Button title="續借 (+30天)" onPress={() => onRenew(loan.book)} />
                    <Button title="已歸還" onPress={() => onReturn(loan.book)} />
                  </View>
                </ThemedView>
              ))
            )}
          </ThemedView>

          {/* Section 2: This week due — READ (confirm return, highlight ❤️ love) */}
          <ThemedView type="backgroundElement" style={[styles.sectionCard, { borderColor: theme.border }]}>
            <View style={styles.sectionHeader}>
              <ThemedText type="smallBold">
                2. 本週必還 — 已讀（{shortDay(buckets.thisFriday)} 前到期）
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {buckets.thisWeekRead.length} 本
              </ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              確認打包還書；若有孩子評為 ❤️ 超愛會高亮提醒追同系列或同作者。
            </ThemedText>
            {buckets.thisWeekRead.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                本週沒有已讀待還的書。
              </ThemedText>
            ) : (
              buckets.thisWeekRead.map((loan) => {
                const loved = hasLoveRating(loan.book);
                const lovers = loved ? lovedByNames(loan.book, children) : [];
                return (
                  <ThemedView
                    key={loan.book.id}
                    type={loved ? 'backgroundSelected' : 'backgroundControl'}
                    style={[
                      styles.bookCard,
                      { borderColor: loved ? theme.borderSelected : theme.border },
                    ]}>
                    <Pressable onPress={() => setOpenBookId(loan.book.id)} style={styles.grow}>
                      <ThemedText type="smallBold" themeColor={loved ? 'textSelected' : 'text'}>
                        {loved ? '❤️ ' : ''}
                        {loan.book.title}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {subtitleOf(loan)}
                      </ThemedText>
                      {loved ? (
                        <ThemedText type="smallBold" themeColor="textSelected">
                          {`❤️ ${lovers.length ? `${lovers.join('、')}超愛` : '超愛'} · 值得追同系列或同作者`}
                        </ThemedText>
                      ) : null}
                    </Pressable>
                    <View style={styles.actions}>
                      <Button title="已歸還" onPress={() => onReturn(loan.book)} />
                    </View>
                  </ThemedView>
                );
              })
            )}
          </ThemedView>

          {/* Section 3: Next week due — UNREAD (read books auto-collapsed) */}
          <ThemedView type="backgroundElement" style={[styles.sectionCard, { borderColor: theme.border }]}>
            <View style={styles.sectionHeader}>
              <ThemedText type="smallBold">
                3. 下週到期 — 未讀（{shortDay(buckets.thisFriday)} ～ {shortDay(buckets.nextFriday)}）
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {buckets.nextWeekUnread.length} 本
              </ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              照這張清單把書抽出來擺到顯眼處。
            </ThemedText>
            {buckets.nextWeekUnread.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                下週沒有未讀的到期書。
              </ThemedText>
            ) : (
              buckets.nextWeekUnread.map((loan) => (
                <Pressable key={loan.book.id} onPress={() => setOpenBookId(loan.book.id)}>
                  <ThemedView
                    type="backgroundControl"
                    style={[styles.bookCard, { borderColor: theme.border }]}>
                    <ThemedText type="smallBold">{loan.book.title}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {subtitleOf(loan)}
                    </ThemedText>
                  </ThemedView>
                </Pressable>
              ))
            )}
            {buckets.nextWeekRead.length > 0 ? (
              <View style={styles.collapsedBlock}>
                <Button
                  title={
                    showNextWeekRead
                      ? `收起下週已讀（${buckets.nextWeekRead.length} 本）`
                      : `已讀自動折疊（${buckets.nextWeekRead.length} 本）`
                  }
                  onPress={() => setShowNextWeekRead((v) => !v)}
                />
                {showNextWeekRead
                  ? buckets.nextWeekRead.map((loan) => (
                      <Pressable key={loan.book.id} onPress={() => setOpenBookId(loan.book.id)}>
                        <ThemedView
                          type="backgroundControl"
                          style={[styles.bookCard, { borderColor: theme.border }]}>
                          <ThemedText type="small">{loan.book.title}</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary">
                            {subtitleOf(loan)}
                          </ThemedText>
                        </ThemedView>
                      </Pressable>
                    ))
                  : null}
              </View>
            ) : null}
          </ThemedView>

          {/* Optional collapsed section for TPML loans due after nextFriday (e.g. just renewed +30d) */}
          {buckets.later.length > 0 ? (
            <View style={styles.collapsedBlock}>
              <Button
                title={
                  showLater
                    ? `收起之後到期（${buckets.later.length} 本）`
                    : `之後到期（${buckets.later.length} 本）`
                }
                onPress={() => setShowLater((v) => !v)}
              />
              {showLater
                ? buckets.later.map((loan) => (
                    <ThemedView
                      key={loan.book.id}
                      type="backgroundElement"
                      style={[styles.bookCard, { borderColor: theme.border }]}>
                      <Pressable onPress={() => setOpenBookId(loan.book.id)} style={styles.grow}>
                        <ThemedText type="smallBold">{loan.book.title}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {subtitleOf(loan)} · {loan.isRead ? '已讀' : '未讀'}
                        </ThemedText>
                      </Pressable>
                      <View style={styles.actions}>
                        <Button title="已歸還" onPress={() => onReturn(loan.book)} />
                      </View>
                    </ThemedView>
                  ))
                : null}
            </View>
          ) : null}

          {/* Helper for library books missing due dates */}
          {buckets.missingDueDate.length > 0 ? (
            <View style={styles.collapsedBlock}>
              <Button
                title={
                  showMissingDue
                    ? `收起尚未填到期日（${buckets.missingDueDate.length} 本）`
                    : `尚未填到期日的借閱書（${buckets.missingDueDate.length} 本）`
                }
                onPress={() => setShowMissingDue((v) => !v)}
              />
              {showMissingDue
                ? buckets.missingDueDate.map((book) => (
                    <Pressable key={book.id} onPress={() => setOpenBookId(book.id)}>
                      <ThemedView
                        type="backgroundElement"
                        style={[styles.bookCard, { borderColor: theme.border }]}>
                        <ThemedText type="smallBold">{book.title}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          點一下補填北市圖到期日
                        </ThemedText>
                      </ThemedView>
                    </Pressable>
                  ))
                : null}
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
      {openBookId ? <BookDetail bookId={openBookId} onClose={() => setOpenBookId(undefined)} /> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: {
    padding: Spacing.four,
    gap: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  card: {
    padding: Spacing.three,
    borderRadius: 8,
    borderWidth: 1,
    gap: Spacing.two,
  },
  sectionCard: {
    padding: Spacing.three,
    borderRadius: 8,
    borderWidth: 1,
    gap: Spacing.two,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  bookCard: {
    padding: Spacing.two,
    borderRadius: 6,
    borderWidth: 1,
    gap: Spacing.two,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  adjustPanel: {
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  adjustBlock: {
    borderTopWidth: 1,
    paddingTop: Spacing.two,
    gap: Spacing.one,
  },
  collapsedBlock: {
    gap: Spacing.two,
  },
  grow: { flex: 1, minWidth: 0 },
});
