import { describe, expect, test } from "bun:test";
import { createAuth } from "../standalone/auth";

const password = "a-long-test-password";
const request = (cookie = "") => new Request("https://deals.example/actions", { headers: { cookie } });
describe("password access control", () => {
  test("compares dotenv values literally, including special characters", () => {
    const exactPassword = "a-long-password-with-$-#-equals=12";
    const auth = createAuth({ ACCESS_PASSWORD: exactPassword });
    expect(auth.login(exactPassword, "peer").status).toBe(200);
    expect(auth.login(`${exactPassword} `, "peer").status).toBe(401);
  });
  test("infers secure cookies from APP_ORIGIN without an extra setting", () => {
    const https = createAuth({ ACCESS_PASSWORD: password, APP_ORIGIN: "https://deals.example" });
    expect(https.login(password, "peer").cookie).toContain("; Secure");
    const local = createAuth({ ACCESS_PASSWORD: password });
    expect(local.login(password, "peer").cookie).not.toContain("; Secure");
    const explicit = createAuth({ ACCESS_PASSWORD: password, APP_ORIGIN: "https://deals.example", AUTH_COOKIE_SECURE: "false" });
    expect(explicit.login(password, "peer").cookie).not.toContain("; Secure");
  });
  test("uses reverse proxy origin headers for public HTTPS without requiring APP_ORIGIN", () => {
    const auth = createAuth({ ACCESS_PASSWORD: password });
    const req = (origin: string, forwardedHost = "deals.example.com") => new Request("http://deals:3000/auth/login", {
      method: "POST",
      headers: { origin, "x-forwarded-host": forwardedHost, "x-forwarded-proto": "https" },
    });
    const publicRequest = req("https://deals.example.com");
    expect(auth.sameOrigin(publicRequest)).toBe(true);
    expect(auth.login(password, "peer", publicRequest).cookie).toContain("; Secure");
    expect(auth.sameOrigin(req("https://attacker.example"))).toBe(false);
    const crossSite = new Request(publicRequest, { headers: {
      origin: "https://deals.example.com",
      "x-forwarded-host": "deals.example.com",
      "x-forwarded-proto": "https",
      "sec-fetch-site": "cross-site",
    } });
    expect(auth.sameOrigin(crossSite)).toBe(false);
  });
  test("production fails closed without a strong enough password", () => {
    expect(() => createAuth({ NODE_ENV: "production" })).toThrow("ACCESS_PASSWORD");
    expect(() => createAuth({ NODE_ENV: "production", ACCESS_PASSWORD: "short" })).toThrow();
    expect(createAuth({}).authenticated(request())).toBe(true);
  });
  test("requires a signed cookie, expires sessions and revokes logout tokens", () => {
    let time = 1_800_000_000_000;
    const auth = createAuth({ ACCESS_PASSWORD: password, AUTH_COOKIE_SECURE: "true" }, () => time);
    expect(auth.authenticated(request())).toBe(false);
    expect(auth.login("wrong", "peer").status).toBe(401);
    const result = auth.login(password, "peer");
    expect(result.cookie).toContain("HttpOnly; SameSite=Strict");
    expect(result.cookie).toContain("; Secure");
    expect(result.cookie).not.toContain(password);
    const cookie = result.cookie!.split(";")[0]!;
    expect(auth.authenticated(request(cookie))).toBe(true);
    expect(auth.authenticated(request(cookie.slice(0, -1) + "!"))).toBe(false);
    expect(createAuth({ ACCESS_PASSWORD: password }).authenticated(request(cookie))).toBe(false);
    expect(auth.logout(request(cookie))).toContain("Max-Age=0");
    expect(auth.authenticated(request(cookie))).toBe(false);
    const next = auth.login(password, "peer").cookie!.split(";")[0]!;
    time += 7 * 24 * 3600 * 1000 + 1;
    expect(auth.authenticated(request(next))).toBe(false);
  });
  test("limits guesses by direct peer, then permits retry after cooldown", () => {
    let time = Date.now();
    const auth = createAuth({ ACCESS_PASSWORD: password }, () => time);
    for (let i = 0; i < 10; i++) expect(auth.login("bad", "one").status).toBe(401);
    expect(auth.login(password, "one").status).toBe(429);
    expect(auth.login(password, "two").status).toBe(200);
    time += 15 * 60 * 1000 + 1;
    expect(auth.login(password, "one").status).toBe(200);
  });
  test("rejects cross-origin and absent-origin mutations, supports a fixed proxy origin", () => {
    const auth = createAuth({ ACCESS_PASSWORD: password, APP_ORIGIN: "https://public.example" });
    const req = (origin?: string) => new Request("http://deals:3000/actions", { method: "POST", headers: origin ? { origin } : {} });
    expect(auth.sameOrigin(req("https://public.example"))).toBe(true);
    expect(auth.sameOrigin(req("https://attacker.example"))).toBe(false);
    expect(auth.sameOrigin(req())).toBe(false);
  });
});
