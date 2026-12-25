import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirmDestructive } from '@/components/dialogs';
import { Button, Field } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { bookHoldingStatus, holdingShortLabel } from '@/data/holding';
import { searchKey } from '@/data/search';
import { useStore } from '@/data/store';
import {
  allSeries,
  formatSeries,
  normalizeBookTopics,
  normalizeSeries,
  parseSeriesVolume,
  seriesName,
  seriesVolume,
  topicKey,
} from '@/data/topics';
import type { BookSeries, HoldingStatus, TopicTag } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

/** Compact MUJI badges for a book's holding status, bilingual mark, series, and topic tags. */
export function TopicBadges({
  series,
  topics,
  holdingStatus,
  isBilingual,
  centered,
  onPressSeries,
  onPressTopic,
}: {
  series?: BookSeries | string;
  topics?: readonly string[];
  holdingStatus?: HoldingStatus;
  isBilingual?: boolean;
  centered?: boolean;
  /** When set, tapping the series badge jumps back to the bookshelf filtered to this series. */
  onPressSeries?: (name: string) => void;
  /** When set, tapping a topic badge jumps back to the bookshelf filtered to this topic. */
  onPressTopic?: (name: string) => void;
}) {
  const theme = useTheme();
  const sName = seriesName(series);
  const sLabel = formatSeries(series);
  const cleanTopics = normalizeBookTopics(topics) ?? [];
  const holding = holdingStatus ? bookHoldingStatus({ holdingStatus }) : undefined;
  const showHolding = holding && holding !== 'unknown';

  if (!sLabel && cleanTopics.length === 0 && !showHolding && !isBilingual) return null;

  return (
    <View style={[styles.badgeRow, centered && styles.centered]}>
      {showHolding ? (
        <ThemedView type="backgroundControl" style={[styles.badge, { borderColor: theme.border }]}>
          <ThemedText type="small" themeColor="textSecondary">
            {holding === 'library' ? '🏛 ' : ''}
            {holdingShortLabel(holding)}
          </ThemedText>
        </ThemedView>
      ) : null}
      {isBilingual ? (
        <ThemedView type="backgroundControl" style={[styles.badge, { borderColor: theme.border }]}>
          <ThemedText type="small" themeColor="textSecondary">
            雙語書
          </ThemedText>
        </ThemedView>
      ) : null}
      {sLabel && sName ? (
        onPressSeries ? (
          <Pressable
            onPress={() => onPressSeries(sName)}
            accessibilityRole="button"
            accessibilityLabel={`篩選系列「${sName}」`}
            style={({ pressed }) => pressed && styles.pressed}>
            <ThemedView type="backgroundControl" style={[styles.badge, { borderColor: theme.borderSelected }]}>
              <ThemedText type="small" themeColor="link">
                系列：{sLabel}
              </ThemedText>
            </ThemedView>
          </Pressable>
        ) : (
          <ThemedView type="backgroundControl" style={[styles.badge, { borderColor: theme.border }]}>
            <ThemedText type="small" themeColor="textSecondary">
              系列：{sLabel}
            </ThemedText>
          </ThemedView>
        )
      ) : null}
      {cleanTopics.map((name) =>
        onPressTopic ? (
          <Pressable
            key={name}
            onPress={() => onPressTopic(name)}
            accessibilityRole="button"
            accessibilityLabel={`篩選標籤「${name}」`}
            style={({ pressed }) => pressed && styles.pressed}>
            <ThemedView
              type="backgroundSelected"
              style={[styles.badge, { borderColor: theme.borderSelected }]}>
              <ThemedText type="small" themeColor="textSelected">
                {name}
              </ThemedText>
            </ThemedView>
          </Pressable>
        ) : (
          <ThemedView
            key={name}
            type="backgroundSelected"
            style={[styles.badge, { borderColor: theme.borderSelected }]}>
            <ThemedText type="small" themeColor="textSelected">
              {name}
            </ThemedText>
          </ThemedView>
        ),
      )}
    </View>
  );
}

/**
 * Input for a book's series / book set (`series: { name, volume }`), with optional volume number
 * and one-tap suggestions from existing series in the family library.
 */
