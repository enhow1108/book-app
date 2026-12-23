import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddBookForm } from '@/components/add-book-form';
import { BookCover } from '@/components/book-cover';
import { BookDetail } from '@/components/book-detail';
import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ReadingCalendar } from '@/components/reading-calendar';
import { TopicBadges, TopicManager } from '@/components/topic-picker';
import { WoodShelf } from '@/components/wood-shelf';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { newestFirst, readCount, recentBooks } from '@/data/dates';
import { bookStats } from '@/data/history';
import { byTitle, searchKey } from '@/data/search';
import { useStore } from '@/data/store';
import { allSeries, normalizeSeries } from '@/data/topics';

/** Books drawn at a time; imported libraries can hold thousands. */
const PAGE = 60;

// The shelf is the whole family's: one list for everyone, sorted and filtered by everyone's reading.
type Filter = 'all' | 'read' | 'unread';

type ShelfView = 'shelf' | 'list' | 'calendar';
const VIEWS: { value: ShelfView; label: string }[] = [
  { value: 'shelf', label: '書架' },
  { value: 'list', label: '清單' },
  { value: 'calendar', label: '月曆' },
];

type Sort = 'all' | 'recent' | 'added' | 'most';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'recent', label: '最近讀的' },
  { value: 'added', label: '最新加入' },
  { value: 'most', label: '讀最多次' },
];

