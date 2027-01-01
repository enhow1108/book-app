import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { showMessage } from '@/components/dialogs';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import {
  exportCatalogCsv,
  exportCatalogJson,
  planCatalogUpdate,
  type CatalogUpdatePlan,
} from '@/data/catalog-batch';
import { toDayKey } from '@/data/dates';
import { pickFiles, saveFile } from '@/data/file-io';
import { useStore } from '@/data/store';
import { useTheme } from '@/hooks/use-theme';

/** Exports existing books to CSV or JSON for bulk editing (source, holding status, due date, language, etc.) and re-imports updates safely by book id. */
export function CatalogBatchPanel() {
  const theme = useTheme();
  const { library, applyCatalogUpdate } = useStore();
  const [plan, setPlan] = useState<CatalogUpdatePlan>();
  const [fileName, setFileName] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function onExport(kind: 'csv' | 'json') {
    try {
      const today = toDayKey(new Date());
      const content = kind === 'csv' ? exportCatalogCsv(library) : exportCatalogJson(library);
      await saveFile(`小書蟲書目_${today}.${kind}`, content, kind);
    } catch (e) {
      showMessage('匯出失敗', String(e));
    }
  }

  async function onPick() {
    try {
      setBusy(true);
      const [file] = await pickFiles('catalog', false);
      if (file) {
        setFileName(file.name);
        setPlan(planCatalogUpdate(file.text, library));
      }
    } catch (e) {
      showMessage('無法讀取檔案', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function onConfirm() {
    if (!plan || plan.changed === 0) return;
    applyCatalogUpdate(plan);
    const updated = plan.changed;
    setPlan(undefined);
    setFileName(undefined);
    showMessage('批次更新完成', `已更新 ${updated} 本書的資料，變更會自動儲存並同步。`);
  }

  return (
    <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
      <ThemedText type="smallBold">匯出／批次更新書目（CSV 或 JSON）</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        匯出目前 {library.length} 本書的書目檔，用 Excel、Google Sheets 或編輯器大量修改來源（北市圖／自有）、目前狀態（在家／借閱中／已離家）、到期日、語言、系列或標籤後再匯回，會依書籍 id 直接更新現有書且不影響閱讀打卡紀錄。
      </ThemedText>
      <View style={styles.row}>
        <Button title="匯出書目 CSV" onPress={() => onExport('csv')} disabled={library.length === 0} />
        <Button title="匯出書目 JSON" onPress={() => onExport('json')} disabled={library.length === 0} />
        <Button
          title={busy ? '讀取中…' : '匯入更新（CSV / JSON）'}
          onPress={onPick}
          disabled={busy || library.length === 0}
        />
      </View>

      {plan ? (
        <ThemedView style={[styles.preview, { borderColor: theme.border }]}>
          <ThemedText type="smallBold">{fileName ? `預覽更新：${fileName}` : '預覽更新'}</ThemedText>
          <ThemedText type="small">
            {plan.changed === 0
              ? `共讀取 ${plan.totalRows} 列，比對到 ${plan.matched} 本書，沒有欄位變更。`
              : `共讀取 ${plan.totalRows} 列，將更新 ${plan.changed} 本書（未變動 ${plan.unchanged} 本${
                  plan.unmatched ? `、找不到對應 ${plan.unmatched} 列已略過` : ''
                }）。`}
          </ThemedText>
          {plan.invalidDates > 0 ? (
            <ThemedText type="small" themeColor="danger">
              注意：有 {plan.invalidDates} 列的到期日格式無效（請用 YYYY-MM-DD 或 YYYY/M/D），這些列的到期日已略過。
            </ThemedText>
          ) : null}
          {plan.samples.length > 0 ? (
            <View style={styles.samples}>
              {plan.samples.map((s) => (
                <ThemedText key={s.id} type="small" themeColor="textSecondary">
                  • {s.title}：{s.summary}
                </ThemedText>
              ))}
              {plan.changed > plan.samples.length ? (
                <ThemedText type="small" themeColor="textSecondary">
                  …以及其他 {plan.changed - plan.samples.length} 本
                </ThemedText>
              ) : null}
            </View>
          ) : null}
          <View style={styles.row}>
            <Button
              title={plan.changed > 0 ? `確認更新（${plan.changed} 本）` : '沒有變更'}
              onPress={onConfirm}
              disabled={plan.changed === 0}
            />
            <Button
              title="取消"
              onPress={() => {
                setPlan(undefined);
                setFileName(undefined);
              }}
            />
          </View>
        </ThemedView>
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: 8, borderWidth: 1, gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  preview: { padding: Spacing.three, borderRadius: 6, borderWidth: 1, gap: Spacing.one },
  samples: { gap: 2, marginVertical: Spacing.one },
});
