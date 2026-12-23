import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { VersionEvent, VersionEventList } from '../src/data/versionEvents';
import { buildRows, nowPosition, splitBannerName, versionStatus, weekTicks } from '../src/utils/versionTimeline';

const event = (name: string, startsOn: string, endsAt: string): VersionEvent => ({ name, kind: 'event', startsOn, endsAt, featured: '' });
const list: VersionEventList = {
  version: '4.0「應門者」', startsOn: '2026-12-17', endsAt: '2027-01-28T04:59', sourceUrl: '', fetchedAt: '',
  events: [
    event('已結束', '2026-12-17', '2026-12-20T04:59'),
    event('未開始', '2027-01-07', '2027-01-28T04:59'),
    event('長期', '2026-12-17', '2027-01-28T04:59'),
    event('快結束', '2026-12-17', '2026-12-24T04:59'),
  ],
};
const NOW = Date.parse('2026-12-23T12:00:00+08:00');

test('進行中的依剩餘時間排前面，已結束的排最後', () => {
  const rows = buildRows(list, 'event', NOW);
  assert.deepEqual(rows.map((row) => row.name), ['快結束', '長期', '未開始', '已結束']);
  assert.deepEqual(rows.map((row) => row.countdown), [
    { value: 17, unit: '小時' }, { value: 35, unit: '天' }, { value: 15, unit: '天' }, null,
  ]);
  assert.equal(rows[1].left, 0);
  assert.equal(rows[1].width, 100);
  assert.equal(rows[2].elapsed, 0);
  assert.equal(rows[3].elapsed, 100);
});

test('每週一個刻度，今天超出版本期間就不畫線', () => {
  assert.deepEqual(weekTicks(list).map((tick) => tick.key), ['2026-12-17', '2026-12-24', '2026-12-31', '2027-01-07', '2027-01-14', '2027-01-21']);
  assert.ok((nowPosition(list, NOW) ?? 0) > 0);
  assert.equal(nowPosition(list, Date.parse('2027-02-01T00:00:00+08:00')), null);
  assert.equal(versionStatus(list, Date.parse('2027-02-01T00:00:00+08:00')), '這個版本已經結束');
});

test('徵集名稱拆成主標與類型，沒有引號的名稱保持原樣', () => {
  assert.deepEqual(splitBannerName('「湖的漣漪」限時徵集'), { title: '湖的漣漪', type: '限時徵集' });
  assert.deepEqual(splitBannerName('圓桌功勳冊'), { title: '圓桌功勳冊', type: '' });
});
