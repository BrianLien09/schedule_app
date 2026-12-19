import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOLDINGS_GROUP_ID, UNGROUPED_ID, type StockHolding, type StockWatch } from '../src/data/expenses';
import {
  applyQuote,
  buildWatchSections,
  dayProfit,
  dayRangePosition,
  formatPrice,
  needsPriceSync,
  priceTrack,
  quoteTimeLabel,
  searchStocks,
  sharesLabel,
  signedChange,
  targetGap,
  validateGroupName,
  type StockListEntry,
  type StockQuote,
} from '../src/utils/stocks';
import {
  dailyToQuote,
  isListableSymbol,
  isMarketOpen,
  misToQuote,
  normalizeTpex,
  normalizeTwse,
  parseSymbols,
  pickMisPrice,
  rocDateToKey,
} from '../workers/stock-quote/src/twse';

// ========== 共用測試資料 ==========

const LIST: StockListEntry[] = [
  ['2330', '台積電', 'tse'],
  ['2330R', '台積甲', 'tse'],
  ['6488', '環球晶', 'otc'],
  ['0050', '元大台灣50', 'tse'],
  ['00679B', '元大美債20年', 'otc'],
  ['4441', '振大環球', 'tse'],
];

const HOLDING: StockHolding = {
  id: 'h1',
  symbol: '2330',
  name: '台積電',
  shares: 100,
  avgCost: 2000,
  price: 2050,
  priceUpdatedAt: '2026-12-17',
  note: '',
  createdAt: 0,
};

const QUOTE: StockQuote = {
  symbol: '2330',
  name: '台積電',
  market: 'tse',
  price: 2125,
  prevClose: 2090,
  change: 35,
  changeRatio: 35 / 2090,
  open: 2155,
  high: 2165,
  low: 2105,
  date: '2026-12-18',
  time: '13:30:00',
  source: 'mis',
};

// ========== Worker：資料解析 ==========

test('代號過濾：留股票與 ETF，濾掉權證', () => {
  for (const symbol of ['2330', '0050', '00679B', '006208', '00631L', '020011']) {
    assert.equal(isListableSymbol(symbol), true, symbol);
  }
  for (const symbol of ['030001', '700123', '23', 'ABCD', '2330R']) {
    assert.equal(isListableSymbol(symbol), false, symbol);
  }
});

test('民國日期轉西元', () => {
  assert.equal(rocDateToKey('1151218'), '2026-12-18');
  assert.equal(rocDateToKey('991231'), '2010-12-31');
  assert.equal(rocDateToKey('abc'), '');
});

test('MIS 盤中沒成交時依序退回上一筆、買價、昨收', () => {
  assert.equal(pickMisPrice({ c: '2330', n: '台積電', ex: 'tse', z: '2125.0000', y: '2090' }), 2125);
  assert.equal(pickMisPrice({ c: '2330', n: '台積電', ex: 'tse', z: '-', pz: '2120.0000', y: '2090' }), 2120);
  assert.equal(pickMisPrice({ c: '2330', n: '台積電', ex: 'tse', z: '-', b: '2115.0000_2110.0000_', y: '2090' }), 2115);
  assert.equal(pickMisPrice({ c: '2330', n: '台積電', ex: 'tse', z: '-', b: '-', a: '-', y: '2090.0000' }), 2090);
  assert.equal(pickMisPrice({ c: '2330', n: '台積電', ex: 'tse', z: '-' }), null);
});

test('MIS 轉報價：算出漲跌與日期格式', () => {
  const quote = misToQuote({ c: '0050', n: '元大台灣50', ex: 'tse', z: '90.0000', y: '89.9500', d: '20261218', t: '13:30:00' });
  assert.ok(quote);
  assert.equal(quote.price, 90);
  assert.equal(quote.change, 0.05);
  assert.equal(quote.date, '2026-12-18');
  assert.equal(quote.source, 'mis');
  // 開高低沒帶或是「-」時是 null，前端才知道不畫今日區間
  assert.equal(quote.high, null);
  const traded = misToQuote({ c: '2330', n: '台積電', ex: 'tse', z: '2125', y: '2090', o: '2155.0000', h: '2165.0000', l: '-' });
  assert.equal(traded?.open, 2155);
  assert.equal(traded?.high, 2165);
  assert.equal(traded?.low, null);
  assert.equal(misToQuote({ c: 'X', n: 'X', ex: 'xxx', z: '1' }), null);
});

