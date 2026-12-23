import type { BahamutCode, BahamutCodeList } from './bahamut';

interface HoyoCode {
  id: number;
  code: string;
  rewards: string;
}

function isHoyoCode(value: unknown): value is HoyoCode {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'number' && typeof item.code === 'string' && typeof item.rewards === 'string' && item.status === 'OK';
}

/** 獎勵是英文長句，只挑最在意的星瓊數量，其他到遊戲裡看就好 */
function readNote(rewards: string): string {
  const jade = /(\d+) stellar jade/i.exec(rewards)?.[1];
  return jade ? `星瓊 ×${jade}` : '';
}

/**
 * 解析 hoyo-codes 的有效兌換碼
 *
 * 這個服務每天會實際兌換一次來確認有效，但沒有提供日期，所以確認日與期限都留空，不自己猜。
 *
 * @throws 格式不對時丟錯；空清單是正常狀況（真的沒有可用的碼）
 */
export function parseHoyoCodes(payload: unknown): BahamutCodeList {
  const list = typeof payload === 'object' && payload !== null && 'codes' in payload ? payload.codes : null;
  if (!Array.isArray(list)) throw new Error('兌換碼 API 格式可能改了');
  const codes = list.filter(isHoyoCode)
    // 編號越大越晚發現，新的排前面
    .sort((a, b) => b.id - a.id)
    .map(({ code, rewards }): BahamutCode => ({ code, confirmedOn: null, expiresOn: null, note: readNote(rewards) }));
  return { codes, lastTestedOn: null };
}
