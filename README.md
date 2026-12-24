<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="DayMate：排好班，薪水就算好了。給學生與兼職工作者的課表、班表、薪資與記帳工具。">
</p>

DayMate 是一個網頁 App，把課表、打工班表、薪資和日常花費放在一起。在月曆上排好班，當月薪資單就會跟著更新，不必再抄一次工時。

**[開啟 DayMate](https://schedule-app.brianlien09.workers.dev/)**（資料功能限白名單內的 Google 帳號；想自己用，請看[快速開始](#快速開始)）

## 排班與薪資

<p align="center">
  <img src="./assets/readme/schedule-salary.webp" width="100%" alt="行程月曆標示晚班、假日班與待辦，旁邊是學校課表，以及由同一批班次算出的 12 月薪資單。">
</p>

- **行程月曆**：按月排班，也能放待辦。常用班別存成範本，下次直接套用。
- **薪資計算**：依工時與時薪產生月薪資單，另有趨勢與工時分析。支援 Excel 匯入匯出、PDF 與列印。
- **學校課表**：用節次網格看整週課程，每堂課可以寫筆記、記作業與考試，並匯出成行事曆檔（.ics）。
- **首頁總覽**：今天的課與班、七天內的重要安排、待辦事項和本月概況。

## 記帳、資產與股票

<p align="center">
  <img src="./assets/readme/finance.webp" width="100%" alt="記帳月曆以顏色深淺顯示每天花費，中間是現金、銀行、電子錢包與信用卡的帳戶卡片，右側是個股一年走勢。">
</p>

- **記帳**：月曆顏色越深，那天花得越多。點日期或分類就能篩選明細，月底有月結收據和分析。
- **資產**：看淨資產、每個帳戶的餘額走勢，以及接下來哪天會扣多少卡費。可以記錄公司、父母等外部對象的轉帳。
- **股票**：查台股行情與走勢，管理庫存損益、關注清單和目標價。畫面會標明是盤中更新時間還是收盤時間。

## 遊戲攻略

<p align="center">
  <img src="./assets/readme/games.webp" width="100%" alt="左側是《重返未來：1999》的版本時間軸，標示今天的位置與每個檔期剩幾天，下方是兌換碼票券；右側是手機版的《崩壞：星穹鐵道》兌換碼清單。">
</p>

目前支援《重返未來：1999》與《崩壞：星穹鐵道》，也可以自己新增其他遊戲。

- **版本時間軸**：看目前版本的抽卡、活動與福利各剩幾天，還沒開始的檔期用斜紋標示。
- **兌換碼**：做成票券，點一下就複製。用不了的碼可以標註失效，之後也能恢復。
- **攻略牆**：依分類、版本或關鍵字找攻略，從卡片直接開原文。《重返未來：1999》的攻略附有共鳴碼時，也能直接複製。
- **智慧貼上**：貼上兌換碼、網址或 Markdown，會自動判斷類型再新增。

兩款遊戲的兌換碼與活動檔期由 [`workers/game-codes`](./workers/game-codes/README.md) 自動抓取，資料來源列在它的說明文件。攻略與手動新增的兌換碼由白名單成員共用。

App 可以安裝到手機桌面。

<sub>日程、薪資與記帳畫面使用示範資料；股價、兌換碼與活動檔期為截圖當天的內容。</sub>

## 資料怎麼串起來

<p align="center">
  <img src="./assets/readme/flow.svg" width="100%" alt="行程月曆與薪資計算共用同一份班表；班表再送到首頁、家庭月曆與 Discord。記帳與轉帳推算帳戶餘額，再合成淨資產。">
</p>

月曆和薪資頁讀寫的是同一份 `salaryRecords`，改一邊，另一邊就會更新。帳戶餘額由你填的起始金額，加上之後的收支、轉帳與自動扣繳推算，所以沒記到的消費不會反映在餘額裡。

除了遊戲攻略，個人資料都依 Google 帳號分開存放，只有本人能讀寫。

## 快速開始

需要 Node.js 22.19 以上。

```bash
git clone https://github.com/BrianLien09/schedule_app.git
cd schedule_app
npm install
npm run dev
```

開啟 [http://localhost:3000](http://localhost:3000) 就能看到畫面。登入與儲存資料需要自己的 Firebase 專案：

1. 在 Firebase 主控台建立專案，啟用 Authentication 的 Google 登入與 Firestore。
2. 在專案根目錄建立 `.env.local`，填入網頁應用程式的設定值：

   ```bash
   NEXT_PUBLIC_FIREBASE_API_KEY=...
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
   NEXT_PUBLIC_FIREBASE_APP_ID=...
   ```

3. 把 [`firestore.rules`](./firestore.rules) 裡的 Email 白名單改成自己的帳號，再發布到該專案。
4. 重新啟動 `npm run dev`。

沒有設定 Firebase 時，專案仍可正常建置，只是無法登入。

## 開發與部署

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 啟動開發伺服器 |
| `npm test` | 執行 `tests/` 的單元測試 |
| `npm run lint` | ESLint 檢查 |
| `npm run build` | 靜態匯出到 `out/` |

推送到 `main` 後，GitHub Actions 會自動建置並發布到 Cloudflare Workers（只有靜態檔，請求免費且不限次數）。需要手動發布時，先執行 `npx wrangler login`，再用 `npm run deploy`。

第一次部署前要準備：

1. 把 Firebase 設定值與 `CLOUDFLARE_API_TOKEN` 加到儲存庫的 Actions Secrets。token 用 Cloudflare 的「Edit Cloudflare Workers」範本建立。
2. 到 Firebase Console 的 Authentication → Settings → Authorized domains 加入網站網域，否則 Google 登入會出現 `auth/unauthorized-domain`。
3. 把網站網址加進兩支 Worker 的 `ALLOWED_ORIGINS`，再各自重新部署。

使用 Next.js 16（App Router）、React 19、TypeScript、Firebase、Motion 與 CSS Modules。

```text
src/
├── app/          頁面路由
├── components/   依功能分類的元件
├── hooks/        各功能的資料讀寫流程
├── services/     Firestore、家庭月曆同步與股票報價
├── utils/        薪資、記帳、課表等計算
├── data/         型別與預設資料
├── config/       導覽與權限設定
├── context/      登入、通知與確認對話框狀態
└── lib/          Firebase 初始化
workers/stock-quote/   台股報價代理（Cloudflare Worker）
workers/game-codes/    兌換碼與版本活動抓取（Cloudflare Worker）
scripts/               測試與資料遷移腳本
tests/                 單元測試
```

## 進階設定

<details>
<summary><strong>Firestore 資料權限</strong></summary>

<br>

規則以 [`firestore.rules`](./firestore.rules) 為準，所有存取都要先通過 Email 白名單。

| 路徑 | 權限 |
| --- | --- |
| `/users/{自己的 UID}/{集合}` | 只有本人能讀寫 |
| `/shared/data/gameGuides`、`games`、`gameCodes` | 白名單成員可讀，管理帳號可寫 |
| `/shared/data/courses` | 白名單成員可讀，管理帳號可寫（舊版共用課表） |
| 其他路徑 | 一律禁止 |

可以使用的個人集合：

- 日程：`courses`、`courseNotes`、`events`、`todos`
- 班表與薪資：`salaryRecords`、`workShifts`、`shiftTemplates`、`workRoles`
- 記帳與資產：`expenseRecords`、`expenseAccounts`、`expenseSettings`、`accountTransfers`
- 股票：`stockHoldings`、`stockWatchlist`
- 生活費：`allowanceRecords`、`allowanceSourceTypes`

新增集合時，要同時更新 `firestore.rules` 與 `src/services/firestoreCollections.ts`，並重新發布規則。

</details>

<details>
<summary><strong>股票報價</strong></summary>

<br>

行情來源不開放瀏覽器直接讀取，所以由 [`workers/stock-quote`](./workers/stock-quote/README.md) 代為查詢。本機開發可以直接使用預設的 Worker；部署到自己的網域時，需要另外部署一份：

1. 依 Worker 的說明文件部署，並把網站網址加進 `wrangler.toml` 的 `ALLOWED_ORIGINS`。
2. 在建置環境設定 `NEXT_PUBLIC_STOCK_API_URL` 為 Worker 網址。用 GitHub Actions 建置時，也要把這個變數加進 `deploy.yml` 的 Build 步驟。

</details>

<details>
<summary><strong>家庭月曆同步（family-web）</strong></summary>

<br>

指定帳號的班表與自行勾選的待辦，可以同步到另一個 Firebase 專案的 `/schedules`，內容不含薪資欄位。需要另外設定：

```bash
NEXT_PUBLIC_FAMILY_FIREBASE_API_KEY=...
NEXT_PUBLIC_FAMILY_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FAMILY_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FAMILY_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FAMILY_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FAMILY_FIREBASE_APP_ID=...
```

- 可同步的帳號、標題前綴與分類寫在 `src/config/permissions.ts`，對方專案的規則也要允許這些帳號讀寫 `/schedules`。
- 班表新增或編輯後會自動同步。既有班表可用行程月曆的按月同步補上。
- 待辦至少要有一個日期才能同步，範圍最多一年。編輯日期、取消同步、完成或刪除時，會清掉舊的同步記錄。
- 同步失敗不影響個人資料的保存，可以在頁面的同步狀態重試。

</details>

<details>
<summary><strong>Discord 每晚提醒</strong></summary>

<br>

提醒功能不在這個儲存庫，而是由個人通知服務 **notify-hub**（Cloudflare Worker）的 `schedule-discord` 任務負責。

- **時間**：台灣時間每天 22:00 提醒隔日安排，週日改發下週總覽。
- **內容**：讀取每位使用者的 `salaryRecords` 班表，以及範圍內未完成的 `todos`。沒有安排就不發。
- **憑證**：存放在 notify-hub 的 Cloudflare Secrets：`SCHEDULE_FIREBASE_SERVICE_ACCOUNT`、`SCHEDULE_DISCORD_WEBHOOK_URL`、`SCHEDULE_USER_UIDS`（格式為 `uid=名稱,uid=名稱`）。
- **注意**：修改 `salaryRecords` 或 `todos` 的欄位時，要同步更新 notify-hub 的 `src/jobs/schedule-discord/`，否則提醒會讀不到資料。

手動測試（會立即發送）：

```bash
curl -X POST -H "Authorization: Bearer <TRIGGER_SECRET>" "https://notify-hub.<子網域>.workers.dev/run?mode=daily&job=schedule-discord"
```

</details>

<details>
<summary><strong>遷移舊版共用資料</strong></summary>

<br>

舊版把個人資料放在 `/shared/data/{集合}`。[`scripts/migrate-shared-data.mjs`](./scripts/migrate-shared-data.mjs) 可以把它複製到指定使用者底下，不會刪除來源，也不會遷移遊戲攻略。

先準備有 Firestore 存取權限的 service account JSON，只放在本機。務必指定 `--target-uid`，並且只填真正擁有這份資料的人。

```bash
node scripts/migrate-shared-data.mjs --credentials <service-account.json> --project-id <firebase-project-id> --target-uid <uid>
```

這個指令只會預覽。結果正確後，在最後加上 `--apply` 才會寫入；只想遷移部分集合時，加上 `--collections courses,salaryRecords,workShifts`。遷移完成後再發布新規則。

</details>

## 作者

由 [Brian Lien](https://github.com/BrianLien09) 維護。
