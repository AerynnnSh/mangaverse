import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET, POST } from "../src/app/api/mal/[action]/route";
import { authorizedApi, randomId, type Session } from "../src/lib/mal/oauth";
import { sessionStore } from "../src/lib/mal/store";
import { syncChapter } from "../src/lib/mal/progress";
import { mangaDex } from "../src/lib/sources/mangadex";
import { decodeChapters, decodeTitle, titleResponse } from "../src/lib/sources/mangadex/decode";
import sample from "./metadata.json";

const site = "http://127.0.0.1:3000";
const production = "https://mangaverse-rho.vercel.app";
const clientId = randomId().slice(0, 32);
const tokenUrl = "https://myanimelist.net/v1/oauth2/token";
const apiUrl = "https://api.myanimelist.net/v2";
const title = decodeTitle(titleResponse.parse({ result: "ok", data: sample.title }).data)!;
const release = decodeChapters({ result: "ok", data: sample.chapters, total: 2 },
  Date.parse("2026-12-28T07:00:00Z")).chapters[0];
const profile = { id: 1, name: "reader" };
function credentials() {
  return { token_type: "Bearer", access_token: randomId(), refresh_token: randomId(), expires_in: 3600 };
}

test.beforeEach(() => {
  delete process.env.VERCEL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.MAL_CLIENT_SECRET;
  process.env.MAL_CLIENT_ID = clientId;
});

function route(path: string, cookie = "", body?: object, base = site, origin = base) {
  const action = path.split("?")[0];
  const get = action === "callback" || action === "status";
  const req = new NextRequest(base + "/api/mal/" + path, {
    method: get ? "GET" : "POST",
    headers: { host: new URL(base).host, origin, cookie, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  return (get ? GET : POST)(req, { params: Promise.resolve({ action }) });
}

async function login() {
  const response = await route("login");
  assert.equal(response.status, 303);
  const cookie = response.cookies.get("mv_mal_flow")!;
  assert.ok(cookie.httpOnly);
  assert.equal(cookie.sameSite, "lax");
  assert.equal(cookie.path, "/api/mal");
  const target = new URL(response.headers.get("location")!);
  const params = target.searchParams;
  assert.equal(target.origin + target.pathname, "https://myanimelist.net/v1/oauth2/authorize");
  assert.equal(params.get("client_id"), clientId);
  assert.equal(params.get("redirect_uri"), site + "/api/mal/callback");
  assert.equal(params.get("code_challenge_method"), "plain");
  assert.match(params.get("code_challenge")!, /^[\w-]{43,128}$/);
  assert.equal(params.has("client_secret"), false);
  return { params, cookie: "mv_mal_flow=" + cookie.value };
}

test("Reading needs no MAL configuration. Other origins cannot start login or sync", async () => {
  delete process.env.MAL_CLIENT_ID;
  assert.equal((await (await route("status")).json()).status, "disabled");
  assert.equal((await (await route("sync")).json()).status, "disconnected");
  process.env.MAL_CLIENT_ID = clientId;
  for (const action of ["login", "sync", "logout"])
    assert.equal((await route(action, "", undefined, site, "https://example.org")).status, 403);
  assert.equal((await route("login", "", undefined, "https://example.org")).status, 403);
  assert.equal((await (await route("status", "", undefined, production)).json()).status, "storage");
});

test("PKCE is unique, state is bound to the browser, consumed once and denial is handled", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => Response.error());
  const a = await login();
  const b = await login();
  assert.notEqual(a.params.get("state"), b.params.get("state"));
  assert.notEqual(a.params.get("code_challenge"), b.params.get("code_challenge"));
  const path = "callback?state=" + a.params.get("state") + "&code=" + randomId();
  const invalid = await route(path, b.cookie);
  assert.equal(invalid.headers.get("location"), site + "/settings?mal=state");
  const denied = await route("callback?error=access_denied&state=" + a.params.get("state"), a.cookie);
  assert.equal(denied.headers.get("location"), site + "/settings?mal=denied");
  assert.equal((await route(path, a.cookie)).headers.get("location"), site + "/settings?mal=flow_missing");
  assert.equal((await route(path)).headers.get("location"), site + "/settings?mal=flow_cookie");
  assert.equal(network.mock.callCount(), 0);
});

test("Callback keeps both credentials server-side and logout invalidates the old session", async (t) => {
  const { params, cookie } = await login();
  const grant = credentials();
  const code = randomId();
  const fetch = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    if (url === tokenUrl) {
      const body = init.body as URLSearchParams;
      assert.equal(init.method, "POST");
      assert.equal(body.get("grant_type"), "authorization_code");
      assert.equal(body.get("code_verifier"), params.get("code_challenge"));
      assert.equal(body.get("code"), code);
      assert.equal(body.get("redirect_uri"), params.get("redirect_uri"));
      assert.equal(body.has("client_secret"), false);
      return Response.json(grant);
    }
    assert.equal(url, apiUrl + "/users/@me");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer " + grant.access_token);
    return Response.json(profile);
  });
  const res = await route("callback?state=" + params.get("state") + "&code=" + code, cookie);
  assert.equal(res.headers.get("location"), site + "/settings?mal=connected");
  const sid = res.cookies.get("mv_mal")!;
  assert.ok(sid.httpOnly);
  const session = "mv_mal=" + sid.value;
  const status = await route("status", session);
  assert.deepEqual(await status.json(), { status: "connected", username: profile.name });
  for (const value of [grant.access_token, grant.refresh_token, code]) {
    assert.ok(!res.headers.get("set-cookie")!.includes(value));
    assert.ok(!status.headers.get("set-cookie")?.includes(value));
  }
  assert.equal((await route("sync", session, { malId: title.malId, number: 999 })).status, 400);
  const logout = await route("logout", session);
  assert.equal(logout.cookies.get("mv_mal")?.maxAge, 0);
  assert.equal((await route("status", session)).status, 401);
  assert.equal(fetch.mock.callCount(), 2);
});

