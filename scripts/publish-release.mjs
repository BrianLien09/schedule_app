#!/usr/bin/env node
/**
 * 依開發日誌 src/data/changelog.json 建立 GitHub Release。
 *
 * 平常由 .github/workflows/release.yml 在日誌 push 到 main 後自動執行，不用手動跑。
 * 想先看會發布什麼：npm run release:preview（只印出內容，不會真的建立）
 *
 * 發布規則：
 * - 只處理比「目前最新 Release」更新的版本，所以重跑不會重複發布，也不會補建舊版本
 * - 卡片併入後續修改時，只列還沒發布過的條列，不重複之前的內容
 * - 一次 push 含多個版本時合併成一個 Release，用最新的版本號，因為它們是同一批上線
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const CHANGELOG = "src/data/changelog.json";

/** @typedef {{ type: "added" | "improved" | "fixed"; text: string; version?: string }} Item */
/** @typedef {{ version: string; title: string; items: Item[] }} Version */

const GROUPS = /** @type {const} */ ([
  ["added", "新增"],
  ["improved", "改善"],
  ["fixed", "修正"],
]);

/* ---------- 版本比較 ---------- */

/**
 * 逐段比數字，不能直接比字串，否則 2.9.0 會被當成比 2.10.0 新。
 * @param {string} a @param {string} b
 */
export function compareVersions(a, b) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

/**
 * 卡片可能有一部分之前就發布過，只留下新的條列，標題也註明是後續更新。
 * @param {Version} v @param {string} latest @returns {Version}
 */
function unreleasedPart(v, latest) {
  const items = v.items.filter((item) => compareVersions(item.version ?? v.version, latest) > 0);
  return items.length === v.items.length ? v : { ...v, title: `${v.title}（後續更新）`, items };
}

/**
 * 挑出還沒發布的版本，由新到舊排列。
 * 完全沒有 Release 時只發最新一版，避免把整份歷史塞進同一則說明。
 * @param {Version[]} versions @param {string[]} tags
 */
export function pendingVersions(versions, tags) {
  const sorted = [...versions].sort((a, b) => compareVersions(b.version, a.version));
  const released = tags
    .filter((t) => /^v\d+\.\d+\.\d+$/.test(t))
    .map((t) => t.slice(1))
    .sort(compareVersions);

  const latest = released.at(-1);
  if (!latest) return sorted.slice(0, 1);
  return sorted.filter((v) => compareVersions(v.version, latest) > 0).map((v) => unreleasedPart(v, latest));
}

/* ---------- Release 說明 ---------- */

/** 「重點：說明」的重點加粗，和網站日誌頁的呈現一致 */
const formatItem = (/** @type {Item} */ item) => `- ${item.text.replace(/^([^：]+)：/, "**$1**：")}`;

/** @param {Version[]} versions */
export function releaseNotes(versions) {
  const sections = versions.map((v) => {
    const groups = GROUPS.flatMap(([type, label]) => {
      const items = v.items.filter((i) => i.type === type);
      return items.length > 0 ? [`### ${label}`, items.map(formatItem).join("\n")] : [];
    });
    return [`## ${v.version} ${v.title}`, ...groups].join("\n\n");
  });
  return `${sections.join("\n\n")}\n`;
}

/* ---------- 與 GitHub 溝通 ---------- */

/** @param {string[]} args @param {string} [input] */
const gh = (args, input) => execFileSync("gh", args, { encoding: "utf8", input });

function main() {
  const dryRun = process.argv.includes("--dry-run");
  /** @type {{ versions: Version[] }} */
  const { versions } = JSON.parse(readFileSync(CHANGELOG, "utf8"));

  const tags = gh(["api", "--paginate", "repos/{owner}/{repo}/releases", "--jq", ".[].tag_name"])
    .split(/\r?\n/)
    .filter(Boolean);
  const pending = pendingVersions(versions, tags);
  if (pending.length === 0) {
    console.log("沒有新版本需要發布");
    return;
  }

  const tag = `v${pending[0].version}`;
  const title = `${tag} ${pending[0].title}`;
  const notes = releaseNotes(pending);
  if (dryRun) {
    console.log(`[預覽] ${title}\n\n${notes}`);
    return;
  }

  // 標籤指向觸發這次流程的 commit，避免執行途中 main 又有新 commit 而標錯位置
  const target = process.env.GITHUB_SHA ?? execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const url = gh(["release", "create", tag, "--target", target, "--title", title, "--notes-file", "-", "--latest"], notes);
  console.log(`已發布 ${title}\n${url.trim()}`);
}

// 測試只需要上面的函式，直接執行這支腳本時才真的發布
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
