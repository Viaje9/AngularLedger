# Worker 開發與部署準備

目前已實作 [OpenAPI 規格](../openapi/openapi.yaml)列出的 26 個操作。Angular 畫面已改用 Hey API 產生的 client 呼叫 Worker API，預算與常用備註也改存 D1。前端已移除 AngularFire、Firebase 設定與 FCM。登入狀態由 `GET /api/v1/me` 確認，正式登入及登出由 Cloudflare Access 處理。

## 本機指令

```sh
nvm use
sfw npm ci
npm run dev:local
```

- 開啟 `http://127.0.0.1:4200` 或 `http://localhost:4200`。這個指令會先對獨立的本機 D1 套用 migration、建立 `local-account` 測試帳號，再啟動 Angular 開發伺服器與 Hono Worker；Angular 的 `/api/**` 會代理至本機 Worker。按 `Ctrl+C` 停止兩個服務。
- 本機資料保存在忽略版控的 `.wrangler/local/`，重開後仍在；啟動指令不會連到 Cloudflare staging D1，也不會自動複製正式或測試站的私人資料。若手動匯入資料，資料只存於本機 D1。第一次進站會由 `/api/v1/me` 直接取得本機測試帳號，無須 Cloudflare Access。這是本機測試登入，不能驗證真實 Access 登入流程。
- 本機 API 只綁定 `127.0.0.1:8787`，Angular 只綁定 `127.0.0.1:4200`。本機測試登入只在 Worker 收到 loopback HTTP 請求，且啟動指令注入指定測試身分時啟用；部署用的 `wrangler.jsonc` 不含這項設定。
- 需要分開啟動時，先執行 `npm run db:migrate:local` 和 `npm run db:seed:local`，再在兩個終端執行 `npm run dev:api:local`、`npm run dev:web:local`。
- `api:generate` 由 OpenAPI 規格重建 `src/app/api/generated/`；不要手動修改產生檔。
- `npm run api:test` 使用 Node.js 24 內建的 SQLite 與測試身分檢查 Hono 路由、SQL、帳本隔離與 MCP。真實的 Cloudflare Access 登入須另外驗證。
- `npm test` 在本機以 Vitest 和 jsdom 執行 Angular 測試。`npm run test:ci` 執行一次後結束。
- `npm run build` 與 `build:cloudflare` 都使用根目錄 base href，供 Wrangler 靜態資產設定使用。
- `npm run ci:cloudflare` 依序檢查 Worker 型別、執行 API、MCP 與前端測試，再建置 Angular。Cloudflare Builds 會執行這個指令，成功後才部署 Worker。

