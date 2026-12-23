import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectPaste, type PasteResult } from '../src/utils/smartPaste';

const TODAY = '2026-12-23';
const detect = (text: string): PasteResult => detectPaste(text, TODAY);

test('辨別單組與多組兌換碼，並讀出期限', () => {
  assert.deepEqual(detect(' QVPVWPWX '), { kind: 'codes', codes: [{ code: 'QVPVWPWX', expiresOn: '' }] });
  assert.deepEqual(detect('兌換碼：QVPVWPWX 期限 12/27\n將聖杯打碎在過去'), {
    kind: 'codes',
    codes: [{ code: 'QVPVWPWX', expiresOn: '2026-12-27' }, { code: '將聖杯打碎在過去', expiresOn: '' }],
  });
});

test('沒寫年份的一月期限在十二月貼上時算明年', () => {
  assert.deepEqual(detect('NEWYEAR2027 1/5'), { kind: 'codes', codes: [{ code: 'NEWYEAR2027', expiresOn: '2027-01-05' }] });
});

test('網址連同分享文字一起貼上時，文字當成標題', () => {
  assert.deepEqual(detect('梁月養成攻略 https://www.taptap.cn/moment/123'), {
    kind: 'link', url: 'https://www.taptap.cn/moment/123', title: '梁月養成攻略',
  });
  assert.equal(detect('https://www.taptap.cn/user/8268254/collections/821801145092541969').kind, 'taptap-collection');
});

test('辨別共鳴碼與 Markdown', () => {
  assert.equal(detect('AjhFNAI0ADwgPDA6BCkFK0QrQPQkRENBUkBB').kind, 'resonance');
  const note = detect('# 梁月配隊\n\n- 主力：梁月\n- 輔助：https://example.com/a');
  assert.equal(note.kind, 'markdown');
  assert.equal(note.kind === 'markdown' && note.title, '梁月配隊');
});

test('一般句子不會被當成兌換碼', () => {
  assert.equal(detect('今天先把梁月練到洞悉三，再去刷共鳴材料。').kind, 'markdown');
  assert.equal(detect('hello').kind, 'markdown');
  assert.equal(detect('  \n ').kind, 'empty');
});

test('書籤產生的資料會辨別成 TapTap 匯入', () => {
  const payload = { type: 'daymate-taptap', version: 1, collectionTitle: '', items: [{ id: '1', title: 'a', summary: '', cover: '' }] };
  assert.equal(detect(JSON.stringify(payload)).kind, 'taptap');
  assert.notEqual(detect(JSON.stringify({ ...payload, items: [{ id: 1 }] })).kind, 'taptap');
});
