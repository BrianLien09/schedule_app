# stock-quote：台股報價 Worker

schedule-app 資產頁用的台股報價代理。證交所、FinMind、Yahoo 的 API 不開放瀏覽器跨網域讀取（或需要金鑰），GitHub Pages 又是純靜態網站，所以由這個 Cloudflare Worker 轉一手。

## 端點

| 路徑 | 用途 | 快取 |
| --- | --- | --- |
| `GET /quote?symbols=2330,0050,6488` | 即時報價（最多 40 檔），回傳現價、昨收、漲跌、開高低、報價時間 | 盤中 15 秒、收盤後 5 分鐘 |
| `GET /list` | 全部上市櫃股票與 ETF（約 2,400 檔、50KB），前端自動補全用 | 6 小時（缺上市或上櫃時 5 分鐘） |
| `GET /chart?symbol=2330&market=tse&range=1d` | 個股走勢（1d／5d／1mo／6mo／1y）＋52 週高低＋本益比、殖利率、淨值比 | 盤中 1 日圖 60 秒，其他 1 小時 |
| `GET /spark?symbols=2330:tse,6488:otc` | 關注卡片的當日小走勢（最多 40 檔） | 盤中 60 秒、收盤後 1 小時 |

## 資料來源（全部免費）

| 來源 | 用途 |
| --- | --- |
| `mis.twse.com.tw` getStockInfo.jsp | 即時報價，上市、上櫃都查得到 |
| 證交所 openapi `STOCK_DAY_ALL` | 上市清單＋上市收盤價備援（即時報價抓不到時） |
| 證交所 openapi `BWIBBU_ALL` | 上市本益比、殖利率、淨值比 |
| FinMind `TaiwanStockInfo` | 上櫃清單（含上櫃 ETF） |
| FinMind `TaiwanStockPER` | 上櫃本益比、殖利率、淨值比（打開個股詳情時一檔一檔查，快取一天） |
| Yahoo Finance chart／spark（非官方、免金鑰） | 走勢圖、關注卡片小走勢、52 週高低 |

不用櫃買中心 openapi：它擋 Cloudflare 的 IP（一直轉址到錯誤頁），已經放棄。

FinMind 的 token 用 secret 存：`npx wrangler secret put FINMIND_TOKEN`。沒設也能跑，但額度會算在 Cloudflare 共用的 IP 上，可能被別人用光。

## 免費額度

- Workers 免費版每天 10 萬次請求。前端只在「盤中、停在股票或關注分頁、畫面在前景」時每 30 秒查一次，持股與關注合併成一次請求；收盤後、切到其他頁或 App 在背景時都不查。整個交易日一直開著約 550 次，個人使用綽綽有餘。
- 每次請求有 10ms CPU 上限；FinMind 上櫃清單原始約 600KB，解析後只留代號與名稱，6 小時才解析一次。
- 沒用 KV 或 D1，不會有寫入額度問題。
- FinMind 免費帳號每小時 600 次：清單 6 小時抓一次、本益比每檔每天最多查一次，一天只用幾十次。

## 部署

1. 在這個資料夾開終端機：`cd workers/stock-quote`
2. 第一次先安裝：`npm install`
3. 登入 Cloudflare（會開瀏覽器）：`npx wrangler login`
4. 部署：`npm run deploy`
5. 確認網址是 `https://stock-quote.brianlien09.workers.dev`。如果不同，到 schedule-app 的 `src/services/stockQuoteService.ts` 修改預設網址。

本機測試：`npm run dev` 會在 `http://localhost:8787` 啟動，schedule-app 的 `.env.local` 加上 `NEXT_PUBLIC_STOCK_API_URL=http://localhost:8787` 就會改連本機。

允許呼叫的網站寫在 `wrangler.toml` 的 `ALLOWED_ORIGINS`；localhost 與 192.168.x.x 一律放行。
