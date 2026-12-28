import { lookup } from "@/lib/sources";
import { imageResponse } from "@/lib/sources/mangadex/images";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET(
  request: Request,
  ctx: { params: Promise<{ source: string; id: string; chapter: string }> },
) {
  const { source, id, chapter } = await ctx.params;
  const query = new URL(request.url).searchParams;
  const page = query.get("page");
  if (query.size && (query.size !== 1 || !page || !/^[1-9]\d{0,4}$/.test(page)))
    return new Response(null, { status: 400, headers });
  try {
    const match = await lookup(source, id, chapter);
    if (!match || !(await match.adapter.feed(id)).chapters.some((c) => c.id === chapter && c.hosted))
      return Response.json({ error: "Unavailable chapter" }, { status: 404, headers });
    const urls = await match.adapter.pages(chapter);
    if (!urls.length)
      return Response.json({ error: "Unavailable chapter" }, { status: 404, headers });
    if (page) {
      const url = urls[Number(page) - 1];
      if (!url) return new Response(null, { status: 404, headers });
      return imageResponse(url, "page");
    }
    const pages = urls.map((_, i) => `/api/pages/${source}/${id}/${chapter}?page=${i + 1}`);
    return Response.json({ pages }, { headers });
  } catch (error) {
    console.error("[MangaDex] Chapter pages", error instanceof Error ? error.message : "Failed");
    return Response.json({ error: "Source unavailable" }, { status: 503, headers });
  }
}
