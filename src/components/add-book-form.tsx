import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BookCover } from '@/components/book-cover';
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
  pickShelfBookForItem,
  readyCheckinItems,
  type CheckinItem,
} from '@/data/checkin-list';
import { isValidDayKey } from '@/data/book-meta';
import { pickCoverPhoto } from '@/data/cover-photo';
import { toDayKey } from '@/data/dates';
import { bookHoldingStatus, HOLDING_STATUSES } from '@/data/holding';
import { findGoogleCover, lookupIsbn } from '@/data/isbn';
import { bookLanguage, LANGUAGES } from '@/data/language';
import { bookCodes, findSameBook, isbnKey } from '@/data/library';
import { addDays } from '@/data/library-loans';
import { matchBooks } from '@/data/search';
import { modeLabel, READING_MODES } from '@/data/status';
import { useStore } from '@/data/store';
import { normalizeSeries, seriesName } from '@/data/topics';
import type { HoldingStatus, LibraryBook, ReadingMode } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

const STATUS_TEXT: Record<CheckinItem['status'], string> = {
  looking: '查詢中…',
  known: '已在全家書架上',
  found: '新書',
  missing: '查不到，請輸入書名，也可以拍封面',
  manual: '新書',
};

/**
 * Unified 1-to-many add-books panel for the bookshelf: scan one or many barcodes continuously,
 * type ISBNs/barcodes, or type book titles — then add them all to the family shelf at once
 * (and optionally check them in for one or more children).
 */
