// shop.js — 店家資料（兩個版本共用）。改菜單、營業時間只要改這個檔案。
window.SHOP = {
  // 分類：名稱、介紹文字、英文、代表色（菜單一覽頁用顏色區分分類）
  cats: [
    {name:"早午餐盤", en:"Brunch Plates", color:"#d9822b", desc:"一盤吃飽的西式早午餐，蛋、肉、沙拉和麵包一次滿足。"},
    {name:"甜點與麵包", en:"Sweets & Bakery", color:"#c0436b", desc:"想吃甜的、或只想輕輕吃一點的時候。"},
    {name:"飲品", en:"Drinks", color:"#2f7f8f", desc:"咖啡逐杯現磨，奶茶用錫蘭紅茶現煮。"},
  ],
  // 店家 LINE 官方帳號 ID，訂單會傳到這裡，例如 "@123abcde"。
  // 留空 "" = 示範模式：可以完整試點餐，但不會打開 LINE、不會送出到任何帳號。
  // 注意：一定要填「店家自己的」ID。隨便編一個，可能剛好是別人的真實帳號。
  line: "",
  // line 留空時，要不要顯示「LINE 預覽」按鈕（只跳出預覽畫面，不會打開 LINE）。
  // 作品展示用 true；交給真的店家時：有 LINE 就填 line，沒有就改成 false。
  linePreview: true,

  // 訂單後台網址（Google Apps Script 部署後拿到的網址，結尾是 /exec）。
  // 留空 "" = 試玩模式：訂單只存在這台裝置的瀏覽器，在同一個瀏覽器打開 kitchen.html 就看得到。
  orderApi: "https://script.google.com/macros/s/AKfycbyhO-M7B3ArEmZ1SywlYbfOFzmm2Lp-7pfSdqD6bqqfgA2G63lwU_EudQ4lIJ3WThJmiw/exec",

  // 點餐選項：每組可以單選（預設選第一個）或複選（multi）
  optionSets: {
    plate:  [{name:"調整", multi:true, choices:["蛋全熟", "醬料少", "不要洋蔥", "肉煎脆一點", "不要烤焦"]}],
    sweet:  [{name:"調整", multi:true, choices:["糖粉少", "楓糖另外放", "不要堅果"]}],
    tea:    [{name:"冰量", choices:["正常冰", "少冰", "去冰", "熱"]}, {name:"甜度", choices:["正常", "半糖", "微糖", "無糖"]}],
    coffee: [{name:"溫度", choices:["熱", "冰"]}],
    cocoa:  [{name:"甜度", choices:["正常", "半糖"]}, {name:"調整", multi:true, choices:["奶泡多一點", "換燕麥奶"]}],
    none:   [],
  },

  // 菜單：hot = 人氣、chef = 主廚推薦、veg = 蛋奶素
  //       prep = 製作分鐘數、station = 廚房(kitchen) 或飲料台(drink)、opts = 用哪一組點餐選項
  //       rank = 人氣排行名次（1、2、3…，菜單一覽頁最上面顯示；沒有就不寫）
  menu: [
    {cat:"早午餐盤", name:"培根炒蛋沙拉盤", rank:1, prep:8, station:"kitchen", opts:"plate", en:"Bacon & Eggs", desc:"厚切煎培根、黑胡椒炒蛋、田園沙拉、蘋果", price:230, hot:true, img:"bacon",
     story:"培根煎到邊緣微焦、油脂剛好逼出來，炒蛋在半熟時起鍋，最後撒上現磨黑胡椒。配一份清爽的田園沙拉，鹹香和爽口剛好平衡。"},
    {cat:"早午餐盤", name:"美式炒蛋早午餐盤", rank:4, prep:10, station:"kitchen", opts:"plate", en:"Big Breakfast", desc:"滑嫩炒蛋、煎香腸、法式吐司、柳橙", price:250, chef:true, img:"scramble",
     story:"份量最大的一盤，炒蛋、香腸、法式吐司全都有。肚子很餓、或想兩個人分著吃，點這盤就對了。"},
    {cat:"早午餐盤", name:"經典荷包蛋盤", prep:7, station:"kitchen", opts:"plate", en:"Sunny Side Up", desc:"雙荷包蛋、厚片吐司、炒時蔬與蘑菇", price:220, img:"eggs",
     story:"兩顆半熟荷包蛋，蛋黃戳開剛好沾厚片吐司。旁邊的蘆筍和蘑菇用奶油快炒，保留脆度。"},
    {cat:"早午餐盤", name:"煙燻香腸炒蛋", prep:7, station:"kitchen", opts:"plate", en:"Sausage & Scramble", desc:"三條煙燻香腸、奶油炒蛋", price:200, img:"sausage-egg",
     story:"煙燻香腸煎到表皮微脆，配上用奶油慢炒的滑嫩炒蛋。簡單，但每天都吃不膩。"},
    {cat:"早午餐盤", name:"蜜汁火腿盤", prep:9, station:"kitchen", opts:"plate", en:"Glazed Ham", desc:"厚切煎火腿、起司歐姆蛋、烤葡萄柚", price:240, img:"ham",
     story:"火腿刷上蜂蜜醬再煎，鹹中帶甜；烤過的葡萄柚微苦回甘，正好解膩。"},
    {cat:"甜點與麵包", name:"莓果法式吐司", rank:2, prep:12, station:"kitchen", opts:"sweet", en:"Berry French Toast", desc:"蛋奶液浸泡吐司、草莓、藍莓、糖粉、楓糖漿", price:210, hot:true, chef:true, veg:true, img:"frenchtoast",
     story:"吐司浸泡蛋奶液一整晚，煎到外層金黃、裡面像布丁一樣軟。鋪上滿滿草莓、藍莓，淋楓糖漿一起吃。"},
    {cat:"甜點與麵包", name:"可頌拼盤", prep:5, station:"kitchen", opts:"sweet", en:"Croissant Plate", desc:"奶油可頌、莎樂美腸、新鮮莓果", price:190, img:"croissant",
     story:"每天早上回烤的奶油可頌，外皮酥脆。搭配莎樂美腸和莓果，鹹甜都有。"},
    {cat:"甜點與麵包", name:"莓果燕麥碗", prep:6, station:"kitchen", opts:"sweet", en:"Oat Bowl", desc:"燕麥粥、杏桃乾、蔓越莓", price:160, veg:true, img:"oat",
     story:"用鮮奶慢煮的燕麥粥，放上杏桃乾和蔓越莓。想吃清淡一點的早上，這碗剛好。"},
    {cat:"甜點與麵包", name:"鮮莓杯", prep:2, station:"kitchen", opts:"none", en:"Fresh Berries", desc:"草莓、藍莓，當季新鮮水果", price:120, veg:true, img:"berries",
     story:"當天進貨的草莓和藍莓，什麼都不加。可以單點，也很適合加在任何一份早午餐旁邊。"},
    {cat:"飲品", name:"招牌奶茶", rank:3, prep:2, station:"drink", opts:"tea", en:"House Milk Tea", desc:"錫蘭紅茶加鮮奶，微甜順口", price:90, hot:true, veg:true, img:"milktea",
     story:"錫蘭紅茶現煮後加入鮮奶，茶味濃、奶味順，甜度可以調整。"},
    {cat:"飲品", name:"黑咖啡", prep:3, station:"drink", opts:"coffee", en:"Black Coffee", desc:"現磨中深焙，可續杯一次", price:100, veg:true, img:"coffee",
     story:"中深焙配方豆，堅果和可可的香氣，配早午餐不搶味。內用可以續杯一次。"},
    {cat:"飲品", name:"熱可可", prep:3, station:"drink", opts:"cocoa", en:"Hot Cocoa", desc:"比利時可可粉加鮮奶，綿密奶泡", price:110, veg:true, img:"cocoa",
     story:"比利時可可粉加熱鮮奶，打出綿密奶泡。小朋友最喜歡。"},
  ],
  hours: [
    ["星期一", "07:00 – 14:30"], ["星期二", "公休"], ["星期三", "07:00 – 14:30"],
    ["星期四", "07:00 – 14:30"], ["星期五", "07:00 – 14:30"],
    ["星期六", "07:30 – 15:30"], ["星期日", "07:30 – 15:30"],
  ],
};