test('每日收盤資料：上市與上櫃欄位不同，整理成同一格式', () => {
  const twse = normalizeTwse([
    { Code: '2330', Name: '台積電', ClosingPrice: '2125.00', Change: '35.0000', Date: '1151218' },
    { Code: '030001', Name: '某權證', ClosingPrice: '1.2', Change: '0', Date: '1151218' },
    { Code: '00625K', Name: '富邦上証+R', ClosingPrice: '', Change: '0.0000', Date: '1151218' },
  ]);
  assert.deepEqual(twse.map((row) => row.symbol), ['2330', '00625K']);
  assert.equal(twse[1].close, null);

  const tpex = normalizeTpex([
    { SecuritiesCompanyCode: '6488', CompanyName: '環球晶', Close: '529.00', Change: '-4.00 ', Date: '1151218' },
  ]);
  assert.equal(tpex[0].market, 'otc');
  assert.equal(tpex[0].change, -4);

  const quote = dailyToQuote(tpex[0]);
  assert.ok(quote);
  assert.equal(quote.prevClose, 533);
  assert.equal(quote.source, 'daily');
  assert.equal(dailyToQuote(twse[1]), null);
});

test('symbols 參數：去重、轉大寫、濾掉亂打的', () => {
  assert.deepEqual(parseSymbols('2330, 0050,2330,abc,00679b'), ['2330', '0050', '00679B']);
  assert.deepEqual(parseSymbols(null), []);
});

test('盤中判斷用台灣時間', () => {
  // 2026-12-18 是週五；UTC 01:00 = 台灣 09:00
  assert.equal(isMarketOpen(new Date('2026-12-18T01:00:00Z')), true);
  assert.equal(isMarketOpen(new Date('2026-12-18T05:35:00Z')), true);
  assert.equal(isMarketOpen(new Date('2026-12-18T05:40:00Z')), false);
  assert.equal(isMarketOpen(new Date('2026-12-18T00:59:00Z')), false);
  // 週六
  assert.equal(isMarketOpen(new Date('2026-12-19T02:00:00Z')), false);
});

// ========== 前端：自動補全與損益 ==========

test('搜尋：代號完全相同排第一，特別股排後面', () => {
  assert.deepEqual(searchStocks(LIST, '2330').map((entry) => entry[0]), ['2330', '2330R']);
});

test('搜尋：用名稱找，開頭相同優先於包含', () => {
  assert.deepEqual(searchStocks(LIST, '環球').map((entry) => entry[0]), ['6488', '4441']);
  assert.deepEqual(searchStocks(LIST, '美債').map((entry) => entry[0]), ['00679B']);
  assert.deepEqual(searchStocks(LIST, '00679b').map((entry) => entry[0]), ['00679B']);
  assert.deepEqual(searchStocks(LIST, '  '), []);
});

test('套用報價：價格與日期換成報價，其他欄位不動', () => {
  const live = applyQuote(HOLDING, QUOTE);
  assert.equal(live.price, 2125);
  assert.equal(live.priceUpdatedAt, '2026-12-18');
  assert.equal(live.avgCost, 2000);
  assert.equal(applyQuote(HOLDING, undefined), HOLDING);
});

test('今日損益 = 股數 × 漲跌', () => {
  assert.equal(dayProfit(HOLDING, QUOTE), 3500);
  assert.equal(dayProfit(HOLDING, undefined), 0);
});

test('寫回備用股價：價格或日期有變才寫，比記錄舊的報價不蓋掉', () => {
  assert.equal(needsPriceSync(HOLDING, QUOTE), true);
  const synced = { ...HOLDING, price: 2120, priceUpdatedAt: '2026-12-18' };
  assert.equal(needsPriceSync(synced, QUOTE), true);
  assert.equal(needsPriceSync({ ...synced, price: 2125 }, QUOTE), false);
  // 使用者手動填了更新日期的價格，舊報價不覆蓋
  assert.equal(needsPriceSync({ ...HOLDING, priceUpdatedAt: '2026-12-19' }, QUOTE), false);
  assert.equal(needsPriceSync(HOLDING, undefined), false);
});

test('報價時間與漲跌文字', () => {
  assert.equal(quoteTimeLabel(QUOTE, true), '13:30');
  assert.equal(quoteTimeLabel(QUOTE, false), '12/18 收盤');
  assert.equal(signedChange(35), '+35');
  assert.equal(signedChange(-0.06), '-0.06');
  assert.equal(signedChange(0), '0');
});

