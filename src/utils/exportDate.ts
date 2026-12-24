/** 今天的日期字串（YYYY-MM-DD），用於匯出檔名 */
export function todayString(): string {
  return new Date().toISOString().split('T')[0];
}
