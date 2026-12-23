import type { GameCode, RemoteCode } from '@/data/gameCodes';

export type CodeStatus = 'active' | 'soon' | 'unknown' | 'expired';

export interface CodeView {
  key: string;
  code: string;
  note: string;
  expiresOn: string;
  confirmedOn: string;
  status: CodeStatus;
  /** 距離期限的天數；0 是今天到期，沒有期限是 null */
  daysLeft: number | null;
  invalid: boolean;
  fromRemote: boolean;
  /** 有手動資料時才有，編輯與刪除都靠它 */
  manual: GameCode | null;
}

const SOON_DAYS = 3;
const STATUS_ORDER: Record<CodeStatus, number> = { soon: 0, active: 1, unknown: 2, expired: 3 };

/** 兌換碼不分大小寫，比對重複時統一成大寫 */
export function codeKey(code: string): string {
  return code.trim().toUpperCase();
}

/** 期限以台灣時間為準，人在國外開頁面也不會差一天 */
export function taipeiDateKey(now: Date): string {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function resolveStatus(daysLeft: number | null, invalid: boolean): CodeStatus {
  if (invalid || (daysLeft !== null && daysLeft < 0)) return 'expired';
  if (daysLeft === null) return 'unknown';
  return daysLeft <= SOON_DAYS ? 'soon' : 'active';
}

/**
 * 合併巴哈與手動新增的兌換碼
 *
 * 同一組碼兩邊都有時，手動資料優先：巴哈那邊沒辦法改，手動標註失效或補期限要能蓋過去。
 */
export function mergeCodes(manual: GameCode[], remote: RemoteCode[], today: string): CodeView[] {
  const remoteByKey = new Map(remote.map((item) => [codeKey(item.code), item]));
  const manualByKey = new Map(manual.map((item) => [codeKey(item.code), item]));

  return [...new Set([...remoteByKey.keys(), ...manualByKey.keys()])]
    .map((key): CodeView => {
      const own = manualByKey.get(key) ?? null;
      const found = remoteByKey.get(key);
      const expiresOn = own?.expiresOn || found?.expiresOn || '';
      const daysLeft = expiresOn ? daysBetween(today, expiresOn) : null;
      const invalid = own?.invalid ?? false;
      return {
        key,
        code: found?.code ?? own?.code ?? key,
        note: own?.note || found?.note || '',
        expiresOn,
        confirmedOn: found?.confirmedOn ?? '',
        status: resolveStatus(daysLeft, invalid),
        daysLeft,
        invalid,
        fromRemote: Boolean(found),
        manual: own,
      };
    })
    .sort((a, b) => (
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
      || (a.daysLeft ?? 0) - (b.daysLeft ?? 0)
      || b.confirmedOn.localeCompare(a.confirmedOn)
    ));
}

export function shortDate(key: string): string {
  const [, month, day] = key.split('-');
  return `${Number(month)}/${Number(day)}`;
}

export function deadlineLabel(view: CodeView): string {
  if (view.invalid) return '已標註失效';
  if (view.daysLeft === null) return '期限未知';
  if (view.daysLeft < 0) return `${shortDate(view.expiresOn)} 已到期`;
  if (view.daysLeft === 0) return '今天到期';
  return `剩 ${view.daysLeft} 天`;
}
