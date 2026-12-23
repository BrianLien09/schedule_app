/** 官方版本公告整理出來的檔期，由 Worker 提供 */

export type VersionEventKind = 'banner' | 'event' | 'gift';

export interface VersionEvent {
  name: string;
  kind: VersionEventKind;
  /** YYYY-MM-DD */
  startsOn: string;
  /** 台灣時間 YYYY-MM-DDTHH:mm */
  endsAt: string;
  /** 沒有確切結束日時，公告上的原文，例如「5.0版本結束前」 */
  endsLabel?: string;
  /** 抽卡檔期才有：機率提升的最高星角色 */
  featured: string;
}

export interface VersionEventList {
  version: string;
  startsOn: string;
  endsAt: string;
  events: VersionEvent[];
  sourceUrl: string;
  fetchedAt: string;
}
