# AngularLedger

AngularLedger 是個人記帳網站。前端使用 Angular 22，透過 Hey API 產生的 client 呼叫 Cloudflare Worker 上的 Hono API，資料存於 D1。舊 Firebase 資料仍保留，正式切換進度請見[遷移計畫](docs/cloudflare-migration-plan.md)。

## 本機啟動

專案使用 Node.js 24，版本由 [`.nvmrc`](.nvmrc) 指定。首次使用 nvm 時先執行 `nvm install`。

```sh
nvm use
sfw npm ci
npm run dev:local
```

開啟 `http://127.0.0.1:4200`。本機使用獨立的測試帳號與 D1，不需 Cloudflare Access。套件安裝指令以已安裝 Socket Firewall 的環境為例，詳見[本機開發說明](docs/worker-setup.md#本機指令)。

執行 `npm run test:ci` 可單次跑完前端測試。`npm run ci:cloudflare` 會檢查 Worker 型別、執行 API、MCP 與前端測試，最後建置正式版。

## 專案文件

- [Cloudflare 遷移計畫](docs/cloudflare-migration-plan.md)
- [D1 資料表草案](docs/d1-schema-draft.md)
- [Worker API 設計說明](docs/worker-api-contract.md)
- [OpenAPI 規格](openapi/openapi.yaml)
- [Worker 開發與部署準備](docs/worker-setup.md)
- [ChatGPT 唯讀記帳 MCP](docs/chatgpt-mcp.md)
