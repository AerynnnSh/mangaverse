import { uuid } from "@/lib/query";
import { imageResponse } from "@/lib/sources/mangadex/images";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ id: string; file: string }> },
) {
  const { id, file } = await ctx.params;
  const name = /^([\da-f-]+)\.(?:jpe?g|png|webp|gif|avif)\.512\.jpg$/i.exec(file);
  if (new URL(request.url).search || !uuid(id) || !name || !uuid(name[1]))
    return new Response(null, { status: 400 });
  return imageResponse(`https://uploads.mangadex.org/covers/${id}/${file}`, "cover");
}