// 營業時間：畫出表格、標出今天、判斷營業中（兩個版本共用；頁面上沒有營業時間表就跳過，例如廚房看板）
if (document.getElementById("hours")) {
  const $ = id => document.getElementById(id);
  const hours = SHOP.hours;
  const now = new Date();
  const today = (now.getDay() + 6) % 7;   // 星期一 = 0
  $("hours").innerHTML = hours.map((h, i) =>
    `<li class="${i === today ? 'today' : ''}"><span>${h[0]}${i === today ? '（今天）' : ''}</span><span>${h[1]}</span></li>`).join("");
  const t = hours[today][1];
  let open = false;
  if (t !== "公休") {
    const [a, b] = t.split("–").map(s => s.trim().split(":").map(Number));
    const m = now.getHours() * 60 + now.getMinutes();
    open = m >= a[0] * 60 + a[1] && m < b[0] * 60 + b[1];
  }
  $("open").textContent = open ? "營業中" : "休息中";
  $("todayline").textContent = t === "公休" ? "今天公休，明天見" : `今日營業 ${t}`;

  addEventListener("claude:export", e => e.detail.setRows("#list",
    SHOP.menu.map(m => ({分類: m.cat, 品項: m.name, 英文: m.en, 說明: m.desc, 價格: m.price}))));
}
