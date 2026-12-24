#!/usr/bin/env node
/**
 * 依 git commit 歷史產生開發日誌 src/data/changelog.json。
 *
 * 用法：commit 後執行 npm run changelog，再把有變動的檔案以「docs(changelog): 更新開發日誌」提交
 * （src/data/changelog.json，以及版本號跟著同步的 package.json、package-lock.json）
 *
 * 每次都從完整歷史重新產生，而不是在舊檔案上累加：
 * 結果只取決於 commit 內容，重跑幾次都一樣，也不會因為漏跑一次而少記。
 *
 * 版本歸類規則（Conventional Commits）：
 * - 主要版本 major：第一筆 commit，或標題帶「!」、內文有 BREAKING CHANGE
 * - 小版本 minor：feat 且內文有條列說明（代表是一組完整的新功能）
 * - 修補版本 patch：fix／chore／style／refactor 等，以及只有一行標題的小 feat
 *   同一天連續的修補 commit 合併成一個版本，避免日誌被瑣碎的小改動洗版
 *
 * 條列分成三類，頁面上分組顯示。commit 內文的條列可以直接標類型：
 *   - [新增] 補打卡：忘了打卡時可選擇時間補登
 *   - [改善] 名單排版：點名按鈕不再換行
 *   - [修正] 提醒時間：時間欄位不再被截斷
 * 沒標的話依開頭關鍵字判斷（新增／加入→新增、修正／修復→修正），fix 類型的 commit 預設為修正，其餘為改善。
 * 「重點：說明」格式的條列，頁面會把冒號前的重點加粗。
 *
 * 想手動調整某筆 commit 的歸類或說明，在 scripts/changelog-notes.json 以短 hash 為鍵覆寫（items 同樣可標類型）：
 *   { "abc1234": { "level": "patch", "title": "…", "items": ["[修正] …"] } }
 * 想把某筆 commit 從日誌拿掉：{ "abc1234": { "skip": true } }
 *
 * 內部維護不列入日誌：
 * - [維護] 標記的條列不列入日誌（產生器、規則測試等內部變更）
 * - chore／docs／test／ci／build 類型的 commit 預設略過，除非 notes 有寫這一筆
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const OUT = "src/data/changelog.json";
const NOTES = "scripts/changelog-notes.json";
const PACKAGE = "package.json";
const LOCK = "package-lock.json";
const FIELD = "\x1f";
const RECORD = "\x1e";

/** @typedef {"major" | "minor" | "patch"} Level */
/** @typedef {{ level?: Level; title?: string; items?: string[]; skip?: boolean }} Note */
/** @typedef {{ hash: string; short: string; date: string; subject: string; body: string }} Commit */
/** @typedef {"added" | "improved" | "fixed"} ItemType */
/** @typedef {{ type: ItemType; text: string }} Item */
/** @typedef {{ version: string; packages?: Record<string, { version?: string }> }} Manifest package.json 與 lock 檔會改到的欄位 */
/** @typedef {{ version: string; date: string; level: Level; title: string; items: Item[]; commits: Array<{ hash: string; subject: string }> }} Version */

const TAGS = /** @type {const} */ ({ 新增: "added", 改善: "improved", 修正: "fixed" });

/**
 * 判斷一個條列屬於新增功能、改善體驗還是問題修正。
 * 優先看明確標記，其次看開頭用字，最後才依 commit 類型給預設值。
 * @param {string} line @param {string} commitType @returns {Item}
 */
function classify(line, commitType) {
  const tagged = line.match(/^\[(新增|改善|修正)\]\s*(.+)$/);
  if (tagged) return { type: TAGS[/** @type {keyof typeof TAGS} */ (tagged[1])], text: tagged[2].trim() };
  if (/^(修正|修復)|錯誤|跑位|被截斷/.test(line)) return { type: "fixed", text: line };
  if (/^(新增|加入|支援)/.test(line)) return { type: "added", text: line };
  return { type: commitType === "fix" ? "fixed" : "improved", text: line };
}

/** 內部維護的條列（[維護] 開頭：產生器、規則測試、設定檔等）對使用者沒有意義，不列入日誌 */
const isInternal = (line) => /^\[維護\]/.test(line);

/** 這些類型的 commit 使用者看不到差別，預設略過；需要列出時在 notes 補上說明即可 */
const INTERNAL_TYPES = new Set(["chore", "docs", "test", "ci", "build"]);

/**
 * 開發日誌本身的 commit 與 merge commit 不算一次更新，否則每次更新日誌又會產生新版本。
 * @param {Commit} c @param {Note | undefined} note
 */
function isSkipped(c, note) {
  if (/^docs\(changelog\)/.test(c.subject) || /^Merge /.test(c.subject)) return true;
  if (note) return note.skip === true;
  return INTERNAL_TYPES.has(parseSubject(c.subject).type);
}

