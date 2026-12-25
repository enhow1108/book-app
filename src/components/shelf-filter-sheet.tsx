import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { HOLDING_STATUSES } from '@/data/holding';
import { LANGUAGES } from '@/data/language';
import { searchKey } from '@/data/search';
import { EMPTY_SHELF_FILTER, type ShelfFilterState } from '@/data/shelf-filter';
import { allSeries, seriesName } from '@/data/topics';
import type { Book, BookLanguage, HoldingStatus, TopicTag } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

/**
 * Bottom sheet for multi-criteria bookshelf filtering (intersection across sections).
 * Provides live match count in the sticky footer (`顯示結果（N 本）`) and `清除全部`.
 */
export function ShelfFilterSheet({
  visible,
  filter,
  onChange,
  onClose,
  books,
  topics,
  resultCount,
}: {
  visible: boolean;
  filter: ShelfFilterState;
  onChange: (next: ShelfFilterState) => void;
  onClose: () => void;
  books: readonly Book[];
  topics: readonly TopicTag[];
  resultCount: number;
}) {
  const theme = useTheme();
  const [seriesSearch, setSeriesSearch] = useState('');

  const seriesCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of books) {
      const name = seriesName(b.series);
      if (name) map.set(name, (map.get(name) ?? 0) + 1);
    }
    return map;
  }, [books]);

  const seriesList = useMemo(() => allSeries(books), [books]);
  const sQuery = searchKey(seriesSearch);
  const filteredSeries = useMemo(
    () => (sQuery ? seriesList.filter((s) => searchKey(s).includes(sQuery)) : seriesList),
    [seriesList, sQuery],
  );

  // Include any extra topic tags present on books even if deleted/imported outside `topics`.
  const allTopicNames = useMemo(() => {
    const names = topics.map((t) => t.name);
    const seen = new Set(names);
    for (const b of books) {
      for (const t of b.topics ?? []) {
        if (!seen.has(t)) {
          seen.add(t);
          names.push(t);
        }
      }
    }
    return names;
  }, [topics, books]);

  function toggleOnHand() {
    const nextOnHand = !filter.onHandOnly;
    // Turning on 只看目前在手邊 clears conflicting gone/unknown specific holding filters.
    const nextHolding =
      nextOnHand && (filter.holdingStatus === 'gone' || filter.holdingStatus === 'unknown')
        ? 'all'
        : filter.holdingStatus;
    onChange({ ...filter, onHandOnly: nextOnHand, holdingStatus: nextHolding });
  }

  function pickHolding(status: 'all' | HoldingStatus) {
    const nextOnHand = status === 'gone' || status === 'unknown' ? false : filter.onHandOnly;
    onChange({ ...filter, holdingStatus: status, onHandOnly: nextOnHand });
  }

  function toggleLanguage(lang: BookLanguage) {
    const next = filter.languages.includes(lang)
      ? filter.languages.filter((l) => l !== lang)
      : [...filter.languages, lang];
    onChange({ ...filter, languages: next });
  }

  function toggleTopic(name: string) {
    const next = filter.topics.includes(name)
      ? filter.topics.filter((t) => t !== name)
      : [...filter.topics, name];
    onChange({ ...filter, topics: next });
  }

  if (!visible) return null;

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="關閉篩選視窗" />
        <View style={styles.sheetWrap}>
          <ThemedView style={[styles.sheet, { borderColor: theme.border }]}>
            <SafeAreaView edges={['bottom']} style={styles.sheetSafe}>
              <View style={[styles.header, { borderBottomColor: theme.border }]}>
                <ThemedText type="smallBold">篩選書籍</ThemedText>
                <Button title="關閉" onPress={onClose} />
              </View>

              <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
                {/* 1. Shortcut: On-hand only */}
                <View style={styles.section}>
                  <ThemedText type="small" themeColor="textSecondary">
                    快捷篩選
                  </ThemedText>
                  <Pressable
                    onPress={toggleOnHand}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: filter.onHandOnly }}
                    style={({ pressed }) => pressed && styles.pressed}>
                    <ThemedView
                      type={filter.onHandOnly ? 'backgroundSelected' : 'backgroundElement'}
                      style={[
                        styles.switchRow,
                        { borderColor: filter.onHandOnly ? theme.borderSelected : theme.border },
                      ]}>
                      <View style={styles.grow}>
                        <ThemedText
                          type="smallBold"
                          themeColor={filter.onHandOnly ? 'textSelected' : 'text'}>
                          只看目前在手邊
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          包含在家（買的）與圖書館借閱中，自動排除已離家
                        </ThemedText>
                      </View>
                      <ThemedText
                        type="smallBold"
                        themeColor={filter.onHandOnly ? 'textSelected' : 'textSecondary'}>
                        {filter.onHandOnly ? '✓ 開啟' : '關閉'}
                      </ThemedText>
                    </ThemedView>
                  </Pressable>
                </View>

                {/* 2. Holding Status (single-select) */}
                <View style={styles.section}>
                  <ThemedText type="small" themeColor="textSecondary">
                    目前狀態
                  </ThemedText>
                  <View style={styles.chips}>
                    <Button
                      title="全部狀態"
                      selected={filter.holdingStatus === 'all'}
                      onPress={() => pickHolding('all')}
                    />
                    {HOLDING_STATUSES.map((h) => (
                      <Button
                        key={h.value}
                        title={h.label}
                        selected={filter.holdingStatus === h.value}
                        onPress={() => pickHolding(h.value)}
                      />
                    ))}
                  </View>
                </View>

                {/* 3. Read Status (single-select) */}
                <View style={styles.section}>
                  <ThemedText type="small" themeColor="textSecondary">
                    閱讀狀態
                  </ThemedText>
                  <View style={styles.chips}>
                    <Button
                      title="全部閱讀"
                      selected={filter.readStatus === 'all'}
                      onPress={() => onChange({ ...filter, readStatus: 'all' })}
                    />
                    <Button
                      title="還沒讀"
                      selected={filter.readStatus === 'unread'}
                      onPress={() => onChange({ ...filter, readStatus: 'unread' })}
                    />
                    <Button
                      title="讀過"
                      selected={filter.readStatus === 'read'}
                      onPress={() => onChange({ ...filter, readStatus: 'read' })}
                    />
                  </View>
                </View>

                {/* 4. Primary Language (multi-select) */}
                <View style={styles.section}>
                  <ThemedText type="small" themeColor="textSecondary">
                    主語言（可複選）
                  </ThemedText>
                  <View style={styles.chips}>
                    {LANGUAGES.map((l) => (
                      <Button
                        key={l.value}
                        title={l.label}
                        selected={filter.languages.includes(l.value)}
                        onPress={() => toggleLanguage(l.value)}
                      />
                    ))}
                  </View>
                </View>

                {/* 5. Topic Tags (multi-select) */}
                <View style={styles.section}>
                  <ThemedText type="small" themeColor="textSecondary">
                    主題標籤（可複選）
                  </ThemedText>
                  <View style={styles.chips}>
                    {allTopicNames.map((name) => (
                      <Button
                        key={name}
                        title={name}
                        selected={filter.topics.includes(name)}
                        onPress={() => toggleTopic(name)}
                      />
                    ))}
                  </View>
                </View>

                {/* 6. Series (single-select searchable) */}
                <View style={styles.section}>
                  <ThemedText type="small" themeColor="textSecondary">
                    系列套書（選擇後依集數由小到大排序）
                  </ThemedText>
                  {seriesList.length === 0 ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      還沒有設定任何系列套書。
                    </ThemedText>
                  ) : (
                    <>
                      {seriesList.length > 6 ? (
                        <Field
                          placeholder="搜尋系列名稱…"
                          value={seriesSearch}
                          onChangeText={setSeriesSearch}
                          onClear={() => setSeriesSearch('')}
                        />
                      ) : null}
                      <View style={styles.chips}>
                        <Button
                          title="全部系列"
                          selected={!filter.series}
                          onPress={() => onChange({ ...filter, series: undefined })}
                        />
                        {filteredSeries.map((name) => (
                          <Button
                            key={name}
                            title={`${name}（${seriesCounts.get(name) ?? 0}）`}
                            selected={filter.series === name}
                            onPress={() =>
                              onChange({ ...filter, series: filter.series === name ? undefined : name })
                            }
                          />
                        ))}
                      </View>
                    </>
                  )}
                </View>
              </ScrollView>

              <View style={[styles.footer, { borderTopColor: theme.border }]}>
                <Button
                  title="清除全部"
                  onPress={() => {
                    setSeriesSearch('');
                    onChange(EMPTY_SHELF_FILTER);
                  }}
                />
                <View style={styles.grow}>
                  <Button title={`顯示結果（${resultCount} 本）`} variant="primary" onPress={onClose} />
                </View>
              </View>
            </SafeAreaView>
          </ThemedView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(59, 53, 42, 0.35)',
  },
  scrim: { flex: 1 },
  sheetWrap: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    height: '85%',
  },
  sheet: {
    flex: 1,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: 'hidden',
  },
  sheetSafe: { flex: 1 },
  scroll: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderBottomWidth: 1,
  },
  body: {
    padding: Spacing.four,
    gap: Spacing.four,
  },
  section: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 8,
    borderWidth: 1,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderTopWidth: 1,
  },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
});
