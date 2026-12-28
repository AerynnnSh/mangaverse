import { z } from "zod";
import { ratings, type Chapter, type Format, type Title } from "../../model";
import { isImageServer } from "./images";

const localized = z.record(z.string(), z.string());
const relation = z.object({
  id: z.string(),
  type: z.string(),
  attributes: z.object({ name: z.string().nullish(), fileName: z.string().nullish() }).nullish(),
});
const tag = z.object({ id: z.string(), attributes: z.object({ name: localized, group: z.string() }) });
export const tagsResponse = z.object({ result: z.literal("ok"), data: z.array(tag) });
export const creatorsResponse = z.object({
  result: z.literal("ok"),
  data: z.array(z.object({ id: z.string(), attributes: z.object({ name: z.string() }) })),
});
const manga = z.object({
  id: z.string(),
  type: z.literal("manga"),
  relationships: z.array(relation),
  attributes: z.object({
    title: localized,
    altTitles: z.array(localized),
    description: localized.nullish(),
    contentRating: z.string(),
    originalLanguage: z.string(),
    year: z.number().nullish(),
    tags: z.array(tag),
    links: z.object({ mal: z.string().nullish() }).nullish(),
  }),
});
export const titleResponse = z.object({ result: z.literal("ok"), data: manga });
export const titlesResponse = z.object({
  result: z.literal("ok"),
  data: z.array(manga),
  total: z.number().int().nonnegative(),
});
export const chaptersResponse = z.object({
  result: z.literal("ok"),
  total: z.number().int().nonnegative(),
  data: z.array(
    z.object({
      id: z.string(),
      type: z.literal("chapter"),
      relationships: z.array(relation),
      attributes: z.object({
        translatedLanguage: z.string(),
        externalUrl: z.string().nullable(),
        pages: z.number(),
        isUnavailable: z.boolean().optional(),
        publishAt: z.string(),
        readableAt: z.string(),
        title: z.string().nullable(),
        volume: z.string().nullable(),
        chapter: z.string().nullable(),
      }),
    }),
  ),
});
export const languages = { Manga: ["ja"], Manhwa: ["ko"], Manhua: ["zh", "zh-hk"] };
export const allLanguages = Object.values(languages).flat();
const formatsByLanguage = new Map(
  Object.entries(languages).flatMap(([key, values]) =>
    values.map((language) => [language, key as Format] as const),
  ),
);
function names(relationships: z.infer<typeof relation>[], type: string) {
  return [
    ...new Set(
      relationships.flatMap((r) => (r.type === type && r.attributes?.name ? [r.attributes.name] : [])),
    ),
  ];
}
function description(text?: string) {
  return (
    text
      ?.replace(/!?\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\*\*|__|~~/g, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim() || null
  );
}
export function decodeTitle(m: z.infer<typeof manga>): Title | null {
  const a = m.attributes;
  const format = formatsByLanguage.get(a.originalLanguage);
  const rating = ratings.find((r) => r === a.contentRating);
  if (!format || !rating) return null;
  const title =
    a.title.en || a.altTitles.find((t) => t.en)?.en || Object.values(a.title)[0] || "Unknown title";
  const file = m.relationships.find((r) => r.type === "cover_art")?.attributes?.fileName;
  return {
    id: m.id,
    title,
    format,
    rating,
    source: "mangadex",
    year: a.year ?? null,
    malId: a.links?.mal && /^\d+$/.test(a.links.mal) ? a.links.mal : null,
    authors: names(m.relationships, "author"),
    artists: names(m.relationships, "artist"),
    description: description(a.description?.en),
    url: "https://mangadex.org/title/" + m.id,
    genres: a.tags.flatMap((t) =>
      t.attributes.group === "genre" && t.attributes.name.en
        ? [{ id: t.id, name: t.attributes.name.en }]
        : [],
    ),
    cover: file ? `/api/cover/${m.id}/${encodeURIComponent(file)}.512.jpg` : null,
  };
}
function safeLink(value: string | null) {
  if (value) {
    try {
      const url = new URL(value);
      if (["http:", "https:"].includes(url.protocol)) return url.href;
    } catch {}
  }
  return null;
}
export function decodeChapters(response: unknown, now = Date.now()) {
  const { data, total } = chaptersResponse.parse(response);
  const chapters: Chapter[] = [];
  for (const c of data) {
    const a = c.attributes;
    const titleId = c.relationships.find((r) => r.type === "manga")?.id;
    if (!titleId || a.translatedLanguage !== "en" || !(Date.parse(a.publishAt) <= now)) continue;
    chapters.push({
      id: c.id,
      titleId,
      volume: a.volume,
      number: a.chapter,
      name: a.title,
      published: a.publishAt,
      groups: names(c.relationships, "scanlation_group"),
      pages: a.pages,
      external: safeLink(a.externalUrl),
      hosted:
        a.externalUrl === null && a.pages > 0 && !a.isUnavailable && Date.parse(a.readableAt) <= now,
      url: "https://mangadex.org/chapter/" + c.id,
    });
  }
  return { total, length: data.length, chapters };
}
export function recent(chapters: Chapter[]) {
  return chapters
    .filter((c) => c.hosted)
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
}
export function decodePages(raw: unknown) {
  const { baseUrl, chapter } = z
    .object({
      result: z.literal("ok"),
      baseUrl: z.string().url(),
      chapter: z.object({ hash: z.string().min(1), data: z.array(z.string().min(1)).min(1) }),
    })
    .parse(raw);
  if (!isImageServer(new URL(baseUrl))) throw new Error("Invalid image server");
  return chapter.data.map(
    (file) =>
      `${baseUrl.replace(/\/$/, "")}/data/${encodeURIComponent(chapter.hash)}/${encodeURIComponent(file)}`,
  );
}
