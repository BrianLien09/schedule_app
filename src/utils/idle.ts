/**
 * 排到瀏覽器有空時才執行，不跟首屏渲染與動畫搶主執行緒
 *
 * @returns 取消執行的函式，可直接當 useEffect 的清理函式
 */
export function runWhenIdle(task: () => void, timeout = 3000): () => void {
  // Safari 沒有 requestIdleCallback，改用延遲代替
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(task, { timeout });
    return () => window.cancelIdleCallback(handle);
  }
  const timer = window.setTimeout(task, 800);
  return () => window.clearTimeout(timer);
}
