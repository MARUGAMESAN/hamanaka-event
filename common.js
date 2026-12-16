/* =====================================================
   トップページと定期活動ページで共通に使う部品
   （日付の書き方・CSVの読み込み・定期活動データ）
   ===================================================== */
(function () {
  "use strict";
  const CFG = window.SITE_CONFIG || {};
  const WD = ["日", "月", "火", "水", "木", "金", "土"];

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const TODAY = ymd(today);

  /* 日付の書き方はサイト全体でこれに統一：2026年11月28日（土） */
  const jp = s => { const d = typeof s === "string" ? parse(s) : s; return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  /* 期間：2026年12月31日（木）〜2027年1月2日（土） */
  const jpRange = (s, e) => e && e !== s ? `${jp(s)}〜${jp(e)}` : jp(s);

  // "2026/12/5" "2026-12-05" "2026/12/05 1:38:00" などを "2026-12-05" に
  function normDate(v) {
    const m = String(v || "").match(/(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/);
    return m ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : "";
  }
  const truthy = v => /^(true|1|yes|はい|ok|○|◯|可)$/i.test(String(v || "").trim());
  const safeUrl = v => /^https?:\/\/\S+$/i.test(String(v || "").trim()) ? String(v).trim() : "";

  // CSVパーサ（改行・カンマ・ダブルクォート入りのセルに対応）
  function parseCSV(text) {
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    const head = (rows.shift() || []).map(h => h.trim());
    return rows.filter(r => r.some(c => c.trim() !== "")).map(r => {
      const o = {}; head.forEach((h, i) => { if (h) o[h] = (r[i] || "").trim(); }); return o;
    });
  }

  // スプレッドシート（CSV）→ だめなら JSON ファイル
  async function loadRows(csvUrl, jsonPath) {
    if (csvUrl) {
      try {
        const res = await fetch(csvUrl, { cache: "no-store" });
        if (!res.ok) throw new Error(res.status);
        return parseCSV(await res.text());
      } catch (e) { console.warn(jsonPath + " を代わりに使います", e); }
    }
    const res = await fetch(jsonPath, { cache: "no-store" });
    return res.ok ? res.json() : [];
  }

  // 文字をコピーして、画面の下に短いお知らせを出す
  function toast(msg) {
    let t = document.querySelector(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200);
  }
  async function copyText(text, msg) {
    try { await navigator.clipboard.writeText(text); }
    catch (_) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    toast(msg);
  }

  /* ---------- 定期活動・サークル ---------- */
  const RCATS = {
    "スポーツ":       { label: "スポーツ",       bg: "#e1effa", fg: "#1f5f95" },
    "健康・運動":     { label: "健康・運動",     bg: "#dff4ef", fg: "#0d7a66" },
    "文化・趣味":     { label: "文化・趣味",     bg: "#ece7ff", fg: "#5a3fe0" },
    "子ども・子育て": { label: "子ども・子育て", bg: "#fff3d1", fg: "#7a5600" },
    "その他":         { label: "その他",         bg: "#eef1f3", fg: "#55626e" }
  };
  const nk = s => String(s || "").normalize("NFKC").replace(/\s+/g, "");
  const rcatOf = name => {
    const k = Object.keys(RCATS).find(c => nk(c) === nk(name));
    return k ? RCATS[k] : { label: String(name || "その他").trim() || "その他", bg: RCATS["その他"].bg, fg: RCATS["その他"].fg };
  };

  // 「火・金」「水曜」「毎日」→ [2, 5] など（0=日）
  function parseDays(v) {
    const s = nk(v);
    if (/毎日/.test(s)) return [0, 1, 2, 3, 4, 5, 6];
    const out = [];
    const d = s.replace(/曜日|平日|祝日|休日/g, "");  // 「金曜日」の「日」を日曜と読まないように
    WD.forEach((w, i) => { if (d.includes(w)) out.push(i); });
    if (/平日/.test(s)) [1, 2, 3, 4, 5].forEach(i => out.includes(i) || out.push(i));
    return out.sort();
  }
  // 「毎週」→ weekly、「第1・第3」「第2,4」→ [1,3]、「最終」→ 5（最終週）、それ以外（隔週・不定期など）→ カレンダーには出さない
  function parseFreq(v) {
    const s = nk(v);
    if (!s || /毎週|毎日/.test(s)) return { weekly: true, nth: [] };
    const nth = [];
    // 「第2・第4」「第2,4」「第1と第3」など：「第」より後ろの数字を全部拾う
    if (s.includes("第")) (s.slice(s.indexOf("第")).match(/\d/g) || []).map(Number).filter(n => n >= 1 && n <= 5).forEach(n => nth.push(n));
    if (/最終/.test(s)) nth.push(-1);
    return { weekly: false, nth };
  }

  // 主催者が月ごとに入力した活動日。「2027-01:6,13@14:00-16:00|2027-02:なし」
  // → { "2027-01": { "2027-01-06": "", "2027-01-13": "14:00〜16:00" }, "2027-02": {} }
  function parseSchedule(v) {
    const out = {};
    String(v || "").split("|").forEach(part => {
      const m = part.trim().match(/^(\d{4}-\d{2}):(.*)$/);
      if (!m) return;
      const days = out[m[1]] = {};
      m[2].split(",").forEach(t => {
        const x = t.trim().match(/^(\d{1,2})(?:@(\d{1,2}:\d{2})-(\d{1,2}:\d{2})?)?$/);
        if (x) days[`${m[1]}-${pad(x[1])}`] = x[2] ? `${x[2]}〜${x[3] || ""}` : "";
      });
    });
    return out;
  }

  // 曜日と時間の組。2つ目（曜日で時間が違う・同じ日に2回）は任意。2つ目の曜日が空なら、1つ目と同じ曜日とみなす
  function slotsOf(r) {
    const out = [{ text: r.daysText, days: parseDays(r.daysText), time: r.time }];
    if (r.days2Text || r.time2) out.push({ text: r.days2Text || r.daysText, days: parseDays(r.days2Text || r.daysText), time: r.time2 });
    return out;
  }
  // その曜日のいつもの時間（同じ日に2回あれば「10:00〜12:00、19:00〜21:00」。どの曜日でもない日は1つ目の時間）
  function usualTime(r, d) {
    const ts = r.slots.filter(s => s.time && s.days.includes(d.getDay())).map(s => s.time);
    if (!ts.length) return r.slots.some(s => s.days.includes(d.getDay())) ? "" : r.time;
    return [...new Set(ts)].sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).join("、");
  }

  function normalizeRegular(list) {
    return (list || [])
      .map(r => ({
        name: r.name || r["活動名"] || "",
        cat: rcatOf(r.category || r["カテゴリ"]),
        catName: rcatOf(r.category || r["カテゴリ"]).label,
        daysText: r.weekdays || r["曜日"] || "",
        freqText: r.frequency || r["頻度"] || "",
        time: String(r.time || r["時間"] || "").replace(/^〜$/, ""),
        days2Text: String(r.weekdays2 || "").trim(), time2: String(r.time2 || "").replace(/^〜$/, "").trim(),
        place: r.place || r["場所"] || "",
        target: r.target || r["対象"] || "",
        price: r.price || r["参加費"] || "",
        visit: truthy(r.visit != null ? r.visit : r["見学OK"]),
        contact: r.contact || r["問い合わせ先"] || "",
        checked: normDate(r.checked || r["最終確認日"]),
        desc: r.description || r["説明"] || "",
        sched: parseSchedule(r.schedule)
      }))
      .filter(r => r.name.trim())
      .map((r, i) => {
        const slots = slotsOf(r);
        return Object.assign(r, { id: "rg" + i, slots, days: [...new Set(slots.flatMap(s => s.days))].sort(), freq: parseFreq(r.freqText) });
      });
  }

  // 主催者がその月の活動日を入力しているか
  const monthFixed = (r, d) => r.sched[ymd(d).slice(0, 7)];
  // 主催者が「この日にやる」と入力した日か
  const fixedOn = (r, d) => { const m = monthFixed(r, d); return !!m && ymd(d) in m; };
  // その日の時間（その日だけ変更があればそちら）
  const timeOn = (r, d) => { const m = monthFixed(r, d); return (m && m[ymd(d)]) || usualTime(r, d); };

  // その日に活動があるか（入力済みの月は入力された日だけ、それ以外の月はいつもの曜日）
  function occursOn(r, d) {
    return monthFixed(r, d) ? fixedOn(r, d) : usualOn(r, d);
  }
  function usualOn(r, d) {
    if (!r.days.includes(d.getDay())) return false;
    if (r.freq.weekly) return true;
    const n = Math.ceil(d.getDate() / 7);
    const last = addDays(d, 7).getMonth() !== d.getMonth();
    return r.freq.nth.includes(n) || (last && r.freq.nth.includes(-1));
  }

  // 「毎週 水曜 19:00〜21:00」「毎週 火曜 19:00〜21:00／土曜 9:00〜11:00」
  function whenText(r) {
    const part = s => [s.days.length ? s.days.map(i => WD[i]).join("・") + "曜" : s.text, s.time].filter(Boolean).join(" ");
    return [r.freqText || "毎週", r.slots.map(part).filter(Boolean).join("／")].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }

  // 問い合わせ先の文字から、Instagram・URL・メール・電話を見つけてボタン用の情報にする（いくつ書いてあってもよい）
  // text は画面に見せる文字、copy は「コピー」で入る文字
  function contactLinks(v) {
    const src = String(v || "").normalize("NFKC").trim();
    const out = [], seen = {};
    const add = x => { if (!seen[x.href]) { seen[x.href] = 1; out.push(x); } };
    let s = src.replace(/(?:https?:\/\/|(?:www\.)?instagram\.com\/)[^\s、。，,<>"「」（）]+/gi, u => {
      const url = /^http/i.test(u) ? u : "https://" + u;
      const ig = url.match(/^https?:\/\/(?:www\.)?instagram\.com\/([\w.]+)/i);
      const user = ig && !/^(p|reel|reels|stories|explore)$/i.test(ig[1]) ? ig[1] : "";
      add(ig ? { kind: "ig", href: url, label: "Instagramで問い合わせ", text: user ? "@" + user : "", ext: true }
        : { kind: "url", href: url, label: "問い合わせはこちら", text: "", ext: true });
      return " ";
    });
    s = s.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, a => { add({ kind: "mail", href: "mailto:" + a, label: "メールを送る", text: a, copy: a }); return " "; });
    s = s.replace(/(^|[^\d])((?:\+81[-\s]?|0)\d{1,4}[-ー－ ()]{0,2}\d{1,4}[-ー－ ()]{0,2}\d{3,4})(?!\d)/g, (all, pre, t) => {
      const tel = t.replace(/[^\d+]/g, "");
      if (!/^(0\d{9,10}|\+81\d{9,10})$/.test(tel)) return all;
      add({ kind: "tel", href: "tel:" + tel, label: "電話をかける", text: t.trim(), copy: tel });
      return pre + " ";
    });
    // 「@アカウント名」だけの書き方は Instagram とみなす（LINE や X などと書いてあるときは除く）
    if (/インスタ|instagram/i.test(s) || !/LINE|ライン|twitter|ツイッター|facebook|tiktok|(^|[^a-z])X([^a-z]|$)/i.test(s)) {
      s.replace(/(^|[^\w.])@([A-Za-z0-9_.]{2,30})/g, (all, pre, id) => {
        add({ kind: "ig", href: "https://www.instagram.com/" + id + "/", label: "Instagramで問い合わせ", text: "@" + id, ext: true });
        return all;
      });
    }
    // 「平日9時〜17時」「担当：〇〇」などの添え書きがあれば、元の文章もそのまま見せる
    const rest = s.replace(/(^|[^\w.])@[\w.]+/g, " ").replace(/電話番号|電話|でんわ|メールアドレス|メール|インスタグラム|インスタ|アカウント|instagram|e-?mail|mail|tel/gi, "");
    out.note = out.length && /[0-9A-Za-zぁ-んァ-ヶ一-龠]/.test(rest) ? String(v).trim() : "";
    return out;
  }

  // トップの帯に出す順番：今日・明日にあるもの → 最近確認・更新したもの
  function pickForTop(list, n) {
    const t1 = addDays(today, 1);
    const rank = r => occursOn(r, today) ? 0 : occursOn(r, t1) ? 1 : 2;
    return [...list].sort((a, b) => rank(a) - rank(b) || (b.checked || "").localeCompare(a.checked || "")).slice(0, n);
  }

  /* ---------- 日本の祝日（法律のきまりから計算。振替休日・国民の休日も） ---------- */
  const holCache = {};
  function holidaysOf(y) {
    if (holCache[y]) return holCache[y];
    const h = {};
    const put = (m, d, name) => { h[ymd(new Date(y, m - 1, d))] = name; };
    const nthMon = (m, n) => { const f = new Date(y, m - 1, 1); return 1 + ((8 - f.getDay()) % 7) + (n - 1) * 7; };
    const k = y - 1980, leap = Math.floor(k / 4);
    put(1, 1, "元日");
    put(1, nthMon(1, 2), "成人の日");
    put(2, 11, "建国記念の日");
    put(2, 23, "天皇誕生日");
    put(3, Math.floor(20.8431 + 0.242194 * k - leap), "春分の日");
    put(4, 29, "昭和の日");
    put(5, 3, "憲法記念日");
    put(5, 4, "みどりの日");
    put(5, 5, "こどもの日");
    put(7, nthMon(7, 3), "海の日");
    put(8, 11, "山の日");
    put(9, nthMon(9, 3), "敬老の日");
    put(9, Math.floor(23.2488 + 0.242194 * k - leap), "秋分の日");
    put(10, nthMon(10, 2), "スポーツの日");
    put(11, 3, "文化の日");
    put(11, 23, "勤労感謝の日");
    const base = Object.keys(h).sort();
    // 国民の休日：祝日にはさまれた平日
    base.forEach(s => {
      const mid = addDays(parse(s), 1), next = ymd(addDays(mid, 1));
      if (h[next] && !h[ymd(mid)] && mid.getDay() !== 0) h[ymd(mid)] = "国民の休日";
    });
    // 振替休日：祝日が日曜なら、その後の最初の祝日でない日
    base.forEach(s => {
      const d = parse(s);
      if (d.getDay() !== 0) return;
      let x = addDays(d, 1);
      while (h[ymd(x)]) x = addDays(x, 1);
      h[ymd(x)] = "振替休日";
    });
    return (holCache[y] = h);
  }
  const holidayName = v => { const d = typeof v === "string" ? parse(v) : v; return holidaysOf(d.getFullYear())[ymd(d)] || ""; };

  /* ---------- 町外イベント（道東・道内の大きなイベント） ---------- */
  const OAREAS = [
    { v: "kn", label: "釧路・根室", test: o => /釧路|根室/.test(o.area) },
    { v: "tk", label: "十勝", test: o => /十勝/.test(o.area) },
    { v: "oh", label: "オホーツク", test: o => /オホーツク/.test(o.area) },
    { v: "sp", label: "札幌・道央", test: o => /札幌|道央/.test(o.area) },
    { v: "music", label: "音楽フェス", test: o => /音楽/.test(o.genre) }
  ];
  // 「10月〜11月中旬」→10、「2〜3月」→2、「夏」→7（並べ替え用の月）
  function seasonMonth(s) {
    const t = String(s || "").normalize("NFKC");
    const m = t.match(/(\d{1,2})\s*[月〜~\-]/);
    if (m) return +m[1];
    if (/春/.test(t)) return 4; if (/夏/.test(t)) return 7; if (/秋/.test(t)) return 9; if (/冬/.test(t)) return 12;
    return 0;
  }
  function normalizeOutside(list) {
    return (list || []).map((r, i) => ({
      id: "ot" + i,
      name: String(r.name || r["イベント名"] || "").trim(),
      area: r.area || r["地域"] || "",
      town: r.town || r["市町村"] || "",
      genre: r.genre || r["ジャンル"] || "",
      big: truthy(r.big != null ? r.big : r["大型"]),
      season: r.season || r["例年の時期"] || "",
      date: normDate(r.date || r["開始日"]),
      end: normDate(r.end || r["終了日"]),
      place: r.place || r["会場"] || "",
      access: r.access || "",
      url: safeUrl(r.url || r["公式・詳細URL"]),
      note: r.note || r["ひとこと"] || "",
      checked: normDate(r.checked || r["最終確認日"])
    })).filter(o => o.name).map(o => Object.assign(o, {
      last: o.end || o.date,
      month: o.date ? parse(o.date).getMonth() + 1 : seasonMonth(o.season)
    }));
  }
  // 日程が決まっていて、まだ終わっていないもの
  const outsideUpcoming = o => !!o.date && o.last >= TODAY;
  // 今月から数えて何か月後か（0〜11）
  const monthsFromNow = m => m ? (m - (today.getMonth() + 1) + 12) % 12 : 99;
  const loadOutside = () => loadRows(CFG.OUTSIDE_CSV_URL, "data/outside.json").then(normalizeOutside);

  const loadRegular = () => loadRows(CFG.REGULAR_CSV_URL, "data/regular.json").then(normalizeRegular);

  // Instagram のボタン（config.js の INSTAGRAM_URL があるときだけ表示）
  if (safeUrl(CFG.INSTAGRAM_URL)) {
    document.querySelectorAll("[data-ig-link]").forEach(a => { a.href = CFG.INSTAGRAM_URL; });
    document.querySelectorAll("[data-ig]").forEach(el => el.classList.remove("hidden"));
  }

  // 公式LINEの友だち追加ボタン（config.js の LINE_URL があるときだけ表示）
  if (safeUrl(CFG.LINE_URL)) {
    document.querySelectorAll("[data-line-link]").forEach(a => { a.href = CFG.LINE_URL; });
    document.querySelectorAll("[data-line]").forEach(el => el.classList.remove("hidden"));
  }

  // お問い合わせフォーム（config.js の CONTACT_URL があるときだけ表示）
  if (safeUrl(CFG.CONTACT_URL)) {
    document.querySelectorAll("[data-contact-link]").forEach(a => { a.href = CFG.CONTACT_URL; });
    document.querySelectorAll("[data-contact]").forEach(el => el.classList.remove("hidden"));
  }

  window.HC = {
    CFG, WD, esc, pad, ymd, parse, addDays, today, TODAY, jp, jpRange, normDate, truthy, safeUrl, holidayName,
    OAREAS, loadOutside, outsideUpcoming, monthsFromNow,
    parseCSV, loadRows, RCATS, rcatOf, loadRegular, occursOn, usualOn, fixedOn, timeOn, usualTime, parseSchedule, whenText, contactLinks, pickForTop, copyText, toast
  };
})();
