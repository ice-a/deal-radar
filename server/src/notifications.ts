import { createHmac } from "node:crypto";

export const pushChannels = ["feishu", "bark"] as const;
export type PushChannel = typeof pushChannels[number];
const pushChannelNames = { feishu: "飞书机器人", bark: "Bark" } satisfies Record<PushChannel, string>;

export type PushMessage = {
  title: string;
  items: { title: string; link: string; details: string[] }[];
  footer?: string;
};

export function normalizePushAddress(channel: PushChannel, input: string): string | null {
  try {
    const url = new URL(input.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    url.pathname = url.pathname.replace(/\/+$/, "");
    if (channel === "feishu") {
      if (url.origin !== "https://open.feishu.cn" || !/^\/open-apis\/bot\/v2\/hook\/[\w-]+$/.test(url.pathname)) return null;
    } else if (!/\/[\w-]+$/.test(url.pathname) || (url.hostname === "api.day.app" && !/^\/[\w-]+$/.test(url.pathname))) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

export async function sendPush(
  target: { channel: PushChannel; address: string; secret: string },
  message: PushMessage,
): Promise<{ ok: boolean; message: string }> {
  const name = pushChannelNames[target.channel];
  const address = normalizePushAddress(target.channel, target.address);
  if (!address) return { ok: false, message: `${name} 地址无效` };

  const endpoint = new URL(address);
  let payload: object;
  if (target.channel === "feishu") {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = target.secret
      ? { timestamp, sign: createHmac("sha256", `${timestamp}\n${target.secret}`).digest("base64") }
      : {};
    const paragraphs = message.items.map((item, index) => [
      { tag: "a", text: `${index + 1}. ${item.title}`, href: item.link },
      ...item.details.map(text => ({ tag: "text", text: `\n${text}` })),
    ]);
    if (message.footer) paragraphs.push([{ tag: "text", text: message.footer }]);
    payload = { ...signature, msg_type: "post", content: { post: { zh_cn: { title: message.title, content: paragraphs } } } };
  } else {
    const split = endpoint.pathname.lastIndexOf("/");
    const deviceKey = endpoint.pathname.slice(split + 1);
    endpoint.pathname = `${endpoint.pathname.slice(0, split)}/push`;
    // Bark 通知使用标题列表，给每一条优惠留出空间。
    const body = message.items.map(({ title }, index) => {
      const chars = Array.from(title);
      const shortTitle = chars.length > 60 ? chars.slice(0, 59).join("") + "…" : title;
      return `${index + 1}. ${shortTitle}`;
    }).join("\n");
    payload = {
      device_key: deviceKey,
      title: message.title,
      body,
      url: message.items[0]?.link,
    };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    if (!response.ok) return { ok: false, message: `${name} 返回 HTTP ${response.status}` };
    const body = await response.json() as { code?: unknown; StatusCode?: unknown } | null;
    const code = target.channel === "feishu" ? body?.code ?? body?.StatusCode : body?.code;
    if (code === (target.channel === "feishu" ? 0 : 200)) return { ok: true, message: `${name} 已接受推送` };
    return { ok: false, message: typeof code === "number" ? `${name} 拒绝推送（错误码 ${code}）` : `${name} 返回格式无效` };
  } catch {
    return { ok: false, message: `${name} 请求失败，请检查地址和网络` };
  }
}
