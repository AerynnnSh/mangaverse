import { card, ratings, type Chapter, type SourceAdapter, type Title } from "../../model";
import { maxItems, pageSize, uuid } from "../../query";
import { ApiError, get } from "./http";
import {
  allLanguages,
  creatorsResponse,
  decodeChapters,
  decodePages,
  decodeTitle,
  languages,
  recent,
  tagsResponse,
  titleResponse,
  titlesResponse,
} from "./decode";

const includes = ["cover_art", "author", "artist"];
const chapterParams = {
  translatedLanguage: ["en"],
  contentRating: ratings,
  includeFutureUpdates: 0,
  includeFuturePublishAt: 0,
};
const present = (t: Title | null): t is Title => !!t;
export const mangaDex: SourceAdapter = {
  validId: uuid,
  async catalog(filters) {
    const { q, creator, popular, page, genres, rating, format } = filters;
    const offset = (page - 1) * pageSize;
    const order = popular ? "followedCount" : q && !creator ? "relevance" : "latestUploadedChapter";
    const result = titlesResponse.parse(
      await get("manga", {
        limit: Math.min(pageSize, maxItems - offset),
        offset,
        availableTranslatedLanguage: ["en"],
        contentRating: rating ? [rating] : ratings,
        originalLanguage: format ? languages[format] : allLanguages,
        includes,
        title: !creator && q ? q : undefined,
        authorOrArtist: creator || undefined,
        includedTags: genres,
        includedTagsMode: genres.length ? "AND" : undefined,
        [`order[${order}]`]: "desc",
      }),
    );
    const items = result.data.map(decodeTitle).filter(present);
    return { items, total: items.length === result.data.length ? result.total : null };
  },
  async genres() {
    return tagsResponse
      .parse(await get("manga/tag", {}, 3600))
      .data.flatMap((t) =>
        t.attributes.group === "genre" && t.attributes.name.en
          ? [{ id: t.id, name: t.attributes.name.en }]
          : [],
      )
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
  },
  async creators(name) {
    return creatorsResponse
      .parse(await get("author", { name, limit: 100 }))
      .data.map((c) => ({ id: c.id, name: c.attributes.name }))
      .sort((a, b) => a.name.length - b.name.length);
  },
  async latest() {
    const response = await get(
      "chapter",
      {
        limit: 16,
        ...chapterParams,
        originalLanguage: allLanguages,
        includeExternalUrl: 0,
        includeEmptyPages: 0,
        includeUnavailable: 0,
        "order[publishAt]": "desc",
      },
      45,
    );
    const chapters = recent(decodeChapters(response).chapters);
    const ids = [...new Set(chapters.map((c) => c.titleId))];
    if (!ids.length) return [];
    const data = titlesResponse.parse(
      await get("manga", { ids, limit: ids.length, contentRating: ratings, includes }, 60),
    );
    const titles = new Map(
      data.data
        .map(decodeTitle)
        .filter(present)
        .map((t) => [t.id, card(t)]),
    );
    return chapters
      .flatMap((chapter) => {
        const title = titles.get(chapter.titleId);
        return title ? [{ title, chapter }] : [];
      })
      .slice(0, 8);
  },
  async title(id) {
    try {
      return decodeTitle(titleResponse.parse(await get("manga/" + id, { includes })).data);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },
  async feed(id) {
    const chapters = new Map<string, Chapter>();
    let offset = 0,
      total = 0;
    do {
      const response = await get(`manga/${id}/feed`, {
        limit: Math.min(500, maxItems - offset),
        offset,
        ...chapterParams,
        includeUnavailable: 1,
        "order[volume]": "asc",
        "order[chapter]": "asc",
        includes: ["scanlation_group"],
      });
      const batch = decodeChapters(response);
      total = batch.total;
      for (const c of batch.chapters) if (c.titleId === id) chapters.set(c.id, c);
      if (!batch.length) break;
      offset += batch.length;
    } while (offset < Math.min(maxItems, total));
    return { chapters: [...chapters.values()], truncated: offset < total };
  },
  async pages(chapterId) {
    // The manifest is valid for 15 minutes. Reuse it across page requests.
    const manifest = await get("at-home/server/" + chapterId, { forcePort443: "true" }, 300);
    return manifest === null ? [] : decodePages(manifest);
  },
};
