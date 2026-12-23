/** 手動新增的兌換碼，存在 shared/data/gameCodes */
export interface GameCode {
  id: string;
  gameId: string;
  code: string;
  /** YYYY-MM-DD，當天結束前有效；空字串代表不知道期限 */
  expiresOn: string;
  note: string;
  /** 手動標註失效；和「期限已過」分開存，改期限時才不會互相打架 */
  invalid: boolean;
  createdAt: string;
}

export type GameCodeInput = Omit<GameCode, 'id' | 'createdAt'>;

/** Worker 從各遊戲的來源整理出來的兌換碼 */
export interface RemoteCode {
  code: string;
  confirmedOn: string | null;
  expiresOn: string | null;
  note: string;
}

export interface RemoteCodeList {
  codes: RemoteCode[];
  lastTestedOn: string | null;
  sourceUrl: string;
  fetchedAt: string;
}
