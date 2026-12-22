import type { ComponentType } from 'react';
import { CalculatorIcon, ReceiptIcon, TrendingUpIcon, WalletIcon } from '@/components/shared/Icons';

export interface NavLinkItem {
  href: string;
  /** 桌面與漢堡選單用的完整名稱 */
  label: string;
  /** 底部導覽列空間小，用兩個字的短名 */
  shortLabel: string;
  /** 下拉選單裡名稱下面的一行說明，讓人不用點進去就知道在幹嘛 */
  description: string;
  Icon: ComponentType<{ size?: number }>;
}

/**
 * 薪資計算是常用頁面，獨立放在導覽列上一鍵直達，不收進財務選單
 */
export const SALARY_LINK: NavLinkItem = {
  href: '/tools/salary',
  label: '薪資計算',
  shortLabel: '薪資',
  description: '工時、時薪與每月薪資單',
  Icon: CalculatorIcon,
};

/**
 * 財務相關的頁面收進同一個下拉選單
 *
 * 導覽列攤平太多項目，手機底部每格會太窄，之後再加功能就塞不下；
 * 記帳、資產、股票都是管錢的事，收成一組「財務」，三個導覽元件共用這份清單，順序才不會不一致。
 */
export const FINANCE_LINKS: NavLinkItem[] = [
  { href: '/tools/expense', label: '記帳', shortLabel: '記帳', description: '月曆帳本與每月分析', Icon: ReceiptIcon },
  { href: '/tools/assets', label: '資產', shortLabel: '資產', description: '淨資產、帳戶與扣款', Icon: WalletIcon },
  { href: '/tools/stocks', label: '股票', shortLabel: '股票', description: '即時行情、庫存與關注', Icon: TrendingUpIcon },
];

export function isFinancePath(pathname: string): boolean {
  return FINANCE_LINKS.some((link) => pathname.startsWith(link.href));
}
