import { AFFLATUS_LIST, type Afflatus, type GameGuide, type GuideInput, type ResonanceCode } from '@/data/gameGuides';
import { readHsrTitle } from './hsrGuideTitle';

// ========== 書籤小工具產生的格式 ==========

export interface TaptapItem {
  id: string;
  title: string;
  summary: string;
  cover: string;
  /** 貼文裡的完整共鳴碼；合集頁的摘要會被截斷，所以要另外讀原文 */
  codes?: ResonanceCode[];
}

export interface TaptapPayload {
  type: 'daymate-taptap';
  version: 1;
  collectionTitle: string;
  items: TaptapItem[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isResonanceCode(value: unknown): value is ResonanceCode {
  return isRecord(value) && typeof value.label === 'string'
    && typeof value.code === 'string' && /^[A-Za-z0-9+/]{16,}={0,2}$/.test(value.code);
}

function isTaptapItem(value: unknown): value is TaptapItem {
  return isRecord(value)
    && typeof value.id === 'string' && /^\d+$/.test(value.id)
    && typeof value.title === 'string'
    && typeof value.summary === 'string'
    && typeof value.cover === 'string'
    && (value.codes === undefined || (Array.isArray(value.codes) && value.codes.every(isResonanceCode)));
}

/** 剪貼簿內容不可信，逐欄檢查過才當成匯入資料 */
export function parseTaptapPayload(text: string): TaptapPayload | null {
  if (!text.trimStart().startsWith('{')) return null;
  try {
    const data: unknown = JSON.parse(text);
    if (!isRecord(data) || data.type !== 'daymate-taptap' || !Array.isArray(data.items)) return null;
    const items = data.items.filter(isTaptapItem);
    if (items.length === 0) return null;
    const collectionTitle = typeof data.collectionTitle === 'string' ? data.collectionTitle : '';
    return { type: 'daymate-taptap', version: 1, collectionTitle, items };
  } catch {
    return null;
  }
}

// ========== 從標題與摘要取出角色資料 ==========

const NAME_SEPARATOR = '[|｜丨]';

function readName(title: string, summary: string): string {
  const quoted = /『([^』]+)』/.exec(title);
  if (quoted) return quoted[1].trim();
  // 較早的貼文標題被 TapTap 截斷，改讀摘要裡的「角色：X」
  const labelled = new RegExp(`(?:角色|名字)[:：]\\s*『?([^\\s|｜丨』]+)`).exec(summary);
  return labelled ? labelled[1].trim() : '';
}

function readEnglishName(name: string, summary: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*(?:${NAME_SEPARATOR}|\\s)\\s*([\\p{Script=Latin}\\p{Script=Cyrillic}][^』\\n]*?)\\s*(?=』|\\n|星级|$)`, 'u').exec(summary);
  return match ? match[1].trim() : '';
}

/** 星級用 ☆ 或各種表情符號重複表示，數個數就好 */
function readRarity(summary: string): number | undefined {
  const symbols = /星级[:：]\s*([^\n灵]+)/.exec(summary)?.[1].match(/[☆★⭐❇*]/gu);
  return symbols && symbols.length <= 6 ? symbols.length : undefined;
}

const AFFLATUS_SOURCE: Record<string, Afflatus> = { 岩: '岩', 星: '星', 木: '木', 兽: '獸', 灵: '靈', 智: '智' };

function readAfflatus(summary: string): Afflatus[] {
  const raw = /灵感[:：]\s*([岩星木兽灵智/、]+)/.exec(summary)?.[1] ?? '';
  const found = new Set([...raw].flatMap((char) => AFFLATUS_SOURCE[char] ?? []));
  return AFFLATUS_LIST.filter((item) => found.has(item));
}

function readTrauma(summary: string): string {
  const raw = /创伤[:：]\s*([^\n]*?)(?=定位|\n|$)/.exec(summary)?.[1] ?? '';
  return raw.replace(/创伤/g, '').replace(/[＆&＋+]/g, '/').trim();
}

function readRoles(summary: string): string[] {
  const raw = /定位[:：]\s*([^\n\d—【[]+)/.exec(summary)?.[1] ?? '';
  return raw.split('/').map((role) => role.trim()).filter(Boolean);
}

function readVersion(summary: string): string {
  return /V?(\d\.\d)(?=\s*(?:版本|上半|下半|巡游|周年|新春|卡池|登录))/i.exec(summary)?.[1] ?? '';
}

/** 「※共鸣1️⃣0️⃣『主暴击副攻击』摆法：」整理成「共鸣10 主暴击副攻击」 */
function cleanLabel(label: string): string {
  return label
    .replace(/[\uFE0F\u20E3※]/g, '')
    .replace(/摆法\s*[:：]?\s*$/, '')
    .replace(/[『「』」，,丨|｜]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function guideKind(title: string): { category: GuideInput['category']; label: string } {
  const isEuphoria = /狂想|[0-9一二三]狂/.test(title);
  const flags = [
    title.includes('省流') ? '省流版' : '',
    isEuphoria ? '狂想' : '',
    title.includes('流变') ? '流变' : '',
    title.includes('复刻') ? '复刻' : '',
  ].filter(Boolean);
  return { category: isEuphoria ? '角色狂想' : '角色養成', label: flags.join('・') || '养成' };
}

function isTapImage(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && hostname.endsWith('.tapimg.com');
  } catch {
    return false;
  }
}

/** 字典轉換會轉錯的專有名詞；遇到新的再往這裡加 */
const TERM_FIXES: [string, string][] = [
  ['烏爾裡希', '烏爾里希'],
  ['冷週六', '冷周六'],
  ['餘輝', '餘暉'],
  ['鳴笛于', '鳴笛於'],
  ['彙總', '匯總'],
];

function fixTerms(text: string): string {
  return TERM_FIXES.reduce((result, [wrong, right]) => result.replaceAll(wrong, right), text);
}

// ========== 各遊戲作者的寫法 ==========

type GuideDescription = Pick<GuideInput, 'title' | 'category'> & Partial<GuideInput>;

/** 拿掉表情符號；★ 是角色名「星神★阿哈」的一部分，要留著 */
function plainTitle(title: string): string {
  return title.replace(/(?!★)\p{Extended_Pictographic}|\uFE0F|\u200D/gu, '').trim();
}

function describeReverse(item: TaptapItem, toTraditional: (text: string) => string): GuideDescription {
  const name = readName(item.title, item.summary);
  const englishName = name ? readEnglishName(name, item.summary) : '';
  const { category, label } = guideKind(item.title);
  const rarity = readRarity(item.summary);
  const version = readVersion(item.summary);
  const trauma = readTrauma(item.summary);
  const resonanceCodes = (item.codes ?? []).map(({ label: text, code }) => ({ label: toTraditional(cleanLabel(text)), code }));

  return {
    title: toTraditional(name ? `${name}｜${label}攻略` : plainTitle(item.title)),
    category,
    afflatus: readAfflatus(item.summary),
    roles: readRoles(item.summary).map(toTraditional),
    ...(name ? { characterName: toTraditional(name) } : {}),
    ...(englishName ? { characterNameEn: englishName } : {}),
    ...(rarity ? { rarity } : {}),
    ...(version ? { version } : {}),
    ...(trauma ? { trauma: toTraditional(trauma) } : {}),
    ...(resonanceCodes.length > 0 ? { resonanceCodes } : {}),
  };
}

function describeHsr(item: TaptapItem, toTraditional: (text: string) => string): GuideDescription {
  const { category, name, title, version } = readHsrTitle(plainTitle(item.title));
  return {
    title: toTraditional(title),
    category,
    ...(name ? { characterName: toTraditional(name) } : {}),
    ...(version ? { version } : {}),
  };
}

/**
 * 轉成攻略資料
 *
 * 只留標題、連結與屬性，不保存貼文內文；要看內容一律連回原作者的貼文。
 *
 * @param convert 簡轉繁函式，由呼叫端傳入，轉換字典很大，不匯入時不該被載入
 */
export function buildTaptapGuides(
  payload: TaptapPayload,
  gameId: string,
  convert: (text: string) => string,
  now: number,
): GuideInput[] {
  const toTraditional = (text: string): string => fixTerms(convert(text));
  // 貼文 ID 隨時間遞增，照 ID 排才是真正的發文順序（合集本身的順序有幾篇是亂的）
  const items = [...payload.items].sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));

  return items.map((item, index) => ({
    gameId,
    url: `https://www.taptap.cn/moment/${item.id}`,
    priority: 3,
    tags: [],
    completed: false,
    order: now + index,
    sourceId: `taptap-${item.id}`,
    ...(gameId === 'hsr' ? describeHsr(item, toTraditional) : describeReverse(item, toTraditional)),
    ...(isTapImage(item.cover) ? { coverUrl: item.cover } : {}),
  }));
}

