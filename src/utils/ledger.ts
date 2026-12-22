import type { ExpenseAccount, ExpenseRecord } from '@/data/expenses';
import { addCalendarDays, localDateKey } from '@/utils/agenda';
import { buildMonthGrid, monthKeyOf, parseDateKey } from '@/utils/pickerDateTime';
import type { BalancePoint, CreditCardStatus } from '@/utils/expenses';

// ========== 月曆帳本 ==========

/** 0 代表沒花錢，1～4 越大花越多 */
export type SpendLevel = 0 | 1 | 2 | 3 | 4;

export interface CalendarCell {
  date: string;
  day: number;
  /** 前後月份補進來的格子，只用來把星期對齊 */
  outside: boolean;
  expense: number;
  income: number;
  count: number;
  level: SpendLevel;
}

/**
 * 整個月每天花多少，排成週一開頭的月曆格
 *
 * 深淺看「這天在當月排第幾」，不看絕對金額：
 * 房租這種一次一萬的支出如果拿來當比例尺，其他天會全部淡到看不出差別。
 */
export function spendingCalendar(records: ExpenseRecord[], monthKey: string): CalendarCell[] {
  const first = parseDateKey(`${monthKey}-01`);
  if (!first) return [];

  // 先把每天的收支加總，下面排格子時直接查
  const days = new Map<string, { expense: number; income: number; count: number }>();
  for (const record of records) {
    if (!record.date.startsWith(`${monthKey}-`)) continue;
    const day = days.get(record.date) ?? { expense: 0, income: 0, count: 0 };
    if (record.kind === 'expense') day.expense += record.amount;
    else day.income += record.amount;
    day.count += 1;
    days.set(record.date, day);
  }

  const spent = [...days.values()].map((day) => day.expense).filter((amount) => amount > 0);
  const levelOf = (amount: number): SpendLevel => {
    if (amount <= 0) return 0;
    const rank = spent.filter((other) => other <= amount).length;
    return Math.ceil((rank / spent.length) * 4) as SpendLevel;
  };

  return buildMonthGrid(first).map((date) => {
    const key = localDateKey(date);
    const day = days.get(key) ?? { expense: 0, income: 0, count: 0 };
    return {
      date: key,
      day: date.getDate(),
      outside: monthKeyOf(date) !== monthKey,
      ...day,
      level: levelOf(day.expense),
    };
  });
}

/** 月曆格子很窄，一萬以上改寫成「1.2萬」 */
export function compactAmount(amount: number): string {
  if (amount < 10_000) return amount.toLocaleString('zh-TW');
  const wan = amount / 10_000;
  return `${wan >= 100 ? Math.round(wan) : Math.round(wan * 10) / 10}萬`;
}

// ========== 明細篩選 ==========

export interface LedgerFilter {
  /** 只看某一天；null 代表整個月 */
  date: string | null;
  categoryId: string | null;
  keyword: string;
}

export const EMPTY_FILTER: LedgerFilter = { date: null, categoryId: null, keyword: '' };

/** 套用日期、分類、關鍵字；關鍵字比對 searchText 給的文字與金額 */
export function filterRecords(
  records: ExpenseRecord[],
  filter: LedgerFilter,
  searchText: (record: ExpenseRecord) => string,
): ExpenseRecord[] {
  const keyword = filter.keyword.trim().toLowerCase();
  // 金額可能打成「1,200」，去掉逗號再比
  const digits = keyword.replace(/[,$]/g, '');

  return records.filter((record) => {
    if (filter.date && record.date !== filter.date) return false;
    if (filter.categoryId && record.categoryId !== filter.categoryId) return false;
    if (!keyword) return true;
    return searchText(record).toLowerCase().includes(keyword) || String(record.amount) === digits;
  });
}

// ========== 未來扣款 ==========

export interface UpcomingPayment {
  key: string;
  card: ExpenseAccount;
  statementDate: string;
  dueDate: string;
  amount: number;
  /** 離繳款日幾天，負數代表逾期 */
  daysUntil: number;
  /** 還沒結帳，金額會繼續增加 */
  accumulating: boolean;
  /** 自動扣繳的帳戶；手動繳的卡是 null */
  payFrom: string | null;
  /** 扣完之後帳戶還差多少，0 代表夠付 */
  shortage: number;
}

/**
 * 接下來要繳的卡費：上期沒繳的，加上本期累積中的，依繳款日排序
 *
 * 同一個帳戶可能連扣好幾張卡，所以餘額要一筆一筆往下扣，
 * 只拿目前餘額跟單筆比，會看不出「第一張夠付、第二張就不夠了」。
 */
export function upcomingPayments(
  entries: { account: ExpenseAccount; status: CreditCardStatus }[],
  balances: Map<string, number>,
  today: Date,
): UpcomingPayment[] {
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const daysUntil = (key: string): number => {
    const date = parseDateKey(key);
    if (!date) return 0;
    return Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - todayUtc) / 86_400_000);
  };

  const payments = entries.flatMap(({ account, status }) => {
    const cycles = [
      { cycle: status.previous, accumulating: false, skip: status.previousPaid },
      { cycle: status.current, accumulating: true, skip: false },
    ];
    return cycles
      .filter(({ cycle, skip }) => !skip && cycle.amount > 0)
      .map(({ cycle, accumulating }): UpcomingPayment => ({
        key: `${account.id}-${cycle.statementDate}`,
        card: account,
        statementDate: cycle.statementDate,
        dueDate: cycle.dueDate,
        amount: cycle.amount,
        daysUntil: daysUntil(cycle.dueDate),
        accumulating,
        payFrom: status.autopay ? account.autopayAccountId : null,
        shortage: 0,
      }));
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const remaining = new Map(balances);
  return payments.map((payment) => {
    if (!payment.payFrom) return payment;
    const left = (remaining.get(payment.payFrom) ?? 0) - payment.amount;
    remaining.set(payment.payFrom, left);
    return { ...payment, shortage: Math.max(-left, 0) };
  });
}

/** 從今天的總餘額開始，每到一個繳款日就往下扣，算出未來每天剩多少 */
export function projectBalance(
  balance: number,
  payments: UpcomingPayment[],
  today: Date,
  days: number,
): BalancePoint[] {
  return Array.from({ length: days + 1 }, (_, offset) => ({
    date: localDateKey(addCalendarDays(today, offset)),
    // 逾期沒繳的錢隨時會付出去，當作今天就要扣
    balance: payments.reduce(
      (left, payment) => (Math.max(payment.daysUntil, 0) <= offset ? left - payment.amount : left),
      balance,
    ),
  }));
}

/** 把每個帳戶的每日餘額加起來，變成總餘額走勢 */
export function sumSeries(series: BalancePoint[][]): BalancePoint[] {
  const [first, ...rest] = series;
  if (!first) return [];
  return first.map((point, index) => ({
    date: point.date,
    balance: rest.reduce((sum, points) => sum + (points[index]?.balance ?? 0), point.balance),
  }));
}
