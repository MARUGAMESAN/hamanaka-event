/**
 * はまなかイベントカレンダー：サークルの活動日の保存（サイトの circle.html から呼ばれる）
 *
 * LINE自動返信とは別の、独立した Apps Script プロジェクトとして動かす（片方を直してももう片方は止まらない）。
 *
 * 使い方
 *  1. https://script.google.com で新しいプロジェクトを作り、このファイルの中身をすべて貼り付けて保存
 *  2. 「プロジェクトの設定 > スクリプト プロパティ」に、SHEET_ID（回答スプレッドシートのID）を追加
 *     通知先を増やすときは NOTIFY_TO（カンマ区切り）も追加。ID やアドレスはこのファイルに書かない
 *  3. 関数「circleSetup」を1回実行（初回は権限の許可）→「サークル活動日」タブができる
 *  4. 「デプロイ > 新しいデプロイ > ウェブアプリ」次のユーザーとして実行：自分 ／ アクセス：全員
 *  5. 出てきたURLを、サイトの config.js の CIRCLE_API_URL に貼る
 *  ※ 直したあとは「デプロイを管理 > 編集 > バージョン：新バージョン > デプロイ」で反映
 */

const CA_RESPONSE = "フォームの回答 2";
const CA_SHEET = "サークル活動日";
const CA_TZ = "Asia/Tokyo";
const CA_MONTHS = 7;          // 今月＋6か月先まで
const CA_MAX_NG = 5;          // 合言葉をこの回数まちがえたら
const CA_LOCK_SEC = 15 * 60;  // 15分止める

function doGet() { return caJson_({ ok: true, message: "動いています" }); }

function doPost(e) {
  try {
    return caJson_(caHandle_(JSON.parse(e.postData.contents)));
  } catch (err) {
    console.error(err);
    return caJson_({ ok: false, message: "うまく処理できませんでした。時間をおいて、もう一度お試しください。" });
  }
}

function caHandle_(q) {
  const name = String(q.circle || "").trim();
  const cache = CacheService.getScriptCache();
  const key = "ng_" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, name, Utilities.Charset.UTF_8));
  const ng = Number(cache.get(key) || 0);
  if (ng >= CA_MAX_NG) return { ok: false, message: "合言葉のまちがいが続いたため、15分ほど止めています。しばらくしてからお試しください。" };

  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  if (!caPassOk_(ss, name, q.pass)) {
    cache.put(key, String(ng + 1), CA_LOCK_SEC);
    return { ok: false, message: "合言葉がちがいます。" };
  }
  cache.remove(key);

  if (q.action === "open") return { ok: true, schedule: caSchedule_(ss, name) };
  if (q.action !== "save") return { ok: false, message: "うまく処理できませんでした。" };

  const months = caCheckMonths_(q.months);
  if (!months) return { ok: false, message: "活動日の内容を確認できませんでした。ページを開き直して、もう一度お試しください。" };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { months.forEach(m => caWrite_(ss, name, m)); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  try { caNotify_(ss, name, months); } catch (err) { console.error(err); }  // 通知に失敗しても保存は有効
  return { ok: true };
}

// 掲載中のサークルで、合言葉が合っているか
function caPassOk_(ss, name, pass) {
  const given = caNorm_(pass);
  if (!name || !given) return false;
  const v = ss.getSheetByName(CA_RESPONSE).getDataRange().getValues();
  const heads = v[0].map(h => String(h).trim());
  const cName = heads.indexOf("サークル名"), cPub = heads.indexOf("掲載"), cPass = heads.findIndex(h => h.indexOf("合言葉") >= 0);
  if (cName < 0 || cPub < 0 || cPass < 0) throw new Error("回答シートの見出しが見つかりません（サークル名・掲載・合言葉）");
  return v.slice(1).some(r => {
    if (String(r[cName]).trim() !== name || String(r[cPub]).toUpperCase() !== "TRUE" || r[cPass] === "") return false;
    if (typeof r[cPass] === "number") return /^\d+$/.test(given) && Number(given) === r[cPass];  // 手で直したときなど、数字になっている場合
    return caNorm_(r[cPass]) === given;
  });
}
const caNorm_ = s => String(s == null ? "" : s).normalize("NFKC").trim();