export default function BookshelfScreen() {
  const { children, books, allLogs, library, topics, state } = useStore();
  const [adding, setAdding] = useState(false);
  const [managingTopics, setManagingTopics] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [topicFilter, setTopicFilter] = useState<string>();
  const [seriesFilter, setSeriesFilter] = useState<string>();
  const [sort, setSort] = useState<Sort>('recent');
  const [view, setView] = useState<ShelfView>('shelf');
  const [search, setSearch] = useState('');
  const [openBookId, setOpenBookId] = useState<string>();
  const [limit, setLimit] = useState(PAGE);

  const stats = useMemo(() => bookStats(allLogs), [allLogs]);
  // Children marked 讀完了 on a book without a dated read still count as having read it.
  const finished = useMemo(() => {
    const byBook = new Map<string, string[]>();
    for (const e of state.shelf) if (e.status === 'done') byBook.set(e.bookId, [...(byBook.get(e.bookId) ?? []), e.childId]);
    return byBook;
  }, [state.shelf]);
  const isRead = (id: string) => stats.has(id) || finished.has(id);
  const query = searchKey(search);

  const topicCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of books) {
      for (const t of b.topics ?? []) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return map;
  }, [books]);

  const usedTopics = useMemo(() => {
    const ordered = topics.map((t) => t.name).filter((name) => topicCounts.has(name));
    const extras = [...topicCounts.keys()].filter((name) => !ordered.includes(name));
    return [...ordered, ...extras];
  }, [topics, topicCounts]);

  const seriesCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of books) {
      const s = normalizeSeries(b.series);
      if (s) map.set(s, (map.get(s) ?? 0) + 1);
    }
    return map;
  }, [books]);

  const usedSeries = useMemo(() => allSeries(books), [books]);

  // Sorting and counting thousands of books is kept out of renders that don't change them.
  const sorted = useMemo(
    () =>
      sort === 'all'
        ? [...books].sort(byTitle)
        : sort === 'recent'
        ? recentBooks(books, allLogs)
        : sort === 'added'
          ? [...books].sort((a, b) => newestFirst(a.addedAt, b.addedAt))
          : [...books].sort((a, b) => (stats.get(b.id)?.times ?? 0) - (stats.get(a.id)?.times ?? 0)),
    [sort, books, allLogs, stats],
  );
  // A search looks through every family book, whichever of 讀過 / 還沒讀 is picked.
  const shown = useMemo(
    () =>
      sorted.filter((b) => {
        if (topicFilter && !(b.topics ?? []).includes(topicFilter)) return false;
        if (seriesFilter && normalizeSeries(b.series) !== seriesFilter) return false;
        if (query) {
          return searchKey(
            `${b.title} ${b.author} ${b.isbn ?? ''} ${b.series ?? ''} ${(b.topics ?? []).join(' ')}`,
          ).includes(query);
        }
        return filter === 'all' || (filter === 'read') === isRead(b.id);
      }),
    [sorted, filter, query, topicFilter, seriesFilter, stats, finished],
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
              <View style={styles.chips}>
                {VIEWS.map((v) => (
                  <Button key={v.value} title={v.label} selected={view === v.value} onPress={() => setView(v.value)} />
                ))}
              </View>
              {view === 'calendar' ? (
                <ReadingCalendar logs={allLogs} library={library} onOpenBook={setOpenBookId} />
              ) : (
                <>
                  <View style={styles.chips}>
                    <Button
                      title={`全部 ${books.length}`}
                      selected={filter === 'all'}
                      onPress={() => setFilter('all')}
                    />
                    <Button
                      title={`讀過 ${readBooks}`}
                      selected={filter === 'read'}
                      onPress={() => setFilter('read')}
                    />
                    <Button
                      title={`還沒讀 ${books.length - readBooks}`}
                      selected={filter === 'unread'}
                      onPress={() => setFilter('unread')}
                    />
                  </View>
                  <View style={styles.toolbar}>
                    <View style={styles.chips}>
                      {SORTS.map((s) => (
                        <Button
                          key={s.value}
                          title={s.label}
                          selected={sort === s.value}
                          onPress={() => setSort(s.value)}
                        />
                      ))}
                    </View>
                  </View>
                  {usedTopics.length > 0 || topicFilter ? (
                    <View style={styles.chips}>
                      <Button title="全部主題" selected={!topicFilter} onPress={() => setTopicFilter(undefined)} />
                      {usedTopics.map((name) => (
                        <Button
                          key={name}
                          title={`${name} ${topicCounts.get(name) ?? 0}`}
                          selected={topicFilter === name}
                          onPress={() => setTopicFilter(topicFilter === name ? undefined : name)}
                        />
                      ))}
                    </View>
                  ) : null}
                  {usedSeries.length > 0 || seriesFilter ? (
                    <View style={styles.chips}>
                      <Button title="全部系列" selected={!seriesFilter} onPress={() => setSeriesFilter(undefined)} />
                      {usedSeries.map((name) => (
                        <Button
                          key={name}
                          title={`系列：${name} ${seriesCounts.get(name) ?? 0}`}
                          selected={seriesFilter === name}
                          onPress={() => setSeriesFilter(seriesFilter === name ? undefined : name)}
                        />
                      ))}
                    </View>
                  ) : null}
                  {books.length > 5 ? (
                    <Field
                      placeholder="找書名或作者、系列"
                      value={search}
                      onChangeText={setSearch}
                      onClear={() => setSearch('')}
                    />
                  ) : null}

                  {query ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      在全部 {books.length} 本書裡找到 {shown.length} 本
                    </ThemedText>
                  ) : null}
                  {shown.length === 0 ? (
                    <ThemedText themeColor="textSecondary">這裡還沒有書。</ThemedText>
                  ) : view === 'shelf' ? (
                    <WoodShelf books={shown.slice(0, limit)} onPress={(b) => setOpenBookId(b.id)} />
                  ) : (
                    shown.slice(0, limit).map((book) => (
                      <Pressable key={book.id} onPress={() => setOpenBookId(book.id)}>
                        <ThemedView type="backgroundElement" style={styles.bookRow}>
                          <BookCover book={book} />
                          <View style={[styles.grow, styles.bookMeta]}>
                            <ThemedText type="smallBold" numberOfLines={2}>
                              {book.title}
                            </ThemedText>
                            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                              {[book.author, readersOf(book.id)].filter(Boolean).join(' · ')}
                            </ThemedText>
                            <TopicBadges series={book.series} topics={book.topics} />
                          </View>
                        </ThemedView>
                      </Pressable>
                    ))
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
      {openBookId ? <BookDetail bookId={openBookId} onClose={() => setOpenBookId(undefined)} /> : null}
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
                  selectedTopic={topicFilter}
                  onPickTopic={(name) => {
                    setTopicFilter((curr) => (curr === name ? undefined : name));
                    if (view === 'calendar') setView('shelf');
                    setManagingTopics(false);
                  }}
                  onRenamed={(oldName, newName) => {
                    if (topicFilter === oldName) setTopicFilter(newName);
                  }}
                  onRemoved={(name) => {
                    if (topicFilter === name) setTopicFilter(undefined);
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stats: { flexDirection: 'row', gap: Spacing.two },
  stat: { flex: 1, alignItems: 'center', padding: Spacing.two, borderRadius: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.two },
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
