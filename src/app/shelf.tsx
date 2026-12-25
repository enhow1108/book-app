import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddBookForm } from '@/components/add-book-form';
import { BookCover } from '@/components/book-cover';
import { BookDetail } from '@/components/book-detail';
import { Button, Field } from '@/components/form';
import { ReadingCalendar } from '@/components/reading-calendar';
import { ShelfFilterSheet } from '@/components/shelf-filter-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TopicBadges, TopicManager } from '@/components/topic-picker';
import { WoodShelf } from '@/components/wood-shelf';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { readCount } from '@/data/dates';
import { bookStats } from '@/data/history';
import { HOLDING_STATUSES, holdingLabel } from '@/data/holding';
import { bookLanguage, LANGUAGES, languageLabel } from '@/data/language';
import { searchKey } from '@/data/search';
import {
  countActiveFilters,
  EMPTY_SHELF_FILTER,
  filterAndSortShelfBooks,
  SHELF_SORTS,
  type ShelfFilterState,
  type ShelfSort,
} from '@/data/shelf-filter';
import { useStore } from '@/data/store';
import type { BookLanguage, HoldingStatus } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

/** Books drawn at a time; imported libraries can hold thousands. */
const PAGE = 60;

type ShelfView = 'shelf' | 'list' | 'calendar';
const VIEWS: { value: ShelfView; label: string }[] = [
  { value: 'shelf', label: '書架' },
  { value: 'list', label: '清單' },
  { value: 'calendar', label: '月曆' },
];

