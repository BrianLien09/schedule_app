/**
 * 問題回報的型別、題目與選項
 *
 * scripts/feedback.ts 也會讀這個檔案，所以不要 import 任何前端模組。
 */

export type FeedbackKind = 'bug' | 'ux' | 'idea';
export type FeedbackImpact = 'blocking' | 'slow' | 'minor';
export type FeedbackFrequency = 'always' | 'sometimes' | 'once';

/** 狀態只由 scripts/feedback.ts 更新，網頁端唯讀 */
export type FeedbackStatus = 'open' | 'in_progress' | 'resolved' | 'wontfix';

/** 四個問答欄位；實際題目依類型不同 */
export type AnswerKey = 'title' | 'doing' | 'result' | 'expected';

export interface FeedbackDraft extends Record<AnswerKey, string> {
  kind: FeedbackKind;
  page: string;
  frequency: FeedbackFrequency | '';
  impact: FeedbackImpact;
}

export interface Feedback extends FeedbackDraft {
  id: string;
  reporter: string;
  appVersion: string;
  device: string;
  /** ISO 字串；資料缺漏時是空字串 */
  createdAt: string;
  status: FeedbackStatus;
  resolution: string;
}

interface Question {
  label: string;
  hint: string;
  example: string;
}

export const ANSWER_KEYS: readonly AnswerKey[] = ['title', 'doing', 'result', 'expected'];

/** 長度上限要和 firestore.rules 的 isNewFeedback 一致，否則送出會被拒絕 */
export const ANSWER_MAX_LENGTH: Record<AnswerKey, number> = {
  title: 80,
  doing: 2000,
  result: 2000,
  expected: 2000,
};

// ========== 選項名稱 ==========

export const KIND_LABEL: Record<FeedbackKind, string> = {
  bug: '系統出錯',
  ux: '操作不順手',
  idea: '新功能建議',
};

export const IMPACT_LABEL: Record<FeedbackImpact, string> = {
  blocking: '完全沒辦法用',
  slow: '可以繞過，但很麻煩',
  minor: '小問題，不影響使用',
};

/** 新功能沒有「影響」可言，改問想要的程度 */
export const IDEA_IMPACT_LABEL: Record<FeedbackImpact, string> = {
  blocking: '非常需要',
  slow: '有的話會方便很多',
  minor: '有空再做就好',
};

export const FREQUENCY_LABEL: Record<FeedbackFrequency, string> = {
  always: '每次都會',
  sometimes: '有時候會',
  once: '只發生過一次',
};

export const STATUS_LABEL: Record<FeedbackStatus, string> = {
  open: '待處理',
  in_progress: '處理中',
  resolved: '已處理',
  wontfix: '暫不處理',
};

export const FEEDBACK_KINDS: readonly FeedbackKind[] = ['bug', 'ux', 'idea'];
export const FEEDBACK_IMPACTS: readonly FeedbackImpact[] = ['blocking', 'slow', 'minor'];
export const FEEDBACK_FREQUENCIES: readonly FeedbackFrequency[] = ['always', 'sometimes', 'once'];
export const FEEDBACK_STATUSES: readonly FeedbackStatus[] = ['open', 'in_progress', 'resolved', 'wontfix'];

export const FEEDBACK_PAGES: readonly string[] = [
  '首頁', '學校課表', '行程月曆', '薪資計算', '記帳', '資產', '股票', '遊戲攻略', '登入', '其他／不確定',
];

// ========== 引導題目 ==========

/**
 * 直接問「請描述問題」往往只會得到「壞掉了」，
 * 所以拆成在做什麼、發生什麼、期望怎樣，並附上範例照著寫。全部選填，小問題一句話就能送。
 */