function session(): Session {
  return { userId: profile.id, username: profile.name, access: randomId(), refresh: randomId(),
    expires: Date.now() + 3600_000 };
}

test("Expiry rotates the token pair. A rejected refresh clears the server session", async (t) => {
  const id = randomId();
  const store = sessionStore(site, clientId)!;
  const current = { ...session(), expires: Date.now() - 1 };
  const next = credentials();
  await store.save(id, "session", current, 600);
  const network = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, tokenUrl);
    const body = init.body as URLSearchParams;
    assert.equal(body.get("grant_type"), "refresh_token");
    assert.equal(body.get("refresh_token"), current.refresh);
    assert.equal(body.get("client_id"), clientId);
    return Response.json(next);
  });
  const cookie = "mv_mal=" + id;
  assert.equal((await route("status", cookie)).status, 200);
  const stored = await store.read(id, "session") as Session;
  assert.equal(stored.access, next.access_token);
  assert.equal(stored.refresh, next.refresh_token);
  await store.save(id, "session", current, 600, true);
  network.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  assert.equal((await route("status", cookie)).status, 503);
  assert.ok(await store.read(id, "session"));
  network.mock.mockImplementation(async () => new Response(null, { status: 400 }));
  assert.equal((await route("status", cookie)).status, 401);
  assert.equal(await store.read(id, "session"), null);
});

test("A MAL 401 triggers just one refresh and retry", async (t) => {
  const current = session();
  const fresh = credentials();
  const network = t.mock.method(globalThis, "fetch", async (url: string) =>
    url === tokenUrl ? Response.json(fresh) : new Response(null, { status: 401 }));
  const api = authorizedApi(clientId, current, async s => { assert.equal(s.access, fresh.access_token); });
  await assert.rejects(api.call("users/@me"));
  assert.equal(network.mock.callCount(), 3);
});

test("Production requires HTTPS storage, encrypts the single-use flow and sets a Secure cookie", async (t) => {
  process.env.KV_REST_API_URL = "https://example.org";
  process.env.KV_REST_API_TOKEN = randomId();
  const commands: string[][] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.startsWith("https://myanimelist.net/")) return new Response(null, { status: 303 });
    const command = JSON.parse(String(init.body));
    commands.push(command);
    return Response.json({ result: command[0] === "SET" ? "OK" : commands[0][2] });
  });
  const res = await route("login", "", undefined, production);
  const params = new URL(res.headers.get("location")!).searchParams;
  assert.equal(params.get("redirect_uri"), production + "/api/mal/callback");
  const cookie = res.cookies.get("mv_mal_flow")!;
  assert.ok(cookie.httpOnly && cookie.secure);
  assert.equal(commands[0][0], "SET");
  assert.equal(commands[0][3], "EX");
  for (const value of [cookie.value, params.get("state")!, params.get("code_challenge")!])
    assert.ok(!JSON.stringify(commands).includes(value));
  const flow = await sessionStore(production, clientId)!.read(cookie.value, "flow", true);
  assert.equal(commands[1][0], "GETDEL");
  assert.deepEqual(flow, { state: params.get("state"), verifier: params.get("code_challenge") });
});

