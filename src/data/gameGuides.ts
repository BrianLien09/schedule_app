/** 遊戲攻略的資料型別，存在 shared/data/gameGuides */

export const GUIDE_CATEGORIES = [
  '角色養成', '角色狂想', '抽取建議', '活動日曆', '前瞻匯總', '貨幣戰爭', '角色攻略', '活動攻略', '版本總覽', '通用資源',
] as const;
export type GuideCategory = (typeof GUIDE_CATEGORIES)[number];

/** 重返未來的六種靈感屬性，順序固定，圖表與篩選都照這個排 */
export const AFFLATUS_LIST = ['岩', '星', '木', '獸', '靈', '智'] as const;
export type Afflatus = (typeof AFFLATUS_LIST)[number];

/** 一組共鳴碼與它的擺法說明，例如「共鳴10 主攻擊副暴擊」 */
export interface ResonanceCode {
  label: string;
  code: string;
}

export interface GameGuide {
  id: string;
  gameId: string;
  version?: string;
  title: string;
  subtitle?: string;
  /** 外部連結；純筆記或只有共鳴碼時是空字串 */
  url: string;
  /** 自己填的單一共鳴碼 */
  resonanceCode?: string;
  /** 從原文匯入的共鳴碼，一篇可能有好幾種擺法 */
  resonanceCodes?: ResonanceCode[];
  category: GuideCategory;
  priority: number;
  tags: string[];
  completed: boolean;
  /** 新的在前，用時間戳記或匯入順序產生 */
  order: number;
  createdAt: string;
  updatedAt: string;

  // ========== 筆記與角色資料（舊資料沒有這些欄位） ==========
  /** 上傳的 Markdown 內文 */
  content?: string;
  coverUrl?: string;
  characterName?: string;
  characterNameEn?: string;
  rarity?: number;
  afflatus?: Afflatus[];
  trauma?: string;
  roles?: string[];
  /** 從哪個來源匯入，用來判斷重複 */
  sourceId?: string;
}

export type GuideInput = Omit<GameGuide, 'id' | 'createdAt' | 'updatedAt'>;

/** Firestore 單一文件上限 1 MiB，留一點空間給其他欄位 */
export const MAX_CONTENT_BYTES = 900_000;

export function createDefaultGuide(gameId: string): GuideInput {
  return {
    gameId,
    title: '',
    url: '',
    category: '角色養成',
    priority: 3,
    tags: [],
    completed: false,
    order: Date.now(),
  };
}

export function isHttpUrl(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** 回傳第一個需要修正的問題；沒問題回 null */
export function validateGuide(guide: GuideInput): string | null {
  if (!guide.title.trim()) return '請填寫標題';
  if (guide.url && !isHttpUrl(guide.url)) return '網址格式不正確，需要以 http 或 https 開頭';
  if (!guide.url && !guide.content?.trim() && !guide.resonanceCode?.trim()) return '網址、筆記內容、共鳴碼至少要有一項';
  if (new TextEncoder().encode(guide.content ?? '').length > MAX_CONTENT_BYTES) return '筆記超過 900 KB，請拆成多篇';
  return null;
}
