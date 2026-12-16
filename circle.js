/* サークルの主催者が、月ごとの活動日を入力するページ */
(function () {
  "use strict";
  const H = window.HC, $ = id => document.getElementById(id);
  const API = H.safeUrl(H.CFG.CIRCLE_API_URL);
  const MONTHS = 7;  // 今月＋6か月先まで
  let LIST = [], circle = null, pass = "", cur = "", openTime = "";
  // 月ごとの状態：{ days: { "2027-01-06": "14:00-16:00" または "" }, saved: 保存済みか, dirty: まだ保存していない変更があるか }
  const M = {};

  const monthKeys = () => Array.from({ length: MONTHS }, (_, i) => H.ymd(new Date(H.today.getFullYear(), H.today.getMonth() + i, 1)).slice(0, 7));
  const mLabel = m => `${+m.slice(5)}月`;
  const datesOf = m => {
    const [y, mo] = m.split("-").map(Number), n = new Date(y, mo, 0).getDate();
    return Array.from({ length: n }, (_, i) => new Date(y, mo - 1, i + 1));
  };
  const usualDays = m => { const o = {}; datesOf(m).forEach(d => { if (H.usualOn(circle, d)) o[H.ymd(d)] = ""; }); return o; };
  const toDays = saved => { const o = {}; Object.keys(saved).forEach(k => { o[k] = saved[k].replace("〜", "-"); }); return o; };
  const usualOf = k => H.usualTime(circle, H.parse(k));  // その曜日のいつもの時間
  const showTime = t => t.replace("-", "〜");

  async function call(body) {
    // text/plain で送る（Apps Script は事前確認の通信に応えられないため）
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  }
  const NET = "通信できませんでした。電波のよいところで、もう一度お試しください。";

  function loadMonths(schedule) {
    const s = H.parseSchedule(schedule);
    monthKeys().forEach(m => { M[m] = s[m] ? { days: toDays(s[m]), saved: true, dirty: false } : { days: usualDays(m), saved: false, dirty: false }; });
  }

  function render() {
    const s = M[cur];
    $("months").innerHTML = monthKeys().map(m => `<button type="button" class="chip${m === cur ? " on" : ""}${M[m].saved && !M[m].dirty ? " saved" : ""}" data-m="${m}" aria-pressed="${m === cur}">${mLabel(m)}${M[m].dirty ? " *" : ""}</button>`).join("");
    const picked = Object.keys(s.days).sort();
    $("state").textContent = s.dirty ? "変更はまだ保存していません。"
      : s.saved ? "保存済みです。変えるときは日付を押してください。"
      : "いつもの曜日を選んであります。やる日・休む日を押して直してください。";
    const first = H.parse(cur + "-01").getDay();
    $("grid").innerHTML = H.WD.map(w => `<div class="dow">${w}</div>`).join("") + "<span></span>".repeat(first) +
      datesOf(cur).map(d => {
        const k = H.ymd(d), on = k in s.days, hol = H.holidayName(d);
        return `<button type="button" class="ce-day${on ? " on" : ""}${hol || d.getDay() === 0 ? " sun" : d.getDay() === 6 ? " sat" : ""}" data-d="${k}" aria-pressed="${on}" aria-label="${H.jp(d)}${hol ? " " + hol : ""}"${k < H.TODAY ? " disabled" : ""}>${d.getDate()}${on && s.days[k] ? "<small>時間</small>" : ""}</button>`;
      }).join("");
    $("rows").innerHTML = picked.filter(k => k >= H.TODAY).map(k => {
      const t = s.days[k], d = H.parse(k);
      const head = `<b>${d.getDate()}日（${H.WD[d.getDay()]}）</b>`;
      if (openTime === k) {
        const [a, b] = (t || usualOf(k).split("、")[0].replace("〜", "-")).split("-");
        const v = x => /^\d{1,2}:\d{2}$/.test(x || "") ? x.padStart(5, "0") : "";
        return `<div class="ce-row">${head}<input type="time" id="t1" aria-label="開始時間" value="${v(a)}">〜<input type="time" id="t2" aria-label="終了時間" value="${v(b)}"><button type="button" data-ok="${k}">決定</button></div>`;
      }
      return `<div class="ce-row">${head}<span class="t">${H.esc(t ? showTime(t) : usualOf(k) || "時間の登録なし")}</span><button type="button" data-t="${k}">時間を変える</button>${t ? `<button type="button" data-reset="${k}">元の時間</button>` : ""}</div>`;
    }).join("") || `<div class="ce-row">${picked.length ? "この月のこれからの活動日はありません。" : "この月はお休みとして表示されます。"}</div>`;
    const ms = targets();
    $("saveBtn").disabled = !ms.length;
    $("saveBtn").textContent = ms.length ? `${ms.map(mLabel).join("・")}の活動日を保存する` : "保存済み";
  }
  // 保存する月：変更した月と、今見ているまだ保存していない月
  const targets = () => monthKeys().filter(m => M[m].dirty || (m === cur && !M[m].saved));
  const touch = () => { M[cur].dirty = true; $("saveMsg").textContent = ""; };

  $("months").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b) { cur = b.dataset.m; openTime = ""; $("saveMsg").textContent = ""; render(); } });
  $("grid").addEventListener("click", e => {
    const b = e.target.closest("[data-d]"); if (!b) return;
    const k = b.dataset.d, days = M[cur].days;
    if (k in days) delete days[k]; else days[k] = "";
    openTime = ""; touch(); render();
    $("grid").querySelector(`[data-d="${k}"]`).focus({ preventScroll: true });
  });
  $("rows").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.t) openTime = b.dataset.t;
    if (b.dataset.reset) { M[cur].days[b.dataset.reset] = ""; touch(); }
    if (b.dataset.ok) {
      const a = $("t1").value, z = $("t2").value;
      if (!a || (z && z <= a)) { msg("saveMsg", !a ? "開始時間を入れてください。" : "終了時間は開始時間より後にしてください。", false); return; }
      const t = `${a}-${z}`.replace(/(^|-)0/g, "$1");
      M[cur].days[b.dataset.ok] = t === usualOf(b.dataset.ok).replace("〜", "-") ? "" : t;
      openTime = ""; touch();
    }
    render();
  });
  // 過ぎた日はそのまま残して、これからの日だけ変える
  const keepPast = next => { const o = {}; Object.keys(M[cur].days).forEach(k => { if (k < H.TODAY) o[k] = M[cur].days[k]; }); Object.keys(next).forEach(k => { if (k >= H.TODAY) o[k] = next[k]; }); return o; };
  $("clearBtn").addEventListener("click", () => { M[cur].days = keepPast({}); openTime = ""; touch(); render(); });
  $("usualBtn").addEventListener("click", () => { M[cur].days = keepPast(usualDays(cur)); openTime = ""; touch(); render(); });

  function msg(id, text, ok) { $(id).textContent = text; $(id).classList.toggle("ok", !!ok); $(id).classList.toggle("ng", !ok); }

  $("login").addEventListener("submit", async e => {
    e.preventDefault();
    circle = LIST.find(r => r.name === $("circle").value); pass = $("pass").value;
    if (!circle) return;
    $("openBtn").disabled = true; $("openBtn").textContent = "確認しています…"; $("loginMsg").textContent = "";
    try {
      const r = await call({ action: "open", circle: circle.name, pass });
      if (!r.ok) { msg("loginMsg", r.message || NET, false); return; }
      loadMonths(r.schedule); cur = monthKeys()[0];
      $("cName").textContent = circle.name;
      $("cUsual").textContent = "いつもの活動：" + H.whenText(circle);
      $("login").classList.add("hidden"); $("editor").classList.remove("hidden");
      render(); window.scrollTo(0, 0);
    } catch (err) { console.error(err); msg("loginMsg", NET, false); }
    finally { $("openBtn").disabled = false; $("openBtn").textContent = "カレンダーを開く"; }
  });

  $("saveBtn").addEventListener("click", async () => {
    if (openTime) { msg("saveMsg", "時間の「決定」を押してから保存してください。", false); return; }
    const ms = targets(); if (!ms.length) return;
    $("editor").inert = true; $("saveBtn").textContent = "保存しています…";
    let text = NET, ok = false;
    try {
      const r = await call({ action: "save", circle: circle.name, pass, months: ms.map(m => ({ month: m, days: Object.keys(M[m].days).sort().map(k => ({ day: +k.slice(8), time: M[m].days[k] })) })) });
      ok = r.ok; text = r.ok ? "保存しました。5分ほどでカレンダーに出ます。" : r.message || NET;
      if (ok) ms.forEach(m => { M[m].saved = true; M[m].dirty = false; });
    } catch (err) { console.error(err); }
    $("editor").inert = false; render(); msg("saveMsg", text, ok);
  });
  window.addEventListener("beforeunload", e => { if (Object.values(M).some(x => x.dirty)) e.preventDefault(); });

  $("operator").textContent = H.CFG.OPERATOR || "";
  if (!API) { $("openBtn").disabled = true; msg("loginMsg", "このページは準備中です。", false); }
  H.loadRegular().then(list => {
    LIST = list.sort((a, b) => a.name.localeCompare(b.name, "ja"));
    $("circle").innerHTML = `<option value="">${LIST.length ? "選んでください" : "掲載中のサークルはまだありません"}</option>` + LIST.map(r => `<option>${H.esc(r.name)}</option>`).join("");
  }).catch(err => { console.error(err); msg("loginMsg", NET, false); });
})();
