import { isHttpUrl } from '@/data/gameGuides';
import { parseTaptapPayload, type TaptapPayload } from '@/utils/guideImport';

/**
 * 智慧貼上：判斷剪貼簿內容是哪一種資料
 *
 * 判斷結果只是預填，存檔前使用者都能改類型，所以規則以「常見情況猜對」為主，不追求涵蓋所有格式。
 */
export type PasteResult =
  | { kind: 'empty' }
  | { kind: 'taptap'; payload: TaptapPayload }
  | { kind: 'taptap-collection'; url: string }
  | { kind: 'codes'; codes: PastedCode[] }
  | { kind: 'link'; url: string; title: string }
  | { kind: 'resonance'; code: string }
  | { kind: 'markdown'; title: string; content: string };

export interface PastedCode {
  code: string;
  expiresOn: string;
}

const URL_PATTERN = /https?:\/\/[^\s<>"'，。）)」』】]+/;
const DATE_PATTERN = /(?:(\d{4})\s*[/\-年.]\s*)?(\d{1,2})\s*[/\-月.]\s*(\d{1,2})\s*日?/g;
const MARKDOWN_PATTERN = /^\s{0,3}(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|\|.+\|)|\*\*[^*]+\*\*|!?\[[^\]]*\]\([^)]+\)/m;

// ========== 兌換碼 ==========

function toDateKey(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  // 2/30 這種不存在的日期會被自動進位，比對回來不一樣就視為無效
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return date.toISOString().slice(0, 10);
}

/** 沒寫年份時取「今天之後最近的那一次」，因為兌換期限通常在未來 */
function readDeadline(text: string, today: string): string {
  const matches = [...text.matchAll(DATE_PATTERN)];
  const last = matches[matches.length - 1];
  if (!last) return '';
  const month = Number(last[2]);
  const day = Number(last[3]);
  if (last[1]) return toDateKey(Number(last[1]), month, day);

  const year = Number(today.slice(0, 4));
  const key = toDateKey(year, month, day);
  // 剛過期不久的保留今年，隔了半年以上才當成明年
  const halfYearAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 183 * 86_400_000).toISOString().slice(0, 10);
  return key && key < halfYearAgo ? toDateKey(year + 1, month, day) : key;
}

/** 遊戲兌換碼可能是英數字，也可能是一句中文（例如「將聖杯打碎在過去」） */
function isCodeLike(text: string): boolean {
  if (/^[A-Za-z0-9][A-Za-z0-9_-]{3,23}$/.test(text)) {
    // 全小寫的單字比較像一般文字，不是兌換碼
    return /\d/.test(text) || text === text.toUpperCase();
  }
  return /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ーA-Za-z0-9]{4,20}$/u.test(text)
    && /[\p{Script=Han}\p{Script=Katakana}]/u.test(text);
}

function readCodeLine(line: string, today: string): PastedCode | null {
  const cleaned = line.trim().replace(/^[-*•・]\s*/, '').replace(/^(?:兌換碼|禮包碼|序號|code)\s*[:：]\s*/i, '');
  if (isCodeLike(cleaned)) return { code: cleaned, expiresOn: '' };

  // 「QVPVWPWX 期限 12/27」：第一段是碼，後面要真的有日期才算
  const [first, ...rest] = cleaned.split(/[\s|｜,，、]+/);
  const expiresOn = readDeadline(rest.join(' '), today);
  return isCodeLike(first) && expiresOn ? { code: first, expiresOn } : null;
}

function readCodes(text: string, today: string): PastedCode[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length > 40) return [];
  const codes = lines.map((line) => readCodeLine(line, today));
  // 每一行都要像兌換碼才算，避免把短句筆記拆成一堆碼
  return codes.every((item) => item !== null) ? codes : [];
}

/** 共鳴碼是 Base64，大小寫混雜而且比兌換碼長 */
function isResonanceCode(text: string): boolean {
  return /^[A-Za-z0-9+/]{20,}={0,2}$/.test(text) && text.length % 4 === 0 && /[a-z]/.test(text) && /[A-Z]/.test(text);
}

// ========== 筆記標題 ==========

export function markdownTitle(content: string, fallback = ''): string {
  const heading = /^#{1,6}\s+(.+)$/m.exec(content)?.[1];
  const firstLine = content.split(/\r?\n/).find((line) => line.trim()) ?? '';
  const title = (heading ?? (fallback || firstLine)).replace(/[*_`#]/g, '').trim();
  return title.slice(0, 60);
}

// ========== 主要判斷 ==========

export function detectPaste(raw: string, today: string): PasteResult {
  const text = raw.replace(/^\ufeff/, '').trim();
  if (!text) return { kind: 'empty' };

  const payload = parseTaptapPayload(text);
  if (payload) return { kind: 'taptap', payload };

  if (isResonanceCode(text)) return { kind: 'resonance', code: text };

  // 分享功能常把標題和網址一起複製，所以三行內、只有一個網址都當成連結
  const urls = text.match(new RegExp(URL_PATTERN, 'g')) ?? [];
  const isShareText = text.split(/\r?\n/).length <= 3 && !MARKDOWN_PATTERN.test(text);
  if (urls.length === 1 && isHttpUrl(urls[0]) && isShareText) {
    const url = urls[0];
    if (/taptap\.(cn|io)\/user\/\d+\/collections\/\d+/.test(url)) return { kind: 'taptap-collection', url };
    const title = text.replace(url, '').replace(/\s+/g, ' ').replace(/^[\s:：\-–|｜]+|[\s:：\-–|｜]+$/g, '');
    return { kind: 'link', url, title };
  }

  const codes = readCodes(text, today);
  if (codes.length > 0) return { kind: 'codes', codes };

  return { kind: 'markdown', title: markdownTitle(text), content: text };
}
