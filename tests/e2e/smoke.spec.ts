import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

// Walks through the main things a parent does on the web build, in a fresh browser with no saved data.
// Nothing outside the app's own server is reached: book lookups, covers and Firebase are cut off,
// so the test doesn't depend on (or write to) any outside service.

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.route((url) => url.hostname !== 'localhost', (route) => route.abort());
});

test.afterEach(() => {
  expect(errors, 'the page threw errors').toEqual([]);
});

// Screens visited earlier stay in the page, hidden, so only visible matches count.
const shown = (page: Page, text: string | RegExp) => page.getByText(text, { exact: true }).filter({ visible: true });
const button = (page: Page, title: string) => shown(page, title).first();
const tab = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click();

// Changes are saved to the browser's database a moment after they show; reloading the page right away
// can lose them on a slow machine. So once the app is open, move between screens with the tabs.
async function addChild(page: Page, name: string) {
  if (page.url() === 'about:blank') await page.goto('children');
  else await tab(page, '孩子');
  await page.getByPlaceholder('名字或暱稱').fill(name);
  await button(page, '新增').click();
  await expect(shown(page, new RegExp(`^${name}`)).first()).toBeVisible();
}

test('add a child, a book and a read; it is all still there after a reload', async ({ page }) => {
  await page.goto('');
  await expect(shown(page, '今日打卡').first()).toBeVisible();
  await expect(shown(page, '還沒有孩子的檔案。').first()).toBeVisible();

  await addChild(page, '小明');

  await tab(page, '書架');
  await expect(shown(page, '一次掃很多本')).toHaveCount(0);
  await button(page, '＋ 新增書籍').click();
  // A made-up ISBN: lookups are cut off, so it ends in manual entry.
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('9786660000000');
  await button(page, '加入').click();
  await expect(shown(page, /查不到/).first()).toBeVisible();
  await page.getByPlaceholder('書名', { exact: true }).fill('測試的書');
  await page.getByPlaceholder('作者').fill('測試作者');
  await button(page, '加入全家書架').click();
  await expect(shown(page, '測試的書').first()).toBeVisible();

  // A book on the family shelf comes onto a child's list once they read it.
  await tab(page, '打卡');
  // Only one 怎麼讀？ section exists (the redundant lower box is gone), with 自己看 and 大人唸 only.
  await expect(shown(page, '今天怎麼讀？')).toHaveCount(0);
  await expect(shown(page, '怎麼讀？')).toHaveCount(1);
  await expect(shown(page, '一起看')).toHaveCount(0);
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('測試的書');
  await button(page, '加入').click();
  await button(page, '大人唸').click();
  await button(page, '打卡').click();
  await expect(shown(page, '已幫小明記上「測試的書」大人唸 1 次。').first()).toBeVisible();
  await expect(shown(page, '小明最近讀的書').first()).toBeVisible();
  // Switching mode in the check-in card also drives the quick +1 buttons below.
  await button(page, '大人唸 +1').click();
  await expect(shown(page, '今天 2 次 · 共 2 次').first()).toBeVisible();
  await button(page, '−').click();
  await expect(shown(page, '今天 1 次 · 共 1 次').first()).toBeVisible();

  await tab(page, '紀錄');
  await expect(shown(page, '測試的書').first()).toBeVisible();

  await page.reload();
  await tab(page, '打卡');
  await expect(shown(page, '今天 1 次 · 共 1 次').first()).toBeVisible();
});

test('import a CSV, then undo it', async ({ page }) => {
  await page.goto('history');
  const chooser = page.waitForEvent('filechooser');
  await button(page, '匯入 CSV').click();
  await (await chooser).setFiles(join(__dirname, '..', 'fixtures', 'sample-import.csv'));
  await expect(shown(page, '會加入 6 次閱讀（2026-10-13 ～ 2026-10-15）').first()).toBeVisible();
  await expect(shown(page, /^會新增孩子：/).first()).toBeVisible();
  await button(page, '確認匯入').click();
  await expect(shown(page, 'sample-import.csv').first()).toBeVisible();
  await expect(shown(page, /匯入 · 5 筆紀錄 · 4 本新書/).first()).toBeVisible();

  await tab(page, '書架');
  await expect(shown(page, 'Frog and Toad, Together').first()).toBeVisible();

  // Importing the same file again finds nothing new.
  await tab(page, '紀錄');
  const again = page.waitForEvent('filechooser');
  await button(page, '匯入 CSV').click();
  await (await again).setFiles(join(__dirname, '..', 'fixtures', 'sample-import.csv'));
  await expect(shown(page, '沒有新的閱讀紀錄可以加入。').first()).toBeVisible();
  await button(page, '取消').click();

  await button(page, '復原').click();
  await expect(shown(page, /匯入 · 5 筆紀錄/)).toHaveCount(0);
  await tab(page, '書架');
  await expect(shown(page, 'Frog and Toad, Together')).toHaveCount(0);
});

test('a full backup restores into a fresh browser', async ({ page, browser }) => {
  await addChild(page, '小美');
  await tab(page, '紀錄');
  const download = page.waitForEvent('download');
  await button(page, '匯出備份檔').click();
  const file = await (await download).path();

  const fresh = await browser.newPage();
  await fresh.route((url) => url.hostname !== 'localhost', (route) => route.abort());
  fresh.on('dialog', (d) => d.accept());
  await fresh.goto('history');
  const chooser = fresh.waitForEvent('filechooser');
  await button(fresh, '從備份還原').click();
  await (await chooser).setFiles(file);
  await button(fresh, '確認還原').click();
  await tab(fresh, '孩子');
  await expect(shown(fresh, /^小美/).first()).toBeVisible();
});

