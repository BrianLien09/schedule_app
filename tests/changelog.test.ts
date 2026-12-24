import assert from 'node:assert/strict';
import test from 'node:test';
import { compareVersions, pendingVersions, releaseNotes } from '../scripts/publish-release.mjs';
import { buildVersions } from '../scripts/update-changelog.mjs';
import {
  RELEASES,
  filterReleases,
  formatReleaseDate,
  monthlyActivity,
  parseReleases,
  splitLead,
  type Release,
} from '../src/utils/changelog';

function release(version: string, date: string, items: Release['items']): Release {
  return { version, date, level: 'patch', title: `標題 ${version}`, items, commits: [] };
}

const SAMPLE = [
  release('1.2.0', '2027-02-01', [{ type: 'added', text: '目錄：可跳到小節' }, { type: 'fixed', text: '沒有重點的說明' }]),
  release('1.1.0', '2026-11-20', [{ type: 'improved', text: '速度：變快' }]),
];

test('格式不對的版本與條列會略過', () => {
  const parsed = parseReleases({
    versions: [
      { version: '1.0.0', date: '2026-01-03', level: 'major', title: '開始', items: [{ type: 'other', text: 'x' }], commits: null },
      { version: 2 },
    ],
  });
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].items, []);
  assert.deepEqual(parseReleases(null), []);
});

test('產生好的日誌讀得到，每一版都有內容', () => {
  assert.ok(RELEASES.length > 0);
  assert.ok(RELEASES.every(({ items }) => items.length > 0));
});

