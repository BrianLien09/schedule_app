import type { GameGuide, ResonanceCode } from '@/data/gameGuides';

export interface GuideResonance {
  codes: ResonanceCode[];
  /** 碼是從同角色的另一篇借來時，填那篇的標題；自己的碼是空字串 */
  borrowedFrom: string;
}

function ownCodes(guide: GameGuide): ResonanceCode[] {
  const imported = guide.resonanceCodes ?? [];
  // 自己填的排最前面；和匯入的重複時只留匯入的，因為那組有擺法說明
  return guide.resonanceCode && !imported.some((item) => item.code === guide.resonanceCode)
    ? [{ label: '', code: guide.resonanceCode }, ...imported]
    : imported;
}

function isSameCharacter(a: GameGuide, b: GameGuide): boolean {
  if (a.gameId !== b.gameId) return false;
  // 中文名偶爾有不同寫法，英文名相同也算同一位
  return Boolean(a.characterName && a.characterName === b.characterName)
    || Boolean(a.characterNameEn && a.characterNameEn.toLowerCase() === b.characterNameEn?.toLowerCase());
}

/**
 * 找出攻略可以複製的共鳴碼
 * 早期的攻略把共鳴畫在圖片裡，沒有文字碼，這時改用同角色最新一篇的碼。
 */
export function resolveResonance(guide: GameGuide, guides: GameGuide[]): GuideResonance {
  const own = ownCodes(guide);
  if (own.length > 0) return { codes: own, borrowedFrom: '' };

  const source = guides
    .filter((other) => other.id !== guide.id && isSameCharacter(guide, other) && ownCodes(other).length > 0)
    .sort((a, b) => b.order - a.order)[0];
  return source ? { codes: ownCodes(source), borrowedFrom: source.title } : { codes: [], borrowedFrom: '' };
}