test('every tab opens, also straight from its address', async ({ page }) => {
  for (const path of ['', 'shelf', 'library', 'history', 'children']) {
    await page.goto(path);
    await expect(page.getByRole('link', { name: '孩子', exact: true })).toBeVisible();
  }
});

test('scan check-in: one or many books (barcodes and titles) for one or multiple children', async ({ page }) => {
  await addChild(page, '小明');
  await addChild(page, '小美');
  await tab(page, '打卡');
  await expect(shown(page, '掃描／輸入打卡').first()).toBeVisible();
  // A made-up ISBN: lookups are cut off, so the title is typed in.
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('9786660000000');
  await button(page, '加入').click();
  await expect(shown(page, /查不到這本書/).first()).toBeVisible();
  await page.getByPlaceholder('書名', { exact: true }).first().fill('掃描的書');
  // Toggle 小美 on and 小明 off -> check in for 小美 only.
  await button(page, '🐛 小美').click();
  await button(page, '🐛 小明').click();
  await button(page, '大人唸').click();
  await button(page, '＋').click();
  await button(page, '＋').click();
  await button(page, '打卡').click();
  await expect(shown(page, '已幫小美記上「掃描的書」大人唸 3 次，也加進全家書架了。').first()).toBeVisible();
  await expect(shown(page, '今天 3 次 · 共 3 次').first()).toBeVisible();

  // Mix a typed title and a barcode in ONE multi-book check-in for BOTH children together.
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('一起的書');
  await button(page, '加入').click();
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('9786660000099');
  await button(page, '加入').click();
  await expect(shown(page, /查不到這本書/).first()).toBeVisible();
  await page.getByPlaceholder('書名', { exact: true }).first().fill('混搭條碼書');
  await button(page, '🐛 小明').click();
  await button(page, '打卡（2 本）').click();
  await expect(shown(page, '已幫小明、小美記上 2 本大人唸，新書也加進全家書架了。').first()).toBeVisible();

  await tab(page, '書架');
  await expect(shown(page, '掃描的書').first()).toBeVisible();
  await expect(shown(page, '一起的書').first()).toBeVisible();
  await expect(shown(page, '混搭條碼書').first()).toBeVisible();
  await button(page, '清單').click();
  await expect(shown(page, /小美 1 次 · 小明 1 次|小明 1 次 · 小美 1 次/).first()).toBeVisible();
});

test('a barcode that is not found can be given a shelf book, and the next scan finds that book', async ({ page }) => {
  await addChild(page, '小明');
  await tab(page, '書架');
  await button(page, '＋ 新增書籍').click();
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('寒冬的書');
  await button(page, '加入').click();
  await button(page, '加入全家書架').click();

  await tab(page, '打卡');
  await expect(shown(page, '掃描／輸入打卡').first()).toBeVisible();
  // A made-up ISBN: lookups are cut off, so it is not found.
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('9786660000017');
  await button(page, '加入').click();
  await expect(shown(page, /查不到這本書/).first()).toBeVisible();
  await page.getByPlaceholder('書名', { exact: true }).filter({ visible: true }).first().fill('寒冬');
  await page.getByLabel('選「寒冬的書」').first().click();
  await expect(shown(page, '已在全家書架上').first()).toBeVisible();
  await button(page, '打卡').click();
  await expect(shown(page, '已幫小明記上「寒冬的書」自己看 1 次。').first()).toBeVisible();

  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('978-666-000-001-7');
  await button(page, '加入').click();
  await expect(shown(page, '寒冬的書').first()).toBeVisible();
  await expect(shown(page, '已在全家書架上').first()).toBeVisible();
});

test('a Japanese magazine barcode (no ISBN) is checked in by hand, and found again the next time', async ({ page }) => {
  await addChild(page, '小明');
  await tab(page, '打卡');
  // A made-up 491 magazine code with a valid check digit.
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('4910123450650');
  await button(page, '加入').click();
  await expect(shown(page, /這是雜誌或商品條碼/).first()).toBeVisible();
  await page.getByPlaceholder('書名', { exact: true }).first().fill('くまのえほん');
  await button(page, '打卡').click();
  await expect(shown(page, /已幫小明記上「くまのえほん」/).first()).toBeVisible();

  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('4910123450650');
  await button(page, '加入').click();
  await expect(shown(page, '已在全家書架上').first()).toBeVisible();
  await expect(shown(page, 'くまのえほん').first()).toBeVisible();
});

test('check-in without a barcode: typing the title of a book on the shelf logs it, not a second copy', async ({ page }) => {
  await addChild(page, '小明');
  await tab(page, '打卡');
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('手寫的書');
  await button(page, '加入').click();
  await button(page, '打卡').click();
  await expect(shown(page, '已幫小明記上「手寫的書」自己看 1 次，也加進全家書架了。').first()).toBeVisible();

  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('手寫的書');
  await button(page, '加入').click();
  await button(page, '打卡').click();
  await expect(shown(page, '已幫小明記上「手寫的書」自己看 1 次。').first()).toBeVisible();
  await expect(shown(page, '今天 2 次 · 共 2 次').first()).toBeVisible();
});

