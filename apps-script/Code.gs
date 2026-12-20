/**
 * 晨桌 訂單後台（Google Apps Script）
 * 放在 Google 試算表的「擴充功能 → Apps Script」裡，部署成「網頁應用程式」。
 *
 * 它做這些事：
 *   1. 客人送出訂單 → 存成「訂單」分頁的一列，並給一個當天的流水號（例如 1220-007）
 *      同時把每一道菜寫進「品項」分頁，給統計用
 *   2. 廚房看板讀取訂單（需要密碼）
 *   3. 廚房按「開始製作／完成／已取餐」時更新狀態（需要密碼）
 *   4. 「每日統計」分頁用公式自動算出每天的單數、營業額、熱銷品項
 */

// ★ 改成你自己的廚房密碼（至少 6 碼）。廚房看板要輸入這組密碼才看得到訂單。
const KITCHEN_KEY = 'change-me-123';

const SHEET_NAME = '訂單';
const ITEM_SHEET = '品項';
const STATS_SHEET = '每日統計';
// 第 10 欄「餐點」給人看；最後一欄「餐點資料」是廚房看板讀的，請不要手動修改
const HEADERS = ['訂單編號', '建立時間', '用餐方式', '取餐時間', '建議開始', '製作分鐘', '桌號', '姓名', '電話', '餐點', '整單備註', '金額', '狀態', '更新時間', '餐點資料（系統用，請勿修改）'];
const DATA_COL = 15;
const ITEM_HEADERS = ['訂單編號', '建立時間', '品項', '數量', '單價', '小計'];
const STATUSES = ['待製作', '製作中', '完成', '已取餐', '取消'];
const TZ = 'Asia/Taipei';

// ---------- 入口 ----------
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'list') {
    if (!keyOk(p.key)) return out({ok: false, error: '密碼錯誤'});
    return out({ok: true, now: Date.now(), orders: listOrders()});
  }
  return out({ok: true, msg: '晨桌訂單後台運作中'});
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out({ok: false, error: '資料格式錯誤'}); }
  if (body.action === 'create') return out(createOrder(body.order));
  if (body.action === 'status') {
    if (!keyOk(body.key)) return out({ok: false, error: '密碼錯誤'});
    return out(setStatus(body.id, body.status));
  }
  return out({ok: false, error: '不明的動作'});
}

// ---------- 建立訂單 ----------
function createOrder(o) {
  // 基本檢查：防止亂送、太長的資料
  if (!o || !Array.isArray(o.items) || o.items.length === 0) return {ok: false, error: '訂單是空的'};
  if (o.items.length > 40) return {ok: false, error: '品項太多'};
  const mode = o.mode === '內用' ? '內用' : '外帶';
  const name = clip(o.name, 20);
  if (!name) return {ok: false, error: '請填姓名'};
  const items = o.items.map(it => ({
    name: clip(it.name, 30),
    qty: Math.min(20, Math.max(1, parseInt(it.qty, 10) || 1)),
    opts: (Array.isArray(it.opts) ? it.opts : []).slice(0, 8).map(x => clip(x, 12)),
    note: clip(it.note, 80),
    station: it.station === 'drink' ? 'drink' : 'kitchen',
    price: Math.max(0, parseInt(it.price, 10) || 0),
  }));
  const total = items.reduce((s, it) => s + it.price * it.qty, 0);
  const now = Date.now();
  const prep = Math.min(120, Math.max(1, parseInt(o.prep, 10) || 5));
  const pickupAt = mode === '外帶' ? Number(o.pickupAt) || now : now + prep * 60000;
  const startAt = mode === '外帶' ? pickupAt - prep * 60000 : now;

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);   // 同時很多人送單時排隊，避免編號重複
  try {
    const sh = sheet();
    const today = Utilities.formatDate(new Date(now), TZ, 'MMdd');
    const ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().flat() : [];
    // 今天最大的號碼 + 1（刪過單也不會重複）
    const n = ids.filter(id => String(id).indexOf(today + '-') === 0)
      .reduce((max, id) => Math.max(max, parseInt(String(id).split('-')[1], 10) || 0), 0) + 1;
    const id = today + '-' + ('00' + n).slice(-3);
    sh.appendRow([id, new Date(now), mode, new Date(pickupAt), new Date(startAt), prep,
      clip(o.table, 6), name, clip(o.phone, 20), readable(items), clip(o.note, 100), total, '待製作', new Date(now),
      JSON.stringify(items)]);
    addItemRows(id, new Date(now), items);
    return {ok: true, id: id, pickupAt: pickupAt, startAt: startAt, total: total};
  } finally {
    lock.releaseLock();
  }
}

