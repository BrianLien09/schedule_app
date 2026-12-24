import assert from 'node:assert/strict';
import test from 'node:test';
import { compareVersions, pendingVersions, releaseNotes } from '../scripts/publish-release.mjs';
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
