import { z } from "zod";
import { lookup } from "../sources";
import type { Title } from "../model";
import type { authorizedApi } from "./oauth";

const progress = z.object({
  num_chapters_read: z.number().int().nonnegative(),
  status: z.string().nullish(),
});
const details = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  alternative_titles: z.object({
    en: z.string().nullish(),
    ja: z.string().nullish(),
    synonyms: z.array(z.string()).nullish(),
  }).nullish(),
  start_date: z.string().nullish(),
  media_type: z.string(),
  num_chapters: z.number().int().nonnegative(),
  my_list_status: progress.nullish(),
});

function normalize(name: string) {
  return name.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
}

function matches(title: Title, manga: z.infer<typeof details>) {
  if (String(manga.id) !== title.malId || title.format.toLowerCase() !== manga.media_type) return false;
  if (title.year && manga.start_date && String(title.year) !== manga.start_date.slice(0, 4)) return false;
  const alt = manga.alternative_titles;
  const name = normalize(title.title);
  return !!name && name !== "unknown title" &&
    [manga.title, alt?.en, alt?.ja, ...(alt?.synonyms ?? [])].some(t => t && normalize(t) === name);
}

// Trust only the server's hosted English feed and explicit MangaDex MAL link.
// Never use the browser's title, MAL ID, chapter number or list status.
export async function syncChapter(
  id: string, chapter: string, api: ReturnType<typeof authorizedApi>,
) {
  const match = await lookup("mangadex", id, chapter);
  if (!match || match.title.id !== id) return "unmatched";
  const { title, adapter } = match;
  if (!title.malId || !/^[1-9]\d{0,9}$/.test(title.malId)) return "unmatched";
  const { chapters } = await adapter.feed(id);
  const release = chapters.find(c => c.id === chapter && c.titleId === id && c.hosted);
  if (!release?.number || !/^[1-9]\d{0,6}$/.test(release.number)) return "unmatched";
  if (chapters.some(c => c.number === release.number && c.volume && release.volume && c.volume !== release.volume))
    return "unmatched";
  if (!(await adapter.pages(chapter)).length) return "unmatched";

  const count = Number(release.number);
  const path = "manga/" + title.malId;
  const fields = "id,title,alternative_titles,media_type,start_date,num_chapters,my_list_status";
  const response = await api.call(path + "?fields=" + fields);
  if (response.status === 404) return "unmatched";
  if (!response.ok) throw new Error("MAL title unavailable");
  const data = details.safeParse(await response.json());
  if (!data.success || !matches(title, data.data)) return "unmatched";
  const { num_chapters: total, my_list_status: current } = data.data;
  if (total && count > total) return "unmatched";
  if (current && (current.status === "completed" || current.num_chapters_read >= count)) return "current";

  const body = new URLSearchParams({ num_chapters_read: String(count) });
  const updated = await api.call(path + "/my_list_status", body);
  if (!updated.ok || progress.parse(await updated.json()).num_chapters_read !== count)
    throw new Error("MAL progress not confirmed");
  return "synced";
}
