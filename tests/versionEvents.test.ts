import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findVersionPages, parseVersionEvents } from '../workers/game-codes/src/versionEvents';

const page = (...lines: string[]): string => `
  <div>4.0「應門者」版本活動一覽</div><div class="news-time">2026/12/05</div>
  ${lines.map((line) => `<p>${line}</p>`).join('')}`;

test('讀出徵集、活動與福利，跨年的結束日算隔年', () => {
  const list = parseVersionEvents(page(
    '「一千零一聲·特別福利」登入贈送必NEW六星',
    '【開啟條件】通關主線故事1ST.01「惡童壞種」',
    '【活動時間】12/17 版本更新後 - 1/28 4:59',
    '活動2：「光影棲息處」',
    '活動時間：12/24 5:00 - 1/28 4:59',
    '「德雷克·未誓者」活動介紹',
    '【活動時間】1/7 5:00 - 1/28 4:59',
    '「存在之火」活動徵集',
    '【徵集時間】1/7 5:00 - 1/28 4:59',
    '【徵集說明】活動期間內，6星角色「德雷克（獸）」以及5星角色「空腦袋（木）」的受邀機率將大幅提升。',
  ));
  assert.equal(list.version, '4.0「應門者」');
  assert.equal(list.startsOn, '2026-12-17');
  assert.equal(list.endsAt, '2027-01-28T04:59');
  assert.deepEqual(list.events.map(({ name, kind, startsOn, featured }) => [name, kind, startsOn, featured]), [
    ['登入贈送必NEW六星', 'gift', '2026-12-17', ''],
    ['光影棲息處', 'gift', '2026-12-24', ''],
    ['德雷克·未誓者', 'event', '2027-01-07', ''],
    ['「存在之火」活動徵集', 'banner', '2027-01-07', '德雷克'],
  ]);
});

test('販售檔期不放進時間軸，沒有活動時丟錯', () => {
  const shop = ['「二十一又一」 衣著上新', '【活動時間】12/17 版本更新後 - 1/28 4:59'];
  assert.throws(() => parseVersionEvents(page(...shop)), /沒有活動時間/);
  assert.throws(() => parseVersionEvents('<p>維護中</p>'), /找不到版本名稱/);
});

test('從首頁找出版本活動一覽並去掉重複', () => {
  const link = (id: string, title: string, type: number): string => `<a class="new-item" href="page/new_${id}.html?type=${type}" title="${title}">`;
  const html = link('b', '4.0「應門者」版本活動一覽', 0) + link('c', '停機維護公告', 0) + link('b', '4.0「應門者」版本活動一覽', 2) + link('a', '3.9「前一版」版本活動一覽', 0);
  assert.deepEqual(findVersionPages(html, 'https://re1999.movergames.com/index.html'), [
    'https://re1999.movergames.com/page/new_b.html',
    'https://re1999.movergames.com/page/new_a.html',
  ]);
});
