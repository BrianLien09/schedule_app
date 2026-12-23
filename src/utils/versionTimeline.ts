import type { VersionEvent, VersionEventKind, VersionEventList } from '@/data/versionEvents';

const DAY_MS = 86_400_000;

export type EventPhase = 'ongoing' | 'upcoming' | 'ended';

export interface TimelineRow extends VersionEvent {
  phase: EventPhase;
  /** 在整個版本期間裡的位置，0～100 */
  left: number;
  width: number;
  /** 例如「剩 5 天」「1/7 開始」 */
  status: string;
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

function remaining(endTime: number, now: number): string {
  const days = Math.floor((endTime - now) / DAY_MS);
  return days >= 1 ? `剩 ${days} 天` : `剩 ${Math.max(1, Math.ceil((endTime - now) / 3_600_000))} 小時`;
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
        status: phase === 'ended' ? '已結束' : phase === 'upcoming' ? `${monthDay(event.startsOn)} 開始` : remaining(end, now),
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
    return { key: new Date(time + 8 * 3_600_000).toISOString().slice(0, 10), left: toPercent(list, time) };
  }).filter((tick) => tick.left < 95);
}

/** 今天在時間軸上的位置；版本開始前或結束後回 null */
export function nowPosition(list: VersionEventList, now: number): number | null {
  return now < toTime(list.startsOn) || now > toTime(list.endsAt) ? null : toPercent(list, now);
}

export function versionStatus(list: VersionEventList, now: number): string {
  if (now < toTime(list.startsOn)) return `${monthDay(list.startsOn)} 開始`;
  return now >= toTime(list.endsAt) ? '這個版本已經結束' : `版本${remaining(toTime(list.endsAt), now)}`;
}