test('check in for yesterday, then fix and delete the record', async ({ page }) => {
  await addChild(page, '小明');
  await addChild(page, '小美');
  await tab(page, '打卡');
  await button(page, '‹ 前一天').click();
  await expect(shown(page, '昨天').first()).toBeVisible();
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('昨天的書');
  await button(page, '加入').click();
  await button(page, '打卡').click();
  await expect(shown(page, '已幫小明記上昨天「昨天的書」自己看 1 次，也加進全家書架了。').first()).toBeVisible();
  await expect(shown(page, '這天 1 次 · 共 1 次').first()).toBeVisible();

  await page.getByText(/點一下修改/).filter({ visible: true }).first().click();
  await expect(shown(page, '修改打卡紀錄').first()).toBeVisible();
  await shown(page, '🐛 小美').last().click();
  await shown(page, '＋').last().click();
  await shown(page, '儲存').last().click();
  // The read now belongs to 小美, with the count fixed to 2.
  // Switch child via 誰讀的？ (top ChildSwitcher was removed from CheckinScreen).
  await button(page, '🐛 小美').click();
  await button(page, '🐛 小明').click();
  await expect(shown(page, '自己看 · 2 次').first()).toBeVisible();

  await page.getByText(/點一下修改/).filter({ visible: true }).first().click();
  await shown(page, '刪除這筆').last().click();
  await expect(page.getByText(/點一下修改/).filter({ visible: true })).toHaveCount(0);
});

test('a child can be given their own page colour', async ({ page }) => {
  await addChild(page, '小明');
  await button(page, '編輯').click();
  await page.getByLabel('紫色').click();
  await button(page, '儲存').click();
  // Switch tabs in the page: a reload right after saving could race the database write.
  await tab(page, '打卡');
  await expect(shown(page, '今日打卡').first()).toBeVisible();
  const backgrounds = await page.evaluate(() =>
    [...document.querySelectorAll('div')].map((d) => getComputedStyle(d).backgroundColor),
  );
  // Airy pastel purple (#F7F4FC).
  expect(backgrounds).toContain('rgb(247, 244, 252)');
});

test('check-in lists only the picked child\'s books, and the day\'s records follow the date control', async ({ page }) => {
  await addChild(page, '小明');
  await addChild(page, '小美');
  await tab(page, '打卡');
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('哥哥的書');
  await button(page, '加入').click();
  await button(page, '打卡').click();
  await expect(shown(page, '小明最近讀的書').first()).toBeVisible();
  await expect(shown(page, '今天的紀錄').first()).toBeVisible();
  await expect(shown(page, '點一下修改')).toHaveCount(1);

  // 小美 hasn't read it, so it isn't in her list even though it's on the family shelf.
  await button(page, '🐛 小美').click();
  await button(page, '🐛 小明').click();
  await expect(shown(page, '小美這天還沒有紀錄。可以用上面的「‹ 前一天」「後一天 ›」或「📅 選日期」看別天。').first()).toBeVisible();
  await expect(shown(page, '哥哥的書')).toHaveCount(0);

  await button(page, '🐛 小明').click();
  await button(page, '🐛 小美').click();
  await button(page, '‹ 前一天').click();
  await expect(shown(page, '昨天的紀錄').first()).toBeVisible();
  await expect(shown(page, '點一下修改')).toHaveCount(0);
});

test('the bookshelf is one family shelf: a book added once is there for every child', async ({ page }) => {
  await addChild(page, '小明');
  await addChild(page, '小美');
  await tab(page, '書架');
  await expect(shown(page, '全家的書架').first()).toBeVisible();
  await button(page, '＋ 新增書籍').click();
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('大家的書');
  await button(page, '加入').click();
  await button(page, '加入全家書架').click();
  await button(page, '收起').click();
  await button(page, '清單').click();
  await expect(shown(page, /還沒有人讀過/).first()).toBeVisible();
  await expect(shown(page, '篩選 ≡').first()).toBeVisible();

  // Either child can check it in straight away: typing part of the title finds it on the family shelf.
  await tab(page, '打卡');
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('大家');
  await page.getByLabel('選「大家的書」').first().click();
  await expect(shown(page, '已在全家書架上').first()).toBeVisible();
  await button(page, '🐛 小美').click();
  await button(page, '🐛 小明').click();
  await button(page, '打卡').click();
  await expect(shown(page, '已幫小美記上「大家的書」自己看 1 次。').first()).toBeVisible();
  await tab(page, '書架');
  await expect(shown(page, /小美 1 次/).first()).toBeVisible();

  // From the book page, add a read for the other child on another day.
  await shown(page, '大家的書').first().click();
  await expect(shown(page, '小明還沒有閱讀紀錄，可以在下面幫小明記一筆').first()).toBeVisible();
  await button(page, '🐛 小明').click();
  await button(page, '‹ 前一天').click();
  await button(page, '大人唸').click();
  await button(page, '+1 次').click();
  await expect(shown(page, '小明昨天讀了 1 次 · 一共 1 次').first()).toBeVisible();
  await expect(shown(page, /小明 · 大人唸 · 1 次/).first()).toBeVisible();
  await button(page, '關閉').click();
  await expect(shown(page, /小明 1 次/).first()).toBeVisible();

  // Or pick the day from the calendar: the 15th of last month.
  await shown(page, '大家的書').first().click();
  await button(page, '📅 選日期').click();
  await button(page, '‹').click();
  const last = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15);
  await page.getByLabel(`選 ${last.getMonth() + 1} 月 15 日`).first().click();
  await button(page, '+1 次').click();
  await expect(shown(page, new RegExp(`小明.*${last.getMonth() + 1} 月 15 日.*讀了 1 次 · 一共 2 次`)).first()).toBeVisible();

  // The title can be fixed from the book page, and the shelf shows the new one.
  await button(page, '改書名').click();
  await page.getByPlaceholder('書名', { exact: true }).fill('大家的新書');
  await button(page, '儲存').click();
  await expect(shown(page, '大家的新書').first()).toBeVisible();
  await button(page, '關閉').click();
  await expect(shown(page, '大家的新書').first()).toBeVisible();
  await expect(shown(page, '大家的書')).toHaveCount(0);
});