// ========== 與現有攻略比對 ==========

export interface ImportPlan {
  toCreate: GuideInput[];
  /** 網址相同的舊攻略，補上缺少的封面、屬性或共鳴碼 */
  toEnrich: { id: string; updates: Partial<GameGuide> }[];
  skipped: number;
}

export function momentId(url: string): string {
  return /taptap\.(?:cn|io)\/moment\/(\d+)/.exec(url)?.[1] ?? '';
}

export function planImport(incoming: GuideInput[], existing: GameGuide[]): ImportPlan {
  const byMoment = new Map(existing.flatMap((guide) => {
    const id = momentId(guide.url);
    return id ? [[`${guide.gameId}/${id}`, guide] as const] : [];
  }));
  const plan: ImportPlan = { toCreate: [], toEnrich: [], skipped: 0 };

  for (const guide of incoming) {
    const current = byMoment.get(`${guide.gameId}/${momentId(guide.url)}`);
    if (!current) {
      plan.toCreate.push(guide);
    } else if (current.sourceId) {
      // 匯入過的只補後來才讀到的共鳴碼
      if (guide.resonanceCodes && !current.resonanceCodes?.length) {
        plan.toEnrich.push({ id: current.id, updates: { resonanceCodes: guide.resonanceCodes } });
      } else {
        plan.skipped += 1;
      }
    } else {
      // 使用者自己寫的標題、共鳴碼、評分都保留，只補上原本沒有的欄位
      const { coverUrl, characterName, characterNameEn, rarity, afflatus, trauma, roles, sourceId, resonanceCodes } = guide;
      plan.toEnrich.push({
        id: current.id,
        updates: {
          coverUrl, characterName, characterNameEn, rarity, afflatus, trauma, roles, sourceId, resonanceCodes,
          category: guide.category,
          version: current.version || guide.version,
        },
      });
    }
  }
  return plan;
}
