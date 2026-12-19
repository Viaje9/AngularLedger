const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

// The OAuth pages are served independently of Angular. Keep the stylesheet local to the
// response so these pages need no scripts, web fonts or third-party resources.
function page(title: string, nonce: string, content: string) {
  return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#f4f4f3">
  <title>${title} · Angular Ledger</title>
  <style nonce="${nonce}">
    * { box-sizing: border-box; }
    body {
      margin: 0; background: #e9e9e7; color: #292927; color-scheme: light;
      font: 400 1rem/1.55 "Avenir Next", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
    }
    main {
      max-width: 36rem; min-height: 100dvh; margin: auto; overflow-wrap: anywhere;
      padding: calc(22px + env(safe-area-inset-top)) clamp(16px, 4vw, 28px) calc(24px + env(safe-area-inset-bottom));
      background: #f4f4f3;
    }
    header { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: 1.125rem; }
    .mark { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: #474744; color: white; }
    h1 { font-size: clamp(1.35rem, 5vw, 1.6rem); line-height: 1.4; margin: 26px 0 12px; }
    p, li span, footer { color: #666661; font-size: .9375rem; }
    p { margin: 0 0 16px; }
    ul { padding: 0; margin: 0 0 18px; list-style: none; background: white; border-radius: 15px; }
    li { padding: 14px 16px; }
    li + li { border-top: 1px solid #e4e4e1; }
    li strong { font-weight: 600; }
    li span { display: block; margin-top: 3px; font-size: .875rem; }
    .scope { color: #196546; }
    form { display: flex; gap: 12px; }
    button, a {
      padding: 12px 10px; min-height: 48px; font: inherit; text-align: center;
      cursor: pointer; border-radius: 12px; font-weight: 600;
    }
    button { flex: 1; background: #e4e4e1; color: inherit; border: 0; }
    button[value=allow] { background: #474744; color: white; }
    .danger { background: #a63a3d; color: white; }
    button:hover { filter: brightness(.95); }
    :focus-visible { outline: 3px solid #484845; outline-offset: 2px; }
    a { display: block; margin-top: 10px; color: #484845; text-decoration: none; }
    footer { font-size: .875rem; margin-top: 16px; }
    @media (min-width: 640px) {
      main { border-radius: 20px; min-height: 0; margin: 5vh auto; }
    }
  </style>
</head>
<body>
  <main>
    <header><span class="mark" aria-hidden="true">L</span>Angular Ledger</header>
    <h1>${title}</h1>
    ${content}
  </main>
</body>
</html>`;
}

export function consentPage(clientId: string, consent: string, nonce: string) {
  return page('允許 ChatGPT 查詢你的帳本嗎？', nonce, `
    <p>連接後，你可以在對話裡查詢明細或比較每月收支。查到的記帳內容會提供給 ChatGPT 回答你的問題。</p>
    <ul>
      <li><strong class="scope">僅開放讀取</strong><span>無法修改帳本、確認收支或執行轉帳。</span></li>
      <li><strong>收入、支出與類別</strong><span>包含日期、金額、備註與期間統計。</span></li>
      <li><strong>銀行帳戶與定期收支</strong><span>包含帳本中的銀行名稱、餘額、轉帳與調整紀錄、款項來源、每月規則和待確認項目。</span></li>
      <li><strong>自動保持連接</strong><span>使用時自動續期，連續 90 天未使用才需重新授權。你可以隨時撤銷。</span></li>
    </ul>
    <p>連接的應用程式　${escapeHtml(clientId)}</p>
    <form method="post" action="/oauth/authorize">
      <input type="hidden" name="consent" value="${escapeHtml(consent)}">
      <button name="decision" value="deny">取消</button>
      <button name="decision" value="allow">允許查詢</button>
    </form>
    <footer>授權範圍僅限目前登入帳號的帳本。</footer>`);
}

export function connectionsPage(count: number, nonce: string) {
  return page('ChatGPT 記帳授權', nonce, `
    <ul>
      <li><strong class="scope">目前有 ${count} 個有效的唯讀連接。</strong>
        <span>授權範圍僅限目前登入帳號的帳本。</span></li>
    </ul>
    <p>撤銷後，ChatGPT 必須重新取得你的同意才能查詢帳本。</p>
    <form action="/oauth/connections" method="post">
      <button type="submit" class="danger">撤銷全部查詢授權</button>
    </form>
    <a href="/">返回帳本</a>`);
}
