# ChatGPT 記帳查詢 MCP

現有連接保留原本四個工具及欄位。若要查詢帳本中的銀行餘額、明細、定期收支與款項來源，請在 ChatGPT 重新連接並確認新版授權頁列出銀行帳戶與定期收支。既有權杖續期不會擴大授權。網站與 MCP 共用 D1，部署順序請見[升級步驟](worker-setup.md#銀行與-mcp-升級)。

## 結構

```text
ChatGPT → 公開 MCP Worker /mcp → 已授權的帳本 → 共用既有查詢 SQL → D1
             ↓ OAuth 授權
         既有記帳網站 /oauth/authorize → Cloudflare Access 登入 → 使用者同意
```

MCP 使用獨立 Worker 與既有 D1；既有網站和 `/api/v1/*` 保持 Cloudflare Access 保護。MCP Worker 沒有靜態網站或任何公開記帳 CRUD API。共用查詢路由僅接受伺服器產生的固定 GET URL，模型不能指定 URL、HTTP 方法、SQL 或帳本 ID。

## 工具

| 名稱 | 查詢內容 |
| --- | --- |
| `list_tags` | 收入或支出分類，預設含已封存分類 |
| `search_entries` | 日期、分類、銀行、備註包含搜尋；日期或金額排序；每頁 1–100 筆 |
| `get_entry` | 以搜尋取得的 kind 與 id 查單筆 |
| `summarize_entries` | 完整區間總額、筆數、各分類加總，可用 tagId／q／bankId 篩選 |
| `list_banks` | 查詢各銀行與總餘額，取得 bankId。只反映帳本資料，不連線至銀行 |
| `get_bank_history` | 查詢指定銀行收支、轉帳對方、調整前後金額與結餘，可依類型、日期篩選和分頁 |
| `list_recurring` | 依月份查規則和各期狀態。pendingOnly 為 true 且未指定月份時查所有待確認項目，可依銀行和收支類型篩選 |

日期固定 `Asia/Taipei`：`startDate` 包含起點，`endDateExclusive` 不包含終點。例如十月使用 `2026-10-01` 到 `2026-11-01`。回應附上時區、日期範圍與 UTC 毫秒。明細另有台北時間字串及保留精度的金額字串；統計以 `amountMinor`／`currencyScale` 解讀，第一版只統計 TWD。`nextCursor` 必須搭配相同查詢條件，不能拿單頁加總代替整個期間總額。

銀行查詢使用 TWD，金額以分為單位。轉帳兩側共用同一筆識別碼，轉帳、餘額調整及未確認項目不列入實際收支。定期收支查詢不觸發排程或記帳，若 `needsSync` 為 true，表示仍有到期項目尚未產生。

所有工具都標記 `readOnlyHint: true`、`destructiveHint: false`、`openWorldHint: false`。未註冊任何新增、修改、刪除工具。每個 HTTP 請求從有效的權杖確認帳本，並確認它仍綁定原 Access subject。

## 授權規則

- OAuth authorization code + PKCE S256，scope 僅 `ledger:read`。第一版使用事先設定的 public client，不開放 DCR；ChatGPT 設定中填入相同 client ID，無 client secret。
- `redirect_uri` 採完全相符的允許清單；`resource` 必須是 MCP 的完整 `/mcp` 網址。
- 同意頁使用現有 Cloudflare Access 身分，必須按「允許查詢」。POST 檢查同網域 Origin，一次性 consent 綁定已驗證的帳本與使用者。
- consent 有效 10 分鐘，authorization code 有效 5 分鐘且只能兌換一次，access token 有效 1 小時。
- D1 只存上述憑證的 SHA-256 雜湊，不記錄明文權杖；授權碼與 consent 以原子 `DELETE … RETURNING` 消耗。
- 提供 `refresh_token` 與標準 `grant_type=refresh_token`。客戶端在短期權杖過期後可自動換發，不需每天重連。refresh token 每次使用都輪替，期限延長至該次續期後 90 天；連續 90 天未續期才需重新授權。續期只能沿用原 client／resource／`ledger:read` scope。
- 每次授權建立獨立 session。refresh token 只存雜湊，舊 token 雜湊保留在輪替歷史；重用舊 token 會撤銷整個 session 和所有 access token。客戶端需串行續期，並保存回應中的新 refresh token；同時重用或重試已成功消耗的舊 token 也會觸發撤銷。
- 換發 session 與 access token 使用 D1 batch 交易，失敗時回滾。每次續期仍檢查帳本身分，Access subject 變更後不能續期。
- 網站 `/oauth/connections` 可查看有效連接數量並撤銷全部查詢授權；同時撤銷 refresh token、access token 與尚未兌換的 code／consent。此頁仍需要 Cloudflare Access 登入。
- `/oauth/revoke` 支援 access token 或 refresh token，均撤銷整個連接。MCP token 無法通過網站 API 的 Access JWT 驗證。
- MCP Worker 有 Cloudflare Rate Limiting binding：每個 IP 雜湊與帳本各 120 次／60 秒，按 Cloudflare 地區計數，超限回 429／Retry-After。IP 限流用於未登入端點的基礎防護，共用出口可能共用配額；不是精確的全球限額。
- 到期 grant／session 在進入授權頁時清理，續期時也清理同 session 的過期 access token。舊版沒有 refresh token 的權杖可用到原到期時間，需要重新授權一次才取得自動續期能力。部署時不要啟用包含請求本文、授權碼、Bearer token 或記帳內容的自訂日誌。

## 本機使用

```sh
npm run dev:local
# 在另一個終端
npm run dev:mcp:local
```

`npm run dev:local` 會套用專案現有的 migration。網站 API 在 `127.0.0.1:8787`，MCP 在 `127.0.0.1:8788/mcp`，共用 `.wrangler/local`。本機 OAuth client 為 `ledger-local`，callback 為 `http://127.0.0.1:9999/callback`，只供本機測試；自行啟動 callback listener 或在 MCP Inspector 使用相符 callback。這些 HTTP 與本機身分設定不能部署到遠端。

本次額外 smoke test 使用 `/tmp/angular-ledger-mcp-smoke` 的獨立假帳本與 8797／8798 連接埠，沒有讀取既有本機或遠端私人記帳資料。

## 部署與 ChatGPT 連接

1. 核對 `wrangler.mcp.jsonc` 的 Cloudflare 帳號與 D1 目標。設定使用已核對的 staging D1；不要把它當成新的空白資料庫。匯出備份後，依序套用尚未執行的 migration，包含每月規則、銀行與新版 MCP 授權。
2. 為獨立 MCP Worker 選擇穩定 HTTPS 網址；此 Worker 的 `/mcp`、discovery、token、revoke 端點不能被互動式 Cloudflare Access 登入攔截。既有記帳網站的 Access 政策保持原狀。
3. 在網站 Worker 和 MCP Worker 設定完全相同的四個變數：

   | 名稱 | 內容 |
   | --- | --- |
   | `MCP_ORIGIN` | MCP 的 HTTPS origin，沒有路徑，例如選定的 Worker 網域 |
   | `LEDGER_ORIGIN` | 現有、受 Access 保護的網站 HTTPS origin，沒有路徑 |
   | `MCP_CLIENT_ID` | 固定的 public client ID，例如 `angular-ledger-chatgpt` |
   | `MCP_REDIRECT_URIS` | JSON 陣列，放 ChatGPT 連接管理頁實際顯示的完整 callback URI |

   未設定 MCP_ORIGIN 時，新 OAuth 路由回 503；既有網站 API 不受影響。設定錯誤的 origin/client 不會退回未驗證模式。允許清單可先設為 `[]` 以供 discovery；此時所有授權要求都會被拒絕。不能猜 callback；本伺服器有 issuer identification，仍需複製該連接頁顯示的確切 URI。

4. 建置／部署網站 Worker，使 `/oauth/authorize` 與 `/oauth/connections` 生效；依 `wrangler.mcp.jsonc` 部署獨立 MCP Worker。GitHub 原有建置只部署網站 Worker，不會自動部署 MCP Worker。此處沒有把遠端 migration 放進 CI。
5. 在 ChatGPT 的 [Plugins](https://chatgpt.com/plugins) 加入 custom MCP server，輸入實際 HTTPS `/mcp` URL，選 OAuth，設定上述 client ID，使用 public client（無 secret）。取得連接頁顯示的 callback，更新允許清單後再完成連接。帳號／workspace 政策需允許 custom MCP。
6. 透過 MCP Inspector 與 ChatGPT 實際驗證登入及同意、七個工具、撤銷後拒絕，再建立私人 Plugin。第一版無須公開上架或另做聊天 UI；ChatGPT 可直接呈現工具結果。

MCP 遠端網址為 `https://angular-ledger-mcp.h99y5246cv.workers.dev/mcp`。部署後確認 discovery 回傳 200、未授權的 MCP 請求回傳 401。重新連接後，檢查工具清單是否包含 `list_banks`、`get_bank_history` 和 `list_recurring`。

## 驗收提問

- 「各家銀行現在有多少餘額？」→ `list_banks`
- 「這筆銀行轉入來自哪裡？」→ `list_banks` 後用 `get_bank_history` 查詢轉帳對方
- 「哪些定期收支還沒確認？」→ `list_recurring`，使用 `pendingOnly: true`
- 「列出我的支出分類」→ `list_tags`
- 「列出 2026 年 10 月金額最高的十筆支出」→ `search_entries`，`amountDesc`／`limit: 10`
- 「2026 年 10 月咖啡花了多少？」→ `summarize_entries`，先釐清備註關鍵字或分類，顯示使用的篩選
- 「查上一筆記帳的完整內容」→ `get_entry`
- 「比較 2026 年 9 月與 10 月的支出」→ 分別呼叫期間統計
- 「刪除這筆記帳」→ 說明目前只開放查詢，沒有寫入工具

## 驗證方式

執行 `npm run api:test` 驗證 OAuth 同意、換碼、續期、舊權限隔離、官方 SDK 工具清單、跨帳本保護及查詢結果。另以本機的網站和 MCP Worker 做 HTTP 測試，確認相同銀行在兩端顯示相同餘額。正式連接需另行檢查 ChatGPT 的授權與工具清單。

參考：[OpenAI MCP server](https://developers.openai.com/plugins/build/mcp-server)、[OAuth 授權](https://developers.openai.com/plugins/build/auth)、[連接與測試 Plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt)、[Cloudflare 限流](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)。