// 每一道菜寫一列到「品項」分頁，統計熱銷品項用
function addItemRows(id, when, items) {
  const sh = itemSheet();
  const rows = items.map(it => [id, when, it.name, it.qty, it.price, it.price * it.qty]);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, ITEM_HEADERS.length).setValues(rows);
}

// 給人看的餐點文字：一道菜一行
function readable(items) {
  return items.map(it => [it.name + ' ×' + it.qty]
    .concat(it.opts.length ? [it.opts.join('、')] : [])
    .concat(it.note ? ['備註：' + it.note] : [])
    .join('｜')).join('\n');
}

// ---------- 讀取訂單（最近 36 小時） ----------
function listOrders() {
  const sh = sheet();
  if (sh.getLastRow() < 2) return [];
  const since = Date.now() - 36 * 3600000;
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues()
    .filter(r => r[0] && new Date(r[1]).getTime() >= since)
    .map(r => ({
      id: String(r[0]), createdAt: t(r[1]), mode: r[2], pickupAt: t(r[3]), startAt: t(r[4]), prep: r[5],
      table: String(r[6]), name: String(r[7]), phone: String(r[8]),
      items: parse(r[DATA_COL - 1]).length ? parse(r[DATA_COL - 1]) : parse(r[9]),   // 舊版訂單的資料在「餐點」欄
      note: String(r[10]), total: r[11], status: r[12], updatedAt: t(r[13]),
    }));
}

// ---------- 更新狀態 ----------
function setStatus(id, status) {
  if (STATUSES.indexOf(status) < 0) return {ok: false, error: '狀態不正確'};
  const sh = sheet();
  const cell = sh.getRange('A:A').createTextFinder(String(id)).matchEntireCell(true).findNext();
  if (!cell) return {ok: false, error: '找不到這張訂單'};
  sh.getRange(cell.getRow(), 13, 1, 2).setValues([[status, new Date()]]);
  return {ok: true, id: String(id), status: status};
}

// ---------- 分頁 ----------
function sheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
  }
  return sh;
}
function itemSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(ITEM_SHEET);
  if (!sh) {
    sh = ss.insertSheet(ITEM_SHEET);
    sh.getRange(1, 1, 1, ITEM_HEADERS.length).setValues([ITEM_HEADERS]);
    // 第 7 欄自動帶出這張訂單目前的狀態（取消的單不算進統計）
    sh.getRange('G1').setFormula("={\"訂單狀態\";ARRAYFORMULA(IF(A2:A=\"\",,IFERROR(VLOOKUP(A2:A,'" + SHEET_NAME + "'!A:M,13,FALSE),\"\")))}");
    sh.setFrozenRows(1);
  }
  return sh;
}

