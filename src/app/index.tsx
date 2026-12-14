import { Link } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookCover } from '@/components/book-cover';
import { dayLabel } from '@/components/day-picker';
import { Button, Field } from '@/components/form';
import { LogEditor } from '@/components/log-editor';
import { ScanCheckin } from '@/components/scan-checkin';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { childColor } from '@/data/child-colors';
import { booksThisMonth, currentStreak, readCount, recentBooks, toDayKey } from '@/data/dates';
import { bookStats } from '@/data/history';
import { modeLabel } from '@/data/status';
import { useStore } from '@/data/store';
import type { ReadingMode } from '@/data/types';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function CheckinScreen() {
  const scheme = useColorScheme();
  const { activeChild, children, library, allLogs, state, addLog, changeReadsToday, setActiveChild } = useStore();
  const [bookId, setBookId] = useState<string>();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<ReadingMode>('self');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(() => toDayKey(new Date()));
  const [editingLogId, setEditingLogId] = useState<string>();
  const [childIds, setChildIds] = useState<string[]>();
  const prevActiveId = useRef(activeChild?.id);
  const internalActiveChange = useRef(false);

  useEffect(() => {
    if (activeChild?.id === prevActiveId.current) return;
    prevActiveId.current = activeChild?.id;
    if (internalActiveChange.current) {
      internalActiveChange.current = false;
      return;
    }
    setChildIds(undefined);
  }, [activeChild?.id]);

  const who = useMemo(
    () => (childIds ? children.filter((c) => childIds.includes(c.id)) : activeChild ? [activeChild] : []),
    [childIds, children, activeChild],
  );
  const selectedIds = useMemo(() => who.map((c) => c.id), [who]);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  function toggleChild(id: string) {
    const next = selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id];
    setChildIds(next);
    if (next.length === 1 && next[0] !== activeChild?.id) {
      internalActiveChange.current = true;
      setActiveChild(next[0]);
    }
  }

  const singleColor = who.length === 1 ? childColor(children, who[0].id) : undefined;
  const tint = singleColor && (scheme === 'dark' ? singleColor.dark : singleColor.light);

  const scopeLogs = useMemo(
    () => (who.length > 0 ? allLogs.filter((l) => selectedIdSet.has(l.childId)) : allLogs),
    [allLogs, who.length, selectedIdSet],
  );

  // The picked book may belong to another child after switching profiles.
  const canSave = library.some((b) => b.id === bookId) && note.trim().length > 0 && who.length > 0;
  // Reads are logged on the picked day, today unless a parent goes back to catch up.
  const today = day;
  const dayWord = day === toDayKey(new Date()) ? '今天' : '這天';
  const query = search.trim().toLowerCase();

  // Books shelved by any of the picked child(ren), most recently read first.
  const shelvedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const e of state.shelf) {
      if (who.length === 0 || selectedIdSet.has(e.childId)) ids.add(e.bookId);
    }
    return ids;
  }, [state.shelf, who.length, selectedIdSet]);

  const mine = useMemo(() => library.filter((b) => shelvedIds.has(b.id)), [library, shelvedIds]);
  const ordered = useMemo(() => recentBooks(mine, scopeLogs), [mine, scopeLogs]);
  const matching = ordered.filter(
    (b) => !query || b.title.toLowerCase().includes(query) || b.author.toLowerCase().includes(query),
  );
  // Only the most recent few, since an imported library can hold thousands of books.
  const recent = matching.slice(0, query ? 20 : 10);
  const noteChoices = matching.slice(0, 12);
  const picked = library.find((b) => b.id === bookId);
  if (picked && !noteChoices.includes(picked)) noteChoices.unshift(picked);

  const totals = useMemo(() => bookStats(scopeLogs), [scopeLogs]);
  const todays = useMemo(() => bookStats(scopeLogs.filter((l) => l.date === today)), [scopeLogs, today]);
  const readsOf = (id: string, forDay?: string) => (forDay ? todays : totals).get(id)?.times ?? 0;

  const siblingsToday = useMemo(() => {
    const names = new Map(children.filter((c) => !selectedIdSet.has(c.id)).map((c) => [c.id, c.name]));
    const byBook = new Map<string, Map<string, number>>();
    for (const l of allLogs) {
      const name = l.date === today ? names.get(l.childId) : undefined;
      if (!name) continue;
      const counts = byBook.get(l.bookId) ?? new Map<string, number>();
      counts.set(name, (counts.get(name) ?? 0) + (l.times ?? 1));
      byBook.set(l.bookId, counts);
    }
    return byBook;
  }, [allLogs, children, selectedIdSet, today]);
  const siblingsLine = (id: string) =>
    [...(siblingsToday.get(id) ?? [])].map(([name, times]) => `${name}${dayWord} ${times} 次`).join(' · ');

  const childNames = useMemo(() => new Map(children.map((c) => [c.id, c.name])), [children]);
  const titles = useMemo(() => new Map(library.map((b) => [b.id, b.title])), [library]);
  const titleOf = (id: string) => titles.get(id) ?? '已移除的書';
  const editingLog = allLogs.find((l) => l.id === editingLogId);
  const dayLogs = scopeLogs.filter((l) => l.date === day);
  const whoLabel = who.length > 0 ? who.map((c) => c.name).join('、') : '全家';

  function onSave() {
    if (!bookId || !selectedIds.length) return;
    addLog({ bookId, times: 1, mode, note: note.trim(), date: day }, selectedIds);
    setNote('');
  }

  return (
    <ThemedView style={[styles.container, tint && { backgroundColor: tint }]}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">今日打卡</ThemedText>

          {children.length === 0 ? (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="small">還沒有孩子的檔案。</ThemedText>
              <Link href="/children">
                <ThemedText type="link">先新增一位孩子 →</ThemedText>
              </Link>
            </ThemedView>
          ) : (
            <ScanCheckin
              date={day}
              onDateChange={setDay}
              selectedChildIds={selectedIds}
              onToggleChild={toggleChild}
              mode={mode}
              onModeChange={setMode}
            />
          )}

          <View style={styles.stats}>
            <Stat label="連續天數" value={currentStreak(scopeLogs)} />
            <Stat label="本月讀了" value={booksThisMonth(scopeLogs)} unit="本" />
            <Stat label="累計" value={readCount(scopeLogs)} unit="次" />
          </View>

          {children.length > 0 ? (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">{dayLabel(day)}的紀錄</ThemedText>
              {dayLogs.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {`${whoLabel}這天還沒有紀錄。可以用上面的「‹ 前一天」「後一天 ›」或「📅 選日期」看別天。`}
                </ThemedText>
              ) : null}
              {dayLogs.map((log) => (
                <Pressable key={log.id} onPress={() => setEditingLogId(log.id)} style={styles.dayLogRow}>
                  <View style={styles.grow}>
                    <ThemedText type="smallBold" numberOfLines={2}>
                      {titleOf(log.bookId)}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {[
                        who.length !== 1 ? childNames.get(log.childId) : '',
                        modeLabel(log.mode),
                        `${log.times ?? 1} 次`,
                        log.note ?? '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </ThemedText>
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    點一下修改
                  </ThemedText>
                </Pressable>
              ))}
            </ThemedView>
          ) : null}

          {mine.length > 0 ? (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold">{`${whoLabel}最近讀的書`}</ThemedText>
              {mine.length > 5 ? (
                <Field
                  placeholder="找書名或作者"
                  value={search}
                  onChangeText={setSearch}
                  onClear={() => setSearch('')}
                />
              ) : null}
              {recent.map((book) => {
                const todayReads = readsOf(book.id, today);
                const allReads = readsOf(book.id);
                return (
                  <View key={book.id} style={styles.recentRow}>
                    <BookCover book={book} width={40} />
                    <View style={styles.grow}>
                      <ThemedText type="smallBold" numberOfLines={2}>
                        {book.title}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {allReads ? `${dayWord} ${todayReads} 次 · 共 ${allReads} 次` : '還沒讀過'}
                      </ThemedText>
                      {siblingsLine(book.id) ? (
                        <ThemedText type="small" themeColor="textSecondary">
                          {siblingsLine(book.id)}
                        </ThemedText>
                      ) : null}
                    </View>
                    {todayReads > 0 && selectedIds.length > 0 ? (
                      <Button title="−" onPress={() => changeReadsToday(book.id, -1, mode, day, selectedIds)} />
                    ) : null}
                    <Button
                      title={`${modeLabel(mode)} +1`}
                      disabled={selectedIds.length === 0}
                      onPress={() => changeReadsToday(book.id, 1, mode, day, selectedIds)}
                    />
                  </View>
                );
              })}
              {recent.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  找不到符合的書。
                </ThemedText>
              ) : null}
            </ThemedView>
          ) : null}

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="smallBold">寫一句心得</ThemedText>
            {library.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                先到「書架」加一本書。
              </ThemedText>
            ) : (
              <View style={styles.chips}>
                {noteChoices.map((b) => (
                  <Button key={b.id} title={b.title} selected={b.id === bookId} onPress={() => setBookId(b.id)} />
                ))}
              </View>
            )}
            <Field placeholder="今天讀完的心得" value={note} onChangeText={setNote} />
            <Button title="打卡" onPress={onSave} disabled={!canSave} />
          </ThemedView>

          {editingLog ? <LogEditor key={editingLog.id} log={editingLog} onClose={() => setEditingLogId(undefined)} /> : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Stat({ label, value, unit = '天' }: { label: string; value: number; unit?: string }) {
  return (
    <ThemedView type="backgroundElement" style={styles.stat}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="subtitle">{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {unit}
      </ThemedText>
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
  stats: { flexDirection: 'row', gap: Spacing.two },
  stat: { flex: 1, alignItems: 'center', padding: Spacing.three, borderRadius: 8 },
  card: { padding: Spacing.three, borderRadius: 8, gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  grow: { flex: 1, minWidth: 0 },
  dayLogRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.one },
});