// 送られてきた内容が正しい形かを確かめて、シートに書く文字にする
function caCheckMonths_(list) {
  if (!Array.isArray(list) || !list.length || list.length > CA_MONTHS) return null;
  const now = Utilities.formatDate(new Date(), CA_TZ, "yyyy-MM").split("-").map(Number);
  const out = [];
  for (const m of list) {
    const x = String(m && m.month || "").match(/^(\d{4})-(\d{2})$/);
    if (!x || +x[2] < 1 || +x[2] > 12 || !Array.isArray(m.days) || m.days.length > 31) return null;
    const diff = (+x[1] - now[0]) * 12 + (+x[2] - now[1]);
    if (diff < 0 || diff >= CA_MONTHS) return null;
    const last = new Date(+x[1], +x[2], 0).getDate(), days = {};
    for (const d of m.days) {
      const n = Number(d && d.day), t = String(d && d.time || "");
      if (!(Number.isInteger(n) && n >= 1 && n <= last)) return null;
      if (t && !/^([01]?\d|2[0-3]):[0-5]\d-(([01]?\d|2[0-3]):[0-5]\d)?$/.test(t)) return null;
      days[n] = t;
    }
    const keys = Object.keys(days).map(Number).sort((a, b) => a - b);
    out.push({ month: x[0], text: keys.map(n => n + (days[n] ? "@" + days[n] : "")).join(",") || "なし" });
  }
  return out;
}

function caRows_(ss) {
  const sh = ss.getSheetByName(CA_SHEET);
  if (!sh) throw new Error("「" + CA_SHEET + "」タブがありません。circleSetup を実行してください");
  return { sh: sh, rows: sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues() : [] };
}
function caSchedule_(ss, name) {
  return caRows_(ss).rows.filter(r => r[0] === name).map(r => r[1] + ":" + r[2]).join("|");
}
// 同じサークル・同じ月の行があれば書きかえ、なければ足す
function caWrite_(ss, name, m) {
  const { sh, rows } = caRows_(ss);
  const i = rows.findIndex(r => r[0] === name && r[1] === m.month);
  const row = i >= 0 ? i + 2 : sh.getLastRow() + 1;
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
  sh.getRange(row, 1, 1, 4).setNumberFormat("@")
    .setValues([[name, m.month, m.text, Utilities.formatDate(new Date(), CA_TZ, "yyyy-MM-dd HH:mm")]]);
}

function caNotify_(ss, name, months) {
  const WD = "日月火水木金土";
  const body = months.map(m => {
    const [y, mo] = m.month.split("-").map(Number);
    const days = m.text === "なし" ? "お休み" : m.text.split(",").map(t => {
      const [d, time] = t.split("@");
      return `${d}日（${WD[new Date(y, mo - 1, +d).getDay()]}）${time ? " " + time.replace("-", "〜") : ""}`;
    }).join("\n");
    return `■ ${y}年${mo}月\n${days}`;
  }).join("\n\n");
  const extra = PropertiesService.getScriptProperties().getProperty("NOTIFY_TO") || "";
  const to = [Session.getEffectiveUser().getEmail()].concat(extra.split(",")).map(s => s.trim()).filter(Boolean).join(",");
  MailApp.sendEmail(to, `【はまなかイベントカレンダー】活動日の更新：${name}`,
    `${name} が活動日を保存しました。サイトにはもう反映されています（5分ほどかかることがあります）。\n直すときは「${CA_SHEET}」タブを開いてください。行を消すと、その月はいつもの曜日の表示に戻ります。\n\n${body}\n\n${ss.getUrl()}`);
}

function caJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// 最初に1回だけ実行：保存用のタブを作る（すでにあれば何もしない）
function circleSetup() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  if (!ss.getSheetByName(CA_SHEET)) {
    const sh = ss.insertSheet(CA_SHEET, ss.getNumSheets());
    sh.getRange("A:D").setNumberFormat("@");
    sh.getRange(1, 1, 1, 4).setValues([["サークル名", "月", "活動日", "更新日時"]]).setFontWeight("bold");
    sh.setFrozenRows(1);
  }
  console.log("✅ 準備できました。通知先：" + Session.getEffectiveUser().getEmail() + "（残り送信数 " + MailApp.getRemainingDailyQuota() + "）");
}
