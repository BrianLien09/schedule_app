import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBahamutCodes } from '../workers/game-codes/src/bahamut';

/** 依照巴哈文章的實際結構縮短：標題列、欄名列、資料列，三個伺服器接在同一張表 */
const row = (...cells: string[]): string => `<tr>\n${cells.map((cell) => `<td align=center><font size="3">${cell}</font></td>`).join('\n')}\n</tr>`;
const page = (taiwanRows: string): string => `
  <div>全服兌換碼最終測試日：12/4<br></div>
  <table>
    ${row('<b>台</b><b>服</b>')}
    ${row('', '更新日', '兌換期限')}
    ${taiwanRows}
    ${row('<b>日</b><b>服</b>')}
    ${row('JPONLY', '12/1', '')}
  </table>`;

test('只取台服，讀出期限、備註與最終測試日', () => {
  const html = page(row('QVPVWPWX', '12/21', '*週一補給福利<br><font>12/21~12/27</font>') + row('將聖杯打碎在過去', '12/18', ''));
  assert.deepEqual(parseBahamutCodes(html, '2026-12-23'), {
    codes: [
      { code: 'QVPVWPWX', confirmedOn: '2026-12-21', expiresOn: '2026-12-27', note: '週一補給福利' },
      { code: '將聖杯打碎在過去', confirmedOn: '2026-12-18', expiresOn: null, note: '' },
    ],
    lastTestedOn: '2026-12-04',
  });
});

test('跨年時更新日算去年、期限算今年', () => {
  const [code] = parseBahamutCodes(page(row('NEWYEAR', '12/28', '12/28~1/3')), '2027-01-02').codes;
  assert.equal(code.confirmedOn, '2026-12-28');
  assert.equal(code.expiresOn, '2027-01-03');
});

test('找不到台服表格要丟錯，不能回空清單', () => {
  assert.throws(() => parseBahamutCodes('<html><body>維護中</body></html>', '2026-12-23'), /找不到台服/);
});