test('many books at once: unified 新增書籍 adds barcodes and titles to the shelf and checks in', async ({ page }) => {
  await addChild(page, '小明');
  await addChild(page, '小美');
  await tab(page, '書架');
  await button(page, '＋ 新增書籍').click();
  const input = page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first();
  await input.fill('9786660000000');
  await button(page, '加入').click();
  await page.getByPlaceholder('書名', { exact: true }).fill('書架上的書');
  await button(page, '加入全家書架').click();

  // Add multiple barcodes at once in the same unified panel.
  for (const c of ['9786660000000', '9786660000017', '9786660000024', '9786660000017']) {
    await input.fill(c);
    await button(page, '加入').click();
  }
  await expect(shown(page, '待加入 3 本').first()).toBeVisible();
  await expect(shown(page, '已在全家書架上').first()).toBeVisible();
  await expect(shown(page, '查不到，請輸入書名，也可以拍封面（條碼 9786660000017）').first()).toBeVisible();
  // Lookups are cut off, so the two new barcodes need titles (newest scan first); one is left blank and is skipped.
  await page.getByPlaceholder('書名', { exact: true }).filter({ visible: true }).nth(1).fill('新來的書');
  await expect(button(page, '加入全家書架（2 本）')).toBeVisible();
  await page.getByText(/小美$/).filter({ visible: true }).last().click();
  await button(page, '大人唸').click();
  await button(page, '幫小美打卡 2 本').click();
  await expect(shown(page, '已幫小美記上 2 本大人唸，新書也加進全家書架了。1 本沒有書名，沒有加入。').first()).toBeVisible();

  await button(page, '收起').click();
  await button(page, '清單').click();
  await expect(shown(page, '新來的書').first()).toBeVisible();
  await expect(shown(page, /小美 1 次/).first()).toBeVisible();

  // Next time the same barcode is found; an unknown one can be matched to a shelf book by title.
  await button(page, '＋ 新增書籍').click();
  for (const c of ['9786660000017', '9786660000031']) {
    await input.fill(c);
    await button(page, '加入').click();
  }
  await expect(shown(page, '新來的書').first()).toBeVisible();
  await expect(button(page, '拍封面')).toBeVisible();
  await page.getByPlaceholder('書名', { exact: true }).filter({ visible: true }).first().fill('書架上');
  await page.getByLabel('選「書架上的書」').first().click();
  await expect(shown(page, '已在全家書架上')).toHaveCount(2);
  await button(page, '只加進書架').click();
  await button(page, '加入全家書架（2 本）').click();
  await input.fill('9786660000031');
  await button(page, '加入').click();
  await expect(shown(page, '書架上的書').first()).toBeVisible();
  await expect(shown(page, '已在全家書架上').first()).toBeVisible();
});

test('bookshelf search: typing shows an x button that clears the query in one tap', async ({ page }) => {
  await addChild(page, '小明');
  await tab(page, '書架');
  await button(page, '＋ 新增書籍').click();
  const input = page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first();
  for (const title of ['第一本書', '第二本書', '第三本書', '第四本書', '第五本書', '恐龍大冒險']) {
    await input.fill(title);
    await button(page, '加入').click();
  }
  await button(page, '加入全家書架（6 本）').click();
  await button(page, '收起').click();

  const search = page.getByPlaceholder('搜尋書名或作者').filter({ visible: true }).first();
  await expect(search).toBeVisible();
  await expect(page.getByLabel('清除搜尋').filter({ visible: true })).toHaveCount(0);

  await search.fill('恐龍');
  await expect(shown(page, '在全部 6 本書裡找到 1 本').first()).toBeVisible();
  const clear = page.getByLabel('清除搜尋').filter({ visible: true }).first();
  await expect(clear).toBeVisible();
  await clear.click();

  await expect(search).toHaveValue('');
  await expect(page.getByLabel('清除搜尋').filter({ visible: true })).toHaveCount(0);
  await expect(shown(page, '在全部 6 本書裡找到 1 本')).toHaveCount(0);
});

test('history page has one row with each child and 全家 directly', async ({ page }) => {
  await addChild(page, '心譯');
  await addChild(page, '瀚瀚');
  await tab(page, '打卡');
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('心譯的書');
  await button(page, '加入').click();
  await button(page, '打卡').click();

  await button(page, '🐛 瀚瀚').click();
  await button(page, '🐛 心譯').click();
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('瀚瀚的書');
  await button(page, '加入').click();
  await button(page, '打卡').click();

  await tab(page, '紀錄');
  await expect(shown(page, /^只看/)).toHaveCount(0);
  await expect(button(page, '心譯')).toBeVisible();
  await expect(button(page, '瀚瀚')).toBeVisible();
  await expect(button(page, '全家')).toBeVisible();

  // Currently showing 瀚瀚 only.
  await expect(shown(page, '瀚瀚的書').first()).toBeVisible();
  await expect(shown(page, '心譯的書')).toHaveCount(0);

  // Switch straight to 心譯.
  await button(page, '心譯').click();
  await expect(shown(page, '心譯的書').first()).toBeVisible();
  await expect(shown(page, '瀚瀚的書')).toHaveCount(0);

  // Switch straight to 全家.
  await button(page, '全家').click();
  await expect(shown(page, '心譯的書').first()).toBeVisible();
  await expect(shown(page, '瀚瀚的書').first()).toBeVisible();
});

