import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const password = "server-test-password-123";
let child: ReturnType<typeof Bun.spawn> | undefined;
let directory: string | undefined;
let base = "";

beforeAll(async () => {
  if (!existsSync("client/dist/index.html")) {
    const build = Bun.spawn([process.execPath, "run", "build:client"], { stdout: "pipe", stderr: "pipe" });
    const [code, stderr] = await Promise.all([build.exited, new Response(build.stderr).text(), new Response(build.stdout).text()]);
    if (code !== 0) throw new Error(`client build failed: ${stderr}`);
  }
  directory = mkdtempSync(join(tmpdir(), "deal-radar-test-"));
  child = Bun.spawn([process.execPath, "standalone/server.ts"], {
    env: { ...process.env, NODE_ENV: "production", ACCESS_PASSWORD: password, APP_ORIGIN: "", AUTH_COOKIE_SECURE: "false", PORT: "0", HOST: "127.0.0.1", DATA_DIR: directory, REFRESH_INTERVAL_MINUTES: "0" },
    stdout: "pipe", stderr: "pipe",
  });
  const stdout = child.stdout as ReadableStream<Uint8Array>;
  const reader = stdout.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    base = await Promise.race([
      (async () => {
        let output = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) throw new Error(`server exited before startup: ${output}`);
          output += new TextDecoder().decode(value);
          const port = output.match(/http:\/\/localhost:(\d+)/)?.[1];
          if (port) return `http://127.0.0.1:${port}`;
        }
      })(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("server startup timed out")), 10000); }),
    ]);
  } finally { clearTimeout(timer); reader.releaseLock(); }
}, 30000);

afterAll(async () => {
  if (child) { child.kill(); await child.exited; }
  if (directory) rmSync(directory, { recursive: true, force: true });
});

test("production HTTP flow protects page, static assets, settings and logout", async () => {
  const get = (path: string, headers?: HeadersInit) => fetch(base + path, { redirect: "manual", headers });
  const post = (path: string, body: string, cookie = "", origin = base, contentType = "application/json") => fetch(base + path, { method: "POST", redirect: "manual", headers: { origin, cookie, "content-type": contentType }, body });
  expect((await get("/healthz")).status).toBe(200);
  expect((await get("/")).headers.get("location")).toBe("/login");
  const page = await get("/login");
  expect(page.headers.get("cache-control")).toBe("no-store");
  // A no-referrer policy would make the browser submit the login form with Origin: null.
  expect(page.headers.get("referrer-policy")).toBe("same-origin");
  expect(await page.text()).toContain('type="password"');
  const args = JSON.stringify({ action: "getSettings", args: {} });
  expect((await post("/actions", args)).status).toBe(401);
  expect((await post("/auth/login", "password=wrong", "", "https://evil.example", "application/x-www-form-urlencoded")).status).toBe(403);
  expect((await post("/auth/login", "password=wrong", "", base, "application/x-www-form-urlencoded")).headers.get("location")).toBe("/login?error=1");
  const login = await post("/auth/login", `password=${password}`, "", base, "application/x-www-form-urlencoded");
  expect(login.status).toBe(303);
  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const home = await get("/", { cookie });
  expect(home.status).toBe(200);
  const html = await home.text();
  expect(html).toContain("data-generated-space-root");
  const asset = html.match(/src="([^\"]+\.js)"/)?.[1];
  expect(asset).toBeDefined();
  const assetPath = new URL(asset!, base + "/").pathname;
  expect((await get(assetPath)).status).toBe(303);
  expect((await get(assetPath, { cookie })).status).toBe(200);
  expect((await post("/actions", args, cookie, "https://evil.example")).status).toBe(403);
  const settings = await post("/actions", args, cookie);
  expect(settings.status).toBe(200);
  expect(await settings.text()).not.toContain(password);
  const dashboard = await post("/actions", JSON.stringify({ action: "getDashboard", args: {} }), cookie);
  expect(dashboard.status).toBe(200);
  expect((await dashboard.json()).stats.totalSources).toBe(11);
  expect((await post("/auth/logout", "", cookie)).status).toBe(303);
  expect((await post("/actions", args, cookie)).status).toBe(401);
});
