import assert from "node:assert/strict";
import test from "node:test";
import { GET as cover } from "../src/app/api/cover/[id]/[file]/route";
import { GET as pages } from "../src/app/api/pages/[source]/[id]/[chapter]/route";
import { mangaDex } from "../src/lib/sources/mangadex";
import { decodeChapters, decodeTitle, titleResponse } from "../src/lib/sources/mangadex/decode";
import { fetchMangaDex } from "../src/lib/sources/mangadex/transport";
import sample from "./metadata.json";

const title = decodeTitle(titleResponse.parse({ result: "ok", data: sample.title }).data)!;
const file = title.cover!.split("/").pop()!;
const origin = "http://127.0.0.1:3000";
const coverPath = `/api/cover/${title.id}/${file}`;
const params = Promise.resolve({ id: title.id, file });

test("Covers use a fixed upstream and do not forward browser headers or redirects", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, `https://uploads.mangadex.org/covers/${title.id}/${file}`);
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).has("referer"), false);
    return new Response(new Uint8Array([1, 2]), {
      headers: { "Content-Type": "image/jpeg", "Set-Cookie": "upstream=1" },
    });
  });
  const request = new Request(origin + coverPath, { headers: { Referer: origin } });
  const result = await cover(request, { params });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("content-type"), "image/jpeg");
  assert.match(result.headers.get("cache-control")!, /s-maxage=/);
  assert.equal(result.headers.has("set-cookie"), false);
  assert.deepEqual([...new Uint8Array(await result.arrayBuffer())], [1, 2]);
  const other = new Request(origin + coverPath + "?url=https://example.org/");
  assert.equal((await cover(other, { params })).status, 400);
  const invalid = Promise.resolve({ id: title.id, file: "https://example.org/" });
  assert.equal((await cover(request, { params: invalid })).status, 400);
  assert.equal(upstream.mock.callCount(), 1);
});

test("Grid covers reuse only complete thumbnails for one hour and reject other sizes", async (t) => {
  const thumbnail = file.replace(".512.jpg", ".256.jpg");
  const request = (name: string) => cover(
    new Request(origin + coverPath.replace(file, name)),
    { params: Promise.resolve({ id: title.id, file: name }) },
  );
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  let truncated = true;
  const upstream = t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, `https://uploads.mangadex.org/covers/${title.id}/${thumbnail}`);
    return new Response(new Uint8Array(truncated ? [1] : [1, 2]), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": "2" },
    });
  });
  assert.equal((await request(file.replace(".512.jpg", ".1024.jpg"))).status, 400);
  assert.equal((await request(thumbnail)).status, 502);
  truncated = false;
  for (let i = 0; i < 2; i++) {
    const result = await request(thumbnail);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("content-type"), "image/jpeg");
    assert.deepEqual([...new Uint8Array(await result.arrayBuffer())], [1, 2]);
  }
  assert.equal(upstream.mock.callCount(), 2);
  now += 3_600_000;
  assert.equal((await request(thumbnail)).status, 200);
  assert.equal(upstream.mock.callCount(), 3);
});

test("An upstream HTML error cannot be cached as an image", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("", {
    headers: { "Content-Type": "text/html" },
  }));
  const result = await cover(new Request(origin + coverPath), { params });
  assert.equal(result.status, 502);
  assert.equal(result.headers.get("cache-control"), "no-store");
});

test("Reader URLs stay local and only index a validated hosted release", async (t) => {
  const [entry] = decodeChapters(
    { result: "ok", data: sample.chapters, total: sample.chapters.length },
    Date.parse("2026-12-28T07:00:00Z"),
  ).chapters;
  const id = entry.titleId;
  const path = `/api/pages/mangadex/${id}/${entry.id}`;
  const ctx = { params: Promise.resolve({ source: "mangadex", id, chapter: entry.id }) };
  const get = (query = "") => pages(new Request(origin + path + query), ctx);
  t.mock.method(mangaDex, "title", async () => ({ ...title, id }));
  t.mock.method(mangaDex, "feed", async () => ({ truncated: false, chapters: [entry] }));
  const manifest = t.mock.method(mangaDex, "pages", async () => [
    "https://cmdxd98sb0x3yprd.mangadex.network/data/abc/1.png",
  ]);
  const upstream = t.mock.method(globalThis, "fetch", async () =>
    new Response(new Uint8Array([1]), { headers: { "Content-Type": "image/png" } }),
  );
  const list = await get();
  assert.deepEqual(await list.json(), { pages: [path + "?page=1"] });
  assert.match(list.headers.get("cache-control")!, /no-store/);
  assert.equal((await get("?page=1")).headers.get("content-type"), "image/png");
  assert.equal((await get("?url=https://example.org/")).status, 400);
  assert.equal((await get("?page=0")).status, 400);
  assert.equal((await get("?page=2")).status, 404);
  manifest.mock.mockImplementation(async () => []);
  assert.equal((await get()).status, 404);
  entry.hosted = false;
  entry.external = "https://example.org/";
  const calls = manifest.mock.callCount();
  assert.equal((await get("?page=1")).status, 404);
  assert.equal(manifest.mock.callCount(), calls);
  assert.equal(upstream.mock.callCount(), 1);
});

test("A missing MangaDex@Home manifest is cached as unavailable", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  const chapter = sample.chapters[0].id;
  assert.deepEqual(await mangaDex.pages(chapter), []);
  assert.deepEqual(await mangaDex.pages(chapter), []);
  assert.equal(upstream.mock.callCount(), 1);
});

test("A connect timeout switches the resolver without changing the API URL or retrying HTTP errors", async (t) => {
  const url = "https://api.mangadex.org/manga/tag";
  const coverUrl = `https://uploads.mangadex.org/covers/${title.id}/${file}`;
  const attempts: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (input: string, options: { dispatcher: unknown }) => {
    assert.equal(input, attempts.length === 4 ? coverUrl : url);
    attempts.push(options.dispatcher);
    if (attempts.length === 1)
      throw new TypeError("fetch failed", { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } });
    if (attempts.length === 3)
      throw new TypeError("fetch failed", { cause: { code: "UND_ERR_SOCKET" } });
    return new Response(null, { status: 429 });
  });
  assert.equal((await fetchMangaDex(url, "application/json")).status, 429);
  assert.equal(attempts.length, 2);
  assert.notEqual(attempts[0], attempts[1]);
  await fetchMangaDex(url, "application/json");
  assert.equal(attempts.length, 4);
  assert.equal(attempts[1], attempts[2]);
  assert.equal(attempts[1], attempts[3]);
  await fetchMangaDex(coverUrl, "image/jpeg");
  assert.equal(attempts.length, 5);
  assert.equal(attempts[4], attempts[1]);
});
