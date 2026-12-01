type PushResult = { ok: boolean; message: string };
type Env = Record<string, string | undefined>;

export function pushdeerConfigured(env: Env = process.env) {
  return Boolean(env.PUSHDEER_KEY?.trim() || env.PUSHDEER_ENDPOINT?.trim());
}

export async function sendPushDeer(title: string, markdown: string, env: Env = process.env): Promise<PushResult> {
  const key = env.PUSHDEER_KEY?.trim();
  const raw = env.PUSHDEER_ENDPOINT?.trim();
  if (!key || !raw) return { ok: false, message: "PushDeer 需要同时填写 PUSHDEER_ENDPOINT 和 PUSHDEER_KEY" };
  let endpoint: URL;
  try {
    endpoint = new URL(raw);
    if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error();
    const path = endpoint.pathname.replace(/\/+$/, "");
    endpoint.pathname = path.endsWith("/message/push") ? path : `${path}/message/push`;
  } catch { return { ok: false, message: "PUSHDEER_ENDPOINT 必须是有效的 HTTP(S) 地址，不能含账号、查询参数或片段" }; }
  try {
    const response = await fetch(endpoint.href, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ pushkey: key, text: title, desp: markdown, type: "markdown" }).toString(),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    if (!response.ok) return { ok: false, message: `PushDeer HTTP ${response.status}` };
    const body = await response.json() as { code?: unknown; content?: { result?: unknown } } | null;
    if (!body || body.code !== 0) return { ok: false, message: "PushDeer 返回错误，请检查 PushKey 和服务端日志" };
    const results = body.content?.result;
    if (!Array.isArray(results) || results.length === 0) return { ok: false, message: "PushDeer 未返回设备投递结果，请在自架版客户端注册设备" };
    const delivered = results.some(item => {
      try {
        const value = typeof item === "string" ? JSON.parse(item) : item;
        return value && typeof value === "object" && value.success === "ok" && typeof value.counts === "number" && value.counts > 0;
      } catch { return false; }
    });
    return delivered ? { ok: true, message: "PushDeer 推送网关已接受" } : { ok: false, message: "PushDeer 投递未成功，请检查设备注册及推送网关日志" };
  } catch { return { ok: false, message: "PushDeer 请求失败或返回格式无效，请检查地址、网络和服务端日志" }; }
}
