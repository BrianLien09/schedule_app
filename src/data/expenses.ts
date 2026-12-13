/**
 * 記帳功能的型別與預設資料
 *
 * Firestore 路徑：
 * - /users/{uid}/expenseRecords/{id}   每一筆收支
 * - /users/{uid}/expenseAccounts/{id}  銀行帳戶、信用卡、電子支付
 *
 * 跟生活費一樣放在個人路徑，家人之間不會互相看到花費。
 */

export type ExpenseKind = 'expense' | 'income';

/** 分類圖示的鍵值，實際 SVG 在 ExpenseCategoryIcon 元件裡 */
export type ExpenseIconKey =
  | 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink'
  | 'commute' | 'transport' | 'phone' | 'ai' | 'streaming'
  | 'daily' | 'shopping' | 'fun' | 'social' | 'study'
  | 'medical' | 'rent' | 'utility' | 'gift' | 'other'
  | 'salary' | 'allowance' | 'bonus';

export interface ExpenseCategory {
  id: string;
  name: string;
  kind: ExpenseKind;
  icon: ExpenseIconKey;
  /** 十六進位色碼，給分類圓點與統計長條用 */
  color: string;
}

/**
 * 預設分類
 *
 * 使用者點名的早午晚餐、電話費、AI 訂閱、通勤放最前面，常用的順序在前，
 * 快速記帳時手指不用往下找。分類 id 寫死在紀錄裡，之後改名稱也不會讓舊紀錄失去分類。
 */
export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: 'breakfast', name: '早餐', kind: 'expense', icon: 'breakfast', color: '#d9a441' },
  { id: 'lunch', name: '午餐', kind: 'expense', icon: 'lunch', color: '#c88d55' },
  { id: 'dinner', name: '晚餐', kind: 'expense', icon: 'dinner', color: '#b87e6b' },
  { id: 'snack', name: '宵夜點心', kind: 'expense', icon: 'snack', color: '#c9776b' },
  { id: 'drink', name: '飲料', kind: 'expense', icon: 'drink', color: '#a5835f' },
  { id: 'commute', name: '通勤費', kind: 'expense', icon: 'commute', color: '#5f7186' },
  { id: 'transport', name: '叫車加油', kind: 'expense', icon: 'transport', color: '#6f8aa3' },
  { id: 'phone', name: '電話費', kind: 'expense', icon: 'phone', color: '#4f7f8a' },
  { id: 'ai', name: 'AI 訂閱費', kind: 'expense', icon: 'ai', color: '#7a6aa8' },
  { id: 'streaming', name: '影音訂閱', kind: 'expense', icon: 'streaming', color: '#8f6a9c' },
  { id: 'daily', name: '日用品', kind: 'expense', icon: 'daily', color: '#6e8b5e' },
  { id: 'shopping', name: '購物', kind: 'expense', icon: 'shopping', color: '#b5677d' },
  { id: 'fun', name: '娛樂', kind: 'expense', icon: 'fun', color: '#d97706' },
  { id: 'social', name: '聚餐社交', kind: 'expense', icon: 'social', color: '#c06c4f' },
  { id: 'study', name: '學習書籍', kind: 'expense', icon: 'study', color: '#55788f' },
  { id: 'medical', name: '醫療保健', kind: 'expense', icon: 'medical', color: '#b4533f' },
  { id: 'rent', name: '房租', kind: 'expense', icon: 'rent', color: '#7c6a58' },
  { id: 'utility', name: '水電瓦斯', kind: 'expense', icon: 'utility', color: '#5d8a8a' },
  { id: 'gift', name: '禮物', kind: 'expense', icon: 'gift', color: '#c25b7a' },
  { id: 'other', name: '其他', kind: 'expense', icon: 'other', color: '#78716c' },
  { id: 'salary', name: '薪資', kind: 'income', icon: 'salary', color: '#5f8a5e' },
  { id: 'allowance', name: '生活費', kind: 'income', icon: 'allowance', color: '#6f8f6a' },
  { id: 'bonus', name: '獎金紅包', kind: 'income', icon: 'bonus', color: '#c88d55' },
  { id: 'income-other', name: '其他收入', kind: 'income', icon: 'other', color: '#78716c' },
];

