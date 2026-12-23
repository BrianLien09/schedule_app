import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameCode, RemoteCode } from '../src/data/gameCodes';
import { deadlineLabel, mergeCodes, taipeiDateKey } from '../src/utils/gameCodes';

const TODAY = '2026-12-23';
const remote = (code: string, expiresOn: string | null): RemoteCode => ({ code, confirmedOn: '2026-12-21', expiresOn, note: '' });
const manual = (code: string, extra: Partial<GameCode> = {}): GameCode => ({
  id: code, gameId: 'reverse-1999', code, expiresOn: '', note: '', invalid: false, createdAt: '', ...extra,
});

test('期限當天仍有效，隔天自動歸到失效', () => {
  const [today] = mergeCodes([], [remote('A', TODAY)], TODAY);
  assert.equal(today.status, 'soon');
  assert.equal(deadlineLabel(today), '今天到期');
  assert.equal(mergeCodes([], [remote('A', TODAY)], '2026-12-24')[0].status, 'expired');
});

test('同一組碼大小寫不同也只留一張票，手動標註蓋過巴哈', () => {
  const views = mergeCodes([manual('together', { invalid: true })], [remote('TOGETHER', null)], TODAY);
  assert.equal(views.length, 1);
  assert.equal(views[0].status, 'expired');
  assert.equal(views[0].fromRemote, true);
});

test('快到期的排前面，期限未知排在有期限的後面', () => {
  const views = mergeCodes([manual('LATER', { expiresOn: '2027-01-20' })], [remote('UNKNOWN', null), remote('SOON', '2026-12-24')], TODAY);
  assert.deepEqual(views.map((view) => view.code), ['SOON', 'LATER', 'UNKNOWN']);
});

test('日期以台灣時間換日', () => {
  assert.equal(taipeiDateKey(new Date('2026-12-22T16:30:00Z')), '2026-12-23');
});