test('topics and series: 10 default topics with hints, multi-select short names, custom/edited tags, and filter sheet', async ({
  page,
}) => {
  await addChild(page, '小明');
  await tab(page, '書架');
  await button(page, '＋ 新增書籍').click();
  const input = page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first();
  await input.fill('生氣王子');
  await button(page, '加入').click();
  await button(page, '補充資訊').click();

  // All 10 default topic short names are available; series goes into its own field with optional volume.
  for (const name of ['情緒', '民主', '數學', '科普自然', '生活習慣', '幽默冒險', '品格成長', '歷史文化', '藝術美感', '語文認知']) {
    await expect(button(page, name)).toBeVisible();
  }
  await page.getByPlaceholder('系列套書（選填，例如：神奇樹屋）').filter({ visible: true }).first().fill('賴馬繪本');
  await page.getByPlaceholder('集數', { exact: true }).filter({ visible: true }).first().fill('2');
  await button(page, '參考說明').click();
  await expect(shown(page, '情緒覺察、自信、害怕、同理心、人際與友誼').first()).toBeVisible();
  // Select two tags while viewing reference hints; only short names are stored on the book.
  await button(page, '情緒').click();
  await button(page, '品格成長').click();
  await button(page, '收起說明').click();
  await button(page, '加入全家書架').click();

  // Add a second book in a different series & topic.
  await input.fill('屁屁偵探1');
  await button(page, '加入').click();
  await button(page, '補充資訊').click();
  await page.getByPlaceholder('系列套書（選填，例如：神奇樹屋）').filter({ visible: true }).first().fill('屁屁偵探');
  await button(page, '幽默冒險').click();
  await button(page, '加入全家書架').click();
  await button(page, '收起').click();

  // List view shows series with volume and short topic badges (NOT hint descriptions).
  await button(page, '清單').click();
  await expect(shown(page, '系列：賴馬繪本 第2集').first()).toBeVisible();
  await expect(shown(page, '情緒').first()).toBeVisible();
  await expect(shown(page, '品格成長').first()).toBeVisible();
  await expect(shown(page, '情緒覺察、自信、害怕、同理心、人際與友誼')).toHaveCount(0);

  // Filter bookshelf via the 篩選 ≡ bottom sheet by topic and by series.
  await button(page, '篩選 ≡').click();
  await expect(shown(page, '篩選書籍').first()).toBeVisible();
  await shown(page, '情緒').last().click();
  await expect(shown(page, '顯示結果（1 本）').first()).toBeVisible();
  await button(page, '顯示結果（1 本）').click();
  await expect(shown(page, '篩選 (1)').first()).toBeVisible();
  await expect(shown(page, '情緒 ×').first()).toBeVisible();
  await expect(shown(page, '生氣王子').first()).toBeVisible();
  await expect(shown(page, '屁屁偵探1')).toHaveCount(0);
  await button(page, '情緒 ×').click();
  await expect(shown(page, '篩選 ≡').first()).toBeVisible();

  await button(page, '篩選 ≡').click();
  await button(page, '屁屁偵探（1）').click();
  await button(page, '顯示結果（1 本）').click();
  await expect(shown(page, '屁屁偵探1').first()).toBeVisible();
  await expect(shown(page, '生氣王子')).toHaveCount(0);
  await button(page, '系列：屁屁偵探 ×').click();

  // Open 主題標籤 manager to add a custom topic and edit an existing one.
  await button(page, '主題標籤').click();
  await expect(shown(page, '新增主題標籤').first()).toBeVisible();
  await page.getByPlaceholder('新標籤名稱（簡短詞，例如：音樂律動）').fill('睡前晚安');
  await page.getByPlaceholder('參考說明（選填，選標籤時顯示）').fill('舒緩、入睡故事');
  await button(page, '新增標籤').click();
  await expect(shown(page, '睡前晚安').first()).toBeVisible();
  await expect(shown(page, '舒緩、入睡故事').first()).toBeVisible();

  // Rename 情緒 -> 情緒覺察 and confirm the existing book updates.
  await button(page, '編輯').click();
  await page.getByPlaceholder('標籤名稱', { exact: true }).fill('情緒覺察');
  await button(page, '儲存標籤').click();
  await expect(shown(page, '情緒覺察').first()).toBeVisible();
  await button(page, '關閉').click();
  await expect(shown(page, '情緒覺察').first()).toBeVisible();

  // Open BookDetail to tag with the new custom topic, edit series, and tap topic badge to jump back filtered.
  await shown(page, '生氣王子').first().click();
  await expect(shown(page, '書籍分類與狀態').first()).toBeVisible();
  await button(page, '睡前晚安').click();
  await expect(shown(page, '睡前晚安：舒緩、入睡故事').first()).toBeVisible();
  await page.getByPlaceholder('系列套書（選填，例如：神奇樹屋）').filter({ visible: true }).first().fill('情緒繪本套書');
  await button(page, '儲存系列').click();
  await expect(shown(page, '系列：情緒繪本套書 第2集').first()).toBeVisible();
  // Tapping the series badge inside BookDetail jumps straight back to the shelf filtered by that series.
  await page.getByLabel('篩選系列「情緒繪本套書」').first().click();
  await expect(shown(page, '系列：情緒繪本套書 ×').first()).toBeVisible();
  await expect(shown(page, '生氣王子').first()).toBeVisible();
  await expect(shown(page, '屁屁偵探1')).toHaveCount(0);

  // Reload and verify custom tag, renamed tag, and updated series+volume all persisted.
  await page.reload();
  await tab(page, '書架');
  await button(page, '清單').click();
  await expect(shown(page, '系列：情緒繪本套書 第2集').first()).toBeVisible();
  await expect(shown(page, '睡前晚安').first()).toBeVisible();
  await expect(shown(page, '情緒覺察').first()).toBeVisible();
});

