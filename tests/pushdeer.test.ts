import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { makeCtx } from "../standalone/space-sdk/server";
import { Actions } from "../server/src/actions";
import { pushdeerConfigured, sendPushDeer } from "../server/src/pushdeer";

const originalFetch = globalThis.fetch;
const originalEndpoint = process.env.PUSHDEER_ENDPOINT;
const originalKey = process.env.PUSHDEER_KEY;
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalEndpoint === undefined) delete process.env.PUSHDEER_ENDPOINT; else process.env.PUSHDEER_ENDPOINT = originalEndpoint;
  if (originalKey === undefined) delete process.env.PUSHDEER_KEY; else process.env.PUSHDEER_KEY = originalKey;
});
const key = "PDU-private-test-secret";
const env = { PUSHDEER_ENDPOINT: "https://push.example.com", PUSHDEER_KEY: key };
const accepted = () => Response.json({ code: 0, content: { result: [JSON.stringify({ counts: 1, success: "ok", logs: [] })] } });

test("PushDeer sends Markdown in POST body, accepts root or complete endpoint", async () => {
  const urls: string[] = [];
  globalThis.fetch = (async (input, options) => {
    urls.push(String(input));
    expect(options?.method).toBe("POST");
    expect(options?.redirect).toBe("error");
    const form = new URLSearchParams(String(options?.body));
    expect(form.get("pushkey")).toBe(key);
    expect(form.get("text")).toBe("优惠标题");
    expect(form.get("desp")).toBe("[优惠](https://example.com)");
    expect(form.get("type")).toBe("markdown");
    expect(String(input)).not.toContain(key);
    return accepted();
  }) as typeof fetch;
  expect((await sendPushDeer("优惠标题", "[优惠](https://example.com)", env)).ok).toBe(true);
  expect((await sendPushDeer("优惠标题", "[优惠](https://example.com)", { ...env, PUSHDEER_ENDPOINT: "https://push.example.com/message/push/" })).ok).toBe(true);
  expect(urls).toEqual(["https://push.example.com/message/push", "https://push.example.com/message/push"]);
});

test("PushDeer fails closed for incomplete configuration and unsafe endpoints", async () => {
  globalThis.fetch = (async () => { throw new Error("must not fetch"); }) as typeof fetch;
  expect(pushdeerConfigured({ PUSHDEER_KEY: key })).toBe(true);
  expect((await sendPushDeer("title", "body", { PUSHDEER_KEY: key })).ok).toBe(false);
  expect((await sendPushDeer("title", "body", { ...env, PUSHDEER_ENDPOINT: "file:///tmp/key" })).ok).toBe(false);
  expect((await sendPushDeer("title", "body", { ...env, PUSHDEER_ENDPOINT: "https://push.example?pushkey=secret" })).ok).toBe(false);
});

test("PushDeer rejects gateway failure, missing devices and invalid responses without returning secrets", async () => {
  const responses = [
    Response.json({ code: 1, error: key }),
    Response.json({ code: 0, content: { result: [] } }),
    Response.json({ code: 0, content: { result: ['{"counts":0,"success":"ok"}'] } }),
    new Response("upstream failed " + key, { status: 500 }),
    new Response("not JSON " + key),
  ];
  for (const response of responses) {
    globalThis.fetch = (async () => response) as typeof fetch;
    const result = await sendPushDeer("title", "body", env);
    expect(result.ok).toBe(false);
    expect(result.message).not.toContain(key);
  }
});

test("test notification selects PushDeer over stored Xizhi and keeps the PushKey server-side", async () => {
  process.env.PUSHDEER_ENDPOINT = env.PUSHDEER_ENDPOINT;
  process.env.PUSHDEER_KEY = key;
  const db = new Database(":memory:");
  try {
    for (const file of readdirSync("drizzle").filter(v => v.endsWith(".sql")).sort()) db.exec(readFileSync(`drizzle/${file}`, "utf8"));
    db.run("INSERT INTO app_settings (key,value) VALUES ('xizhi_key','XZ-old-test-key')");
    const ctx = makeCtx(db);
    let calls = 0;
    globalThis.fetch = (async input => {
      calls++;
      expect(String(input)).toBe("https://push.example.com/message/push");
      return accepted();
    }) as typeof fetch;
    const settings = await Actions.getSettings.handler(ctx, {});
    expect(settings.pushProvider).toBe("pushdeer");
    expect(settings.pushdeer.set).toBe(true);
    expect(JSON.stringify(settings)).not.toContain(key);
    expect((await Actions.sendTestPush.handler(ctx, {})).ok).toBe(true);
    expect(calls).toBe(1);
    process.env.PUSHDEER_ENDPOINT = "";
    expect((await Actions.sendTestPush.handler(ctx, {})).ok).toBe(false);
    expect(calls).toBe(1);
  } finally { db.close(); }
});
