import { decodeEntities } from './html';
import type { VersionEvent, VersionEventKind, VersionEventList } from './versionEvents';

/**
 * 解析 HoYoverse 遊戲內公告 API（目前只用在崩壞：星穹鐵道）
 *
 * 版本起訖、活動和高難玩法都寫在「版本更新說明」，躍遷另外寫在「活動躍遷」公告，
 * 所以先找到更新說明，再用版本號把同一版的躍遷公告挑出來。
 */

export interface HoyoAnnouncement {
  title: string;
  /** HTML 內文 */
  content: string;
}

const DATE = String.raw`(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2}):\d{2}`;
const RANGE = new RegExp(String.raw`(?:版本更新後|${DATE})\s*[-–~～]\s*(?:${DATE}|(\S*版本結束前))`);
/** 每期輪替的高難玩法，名稱自成一行，下一行就是起訖時間 */
const CHALLENGE = /^(?:末日幻影|虛構敘事|混沌回憶)[•·]\S+$/;

interface Period {
  startsOn: string;
  endsAt: string;
  endsLabel?: string;
}

// ========== API 回傳與文字處理 ==========

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** 文字公告放在 list、圖片公告（躍遷）放在 pic_list，合在一起找比較單純 */
export function readAnnouncements(payload: unknown): HoyoAnnouncement[] {
  const data = isRecord(payload) && isRecord(payload.data) ? payload.data : {};
  return [data.list, data.pic_list].flatMap((list) => (Array.isArray(list) ? list : [])).flatMap((item: unknown) => (
    isRecord(item) && typeof item.title === 'string' && typeof item.content === 'string'
      ? [{ title: item.title, content: item.content }]
      : []
  ));
}

function toLines(html: string): string[] {
  const text = html.replace(/<br\s*\/?>|<\/(?:p|div|li|td|h\d)>/gi, '\n').replace(/<[^>]+>/g, '');
  // 時間外面還包一層跳脫過的 <t> 標籤，還原實體後要再清一次
  return decodeEntities(text).replace(/<\/?t\b[^>]*>/g, '')
    .split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** 公告用「•」，攻略標題用「·」，統一之後角色名稱才對得起來 */
function unifyDots(name: string): string {
  return name.replace(/•/g, '·');
}

function readPeriod(line: string, version: Period): Period | null {
  const match = RANGE.exec(line);
  if (!match) return null;
  const [, startYear, startMonth, startDay, , endYear, endMonth, endDay, endTime, endsLabel] = match;
  return {
    startsOn: startYear ? `${startYear}-${startMonth}-${startDay}` : version.startsOn,
    // 「5.0版本結束前」還沒有確切日期，先畫到這個版本結束，文字照公告寫
    endsAt: endYear ? `${endYear}-${endMonth}-${endDay}T${endTime}` : version.endsAt,
    ...(endsLabel ? { endsLabel } : {}),
  };
}

// ========== 各種檔期 ==========

function readVersionPeriod(lines: string[]): Period {
  const updated = new RegExp(`^${DATE}開始`);
  const start = lines.map((line) => updated.exec(line)).find(Boolean);
  const end = lines.filter((line) => line.includes('持續時間')).map((line) => new RegExp(DATE).exec(line)).find(Boolean);
  if (!start || !end) throw new Error('找不到版本起訖時間，官方公告格式可能改了');
  return {
    startsOn: `${start[1]}-${start[2]}-${start[3]}`,
    endsAt: `${end[1]}-${end[2]}-${end[3]}T${end[4]}`,
  };
}

function readEvents(lines: string[], version: Period): VersionEvent[] {
  const start = lines.findIndex((line) => /^\d+\.全新活動$/.test(line));
  if (start === -1) return [];
  const length = lines.slice(start + 1).findIndex((line) => /^\d+\./.test(line));
  const section = lines.slice(start + 1, length === -1 ? undefined : start + 1 + length);

  const events: VersionEvent[] = [];
  let name = '';
  let kind: VersionEventKind = 'event';
  for (const line of section) {
    if (line.startsWith('■')) {
      name = line.slice(1).trim();
      kind = 'event';
      continue;
    }
    // 登入就能領的不用另外花時間玩，歸在福利
    if (/登入遊戲/.test(line)) kind = 'gift';

    const period = line.startsWith('活動時間') ? readPeriod(line, version) : null;
    if (period && name) {
      events.push({ name, kind, ...period, featured: '' });
      name = '';
    }
  }
  return events;
}

function readChallenges(lines: string[], version: Period): VersionEvent[] {
  return lines.flatMap((line, index): VersionEvent[] => {
    const period = CHALLENGE.test(line) ? readPeriod(lines[index + 1] ?? '', version) : null;
    return period ? [{ name: unifyDots(line), kind: 'event', ...period, featured: '' }] : [];
  });
}

/** 光錐躍遷跟角色同一個檔期，只列角色，時間軸才不會每期都重複一次 */
function readBanners(lines: string[], version: Period): VersionEvent[] {
  return lines.flatMap((line, index): VersionEvent[] => {
    const banner = /^「([^」]+)」角色活動躍遷期間.*?五星角色「([^（」]+)/.exec(line);
    if (!banner) return [];
    const period = lines.slice(index + 1, index + 6).map((item) => readPeriod(item, version)).find(Boolean);
    return period ? [{ name: `「${banner[1]}」角色躍遷`, kind: 'banner', ...period, featured: unifyDots(banner[2]) }] : [];
  });
}

// ========== 主要流程 ==========

/**
 * @throws 找不到更新說明或讀不到活動時丟錯，讓前端顯示抓取失敗，而不是誤顯示成「沒有活動」
 */
export function parseHoyoVersion(announcements: HoyoAnnouncement[]): VersionEventList {
  const update = announcements
    .map(({ title, content }) => ({ content, match: /^(\d+\.\d+)版本(「[^」]+」)版本更新說明$/.exec(title) }))
    .find(({ match }) => match);
  if (!update?.match) throw new Error('找不到版本更新說明，官方公告格式可能改了');

  const [, number, name] = update.match;
  const lines = toLines(update.content);
  const version = readVersionPeriod(lines);
  // 下一版的躍遷會提早公告，版本號對不上的先不列，不然「版本更新後」會算到這一版頭上
  const banners = announcements
    .filter(({ title }) => title.startsWith(`${number}版本活動躍遷`))
    .flatMap(({ content }) => readBanners(toLines(content), version));

  const events = [...banners, ...readEvents(lines, version), ...readChallenges(lines, version)];
  if (events.length === 0) throw new Error('公告裡沒有活動時間，官方公告格式可能改了');
  return { version: `${number}${name}`, startsOn: version.startsOn, endsAt: version.endsAt, events };
}
