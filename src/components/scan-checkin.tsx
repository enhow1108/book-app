import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BookCover } from '@/components/book-cover';
import { DayPicker, dayLabel } from '@/components/day-picker';
import { Button, Field } from '@/components/form';
import { IsbnScanner } from '@/components/isbn-scanner';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SeriesField, seriesVolumeText, TopicBadges, TopicPicker } from '@/components/topic-picker';
import { Spacing } from '@/constants/theme';
import {
  addCodeItem,
  addLibraryItem,
  addTitleItem,
  looksLikeCode,
  markCodeMissing,
  MAX_CHECKIN_TIMES,
  pickShelfBookForItem,
  readyCheckinItems,
  type CheckinItem,
} from '@/data/checkin-list';
import { pickCoverPhoto } from '@/data/cover-photo';
import { toDayKey } from '@/data/dates';
import { bookHoldingStatus, HOLDING_STATUSES } from '@/data/holding';
import { findGoogleCover, lookupIsbn } from '@/data/isbn';
import { ASSIGNED_LANGUAGES, bookLanguage, LANGUAGES } from '@/data/language';
import { bookCodes, findSameBook, isbnKey } from '@/data/library';
import { matchBooks } from '@/data/search';
import { modeLabel, READING_MODES } from '@/data/status';
import { useStore } from '@/data/store';
import { normalizeSeries, seriesName } from '@/data/topics';
import type { LibraryBook, ReadingMode } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

const STATUS_TEXT: Record<CheckinItem['status'], string> = {
  looking: '查詢中…',
  known: '已在全家書架上',
  found: '新書，打卡後加進全家書架',
  missing: '查不到書名',
  manual: '新書，打卡後加進全家書架',
};

/**
 * Unified 1-to-many check-in card: pick the date, add one or more books by scanning barcodes
 * (continuous camera), typing ISBNs/barcodes, picking from the family shelf, or typing new titles —
 * then pick one or more children and how they read to log them all at once.
 */
