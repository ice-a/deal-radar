export function loginPage(error = false) {
  return new Response(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>访问验证 · 每日优惠情报</title>
<style>:root{color-scheme:light dark;font-family:system-ui,sans-serif}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:light-dark(#fafafa,#09090b);color:light-dark(#18181b,#fafafa)}main{box-sizing:border-box;width:min(92vw,380px);padding:32px;border:1px solid light-dark(#e4e4e7,#27272a);border-radius:16px;background:light-dark(white,#18181b)}h1{font-size:24px;margin:0 0 12px}p{color:light-dark(#71717a,#a1a1aa);font-size:14px;line-height:1.6}label{display:block;font-size:14px;margin:24px 0 8px}input,button{box-sizing:border-box;width:100%;padding:12px;font:inherit;border-radius:8px}input{border:1px solid #71717a;background:transparent;color:inherit}button{margin-top:16px;background:light-dark(#18181b,#fafafa);color:light-dark(white,#18181b);border:0;cursor:pointer}.error{color:light-dark(#b91c1c,#fca5a5)}</style></head>
<body><main><h1>每日优惠情报</h1><p>输入访问密码，查看优惠并管理采集和推送。</p>
${error ? '<p class="error" role="alert">密码错误，请重新输入。</p>' : ''}
<form method="post" action="/auth/login"><label for="password">访问密码</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="1024" autofocus><button type="submit">验证并进入</button></form></main></body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" },
  });
}
