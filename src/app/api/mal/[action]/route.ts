import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  authorization, authorizedApi, exchange, Expired, flowSchema, LoginFailure,
  randomId, registrationRejected, sessionSchema,
} from "@/lib/mal/oauth";
import { sessionStore } from "@/lib/mal/store";
import { syncChapter } from "@/lib/mal/progress";
import { titleMapping, track, trackerInput } from "@/lib/mal/tracker";

type Context = { params: Promise<{ action: string }> };
const local = "http://127.0.0.1:3000";
const production = "https://mangaverse-rho.vercel.app";
const lifetime = 28 * 86400;
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const input = z.object({ id: z.string().uuid(), chapter: z.string().uuid() }).strict();

function json(status: string, code = 200, username?: string) {
  return NextResponse.json({ status, username }, { status: code, headers });
}

function site(req: NextRequest) {
  // Next can normalize the loopback URL to localhost. Match the actual host
  // against the two registered callbacks, never an arbitrary forwarded origin.
  const host = req.headers.get("host") ?? new URL(req.url).host;
  const origin = new URL(req.url).protocol + "//" + host;
  if (origin === production || (origin === local && !process.env.VERCEL)) return origin;
}

function readId(req: NextRequest, name: string) {
  const value = req.cookies.get(name)?.value;
  return value && /^[a-zA-Z0-9_-]{43}$/.test(value) ? value : undefined;
}

async function handle(req: NextRequest, { params }: Context) {
  const { action } = await params;
  const origin = site(req);
  const status = action === "status";
  const tracker = action === "tracker";
  const callback = action === "callback";
  const allowed = req.method === "GET"
    ? status || callback
    : req.method === "POST" && ["login", "logout", "sync", "tracker"].includes(action);
  if (!allowed) return json("unsupported", 405);
  if ((action === "sync" || tracker) && !origin) return json("disconnected");
  if (!origin) return json("unsupported", status ? 200 : 403);
  if (req.method === "POST" && req.headers.get("origin") !== origin) return json("forbidden", 403);

  const clientId = process.env.MAL_CLIENT_ID?.trim();
  const store = clientId && sessionStore(origin, clientId);
  const redirectUri = origin + "/api/mal/callback";
  const cookie = { httpOnly: true, secure: origin === production, sameSite: "lax", path: "/api/mal" } as const;
  const sessionId = readId(req, "mv_mal");
  const flowId = readId(req, "mv_mal_flow");
  const settings = (notice = "") => NextResponse.redirect(
    origin + "/settings" + (notice ? "?mal=" + notice : ""), { status: 303, headers },
  );
  const clearFlow = (res: NextResponse) => {
    res.cookies.set("mv_mal_flow", "", { ...cookie, maxAge: 0 });
    return res;
  };
  const clearSession = (res: NextResponse) => {
    res.cookies.set("mv_mal", "", { ...cookie, maxAge: 0 });
    return res;
  };
  // Only emit fixed stage identifiers. OAuth URLs, query strings, provider
  // messages and cookies must stay out of application logs and Settings.
  const failed = (reason: string) => {
    console.warn("[MAL] sign-in failed", reason);
    return clearFlow(settings(reason));
  };
  if (!clientId || !store) {
    if (status) return json(clientId ? "storage" : "disabled");
    if (action === "sync" || tracker) return json("disconnected");
    return clearSession(clearFlow(settings("setup")));
  }

  let stage = "flow_store";
  try {
    if (action === "logout") {
      if (sessionId) await store.remove(sessionId, "session");
      if (flowId) await store.remove(flowId, "flow");
      return clearSession(clearFlow(settings()));
    }
    if (action === "login") {
      if (origin === production && await registrationRejected(clientId, redirectUri))
        return failed("registration");
      const { url, flow } = authorization(clientId, redirectUri);
      if (flowId) await store.remove(flowId, "flow");
      const id = randomId();
      await store.save(id, "flow", flow, 600);
      const res = NextResponse.redirect(url, { status: 303, headers });
      res.cookies.set("mv_mal_flow", id, { ...cookie, maxAge: 600 });
      return res;
    }
    if (callback) {
      const query = req.nextUrl.searchParams;
      if (!flowId) return failed("flow_cookie");
      stage = "flow_read";
      const flow = flowSchema.safeParse(await store.read(flowId, "flow", true));
      if (!flow.success) return failed("flow_missing");
      if (query.getAll("state").length !== 1 || query.get("state") !== flow.data.state)
        return failed("state");
      if (query.has("error")) {
        const error = query.get("error");
        if (error === "access_denied") return clearFlow(settings("denied"));
        return failed(error === "invalid_client" ? "registration" : "authorization");
      }
      const code = query.get("code");
      if (!code || query.getAll("code").length !== 1) return failed("code");
      const next = await exchange(clientId, redirectUri, code, flow.data.verifier);
      stage = "session_store";
      const id = randomId();
      await store.save(id, "session", next, lifetime);
      if (sessionId) await store.remove(sessionId, "session");
      const res = clearFlow(settings("connected"));
      res.cookies.set("mv_mal", id, { ...cookie, maxAge: lifetime });
      return res;
    }

    if (!sessionId) return json("disconnected");
    stage = "session_read";
    const session = sessionSchema.safeParse(await store.read(sessionId, "session"));
    const expired = () => clearSession(json("expired", 401));
    if (!session.success) return expired();
    const connected = () => json("connected", 200, session.data.username);
    if (status && session.data.expires > Date.now() + 60_000) return connected();
    const payload = status ? null : (tracker ? trackerInput : input).safeParse(await req.json().catch(() => null));
    if (payload && !payload.success) return json("invalid", 400);

    stage = "refresh";
    return await store.exclusive(session.data.userId, async () => {
      // Re-read under the lock in case another request refreshed or logged out.
      const latest = sessionSchema.safeParse(await store.read(sessionId, "session"));
      if (!latest.success) return expired();
      let renewed = false;
      const api = authorizedApi(clientId, latest.data, async (fresh) => {
        await store.save(sessionId, "session", fresh, lifetime, true);
        renewed = true;
      });
      try {
        await api.ensureFresh();
        let res: NextResponse;
        if (payload) {
          const data = payload.data;
          const mapping = titleMapping(store, sessionId, latest.data.userId, data.id);
          res = "chapter" in data
            ? json(await syncChapter(data.id, data.chapter, api, await mapping.read()))
            : NextResponse.json(await track(data, latest.data.userId, mapping, api), { headers });
        } else {
          res = connected();
        }
        if (renewed) res.cookies.set("mv_mal", sessionId, { ...cookie, maxAge: lifetime });
        return res;
      } catch (error) {
        if (!(error instanceof Expired)) throw error;
        await store.remove(sessionId, "session");
        return expired();
      }
    });
  } catch (error) {
    if (callback || action === "login")
      return failed(error instanceof LoginFailure ? error.reason : stage);
    if (action === "logout") return settings("logout");
    if (status) return json(stage, 503);
    return json("unavailable", 503);
  }
}

export { handle as GET, handle as POST };
