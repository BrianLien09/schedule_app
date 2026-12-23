import type { GuideInput } from '@/data/gameGuides';

/**
 * 從「摸魚筆記」的標題讀出崩鐵攻略資料
 *
 * 這位作者的摘要是問候語，沒有屬性表，能用的資訊都在標題。
 * 分類也看標題而不是看合集，因為前瞻合集裡混了抽取建議和日曆。
 */
export interface HsrGuideTitle {
  category: GuideInput['category'];
  /** 認不出單一角色時是空字串 */
  name: string;
  title: string;
  version: string;
}

/** 好幾位角色合在一起的暱稱，不能當成角色名 */
const GROUP_NAMES = ['狼火爻'];
/** 同一位角色在不同篇少打了間隔號 */
const NAME_FIXES: Record<string, string> = { 姬子启行: '姬子·启行', 丹恒腾荒: '丹恒·腾荒' };

function readCategory(title: string): GuideInput['category'] {
  if (title.includes('货币战争')) return '貨幣戰爭';
  if (title.includes('日历')) return '活動日曆';
  if (title.includes('前瞻')) return '前瞻匯總';
  if (title.includes('抽取')) return '抽取建議';
  return '角色養成';
}

function readName(title: string): string {
  const raw = /『([^』]+)』/.exec(title)?.[1]
    // 「奇缘·」是復刻躍遷的系列名，不是角色名的一部分
    ?? /^(?:奇缘·)?([^丨]+?)复刻/.exec(title)?.[1]
    ?? title.split('丨').map((part) => /^(.+)攻略$/.exec(part.trim())?.[1]).find(Boolean)
    ?? '';
  const name = NAME_FIXES[raw] ?? raw;
  return /[＆&]/.test(name) || GROUP_NAMES.includes(name) ? '' : name;
}

export function readHsrTitle(raw: string): HsrGuideTitle {
  // 開頭的【V4.7攻略】是發文時的版本，內文寫的「V4.8」「4.8全版本」才是攻略對應的版本
  const tag = /^【V?(\d+\.\d+)[^】]*】/.exec(raw);
  const title = raw.slice(tag?.[0].length ?? 0).trim();
  const version = /(?:V|^)(\d+\.\d+)/.exec(title)?.[1] ?? tag?.[1] ?? '';

  const category = readCategory(title);
  const name = category === '角色養成' || category === '抽取建議' ? readName(title) : '';
  const label = category === '抽取建議' ? `${title.includes('复刻') ? '复刻' : ''}抽取建议` : '养成攻略';
  return { category, name, version, title: name ? `${name}｜${label}` : title.replace(/\s*丨\s*/g, '｜') };
}