/**
 * 找不到分類時（例如自訂分類被刪掉）退回「其他」，畫面才不會出現空白圖示
 *
 * categories 預設只有內建分類；有自訂分類的地方要傳入 allCategories(settings) 的結果。
 */
export function findExpenseCategory(id: string, categories: ExpenseCategory[] = EXPENSE_CATEGORIES): ExpenseCategory {
  return categories.find((category) => category.id === id)
    ?? EXPENSE_CATEGORIES.find((category) => category.id === 'other')
    ?? EXPENSE_CATEGORIES[0];
}

/** 自訂分類可以挑的圖示，收入專用的薪資、生活費圖示也開放，讓收入分類有得選 */
export const CATEGORY_ICON_CHOICES: ExpenseIconKey[] = [
  'breakfast', 'lunch', 'dinner', 'snack', 'drink',
  'commute', 'transport', 'phone', 'ai', 'streaming',
  'daily', 'shopping', 'fun', 'social', 'study',
  'medical', 'rent', 'utility', 'gift', 'other',
  'salary', 'allowance', 'bonus',
];

/** 自訂分類的色票：取專案大地色系，跟內建分類放在一起不會突兀 */
export const CATEGORY_COLOR_CHOICES = [
  '#b87e6b', '#c88d55', '#d9a441', '#6e8b5e',
  '#5d8a8a', '#5f7186', '#7a6aa8', '#b5677d',
];

/**
 * 記帳設定（每人一份，存在 expenseSettings/config）
 *
 * 自訂分類、隱藏分類與預算都很小，放同一份文件一次讀完，不用多開 collection。
 */
export interface ExpenseSettings {
  customCategories: ExpenseCategory[];
  hiddenCategoryIds: string[];
  /** 每月支出預算，0 代表沒設定 */
  monthlyBudget: number;
  /** 分類 id → 預設金額；點分類時優先帶入，沒設定的分類才用上一筆的金額 */
  defaultAmounts: Record<string, number>;
}

export const DEFAULT_EXPENSE_SETTINGS: ExpenseSettings = {
  customCategories: [],
  hiddenCategoryIds: [],
  monthlyBudget: 0,
  defaultAmounts: {},
};

export const EXPENSE_SETTINGS_DOC_ID = 'config';

/** 內建分類＋自訂分類，自訂的排在同一種收支的最後面 */
export function allCategories(settings: ExpenseSettings): ExpenseCategory[] {
  return [...EXPENSE_CATEGORIES, ...settings.customCategories];
}

export interface ExpenseRecord {
  id: string;
  kind: ExpenseKind;
  /** 正整數金額，收支方向由 kind 決定，不用負數 */
  amount: number;
  categoryId: string;
  /** 空字串代表現金 */
  accountId: string;
  /** YYYY-MM-DD */
  date: string;
  note: string;
  /** 建立時間，同一天多筆時用來排序 */
  timestamp: number;
}

export type ExpenseRecordInput = Omit<ExpenseRecord, 'id' | 'timestamp'>;

export type AccountType = 'bank' | 'credit' | 'ewallet';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: '銀行帳戶',
  credit: '信用卡',
  ewallet: '電子支付',
};

export interface ExpenseAccount {
  id: string;
  name: string;
  type: AccountType;
  /** 信用卡結帳日（1～31，遇到小月自動取月底） */
  statementDay: number | null;
  /** 信用卡繳款截止日（1～31） */
  dueDay: number | null;
  /** 已繳清的帳單，存帳單的結帳日 YYYY-MM-DD */
  paidStatements: string[];
  note: string;
  /** 建立時間，決定帳戶列表順序 */
  createdAt: number;
}

export type ExpenseAccountInput = Omit<ExpenseAccount, 'id' | 'createdAt' | 'paidStatements'>;

/** 現金不是真的帳戶文件，用固定的空字串代表，避免每個人都要先建一個「現金」 */
export const CASH_ACCOUNT_ID = '';
export const CASH_ACCOUNT_LABEL = '現金';
