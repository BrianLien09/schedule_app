import assert from 'node:assert/strict';
import test from 'node:test';
import { FINANCE_LINKS, getPageTitle } from '../src/config/navigation';

test('手機頂部列顯示目前頁名', () => {
  assert.equal(getPageTitle('/schedule/work'), '行程月曆');
  assert.equal(getPageTitle('/tools/salary'), '薪資計算');
  // 結尾斜線也要對得到，否則會退回品牌字
  assert.equal(getPageTitle('/games/'), '遊戲攻略');
});

test('財務頁的頁名跟選單同一份來源', () => {
  for (const { href, label } of FINANCE_LINKS) {
    assert.equal(getPageTitle(href), label);
  }
});

test('首頁與未知路徑交給品牌字', () => {
  assert.equal(getPageTitle('/'), null);
  assert.equal(getPageTitle('/unknown'), null);
});
