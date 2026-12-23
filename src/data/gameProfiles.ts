import type { GuideCategory, GuideInput } from './gameGuides';

/**
 * 各遊戲在攻略頁的用詞與攻略來源
 *
 * 和 games.ts 分開放：那邊的資料會跟 Firestore 合併，這裡都是寫死在程式裡的設定。
 */
export interface GameProfile {
  /** 抽卡活動的叫法，例如徵集、躍遷 */
  bannerLabel: string;
  eventSourceLabel: string;
  codeSourceLabel: string;
  /** 接在兌換碼來源後面的說明 */
  codeSourceNote: string;
  categories: GuideCategory[];
  /** 靈感屬性與共鳴碼是重返未來才有的設定 */
  hasResonance: boolean;
  /** 可以從 TapTap 更新的合集；空陣列就不顯示更新按鈕 */
  collections: { label: string; url: string }[];
  /** 已經整理好、可以一次匯入的攻略 */
  seed: { title: string; description: string; load: () => Promise<GuideInput[]> } | null;
}

const COMMON_CATEGORIES: GuideCategory[] = ['角色攻略', '活動攻略', '版本總覽', '通用資源'];

const DEFAULT_PROFILE: GameProfile = {
  bannerLabel: '卡池',
  eventSourceLabel: '官方公告',
  codeSourceLabel: '兌換碼來源',
  codeSourceNote: '',
  categories: ['角色養成', ...COMMON_CATEGORIES],
  hasResonance: false,
  collections: [],
  seed: null,
};

const PROFILES: Record<string, GameProfile> = {
  'reverse-1999': {
    bannerLabel: '徵集',
    eventSourceLabel: '官網公告',
    codeSourceLabel: '巴哈姆特集中串',
    codeSourceNote: '',
    categories: ['角色養成', '角色狂想', ...COMMON_CATEGORIES],
    hasResonance: true,
    collections: [
      { label: '角色養成攻略', url: 'https://www.taptap.cn/user/8268254/collections/821801145092541969' },
      { label: '角色狂想攻略', url: 'https://www.taptap.cn/user/8268254/collections/838317180079574262' },
    ],
    seed: {
      title: '小丸犢几的角色攻略',
      description: '角色養成和角色狂想共 115 篇已經整理好，匯入後就能依屬性與版本篩選。',
      load: async () => (await import('./seeds/reverse1999Guides.json')).default as GuideInput[],
    },
  },
  hsr: {
    bannerLabel: '躍遷',
    eventSourceLabel: '官方公告',
    codeSourceLabel: 'hoyo-codes',
    codeSourceNote: '每天用亞服帳號實際驗證',
    categories: ['角色養成', '抽取建議', '活動日曆', '前瞻匯總', '貨幣戰爭', ...COMMON_CATEGORIES],
    hasResonance: false,
    collections: [
      { label: '角色養成攻略', url: 'https://www.taptap.cn/user/8292722/collections/826364426734010930' },
      { label: '抽取建議', url: 'https://www.taptap.cn/user/8292722/collections/833414899425086769' },
      { label: '活動日曆', url: 'https://www.taptap.cn/user/8292722/collections/839466238831757739' },
      { label: '前瞻匯總', url: 'https://www.taptap.cn/user/8292722/collections/822218645819098833' },
      { label: '貨幣戰爭', url: 'https://www.taptap.cn/user/8292722/collections/830873169140124951' },
    ],
    seed: {
      title: '摸魚筆記的崩鐵攻略',
      description: '角色養成、抽取建議、活動日曆、前瞻匯總和貨幣戰爭共 56 篇已經整理好，匯入後就能依分類與版本篩選。',
      load: async () => (await import('./seeds/hsrGuides.json')).default as GuideInput[],
    },
  },
};

export function getGameProfile(gameId: string): GameProfile {
  return PROFILES[gameId] ?? DEFAULT_PROFILE;
}
