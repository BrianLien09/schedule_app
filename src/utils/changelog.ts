import raw from '@/data/changelog.json';

export type ReleaseLevel = 'major' | 'minor' | 'patch';

/** 條列分類：新增功能、改善體驗、問題修正 */
export type ItemType = 'added' | 'improved' | 'fixed';

export interface ReleaseItem {
  type: ItemType;
  text: string;
}

export interface ReleaseCommit {
  hash: string;
  subject: string;
}

export interface Release {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  level: ReleaseLevel;
  title: string;
  items: ReleaseItem[];
  commits: ReleaseCommit[];
}

export interface MonthActivity {
  /** YYYY-MM */
  month: string;
  counts: Record<ItemType, number>;
}

export const ITEM_TYPES: readonly ItemType[] = ['added', 'improved', 'fixed'];

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 圖表最多顯示幾個月，再多手機上就點不到了 */
const CHART_MONTHS = 12;

/** 冒號前超過這個字數就不當成重點，避免整句都變粗體 */
const MAX_LEAD_LENGTH = 16;

// ========== 讀取與檢查 ==========

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isString = (value: unknown): value is string => typeof value === 'string';
const isLevel = (value: unknown): value is ReleaseLevel => value === 'major' || value === 'minor' || value === 'patch';
const isItemType = (value: unknown): value is ItemType => ITEM_TYPES.some((type) => type === value);

/**
 * 把 changelog.json 轉成有型別的版本清單
 *
 * 檔案由 npm run changelog 產生，但也可能被手動改壞；
 * 格式不對的版本直接略過，不讓整頁打不開。
 */
export function parseReleases(data: unknown): Release[] {
  if (!isRecord(data) || !Array.isArray(data.versions)) return [];

  return data.versions.flatMap((entry: unknown): Release[] => {
    if (!isRecord(entry)) return [];
    const { version, date, level, title } = entry;
    if (!isString(version) || !isString(date) || !isLevel(level) || !isString(title)) return [];

    const items = (Array.isArray(entry.items) ? entry.items : []).flatMap((item: unknown): ReleaseItem[] => (
      isRecord(item) && isItemType(item.type) && isString(item.text) ? [{ type: item.type, text: item.text }] : []
    ));
    const commits = (Array.isArray(entry.commits) ? entry.commits : []).flatMap((commit: unknown): ReleaseCommit[] => (
      isRecord(commit) && isString(commit.hash) && isString(commit.subject)
        ? [{ hash: commit.hash, subject: commit.subject }]
        : []
    ));
    return [{ version, date, level, title, items, commits }];
  });
}

/** 所有版本，新到舊 */
export const RELEASES: Release[] = parseReleases(raw);

// ========== 顯示用的整理 ==========

/** 日誌是長期紀錄，日期要帶年份，跨年後才分得清楚 */
export function formatReleaseDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
  return `${year}年${month}月${day}日（${weekday}）`;
}

/** 「重點：說明」拆成兩段；沒有重點的整句放在 body */
export function splitLead(text: string): { lead: string | null; body: string } {
  const index = text.indexOf('：');
  if (index <= 0 || index > MAX_LEAD_LENGTH) return { lead: null, body: text };
  return { lead: text.slice(0, index), body: text.slice(index + 1) };
}

/** 依分類與月份篩選；選了分類時只留下那一類的條列 */
export function filterReleases(releases: Release[], type: ItemType | 'all', month: string | null): Release[] {
  return releases
    .filter((release) => month === null || release.date.startsWith(month))
    .map((release) => (type === 'all' ? release : { ...release, items: release.items.filter((item) => item.type === type) }))
    .filter((release) => type === 'all' || release.items.length > 0);
}

/**
 * 統計每個月更新了幾項，舊到新
 *
 * 中間沒有更新的月份也要補 0，不然圖上看不出停了多久。
 */
export function monthlyActivity(releases: Release[]): MonthActivity[] {
  if (releases.length === 0) return [];
  const months = releases.map((release) => release.date.slice(0, 7)).sort();
  const [firstYear, firstMonth] = months[0].split('-').map(Number);
  const [lastYear, lastMonth] = months[months.length - 1].split('-').map(Number);
  const total = (lastYear - firstYear) * 12 + (lastMonth - firstMonth) + 1;

  const activity = Array.from({ length: total }, (_, index): MonthActivity => {
    const offset = firstMonth - 1 + index;
    const year = firstYear + Math.floor(offset / 12);
    return {
      month: `${year}-${String((offset % 12) + 1).padStart(2, '0')}`,
      counts: { added: 0, improved: 0, fixed: 0 },
    };
  });

  const byMonth = new Map(activity.map((entry) => [entry.month, entry]));
  releases.forEach((release) => {
    const entry = byMonth.get(release.date.slice(0, 7));
    release.items.forEach((item) => {
      if (entry) entry.counts[item.type] += 1;
    });
  });
  return activity.slice(-CHART_MONTHS);
}