test("Production intercepts an explicit MAL registration rejection before redirecting", async (t) => {
  process.env.KV_REST_API_URL = "https://example.org";
  process.env.KV_REST_API_TOKEN = randomId();
  process.env.MAL_CLIENT_SECRET = randomId();
  const calls: { url: string; init: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Response.json({ error: "invalid_client", message: randomId() }, { status: 401 });
  });
  const res = await route("login", "", undefined, production);
  assert.equal(res.headers.get("location"), production + "/settings?mal=registration");
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(init.redirect, "manual");
  assert.equal(init.body, undefined);
  assert.equal(init.headers, undefined);
  assert.equal(new URL(url).searchParams.get("redirect_uri"), production + "/api/mal/callback");
  assert.ok(!url.includes(process.env.MAL_CLIENT_SECRET));
});

test("Callback diagnostics use only fixed identifiers and never include upstream details", async (t) => {
  const secret = randomId();
  process.env.MAL_CLIENT_SECRET = secret;
  const network = t.mock.method(globalThis, "fetch", async (_url: string) => Response.error());
  for (const [error, reason] of [
    ["invalid_client", "token_client"], ["invalid_grant", "grant"],
    ["unexpected", "token"], ["profile", "profile"],
  ]) {
    const { params, cookie } = await login();
    network.mock.mockImplementation(async (url: string) => {
      if (error === "profile" && url === tokenUrl) return Response.json(credentials());
      return Response.json({ error, message: secret, error_description: secret }, { status: 400 });
    });
    const res = await route("callback?state=" + params.get("state") + "&code=" + randomId(), cookie);
    assert.equal(res.headers.get("location"), site + "/settings?mal=" + reason);
    assert.equal(res.cookies.get("mv_mal"), undefined);
    assert.equal(res.cookies.get("mv_mal_flow")?.maxAge, 0);
    assert.equal(await res.text(), "");
  }
});

test("Production callback shares encrypted Redis records across requests and reports storage failures", async (t) => {
  const redis = "https://example.org";
  const records = new Map<string, string>();
  const secret = randomId();
  const grant = credentials();
  process.env.KV_REST_API_URL = redis;
  process.env.KV_REST_API_TOKEN = randomId();
  process.env.MAL_CLIENT_SECRET = secret;
  let reject = "";
  let body = new URLSearchParams();
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url === redis) {
      const [op, key, value] = JSON.parse(String(init.body));
      if (op === reject) return new Response(null, { status: 503 });
      const old = records.get(key) ?? null;
      if (op === "SET") records.set(key, value);
      if (op === "GETDEL" || op === "DEL") records.delete(key);
      return Response.json({ result: op === "SET" ? "OK" : old });
    }
    if (url === tokenUrl) {
      body = init.body as URLSearchParams;
      return Response.json(grant);
    }
    if (url === apiUrl + "/users/@me") return Response.json(profile);
    // An inconclusive server-side check must not block the browser's login.
    throw new Error("Provider check timed out");
  });
  const prod = (action: string, cookie = "") => route(action, cookie, undefined, production);
  async function start() {
    const login = await prod("login");
    const params = new URL(login.headers.get("location")!).searchParams;
    const flow = "mv_mal_flow=" + login.cookies.get("mv_mal_flow")!.value;
    const callback = "callback?state=" + params.get("state") + "&code=" + randomId();
    return { run: () => prod(callback, flow), params };
  }
  for (const [op, reason] of [["GETDEL", "flow_read"], ["SET", "session_store"]]) {
    const flow = await start();
    reject = op;
    const failed = await flow.run();
    reject = "";
    assert.equal(failed.headers.get("location"), production + "/settings?mal=" + reason);
    assert.equal(failed.cookies.get("mv_mal"), undefined);
    records.clear();
  }
  const flow = await start();
  const callback = await flow.run();
  assert.equal(callback.headers.get("location"), production + "/settings?mal=connected");
  assert.equal(body.get("redirect_uri"), production + "/api/mal/callback");
  assert.equal(body.get("code_verifier"), flow.params.get("code_challenge"));
  assert.equal(body.get("client_id"), clientId);
  assert.ok(body.get("client_secret") === secret);
  const sid = callback.cookies.get("mv_mal")!;
  assert.ok(sid.secure && sid.httpOnly);
  assert.equal(sid.sameSite, "lax");
  assert.equal(sid.path, "/api/mal");
  assert.equal(records.size, 1);
  for (const value of [grant.access_token, grant.refresh_token, secret]) {
    assert.ok(!JSON.stringify([...records]).includes(value));
    assert.ok(!callback.headers.get("set-cookie")!.includes(value));
  }
  const cookie = "mv_mal=" + sid.value;
  reject = "GET";
  const unavailable = await prod("status", cookie);
  assert.equal((await unavailable.json()).status, "session_read");
  assert.equal(unavailable.headers.has("set-cookie"), false);
  reject = "";
  assert.deepEqual(await (await prod("status", cookie)).json(), { status: "connected", username: profile.name });
  assert.equal((await prod("logout", cookie)).cookies.get("mv_mal")?.maxAge, 0);
  assert.equal(records.size, 0);
  assert.equal((await prod("status", cookie)).status, 401);
});