export function SeriesField({
  value,
  volumeText,
  onChange,
  onVolumeTextChange,
  onCommit,
  showSaveButton,
}: {
  value: string;
  volumeText?: string;
  onChange: (name: string, volume: number | null) => void;
  onVolumeTextChange?: (raw: string) => void;
  /** Called when the user commits a value (picks a chip, clears, presses Done, or taps 儲存系列). */
  onCommit?: (series: BookSeries | undefined) => void;
  /** Show an explicit 儲存系列 button when the draft differs from the saved value. */
  showSaveButton?: boolean;
}) {
  const { library } = useStore();
  const seriesList = useMemo(() => allSeries(library), [library]);
  const query = searchKey(value);
  const suggestions = useMemo(() => {
    const matches = query
      ? seriesList.filter((s) => searchKey(s).includes(query) && s !== value.trim())
      : seriesList.filter((s) => s !== value.trim());
    return matches.slice(0, 6);
  }, [seriesList, query, value]);

  const currentVol = parseSeriesVolume(volumeText);
  const buildSeries = (nextName: string, nextVolText: string | undefined) =>
    normalizeSeries({ name: nextName, volume: parseSeriesVolume(nextVolText) });

  return (
    <View style={styles.section}>
      <ThemedText type="small" themeColor="textSecondary">
        系列套書（不放在主題標籤）
      </ThemedText>
      <View style={styles.inputRow}>
        <Field
          style={styles.grow}
          placeholder="系列套書（選填，例如：神奇樹屋）"
          value={value}
          onChangeText={(text) => onChange(text, currentVol)}
          onClear={() => {
            onChange('', null);
            onVolumeTextChange?.('');
            onCommit?.(undefined);
          }}
          onSubmitEditing={() => onCommit?.(buildSeries(value, volumeText))}
          returnKeyType="done"
        />
        <Field
          style={styles.volumeField}
          placeholder="集數"
          keyboardType="decimal-pad"
          value={volumeText ?? ''}
          onChangeText={(raw) => {
            onVolumeTextChange?.(raw);
            onChange(value, parseSeriesVolume(raw));
          }}
          onSubmitEditing={() => onCommit?.(buildSeries(value, volumeText))}
          returnKeyType="done"
        />
        {showSaveButton && onCommit ? (
          <Button title="儲存系列" variant="primary" onPress={() => onCommit(buildSeries(value, volumeText))} />
        ) : null}
      </View>
      {suggestions.length > 0 ? (
        <View style={styles.chips}>
          {suggestions.map((s) => (
            <Button
              key={s}
              title={s}
              onPress={() => {
                onChange(s, currentVol);
                onCommit?.(normalizeSeries({ name: s, volume: currentVol }));
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Helper to turn a book's series volume into an editable string for SeriesField. */
export function seriesVolumeText(series?: BookSeries | string): string {
  const v = seriesVolume(series);
  return v !== null ? String(v) : '';
}

/**
 * Multi-select topic picker:
 * - Shows short tag names as multi-select chips (storing ONLY short names on books).
 * - Shows reference descriptions (`hint`) when picking tags (on tap, or expanded via 參考說明).
 * - Includes an inline 管理標籤 panel so users can freely add, edit, rename or delete tags.
 */
export function TopicPicker({
  value,
  onChange,
  compact,
}: {
  value: readonly string[];
  onChange: (topics: string[]) => void;
  compact?: boolean;
}) {
  const theme = useTheme();
  const { topics } = useStore();
  const [showHints, setShowHints] = useState(false);
  const [managing, setManaging] = useState(false);
  const [focusedTopicId, setFocusedTopicId] = useState<string>();

  const selected = normalizeBookTopics(value) ?? [];
  const selectedKeys = new Set(selected.map(topicKey));

  // Keep any tag already saved on the book visible even if it isn't in the tag list yet (e.g. imported from CSV).
  const extraSelected = selected.filter((name) => !topics.some((t) => topicKey(t.name) === topicKey(name)));
  const focusedTopic = topics.find((t) => t.id === focusedTopicId);

  function toggleTag(name: string, id?: string) {
    if (id) setFocusedTopicId(id);
    const key = topicKey(name);
    if (selectedKeys.has(key)) {
      onChange(selected.filter((t) => topicKey(t) !== key));
    } else {
      onChange([...selected, name]);
    }
  }

  function handleRenamed(oldName: string, newName: string) {
    if (!selected.includes(oldName) || oldName === newName) return;
    onChange(normalizeBookTopics(selected.map((t) => (t === oldName ? newName : t))) ?? []);
  }

  function handleRemoved(name: string) {
    if (!selected.includes(name)) return;
    onChange(selected.filter((t) => t !== name));
  }

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.grow}>
          {selected.length ? `主題標籤（已選 ${selected.length}）` : '主題標籤（可複選）'}
        </ThemedText>
        <View style={styles.headerActions}>
          <Button
            title={showHints ? '收起說明' : '參考說明'}
            onPress={() => {
              setShowHints((v) => !v);
              setManaging(false);
            }}
          />
          <Button
            title={managing ? '完成管理' : '管理標籤'}
            onPress={() => {
              setManaging((v) => !v);
              setShowHints(false);
            }}
          />
        </View>
      </View>

      {managing ? (
        <TopicManager onRenamed={handleRenamed} onRemoved={handleRemoved} />
      ) : showHints ? (
        <View style={styles.hintList}>
          <ThemedText type="small" themeColor="textSecondary">
            括號說明僅供選標籤參考，書本只會儲存短標籤名稱；系列套書請填在「系列」欄位。
          </ThemedText>
          {topics.map((topic) => {
            const isSelected = selectedKeys.has(topicKey(topic.name));
            return (
              <Pressable
                key={topic.id}
                onPress={() => toggleTag(topic.name, topic.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={({ pressed }) => pressed && styles.pressed}>
                <ThemedView
                  type={isSelected ? 'backgroundSelected' : 'backgroundControl'}
                  style={[
                    styles.hintRow,
                    { borderColor: isSelected ? theme.borderSelected : theme.border },
                  ]}>
                  <View style={styles.hintRowHeader}>
                    <ThemedText type="smallBold" themeColor={isSelected ? 'textSelected' : 'text'}>
                      {topic.name}
                    </ThemedText>
                    {isSelected ? (
                      <ThemedText type="smallBold" themeColor="textSelected">
                        ✓ 已選
                      </ThemedText>
                    ) : null}
                  </View>
                  {topic.hint ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {topic.hint}
                    </ThemedText>
                  ) : null}
                </ThemedView>
              </Pressable>
            );
          })}
          {extraSelected.length > 0 ? (
            <View style={styles.chips}>
              {extraSelected.map((name) => (
                <Button key={name} title={`${name} ✕`} selected onPress={() => toggleTag(name)} />
              ))}
            </View>
          ) : null}
        </View>
      ) : (
        <>
          <View style={styles.chips}>
            {topics.map((topic) => (
              <Button
                key={topic.id}
                title={topic.name}
                selected={selectedKeys.has(topicKey(topic.name))}
                onPress={() => toggleTag(topic.name, topic.id)}
              />
            ))}
            {extraSelected.map((name) => (
              <Button key={name} title={name} selected onPress={() => toggleTag(name)} />
            ))}
          </View>
          {focusedTopic?.hint ? (
            <ThemedView
              type="backgroundControl"
              style={[styles.focusedHint, { borderColor: theme.border }]}>
              <ThemedText type="small" themeColor="textSecondary">
                {focusedTopic.name}：{focusedTopic.hint}
              </ThemedText>
            </ThemedView>
          ) : !compact ? (
            <ThemedText type="small" themeColor="textSecondary">
              點「參考說明」可看每個標籤涵蓋的主題；書本只儲存短標籤名稱。
            </ThemedText>
          ) : null}
        </>
      )}
    </View>
  );
}

/**
 * Full topic tag manager: view all tags with reference hints and book counts,
 * freely add custom tags, edit/rename existing tags, or delete tags.
 */
export function TopicManager({
  onPickTopic,
  selectedTopic,
  onRenamed,
  onRemoved,
}: {
  /** When provided (e.g. from the bookshelf), tapping a tag's filter action filters the shelf. */
  onPickTopic?: (name: string) => void;
  selectedTopic?: string;
  onRenamed?: (oldName: string, newName: string) => void;
  onRemoved?: (name: string) => void;
}) {
  const theme = useTheme();
  const { topics, library, addTopic, updateTopic, removeTopic } = useStore();
  const [newName, setNewName] = useState('');
  const [newHint, setNewHint] = useState('');
  const [addError, setAddError] = useState<string>();
  const [editing, setEditing] = useState<{ id: string; oldName: string; name: string; hint: string }>();
  const [editError, setEditError] = useState<string>();

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const book of library) {
      for (const t of book.topics ?? []) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return map;
  }, [library]);

  function onAdd() {
    const res = addTopic({ name: newName, hint: newHint });
    if (!res.ok) {
      setAddError(res.error);
      return;
    }
    setAddError(undefined);
    setNewName('');
    setNewHint('');
  }

  function startEdit(topic: TopicTag) {
    setEditError(undefined);
    setEditing({ id: topic.id, oldName: topic.name, name: topic.name, hint: topic.hint ?? '' });
  }

  function saveEdit() {
    if (!editing) return;
    const res = updateTopic(editing.id, { name: editing.name, hint: editing.hint });
    if (!res.ok) {
      setEditError(res.error);
      return;
    }
    onRenamed?.(editing.oldName, editing.name.trim());
    setEditError(undefined);
    setEditing(undefined);
  }

  function onDelete(topic: TopicTag) {
    const used = counts.get(topic.name) ?? 0;
    const detail = used
      ? `目前有 ${used} 本書使用這個標籤，刪除後會一併從書本移除。`
      : '之後隨時可以再新增。';
    confirmDestructive(`刪除標籤「${topic.name}」？`, detail, '刪除', () => {
      removeTopic(topic.id);
      onRemoved?.(topic.name);
      if (editing?.id === topic.id) setEditing(undefined);
    });
  }

  return (
    <ThemedView
      type="backgroundControl"
      style={[styles.managerBox, { borderColor: theme.border }]}>
      <ThemedText type="small" themeColor="textSecondary">
        標籤名稱請用簡短詞彙（實際存到書本的名稱），參考說明僅供選擇時對照。系列套書請填在書本的「系列」欄位，不要建成主題標籤。
      </ThemedText>

      <ThemedView type="backgroundElement" style={styles.addCard}>
        <ThemedText type="smallBold">新增主題標籤</ThemedText>
        <Field
          placeholder="新標籤名稱（簡短詞，例如：音樂律動）"
          value={newName}
          onChangeText={(v) => {
            setNewName(v);
            if (addError) setAddError(undefined);
          }}
          onClear={() => setNewName('')}
          onSubmitEditing={onAdd}
          returnKeyType="done"
        />
        <Field
          placeholder="參考說明（選填，選標籤時顯示）"
          value={newHint}
          onChangeText={setNewHint}
          onClear={() => setNewHint('')}
          onSubmitEditing={onAdd}
          returnKeyType="done"
        />
        {addError ? (
          <ThemedText type="small" themeColor="danger">
            {addError}
          </ThemedText>
        ) : null}
        <View style={styles.rowEnd}>
          <Button title="新增標籤" variant="primary" disabled={!newName.trim()} onPress={onAdd} />
        </View>
      </ThemedView>

      <View style={styles.list}>
        {topics.map((topic) => {
          const used = counts.get(topic.name) ?? 0;
          const isEditing = editing?.id === topic.id;
          const isPicked = selectedTopic === topic.name;
          return (
            <ThemedView
              key={topic.id}
              type={isPicked ? 'backgroundSelected' : 'backgroundElement'}
              style={[
                styles.managerRow,
                { borderColor: isPicked ? theme.borderSelected : theme.border },
              ]}>
              {isEditing ? (
                <View style={styles.section}>
                  <Field
                    placeholder="標籤名稱"
                    value={editing.name}
                    onChangeText={(name) => {
                      setEditing({ ...editing, name });
                      if (editError) setEditError(undefined);
                    }}
                  />
                  <Field
                    placeholder="參考說明（選填）"
                    value={editing.hint}
                    onChangeText={(hint) => setEditing({ ...editing, hint })}
                  />
                  {editError ? (
                    <ThemedText type="small" themeColor="danger">
                      {editError}
                    </ThemedText>
                  ) : null}
                  <View style={styles.rowEnd}>
                    <Button title="取消" onPress={() => setEditing(undefined)} />
                    <Button
                      title="儲存標籤"
                      variant="primary"
                      disabled={!editing.name.trim()}
                      onPress={saveEdit}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.managerRowInner}>
                  <View style={styles.grow}>
                    <View style={styles.hintRowHeader}>
                      <ThemedText type="smallBold" themeColor={isPicked ? 'textSelected' : 'text'}>
                        {topic.name}
                      </ThemedText>
                      {used > 0 ? (
                        <ThemedText type="small" themeColor="textSecondary">
                          {used} 本
                        </ThemedText>
                      ) : null}
                    </View>
                    {topic.hint ? (
                      <ThemedText type="small" themeColor="textSecondary">
                        {topic.hint}
                      </ThemedText>
                    ) : null}
                  </View>
                  <View style={styles.headerActions}>
                    {onPickTopic ? (
                      <Button
                        title={isPicked ? '篩選中' : '篩選'}
                        selected={isPicked}
                        onPress={() => onPickTopic(topic.name)}
                      />
                    ) : null}
                    <Button title="編輯" onPress={() => startEdit(topic)} />
                    <Button title="刪除" variant="danger" onPress={() => onDelete(topic)} />
                  </View>
                </View>
              )}
            </ThemedView>
          );
        })}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two, alignSelf: 'stretch' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexWrap: 'wrap' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  volumeField: { width: 68 },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two },
  grow: { flex: 1, minWidth: 120 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  centered: { justifyContent: 'center' },
  badge: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  hintList: { gap: Spacing.two },
  hintRow: {
    padding: Spacing.two,
    borderRadius: 6,
    borderWidth: 1,
    gap: Spacing.half,
  },
  hintRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  focusedHint: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: 6,
    borderWidth: 1,
  },
  managerBox: {
    padding: Spacing.two,
    borderRadius: 8,
    borderWidth: 1,
    gap: Spacing.two,
  },
  addCard: {
    padding: Spacing.two,
    borderRadius: 6,
    gap: Spacing.two,
  },
  list: { gap: Spacing.two },
  managerRow: {
    padding: Spacing.two,
    borderRadius: 6,
    borderWidth: 1,
  },
  managerRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  pressed: { opacity: 0.7 },
});
