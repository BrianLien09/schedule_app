import type { ComponentType } from 'react';
import { CalculatorIcon, GamepadIcon, MessageIcon, ReceiptIcon, ScrollIcon, TrendingUpIcon, WalletIcon } from '@/components/shared/Icons';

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

export const CHANGELOG_LINK: NavLinkItem = {
  href: '/changelog',
  label: '開發日誌',
  shortLabel: '日誌',
  description: '每次更新改了什麼',
  Icon: ScrollIcon,
};

export const FEEDBACK_LINK: NavLinkItem = {
  href: '/feedback',
  label: '問題回報',
  shortLabel: '回報',
  description: '回報問題與功能建議',
  Icon: MessageIcon,
};

/** 跟網站本身有關的頁面；不是每天要用的功能，桌面收在頭像選單裡 */
export const SITE_LINKS: NavLinkItem[] = [CHANGELOG_LINK, FEEDBACK_LINK];

/** 手機分頁列「更多」裡的頁面：四格分頁放不下、又不必每天一鍵直達的都收在這 */
export const MORE_LINKS: NavLinkItem[] = [
  ...FINANCE_LINKS,
  { href: '/games', label: '遊戲攻略', shortLabel: '遊戲', description: '版本活動與兌換碼', Icon: GamepadIcon },
  ...SITE_LINKS,
];

/**
 * 目前路徑屬於哪一格分頁；不屬於任何一格時回傳 null
 * 首頁要完全比對，不然每個路徑都會被當成首頁；整合週視圖是從首頁進去的，也算首頁。
 */
export function findActiveTab(pathname: string, hrefs: string[]): string | null {
  if (pathname === '/' || pathname.startsWith('/schedule/overview')) {
    return hrefs.includes('/') ? '/' : null;
  }
  return hrefs.find((href) => href !== '/' && pathname.startsWith(href)) ?? null;
}

/** 手機頂部列的頁名；比對前綴，網址帶參數或結尾斜線時也對得到 */
const PAGE_TITLES: Array<{ prefix: string; title: string }> = [
  { prefix: '/schedule/school', title: '學校課表' },
  { prefix: '/schedule/work', title: '行程月曆' },
  { prefix: '/schedule/overview', title: '整合週視圖' },
  { prefix: SALARY_LINK.href, title: SALARY_LINK.label },
  { prefix: '/tools/allowance', title: '生活費' },
  ...FINANCE_LINKS.map(({ href, label }) => ({ prefix: href, title: label })),
  { prefix: '/games', title: '遊戲攻略' },
  ...SITE_LINKS.map(({ href, label }) => ({ prefix: href, title: label })),
  { prefix: '/login', title: '登入' },
];

/** 取得目前頁面的名稱；首頁與未知路徑回傳 null，由呼叫端顯示品牌字 */
export function getPageTitle(pathname: string): string | null {
  return PAGE_TITLES.find(({ prefix }) => pathname.startsWith(prefix))?.title ?? null;
}