export default function BookshelfScreen() {
  const theme = useTheme();
  const { children, books, allLogs, library, topics, state, updateBooks } = useStore();
  const [adding, setAdding] = useState(false);
  const [managingTopics, setManagingTopics] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [filter, setFilter] = useState<ShelfFilterState>(EMPTY_SHELF_FILTER);
  const [sort, setSort] = useState<ShelfSort>('recent');
  const [view, setView] = useState<ShelfView>('shelf');
  const [search, setSearch] = useState('');
  const [openBookId, setOpenBookId] = useState<string>();
  const [limit, setLimit] = useState(PAGE);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchDone, setBatchDone] = useState<string>();

  const stats = useMemo(() => bookStats(allLogs), [allLogs]);
  // Children marked 讀完了 on a book without a dated read still count as having read it.
  const finished = useMemo(() => {
    const byBook = new Map<string, string[]>();
    for (const e of state.shelf) if (e.status === 'done') byBook.set(e.bookId, [...(byBook.get(e.bookId) ?? []), e.childId]);
    return byBook;
  }, [state.shelf]);
  const isRead = (id: string) => stats.has(id) || finished.has(id);
  const query = searchKey(search);

  const activeFilterCount = countActiveFilters(filter);
  const shown = useMemo(
    () => filterAndSortShelfBooks(books, filter, sort, search, isRead, allLogs, stats),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [books, filter, sort, search, allLogs, stats, finished],
  );
  const readBooks = useMemo(() => books.filter((b) => isRead(b.id)).length, [books, stats, finished]);

  // Who read each book, for the list view: 心譯 3 次 · 心瀚 1 次.
  const readers = useMemo(() => {
    const names = new Map(children.map((c) => [c.id, c.name]));
    const byBook = new Map<string, Map<string, number>>();
    for (const l of allLogs) {
      const name = names.get(l.childId);
      if (!name) continue;
      const counts = byBook.get(l.bookId) ?? new Map<string, number>();
      counts.set(name, (counts.get(name) ?? 0) + (l.times ?? 1));
      byBook.set(l.bookId, counts);
    }
    return byBook;
  }, [allLogs, children]);
  const readersOf = (id: string) => {
    const counts = readers.get(id);
    const names = new Map(children.map((c) => [c.id, c.name]));
    const done = (finished.get(id) ?? []).map((c) => names.get(c)).filter((n): n is string => !!n && !counts?.has(n));
    return (
      [...(counts ?? [])].map(([name, times]) => `${name} ${times} 次`).concat(done.map((n) => `${n} 讀完了`)).join(' · ') ||
      '還沒有人讀過'
    );
  };

  function switchView(next: ShelfView) {
    setView(next);
    if (next !== 'list') {
      setBatchMode(false);
      setSelectedIds(new Set());
      setBatchDone(undefined);
    }
  }

  function toggleBatchBook(id: string) {
    setBatchDone(undefined);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function applyBatchHolding(status: HoldingStatus) {
    const ids = [...selectedIds];
    if (!ids.length) return;
    updateBooks(ids, { holdingStatus: status });
    setBatchDone(`已將 ${ids.length} 本書改為「${holdingLabel(status)}」。`);
    setSelectedIds(new Set());
  }

  function applyBatchLanguage(lang: BookLanguage) {
    const ids = [...selectedIds];
    if (!ids.length) return;
    updateBooks(ids, { language: lang });
    setBatchDone(`已將 ${ids.length} 本書的主語言改為「${languageLabel(lang)}」。`);
    setSelectedIds(new Set());
  }

  // Removable chips for currently active filters (takes zero space when none are active).
  const activeChips: { key: string; label: string; onRemove: () => void }[] = [];
  if (filter.onHandOnly) {
    activeChips.push({
      key: 'onHand',
      label: '目前在手邊 ×',
      onRemove: () => setFilter((f) => ({ ...f, onHandOnly: false })),
    });
  }
  if (filter.holdingStatus !== 'all') {
    activeChips.push({
      key: `holding:${filter.holdingStatus}`,
      label: `${holdingLabel(filter.holdingStatus)} ×`,
      onRemove: () => setFilter((f) => ({ ...f, holdingStatus: 'all' })),
    });
  }
  if (filter.readStatus !== 'all') {
    activeChips.push({
      key: `read:${filter.readStatus}`,
      label: `${filter.readStatus === 'read' ? '讀過' : '還沒讀'} ×`,
      onRemove: () => setFilter((f) => ({ ...f, readStatus: 'all' })),
    });
  }
  for (const lang of filter.languages) {
    activeChips.push({
      key: `lang:${lang}`,
      label: `${languageLabel(lang)} ×`,
      onRemove: () => setFilter((f) => ({ ...f, languages: f.languages.filter((x) => x !== lang) })),
    });
  }
  for (const topic of filter.topics) {
    activeChips.push({
      key: `topic:${topic}`,
      label: `${topic} ×`,
      onRemove: () => setFilter((f) => ({ ...f, topics: f.topics.filter((x) => x !== topic) })),
    });
  }
  if (filter.series) {
    activeChips.push({
      key: `series:${filter.series}`,
      label: `系列：${filter.series} ×`,
      onRemove: () => setFilter((f) => ({ ...f, series: undefined })),
    });
  }

  const visibleBooks = shown.slice(0, limit);
  const allVisibleSelected = visibleBooks.length > 0 && visibleBooks.every((b) => selectedIds.has(b.id));

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <ThemedText type="subtitle">全家的書架</ThemedText>
            <View style={styles.headerActions}>
              <Button title="主題標籤" onPress={() => setManagingTopics(true)} />
              {!adding ? <Button title="＋ 新增書籍" variant="primary" onPress={() => setAdding(true)} /> : null}
            </View>
          </View>

          {adding ? <AddBookForm onClose={() => setAdding(false)} /> : null}

          {books.length > 0 ? (
            <View style={styles.stats}>
              <Stat value={books.length} label="本書" />
              <Stat value={readBooks} label="本讀過" />
              <Stat value={readCount(allLogs)} label="次閱讀" />
            </View>
          ) : null}

          {books.length === 0 ? (
            <ThemedText themeColor="textSecondary">
              書架還是空的，按「＋ 新增書籍」開始吧。
            </ThemedText>
          ) : (
            <>
              <View style={styles.viewBar}>
                <View style={styles.chips}>
                  {VIEWS.map((v) => (
                    <Button key={v.value} title={v.label} selected={view === v.value} onPress={() => switchView(v.value)} />
                  ))}
                </View>
                {view === 'list' && shown.length > 0 ? (
                  <Button
                    title={batchMode ? '完成批量' : '批量編輯'}
                    selected={batchMode}
                    onPress={() => {
                      setBatchMode((v) => !v);
                      setSelectedIds(new Set());
                      setBatchDone(undefined);
                    }}
                  />
                ) : null}
              </View>

              {view === 'calendar' ? (
                <ReadingCalendar logs={allLogs} library={library} onOpenBook={setOpenBookId} />
              ) : (
                <>
                  {/* Streamlined single-row search + filter + sort bar */}
                  <View style={styles.toolbarRow}>
                    <Field
                      style={styles.searchField}
                      placeholder="搜尋書名或作者"
                      value={search}
                      onChangeText={setSearch}
                      onClear={() => setSearch('')}
                    />
                    <Button
                      title={activeFilterCount > 0 ? `篩選 (${activeFilterCount})` : '篩選 ≡'}
                      selected={activeFilterCount > 0}
                      onPress={() => {
                        setSortOpen(false);
                        setFilterOpen(true);
                      }}
                    />
                    <Button
                      title="排序 ⇅"
                      selected={sortOpen}
                      onPress={() => setSortOpen((v) => !v)}
                    />
                  </View>

                  {/* Sort dropdown menu */}
                  {sortOpen ? (
                    <ThemedView
                      type="backgroundControl"
                      style={[styles.sortMenu, { borderColor: theme.border }]}>
                      {filter.series ? (
                        <ThemedText type="small" themeColor="textSecondary">
                          已選系列「{filter.series}」，目前依集數由小到大排序。
                        </ThemedText>
                      ) : null}
                      <View style={styles.chips}>
                        {SHELF_SORTS.map((s) => (
                          <Button
                            key={s.value}
                            title={sort === s.value ? `✓ ${s.label}` : s.label}
                            selected={sort === s.value}
                            onPress={() => {
                              setSort(s.value);
                              setSortOpen(false);
                            }}
                          />
                        ))}
                      </View>
                    </ThemedView>
                  ) : null}

                  {/* Active filter chips (single horizontal row, zero height when empty) */}
                  {activeChips.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.activeFilterRow}>
                      {activeChips.map((chip) => (
                        <Button key={chip.key} title={chip.label} selected onPress={chip.onRemove} />
                      ))}
                    </ScrollView>
                  ) : null}

                  {query || activeFilterCount > 0 ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      在全部 {books.length} 本書裡找到 {shown.length} 本
                    </ThemedText>
                  ) : null}

                  {/* Batch selection bar (List view only) */}
                  {view === 'list' && batchMode ? (
                    <ThemedView
                      type="backgroundElement"
                      style={[styles.batchCard, { borderColor: theme.border }]}>
                      <View style={styles.viewBar}>
                        <ThemedText type="smallBold">已選 {selectedIds.size} 本</ThemedText>
                        <View style={styles.chips}>
                          <Button
                            title={allVisibleSelected ? '取消全選' : `全選目前顯示 (${visibleBooks.length})`}
                            onPress={() => {
                              setBatchDone(undefined);
                              if (allVisibleSelected) setSelectedIds(new Set());
                              else setSelectedIds(new Set(visibleBooks.map((b) => b.id)));
                            }}
                          />
                        </View>
                      </View>
                      {batchDone ? (
                        <ThemedText type="small" themeColor="textSelected">
                          {batchDone}
                        </ThemedText>
                      ) : null}
                      <ThemedText type="small" themeColor="textSecondary">
                        批次改目前狀態：
                      </ThemedText>
                      <View style={styles.chips}>
                        {HOLDING_STATUSES.map((h) => (
                          <Button
                            key={h.value}
                            title={h.label}
                            disabled={selectedIds.size === 0}
                            onPress={() => applyBatchHolding(h.value)}
                          />
                        ))}
                      </View>
                      <ThemedText type="small" themeColor="textSecondary">
                        批次改主語言：
                      </ThemedText>
                      <View style={styles.chips}>
                        {LANGUAGES.map((l) => (
                          <Button
                            key={l.value}
                            title={l.label}
                            disabled={selectedIds.size === 0}
                            onPress={() => applyBatchLanguage(l.value)}
                          />
                        ))}
                      </View>
                    </ThemedView>
                  ) : null}

                  {shown.length === 0 ? (
                    <ThemedText themeColor="textSecondary">這裡還沒有符合條件的書。</ThemedText>
                  ) : view === 'shelf' ? (
                    <WoodShelf books={visibleBooks} onPress={(b) => setOpenBookId(b.id)} />
                  ) : (
                    visibleBooks.map((book) => {
                      const checked = selectedIds.has(book.id);
                      const lang = bookLanguage(book);
                      return (
                        <Pressable
                          key={book.id}
                          onPress={() => (batchMode ? toggleBatchBook(book.id) : setOpenBookId(book.id))}
                          accessibilityRole={batchMode ? 'checkbox' : 'button'}
                          accessibilityState={batchMode ? { checked } : undefined}>
                          <ThemedView
                            type={batchMode && checked ? 'backgroundSelected' : 'backgroundElement'}
                            style={[
                              styles.bookRow,
                              batchMode && {
                                borderWidth: 1,
                                borderColor: checked ? theme.borderSelected : theme.border,
                              },
                            ]}>
                            {batchMode ? (
                              <ThemedView
                                type={checked ? 'primary' : 'backgroundControl'}
                                style={[
                                  styles.checkbox,
                                  { borderColor: checked ? theme.primaryBorder : theme.border },
                                ]}>
                                <ThemedText type="smallBold" themeColor={checked ? 'primaryText' : 'textSecondary'}>
                                  {checked ? '✓' : ''}
                                </ThemedText>
                              </ThemedView>
                            ) : null}
                            <BookCover book={book} />
                            <View style={[styles.grow, styles.bookMeta]}>
                              <ThemedText type="smallBold" numberOfLines={2}>
                                {book.title}
                              </ThemedText>
                              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                                {[book.author, languageLabel(lang), readersOf(book.id)].filter(Boolean).join(' · ')}
                              </ThemedText>
                              <TopicBadges
                                holdingStatus={book.holdingStatus}
                                isBilingual={book.isBilingual}
                                series={book.series}
                                topics={book.topics}
                              />
                            </View>
                          </ThemedView>
                        </Pressable>
                      );
                    })
                  )}
                  {shown.length > limit ? (
                    <Button
                      title={`再顯示 ${Math.min(PAGE, shown.length - limit)} 本`}
                      onPress={() => setLimit(limit + PAGE)}
                    />
                  ) : null}
                </>
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      <ShelfFilterSheet
        visible={filterOpen}
        filter={filter}
        onChange={setFilter}
        onClose={() => setFilterOpen(false)}
        books={books}
        topics={topics}
        resultCount={shown.length}
      />

      {openBookId ? (
        <BookDetail
          bookId={openBookId}
          onClose={() => setOpenBookId(undefined)}
          onFilterSeries={(name) => {
            setFilter({ ...EMPTY_SHELF_FILTER, series: name });
            if (view === 'calendar') setView('shelf');
          }}
          onFilterTopic={(name) => {
            setFilter({ ...EMPTY_SHELF_FILTER, topics: [name] });
            if (view === 'calendar') setView('shelf');
          }}
        />
      ) : null}

      {managingTopics ? (
        <Modal animationType="slide" onRequestClose={() => setManagingTopics(false)}>
          <ThemedView style={styles.container}>
            <SafeAreaView style={styles.safeArea}>
              <ScrollView contentContainerStyle={styles.content}>
                <View style={styles.header}>
                  <ThemedText type="subtitle">主題標籤</ThemedText>
                  <Button title="關閉" onPress={() => setManagingTopics(false)} />
                </View>
                <TopicManager
                  selectedTopic={filter.topics.length === 1 ? filter.topics[0] : undefined}
                  onPickTopic={(name) => {
                    setFilter((f) => ({
                      ...f,
                      topics: f.topics.includes(name) ? f.topics.filter((x) => x !== name) : [name],
                    }));
                    if (view === 'calendar') setView('shelf');
                    setManagingTopics(false);
                  }}
                  onRenamed={(oldName, newName) => {
                    setFilter((f) => ({
                      ...f,
                      topics: f.topics.map((t) => (t === oldName ? newName : t)),
                    }));
                  }}
                  onRemoved={(name) => {
                    setFilter((f) => ({
                      ...f,
                      topics: f.topics.filter((t) => t !== name),
                    }));
                  }}
                />
              </ScrollView>
            </SafeAreaView>
          </ThemedView>
        </Modal>
      ) : null}
    </ThemedView>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <ThemedView type="backgroundElement" style={styles.stat}>
      <ThemedText type="subtitle">{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stats: { flexDirection: 'row', gap: Spacing.two },
  stat: { flex: 1, alignItems: 'center', padding: Spacing.two, borderRadius: 8 },
  viewBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  searchField: { flex: 1, minWidth: 120 },
  sortMenu: {
    padding: Spacing.two,
    borderRadius: 8,
    borderWidth: 1,
    gap: Spacing.two,
  },
  activeFilterRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingVertical: 1,
  },
  batchCard: {
    padding: Spacing.three,
    borderRadius: 8,
    borderWidth: 1,
    gap: Spacing.two,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, minWidth: 0 },
  bookMeta: { gap: Spacing.one },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.two,
    borderRadius: 8,
  },
});
