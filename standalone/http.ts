import { loginPage } from "./login";
import type { createAuth } from "./auth";

type Auth = ReturnType<typeof createAuth>;
type ActionDefinition<TContext> = {
  request: { parse(value: unknown): unknown };
  handler: (context: TContext, args: unknown) => Promise<unknown>;
};

export function createRequestHandler<TContext>(dependencies: {
  auth: Auth;
  actions: Record<string, ActionDefinition<TContext>>;
  context: TContext;
  assets: Map<string, string>;
  refreshState: { refreshing: boolean };
}) {
  const { auth, actions, context, assets, refreshState } = dependencies;
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "cache-control": "no-store" } });
  const redirect = (location: string, cookie?: string) =>
    new Response(null, {
      status: 303,
      headers: { location, "cache-control": "no-store", ...(cookie ? { "set-cookie": cookie } : {}) },
    });

  return async function handleRequest(req: Request, clientIp = "unknown") {
    const url = new URL(req.url);
    const { pathname } = url;

    if (pathname === "/healthz" && req.method === "GET") return new Response("ok");
    if (pathname === "/auth/session" && req.method === "GET") {
      return json({ enabled: auth.enabled, authenticated: auth.authenticated(req) });
    }
    if (pathname === "/login" && req.method === "GET") {
      return auth.authenticated(req) ? redirect("/") : loginPage(url.searchParams.has("error"));
    }

    if (req.method === "POST" && !auth.sameOrigin(req)) return json({ error: "请求来源无效" }, 403);
    if (pathname === "/auth/login" && req.method === "POST") {
      if (!auth.enabled) return redirect("/");

      let candidate: FormDataEntryValue | null;
      try { candidate = (await req.formData()).get("password"); }
      catch { return json({ error: "登录表单无效" }, 400); }
      if (typeof candidate !== "string" || candidate.length > 1024) {
        return json({ error: "密码格式无效" }, 400);
      }

      const result = auth.login(candidate, clientIp, req);
      if (result.status === 429) {
        return new Response("尝试次数过多，请稍后重试。", {
          status: 429,
          headers: {
            "retry-after": String(result.retryAfter),
            "cache-control": "no-store",
            "content-type": "text/plain; charset=utf-8",
          },
        });
      }
      return result.status === 200 ? redirect("/", result.cookie) : redirect("/login?error=1");
    }

    if (!auth.authenticated(req)) {
      return pathname === "/actions" || req.method !== "GET"
        ? json({ error: "请先验证访问密码" }, 401)
        : redirect("/login");
    }

    if (pathname === "/auth/logout" && req.method === "POST") {
      return redirect("/login", auth.logout(req));
    }
    if (pathname === "/actions" && req.method === "POST") {
      try {
        const body: unknown = await req.json();
        if (typeof body !== "object" || body === null) return json({ error: "请求格式无效" }, 400);

        const { action, args } = body as { action?: unknown; args?: unknown };
        if (typeof action !== "string") return json({ error: "action 必须是字符串" }, 400);
        const definition = Object.hasOwn(actions, action) ? actions[action] : undefined;
        if (!definition) return json({ error: "未知操作" }, 404);
        if (action === "refreshDeals" && refreshState.refreshing) {
          return json({ error: "正在抓取，请稍后再试" }, 409);
        }

        const parsed = definition.request.parse(args ?? {});
        if (action === "refreshDeals") refreshState.refreshing = true;
        try { return json(await definition.handler(context, parsed)); }
        finally { if (action === "refreshDeals") refreshState.refreshing = false; }
      } catch (error) {
        console.error(error);
        return json({ error: "操作失败，请检查参数或服务日志" }, 500);
      }
    }

    const file = assets.get(pathname);
    if (file && (req.method === "GET" || req.method === "HEAD")) {
      return new Response(req.method === "HEAD" ? null : Bun.file(file), {
        headers: {
          "content-type": Bun.file(file).type,
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "same-origin",
        },
      });
    }

    return new Response("Not found", { status: 404 });
  };
}