test('holding status, batch edit, library cover badge, monthly language stats, and auto-classifier', async ({ page }) => {
  await addChild(page, '小明');
  await tab(page, '書架');

  // Add a library book (one tap to 圖書館借閱中) with English language and series volume 2.
  await button(page, '＋ 新增書籍').click();
  await button(page, '圖書館借閱中').click();
  const input = page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first();
  await input.fill('Magic Tree House 2');
  await button(page, '加入').click();
  await button(page, '補充資訊').click();
  await button(page, '英文').click();
  await button(page, '雙語書').click();
  await page.getByPlaceholder('系列套書（選填，例如：神奇樹屋）').filter({ visible: true }).first().fill('神奇樹屋');
  await page.getByPlaceholder('集數', { exact: true }).filter({ visible: true }).first().fill('2');
  await button(page, '加入全家書架').click();

  // Add an owned book in the same series with volume 1 (default 在家（買的） + 中文).
  await button(page, '在家（買的）').click();
  await input.fill('神奇樹屋 1');
  await button(page, '加入').click();
  await button(page, '補充資訊').click();
  await page.getByPlaceholder('系列套書（選填，例如：神奇樹屋）').filter({ visible: true }).first().fill('神奇樹屋');
  await page.getByPlaceholder('集數', { exact: true }).filter({ visible: true }).first().fill('1');
  await button(page, '加入全家書架').click();

  // Add an unassigned-language Japanese book to test the one-time auto-classifier later.
  await input.fill('おふねにのって');
  await button(page, '加入').click();
  await button(page, '補充資訊').click();
  await button(page, '未分類').click();
  await button(page, '加入全家書架').click();
  await button(page, '收起').click();

  // Cover displays the minimal library corner badge for the borrowed book.
  await expect(page.getByLabel('圖書館借閱中').filter({ visible: true })).toHaveCount(1);

  // Filter by series -> sorts volume 1 before volume 2.
  await button(page, '清單').click();
  await button(page, '篩選 ≡').click();
  await button(page, '神奇樹屋（2）').click();
  await button(page, '顯示結果（2 本）').click();
  const titles = await page.getByText(/^(神奇樹屋 1|Magic Tree House 2)$/).filter({ visible: true }).allTextContents();
  expect([...new Set(titles)]).toEqual(['神奇樹屋 1', 'Magic Tree House 2']);
  await button(page, '系列：神奇樹屋 ×').click();

  // Mark the library book as 已離家 via BookDetail -> excluded when 只看目前在手邊 is enabled.
  await shown(page, 'Magic Tree House 2').first().click();
  await button(page, '標記為已離家').click();
  await button(page, '關閉').click();

  await button(page, '篩選 ≡').click();
  await shown(page, '只看目前在手邊').first().click();
  await button(page, '顯示結果（2 本）').click();
  await expect(shown(page, '目前在手邊 ×').first()).toBeVisible();
  await expect(shown(page, 'Magic Tree House 2')).toHaveCount(0);
  await button(page, '目前在手邊 ×').click();

  // Batch edit in List view: select two books and mark them as 圖書館借閱中.
  await button(page, '批量編輯').click();
  await shown(page, '神奇樹屋 1').first().click();
  await shown(page, 'おふねにのって').first().click();
  await expect(shown(page, '已選 2 本').first()).toBeVisible();
  await button(page, '圖書館借閱中').click();
  await expect(shown(page, '已將 2 本書改為「圖書館借閱中」。').first()).toBeVisible();
  await button(page, '完成批量').click();

  // Check in reads across languages so monthly language stats can be verified.
  await tab(page, '打卡');
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('神奇樹屋 1');
  await button(page, '加入').click();
  await button(page, '＋').click(); // 2 reads of zh book
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('Magic Tree House 2');
  await button(page, '加入').click(); // 1 read of en book
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('おふねにのって');
  await button(page, '加入').click(); // 1 read of unassigned book
  await button(page, '打卡（3 本）').click();
  // Post-checkin gentle prompt appears because topics / language are incomplete.
  await expect(shown(page, '順手補分類').first()).toBeVisible();

  // Open 紀錄 tab -> Monthly Language Stats + one-time auto-classifier.
  await tab(page, '紀錄');
  await expect(shown(page, '每月語言比例').first()).toBeVisible();
  // By reads: 4 reads total (zh=2 -> 50%, en=1 -> 25%, unassigned=1 -> 25%).
  await expect(shown(page, '共 4 次').first()).toBeVisible();
  await expect(shown(page, '50%').first()).toBeVisible();
  await expect(shown(page, '25%')).toHaveCount(2);

  // Switch metric to 依不重複書本數: 3 unique books (zh=1, en=1, unassigned=1).
  await button(page, '依不重複書本數').click();
  await expect(shown(page, '共 3 本').first()).toBeVisible();

  // Run one-time auto-classifier -> converts おふねにのって from 未分類 to 日文 without overwriting others.
  await button(page, '依書名自動初分語言').click();
  await expect(shown(page, /已完成自動初分 1 本（日文 1 本）/).first()).toBeVisible();
  await expect(shown(page, '日文').first()).toBeVisible();
  await expect(shown(page, '未分類')).toHaveCount(0);
});

