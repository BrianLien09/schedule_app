/** 官網「版本活動一覽」整理出來的檔期，由 Worker 提供 */

export type VersionEventKind = 'banner' | 'event' | 'gift';

export interface VersionEvent {
  name: string;
  kind: VersionEventKind;
  /** YYYY-MM-DD */
  startsOn: string;
  /** 台灣時間 YYYY-MM-DDTHH:mm */
  endsAt: string;
  /** 徵集才有：機率提升的六星角色 */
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