function readCommits() {
  const raw = execFileSync("git", ["log", "--reverse", "--date=short", `--format=%H${FIELD}%h${FIELD}%ad${FIELD}%s${FIELD}%b${RECORD}`], {
    encoding: "utf8",
  });
  return raw
    .split(RECORD)
    .map((r) => r.replace(/^\s+/, ""))
    .filter(Boolean)
    .map((r) => {
      const [hash, short, date, subject, body = ""] = r.split(FIELD);
      return /** @type {Commit} */ ({ hash, short, date, subject, body });
    });
}

/** @returns {Record<string, Note>} */
function readNotes() {
  if (!existsSync(NOTES)) return {};
  return JSON.parse(readFileSync(NOTES, "utf8"));
}

/** 「feat(scope)!: 說明」拆成類型、是否破壞性變更與說明 */
function parseSubject(subject) {
  const m = subject.match(/^(\w+)(?:\([^)]*\))?(!)?:\s*(.+)$/);
  return m ? { type: m[1], breaking: m[2] === "!", desc: m[3].trim() } : { type: "", breaking: false, desc: subject.trim() };
}

/** 內文中以「- 」開頭的行當作條列說明；署名、空行等其他內容略過 */
function bodyItems(body) {
  return body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2).trim());
}

/** @param {Commit} c @param {Note} note @param {boolean} isFirst @returns {Level} */
function levelOf(c, note, isFirst) {
  if (note.level) return note.level;
  const { type, breaking } = parseSubject(c.subject);
  if (isFirst || breaking || /BREAKING CHANGE/.test(c.body)) return "major";
  if (type === "feat" && bodyItems(c.body).length > 0) return "minor";
  return "patch";
}

/** @param {string} v @param {Level} level */
function bump(v, level) {
  const [M, m, p] = v.split(".").map(Number);
  if (level === "major") return `${M + 1}.0.0`;
  if (level === "minor") return `${M}.${m + 1}.0`;
  return `${M}.${m}.${p + 1}`;
}

function build() {
  const notes = readNotes();
  const commits = readCommits().filter((c) => !isSkipped(c, notes[c.short]));
  /** @type {Version[]} */
  const versions = [];
  let current = "0.0.0";

  commits.forEach((c, i) => {
    const note = notes[c.short] ?? {};
    const level = levelOf(c, note, i === 0);
    const { type, desc } = parseSubject(c.subject);
    const title = note.title ?? desc;
    const raw = (note.items ?? bodyItems(c.body)).filter((l) => !isInternal(l));
    // 沒有條列說明的小改動，用標題當作那一點，合併到同一版時才看得出包含哪些修正
    const lines = (raw.length > 0 ? raw : [title]).map((l) => classify(l, type));
    const ref = { hash: c.short, subject: c.subject };

    const prev = versions[versions.length - 1];
    if (level === "patch" && prev && prev.level === "patch" && prev.date === c.date) {
      prev.commits.push(ref);
      prev.items.push(...lines);
      prev.title = "小幅改進與修正";
      return;
    }
    // 第一筆 commit 直接定為 1.0.0：專案一開始就是可上線使用的版本
    current = i === 0 ? "1.0.0" : bump(current, level);
    versions.push({ version: current, date: c.date, level, title, items: lines, commits: [ref] });
  });

  return { generatedFrom: commits[commits.length - 1]?.short ?? null, versions: versions.reverse() };
}

/**
 * 改寫 JSON 檔裡的版本號，回傳有沒有真的改到。
 * 沿用檔案原本的換行格式，git diff 才會只有版本號那幾行。
 * @param {string} path @param {(data: Manifest) => void} apply
 */
function rewriteJson(path, apply) {
  if (!existsSync(path)) return false;
  const before = readFileSync(path, "utf8");
  const data = JSON.parse(before);
  apply(data);

  const text = `${JSON.stringify(data, null, 2)}\n`;
  const after = before.includes("\r\n") ? text.replace(/\n/g, "\r\n") : text;
  if (after === before) return false;
  writeFileSync(path, after);
  return true;
}

/**
 * 專案版本號以開發日誌為準，不用另外手動改。
 * lock 檔有兩處版本號要一起換，否則下次 npm install 會多出無關的變動。
 * @param {string} version
 */
function syncPackageVersion(version) {
  const changed = [
    rewriteJson(PACKAGE, (pkg) => {
      pkg.version = version;
    }),
    rewriteJson(LOCK, (lock) => {
      lock.version = version;
      if (lock.packages?.[""]) lock.packages[""].version = version;
    }),
  ];
  if (changed.includes(true)) console.log(`已同步專案版本號為 ${version}`);
}

const log = build();
const next = `${JSON.stringify(log, null, 2)}\n`;
// git 在 Windows 可能把檔案轉成 CRLF，比對前統一換行，避免內容沒變卻判斷成有更新
const prev = existsSync(OUT) ? readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") : "";
if (next === prev) {
  console.log("開發日誌已是最新");
} else {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, next);
  console.log(`已更新 ${OUT}`);
}

// 日誌沒變也檢查一次，版本號被手動改掉時能自動修正回來
if (log.versions.length > 0) syncPackageVersion(log.versions[0].version);