test('ratings, avoid status, clickable author read-list, and TPML library borrow/return organizer', async ({ page }) => {
  await addChild(page, '心譯');
  await addChild(page, '瀚瀚');

  // Check-in page no longer has the old 寫一句心得 card.
  await tab(page, '打卡');
  await expect(shown(page, '寫一句心得')).toHaveCount(0);

  // Compute reference dates matching today's loanCutoffs so the test works on any calendar day.
  const today = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const shift = (days: number) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
    return fmt(d);
  };
  const daysToFri = (5 - today.getDay() + 7) % 7;
  const thisFriday = shift(daysToFri);
  const nextFriday = shift(daysToFri + 7);
  const nextWeekDue = shift(daysToFri + 3);

  // Add 4 books with multi-author and TPML due dates on the bookshelf.
  await tab(page, '書架');
  await button(page, '＋ 新增書籍').click();
  await button(page, '圖書館借閱中').click();
  const input = page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first();
  const dueInput = page.getByPlaceholder('北市圖到期日（選填，YYYY-MM-DD）').filter({ visible: true }).first();

  // 1) This week due (will stay unread)
  await dueInput.fill(thisFriday);
  await input.fill('Winnie in Winter');
  await button(page, '加入').click();
  await button(page, '補充資訊').click();
  await page.getByPlaceholder('作者', { exact: true }).filter({ visible: true }).first().fill('Valerie Thomas, Korky Paul');
  await button(page, '加入全家書架').click();

  // 2) This week due (will be read & rated ❤️ 超愛)
  await dueInput.fill(thisFriday);
  await input.fill('Winnie Flies Again');
  await button(page, '加入').click();
  await button(page, '補充資訊').click();
  await page.getByPlaceholder('作者', { exact: true }).filter({ visible: true }).first().fill('Valerie Thomas, Korky Paul');
  await button(page, '加入全家書架').click();

  // 3) Next week due (unread)
  await dueInput.fill(nextWeekDue);
  await input.fill('下週未讀繪本');
  await button(page, '加入').click();
  await button(page, '加入全家書架').click();

  // 4) Next week due (will be read -> auto-collapsed in section 3)
  await dueInput.fill(nextFriday);
  await input.fill('下週已讀繪本');
  await button(page, '加入').click();
  await button(page, '加入全家書架').click();
  await button(page, '收起').click();

  // Check in reads:
  // - 下週未讀繪本 read by 心譯 only -> still counts as unread (瀚瀚未讀)!
  // - Winnie Flies Again & 下週已讀繪本 read by BOTH 心譯 and 瀚瀚 -> count as read!
  await tab(page, '打卡');
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('下週未讀繪本');
  await button(page, '加入').click();
  await button(page, '打卡').click();

  await button(page, '🐛 瀚瀚').click();
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('Winnie Flies Again');
  await button(page, '加入').click();
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('下週已讀繪本');
  await button(page, '加入').click();
  await button(page, '打卡（2 本）').click();

  // Open BookDetail for Winnie Flies Again: quick rating, avoid status, clickable authors, and loan controls.
  await tab(page, '書架');
  await button(page, '清單').click();
  await shown(page, 'Winnie Flies Again').first().click();

  // Quick ratings: default 普通, tap ❤️ 超愛 for 心譯.
  await expect(shown(page, '快速評分').first()).toBeVisible();
  await shown(page, '❤️ 超愛').first().click();

  // Clickable split authors: Valerie Thomas & Korky Paul are separate links.
  await expect(page.getByLabel('查看作者「Valerie Thomas」的已讀清單')).toBeVisible();
  await expect(page.getByLabel('查看作者「Korky Paul」的已讀清單')).toBeVisible();
  await page.getByLabel('查看作者「Valerie Thomas」的已讀清單').click();
  const authorList = page.getByTestId('author-read-list');
  await expect(authorList.getByText('已讀清單（共 1 本，依書名排序）', { exact: true })).toBeVisible();
  await expect(authorList.getByText('Winnie Flies Again', { exact: true })).toBeVisible();
  await expect(authorList.getByText('Winnie in Winter', { exact: true })).toHaveCount(0);
  await button(page, '關閉清單').click();

  // Avoid status: expand 避雷設定, pick 太早，之後再看, save reason, then switch back to 讀完了.
  await button(page, '避雷').click();
  await expect(shown(page, '避雷設定').first()).toBeVisible();
  await button(page, '太早，之後再看').click();
  await page.getByPlaceholder('原因（選填，一句話，例如：字太多）').fill('字太多');
  await button(page, '儲存原因').click();
  await button(page, '讀完了').click();
  await expect(shown(page, '避雷設定')).toHaveCount(0);
  await button(page, '關閉').click();

  // Open new 借還 tab -> verify clean dateless headers, Option A unread badges, ❤️ highlight, renew +30d, return, and collapsed read section.
  await tab(page, '借還');
  await expect(shown(page, '圖書館借還書整理').first()).toBeVisible();
  await expect(shown(page, '1. 本週必還 — 未讀').first()).toBeVisible();
  await expect(shown(page, '2. 本週必還 — 已讀').first()).toBeVisible();
  await expect(shown(page, '3. 下週到期 — 未讀').first()).toBeVisible();
  await expect(shown(page, 'Winnie in Winter').first()).toBeVisible();
  await expect(shown(page, '都未讀').first()).toBeVisible();
  await expect(shown(page, '❤️ Winnie Flies Again').first()).toBeVisible();
  await expect(shown(page, '❤️ 心譯超愛 · 值得追同系列或同作者').first()).toBeVisible();
  await expect(shown(page, '下週未讀繪本').first()).toBeVisible();
  await expect(shown(page, '瀚瀚未讀').first()).toBeVisible();
  // Next-week read book is auto-collapsed by default.
  await expect(shown(page, '下週已讀繪本')).toHaveCount(0);
  await button(page, '已讀自動折疊（1 本）').click();
  await expect(shown(page, '下週已讀繪本').first()).toBeVisible();

  // Renew Winnie in Winter (+30 days) -> moves out of Section 1 into 之後到期.
  await button(page, '續借 (+30天)').click();
  await expect(shown(page, '本週沒有未讀的到期書。').first()).toBeVisible();
  await expect(shown(page, '之後到期（1 本）').first()).toBeVisible();

  // Return Winnie Flies Again -> clears dueDate and removes it from Section 2.
  await button(page, '已歸還').click();
  await expect(shown(page, '本週沒有已讀待還的書。').first()).toBeVisible();

  // Adjust both base date and cutoffs: pushing 第 1 切點 forward 3 days pulls 下週未讀繪本 into Section 1.
  await button(page, '調整基準日與切點').click();
  const basePicker = page.getByTestId('base-date-picker');
  const firstCutoffPicker = page.getByTestId('first-cutoff-picker');
  const secondCutoffPicker = page.getByTestId('second-cutoff-picker');
  await expect(basePicker).toBeVisible();
  await expect(firstCutoffPicker).toBeVisible();
  await expect(secondCutoffPicker).toBeVisible();

  // Adjust base date forward 1 day and back to today.
  await basePicker.getByText('後一天 ›', { exact: true }).click();
  await expect(basePicker.getByText('回到今天', { exact: true })).toBeVisible();
  await basePicker.getByText('回到今天', { exact: true }).click();

  // Push first cutoff forward 3 days -> 下週未讀繪本 (due thisFriday + 3) moves into Section 1!
  for (let i = 0; i < 3; i++) {
    await firstCutoffPicker.getByText('後一天 ›', { exact: true }).click();
  }
  await expect(page.getByText('（自訂）').filter({ visible: true }).first()).toBeVisible();
  await expect(button(page, '恢復預設週五切點')).toBeVisible();
  // Section 1 now contains 下週未讀繪本, so Section 1's 續借 (+30天) button is visible again!
  await expect(button(page, '續借 (+30天)')).toBeVisible();

  // Adjust second cutoff forward 1 day, then reset cutoffs back to default Friday cutoffs.
  await secondCutoffPicker.getByText('後一天 ›', { exact: true }).click();
  await button(page, '恢復預設週五切點').click();
  await expect(shown(page, '本週沒有未讀的到期書。').first()).toBeVisible();
});