function fixture(t: TestContext) {
  const manga = { ...title };
  const chapter = { ...release, titleId: title.id };
  t.mock.method(mangaDex, "title", async () => manga);
  t.mock.method(mangaDex, "feed", async () => ({ chapters: [chapter], truncated: false }));
  t.mock.method(mangaDex, "pages", async () => Array(chapter.pages).fill(""));
  return { manga, chapter };
}

test("Only an explicit, verified title advances the chapter count, preserving other fields", async (t) => {
  const { manga, chapter } = fixture(t);
  const response = { id: Number(manga.malId), title: manga.title, media_type: manga.format.toLowerCase(),
    start_date: String(manga.year), num_chapters: 0, my_list_status: { num_chapters_read: 1 } };
  let record = { ...response };
  const changes: string[] = [];
  const call = async (path: string, body?: URLSearchParams) => {
    if (!body) return Response.json(record);
    assert.equal(path, "manga/" + title.malId + "/my_list_status");
    changes.push(body.toString());
    return Response.json({ num_chapters_read: Number(chapter.number) });
  };
  const sync = () => syncChapter(title.id, chapter.id, { call, ensureFresh: async () => {} });
  assert.equal(await sync(), "synced");
  for (const mismatch of [
    { id: response.id + 1 }, { title: response.title + " II" }, { media_type: "novel" },
    { start_date: "1999" }, { num_chapters: 1 },
  ]) {
    record = { ...response, ...mismatch };
    assert.equal(await sync(), "unmatched");
  }
  record = { ...response, my_list_status: { num_chapters_read: Number(chapter.number) + 1 } };
  assert.equal(await sync(), "current");
  record = response;
  chapter.number = "1.5";
  assert.equal(await sync(), "unmatched");
  chapter.number = release.number;
  chapter.hosted = false;
  assert.equal(await sync(), "unmatched");
  chapter.hosted = true;
  manga.malId = null;
  assert.equal(await sync(), "unmatched");
  assert.deepEqual(changes, ["num_chapters_read=" + release.number]);
});

async function trackerSession(userId = profile.id) {
  const id = randomId();
  await sessionStore(site, clientId)!.save(id, "session", { ...session(), userId }, 600);
  return "mv_mal=" + id;
}

test("The tracker exposes only list fields and blocks guest, cross-origin and stale edits", async t => {
  const { manga } = fixture(t);
  const cookie = await trackerSession();
  const request = { id: manga.id, op: "load" };
  const malId = Number(manga.malId);
  const list = { status: "reading", num_chapters_read: 3, score: 7 };
  let reject = false;
  let writes = 0;
  const privateText = randomId();
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (init.method === "PATCH") {
      writes++;
      return new Response(privateText, { status: 403 });
    }
    if (reject) return new Response(privateText, { status: 503 });
    return Response.json({ id: malId, title: manga.title, media_type: manga.format.toLowerCase(),
      num_chapters: 30, my_list_status: { ...list, comments: privateText } });
  });
  assert.equal((await (await route("tracker", "", request)).json()).status, "disconnected");
  assert.equal((await route("tracker", cookie, request, site, "https://example.org")).status, 403);
  const res = await route("tracker", cookie, request);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  const previous = { status: "reading", chapters: 3, score: 7 };
  assert.deepEqual(await res.json(), { status: "matched", user: profile.id,
    entry: { malId, title: manga.title, total: 30, ...previous } });
  const edit = { ...request, op: "edit", user: profile.id, malId, previous, next: { ...previous, score: 9 } };
  const send = async (changes: object) => (await route("tracker", cookie, { ...edit, ...changes })).json();
  for (const field of [{ chapters: 31 }, { chapters: -1 }, { chapters: 2.5 }, { score: 11 }, { status: "watching" }])
    assert.deepEqual(await send({ next: { ...previous, ...field } }), { status: "invalid" });
  assert.deepEqual(await send({ user: profile.id + 1 }), { status: "changed" });
  assert.deepEqual(await send({ malId: malId + 1 }), { status: "changed" });
  list.num_chapters_read = 5;
  assert.deepEqual(await send({}), { status: "changed" });
  assert.equal(writes, 0);
  list.num_chapters_read = 3;
  assert.deepEqual(await send({}), { status: "rejected" });
  assert.equal(writes, 1);
  reject = true;
  assert.deepEqual(await send({}), { status: "unavailable" });
});