test('每月統計跨年並補上沒有更新的月份', () => {
  const activity = monthlyActivity(SAMPLE);
  assert.deepEqual(activity.map(({ month }) => month), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.deepEqual(activity[1].counts, { added: 0, improved: 0, fixed: 0 });
  assert.deepEqual(activity[3].counts, { added: 1, improved: 0, fixed: 1 });
  assert.deepEqual(monthlyActivity([]), []);
});

test('依分類與月份篩選', () => {
  assert.deepEqual(filterReleases(SAMPLE, 'fixed', null).map(({ items }) => items.length), [1]);
  assert.deepEqual(filterReleases(SAMPLE, 'all', '2026-11').map(({ version }) => version), ['1.1.0']);
  assert.deepEqual(filterReleases(SAMPLE, 'added', '2026-11'), []);
});

test('日期帶年份與星期，重點只取短的', () => {
  assert.equal(formatReleaseDate('2026-12-24'), '2026年12月24日（四）');
  assert.deepEqual(splitLead('目錄：說明：細節'), { lead: '目錄', body: '說明：細節' });
  assert.equal(splitLead('沒有重點').lead, null);
});

test('Release 依數字比較版本，只發布還沒發布的', () => {
  assert.ok(compareVersions('2.10.0', '2.9.0') > 0);
  assert.deepEqual(pendingVersions(SAMPLE, ['v1.1.0']).map(({ version }) => version), ['1.2.0']);
  assert.deepEqual(pendingVersions(SAMPLE, ['v1.2.0']), []);
  assert.equal(pendingVersions(SAMPLE, ['nightly']).length, 1);
});

test('Release 說明依分類分組並加粗重點', () => {
  assert.equal(
    releaseNotes([SAMPLE[0]]),
    '## 1.2.0 標題 1.2.0\n\n### 新增\n\n- **目錄**：可跳到小節\n\n### 修正\n\n- 沒有重點的說明\n',
  );
});

// ========== 自動合併 ==========

let commitCount = 0;
function commit(date: string, subject: string, ...items: string[]) {
  commitCount += 1;
  const hash = `c${commitCount}`;
  return { hash, short: hash, date, subject, body: items.map((item) => `- ${item}`).join('\n') };
}

/** 只看版本號與併了幾筆 */
const outline = (versions: ReturnType<typeof buildVersions>) => versions.map(({ version, commits }) => `${version}×${commits.length}`);

const FIRST = commit('2027-01-01', 'feat: 開始');

test('同一天同一塊功能併成一張卡片，只升修補號', () => {
  const versions = buildVersions([
    FIRST,
    commit('2027-01-02', 'feat(expense): 記帳', '[新增] 記帳：可以記帳'),
    commit('2027-01-02', 'feat(assets): 資產', '[新增] 資產：看得到餘額', '[新增] 轉帳：可以轉帳'),
    commit('2027-01-02', 'feat(games): 攻略', '[新增] 攻略：查得到'),
    commit('2027-01-03', 'feat(expense): 預算', '[新增] 預算：可設定上限'),
  ], {});

  assert.deepEqual(outline(versions), ['1.3.0×1', '1.2.0×1', '1.1.1×2', '1.0.0×1']);
  assert.equal(versions[2].title, '資產');
  assert.equal(versions[2].level, 'minor');
  assert.deepEqual(versions[2].items.map(({ version }) => version), ['1.1.0', undefined, undefined]);
});

test('併進較早的卡片時，版本號仍是最新且不重複', () => {
  const versions = buildVersions([
    FIRST,
    commit('2027-01-02', 'feat(expense): 記帳', '[新增] 記帳：可以記帳'),
    commit('2027-01-02', 'feat(games): 攻略', '[新增] 攻略：查得到'),
    commit('2027-01-02', 'fix(expense): 修正金額', '[修正] 金額：不再算錯'),
  ], {});
  assert.deepEqual(outline(versions), ['1.2.1×2', '1.2.0×1', '1.0.0×1']);
});

test('零碎修補併進當天最後一張，但不會牽連其他功能', () => {
  const versions = buildVersions([
    FIRST,
    commit('2027-01-02', 'feat(games): 攻略', '[新增] 攻略：查得到'),
    commit('2027-01-02', 'fix(salary): 修正時薪', '[修正] 時薪：不再算錯'),
    commit('2027-01-02', 'feat(salary): 薪資單', '[新增] 薪資單：可列印'),
  ], {});
  assert.deepEqual(outline(versions), ['1.2.0×1', '1.1.1×2', '1.0.0×1']);
});

test('notes 可以指定獨立、併入與卡片標題', () => {
  const base = commit('2027-01-02', 'feat(games): 攻略', '[新增] 攻略：查得到');
  const alone = commit('2027-01-02', 'feat(games): 兌換碼', '[新增] 兌換碼：可複製');
  const joined = commit('2027-01-02', 'feat(salary): 薪資單', '[新增] 薪資單：可列印');
  const versions = buildVersions([FIRST, base, alone, joined], {
    [base.short]: { cardTitle: '整理好的標題' },
    [alone.short]: { merge: false },
    [joined.short]: { merge: base.short },
  });
  assert.deepEqual(outline(versions), ['1.2.1×2', '1.2.0×1', '1.0.0×1']);
  assert.equal(versions[0].title, '整理好的標題');

  const nextDay = commit('2027-01-03', 'feat(games): 活動', '[新增] 活動：看得到檔期');
  assert.throws(() => buildVersions([FIRST, base, nextDay], { [nextDay.short]: { merge: base.short } }), /同一天找不到/);
});

test('舊 commit 合併後不重新編號', () => {
  const a = commit('2027-01-02', 'feat(games): 攻略', '[新增] 攻略：查得到');
  const b = commit('2027-01-02', 'feat(games): 活動', '[新增] 活動：看得到檔期');
  const c = commit('2027-01-02', 'feat(games): 兌換碼', '[新增] 兌換碼：可複製');
  assert.deepEqual(outline(buildVersions([FIRST, a, b, c], {}, b.hash)), ['1.2.1×3', '1.0.0×1']);
});

test('卡片有一部分發布過時，Release 只列新的條列', () => {
  const merged = {
    version: '1.66.1',
    title: '開發日誌',
    items: [
      { type: 'added' as const, text: '日誌：看得到更新', version: '1.66.0' },
      { type: 'fixed' as const, text: '軸線：對齊圓點' },
    ],
  };
  const [pending] = pendingVersions([merged], ['v1.66.0']);
  assert.equal(pending.title, '開發日誌（後續更新）');
  assert.deepEqual(pending.items.map(({ text }) => text), ['軸線：對齊圓點']);
  assert.equal(pendingVersions([merged], ['v1.65.0'])[0].items.length, 2);
});
