import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE = "deal_radar_session";
const TTL_SECONDS = 7 * 24 * 60 * 60;
const WINDOW_MS = 15 * 60 * 1000;

export function createAuth(env: Record<string, string | undefined> = process.env, now = Date.now) {
  const password = env.ACCESS_PASSWORD ?? "";
  if (password.length > 1024) throw new Error("ACCESS_PASSWORD 不能超过 1024 个字符");
  if (env.NODE_ENV === "production" && password.length < 12) {
    throw new Error("生产环境必须配置至少 12 位的 ACCESS_PASSWORD");
  }
  const enabled = password.length > 0;
  const origin = env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : null;
  const secureSettingConfigured = env.AUTH_COOKIE_SECURE !== undefined && env.AUTH_COOKIE_SECURE !== "";
  const configuredSecure = secureSettingConfigured
    ? env.AUTH_COOKIE_SECURE === "true"
    : origin?.startsWith("https://") === true;
  const key = randomBytes(32);
  const passwordHash = createHash("sha256").update(password).digest();
  const attempts = new Map<string, { count: number; until: number }>();
  const revoked = new Map<string, number>();
  const sign = (value: string) => createHmac("sha256", key).update(value).digest("base64url");
  const tokenOf = (req: Request) => req.headers.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? "";
  function prune() {
    for (const [ip, entry] of attempts) if (entry.until <= now()) attempts.delete(ip);
    for (const [token, until] of revoked) if (until <= now()) revoked.delete(token);
  }
  function authenticated(req: Request) {
    if (!enabled) return true;
    const token = tokenOf(req);
    if (token.length > 256 || revoked.has(token)) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const [expires, nonce, signature] = parts as [string, string, string];
    const until = Number(expires);
    if (!Number.isSafeInteger(until) || until <= now() || until > now() + TTL_SECONDS * 1000) return false;
    const expected = Buffer.from(sign(`${expires}.${nonce}`));
    const actual = Buffer.from(signature);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  function proxyOrigin(req: Request): string | null {
    const proto = req.headers.get("x-forwarded-proto")?.split(",", 1)[0]?.trim().toLowerCase();
    const host = req.headers.get("x-forwarded-host")?.split(",", 1)[0]?.trim();
    if ((proto !== "http" && proto !== "https") || !host || /[,\s/@?#]/.test(host)) return null;
    try { return new URL(`${proto}://${host}`).origin; }
    catch { return null; }
  }
  const cookie = (token: string, ttl: number, req?: Request) => {
    const requestSecure = req != null && (proxyOrigin(req)?.startsWith("https://") === true || new URL(req.url).protocol === "https:");
    const secure = secureSettingConfigured ? configuredSecure : origin ? configuredSecure : requestSecure;
    return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ttl}${secure ? "; Secure" : ""}`;
  };
  function sameOrigin(req: Request) {
    if (!enabled) return true;
    if (req.headers.get("sec-fetch-site") === "cross-site") return false;
    return req.headers.get("origin") === (origin ?? proxyOrigin(req) ?? new URL(req.url).origin);
  }
  function login(candidate: string, ip: string, req?: Request): { status: number; cookie?: string; retryAfter?: number } {
    prune();
    const entry = attempts.get(ip);
    if (entry && entry.count >= 10) return { status: 429, retryAfter: Math.ceil((entry.until - now()) / 1000) };
    // Bound the limiter without evicting active entries and reopening blocked addresses.
    if (!entry && attempts.size >= 4096) return { status: 429, retryAfter: 60 };
    const actual = createHash("sha256").update(candidate).digest();
    if (!enabled || !timingSafeEqual(actual, passwordHash)) {
      attempts.set(ip, { count: (entry?.count ?? 0) + 1, until: entry?.until ?? now() + WINDOW_MS });
      return { status: 401 };
    }
    attempts.delete(ip);
    const value = `${now() + TTL_SECONDS * 1000}.${randomBytes(24).toString("base64url")}`;
    return { status: 200, cookie: cookie(`${value}.${sign(value)}`, TTL_SECONDS, req) };
  }
  function logout(req: Request) {
    prune();
    if (authenticated(req) && enabled) {
      // Limit revocation memory by expiring all existing sessions if necessary.
      if (revoked.size >= 4096) { randomBytes(32).copy(key); revoked.clear(); }
      else revoked.set(tokenOf(req), Number(tokenOf(req).split(".")[0]));
    }
    return cookie("", 0, req);
  }
  return { enabled, authenticated, sameOrigin, login, logout };
}
