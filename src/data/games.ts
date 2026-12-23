/** 遊戲攻略頁的遊戲清單 */
export interface Game {
  id: string;
  name: string;
  /** 十六進位主題色，用在切換列的印章與卡片點綴 */
  accent: string;
  order: number;
  /** 有自動來源時才填，值是 Worker 的路徑 */
  codeSource?: string;
  eventSource?: string;
}

export type GameInput = Omit<Game, 'id'>;

/** 內建遊戲不需要先寫進資料庫；Firestore 裡有同 id 的文件時以資料庫為準 */
export const DEFAULT_GAMES: Game[] = [
  { id: 'reverse-1999', name: '重返未來：1999', accent: '#a66a58', order: 0, codeSource: 'codes/reverse-1999', eventSource: 'events/reverse-1999' },
  { id: 'hsr', name: '崩壞：星穹鐵道', accent: '#5f7186', order: 1, codeSource: 'codes/hsr', eventSource: 'events/hsr' },
];

/** 新增遊戲時可選的主題色，都是在燕麥白底上放白字仍清楚的深度 */
export const GAME_ACCENTS = ['#a66a58', '#5f7186', '#6b7a4f', '#8a6a9a', '#9a7432', '#4f7d7a'];

export function mergeGames(stored: Game[]): Game[] {
  const games = new Map(DEFAULT_GAMES.map((game) => [game.id, game]));
  stored.forEach((game) => games.set(game.id, { ...games.get(game.id), ...game }));
  return [...games.values()].sort((a, b) => a.order - b.order);
}
