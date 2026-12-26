import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BookCover } from '@/components/book-cover';
import { DayPicker, dayLabel } from '@/components/day-picker';
import { confirmDestructive } from '@/components/dialogs';
import { Button, Field } from '@/components/form';
import { LogEditor } from '@/components/log-editor';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SeriesField, seriesVolumeText, TopicBadges, TopicPicker } from '@/components/topic-picker';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import {
  AVOID_TYPES,
  bookAuthors,
  bookLibrarySource,
  bookRatingFor,
  isValidDayKey,
  LIBRARY_SOURCES,
  RATINGS,
  ratingSlots,
  readBooksByAuthor,
} from '@/data/book-meta';
import { pickCoverPhoto } from '@/data/cover-photo';
import { newestFirst, readCount, toDayKey } from '@/data/dates';
import { bookStats } from '@/data/history';
import { bookHoldingStatus, HOLDING_STATUSES } from '@/data/holding';
import { bookLanguage, LANGUAGES, languageLabel } from '@/data/language';
import { addDays, renewDueDate } from '@/data/library-loans';
import { ALL_READING_MODES, modeLabel, READING_MODES, STATUSES } from '@/data/status';
import { useStore } from '@/data/store';
import { normalizeSeries, parseSeriesVolume, sameSeries, seriesName } from '@/data/topics';
import type { AvoidType, Book, BookLanguage, BookRating, LibrarySource, ReadingMode } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

const HISTORY_ROWS = 10;
const WEEKDAYS = '日一二三四五六';

/** 2026-10-19 → 10/19, or with the year and weekday when the list may span years. */
function shortDate(day: string, full = false) {
  const d = new Date(`${day}T00:00:00`);
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return full ? `${d.getFullYear()}/${md}（${WEEKDAYS[d.getDay()]}）` : md;
}

