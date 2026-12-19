/**
 * 晨桌 訂單後台（Google Apps Script）
 * 放在 Google 試算表的「擴充功能 → Apps Script」裡，部署成「網頁應用程式」。
 *
 * 它做三件事：
 *   1. 客人送出訂單 → 存成試算表的一列，並給一個當天的流水號（例如 1220-007）
 *   2. 廚房看板讀取訂單（需要密碼）
 *   3. 廚房按「開始製作／完成／已取餐」時更新狀態（需要密碼）
 */

// ★ 改成你自己的廚房密碼（至少 6 碼）。廚房看板要輸入這組密碼才看得到訂單。
const KITCHEN_KEY = 'change-me-123';

const SHEET_NAME = '訂單';
const HEADERS = ['訂單編號', '建立時間', '用餐方式', '取餐時間', '建議開始', '製作分鐘', '桌號', '姓名', '電話', '餐點', '整單備註', '金額', '狀態', '更新時間'];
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
    const n = ids.filter(id => String(id).indexOf(today + '-') === 0).length + 1;
    const id = today + '-' + ('00' + n).slice(-3);
    sh.appendRow([id, new Date(now), mode, new Date(pickupAt), new Date(startAt), prep,
      clip(o.table, 6), name, clip(o.phone, 20), JSON.stringify(items), clip(o.note, 100), total, '待製作', new Date(now)]);
    return {ok: true, id: id, pickupAt: pickupAt, startAt: startAt, total: total};
  } finally {
    lock.releaseLock();
  }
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
      table: String(r[6]), name: String(r[7]), phone: String(r[8]), items: parse(r[9]), note: String(r[10]),
      total: r[11], status: r[12], updatedAt: t(r[13]),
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

// ---------- 小工具 ----------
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
function keyOk(k) { return typeof k === 'string' && k.length > 0 && k === KITCHEN_KEY; }
function clip(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }
function t(v) { return v instanceof Date ? v.getTime() : Number(v) || 0; }
function parse(s) { try { return JSON.parse(s); } catch (e) { return []; } }
function out(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

// 在 Apps Script 編輯器裡按「執行 setup」一次，會建立「訂單」工作表並要求授權。
function setup() { sheet(); }