export const FEEDBACK_QUESTIONS: Record<FeedbackKind, Record<AnswerKey, Question>> = {
  bug: {
    title: {
      label: '用一句話說明問題',
      hint: '寫出哪個按鈕或功能怎麼了',
      example: '新增打工班表按「儲存」沒有反應',
    },
    doing: {
      label: '你當時在做什麼？',
      hint: '依序寫下操作步驟，越完整越容易找到原因',
      example: '1. 打開行程月曆，點 12 月 20 日\n2. 選班別、改結束時間\n3. 按「儲存」',
    },
    result: {
      label: '結果發生了什麼？',
      hint: '寫下看到的畫面，有錯誤訊息請照抄',
      example: '視窗沒有關閉，重新整理後也看不到那天的班',
    },
    expected: {
      label: '你原本預期會怎樣？',
      hint: '正常應該出現的結果',
      example: '月曆上會出現新的班次',
    },
  },
  ux: {
    title: {
      label: '哪個操作讓你覺得不順手？',
      hint: '一句話說明是哪個功能',
      example: '記帳要改日期得點很多下',
    },
    doing: {
      label: '你平常是怎麼操作的？',
      hint: '描述實際的使用情境與步驟',
      example: '每週日一次補記整週的花費，每筆都要重新選日期',
    },
    result: {
      label: '哪裡讓你覺得麻煩或看不懂？',
      hint: '例如步驟太多、字太小、找不到按鈕',
      example: '記完一筆日期就跳回今天，常常記錯天',
    },
    expected: {
      label: '你希望怎麼改會比較好？',
      hint: '有想法就寫，沒有也沒關係',
      example: '連續記帳時保留上一筆的日期',
    },
  },
  idea: {
    title: {
      label: '你希望新增什麼功能？',
      hint: '一句話說明想要的功能',
      example: '固定支出可以每個月自動記帳',
    },
    doing: {
      label: '在什麼情況下會用到？',
      hint: '描述會用到這個功能的時機',
      example: '每個月 5 號繳房租和訂閱費',
    },
    result: {
      label: '現在是怎麼處理的？有什麼不方便？',
      hint: '說明目前的做法和困擾',
      example: '每個月手動記同樣的三筆，常常忘記',
    },
    expected: {
      label: '理想中它應該怎麼運作？',
      hint: '有想法就寫，沒有也沒關係',
      example: '設定日期和金額後，時間到就自動新增',
    },
  },
};

// ========== 草稿與資料整理 ==========

export function createFeedbackDraft(kind: FeedbackKind, page = ''): FeedbackDraft {
  return { kind, page, title: '', doing: '', result: '', expected: '', frequency: '', impact: 'minor' };
}

/** 至少要有一句話，才知道要處理什麼 */
export function hasFeedbackContent(draft: FeedbackDraft): boolean {
  return ANSWER_KEYS.some((key) => draft[key].trim() !== '');
}

/** 標題是選填的，沒寫就用第一個有內容的回答代替 */
export function getFeedbackSummary(feedback: FeedbackDraft): string {
  return ANSWER_KEYS.map((key) => feedback[key].trim()).find(Boolean) ?? '（未填內容）';
}

export function getImpactLabel(kind: FeedbackKind, impact: FeedbackImpact): string {
  return (kind === 'idea' ? IDEA_IMPACT_LABEL : IMPACT_LABEL)[impact];
}

const toText = (value: unknown): string => (typeof value === 'string' ? value : '');

function pick<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

/** 逐欄檢查 Firestore 文件，舊資料或手動改過的資料也不會讓頁面壞掉 */
export function toFeedback(id: string, data: Record<string, unknown>): Feedback {
  return {
    id,
    kind: pick(FEEDBACK_KINDS, data.kind, 'bug'),
    page: toText(data.page),
    title: toText(data.title),
    doing: toText(data.doing),
    result: toText(data.result),
    expected: toText(data.expected),
    frequency: pick<FeedbackFrequency | ''>([...FEEDBACK_FREQUENCIES, ''], data.frequency, ''),
    impact: pick(FEEDBACK_IMPACTS, data.impact, 'minor'),
    reporter: toText(data.reporter),
    appVersion: toText(data.appVersion),
    device: toText(data.device),
    createdAt: toText(data.createdAt),
    status: pick(FEEDBACK_STATUSES, data.status, 'open'),
    resolution: toText(data.resolution),
  };
}
