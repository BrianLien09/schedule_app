<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="DayMate：將課程、班表與薪資整合成個人日常節奏的管理工具。">
</p>

<p align="center">
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16.1.1-3d3a36?logo=nextdotjs&logoColor=white" alt="Next.js 16.1.1"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5-5f7186?logo=typescript&logoColor=white" alt="TypeScript 5"></a>
  <a href="https://firebase.google.com/"><img src="https://img.shields.io/badge/Firebase-Firestore_%2B_Auth-b87e6b?logo=firebase&logoColor=white" alt="Firebase Firestore 與 Authentication"></a>
</p>

DayMate 是為學生與兼職工作者設計的日常管理工具。它將學校課表、行程月曆、薪資記錄、生活費與課程筆記集中在一個 App 中，讓每天要做什麼、何時上班、這個月賺了多少，都能在同一條工作流完成。

## 為什麼是 DayMate？

日程與薪資不是兩套互不相干的資料：班表會直接帶入薪資記錄，而首頁則把今日安排、事件與當月概況放在一起。登入後，一般資料依 Google 帳號分開保存；遊戲攻略才是家庭共用資料。未設定 Firebase 時，專案仍可正常建置。

```text
課表與班表 ──→ 今日儀表板 ──→ 薪資記錄與分析 ──→ Excel / PDF 報表
       │                  │
       └──→ Firestore 個人資料 ──→ 課程筆記、生活費與事件
                         └──→ 共用遊戲攻略（家庭成員可讀）
```

## 主要功能

### 規劃每天的節奏

- **學校課表**：以節次網格管理課程，支援跨節次呈現。
- **行程月曆**：按月查看、建立與編輯班別，主資料只屬於目前登入的 Google 帳號；指定帳號可同步班表摘要至 family-web。
- **首頁儀表板**：整合今天的課程與班別、近期事件、每月班表與統計概況。
- **課程筆記**：依課程整理筆記、作業與考試，追蹤截止日與完成狀態。

### 把班表轉成可用的薪資資料

- 以班別範本預填時段、時數與時薪；可從當月打工班表帶入薪資記錄。
- 提供明細、趨勢、工時與平均時薪分析，以及批次編輯與刪除。
- 支援 Excel 匯入與匯出、PDF 報表和列印。

### 補足生活與興趣記錄

- **記帳**：月曆帳本以顏色深淺顯示每天花費，點日期或分類就能篩選明細，另有月結收據與半年分析。
- **資產**：淨資產、帳戶餘額走勢與未來卡費扣款時間軸，帳戶與轉帳集中在同一頁。
- **股票**：獨立頁面查詢台股即時行情與走勢，並管理庫存損益與關注清單。
- **生活費記錄**：管理支出資料與類別。
- **遊戲攻略中心**：建立、編輯並以版本與類型篩選攻略內容。
- **PWA**：提供可安裝的 Web App 設定與 Service Worker 快取。
- **保存與同步狀態**：顯示雲端保存、離線等待及讀取失敗；家庭月曆同步失敗可在目前頁面重試原操作（含刪除）。重新載入後，班表可透過行程月曆的按月同步重新送出。
- **Discord 提醒**：每晚把隔日的打工班表與待辦推到 Discord，詳見下方「Discord 提醒」。

### Discord 提醒

Discord 提醒不在這個儲存庫裡。它是個人通知中樞 **notify-hub**（Cloudflare Worker，位於 `02_Tools/notify-hub`）的 `schedule-discord` 任務，和其他專案的通知共用同一個 Cron。

- **時間**：每天台灣時間 22:00。週一至週六提醒隔日安排，週日改發下週總覽。
- **內容**：每位使用者各發一則訊息（以顏色與名稱區分），讀取 `/users/{uid}/salaryRecords` 的班表，以及 `/users/{uid}/todos` 中起日或迄日落在範圍內的未完成待辦。該使用者沒有任何安排時就不發。
- **憑證**：存放於 notify-hub 的 Cloudflare Secrets，名稱都加上 `SCHEDULE_` 前綴（`SCHEDULE_FIREBASE_SERVICE_ACCOUNT`、`SCHEDULE_DISCORD_WEBHOOK_URL`、`SCHEDULE_USER_UIDS`，格式為 `uid=名稱,uid=名稱`），不放在儲存庫。
- **注意**：修改 `salaryRecords` 或 `todos` 的欄位結構時，要同步更新 notify-hub 的 `src/jobs/schedule-discord/`，否則提醒會讀不到資料。

手動測試（會立即發送）：

```bash
curl -X POST -H "Authorization: Bearer <TRIGGER_SECRET>" "https://notify-hub.<子網域>.workers.dev/run?mode=daily&job=schedule-discord"
```

## 技術與資料流

