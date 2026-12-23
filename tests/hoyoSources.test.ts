import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHoyoVersion, readAnnouncements } from '../workers/game-codes/src/hoyoAnnouncements';
import { parseHoyoCodes } from '../workers/game-codes/src/hoyoCodes';

// ========== 縮小版公告，格式照官方 API ==========

const t = (value: string): string => `&lt;t class="t_gl"&gt;${value}&lt;/t&gt;`;
const p = (...lines: string[]): string => lines.map((line) => `<p style="white-space: pre-wrap;">${line}</p>`).join('');

const UPDATE = {
  title: '4.8版本「來自膠捲的旅客」版本更新說明',
  content: p(
    `4.8版本的持續時間為4.8版本更新後 - ${t('2027/02/01 06:00:00')}。`,
    `${t('2026/12/23 06:00:00')}開始，預計5個小時完成。`,
    '5.全新場景', '■異容所',
    '6.全新活動',
    '■交錯的旋律', '活動期間，開拓者登入遊戲，即可免費領取。', '活動時間：4.8版本更新後 - 5.0版本結束前',
    '■收容，從骰開始', `活動時間：${t('2027/01/13 12:00:00')} - ${t('2027/02/01 03:59:00')}`,
    '7.其他內容', '■玩法',
    '混沌回憶•往生蓮華', `${t('2027/01/25 04:00:00')} - ${t('2027/03/08 03:59:00')}`,
  ),
};
const banner = (version: string, name: string, character: string) => ({
  title: `${version}版本活動躍遷（其一）`,
  content: p(
    `「${name}」角色活動躍遷期間，限定五星角色「${character}（記憶•風）」，四星角色「佩拉（虛無•冰）」躍遷成功機率限時提升。`,
    '活動時間', '機率提升-五星角色', `${version}版本更新後 - ${t('2027/01/13 11:59:00')}`,
  ),
});
const payload = (...list: object[]) => ({ data: { list: [UPDATE], pic_list: list } });

test('官方公告整理成版本起訖、躍遷、活動與福利', () => {
  const result = parseHoyoVersion(readAnnouncements(payload(banner('4.8', '晴音和鳴', '知更鳥•晴歌'))));
  assert.equal(result.version, '4.8「來自膠捲的旅客」');
  assert.equal(result.startsOn, '2026-12-23');
  assert.equal(result.endsAt, '2027-02-01T06:00');
  assert.deepEqual(result.events, [
    // 間隔號統一成「·」，才能跟攻略的角色名對上
    { name: '「晴音和鳴」角色躍遷', kind: 'banner', startsOn: '2026-12-23', endsAt: '2027-01-13T11:59', featured: '知更鳥·晴歌' },
    { name: '交錯的旋律', kind: 'gift', startsOn: '2026-12-23', endsAt: '2027-02-01T06:00', endsLabel: '5.0版本結束前', featured: '' },
    { name: '收容，從骰開始', kind: 'event', startsOn: '2027-01-13', endsAt: '2027-02-01T03:59', featured: '' },
    { name: '混沌回憶·往生蓮華', kind: 'event', startsOn: '2027-01-25', endsAt: '2027-03-08T03:59', featured: '' },
  ]);
});

test('下一版提早公告的躍遷先不列，公告改版時丟錯而不是回空清單', () => {
  const result = parseHoyoVersion(readAnnouncements(payload(banner('5.0', '新卡池', '新角色'))));
  assert.equal(result.events.some((event) => event.kind === 'banner'), false);
  assert.throws(() => parseHoyoVersion(readAnnouncements({ data: null })), /找不到版本更新說明/);
});

test('兌換碼只留驗證有效的，新的排前面，不猜日期', () => {
  const codes = [
    { id: 13, code: 'STARRAILGIFT', status: 'OK', rewards: '50 stellar jade, 10k credits' },
    { id: 99, code: 'EXPIRED', status: 'NOT_OK', rewards: '' },
    { id: 581, code: 'OMEGA', status: 'OK', rewards: '' },
  ];
  assert.deepEqual(parseHoyoCodes({ codes }).codes, [
    { code: 'OMEGA', confirmedOn: null, expiresOn: null, note: '' },
    { code: 'STARRAILGIFT', confirmedOn: null, expiresOn: null, note: '星瓊 ×50' },
  ]);
  assert.deepEqual(parseHoyoCodes({ codes: [] }).codes, []);
  assert.throws(() => parseHoyoCodes({ error: 'x' }), /格式/);
});
