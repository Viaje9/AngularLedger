# Angular Ledger 介面

## 新增頁面

頁面從 `SharedModule` 取得 `app-page-header` 和表單指令。使用 `.page` 包住整頁，`.page-body` 控制兩側留白。標題列用 `backTo` 指定返回路徑，需保留帳戶或日期時改用 `(back)` 事件。主要動作放在右上角，刪除、封存等動作放在內容後方並要求確認。

```html
<main class="page">
  <app-page-header title="類別管理" backTo="/setting">
    <button class="bar-action" (click)="startSorting()">排序</button>
  </app-page-header>
  <div class="page-body">
    <h2 class="section-meta">使用中</h2>
    <div class="ledger-list">
      @for (item of tagList; track item.id) {
        <button class="ledger-row" [attr.data-tone]="item.transactionType" (click)="editTag(item.id)">
          <i aria-hidden="true" class="row-icon" [ngClass]="item.tagIconName"></i>
          <span class="row-copy row-title">{{ item.tagName }}</span>
          <i aria-hidden="true" class="fas fa-chevron-right chevron"></i>
        </button>
      }
    </div>
  </div>
</main>
```

## 共用樣式

| 用途 | 使用位置 |
| --- | --- |
| 字型、色彩、間距、頁首、列表、分頁、按鈕 | [`_ledger.scss`](../src/styles/_ledger.scss) |
| 金額、欄位、餘額預覽、搜尋框 | [`_fields.scss`](../src/styles/_fields.scss) |
| 確認視窗、日期選擇器 | [`_overlays.scss`](../src/styles/_overlays.scss) |
| 收入與支出的每日總覽、主選單 | [`DayOverview`](../src/app/features/ledger/day-overview.html) |
| 新增、編輯與確認定期收支 | [`EntryEditor`](../src/app/features/ledger/entry-editor.html) |
| 扣款、收款與餘額預覽 | [`BankField`](../src/app/shared/components/bank-field.html) |
| 統計和搜尋共用的日期區間、交易明細 | [`DateRange`](../src/app/features/search/date-range.ts) 和 [`ExpenseResults`](../src/app/features/search/expense-results.ts) |

- `data-tone` 設在頁面、群組或單筆上。支出用 `expense`，收入用 `income`，銀行用 `bank`，待確認用 `pending`。搭配文字或正負號說明狀態。
- 列表左側使用 `.row-icon` 和 `.row-copy`，標題與補充資料分別使用 `.row-title` 和 `.row-sub`。金額放在 `.row-end` 內的 `.money`。窄螢幕上的長金額可加 `.large-value` 到該列。
- 頁首搭配篩選分頁時，用 `.page-sticky` 包住頁首和 `.ledger-tabs`。分頁用按鈕和 `aria-pressed` 表示選擇狀態。純圖示按鈕要有 `aria-label`，裝飾圖示加 `aria-hidden="true"`。
- 日期與備註有取消按鈕時，先保留草稿，按確認才套用。定期收支的餘額試算只供預覽。
- [授權頁](../worker/src/mcp-consent.ts) 由網站 Worker 直接產生。維持獨立的內嵌樣式和每次回應的 nonce，避免載入外部資源。

## 驗收

使用本機模擬資料檢查手機直向、橫向和桌面。特別留意 320px 寬度、長銀行名稱、大額交易、空清單、載入失敗、鍵盤操作與彈窗取消。首頁四個選單維持同一列，預算開啟時也維持單列。統計切換期間時，日期、總額與清單要一致。

完整測試及正式建置使用 `npm run ci:cloudflare`。
