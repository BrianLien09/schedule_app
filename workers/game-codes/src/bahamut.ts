/**
 * 解析巴哈姆特「兌換碼集中串」首篇的表格
 *
 * 表格是一整張，依序分成台服、日服、國際服三段，每段第一列是標題（台服｜更新日｜兌換期限）。
 * 這裡只取台服那段。解析函式不碰網路，才能直接用測試檔驗證。
 */

export interface BahamutCode {
  code: string;
  /** 板友更新或最後測試有效的日期 YYYY-MM-DD */
  confirmedOn: string | null;
  /** 兌換期限 YYYY-MM-DD（台灣時間當天結束前有效）；文章沒寫就是 null */
  expiresOn: string | null;
  note: string;
}

export interface BahamutCodeList {
  codes: BahamutCode[];
  /** 板務最後一次實測全部兌換碼的日期 */
  lastTestedOn: string | null;
}

interface MonthDay {
  month: number;
  day: number;
}

const DATE_PATTERN = /(\d{1,2})\/(\d{1,2})/g;

// ========== 文字處理 ==========

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** 拿掉標籤並還原 HTML 實體；br 換成空白，避免前後文字黏在一起 */
function toText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, value: string) => String.fromCodePoint(Number(value)))
    .replace(/&#x([0-9a-f]+);/gi, (_, value: string) => String.fromCodePoint(parseInt(value, 16)))
    .replace(/&([a-z]+);/gi, (raw, name: string) => ENTITIES[name.toLowerCase()] ?? raw)
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function monthDays(text: string): MonthDay[] {
  return [...text.matchAll(DATE_PATTERN)]
    .map((match) => ({ month: Number(match[1]), day: Number(match[2]) }))
    .filter(({ month, day }) => month >= 1 && month <= 12 && day >= 1 && day <= 31);
}

// ========== 補上年份 ==========

function dateKey(year: number, { month, day }: MonthDay): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addDays(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 文章只寫月/日。更新日一定是過去，所以比今天還晚就代表是去年；多留一天容忍時區差 */
function pastDate(value: MonthDay, today: string): string {
  const year = Number(today.slice(0, 4));
  const key = dateKey(year, value);
  return key > addDays(today, 1) ? dateKey(year - 1, value) : key;
}

/** 期限不會早於更新日，早於就代表跨年了（12/28 更新、1/3 到期） */
function deadlineDate(value: MonthDay, confirmedOn: string): string {
  const year = Number(confirmedOn.slice(0, 4));
  const key = dateKey(year, value);
  return key < confirmedOn ? dateKey(year + 1, value) : key;
}

// ========== 主要流程 ==========

/**
 * @param html 文章頁完整 HTML
 * @param today 台灣今天的日期 YYYY-MM-DD，用來推算年份
 * @throws 找不到台服表格時丟錯。寧可讓前端顯示抓取失敗，也不要把「改版了」誤報成「目前沒有兌換碼」
 */
export function parseBahamutCodes(html: string, today: string): BahamutCodeList {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => (
    [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => toText(cell[1]))
  ));

  const start = rows.findIndex((cells) => cells[0] === '台服');
  if (start === -1) throw new Error('找不到台服兌換碼表格，巴哈文章格式可能改了');

  const codes: BahamutCode[] = [];
  for (const cells of rows.slice(start + 1)) {
    const [code = '', updated = '', deadline = ''] = cells;
    // 遇到下一個伺服器的標題列就結束
    if (/^(日服|國際服|韓服|陸服)$/.test(code)) break;
    if (!code) continue;

    const confirmed = monthDays(updated)[0];
    const confirmedOn = confirmed ? pastDate(confirmed, today) : null;
    const deadlines = monthDays(deadline);
    const lastDeadline = deadlines[deadlines.length - 1];
    codes.push({
      code,
      confirmedOn,
      expiresOn: lastDeadline ? deadlineDate(lastDeadline, confirmedOn ?? today) : null,
      note: deadline.replace(/\d{1,2}\/\d{1,2}(\s*[~～-]\s*\d{1,2}\/\d{1,2})?/g, '').replace(/^\*+/, '').trim(),
    });
  }

  const tested = /最終測試日[：:]\s*(\d{1,2}\/\d{1,2})/.exec(toText(html.replace(/<script[\s\S]*?<\/script>/gi, '')));
  const testedDay = tested ? monthDays(tested[1])[0] : undefined;
  return { codes, lastTestedOn: testedDay ? pastDate(testedDay, today) : null };
}