export function ScanCheckin({
  date,
  onDateChange,
  selectedChildIds,
  onToggleChild,
  mode,
  onModeChange,
}: {
  date: string;
  onDateChange: (date: string) => void;
  selectedChildIds: string[];
  onToggleChild: (id: string) => void;
  mode: ReadingMode;
  onModeChange: (mode: ReadingMode) => void;
}) {
  const theme = useTheme();
  const { children, library, topics, checkInBooks, updateBook } = useStore();
  const [input, setInput] = useState('');
  const [items, setItems] = useState<CheckinItem[]>([]);
  const [volumeDrafts, setVolumeDrafts] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const [done, setDone] = useState<string>();
  const [lastChecked, setLastChecked] = useState<{ title: string; isbn?: string }[]>([]);
  const [quickExpand, setQuickExpand] = useState(false);
  const [quickDismissed, setQuickDismissed] = useState(false);
  const pendingCodes = useRef(new Set<string>());

  const who = children.filter((c) => selectedChildIds.includes(c.id));

  const trimmed = input.trim();
  const codeInput = looksLikeCode(trimmed);
  const typedTitle = trimmed && !codeInput ? trimmed : '';
  const suggestions = typedTitle ? matchBooks(library, typedTitle) : [];
  const exactShelfMatch = typedTitle ? findSameBook(library, { title: typedTitle }) : undefined;

  // Books just checked in that are still missing a language or topic tags (for a gentle optional hint).
  const needsQuickClassify = useMemo(() => {
    if (quickDismissed || !lastChecked.length) return [];
    const out: LibraryBook[] = [];
    const seen = new Set<string>();
    for (const ref of lastChecked) {
      const b = findSameBook(library, ref);
      if (!b || seen.has(b.id)) continue;
      seen.add(b.id);
      if (bookLanguage(b) === 'unassigned' || !(b.topics?.length)) out.push(b);
    }
    return out;
  }, [lastChecked, library, quickDismissed]);

  const updateItem = (id: string, patch: (item: CheckinItem) => CheckinItem) =>
    setItems((list) => list.map((item) => (item.id === id ? patch(item) : item)));

  async function lookUpCode(code: string) {
    const found = await lookupIsbn(code).catch(() => null);
    if (!found) {
      setItems((list) => markCodeMissing(list, code));
      return;
    }
    const alreadyKnown = Boolean(findSameBook(library, { title: found.title, isbn: code }));
    setItems((list) =>
      list.map((item) =>
        item.code === code && item.status === 'looking'
          ? {
              ...item,
              status: alreadyKnown ? 'known' : 'found',
              book: {
                ...item.book,
                title: found.title,
                author: found.author,
                language: found.language,
                isbn: code,
                coverUrl: found.coverUrl,
              },
            }
          : item,
      ),
    );
    // Taiwan's library gives no covers, and Google's ISBN search often misses, so try Google by title too.
    if (!found.coverUrl) {
      const cover = await findGoogleCover({ title: found.title }).catch(() => null);
      if (cover && cover !== 'quota') {
        setItems((list) =>
          list.map((item) =>
            item.code === code && !item.book.coverUrl
              ? { ...item, book: { ...item.book, coverUrl: cover } }
              : item,
          ),
        );
      }
    }
  }

  function onCode(raw: string) {
    const clean = isbnKey(raw);
    if (!clean) return;
    setDone(undefined);
    setQuickDismissed(true);
    const own = library.find((b) => bookCodes(b).includes(clean));
    const alreadyListed = items.some((i) => i.code === clean || bookCodes(i.book).includes(clean));
    setItems((list) => addCodeItem(list, clean, library).items);
    if (!own && !alreadyListed && !pendingCodes.current.has(clean)) {
      pendingCodes.current.add(clean);
      lookUpCode(clean).finally(() => pendingCodes.current.delete(clean));
    }
  }

  function onAddInput() {
    if (!trimmed) return;
    setDone(undefined);
    setQuickDismissed(true);
    setInput('');
    if (codeInput) {
      onCode(trimmed);
      return;
    }
    setItems((list) => addTitleItem(list, trimmed, library));
  }

  function onPickFromInput(picked: LibraryBook) {
    setDone(undefined);
    setQuickDismissed(true);
    setInput('');
    setItems((list) => addLibraryItem(list, picked));
  }

  async function onPhoto(id: string, from: 'camera' | 'library') {
    const photo = await pickCoverPhoto(from);
    if (photo) updateItem(id, (item) => ({ ...item, book: { ...item.book, coverUrl: photo } }));
  }

  function stepTimes(id: string, delta: 1 | -1) {
    updateItem(id, (item) => ({
      ...item,
      times: Math.max(1, Math.min(MAX_CHECKIN_TIMES, item.times + delta)),
    }));
  }

  const ready = readyCheckinItems(items);
  const looking = items.some((i) => i.status === 'looking');

  function onCheckIn() {
    if (!ready.length || !who.length || looking) return;
    const newCount = ready.filter((r) => !findSameBook(library, r.book)).length;
    const blankCount = items.filter((i) => !i.book.title.trim()).length;
    const totalReads = ready.reduce((sum, r) => sum + r.times, 0);

    checkInBooks({
      items: ready,
      childIds: who.map((c) => c.id),
      mode,
      date,
    });

    const names = who.map((c) => c.name).join('、');
    const dayText = date && date !== toDayKey(new Date()) ? dayLabel(date) : '';
    const summary =
      ready.length === 1
        ? `已幫${names}記上${dayText}「${ready[0].book.title}」${modeLabel(mode)} ${ready[0].times} 次${newCount ? '，也加進全家書架了' : ''}。`
        : `已幫${names}記上${dayText} ${ready.length} 本${totalReads > ready.length ? `（共 ${totalReads} 次）` : ''}${modeLabel(mode)}${newCount ? '，新書也加進全家書架了' : ''}。`;
    setDone(summary + (blankCount ? `${blankCount} 本沒有書名，沒有加入。` : ''));
    setLastChecked(ready.map((r) => ({ title: r.book.title, isbn: r.book.isbn })));
    setQuickExpand(false);
    setQuickDismissed(false);
    setItems([]);
    setVolumeDrafts({});
    setInput('');
  }

  if (children.length === 0) return null;

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="smallBold">掃描／輸入打卡</ThemedText>

      <View style={styles.section}>
        <ThemedText type="small" themeColor="textSecondary">
          打卡日期
        </ThemedText>
        <DayPicker day={date} onChange={onDateChange} />
      </View>

      <View style={[styles.divider, { backgroundColor: theme.border }]} />

      <View style={styles.section}>
        <ThemedText type="small" themeColor="textSecondary">
          書本（可掃描條碼或輸入書名，一本到多本）
        </ThemedText>
        <Field
          placeholder="ISBN、條碼或書名"
          value={input}
          onChangeText={setInput}
          onSubmitEditing={onAddInput}
          onClear={() => setInput('')}
          returnKeyType="done"
        />
        <View style={styles.row}>
          <Button title="掃描" onPress={() => setScanning(true)} />
          <Button title="加入" onPress={onAddInput} disabled={!trimmed} />
        </View>
      </View>

      {typedTitle ? (
        <View style={styles.fields}>
          {suggestions.length > 0 ? <Suggestions books={suggestions} onPick={onPickFromInput} /> : null}
          {!exactShelfMatch ? <Button title={`＋ 加入新書「${typedTitle}」`} onPress={onAddInput} /> : null}
        </View>
      ) : null}

      {done && !items.length ? (
        <View style={styles.fields}>
          <ThemedText type="small" themeColor="textSecondary">
            {done}
          </ThemedText>
          {needsQuickClassify.length > 0 ? (
            <ThemedView
              type="backgroundControl"
              style={[styles.itemCard, { borderColor: theme.border }]}>
              <View style={styles.itemActions}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.grow}>
                  {`「${needsQuickClassify[0].title}」${
                    needsQuickClassify.length > 1 ? `等 ${needsQuickClassify.length} 本` : ''
                  }還沒補完語言或主題標籤，要順手補嗎？`}
                </ThemedText>
                <View style={styles.row}>
                  <Button
                    title={quickExpand ? '收起' : '順手補分類'}
                    onPress={() => setQuickExpand((v) => !v)}
                  />
                  <Button title="略過" onPress={() => setQuickDismissed(true)} />
                </View>
              </View>
              {quickExpand
                ? needsQuickClassify.slice(0, 3).map((b) => {
                    const missingLang = bookLanguage(b) === 'unassigned';
                    const missingTopics = !(b.topics?.length);
                    return (
                      <View key={b.id} style={styles.fields}>
                        <ThemedText type="smallBold" numberOfLines={1}>
                          {b.title}
                        </ThemedText>
                        {missingLang ? (
                          <View style={styles.chips}>
                            {ASSIGNED_LANGUAGES.map((l) => (
                              <Button
                                key={l.value}
                                title={l.label}
                                onPress={() => updateBook(b.id, { language: l.value })}
                              />
                            ))}
                          </View>
                        ) : null}
                        {missingTopics ? (
                          <View style={styles.chips}>
                            {topics.map((t) => (
                              <Button
                                key={t.id}
                                title={t.name}
                                selected={Boolean(b.topics?.includes(t.name))}
                                onPress={() => {
                                  const curr = b.topics ?? [];
                                  const next = curr.includes(t.name)
                                    ? curr.filter((x) => x !== t.name)
                                    : [...curr, t.name];
                                  updateBook(b.id, { topics: next });
                                }}
                              />
                            ))}
                          </View>
                        ) : null}
                      </View>
                    );
                  })
                : null}
            </ThemedView>
          ) : null}
        </View>
      ) : null}

      {items.length > 0 ? (
        <View style={styles.fields}>
          <ThemedText type="small" themeColor="textSecondary">
            待打卡 {items.length} 本{looking ? '（查詢中…）' : ''}
          </ThemedText>
          {items.map((item) => {
            const showEditor = item.status === 'missing' || item.editing;
            const itemSuggestions =
              item.status === 'missing' && item.book.title.trim()
                ? matchBooks(library, item.book.title, 4).filter((b) => b.title !== item.book.title)
                : [];
            const itemHolding = bookHoldingStatus(item.book);
            const itemLang = bookLanguage(item.book);
            return (
              <ThemedView
                key={item.id}
                type="backgroundControl"
                style={[styles.itemCard, { borderColor: theme.border }]}>
                <View style={styles.row}>
                  <BookCover
                    key={item.book.coverUrl ?? ''}
                    book={{ ...item.book, title: item.book.title || '封面' }}
                    width={40}
                  />
                  <View style={styles.grow}>
                    <ThemedText type="smallBold" numberOfLines={2}>
                      {item.book.title || (item.code ? `條碼 ${item.code}` : '未命名書本')}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {item.status === 'missing'
                        ? item.missingKind === 'other'
                          ? '這是雜誌或商品條碼，不是 ISBN，查不到書名。請輸入書名（書架上有的書可以從下面選），打卡後下次掃同一個條碼就會直接帶出來。'
                          : `查不到這本書（條碼 ${item.code}）。請輸入書名（書架上有的書可以從下面選），打卡後下次掃同一個條碼就會直接帶出來。`
                        : STATUS_TEXT[item.status]}
                    </ThemedText>
                    {!showEditor ? (
                      <TopicBadges
                        holdingStatus={item.book.holdingStatus}
                        isBilingual={item.book.isBilingual}
                        series={item.book.series}
                        topics={item.book.topics}
                      />
                    ) : null}
                  </View>
                  <Button title="✕" onPress={() => setItems((list) => list.filter((i) => i.id !== item.id))} />
                </View>

                {showEditor ? (
                  <View style={styles.fields}>
                    <Field
                      placeholder="書名"
                      value={item.book.title}
                      onChangeText={(title) => updateItem(item.id, (i) => ({ ...i, book: { ...i.book, title } }))}
                    />
                    {itemSuggestions.length > 0 ? (
                      <Suggestions
                        books={itemSuggestions}
                        onPick={(picked) => setItems((list) => pickShelfBookForItem(list, item.id, picked))}
                      />
                    ) : null}
                    <Field
                      placeholder="作者"
                      value={item.book.author}
                      onChangeText={(author) => updateItem(item.id, (i) => ({ ...i, book: { ...i.book, author } }))}
                    />
                    <View style={styles.chips}>
                      <Button title="拍封面" onPress={() => onPhoto(item.id, 'camera')} />
                      <Button title="選照片" onPress={() => onPhoto(item.id, 'library')} />
                    </View>
                    <View style={styles.chips}>
                      {HOLDING_STATUSES.map((h) => (
                        <Button
                          key={h.value}
                          title={h.label}
                          selected={itemHolding === h.value}
                          onPress={() =>
                            updateItem(item.id, (i) => ({ ...i, book: { ...i.book, holdingStatus: h.value } }))
                          }
                        />
                      ))}
                    </View>
                    <View style={styles.chips}>
                      {LANGUAGES.map((l) => (
                        <Button
                          key={l.value}
                          title={l.label}
                          selected={itemLang === l.value}
                          onPress={() =>
                            updateItem(item.id, (i) => ({ ...i, book: { ...i.book, language: l.value } }))
                          }
                        />
                      ))}
                      <Button
                        title={item.book.isBilingual ? '✓ 雙語書' : '雙語書'}
                        selected={Boolean(item.book.isBilingual)}
                        onPress={() =>
                          updateItem(item.id, (i) => ({
                            ...i,
                            book: { ...i.book, isBilingual: !i.book.isBilingual },
                          }))
                        }
                      />
                    </View>
                    <SeriesField
                      value={seriesName(item.book.series) ?? ''}
                      volumeText={volumeDrafts[item.id] ?? seriesVolumeText(item.book.series)}
                      onVolumeTextChange={(raw) => setVolumeDrafts((d) => ({ ...d, [item.id]: raw }))}
                      onChange={(name, volume) =>
                        updateItem(item.id, (i) => ({
                          ...i,
                          book: { ...i.book, series: normalizeSeries({ name, volume }) },
                        }))
                      }
                    />
                    <TopicPicker
                      compact
                      value={item.book.topics ?? []}
                      onChange={(topics) => updateItem(item.id, (i) => ({ ...i, book: { ...i.book, topics } }))}
                    />
                  </View>
                ) : null}

                <View style={styles.itemActions}>
                  <View style={styles.row}>
                    <Button title="−" onPress={() => stepTimes(item.id, -1)} disabled={item.times <= 1} />
                    <ThemedText type="smallBold">{item.times} 次</ThemedText>
                    <Button
                      title="＋"
                      onPress={() => stepTimes(item.id, 1)}
                      disabled={item.times >= MAX_CHECKIN_TIMES}
                    />
                  </View>
                  {item.status === 'manual' || item.status === 'found' ? (
                    <Button
                      title={item.editing ? '收起' : '補充資訊'}
                      onPress={() => updateItem(item.id, (i) => ({ ...i, editing: !i.editing }))}
                    />
                  ) : null}
                </View>
              </ThemedView>
            );
          })}
        </View>
      ) : null}

      <View style={styles.section}>
        <ThemedText type="small" themeColor="textSecondary">
          {children.length > 1 ? '誰讀的？（可選一個或多個孩子）' : '誰讀的？'}
        </ThemedText>
        <View style={styles.chips}>
          {children.map((c) => (
            <Button
              key={c.id}
              title={`${c.avatar} ${c.name}`}
              selected={who.some((w) => w.id === c.id)}
              onPress={() => onToggleChild(c.id)}
            />
          ))}
        </View>
        {who.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            請至少選擇一個孩子。
          </ThemedText>
        ) : null}
      </View>

      <View style={styles.section}>
        <ThemedText type="small" themeColor="textSecondary">
          怎麼讀？
        </ThemedText>
        <View style={styles.chips}>
          {READING_MODES.map((m) => (
            <Button key={m.value} title={m.label} selected={mode === m.value} onPress={() => onModeChange(m.value)} />
          ))}
        </View>
      </View>

      {items.length > 0 ? (
        <View style={styles.row}>
          <Button
            title={items.length > 1 ? `打卡（${ready.length} 本）` : '打卡'}
            variant="primary"
            onPress={onCheckIn}
            disabled={!ready.length || !who.length || looking}
          />
          <Button title="清空" variant="danger" onPress={() => setItems([])} />
        </View>
      ) : null}

      {scanning ? (
        <IsbnScanner continuous onScanned={onCode} onClose={() => setScanning(false)}>
          <ThemedText type="smallBold">清單已有 {items.length} 本</ThemedText>
          {items.slice(0, 4).map((item) => (
            <ThemedText key={item.id} type="small" themeColor="textSecondary" numberOfLines={1}>
              {item.book.title || item.code} · {STATUS_TEXT[item.status]}
            </ThemedText>
          ))}
        </IsbnScanner>
      ) : null}
    </ThemedView>
  );
}

/** Family books matching what was typed; tapping one adds it to the check-in list. */
function Suggestions({ books, onPick }: { books: LibraryBook[]; onPick: (book: LibraryBook) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.fields}>
      <ThemedText type="small" themeColor="textSecondary">
        書架上的書，點一下加入：
      </ThemedText>
      {books.map((b) => (
        <Pressable key={b.id} onPress={() => onPick(b)} accessibilityRole="button" accessibilityLabel={`選「${b.title}」`}>
          <ThemedView type="backgroundControl" style={[styles.suggestion, { borderColor: theme.border }]}>
            <BookCover book={b} width={28} />
            <View style={styles.grow}>
              <ThemedText type="small" numberOfLines={1}>
                {b.title}
              </ThemedText>
              {b.author ? (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {b.author}
                </ThemedText>
              ) : null}
            </View>
          </ThemedView>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: 8, gap: Spacing.three },
  section: { gap: Spacing.two },
  divider: { height: 1 },
  itemCard: {
    padding: Spacing.two,
    borderRadius: 6,
    borderWidth: 1,
    gap: Spacing.two,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  grow: { flex: 1, minWidth: 0 },
  fields: { gap: Spacing.two },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.one,
    borderRadius: 6,
    borderWidth: 1,
  },
});
