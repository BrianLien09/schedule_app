import { addDays, dateKey, decodeEntities } from './html';

/**
 * 解析官網「X.X「版本名」版本活動一覽」公告
 *
 * 公告是一段一段的純文字，規律是「標題行 → 【活動時間】或【徵集時間】」，
 * 所以逐行讀，看到時間就往上找最近的標題。
 */

export type VersionEventKind = 'banner' | 'event' | 'gift';

export interface VersionEvent {
  name: string;
  kind: VersionEventKind;
  startsOn: string;
  /** 結束時間（台灣時間），例如 2027-01-28T04:59 */
  endsAt: string;
  /** 沒有確切結束日時，公告上的原文，例如「5.0版本結束前」 */
  endsLabel?: string;
  /** 徵集才有：機率提升的六星角色 */
  featured: string;
}

export interface VersionEventList {
  /** 例如 4.0「應門者」 */
  version: string;
  startsOn: string;
  endsAt: string;
  events: VersionEvent[];
}

const TIME_LINE = /^【?(?:活動時間|徵集時間)】?[:：]?\s*(\d{1,2})\/(\d{1,2})\s*(?:版本更新後|\d{1,2}:\d{2})?\s*[-–~～]\s*(\d{1,2})\/(\d{1,2})\s*(\d{1,2}:\d{2})?/;
/** 販售類的檔期很多又都跟版本同長，放進時間軸只會蓋掉真正要玩的活動 */
const SHOP_TITLE = /衣著|新品上架|主題套裝/;

// ========== 首頁：找出公告網址 ==========

/** 官網每個版本都會開新網址，所以從首頁的公告清單找，由新到舊 */
export function findVersionPages(html: string, baseUrl: string): string[] {
  const urls = [...html.matchAll(/<a\b[^>]*>/g)].flatMap(([tag]) => {
    const title = /title="([^"]*)"/.exec(tag)?.[1] ?? '';
    const href = /href="([^"?]*)/.exec(tag)?.[1];
    return href && decodeEntities(title).includes('版本活動一覽') ? [new URL(href, baseUrl).href] : [];
  });
  return [...new Set(urls)];
}

// ========== 公告內文 ==========

function toLines(html: string): string[] {
  return decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>|<\/(?:p|div|li|h\d)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  ).split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function isTitle(line: string): boolean {
  return /^(?:活動\d+[:：]\s*)?「/.test(line);
}

function readTitle(line: string): { name: string; kind: VersionEventKind } {
  const isNested = /^活動\d+/.test(line);
  const text = line.replace(/^活動\d+[:：]\s*/, '').replace(/活動介紹$|說明$/, '').trim();
  const kind = /徵集$/.test(text) ? 'banner' : isNested || /^「[^」]*福利/.test(text) ? 'gift' : 'event';

  // 「一千零一聲·特別福利」登入贈送六星：引號裡是系列名，後面才是重點；沒有後半段時取系列名的最後幾段
  const gift = /^「[^」]*?福利(?:·([^」]*))?」(.*)$/.exec(text);
  const name = gift ? (gift[2].trim() || gift[1] || text) : text;
  return { name: name.replace(/^「([^」]*)」$/, '$1').trim(), kind };
}

/** 公告只寫月/日，年份用發布日推：比發布日早超過一個月就是明年 */
function resolveDate(month: number, day: number, notBefore: string): string {
  const year = Number(notBefore.slice(0, 4));
  const key = dateKey(year, month, day);
  return key < notBefore ? dateKey(year + 1, month, day) : key;
}

/**
 * @throws 讀不到任何活動時丟錯，讓前端顯示抓取失敗，而不是誤顯示成「沒有活動」
 */
export function parseVersionEvents(html: string): VersionEventList {
  const lines = toLines(html);
  const version = lines.map((line) => /^(.+?)\s*版本活動一覽$/.exec(line)?.[1]).find(Boolean);
  const published = lines.map((line) => /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(line)).find(Boolean);
  if (!version || !published) throw new Error('找不到版本名稱或發布日，官網公告格式可能改了');
  const earliest = addDays(dateKey(Number(published[1]), Number(published[2]), Number(published[3])), -30);

  const events: VersionEvent[] = [];
  let title = '';
  for (const line of lines) {
    if (isTitle(line)) {
      title = line;
      continue;
    }

    const time = TIME_LINE.exec(line);
    if (time && title && !SHOP_TITLE.test(title)) {
      const startsOn = resolveDate(Number(time[1]), Number(time[2]), earliest);
      const endsOn = resolveDate(Number(time[3]), Number(time[4]), startsOn);
      events.push({ ...readTitle(title), startsOn, endsAt: `${endsOn}T${(time[5] ?? '23:59').padStart(5, '0')}`, featured: '' });
      // 同一個標題只取第一個時間，後面多半是補充說明
      title = '';
      continue;
    }

    const last = events[events.length - 1];
    if (last?.kind === 'banner' && !last.featured) {
      last.featured = /6星角色「([^」（(]+)/.exec(line)?.[1] ?? '';
    }
  }
  if (events.length === 0) throw new Error('公告裡沒有活動時間，官網公告格式可能改了');

  return {
    version,
    startsOn: events.map((event) => event.startsOn).sort()[0],
    endsAt: events.map((event) => event.endsAt).sort().reverse()[0],
    events,
  };
}
