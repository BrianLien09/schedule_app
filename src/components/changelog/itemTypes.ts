import type { ComponentType } from 'react';
import { BugIcon, SparklesIcon, WandIcon } from '@/components/shared/Icons';
import type { ItemType } from '@/utils/changelog';

interface ItemTypeMeta {
  label: string;
  /** 圖例與篩選用的短名 */
  shortLabel: string;
  Icon: ComponentType<{ size?: number }>;
}

/** 三種分類的名稱與圖示；顏色在 Changelog.module.css 依 data-type 決定 */
export const ITEM_TYPE_META: Record<ItemType, ItemTypeMeta> = {
  added: { label: '新增功能', shortLabel: '新增', Icon: SparklesIcon },
  improved: { label: '改善體驗', shortLabel: '改善', Icon: WandIcon },
  fixed: { label: '問題修正', shortLabel: '修正', Icon: BugIcon },
};