test("Chosen matches survive sign-in, stay private per account and direct reader sync to the chosen manga", async t => {
  const { manga, chapter } = fixture(t);
  process.env.MAL_CLIENT_SECRET = randomId();
  let cookie = await trackerSession();
  const malId = Number(manga.malId) + 1;
  const item = { id: malId, title: manga.title + " II", media_type: "manga", start_date: "2007" };
  const changes: string[] = [];
  const count = Number(chapter.number);
  let list: { status: string; num_chapters_read: number; score: number } | null = null;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const u = new URL(url);
    assert.equal(u.origin, "https://api.myanimelist.net");
    if (u.pathname === "/v2/manga") {
      assert.equal(u.searchParams.get("q"), "title & name");
      return Response.json({ data: [{ node: item }, { node: { ...item, media_type: "novel" } }] });
    }
    if (init.method === "PATCH") {
      assert.equal(url, apiUrl + "/manga/" + malId + "/my_list_status");
      const body = new URLSearchParams(String(init.body));
      changes.push(body.toString());
      list = {
        status: body.get("status") ?? list?.status ?? "reading",
        score: Number(body.get("score") ?? list?.score ?? 0),
        num_chapters_read: Number(body.get("num_chapters_read") ?? list?.num_chapters_read ?? 0),
      };
      return Response.json(list);
    }
    if (u.pathname.endsWith("/" + manga.malId))
      return Response.json({ ...item, id: Number(manga.malId), num_chapters: 0 });
    if (u.pathname !== "/v2/manga/" + malId) return new Response(null, { status: 404 });
    return Response.json({ ...item, num_chapters: 0, my_list_status: list });
  });
  const call = async (op: string, fields: object = {}) => (await route("tracker", cookie, {
    id: manga.id, op, ...(op === "load" ? {} : { user: profile.id }), ...fields,
  })).json();
  assert.equal((await call("load")).status, "unmatched");
  assert.deepEqual(await call("search", { q: "title & name" }), { status: "results", results: [item] });
  assert.equal((await call("match", { malId: malId + 1 })).status, "missing");
  assert.equal((await call("match", { malId })).entry.status, null);
  assert.equal(changes.length, 0);
  await route("logout", cookie);
  manga.malId = null;
  cookie = await trackerSession(profile.id + 1);
  assert.equal((await call("load")).status, "unmatched");
  cookie = await trackerSession();
  const restored = await call("load");
  assert.equal(restored.entry.malId, malId);
  let previous: { status: string | null; chapters: number; score: number } = { status: null, chapters: 0, score: 0 };
  for (const status of ["plan_to_read", "completed", "dropped", "on_hold", "reading"]) {
    const next = { status, chapters: 1, score: 8 };
    const result = await call("edit", { malId, previous, next });
    assert.deepEqual(result.entry, { ...next, title: item.title, malId, total: 0 });
    previous = next;
  }
  assert.equal(changes[0], "status=plan_to_read&num_chapters_read=1&score=8");
  assert.equal(changes[4], "status=reading");
  const sync = async (fields: object = {}) => (await route("sync", cookie, {
    id: manga.id, chapter: chapter.id, ...fields,
  })).json();
  assert.equal((await sync({ malId })).status, "invalid");
  assert.equal((await sync()).status, "synced");
  assert.equal(changes[5], "num_chapters_read=" + count);
  list = { num_chapters_read: count + 1, status: "reading", score: 8 };
  assert.equal((await sync()).status, "current");
  assert.equal(changes.length, 6);
});
