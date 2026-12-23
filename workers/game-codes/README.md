# game-codes Worker

把巴哈姆特的兌換碼集中串與官網的版本活動公告整理成 JSON，給 schedule-app 的遊戲攻略頁使用。

| 路徑 | 說明 |
| --- | --- |
| `GET /codes/reverse-1999` | 重返未來：1999 台服兌換碼，快取 30 分鐘 |
| `GET /events/reverse-1999` | 目前版本的徵集與活動檔期，從官網首頁找最新的「版本活動一覽」，快取 30 分鐘 |

- 來源文章只寫月／日，年份由更新日與今天推算。
- 找不到台服表格時回 502，不會回空清單，避免把「文章改版」誤認成「沒有兌換碼」。

## 本機測試

1. `npm install`
2. `npm run dev`，預設在 `http://localhost:8787`
3. 在專案根目錄的 `.env.local` 加上 `NEXT_PUBLIC_GAME_CODES_API_URL=http://localhost:8787`

## 部署

`npm run deploy`（需要先 `npx wrangler login`）。部署後到 `https://game-codes.<帳號子網域>.workers.dev/codes/reverse-1999` 確認有回傳兌換碼。
