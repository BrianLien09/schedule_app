# stock-quote：台股報價 Worker

schedule-app 資產頁用的台股報價代理。證交所與櫃買中心的 API 不開放瀏覽器跨網域讀取，GitHub Pages 又是純靜態網站，所以由這個 Cloudflare Worker 轉一手。

## 端點

| 路徑 | 用途 | 快取 |
| --- | --- | --- |
| `GET /quote?symbols=2330,0050,6488` | 即時報價（最多 40 檔），回傳現價、昨收、漲跌、開高低、報價時間 | 盤中 15 秒、收盤後 5 分鐘 |
| `GET /list` | 全部上市櫃股票與 ETF（約 2,400 檔、50KB），前端自動補全用 | 6 小時 |

## 資料來源（全部免費、免金鑰）

| 來源 | 用途 |
| --- | --- |
| `mis.twse.com.tw` getStockInfo.jsp | 即時報價，上市、上櫃都查得到 |
| 證交所 openapi `STOCK_DAY_ALL` | 上市清單＋即時報價抓不到時的收盤價備援 |
| 櫃買中心 openapi `tpex_mainboard_quotes` | 上櫃清單＋收盤價備援 |

## 免費額度

- Workers 免費版每天 10 萬次請求。前端只在「盤中、停在股票或關注分頁、畫面在前景」時每 30 秒查一次，持股與關注合併成一次請求；收盤後、切到其他頁或 App 在背景時都不查。整個交易日一直開著約 550 次，個人使用綽綽有餘。
- 每次請求有 10ms CPU 上限，所以上櫃清單刻意不用含權證的 5MB 端點。
- 沒用 KV 或 D1，不會有寫入額度問題。

## 部署

1. 在這個資料夾開終端機：`cd workers/stock-quote`
2. 第一次先安裝：`npm install`
3. 登入 Cloudflare（會開瀏覽器）：`npx wrangler login`
4. 部署：`npm run deploy`
5. 確認網址是 `https://stock-quote.brianlien09.workers.dev`。如果不同，到 schedule-app 的 `src/services/stockQuoteService.ts` 修改預設網址。

本機測試：`npm run dev` 會在 `http://localhost:8787` 啟動，schedule-app 的 `.env.local` 加上 `NEXT_PUBLIC_STOCK_API_URL=http://localhost:8787` 就會改連本機。

允許呼叫的網站寫在 `wrangler.toml` 的 `ALLOWED_ORIGINS`；localhost 與 192.168.x.x 一律放行。