// 「每日統計」分頁：全部用公式，打開就是最新的
function buildStats() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(STATS_SHEET);
  if (sh) ss.deleteSheet(sh);
  sh = ss.insertSheet(STATS_SHEET, 0);
  const O = "'" + SHEET_NAME + "'", I = "'" + ITEM_SHEET + "'";
  const today = 'TEXT(TODAY(),"yyyy-mm-dd")';
  sh.getRange('A1').setValue('每日統計（自動計算，取消的單不算）');
  sh.getRange('A3:A6').setValues([['今日訂單數'], ['今日營業額'], ['今日客單價'], ['今日最暢銷']]);
  sh.getRange('B3').setFormula('=COUNTIFS(' + O + '!B:B,">="&TODAY(),' + O + '!B:B,"<"&TODAY()+1,' + O + '!M:M,"<>取消")');
  sh.getRange('B4').setFormula('=SUMIFS(' + O + '!L:L,' + O + '!B:B,">="&TODAY(),' + O + '!B:B,"<"&TODAY()+1,' + O + '!M:M,"<>取消")');
  sh.getRange('B5').setFormula('=IFERROR(ROUND(B4/B3),0)');
  sh.getRange('B6').setFormula('=IFERROR(INDEX(QUERY(' + I + '!A:G,"select C, sum(D) where C is not null and G <> \'取消\' and toDate(B) = date \'"&' + today + '&"\' group by C order by sum(D) desc limit 1 label C \'\', sum(D) \'\'",0),1,1),"—")');   // label 空白 = 不要表頭列
  sh.getRange('A8').setValue('每日營業額（新的在上面）');
  sh.getRange('A9').setFormula('=IFERROR(QUERY(' + O + '!A:M,"select toDate(B), count(A), sum(L), sum(L)/count(A) where A is not null and M <> \'取消\' group by toDate(B) order by toDate(B) desc label toDate(B) \'日期\', count(A) \'訂單數\', sum(L) \'營業額\', sum(L)/count(A) \'客單價\' format toDate(B) \'yyyy/mm/dd\', sum(L) \'#,##0\', sum(L)/count(A) \'#,##0\'",1),"還沒有訂單")');
  sh.getRange('F8').setValue('熱銷排行（最近 30 天）');
  sh.getRange('F9').setFormula('=IFERROR(QUERY(' + I + '!A:G,"select C, sum(D), sum(F) where C is not null and G <> \'取消\' and toDate(B) >= date \'"&TEXT(TODAY()-29,"yyyy-mm-dd")&"\' group by C order by sum(D) desc label C \'品項\', sum(D) \'份數\', sum(F) \'營業額\'",1),"還沒有資料")');
  sh.getRange('A1').setFontSize(16).setFontWeight('bold');
  sh.getRange('A8:F8').setFontWeight('bold');
  sh.getRange('A3:A6').setFontWeight('bold');
  sh.getRange('B3:B6').setFontSize(14);
  sh.getRange('B4:B5').setNumberFormat('"NT$"#,##0');
  sh.getRange('A10:A1000').setNumberFormat('yyyy/mm/dd');   // QUERY 的 format 在試算表裡不一定生效，直接設定日期格式
  sh.setColumnWidth(1, 130);
  sh.setColumnWidth(6, 180);
}

// ---------- 小工具 ----------
function keyOk(k) { return typeof k === 'string' && k.length > 0 && k === KITCHEN_KEY; }
function clip(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }
function t(v) { return v instanceof Date ? v.getTime() : Number(v) || 0; }
function parse(s) { try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function out(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

/**
 * 在 Apps Script 編輯器裡選「setup」→ 執行。可以重複執行，不會弄壞資料：
 *   - 建立或補齊「訂單」「品項」分頁
 *   - 把舊版訂單的「餐點」欄改成好讀的文字，電腦用的資料搬到最後一欄
 *   - 重建「每日統計」分頁
 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);
  const sh = sheet();
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  const fresh = !ss.getSheetByName(ITEM_SHEET);
  const items = itemSheet();
  // 舊訂單升級
  if (sh.getLastRow() > 1) {
    const n = sh.getLastRow() - 1;
    const rows = sh.getRange(2, 1, n, HEADERS.length).getValues();
    const itemRows = [];
    rows.forEach((r, i) => {
      let list = parse(r[DATA_COL - 1]);
      if (!list.length && String(r[9]).trim().charAt(0) === '[') {
        list = parse(r[9]);
        if (list.length) sh.getRange(i + 2, 10).setValue(readable(list));
        sh.getRange(i + 2, DATA_COL).setValue(JSON.stringify(list));
      }
      if (fresh && r[0]) list.forEach(it => itemRows.push([r[0], r[1], it.name, it.qty, it.price, it.price * it.qty]));
    });
    if (itemRows.length) items.getRange(2, 1, itemRows.length, ITEM_HEADERS.length).setValues(itemRows);
  }
  sh.getRange('J:J').setWrap(true);
  sh.setColumnWidth(10, 320);
  buildStats();
}
