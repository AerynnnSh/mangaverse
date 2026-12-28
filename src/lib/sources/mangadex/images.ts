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
    return new Response(response.body, {
      headers: {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Cache-Control": kind === "cover"
          ? "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400"
          : "public, max-age=300, s-maxage=300",
      },
    });
  } catch (error) {
    const reason = connectionCode(error) ?? (error instanceof Error ? error.name : "Failed");
    console.warn(`[MangaDex] ${kind} ${url.hostname}`, reason);
    return fail(502);
  }
}
