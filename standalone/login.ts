export function loginPage(error = false) {
  return new Response(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>访问验证 · 每日优惠情报</title>
<style>
  :root {
    color-scheme:light dark;
    font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
    --accent:light-dark(#005bc5,#8ebeff);
    --line:light-dark(#e0e4eb,#343a46);
    --control-line:light-dark(#c7ced9,#505a6a);
    --negative:light-dark(#a62738,#ffa5af);
  }
  body {
    box-sizing:border-box; margin:0; min-height:100dvh; display:grid; place-items:center;
    padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
    background:light-dark(#f5f6f8,#131519); color:light-dark(#16181c,#f1f3f7);
  }
  main {
    box-sizing:border-box; width:min(100%,416px); padding:clamp(24px,7vw,36px);
    border:1px solid var(--line); border-radius:28px; background:light-dark(#fff,#1e2127);
    box-shadow:0 8px 28px light-dark(rgb(29 44 70 / 8%),rgb(0 0 0 / 20%));
  }
  .app-icon {
    display:grid; place-items:center; width:54px; height:54px; border-radius:15px;
    color:#fff; background:linear-gradient(155deg,#3388ff,#0054c5 78%);
    box-shadow:inset 0 1px 1px rgb(255 255 255 / 44%),0 2px 5px rgb(0 80 196 / 24%);
  }
  h1 { font-size:2rem; line-height:1.15; letter-spacing:-.04em; margin:16px 0 0; }
  form { margin-top:24px; }
  label { display:block; font-size:.9375rem; font-weight:600; margin-bottom:7px; }
  input,button { box-sizing:border-box; min-height:48px; width:100%; padding:10px 12px; font:inherit; }
  input { border:1px solid var(--control-line); border-radius:12px; background:light-dark(#f0f2f5,#282d36); color:inherit; }
  input[aria-invalid="true"] { border-color:var(--negative); }
  button { margin-top:16px; font-weight:650; border-radius:999px; background:var(--accent); color:light-dark(#fff,#0c1d35); border:0; cursor:pointer; }
  button:hover { filter:brightness(.92); }
  button:active { filter:brightness(.82); }
  :focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
  .error { color:var(--negative); margin:7px 0 0; font-size:.875rem; }
  @media (prefers-contrast: more) {
    :root { --line:currentColor; --control-line:currentColor; }
  }
</style></head>
<body><main>
  <span class="app-icon" aria-hidden="true"><svg width="29" height="29" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="m12 12 7-7"/></svg></span>
  <h1>Deal Radar</h1>
  <form method="post" action="/auth/login">
    <label for="password">访问密码</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required maxlength="1024" ${error ? 'autofocus aria-invalid="true" aria-describedby="login-error"' : ''}>
    ${error ? '<p id="login-error" class="error" role="alert">密码错误，请重新输入。</p>' : ''}
    <button type="submit">验证并进入</button>
  </form>
</main></body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'", "referrer-policy": "same-origin", "x-content-type-options": "nosniff" },
  });
}
