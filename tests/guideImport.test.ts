import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameGuide, GuideInput } from '../src/data/gameGuides';
import seed from '../src/data/seeds/reverse1999Guides.json';
import { countAfflatus } from '../src/utils/guideFilters';
import { buildTaptapGuides, parseTaptapPayload, planImport } from '../src/utils/guideImport';
import { resolveResonance } from '../src/utils/resonance';

const SUMMARY = '烏爾里希｜Ulrich\n星级：☆☆☆☆☆☆\n灵感：智\n创伤：现实创伤\n定位：输出/辅助\n4.1版本上半';

const stored = (guide: Partial<GameGuide>): GameGuide => ({
  id: 'old', gameId: 'reverse-1999', title: '自己取的標題', url: '', category: '角色攻略', priority: 5,
  tags: [], completed: false, order: 1, createdAt: '', updatedAt: '', ...guide,
});

test('從標題與摘要讀出角色資料，並修正會轉錯的專名', () => {
  const [guide] = buildTaptapGuides(
    { type: 'daymate-taptap', version: 1, collectionTitle: '', items: [{ id: '9', title: '『烏爾里希』狂想攻略', summary: SUMMARY, cover: 'https://evil.example/a.jpg' }] },
    'reverse-1999',
    // 模擬字典把「里」誤轉成「裡」
    (text) => text.replaceAll('里', '裡'),
    100,
  );
  assert.equal(guide.characterName, '烏爾里希');
  assert.equal(guide.category, '角色狂想');
  assert.equal(guide.rarity, 6);
  assert.deepEqual(guide.afflatus, ['智']);
  assert.equal(guide.version, '4.1');
  // 不是 TapTap 圖床的封面不收
  assert.equal(guide.coverUrl, undefined);
});

test('原文的多組共鳴碼連同擺法說明一起保留，格式不對的資料不收', () => {
  const item = { id: '9', title: '『梁月』養成攻略', summary: '', cover: '', codes: [{ label: '※共鸣1️⃣0️⃣『主暴击副攻击』摆法：', code: 'AjhFNAI0ADwgPDA6BCkF' }] };
  const [guide] = buildTaptapGuides({ type: 'daymate-taptap', version: 1, collectionTitle: '', items: [item] }, 'reverse-1999', (text) => text, 1);
  assert.deepEqual(guide.resonanceCodes, [{ label: '共鸣10 主暴击副攻击', code: 'AjhFNAI0ADwgPDA6BCkF' }]);

  const broken = { type: 'daymate-taptap', items: [{ ...item, codes: [{ label: '', code: '<script>' }] }] };
  assert.equal(parseTaptapPayload(JSON.stringify(broken)), null);
});

test('沒有共鳴碼的舊攻略改用同角色最新一篇，並標明出處', () => {
  const codes = [{ label: '共鳴10', code: 'AjhFNAI0ADwgPDA6BCkF' }];
  const old = stored({ id: '1', characterName: '梁月' });
  const latest = stored({ id: '2', title: '梁月｜狂想攻略', characterName: '梁月', order: 5, resonanceCodes: codes });
  assert.deepEqual(resolveResonance(old, [old, latest]), { codes, borrowedFrom: '梁月｜狂想攻略' });
  assert.equal(resolveResonance(latest, [old, latest]).borrowedFrom, '');
  assert.deepEqual(resolveResonance(stored({ id: '3', characterName: '露西' }), [latest]).codes, []);
});

test('匯入時略過重複，舊攻略只補欄位、不蓋掉自己寫的內容', () => {
  const guides = seed as GuideInput[];
  const enriched = stored({ url: `${guides[0].url}?share=1`, resonanceCode: '自己的碼' });
  const imported = stored({ id: 'imported', url: guides[1].url, sourceId: guides[1].sourceId, resonanceCodes: guides[1].resonanceCodes });
  const plan = planImport(guides, [enriched, imported]);

  assert.equal(plan.toCreate.length, guides.length - 2);
  assert.equal(plan.skipped, 1);
  assert.equal(plan.toEnrich[0].id, 'old');
  assert.equal('resonanceCode' in plan.toEnrich[0].updates, false);
  assert.equal('title' in plan.toEnrich[0].updates, false);
});

test('初始資料共 115 篇，網址不重複，而且都有名稱與屬性', () => {
  const guides = seed as GuideInput[];
  assert.equal(guides.length, 115);
  assert.equal(new Set(guides.map((guide) => guide.url)).size, 115);
  // 狂想合集 24 篇，加上放在養成合集、標題卻是「狂想養成」的伊索爾德
  assert.equal(guides.filter((guide) => guide.category === '角色狂想').length, 25);
  assert.ok(guides.every((guide) => guide.characterName && guide.afflatus?.length));
});

test('同一角色有多篇攻略時，屬性統計只算一位', () => {
  const counts = countAfflatus([
    stored({ id: '1', characterName: '梁月', afflatus: ['靈'] }),
    stored({ id: '2', characterName: '梁月', afflatus: ['靈'] }),
  ]);
  assert.equal(counts.find((item) => item.afflatus === '靈')?.count, 1);
});