// ========== 視覺化輔助 ==========

test('股數換成張數', () => {
  assert.equal(sharesLabel(100), '100 股');
  assert.equal(sharesLabel(3000), '3 張');
  assert.equal(sharesLabel(2300), '2 張 300 股');
});

test('股價千分位、最多兩位小數', () => {
  assert.equal(formatPrice(2125), '2,125');
  assert.equal(formatPrice(26.5), '26.5');
  assert.equal(formatPrice(189.355), '189.36');
});

test('成交均價 → 現價軌道：兩端留白，價格相同時放中間', () => {
  const up = priceTrack(1980, 2125);
  assert.ok(Math.abs(up.costAt - 0.12) < 1e-9);
  assert.ok(Math.abs(up.priceAt - 0.88) < 1e-9);
  const down = priceTrack(560, 529);
  assert.ok(down.priceAt < down.costAt);
  assert.deepEqual(priceTrack(100, 100), { costAt: 0.5, priceAt: 0.5 });
});

test('今日區間位置：最低 0、最高 1，沒有開高低就不畫', () => {
  assert.ok(Math.abs((dayRangePosition(QUOTE) ?? -1) - 1 / 3) < 1e-9);
  assert.equal(dayRangePosition({ ...QUOTE, high: null }), null);
  assert.equal(dayRangePosition({ ...QUOTE, high: 2125, low: 2125 }), 0.5);
});

test('距離目標價：正數是還沒跌到，負數是已經低於目標', () => {
  assert.ok(Math.abs((targetGap(2100, 2000) ?? 0) - 0.05) < 1e-9);
  assert.ok((targetGap(1900, 2000) ?? 0) < 0);
  assert.equal(targetGap(2100, 0), null);
});

// ========== 關注清單分組 ==========

const watchOf = (id: string, symbol: string, groupId: string, targetPrice = 0): StockWatch => ({
  id, symbol, name: symbol, groupId, targetPrice, note: '', createdAt: 0,
});

test('分組：持股自動進庫存，順序是庫存 → 自訂群組 → 未分組', () => {
  const sections = buildWatchSections(
    [{ symbol: '2330', name: '台積電' }, { symbol: '2330', name: '台積電' }],
    [watchOf('w1', '2882', 'fin'), watchOf('w2', '0050', UNGROUPED_ID)],
    [{ id: 'fin', name: '金融股' }, { id: 'etf', name: 'ETF' }],
  );
  assert.deepEqual(sections.map((section) => section.name), ['庫存', '金融股', 'ETF', '未分組']);
  // 同一檔分兩筆買，庫存只出現一張
  assert.equal(sections[0].items.length, 1);
  assert.equal(sections[0].items[0].watch, null);
  assert.equal(sections[0].items[0].owned, true);
  // 空的自訂群組也要顯示
  assert.equal(sections[2].items.length, 0);
});

test('分組：持股的目標價跟著帶進庫存卡片', () => {
  const sections = buildWatchSections(
    [{ symbol: '2330', name: '台積電' }],
    [watchOf('w1', '2330', HOLDINGS_GROUP_ID, 2000)],
    [],
  );
  assert.equal(sections.length, 1);
  assert.equal(sections[0].items[0].watch?.targetPrice, 2000);
  assert.equal(sections[0].items[0].key, 'w1');
});

test('分組：群組被刪、持股已賣掉的關注退回未分組，不會消失', () => {
  const sections = buildWatchSections(
    [],
    [watchOf('w1', '2882', 'deleted'), watchOf('w2', '2330', HOLDINGS_GROUP_ID, 2000)],
    [],
  );
  assert.deepEqual(sections.map((section) => section.id), [UNGROUPED_ID]);
  assert.deepEqual(sections[0].items.map((item) => item.symbol), ['2882', '2330']);
});

test('群組名稱檢查', () => {
  const groups = [{ id: 'a', name: '金融股' }];
  assert.equal(validateGroupName('ETF', groups), null);
  assert.match(validateGroupName('  ', groups) ?? '', /空白/);
  assert.match(validateGroupName('金融股', groups) ?? '', /已經有/);
  assert.equal(validateGroupName('金融股', groups, 'a'), null);
  assert.match(validateGroupName('庫存', groups) ?? '', /內建/);
});
