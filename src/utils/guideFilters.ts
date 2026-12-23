import { AFFLATUS_LIST, GUIDE_CATEGORIES, type Afflatus, type GameGuide, type GuideCategory } from '@/data/gameGuides';

export type CategoryFilter = GuideCategory | 'all';

export interface GuideFilter {
  category: CategoryFilter;
  afflatus: Afflatus | null;
  version: string;
  keyword: string;
}

export const EMPTY_FILTER: GuideFilter = { category: 'all', afflatus: null, version: '', keyword: '' };

function matchesKeyword(guide: GameGuide, keyword: string): boolean {
  const needle = keyword.trim().toLowerCase();
  if (!needle) return true;
  return [guide.title, guide.subtitle, guide.characterName, guide.characterNameEn, ...guide.tags, ...(guide.roles ?? [])]
    .some((value) => value?.toLowerCase().includes(needle));
}

export function filterGuides(guides: GameGuide[], filter: GuideFilter): GameGuide[] {
  return guides.filter((guide) => (
    (filter.category === 'all' || guide.category === filter.category)
    && (!filter.afflatus || guide.afflatus?.includes(filter.afflatus))
    && (!filter.version || guide.version === filter.version)
    && matchesKeyword(guide, filter.keyword)
  ));
}

export function countCategories(guides: GameGuide[]): { category: GuideCategory; count: number }[] {
  return GUIDE_CATEGORIES
    .map((category) => ({ category, count: guides.filter((guide) => guide.category === category).length }))
    .filter((item) => item.count > 0);
}

/** 同一個角色可能有養成、省流、狂想好幾篇，統計屬性時只算一位 */
export function countAfflatus(guides: GameGuide[]): { afflatus: Afflatus; count: number }[] {
  return AFFLATUS_LIST.map((afflatus) => ({
    afflatus,
    count: new Set(
      guides
        .filter((guide) => guide.afflatus?.includes(afflatus))
        .map((guide) => guide.characterNameEn?.toLowerCase() || guide.characterName || guide.id),
    ).size,
  }));
}

export function listVersions(guides: GameGuide[]): string[] {
  return [...new Set(guides.flatMap((guide) => (guide.version ? [guide.version] : [])))]
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}
