import test from "node:test";
import assert from "node:assert/strict";
import sample from "./metadata.json";
import {
  decodeChapters,
  decodePages,
  decodeTitle,
  recent,
  titleResponse,
} from "../src/lib/sources/mangadex/decode";
import { card, nearby } from "../src/lib/model";
import { empty, toggleBookmark, uniqueTitles, updateProgress } from "../src/lib/library/store";
import { parseFilters, browsePath } from "../src/lib/query";
import { pageRange, readerMode } from "../src/lib/reader";
import { mangaDex } from "../src/lib/sources/mangadex";
import { get } from "../src/lib/sources/mangadex/http";

const now = Date.parse("2026-12-28T07:00:00Z");
const input = { result: "ok", data: sample.chapters, total: 2 };
const [first, second] = decodeChapters(input, now).chapters;
const manga = titleResponse.parse({ result: "ok", data: sample.title }).data;
const title = card(decodeTitle(manga)!);

test("Latest uses publication time even when the newest chapter has a lower number", () => {
  assert.ok(Number(first.number) < Number(second.number));
  assert.equal(recent([second, first])[0].id, first.id);
});
test("External, unavailable, empty, future and non-English entries never qualify", () => {
  for (const patch of [
    { externalUrl: "https://example.org/" },
    { externalUrl: "invalid" },
    { isUnavailable: true },
    { pages: 0 },
    { readableAt: "2030-01-01T00:00:00Z" },
    { publishAt: "2030-01-01T00:00:00Z" },
    { translatedLanguage: "id" },
  ]) {
    const c = sample.chapters[0];
    const batch = decodeChapters(
      { ...input, data: [{ ...c, attributes: { ...c.attributes, ...patch } }] },
      now,
    );
    assert.equal(recent(batch.chapters).length, 0);
  }
});
test("Navigation skips a duplicate release and unavailable neighbors", () => {
  const next = { ...first, id: "next", number: "15" };
  const prev = { ...first, id: "previous", number: "13" };
  const feed = [
    prev,
    { ...first, id: "duplicate" },
    first,
    { ...first, id: "blocked", number: "14.5", hosted: false },
    next,
  ];
  assert.equal(nearby(feed, first.id).prev?.id, prev.id);
  assert.equal(nearby(feed, first.id).next?.id, next.id);
  assert.equal(nearby(feed, prev.id).prev, undefined);
  assert.equal(nearby(feed, next.id).next, undefined);
});
test("English title, format, MAL mapping, local cover and rating allowlist", () => {
  assert.equal(title.title, "Solo Leveling");
  assert.equal(title.format, "Manhwa");
  assert.equal(title.malId, manga.attributes.links?.mal);
  const cover = manga.relationships.find((r) => r.type === "cover_art")!.attributes!.fileName;
  assert.equal(title.cover, `/api/cover/${manga.id}/${cover}.512.jpg`);
  for (const rating of ["erotica", "pornographic", "other"]) {
    assert.equal(
      decodeTitle({ ...manga, attributes: { ...manga.attributes, contentRating: rating } }),
      null,
    );
  }
});
test("Only HTTPS MangaDex image hosts on the standard port can supply chapter pages", () => {
  const example = {
    result: "ok",
    baseUrl: "https://cmdxd98sb0x3yprd.mangadex.network",
    chapter: { hash: "abc", data: ["1.png", "2.png"] },
  };
  assert.deepEqual(decodePages(example), [
    example.baseUrl + "/data/abc/1.png",
    example.baseUrl + "/data/abc/2.png",
  ]);
  for (const baseUrl of [
    "https://example.org/path",
    "http://uploads.mangadex.org",
    "https://uploads.mangadex.org.example.org",
    "https://api.mangadex.org",
    "https://example.org@uploads.mangadex.org",
    example.baseUrl + ".example.org",
    example.baseUrl + ":8443",
    example.baseUrl + "?url=https://example.org",
  ]) assert.throws(() => decodePages({ ...example, baseUrl }), /Invalid image server/);
  assert.throws(() => decodePages({ ...example, chapter: { hash: "abc", data: [] } }));
});
test("Bookmarks toggle, progress updates in place and continue groups by title", () => {
  assert.deepEqual(toggleBookmark(toggleBookmark(empty, title), title), empty);
  const progress = { title, page: 1, chapter: first.id, label: "", total: 10, updatedAt: now };
  const one = updateProgress(updateProgress(empty, progress), { ...progress, page: 5 });
  assert.equal(one.history.length, 1);
  assert.equal(one.history[0].page, 5);
  const two = updateProgress(one, { ...progress, chapter: second.id });
  assert.equal(two.history.length, 2);
  assert.deepEqual(uniqueTitles(two.history), [two.history[0]]);
});
test("Reader preferences keep existing modes and use Webtoon by default", () => {
  for (const mode of ["paged", "double", "scroll"])
    assert.equal(readerMode(mode), mode);
  assert.equal(readerMode(null), "scroll");
  assert.equal(readerMode("unknown"), "scroll");
});
test("Reader navigation respects spread boundaries and a final unpaired page", () => {
  for (const mode of ["paged", "scroll"] as const)
    assert.deepEqual(pageRange(2, 3, mode), { first: 2, last: 2, previous: 1, next: 3 });
  assert.deepEqual(pageRange(1, 1, "double"), { first: 1, last: 1, previous: null, next: null });
  assert.deepEqual(pageRange(2, 5, "double"), { first: 1, last: 2, previous: null, next: 3 });
  assert.deepEqual(pageRange(3, 5, "double"), { first: 3, last: 4, previous: 1, next: 5 });
  assert.deepEqual(pageRange(4, 4, "double"), { first: 3, last: 4, previous: 1, next: null });
  assert.deepEqual(pageRange(5, 5, "double"), { first: 5, last: 5, previous: 3, next: null });
});
test("Search input is bounded and filter changes reset pagination", () => {
  const filters = parseFilters({
    page: "90000",
    rating: "erotica",
    source: "unknown",
    genres: "not-a-tag",
    q: " A & B ",
  });
  assert.equal(filters.page, 834);
  assert.equal(filters.rating, "");
  assert.deepEqual(filters.genres, []);
  assert.equal(browsePath(filters, { format: "Manga" }), "/browse?q=A+%26+B&format=Manga");
});
test("API pagination caps the last request, coalesces duplicates and backs off on 429", async (t) => {
  const seen: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    seen.push(new URL(url));
    if (seen.length === 2) return new Response("slow down", { status: 429 });
    return Response.json({ result: "ok", data: [], total: 0 });
  });
  const f = parseFilters({ page: "834", format: "Manhua", sort: "popular" });
  await Promise.all([mangaDex.catalog(f), mangaDex.catalog(f)]);
  await mangaDex.catalog(f);
  assert.equal(seen.length, 1);
  const qs = seen[0].searchParams;
  assert.equal(qs.get("limit"), "4");
  assert.equal(qs.get("offset"), "9996");
  assert.deepEqual(qs.getAll("originalLanguage[]"), ["zh", "zh-hk"]);
  assert.deepEqual(qs.getAll("contentRating[]"), ["safe", "suggestive"]);
  assert.deepEqual(qs.getAll("availableTranslatedLanguage[]"), ["en"]);
  assert.equal(qs.get("order[followedCount]"), "desc");
  await assert.rejects(get("chapter", {}), /429/);
  await assert.rejects(get("author", {}), /429/);
  assert.equal(seen.length, 2);
});