test('export and batch-update existing books via CSV and JSON without losing reads', async ({ page }, testInfo) => {
  await addChild(page, '心譯');
  await tab(page, '書架');
  await button(page, '＋ 新增書籍').click();
  await page.getByPlaceholder('ISBN、條碼或書名').filter({ visible: true }).first().fill('批次修改測試書');
  await button(page, '加入').click();
  await button(page, '加入全家書架').click();
  await button(page, '收起').click();

  // Export catalog CSV from 紀錄 tab, modify holdingStatus/librarySource/dueDate, and re-import.
  await tab(page, '紀錄');
  const dlCsv = page.waitForEvent('download');
  await button(page, '匯出書目 CSV').click();
  const csvPath = await (await dlCsv).path();
  const rawCsv = readFileSync(csvPath, 'utf-8');
  const lines = rawCsv.trim().split(/\r?\n/);
  expect(lines.length).toBe(2);
  const id = lines[1].split(',')[0];
  const editedCsvPath = testInfo.outputPath('edited-catalog.csv');
  writeFileSync(
    editedCsvPath,
    `id,holdingStatus,librarySource,dueDate,language\n${id},library,tpml,2027/1/15,en\n`,
    'utf-8',
  );

  const chooserCsv = page.waitForEvent('filechooser');
  await button(page, '匯入更新（CSV / JSON）').click();
  await (await chooserCsv).setFiles(editedCsvPath);
  await expect(button(page, '確認更新（1 本）')).toBeVisible();
  await button(page, '確認更新（1 本）').click();

  // Verify the updated book now appears in 借還 tab as an active TPML loan!
  await tab(page, '借還');
  await expect(page.getByText('北市圖借閱中 1 本').filter({ visible: true }).first()).toBeVisible();

  // Export JSON, mark as owned/returned, and re-import via JSON.
  await tab(page, '紀錄');
  const dlJson = page.waitForEvent('download');
  await button(page, '匯出書目 JSON').click();
  const jsonPath = await (await dlJson).path();
  const parsed = JSON.parse(readFileSync(jsonPath, 'utf-8'));
  parsed.books[0].holdingStatus = 'owned';
  parsed.books[0].library = { source: 'owned', dueDate: null };
  const editedJsonPath = testInfo.outputPath('edited-catalog.json');
  writeFileSync(editedJsonPath, JSON.stringify(parsed), 'utf-8');

  const chooserJson = page.waitForEvent('filechooser');
  await button(page, '匯入更新（CSV / JSON）').click();
  await (await chooserJson).setFiles(editedJsonPath);
  await expect(button(page, '確認更新（1 本）')).toBeVisible();
  await button(page, '確認更新（1 本）').click();

  await tab(page, '借還');
  await expect(page.getByText('北市圖借閱中 0 本').filter({ visible: true }).first()).toBeVisible();
});



