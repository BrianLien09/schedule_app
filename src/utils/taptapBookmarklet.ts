/**
 * TapTap 合集的書籤小工具
 *
 * 為什麼不做成自動抓取：TapTap 用防機器人驗證擋程式連線，robots.txt 也禁止爬它的 API，
 * 所以改成「使用者自己打開合集頁 → 點一下書籤」，整理畫面上的標題、連結和封面；
 * 合集頁的共鳴碼會被截斷，因此最新的幾篇再放慢速度打開原文頁讀完整的碼。
 *
 * 內容是一段會在 TapTap 網頁上執行的純 JS，不能用到這個專案的任何東西，因此以字串保存。
 */
const CAPTURE_SOURCE = `
(async () => {
  const SELECTOR = 'a.user-ugc-collection-moment-item[href*="/moment/"]';
  const old = document.getElementById('daymate-capture');
  if (old) old.remove();

  const box = document.createElement('div');
  box.id = 'daymate-capture';
  box.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647;padding:20px;border-radius:16px;background:#f0ece1;color:#3d3a36;font:600 15px/1.6 sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.4);display:grid;gap:12px;max-width:280px';
  const label = document.createElement('div');
  box.append(label);
  document.body.append(box);

  const match = location.pathname.match(/collections\\/(\\d+)/);
  if (!match) {
    label.textContent = '請先打開 TapTap 的合集頁，再點這個書籤';
    setTimeout(() => box.remove(), 4000);
    return;
  }

  const found = new Map();
  const collect = () => {
    document.querySelectorAll(SELECTOR).forEach((link) => {
      const id = link.getAttribute('href').match(/moment\\/(\\d+)/)[1];
      const title = link.querySelector('.user-ugc-collection-moment-item__title');
      const summary = link.querySelector('.user-ugc-collection-moment-item__summary');
      const image = link.querySelector('img');
      found.set(id, {
        id,
        title: title ? title.textContent.trim() : '',
        summary: summary ? summary.innerText.trim() : '',
        cover: image ? (image.currentSrc || image.src) : '',
      });
    });
  };

  const total = Number((document.body.innerText.match(/共\\s*(\\d+)\\s*篇/) || [])[1] || 0);
  let idle = 0;
  while (idle < 6 && (!total || found.size < total)) {
    const before = found.size;
    collect();
    label.textContent = '整理中… ' + found.size + (total ? ' / ' + total : '') + ' 篇';
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((resolve) => setTimeout(resolve, 900));
    idle = found.size === before ? idle + 1 : 0;
  }
  collect();

  const readCodes = async (id) => {
    const response = await fetch('/moment/' + id);
    if (!response.ok) return [];
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    page.querySelectorAll('script,style').forEach((node) => node.remove());
    page.querySelectorAll('br').forEach((node) => node.replaceWith('\\n'));
    page.querySelectorAll('p,div,li').forEach((node) => node.append('\\n'));
    const text = page.body.textContent;
    const end = text.search(/\\n\\s*合集\\s*\\n|猜你想搜|前往论坛/);
    if (end < 0) return [];
    const lines = text.slice(0, end).split('\\n').map((line) => line.trim()).filter(Boolean);
    return lines.flatMap((line, index) => (
      /^[A-Za-z0-9+/]{16,}={0,2}$/.test(line) ? [{ label: lines[index - 1] || '', code: line }] : []
    ));
  };
  const latest = [...found.keys()].sort((a, b) => b.length - a.length || b.localeCompare(a)).slice(0, 12);
  for (const [index, id] of latest.entries()) {
    label.textContent = '讀取最新攻略的共鳴碼… ' + (index + 1) + ' / ' + latest.length;
    try {
      const codes = await readCodes(id);
      if (codes.length) found.get(id).codes = codes;
    } catch (error) {
      console.warn(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  const heading = document.querySelector('main') ? document.querySelector('main').innerText.trim().split('\\n')[0] : '';
  const payload = JSON.stringify({
    type: 'daymate-taptap',
    version: 1,
    collectionId: match[1],
    collectionTitle: heading,
    items: [...found.values()],
  });

  label.textContent = '整理好 ' + found.size + ' 篇，複製後回到遊戲攻略頁按「貼上剪貼簿」';
  const button = document.createElement('button');
  button.textContent = '複製';
  button.style.cssText = 'padding:12px 16px;border:0;border-radius:10px;background:#a66a58;color:#fff;font:700 15px sans-serif;cursor:pointer';
  button.onclick = async () => {
    await navigator.clipboard.writeText(payload);
    button.textContent = '已複製';
    setTimeout(() => box.remove(), 1200);
  };
  box.append(button);
})();
`;

/** 可以直接當書籤網址的字串 */
export function buildTaptapBookmarklet(): string {
  return `javascript:${encodeURIComponent(CAPTURE_SOURCE.trim())}`;
}
