import type { VersionEvent, VersionEventKind, VersionEventList } from '@/data/versionEvents';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export type EventPhase = 'ongoing' | 'upcoming' | 'ended';

/** 倒數拆成數字和單位，畫面才能把數字放大 */
export interface Countdown {
  value: number;
  unit: '天' | '小時';
}

export interface TimelineRow extends VersionEvent {
  phase: EventPhase;
  /** 在整個版本期間裡的位置，0～100 */
  left: number;
  width: number;
  /** 這個檔期已經過了多少，0～100 */
  elapsed: number;
  /** 進行中是距離結束，未開始是距離開始；已結束沒有倒數 */
  countdown: Countdown | null;
}

/** 公告都是台灣時間，明確加上時區，人在國外也不會算錯 */
function toTime(value: string): number {
  return Date.parse(`${value.includes('T') ? value : `${value}T00:00`}:00+08:00`);
}

export function monthDay(value: string): string {
  return `${Number(value.slice(5, 7))}/${Number(value.slice(8, 10))}`;
}

function toPercent(list: VersionEventList, time: number): number {
  const start = toTime(list.startsOn);
  return Math.min(100, Math.max(0, ((time - start) / (toTime(list.endsAt) - start)) * 100));
}

function countdownTo(time: number, now: number): Countdown {
  const days = Math.floor((time - now) / DAY_MS);
  return days >= 1
    ? { value: days, unit: '天' }
    : { value: Math.max(1, Math.ceil((time - now) / HOUR_MS)), unit: '小時' };
}

/** 開始日都是半夜 0 點，無條件進位才會跟翻日曆數的天數一樣 */
function countdownToStart(time: number, now: number): Countdown {
  return { value: Math.ceil((time - now) / DAY_MS), unit: '天' };
}

/** 進行中的照結束時間排（快結束的先看到），接著是還沒開始的，已結束的放最後 */
export function buildRows(list: VersionEventList, kind: VersionEventKind, now: number): TimelineRow[] {
  const order: Record<EventPhase, number> = { ongoing: 0, upcoming: 1, ended: 2 };
  return list.events
    .filter((event) => event.kind === kind)
    .map((event): TimelineRow => {
      const start = toTime(event.startsOn);
      const end = toTime(event.endsAt);
      const phase: EventPhase = now >= end ? 'ended' : now < start ? 'upcoming' : 'ongoing';
      const left = toPercent(list, start);
      return {
        ...event,
        phase,
        left,
        width: toPercent(list, end) - left,
        elapsed: Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)),
        countdown: phase === 'ended' ? null : phase === 'upcoming' ? countdownToStart(start, now) : countdownTo(end, now),
      };
    })
    .sort((a, b) => order[a.phase] - order[b.phase]
      || (a.phase === 'upcoming' ? a.startsOn.localeCompare(b.startsOn) : a.endsAt.localeCompare(b.endsAt)));
}

/** 每週一個刻度，從版本第一天開始數；太靠近右邊界的標籤會被切掉，所以不畫 */
export function weekTicks(list: VersionEventList): { key: string; left: number }[] {
  const start = toTime(list.startsOn);
  const weeks = Math.ceil((toTime(list.endsAt) - start) / (7 * DAY_MS));
  return Array.from({ length: weeks }, (_, index) => {
    const time = start + index * 7 * DAY_MS;
    return { key: new Date(time + 8 * HOUR_MS).toISOString().slice(0, 10), left: toPercent(list, time) };
  }).filter((tick) => tick.left < 95);
}

/** 今天在時間軸上的位置；版本開始前或結束後回 null */
export function nowPosition(list: VersionEventList, now: number): number | null {
  return now < toTime(list.startsOn) || now > toTime(list.endsAt) ? null : toPercent(list, now);
}

export function versionStatus(list: VersionEventList, now: number): string {
  if (now < toTime(list.startsOn)) return `${monthDay(list.startsOn)} 開始`;
  if (now >= toTime(list.endsAt)) return '這個版本已經結束';
  const { value, unit } = countdownTo(toTime(list.endsAt), now);
  return `版本剩 ${value} ${unit}`;
}

/** 徵集名稱「命運亦需捧場」巡遊限定復刻徵集，拆成主標與類型；其他格式整串當主標 */
export function splitBannerName(name: string): { title: string; type: string } {
  const match = name.match(/^「(.+?)」\s*(.+)$/);
  return match ? { title: match[1], type: match[2] } : { title: name, type: '' };
}
