import { connectionCode, fetchMangaDex } from "./transport";

export function isImageServer(url: URL) {
  return (
    url.protocol === "https:" &&
    !url.username && !url.password && !url.port && !url.search && !url.hash &&
    (url.hostname === "uploads.mangadex.org" ||
      /^(?:[a-z0-9-]+\.)+mangadex\.network$/.test(url.hostname))
  );
}

const types = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];

// Browsers and the CDN cache successful responses. Keep a bounded copy of
// small covers for other visitors hitting the same Node process.
type Cover = { bytes: ArrayBuffer; headers: Headers; expires: number };
const covers = new Map<string, Cover>();
let cachedBytes = 0;

function evict(src: string) {
  cachedBytes -= covers.get(src)!.bytes.byteLength;
  covers.delete(src);
}

export async function coverResponse(src: string) {
  const cached = covers.get(src);
  if (cached && cached.expires > Date.now())
    return new Response(cached.bytes, { headers: cached.headers });
  if (cached) evict(src);
  return imageResponse(src, "cover");
}

export async function imageResponse(src: string, kind: "cover" | "page") {
  const url = new URL(src);
  const fail = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (!isImageServer(url)) return fail(400);
  try {
    const response = await fetchMangaDex(url.href, types.join(", "), 25000);
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (response.status !== 200 || !response.body || !type || !types.includes(type)) {
      await response.body?.cancel();
      console.warn(`[MangaDex] ${kind} ${url.hostname} HTTP ${response.status} (${type})`);
      return fail(response.status === 404 ? 404 : 502);
    }
    const headers = new Headers({
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cache-Control": kind === "cover"
        ? "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400"
        : "public, max-age=300, s-maxage=300",
    });
    const size = Number(response.headers.get("content-length"));
    if (kind === "cover" && size > 0 && size <= 512 * 1024 && !response.headers.has("content-encoding")) {
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== size) return fail(502);
      if (covers.has(src)) evict(src);
      covers.set(src, { bytes, headers, expires: Date.now() + 3_600_000 });
      cachedBytes += size;
      while (cachedBytes > 16 * 1024 * 1024 || covers.size > 256) evict(covers.keys().next().value!);
      return new Response(bytes, { headers });
    }
    return new Response(response.body, { headers });
  } catch (error) {
    const reason = connectionCode(error) ?? (error instanceof Error ? error.name : "Failed");
    console.warn(`[MangaDex] ${kind} ${url.hostname}`, reason);
    return fail(502);
  }
}
