import { fetchMangaDex } from "./transport";

// Bounded metadata-only cache. Shared by server routes in one Node process.
type Entry = { expires: number; payload: unknown; size: number };
function init() {
  return {
    cache: new Map<string, Entry>(),
    bytes: 0,
    pending: new Map<string, Promise<unknown>>(),
    queue: Promise.resolve(),
    resume: 0,
    nextRequest: 0,
    nextHome: 0,
  };
}
const runtime = globalThis as typeof globalThis & { mvHttp?: ReturnType<typeof init> };
const state = (runtime.mvHttp ??= init());
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export class ApiError extends Error {
  constructor(public status: number) {
    super("MangaDex HTTP " + status);
  }
}
function reserve(home: boolean) {
  const turn = state.queue.then(async () => {
    const now = Date.now();
    const wait = Math.max(state.nextRequest, home ? state.nextHome : 0) - now;
    if (state.resume > now || wait > 5000) throw new ApiError(429);
    if (wait > 0) await sleep(wait);
    if (state.resume > Date.now()) throw new ApiError(429);
    state.nextRequest = Date.now() + 260;
    if (home) state.nextHome = Date.now() + 1550;
  });
  state.queue = turn.catch(() => {});
  return turn;
}
async function request(url: string, ttl: number, home: boolean) {
  for (let attempt = 0; attempt < 2; attempt++) {
    await reserve(home);
    const res = await fetchMangaDex(url, "application/json");
    if (res.status === 429 || res.status === 403) {
      state.resume = Math.max(
        Date.now() + (res.status === 403 ? 60_000 : 10_000),
        (Number(res.headers.get("x-ratelimit-retry-after")) || 0) * 1000,
        Date.now() + (Number(res.headers.get("retry-after")) || 0) * 1000,
      );
    }
    // A release can still be listed in the feed after its pages disappear.
    const missing = home && res.status === 404;
    if (!res.ok && !missing) {
      await res.body?.cancel();
      if (attempt === 0 && [502, 503, 504].includes(res.status)) {
        await sleep(450);
        continue;
      }
      throw new ApiError(res.status);
    }
    const raw = await res.text();
    const payload: unknown = missing ? null : JSON.parse(raw);
    const size = raw.length * 2;
    if (ttl && size < 6_000_000) {
      state.cache.set(url, { payload, expires: Date.now() + ttl * 1000, size });
      state.bytes += size;
      while (state.bytes > 32_000_000 || state.cache.size > 256) {
        const first = state.cache.keys().next().value!;
        state.bytes -= state.cache.get(first)!.size;
        state.cache.delete(first);
      }
    }
    return payload;
  }
  throw new ApiError(503);
}
type Params = Record<string, string | number | readonly string[] | undefined>;
export function get(path: string, params: Params, ttl = 90) {
  const url = new URL("https://api.mangadex.org/" + path);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    if (typeof value === "object") for (const v of value) url.searchParams.append(key + "[]", v);
    else url.searchParams.set(key, String(value));
  }
  const key = url.href;
  const cached = state.cache.get(key);
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.payload);
  if (cached) {
    state.bytes -= cached.size;
    state.cache.delete(key);
  }
  const active = state.pending.get(key);
  if (active) return active;
  if (state.pending.size >= 24) throw new ApiError(429);
  const call = request(key, ttl, path.startsWith("at-home/"))
    .catch((error) => {
      if (error.status !== 404)
        console.error(`[MangaDex] GET /${path}`, error.cause?.code ?? error.message);
      throw error;
    })
    .finally(() => state.pending.delete(key));
  state.pending.set(key, call);
  return call;
}