| 層次 | 使用方式 |
| --- | --- |
| 介面 | Next.js App Router、React 19、CSS Modules 與 CSS Variables |
| 資料 | Firebase Authentication（Google 登入）與 Firestore 即時訂閱 |
| 結構 | 頁面 → Custom Hooks → Firestore Service → 個人 `/users/{uid}/{collection}`；攻略 `/shared/data/gameGuides` |
| 匯出 | `xlsx`、`jspdf`、`html2canvas` |
| 部署 | GitHub Pages 靜態匯出（production base path：`/schedule_app`） |

## 快速開始

### 1. 安裝並啟動

```bash
npm install
npm run dev
```

開啟 [http://localhost:3000](http://localhost:3000)。

### 2. 設定 Firebase（選用）

若要使用 Google 登入與雲端資料，建立 `.env.local`：

```bash
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
```

`src/lib/firebase.ts` 會先檢查設定是否完整；未設定時不會初始化 Firebase，因此仍可執行靜態建置。

若要啟用 family-web 班表同步，另外設定以下 secondary Firebase 變數：

```bash
NEXT_PUBLIC_FAMILY_FIREBASE_API_KEY=...
NEXT_PUBLIC_FAMILY_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FAMILY_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FAMILY_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FAMILY_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FAMILY_FIREBASE_APP_ID=...
```

### 3. Firestore 資料權限

規則原始檔位於 [`firestore.rules`](./firestore.rules)。部署到目前使用的 Firebase 專案後，權限如下：

| 資料 | 家庭成員權限 |
| --- | --- |
| `/users/{自己的 UID}/courses`、`salaryRecords`、`workShifts`、`events`、`allowanceRecords`、`allowanceSourceTypes`、`shiftTemplates`、`courseNotes`、`todos` | 只能讀寫自己的資料 |
| `/shared/data/gameGuides` | 家庭成員可讀；只有管理帳號可寫入 |
| family-web `/schedules` | 白名單帳號可同步班表及自行勾選的待辦；班表會加上對應成員前綴，待辦標題不加前綴，以 UID 與待辦 ID 隔離同步記錄，不包含薪資欄位 |
| 其他所有路徑 | 禁止讀寫 |

舊版 `/shared/data/courses` 等個人資料不會被程式自動刪除或複製；若要保留，請先手動遷移到對應使用者的 `/users/{uid}/{collection}` 路徑，再部署新規則。

首頁待辦儲存在 `/users/{uid}/todos`，啟用前需將本專案的 `firestore.rules` 發布至實際使用的 Firebase 專案。起訖日期皆可選填；選擇家庭同步時至少需要一個日期，逐日同步範圍最多一年。家庭月曆需允許同步帳號讀寫 `/schedules`；編輯日期、取消同步、完成或刪除待辦時，會清理相同 UID 與待辦 ID 的舊記錄。家庭同步失敗不撤銷個人待辦的保存，可透過頁面上的同步狀態重試。

只有設定在同步白名單中的 Google 帳號會將班表同步至 family-web，並依設定自動帶上對應的成員前綴與分類標籤。新增或編輯打工班表時會自動同步；行程月曆也提供按月重新同步按鈕，可用來補上既有班表的標題前綴與標籤。

### 4. 遷移舊版共用資料

可使用 [`scripts/migrate-shared-data.mjs`](./scripts/migrate-shared-data.mjs) 將舊的 `/shared/data/{collection}` 個人資料複製到指定使用者的 UID。腳本預設只預覽，確認結果後才加上 `--apply`；它不會刪除來源資料，也不會遷移遊戲攻略。

請先建立具備 Firestore 存取權限的 service account JSON，並只放在本機。每次只指定真正擁有資料的 UID，避免把同一份私人資料複製給所有家人：

```bash
node scripts/migrate-shared-data.mjs --credentials <service-account.json> --project-id <firebase-project-id>
```

預覽結果正確後：

```bash
node scripts/migrate-shared-data.mjs --credentials <service-account.json> --project-id <firebase-project-id> --apply
```

若只要遷移特定集合，可加入 `--collections courses,salaryRecords,workShifts`。完成個人資料遷移後，再由同步白名單中的帳號登入行程月曆，使用月份同步按鈕建立 family-web 的班表副本。

### 5. 檢查、建置或部署

```bash
npm run lint
npm run build
npm run deploy
```

## 專案結構

```text
src/
├── app/              # App Router 路由：首頁、日程、工具、資料管理與遊戲攻略
├── components/       # 可重用介面與薪資工具元件
├── context/          # Auth、Toast 與確認對話框狀態
├── data/             # 預設資料與 TypeScript 型別
├── hooks/            # 日程、薪資、筆記、生活費與攻略資料流程
├── lib/              # Firebase 初始化
├── services/         # Firestore 與 family-web 同步服務
└── utils/            # Excel 解析、ICS 匯出與衝突檢查
```

## 作者

由 [Brian Lien](https://github.com/BrianLien09) 維護。
