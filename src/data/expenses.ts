/**
 * 記帳功能的型別與預設資料
 *
 * Firestore 路徑：
 * - /users/{uid}/expenseRecords/{id}   每一筆收支
 * - /users/{uid}/expenseAccounts/{id}  銀行帳戶、信用卡、電子支付
 * - /users/{uid}/stockHoldings/{id}    股票庫存
 * - /users/{uid}/stockWatchlist/{id}   關注的股票
 * - /users/{uid}/accountTransfers/{id} 帳戶之間轉帳（提款、儲值、買賣股票交割）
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
  /** 現金的餘額基準，算法跟銀行帳戶的 openingBalance 一樣 */
  cashOpeningBalance: number;
  /**
   * 新增持股時預設從哪裡扣款：'none' 不扣款、'' 現金、其他是帳戶 id
   * 每次新增持股都會記住這次的選擇，下次打開就預選好
   */
  stockPayAccountId: string;
  /** 關注清單的自訂群組，陣列順序就是畫面上的順序 */
  stockWatchGroups: StockWatchGroup[];
}

export const DEFAULT_EXPENSE_SETTINGS: ExpenseSettings = {
  customCategories: [],
  hiddenCategoryIds: [],
  monthlyBudget: 0,
  defaultAmounts: {},
  cashOpeningBalance: 0,
  stockPayAccountId: 'none',
  stockWatchGroups: [],
};

/** 「不扣款，只登記庫存」的選項值；現金已經用掉空字串，所以另外取一個 */
export const NO_PAY_ACCOUNT_ID = 'none';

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
  /**
   * 餘額基準：顯示的餘額 = 基準 + 記在這個帳戶的收支 − 自動扣繳的卡費
   *
   * 使用者輸入的是「目前餘額」，存檔時反推成基準值；
   * 這樣之前記過的帳不用重算，之後每記一筆餘額都會自己跟著動。
   */
  openingBalance: number;
  /** 信用卡的自動扣繳帳戶 id，null 代表自己手動繳 */
  autopayAccountId: string | null;
  /** 開始自動扣繳的日期 YYYY-MM-DD；這天之前到期的帳單不會回頭從銀行扣 */
  autopaySince: string | null;
  note: string;
  /** 建立時間，決定帳戶列表順序 */
  createdAt: number;
}

export type ExpenseAccountInput = Omit<
  ExpenseAccount,
  'id' | 'createdAt' | 'paidStatements' | 'openingBalance' | 'autopaySince'
> & {
  /** 銀行、電子支付才有；null 代表這次不調整餘額 */
  currentBalance: number | null;
};

/** 現金不是真的帳戶文件，用固定的空字串代表，避免每個人都要先建一個「現金」 */
export const CASH_ACCOUNT_ID = '';
export const CASH_ACCOUNT_LABEL = '現金';

/** 會有餘額的帳戶類型；信用卡看的是待繳金額，不算餘額 */
export function hasBalance(type: AccountType): boolean {
  return type !== 'credit';
}

// ========== 股票庫存 ==========

export interface StockHolding {
  id: string;
  /** 股票代號，例如 2330、0050 */
  symbol: string;
  name: string;
  /** 持有股數（零股也記實際股數，一張 = 1000 股） */
  shares: number;
  /** 每股平均成本，含手續費攤進去比較準 */
  avgCost: number;
  /** 最近一次手動更新的股價 */
  price: number;
  /** 股價更新日期 YYYY-MM-DD，太久沒更新時畫面上會提醒 */
  priceUpdatedAt: string;
  note: string;
  createdAt: number;
}

export type StockHoldingInput = Omit<StockHolding, 'id' | 'createdAt'>;

// ========== 關注清單 ==========

/** 關注清單的自訂群組，例如金融股、ETF */
export interface StockWatchGroup {
  id: string;
  name: string;
}

/**
 * 群組 id 的兩個保留值
 *
 * - 未分組：空字串，舊資料沒有 groupId 也當成未分組
 * - 庫存：持股會自動出現在這組，不用另外加；持股想設目標價時，存一筆 groupId = 'holdings' 的關注
 */
export const UNGROUPED_ID = '';
export const HOLDINGS_GROUP_ID = 'holdings';

/** 想盯價格的股票（還沒買，或是持股想另外設目標價） */
export interface StockWatch {
  id: string;
  symbol: string;
  name: string;
  /** 所屬群組，見 UNGROUPED_ID／HOLDINGS_GROUP_ID */
  groupId: string;
  /** 想買進（或想賣出）的價位，0 代表沒設定 */
  targetPrice: number;
  note: string;
  createdAt: number;
}

export type StockWatchInput = Omit<StockWatch, 'id' | 'createdAt'>;

// ========== 帳戶之間轉帳 ==========

/**
 * 股票交割的虛擬帳戶
 *
 * 買股票是「錢從銀行換成股票」，不是花掉，所以記成轉帳到這裡；
 * 這樣本月支出不會因為買股票暴增，銀行餘額又會正確變少。
 */
export const STOCK_ACCOUNT_ID = 'stock';
export const STOCK_ACCOUNT_LABEL = '股票交割';

/**
 * 外部對象（公司、爸媽、朋友）的 id 前綴，後面直接接名稱，例如 'external:公司'
 *
 * 對方的帳戶不歸我管，不需要餘額也不用先建檔；名稱直接寫在 id 裡，
 * 沿用原本的轉出／轉入欄位就好，舊資料和 Firestore rules 都不用動。
 */
export const EXTERNAL_ID_PREFIX = 'external:';

/** 還沒有任何外部轉帳時，先給兩個最常見的對象可以點 */
export const DEFAULT_EXTERNAL_NAMES = ['公司', '爸媽'];

export interface AccountTransfer {
  id: string;
  /** 轉出帳戶；空字串代表現金，'stock' 代表股票交割，'external:名稱' 代表別人 */
  fromAccountId: string;
  /** 轉入帳戶，規則同上 */
  toAccountId: string;
  /** 正整數金額 */
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  note: string;
  /** 建立時間，同一天多筆時排序用 */
  timestamp: number;
}

export type AccountTransferInput = Omit<AccountTransfer, 'id' | 'timestamp'>;
