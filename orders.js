// orders.js — 送訂單、讀訂單、改狀態。點餐頁和廚房看板共用。
// 兩種模式：
//   正式模式：shop.js 的 orderApi 填了 Google Apps Script 網址 → 訂單存到 Google 試算表，所有裝置都看得到
//   試玩模式：orderApi 留空 → 訂單只存在「這台裝置的瀏覽器」裡，同一個瀏覽器開兩個分頁就能試
//   網址加上 ?demo（例如 index.html?demo）→ 強制試玩模式，給客戶試玩用，不會送到真的試算表
window.ORDERS = (() => {
  const forceDemo = /[?&]demo\b/.test(location.search);
  const url = forceDemo ? "" : (window.SHOP && SHOP.orderApi) || "";
  const DEMO_KEY = "1234";            // 試玩模式的廚房密碼
  const STORE = "mt-demo-orders";

  // ---------- 正式模式：Google Apps Script ----------
  // 用 text/plain 送 JSON，瀏覽器就不會先發 CORS 預檢請求（Apps Script 不支援預檢）
  async function post(body) {
    const r = await fetch(url, {method: "POST", body: JSON.stringify(body)});
    return r.json();
  }
  const remote = {
    mode: "remote",
    create: order => post({action: "create", order}),
    list: async key => (await fetch(`${url}?action=list&key=${encodeURIComponent(key)}`)).json(),
    setStatus: (key, id, status) => post({action: "status", key, id, status}),
  };

  // ---------- 試玩模式：存在瀏覽器的 localStorage ----------
  const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || "[]"); } catch (e) { return []; } };
  const save = list => { try { localStorage.setItem(STORE, JSON.stringify(list)); } catch (e) {} };
  const pad = n => String(n).padStart(2, "0");
  const demo = {
    mode: "demo",
    demoKey: DEMO_KEY,
    async create(o) {
      // 跟 Apps Script 版本一樣的規則：當天流水號、算出開始製作時間
      const list = load();
      const now = Date.now(), d = new Date(now);
      const today = pad(d.getMonth() + 1) + pad(d.getDate());
      const n = list.filter(x => x.id.startsWith(today + "-")).reduce((m, x) => Math.max(m, parseInt(x.id.split("-")[1], 10) || 0), 0) + 1;
      const id = `${today}-${String(n).padStart(3, "0")}`;
      const prep = Math.max(1, o.prep | 0);
      const pickupAt = o.mode === "外帶" ? Number(o.pickupAt) || now : now + prep * 60000;
      const startAt = o.mode === "外帶" ? pickupAt - prep * 60000 : now;
      const total = o.items.reduce((s, it) => s + it.price * it.qty, 0);
      list.push({...o, id, createdAt: now, pickupAt, startAt, prep, total, status: "待製作", updatedAt: now});
      save(list);
      return {ok: true, id, pickupAt, startAt, total};
    },
    async list(key) {
      if (key !== DEMO_KEY) return {ok: false, error: "密碼錯誤"};
      const since = Date.now() - 36 * 3600000;
      return {ok: true, now: Date.now(), orders: load().filter(o => o.createdAt >= since)};
    },
    async setStatus(key, id, status) {
      if (key !== DEMO_KEY) return {ok: false, error: "密碼錯誤"};
      const list = load(), o = list.find(x => x.id === id);
      if (!o) return {ok: false, error: "找不到這張訂單"};
      o.status = status; o.updatedAt = Date.now();
      save(list);
      return {ok: true, id, status};
    },
    clear() { save([]); },
  };

  return url ? remote : demo;
})();