升級套件時請先核對 [Angular 的相容版本](https://angular.dev/reference/versions)。Angular 22 使用 TypeScript 6.0.x。`package.json` 的 `overrides` 只調整 Hey API 引入的 `cross-spawn`、`semver` 與 `js-yaml`。上游更新後可試著移除對應設定，重新安裝並執行 `npm audit`、`npm run api:generate` 與 `npm run ci:cloudflare`，核對產生碼差異。

## 每月定期收支

- 從「設定 → 定期收支」或總覽的「定期收支」管理規則。新增支出或收入的「重複」預設為「不重複」。啟用每月規則後預設手動確認。左上角鈴鐺會列出所有月份、兩種收支的待確認項目。
- 未指定銀行的固定金額與分期付款可選自動記帳，浮動金額可以不填預估值，必須逐筆輸入或確認金額。每月以首次記帳日為基準，若當月沒有該日就用月底。分期支出總額以整元計算，餘數併入最後一期。建立時若首次日期在過去，今天以前的款項一律列入待確認。
- 部署前先記下目標 D1 的 Time Travel 還原點，核對只有預期的 migration，再套用 `0004_recurring.sql`。既有帳本不會自動建立規則。回退 Worker 時保留新增的資料表與已確認交易。
- 網站 Worker 的 `5 16 * * *` 以 UTC 執行，對應每天台灣時間 00:05。排程先檢查所有到期規則，成功才覆寫 `recurring_job_status` 的單一時間紀錄。可用 `SELECT scheduled_at_ms, completed_at_ms FROM recurring_job_status` 檢查，手動補記不會更新此紀錄。尚無紀錄表示未觀察到成功執行。
- 本機測試可在 `dev:api:local` 的 Wrangler 指令加入 `--test-scheduled`，再請求 `http://127.0.0.1:8787/cdn-cgi/handler/scheduled?cron=5+16+*+*+*`。核對回應為 `ok` 且本機 `recurring_job_status` 有更新，避免將前端首頁的 HTTP 200 誤認為排程成功。只使用隔離的本機測試 D1。正式環境沒有手動觸發全站排程的 HTTP 端點。

## 銀行與 MCP 升級

1. 確認網站與 MCP 的 D1 指向同一資料庫。記下 D1 Time Travel 還原點，將 SQL 備份存入權限受限且已被 Git 忽略的本機目錄。先在本機備份副本演練，檢查外鍵及舊資料。
2. 完成既有 0001 至 0004 遷移後，依序套用 `0005_banks.sql` 與 `0006_mcp_bank_consent.sql`，再發布兩個 Worker。前者新增銀行與選填欄位，後者讓舊版 MCP 連接維持原有查詢權限。
3. 網站由目前部署分支觸發建置，MCP 另行執行 `npx wrangler deploy --config wrangler.mcp.jsonc`。檢查兩個部署的流量、未登入時的 Access 與 MCP 401 回應、已登入的銀行與定期收支清單，以及重新授權後的唯讀工具。不要在正式帳本建立測試交易。
4. 回退時保留新增的資料表及欄位。若回退到不支援銀行的網站，先停用涉及銀行規則的舊版確認流程，以免舊程式在沒有銀行資訊的情況下記帳。

## Cloudflare 測試環境

### 自動建置與部署

現有的 staging Worker 已透過 Cloudflare Workers Builds 連接 GitHub 的 `Viaje9/AngularLedger`。目前只有 `codex/cloudflare-migration` 分支的推送會觸發這個 Worker 的正式建置；Cloudflare 先執行 `npm run ci:cloudflare`，成功後執行 `npx wrangler deploy`。根目錄設為 `/`，其他分支的 Preview builds 已關閉，避免預覽版與現有 D1 共用資料。

建置使用儲存庫的 `.nvmrc` 指定 Node.js 24，Cloudflare 的自動依賴安裝會依鎖檔安裝套件。Worker 的 Access secrets 與 D1 binding 保持在 Cloudflare，建置不需要 Firebase 設定。D1 migrations 不在部署時自動執行，若將來調整資料表，須先核對備份並另行套用 migration。

GitHub `master` 尚未切到這套部署；舊 GitHub Pages workflow 已在遷移分支移除，合併前不要把 `master` 的推送當成 Cloudflare 部署。

先前在錯誤帳號建立的 Worker 與 D1 已刪除。核對 Cloudflare 帳號後，已建立測試 D1、套用 `0001_init.sql` 並部署測試網站。部署目標由 `wrangler.jsonc` 指定；操作前仍應確認目前的 Wrangler 登入帳號。

Cloudflare Access 已保護測試 Worker 的正式與預覽網址，只允許指定帳號使用 One-time PIN 登入，工作階段為 24 小時。Worker 已設定 `ACCESS_TEAM_DOMAIN` 與 `ACCESS_AUD` secrets。未登入時，首頁和 `/api/v1/me` 均導向 Access 登入頁。實際帳號、應用程式 ID、團隊網域與秘密值不記錄在此文件。

首次登入後已核對 Access 身分並建立測試帳本，設定 `accounts.access_subject`；身分與帳本的實際 ID 不記錄在此文件。

本分支已停用 Angular Service Worker；部署後，新版前端啟動時會移除同網域既有的 `/ngsw-worker.js` 註冊及 `ngsw:/:` 快取。這只影響離線資產快取，不會清除記帳資料。登入與登出網址暫時保留 `ngsw-bypass`，讓尚未載入新版的瀏覽器仍能經網路通過 Access。

### 最近 10 天試匯入

先以台灣時間最近 10 天為範圍，唯讀查詢已核對帳號的 `expenseList`、`incomeList` 和 `tags`。寫入前已保留完整 Firestore 備份，並匯出空白測試 D1；備份路徑不記錄在可公開的文件。舊 Firestore 資料沒有更動。

使用 [匯入轉換腳本](../scripts/import-firestore-window.mjs)產生 D1 SQL，先在本機 SQLite 套用 migration、檢查金額與外鍵，再匯入遠端測試 D1。遠端 D1 的筆數、金額與日期範圍均與來源相符，外鍵檢查沒有錯誤；受 Access 保護的網站也已讀到試匯入資料。此處不記錄個人記帳筆數、金額或日期。

這次是小範圍功能試匯入，不能代表完整資料量的查詢效能。匯入 SQL 含私人記帳內容，不應提交到 Git。

### 完整歷史資料匯入

依使用者確認，只搬遷目前已綁定 Cloudflare Access 的帳號；其他帳號不匯入此帳本。先唯讀分頁列舉完整來源，匯出測試 D1 備份，並確認先前試匯入的資料與來源逐筆相同。

從完整 Firestore 來源產生差異 SQL，只補入缺少的記帳資料。先在本機 SQLite 套用至 D1 備份，確認筆數、金額與外鍵，再寫入遠端。寫入後重新匯出遠端 D1，逐筆比對帳本、標籤和記帳資料，均與來源一致，外鍵檢查沒有錯誤。舊 Firestore 資料未更動；受 Access 保護的網站也已顯示較早年份的記帳資料。舊瀏覽器的預算與常用備註不在這次搬遷範圍。

此次匯入的 SQL、來源資料與 D1 匯出檔含私人記帳內容，只存放在本機私人暫存目錄，均不得提交至 Git。完整記帳資料已可用於測試效能；正式切換、主要讀寫流程與實際速度仍須另外驗證。

## 測試環境仍待完成

1. 在受 Access 保護的測試網址驗證新增標籤、記帳、設定預算等完整讀寫流程；未綁定帳本 `403` 與跨帳本 `404` 目前只由本機 API 測試覆蓋。
2. 使用完整歷史資料驗證搜尋、統計與畫面速度，再規劃正式切換；目前已完成個人帳號的完整記帳資料匯入。

先前已在遠端驗證未登入導向 Access、One-time PIN 登入和帳本綁定後進入支出總覽。後續修改登入或 API 時仍須重新驗證。