export function AddBookForm({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const { children, library, addBooks } = useStore();
  const [input, setInput] = useState('');
  const [items, setItems] = useState<CheckinItem[]>([]);
  const [defaultHolding, setDefaultHolding] = useState<HoldingStatus>('owned');
  const [defaultDueDate, setDefaultDueDate] = useState('');
  const [volumeDrafts, setVolumeDrafts] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const [childIds, setChildIds] = useState<string[]>([]);
  const [mode, setMode] = useState<ReadingMode>('self');
  const [done, setDone] = useState<string>();
  const pendingCodes = useRef(new Set<string>());

  const trimmed = input.trim();
  const codeInput = looksLikeCode(trimmed);
  const typedTitle = trimmed && !codeInput ? trimmed : '';
  const suggestions = typedTitle ? matchBooks(library, typedTitle) : [];
  const exactShelfMatch = typedTitle ? findSameBook(library, { title: typedTitle }) : undefined;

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

  const cleanDefaultDue = defaultHolding === 'library' && isValidDayKey(defaultDueDate.trim()) ? defaultDueDate.trim() : null;

  function onCode(raw: string) {
    const clean = isbnKey(raw);
    if (!clean) return;
    setDone(undefined);
    const own = library.find((b) => bookCodes(b).includes(clean));
    const alreadyListed = items.some((i) => i.code === clean || bookCodes(i.book).includes(clean));
    setItems((list) => addCodeItem(list, clean, library, defaultHolding, cleanDefaultDue).items);
    if (!own && !alreadyListed && !pendingCodes.current.has(clean)) {
      pendingCodes.current.add(clean);
      lookUpCode(clean).finally(() => pendingCodes.current.delete(clean));
    }
  }

  function onAddInput() {
    if (!trimmed) return;
    setDone(undefined);
    setInput('');
    if (codeInput) {
      onCode(trimmed);
      return;
    }
    setItems((list) => addTitleItem(list, trimmed, library, defaultHolding, cleanDefaultDue));
  }

  function onPickFromInput(picked: LibraryBook) {
    setDone(undefined);
    setInput('');
    setItems((list) => addLibraryItem(list, picked));
  }

  async function onPhoto(id: string, from: 'camera' | 'library') {
    const photo = await pickCoverPhoto(from);
    if (photo) updateItem(id, (item) => ({ ...item, book: { ...item.book, coverUrl: photo } }));
  }

  const pickedChildren = children.filter((c) => childIds.includes(c.id));

  function toggleChild(id: string) {
    setChildIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  const ready = readyCheckinItems(items);
  const looking = items.some((i) => i.status === 'looking');

  function onSubmit() {
    if (!ready.length || looking) return;
    const books = ready.map((r) => r.book);
    addBooks(
      books,
      pickedChildren.length ? { childIds: pickedChildren.map((c) => c.id), mode } : undefined,
    );
    const had = books.filter((b) => findSameBook(library, b)).length;
    const blankCount = items.filter((i) => !i.book.title.trim()).length;
    setDone(
      [
        pickedChildren.length
          ? `已幫${pickedChildren.map((c) => c.name).join('、')}記上 ${books.length} 本${modeLabel(mode)}，新書也加進全家書架了。`
          : `已把 ${books.length} 本加進全家書架${had ? `（${had} 本本來就有）` : ''}。`,
        blankCount ? `${blankCount} 本沒有書名，沒有加入。` : '',
      ].join(''),
    );
    setItems([]);
    setVolumeDrafts({});
    setInput('');
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.header}>
        <ThemedText type="smallBold">新增書籍</ThemedText>
        <Button title="收起" onPress={onClose} />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        只有書名必填；可掃描條碼或輸入書名，一次加一本或多本進全家書架。
      </ThemedText>
      <View style={styles.chips}>
        <Button
          title="在家（買的）"
          selected={defaultHolding === 'owned'}
          onPress={() => setDefaultHolding('owned')}
        />
        <Button
          title="圖書館借閱中"
          selected={defaultHolding === 'library'}
          onPress={() => setDefaultHolding('library')}
        />
      </View>
      {defaultHolding === 'library' ? (
        <View style={styles.row}>
          <Field
            style={styles.grow}
            placeholder="北市圖到期日（選填，YYYY-MM-DD）"
            value={defaultDueDate}
            onChangeText={setDefaultDueDate}
            onClear={() => setDefaultDueDate('')}
          />
          <Button title="+30天" onPress={() => setDefaultDueDate(addDays(toDayKey(new Date()), 30))} />
        </View>
      ) : null}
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

      {typedTitle ? (
        <View style={styles.fields}>
          {suggestions.length > 0 ? <Suggestions books={suggestions} onPick={onPickFromInput} /> : null}
          {!exactShelfMatch ? <Button title={`＋ 加入新書「${typedTitle}」`} onPress={onAddInput} /> : null}
        </View>
      ) : null}

      {done && !items.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          {done}
        </ThemedText>
      ) : null}

      {items.length > 0 ? (
        <View style={styles.fields}>
          <ThemedText type="small" themeColor="textSecondary">
            待加入 {items.length} 本{looking ? '（查詢中…）' : ''}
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
                          ? `這是雜誌或商品條碼，查不到書名，請輸入書名或從書架選（條碼 ${item.code}）`
                          : `${STATUS_TEXT.missing}（條碼 ${item.code}）`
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
                  {item.status === 'manual' || item.status === 'found' ? (
                    <Button
                      title={item.editing ? '收起' : '補充資訊'}
                      onPress={() => updateItem(item.id, (i) => ({ ...i, editing: !i.editing }))}
                    />
                  ) : null}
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
              </ThemedView>
            );
          })}

          {children.length > 0 ? (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                要順便打卡嗎？（可選一個或多個孩子）
              </ThemedText>
              <View style={styles.chips}>
                <Button title="只加進書架" selected={pickedChildren.length === 0} onPress={() => setChildIds([])} />
                {children.map((c) => (
                  <Button
                    key={c.id}
                    title={`${c.avatar} ${c.name}`}
                    selected={childIds.includes(c.id)}
                    onPress={() => toggleChild(c.id)}
                  />
                ))}
              </View>
              {pickedChildren.length > 0 ? (
                <View style={styles.chips}>
                  {READING_MODES.map((m) => (
                    <Button key={m.value} title={m.label} selected={mode === m.value} onPress={() => setMode(m.value)} />
                  ))}
                </View>
              ) : null}
            </>
          ) : null}

          <View style={styles.row}>
            <Button
              title={
                pickedChildren.length > 0
                  ? `幫${pickedChildren.map((c) => c.name).join('、')}打卡 ${ready.length} 本`
                  : items.length > 1
                    ? `加入全家書架（${ready.length} 本）`
                    : '加入全家書架'
              }
              variant="primary"
              onPress={onSubmit}
              disabled={!ready.length || looking}
            />
            <Button title="清空" variant="danger" onPress={() => setItems([])} />
          </View>
        </View>
      ) : null}

      {scanning ? (
        <IsbnScanner continuous onScanned={onCode} onClose={() => setScanning(false)}>
          <ThemedText type="smallBold">待加入 {items.length} 本</ThemedText>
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

/** Family books matching what was typed; tapping one selects it. */
function Suggestions({ books, onPick }: { books: LibraryBook[]; onPick: (book: LibraryBook) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.fields}>
      <ThemedText type="small" themeColor="textSecondary">
        書架上的書，點一下選它：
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
  card: { padding: Spacing.three, borderRadius: 8, gap: Spacing.two },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemCard: {
    padding: Spacing.two,
    borderRadius: 6,
    borderWidth: 1,
    gap: Spacing.two,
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
