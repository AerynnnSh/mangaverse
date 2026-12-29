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
  assert.equal(invalid.headers.get("location"), site + "/settings?mal=invalid");
  const denied = await route("callback?error=access_denied&state=" + a.params.get("state"), a.cookie);
  assert.equal(denied.headers.get("location"), site + "/settings?mal=denied");
  assert.equal((await route(path, a.cookie)).headers.get("location"), site + "/settings?mal=invalid");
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
  assert.equal(res.headers.get("location"), site + "/settings");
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
  t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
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