/** Full-screen page for one book: cover, clickable authors, ratings, avoid status, borrowing info, classification and check-ins. */
export function BookDetail({
  bookId,
  onClose,
  onFilterSeries,
  onFilterTopic,
}: {
  bookId: string;
  onClose: () => void;
  /** Jumps back to the bookshelf filtered to this series name. */
  onFilterSeries?: (name: string) => void;
  /** Jumps back to the bookshelf filtered to this topic tag. */
  onFilterTopic?: (name: string) => void;
}) {
  const theme = useTheme();
  const {
    activeChild,
    children,
    books,
    library,
    logs,
    allLogs,
    state,
    updateBook,
    removeBook,
    changeReadsToday,
    setActiveChild,
  } = useStore();
  const [mode, setMode] = useState<ReadingMode>('self');
  const [showAll, setShowAll] = useState(false);
  // Fixing the title, author or language; the family library holds one copy, so everyone sees the change.
  const [editing, setEditing] = useState<{ title: string; author: string; language: BookLanguage }>();
  const [editingLogId, setEditingLogId] = useState<string>();
  const [authorModal, setAuthorModal] = useState<string>();
  const [duePickerOpen, setDuePickerOpen] = useState(false);
  // The day the +1 / − buttons add to or take from; today unless another day is picked.
  const [day, setDay] = useState(() => toDayKey(new Date()));

  const book: Book | undefined = useMemo(() => {
    const found = books.find((b) => b.id === bookId);
    if (found) return found;
    const lib = library.find((b) => b.id === bookId);
    return lib ? { ...lib, childId: activeChild?.id ?? '', shelved: false } : undefined;
  }, [books, library, bookId, activeChild?.id]);

  const [seriesDraftName, setSeriesDraftName] = useState(seriesName(book?.series) ?? '');
  const [seriesDraftVol, setSeriesDraftVol] = useState(seriesVolumeText(book?.series));
  const [avoidReasonDraft, setAvoidReasonDraft] = useState(book?.avoidInfo?.reason ?? '');
  const [revisitDraft, setRevisitDraft] = useState(book?.avoidInfo?.revisitAfter ?? '');
  const [dueDateDraft, setDueDateDraft] = useState(book?.library?.dueDate ?? '');

  useEffect(() => {
    setSeriesDraftName(seriesName(book?.series) ?? '');
    setSeriesDraftVol(seriesVolumeText(book?.series));
  }, [book?.id, book?.series]);

  useEffect(() => {
    setAvoidReasonDraft(book?.avoidInfo?.reason ?? '');
    setRevisitDraft(book?.avoidInfo?.revisitAfter ?? '');
  }, [book?.id, book?.avoidInfo?.reason, book?.avoidInfo?.revisitAfter]);

  useEffect(() => {
    setDueDateDraft(book?.library?.dueDate ?? '');
  }, [book?.id, book?.library?.dueDate]);

  const familyStats = useMemo(() => bookStats(allLogs), [allLogs]);
  const doneBookIds = useMemo(() => {
    const set = new Set<string>();
    for (const e of state.shelf) if (e.status === 'done') set.add(e.bookId);
    return set;
  }, [state.shelf]);

  const authorReadList = useMemo(() => {
    if (!authorModal) return [];
    return readBooksByAuthor(library, authorModal, (id) => familyStats.has(id) || doneBookIds.has(id));
  }, [authorModal, library, familyStats, doneBookIds]);

  if (!book) return null;

  const currentHolding = bookHoldingStatus(book);
  const currentLang = bookLanguage(book);
  const currentSource = bookLibrarySource(book);
  const currentDueDate = book.library?.dueDate ?? null;
  const authors = bookAuthors(book);
  const slots = ratingSlots(children);

  const draftSeriesObj = normalizeSeries({ name: seriesDraftName, volume: parseSeriesVolume(seriesDraftVol) });
  const seriesDirty = !sameSeries(draftSeriesObj, book.series);

  const bookLogs = logs.filter((l) => l.bookId === book.id);
  const dayLogs = bookLogs.filter((l) => l.date === day);
  const onDay = readCount(dayLogs);
  // − only takes back quick reads; imported or noted records are fixed from the list below.
  const canUndo = dayLogs.some((l) => !l.note && !l.importId && !l.minutes);
  const total = readCount(bookLogs);
  const byMode = ALL_READING_MODES.map((m) => ({
    ...m,
    count: readCount(bookLogs.filter((l) => l.mode === m.value)),
  })).filter((m) => m.count > 0);
  const status = book.status ?? (book.avoidInfo ? 'avoid' : book.shelved ? 'reading' : undefined);
  const isAvoid = status === 'avoid';
  const avoidType: AvoidType = book.avoidInfo?.type ?? 'permanent';

  // The shelf is shared, so show how every child has got on with this book.
  const familyLogs = allLogs.filter((l) => l.bookId === book.id).sort((a, b) => newestFirst(a.date, b.date));
  const nameOf = new Map(children.map((c) => [c.id, c.name]));
  const family = children.map((c) => {
    const own = familyLogs.filter((l) => l.childId === c.id);
    return { id: c.id, name: c.name, reads: readCount(own), last: own[0]?.date };
  });
  const shownLogs = showAll ? familyLogs : familyLogs.slice(0, HISTORY_ROWS);
  const siblingsHaveIt = state.shelf.some((e) => e.bookId === book.id && e.childId !== activeChild?.id);

  const avoidReasonDirty = avoidReasonDraft.trim() !== (book.avoidInfo?.reason ?? '');
  const revisitDirty = revisitDraft.trim() !== (book.avoidInfo?.revisitAfter ?? '');
  const dueDateDirty = dueDateDraft.trim() !== (currentDueDate ?? '');
  const dueDateInvalid = Boolean(dueDateDraft.trim()) && !isValidDayKey(dueDateDraft.trim());
  const revisitInvalid = Boolean(revisitDraft.trim()) && !isValidDayKey(revisitDraft.trim());

  async function onPhoto(from: 'camera' | 'library') {
    const photo = await pickCoverPhoto(from);
    if (photo) updateBook(bookId, { coverUrl: photo });
  }

  function onRemove() {
    if (!book) return;
    const detail = siblingsHaveIt
      ? `${activeChild?.name ?? ''}這本書的閱讀紀錄會刪除，書仍留在全家書架上。`
      : '這本書的閱讀紀錄也會一起刪除。';
    confirmDestructive(`移除「${book.title}」？`, detail, '移除', () => {
      onClose();
      removeBook(book.id);
    });
  }

  function setRating(slotKey: string, rating: BookRating) {
    if (!book) return;
    updateBook(book.id, { ratings: { ...(book.ratings ?? {}), [slotKey]: rating } });
  }

  function commitAvoid(nextType: AvoidType, nextReason = avoidReasonDraft, nextRevisit = revisitDraft) {
    if (!book) return;
    const cleanRevisit = nextType === 'too_early' && isValidDayKey(nextRevisit.trim()) ? nextRevisit.trim() : undefined;
    updateBook(book.id, {
      status: 'avoid',
      avoidInfo: {
        type: nextType,
        reason: nextReason.trim() || undefined,
        revisitAfter: cleanRevisit,
      },
    });
  }

  function pickLibrarySource(source: LibrarySource) {
    if (!book) return;
    if (source === 'owned') {
      setDuePickerOpen(false);
      updateBook(book.id, {
        library: { source: 'owned', dueDate: null },
        holdingStatus: 'owned',
      });
      return;
    }
    if (source === 'tpml') {
      updateBook(book.id, {
        library: { source: 'tpml', dueDate: currentDueDate },
        holdingStatus: currentDueDate || currentHolding === 'unknown' || currentHolding === 'owned' ? 'library' : currentHolding,
      });
      return;
    }
    updateBook(book.id, {
      library: { source: 'other', dueDate: currentDueDate },
    });
  }

  function applyDueDate(nextDate: string | null) {
    if (!book) return;
    const source: LibrarySource = currentSource === 'owned' || !currentSource ? 'tpml' : currentSource;
    setDueDateDraft(nextDate ?? '');
    updateBook(book.id, {
      library: { source, dueDate: nextDate },
      ...(nextDate ? { holdingStatus: 'library' as const } : {}),
    });
  }

  function onRenewLoan() {
    if (!book) return;
    const nextDate = renewDueDate(currentDueDate);
    setDueDateDraft(nextDate);
    updateBook(book.id, {
      library: { source: currentSource && currentSource !== 'owned' ? currentSource : 'tpml', dueDate: nextDate },
      holdingStatus: 'library',
    });
  }

  function onReturnLoan() {
    if (!book) return;
    setDueDateDraft('');
    setDuePickerOpen(false);
    updateBook(book.id, {
      library: { source: currentSource && currentSource !== 'owned' ? currentSource : 'tpml', dueDate: null },
      holdingStatus: 'gone',
    });
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.top}>
              <Button title="關閉" onPress={onClose} />
            </View>
            <View style={styles.center}>
              <BookCover key={book.coverUrl ?? ''} book={book} width={140} />
              <View style={styles.row}>
                <Button title="拍封面" onPress={() => onPhoto('camera')} />
                <Button title="換照片" onPress={() => onPhoto('library')} />
              </View>
              {editing ? (
                <View style={styles.edit}>
                  <Field
                    placeholder="書名"
                    value={editing.title}
                    onChangeText={(title) => setEditing({ ...editing, title })}
                  />
                  <Field
                    placeholder="作者（多位作者可用逗號或頓號分隔）"
                    value={editing.author}
                    onChangeText={(author) => setEditing({ ...editing, author })}
                  />
                  <View style={styles.row}>
                    {LANGUAGES.map((l) => (
                      <Button
                        key={l.value}
                        title={l.label}
                        selected={editing.language === l.value}
                        onPress={() => setEditing({ ...editing, language: l.value })}
                      />
                    ))}
                  </View>
                  <View style={styles.row}>
                    <Button
                      title="儲存"
                      disabled={!editing.title.trim()}
                      onPress={() => {
                        updateBook(book.id, {
                          title: editing.title.trim(),
                          author: editing.author.trim(),
                          language: editing.language,
                        });
                        setEditing(undefined);
                      }}
                    />
                    <Button title="取消" onPress={() => setEditing(undefined)} />
                  </View>
                </View>
              ) : (
                <>
                  <ThemedText type="subtitle" style={styles.title}>
                    {book.title}
                  </ThemedText>
                  <View style={styles.authorRow}>
                    {authors.map((name, idx) => (
                      <View key={name} style={styles.authorItem}>
                        <Pressable
                          onPress={() => setAuthorModal(name)}
                          accessibilityRole="button"
                          accessibilityLabel={`查看作者「${name}」的已讀清單`}
                          style={({ pressed }) => pressed && styles.pressed}>
                          <ThemedText type="small" themeColor="link" style={styles.authorLink}>
                            {name}
                          </ThemedText>
                        </Pressable>
                        {idx < authors.length - 1 ? (
                          <ThemedText type="small" themeColor="textSecondary">
                            、
                          </ThemedText>
                        ) : null}
                      </View>
                    ))}
                    {authors.length > 0 ? (
                      <ThemedText type="small" themeColor="textSecondary">
                        {' · '}
                      </ThemedText>
                    ) : null}
                    <ThemedText type="small" themeColor="textSecondary">
                      {languageLabel(currentLang)}
                    </ThemedText>
                  </View>
                  <TopicBadges
                    holdingStatus={currentHolding}
                    isBilingual={book.isBilingual}
                    series={book.series}
                    topics={book.topics}
                    centered
                    onPressSeries={
                      onFilterSeries
                        ? (name) => {
                            onFilterSeries(name);
                            onClose();
                          }
                        : undefined
                    }
                    onPressTopic={
                      onFilterTopic
                        ? (name) => {
                            onFilterTopic(name);
                            onClose();
                          }
                        : undefined
                    }
                  />
                  <Button
                    title="改書名"
                    onPress={() => setEditing({ title: book.title, author: book.author, language: currentLang })}
                  />
                </>
              )}
              {family.length > 1
                ? family.map((f) => (
                    <Pressable key={f.id} onPress={() => setActiveChild(f.id)} accessibilityRole="button">
                      <ThemedText type="small" themeColor="textSecondary">
                        {f.reads
                          ? `${f.name}讀過 ${f.reads} 次，最近一次 ${shortDate(f.last!)}`
                          : `${f.name}還沒有閱讀紀錄，可以在下面幫${f.name}記一筆`}
                      </ThemedText>
                    </Pressable>
                  ))
                : null}
            </View>

            {/* Reading status row including 避雷 */}
            <View style={styles.row}>
              {STATUSES.map((s) => (
                <Button
                  key={s.value}
                  title={s.label}
                  selected={status === s.value}
                  onPress={() => {
                    if (s.value === 'avoid') {
                      updateBook(book.id, {
                        status: 'avoid',
                        avoidInfo: book.avoidInfo ?? { type: 'permanent' },
                      });
                    } else {
                      updateBook(book.id, { status: s.value, avoidInfo: undefined });
                    }
                  }}
                />
              ))}
            </View>

            {/* Avoid details panel (expanded only when status === 'avoid') */}
            {isAvoid ? (
              <ThemedView
                type="dangerBackground"
                style={[styles.card, styles.history, styles.borderedCard, { borderColor: theme.dangerBorder }]}>
                <ThemedText type="smallBold" themeColor="danger">
                  避雷設定
                </ThemedText>
                <View style={styles.leftRow}>
                  {AVOID_TYPES.map((t) => (
                    <Button
                      key={t.value}
                      title={t.label}
                      selected={avoidType === t.value}
                      onPress={() => commitAvoid(t.value)}
                    />
                  ))}
                </View>
                <View style={styles.inlineInputRow}>
                  <Field
                    style={styles.grow}
                    placeholder="原因（選填，一句話，例如：字太多）"
                    value={avoidReasonDraft}
                    onChangeText={setAvoidReasonDraft}
                    onClear={() => {
                      setAvoidReasonDraft('');
                      commitAvoid(avoidType, '');
                    }}
                    onSubmitEditing={() => commitAvoid(avoidType, avoidReasonDraft)}
                    returnKeyType="done"
                  />
                  {avoidReasonDirty ? (
                    <Button title="儲存原因" variant="primary" onPress={() => commitAvoid(avoidType, avoidReasonDraft)} />
                  ) : null}
                </View>
                {avoidType === 'too_early' ? (
                  <View style={styles.section}>
                    <ThemedText type="small" themeColor="textSecondary">
                      預計再看日期（選填，YYYY-MM-DD）
                    </ThemedText>
                    <View style={styles.inlineInputRow}>
                      <Field
                        style={styles.grow}
                        placeholder="例如：2027-06-01"
                        value={revisitDraft}
                        onChangeText={setRevisitDraft}
                        onClear={() => {
                          setRevisitDraft('');
                          commitAvoid('too_early', avoidReasonDraft, '');
                        }}
                        onSubmitEditing={() => !revisitInvalid && commitAvoid('too_early', avoidReasonDraft, revisitDraft)}
                        returnKeyType="done"
                      />
                      {revisitDirty && !revisitInvalid ? (
                        <Button
                          title="套用再看日"
                          variant="primary"
                          onPress={() => commitAvoid('too_early', avoidReasonDraft, revisitDraft)}
                        />
                      ) : null}
                    </View>
                    {revisitInvalid ? (
                      <ThemedText type="small" themeColor="danger">
                        請輸入正確日期格式（YYYY-MM-DD）。
                      </ThemedText>
                    ) : null}
                    <View style={styles.leftRow}>
                      <Button
                        title="+6 個月"
                        onPress={() => {
                          const next = addDays(toDayKey(new Date()), 180);
                          setRevisitDraft(next);
                          commitAvoid('too_early', avoidReasonDraft, next);
                        }}
                      />
                      <Button
                        title="+1 年"
                        onPress={() => {
                          const next = addDays(toDayKey(new Date()), 365);
                          setRevisitDraft(next);
                          commitAvoid('too_early', avoidReasonDraft, next);
                        }}
                      />
                    </View>
                  </View>
                ) : null}
              </ThemedView>
            ) : null}

            {/* Quick ratings per child (replaces free-form review box) */}
            <ThemedView type="backgroundElement" style={[styles.card, styles.history]}>
              <ThemedText type="smallBold">快速評分</ThemedText>
              {slots.map((slot) => {
                const current = bookRatingFor(book, slot.key);
                return (
                  <View key={slot.key} style={styles.section}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {slot.label}
                    </ThemedText>
                    <View style={styles.leftRow}>
                      {RATINGS.map((r) => (
                        <Button
                          key={r.value}
                          title={`${r.emoji} ${r.label}`}
                          selected={current === r.value}
                          onPress={() => setRating(slot.key, r.value)}
                        />
                      ))}
                    </View>
                  </View>
                );
              })}
            </ThemedView>

            <ThemedView type="backgroundElement" style={[styles.card, styles.history]}>
              <ThemedText type="smallBold">書籍分類與狀態</ThemedText>

              {/* Library source & due date */}
              <View style={styles.section}>
                <ThemedText type="small" themeColor="textSecondary">
                  來源與借閱到期日
                </ThemedText>
                <View style={styles.leftRow}>
                  {LIBRARY_SOURCES.map((s) => (
                    <Button
                      key={s.value}
                      title={s.label}
                      selected={currentSource === s.value}
                      onPress={() => pickLibrarySource(s.value)}
                    />
                  ))}
                </View>
                {currentSource === 'tpml' || currentSource === 'other' || currentDueDate ? (
                  <View style={styles.section}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {currentDueDate ? `到期日：${currentDueDate}（${shortDate(currentDueDate, true)}）` : '到期日：尚未設定'}
                    </ThemedText>
                    <View style={styles.inlineInputRow}>
                      <Field
                        style={styles.grow}
                        placeholder="到期日（YYYY-MM-DD）"
                        value={dueDateDraft}
                        onChangeText={setDueDateDraft}
                        onClear={() => applyDueDate(null)}
                        onSubmitEditing={() => {
                          if (!dueDateDraft.trim()) applyDueDate(null);
                          else if (isValidDayKey(dueDateDraft.trim())) applyDueDate(dueDateDraft.trim());
                        }}
                        returnKeyType="done"
                      />
                      {dueDateDirty && !dueDateInvalid ? (
                        <Button
                          title="套用到期日"
                          variant="primary"
                          onPress={() => applyDueDate(dueDateDraft.trim() || null)}
                        />
                      ) : null}
                    </View>
                    {dueDateInvalid ? (
                      <ThemedText type="small" themeColor="danger">
                        請輸入正確日期格式（YYYY-MM-DD）。
                      </ThemedText>
                    ) : null}
                    <View style={styles.leftRow}>
                      <Button
                        title={duePickerOpen ? '收起日曆' : '📅 選到期日'}
                        selected={duePickerOpen}
                        onPress={() => setDuePickerOpen((v) => !v)}
                      />
                      {currentDueDate ? (
                        <>
                          <Button title="續借 (+30天)" onPress={onRenewLoan} />
                          <Button title="已歸還" onPress={onReturnLoan} />
                        </>
                      ) : (
                        <Button
                          title="設為 30 天後"
                          onPress={() => applyDueDate(addDays(toDayKey(new Date()), 30))}
                        />
                      )}
                    </View>
                    {duePickerOpen ? (
                      <DayPicker
                        allowFuture
                        day={currentDueDate ?? addDays(toDayKey(new Date()), 30)}
                        onChange={(picked) => {
                          applyDueDate(picked);
                          setDuePickerOpen(false);
                        }}
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>

              <View style={styles.section}>
                <ThemedText type="small" themeColor="textSecondary">
                  目前狀態
                </ThemedText>
                <View style={styles.leftRow}>
                  {HOLDING_STATUSES.map((h) => (
                    <Button
                      key={h.value}
                      title={h.label}
                      selected={currentHolding === h.value}
                      onPress={() => updateBook(book.id, { holdingStatus: h.value })}
                    />
                  ))}
                </View>
                {currentHolding === 'library' || currentHolding === 'owned' ? (
                  <View style={styles.leftRow}>
                    <Button
                      title="標記為已離家"
                      onPress={() => updateBook(book.id, { holdingStatus: 'gone' })}
                    />
                  </View>
                ) : null}
              </View>

              <View style={styles.section}>
                <ThemedText type="small" themeColor="textSecondary">
                  主語言（用於每月語言比例統計）
                </ThemedText>
                <View style={styles.leftRow}>
                  {LANGUAGES.map((l) => (
                    <Button
                      key={l.value}
                      title={l.label}
                      selected={currentLang === l.value}
                      onPress={() => updateBook(book.id, { language: l.value })}
                    />
                  ))}
                  <Button
                    title={book.isBilingual ? '✓ 雙語書' : '雙語書'}
                    selected={Boolean(book.isBilingual)}
                    onPress={() => updateBook(book.id, { isBilingual: !book.isBilingual })}
                  />
                </View>
              </View>

              <SeriesField
                value={seriesDraftName}
                volumeText={seriesDraftVol}
                onChange={(name) => setSeriesDraftName(name)}
                onVolumeTextChange={setSeriesDraftVol}
                showSaveButton={seriesDirty}
                onCommit={(nextSeries) => {
                  setSeriesDraftName(nextSeries?.name ?? '');
                  setSeriesDraftVol(seriesVolumeText(nextSeries));
                  updateBook(book.id, { series: nextSeries });
                }}
              />
              <TopicPicker
                value={book.topics ?? []}
                onChange={(nextTopics) => updateBook(book.id, { topics: nextTopics })}
              />
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.card}>
              {children.length > 1 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  幫誰記一筆？
                </ThemedText>
              ) : null}
              {children.length > 1 ? (
                <View style={styles.row}>
                  {children.map((c) => (
                    <Button
                      key={c.id}
                      title={`${c.avatar} ${c.name}`}
                      selected={c.id === activeChild?.id}
                      onPress={() => setActiveChild(c.id)}
                    />
                  ))}
                </View>
              ) : null}
              <DayPicker day={day} onChange={setDay} />
              <ThemedText type="smallBold">
                {activeChild?.name}
                {dayLabel(day)}讀了 {onDay} 次 · 一共 {total} 次
              </ThemedText>
              {byMode.length ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {byMode.map((m) => `${m.label} ${m.count} 次`).join(' · ')}
                </ThemedText>
              ) : null}
              <View style={styles.row}>
                {READING_MODES.map((m) => (
                  <Button key={m.value} title={m.label} selected={mode === m.value} onPress={() => setMode(m.value)} />
                ))}
              </View>
              <View style={styles.row}>
                {canUndo ? <Button title="−" onPress={() => changeReadsToday(book.id, -1, mode, day)} /> : null}
                <Button title="+1 次" onPress={() => changeReadsToday(book.id, 1, mode, day)} />
              </View>
            </ThemedView>

            {familyLogs.length ? (
              <ThemedView type="backgroundElement" style={[styles.card, styles.history]}>
                <ThemedText type="smallBold">閱讀紀錄</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  點一筆可以改日期、孩子、怎麼讀和次數，或刪除。
                </ThemedText>
                {shownLogs.map((l) => (
                  <Pressable key={l.id} style={styles.historyRow} onPress={() => setEditingLogId(l.id)}>
                    <ThemedText type="small" style={styles.historyDate}>
                      {shortDate(l.date, true)}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" style={styles.grow}>
                      {[nameOf.get(l.childId), modeLabel(l.mode), `${l.times ?? 1} 次`, l.note]
                        .filter(Boolean)
                        .join(' · ')}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      修改
                    </ThemedText>
                  </Pressable>
                ))}
                {familyLogs.length > HISTORY_ROWS ? (
                  <Button
                    title={showAll ? '收起' : `顯示全部 ${familyLogs.length} 筆`}
                    onPress={() => setShowAll(!showAll)}
                  />
                ) : null}
              </ThemedView>
            ) : null}

            {book.shelved ? (
              <View style={styles.row}>
                <Button title="移除這本書" onPress={onRemove} />
              </View>
            ) : null}
            {editingLogId && familyLogs.some((l) => l.id === editingLogId) ? (
              <LogEditor
                key={editingLogId}
                log={familyLogs.find((l) => l.id === editingLogId)!}
                onClose={() => setEditingLogId(undefined)}
              />
            ) : null}
          </ScrollView>

          {/* Author plain-text read-books popup (rendered inline to avoid nested native Modals on iOS) */}
          {authorModal ? (
            <View style={styles.authorOverlay}>
              <Pressable
                style={styles.authorScrim}
                onPress={() => setAuthorModal(undefined)}
                accessibilityLabel="關閉作者清單"
              />
              <ThemedView testID="author-read-list" style={[styles.authorDialog, { borderColor: theme.border }]}>
                <View style={[styles.authorDialogHeader, { borderBottomColor: theme.border }]}>
                  <View style={styles.grow}>
                    <ThemedText type="smallBold">{authorModal}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      已讀清單（共 {authorReadList.length} 本，依書名排序）
                    </ThemedText>
                  </View>
                  <Button title="關閉清單" onPress={() => setAuthorModal(undefined)} />
                </View>
                <ScrollView style={styles.authorDialogScroll} contentContainerStyle={styles.authorDialogList}>
                  {authorReadList.length === 0 ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      還沒有讀過這位作者的書。
                    </ThemedText>
                  ) : (
                    authorReadList.map((b, i) => (
                      <View
                        key={b.id}
                        style={[styles.authorPlainRow, i > 0 && { borderTopWidth: 1, borderTopColor: theme.border }]}>
                        <ThemedText type="small">{b.title}</ThemedText>
                      </View>
                    ))
                  )}
                </ScrollView>
              </ThemedView>
            </View>
          ) : null}
        </SafeAreaView>
      </ThemedView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  top: { flexDirection: 'row', justifyContent: 'flex-end' },
  center: { alignItems: 'center', gap: Spacing.two },
  title: { textAlign: 'center' },
  edit: { alignSelf: 'stretch', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'center', flexWrap: 'wrap' },
  leftRow: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  inlineInputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  section: { gap: Spacing.one },
  card: { padding: Spacing.three, borderRadius: 8, gap: Spacing.two, alignItems: 'center' },
  borderedCard: { borderWidth: 1 },
  history: { alignItems: 'stretch' },
  historyRow: { flexDirection: 'row', gap: Spacing.two },
  historyDate: { minWidth: 120 },
  grow: { flex: 1, minWidth: 0 },
  authorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
  },
  authorItem: { flexDirection: 'row', alignItems: 'center' },
  authorLink: { textDecorationLine: 'underline' },
  pressed: { opacity: 0.7 },
  authorOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
  },
  authorScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(59, 53, 42, 0.35)',
  },
  authorDialog: {
    width: '100%',
    maxWidth: MaxContentWidth - Spacing.five,
    maxHeight: '75%',
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  authorDialogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderBottomWidth: 1,
  },
  authorDialogScroll: { flexGrow: 0 },
  authorDialogList: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  authorPlainRow: { paddingVertical: Spacing.two },
});
