import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GuideInput } from '../src/data/gameGuides';
import seed from '../src/data/seeds/hsrGuides.json';
import { getGameProfile } from '../src/data/gameProfiles';
import { buildTaptapGuides } from '../src/utils/guideImport';
import { readHsrTitle } from '../src/utils/hsrGuideTitle';

test('標題裡的版本優先於發文時的版本標籤', () => {
  assert.equal(readHsrTitle('【V4.7攻略】4.8全版本活动日历丨来自胶卷的旅客').version, '4.8');
  assert.equal(readHsrTitle('【V4.7攻略】星铁V4.8丨前瞻福利资讯省流版汇总').version, '4.8');
  assert.equal(readHsrTitle('【V4.4攻略】姬子·启行攻略丨全方位养成').version, '4.4');
});

test('讀出角色名與分類，多位角色合寫的不當成角色名', () => {
  const read = (title: string): string[] => {
    const { category, name } = readHsrTitle(title);
    return [category, name];
  };
  assert.deepEqual(read('【V4.6攻略】贝壳女士丨真珠攻略丨超详细全方位养成'), ['角色養成', '真珠']);
  assert.deepEqual(read('【V4.7攻略】奇缘·景元复刻抽取建议＆养成速查'), ['抽取建議', '景元']);
  assert.deepEqual(read('【V4.3攻略】开拓同行『姬子启行』抽取建议'), ['抽取建議', '姬子·启行']);
  assert.deepEqual(read('【V4.6攻略】狼火爻复刻抽取建议＆欢愉体系养成速查'), ['抽取建議', '']);
  assert.deepEqual(read('【V4.7攻略】货币战争S2丨开拓姬子：星铁自己的比尔吉沃特'), ['貨幣戰爭', '']);
});

test('星神★阿哈的星號保留，其他表情符號拿掉', () => {
  const item = { id: '1', title: '【V4.7攻略】虚照女士丨星神★阿哈攻略丨养成🐟', summary: '', cover: '' };
  const [guide] = buildTaptapGuides({ type: 'daymate-taptap', version: 1, collectionTitle: '', items: [item] }, 'hsr', (text) => text, 1);
  assert.equal(guide.characterName, '星神★阿哈');
});

test('種子資料 56 篇不重複，分類都在崩鐵的選項內', () => {
  const guides = seed as GuideInput[];
  assert.equal(new Set(guides.map((guide) => guide.sourceId)).size, 56);
  assert.ok(guides.every((guide) => guide.gameId === 'hsr' && guide.coverUrl && getGameProfile('hsr').categories.includes(guide.category)));
});
