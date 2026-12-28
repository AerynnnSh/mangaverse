export const formats = ["Manga", "Manhwa", "Manhua"] as const;
export const ratings = ["safe", "suggestive"] as const;
export const sources = { mangadex: "MangaDex" } as const;
export type Source = keyof typeof sources;
export type Format = (typeof formats)[number];
export type Rating = (typeof ratings)[number];
export type Tag = { id: string; name: string };
export type TitleCard = {
  id: string;
  source: Source;
  title: string;
  cover: string | null;
  authors: string[];
  format: Format;
  year: number | null;
  rating: Rating;
  malId: string | null;
};
export type Title = TitleCard & {
  artists: string[];
  description: string | null;
  genres: Tag[];
  url: string;
};
export type Chapter = {
  id: string;
  titleId: string;
  number: string | null;
  volume: string | null;
  name: string | null;
  published: string;
  groups: string[];
  pages: number;
  external: string | null;
  hosted: boolean;
  url: string;
};
export type Update = { chapter: Chapter; title: TitleCard };
export type Feed = { chapters: Chapter[]; truncated: boolean };
export type Filters = {
  q: string;
  creator: string;
  format: Format | "";
  rating: Rating | "";
  source: Source | "";
  genres: string[];
  popular: boolean;
  page: number;
};
export type Catalog = { items: Title[]; total: number | null };
export type SourceAdapter = {
  validId(id: string): boolean;
  catalog(filters: Filters): Promise<Catalog>;
  genres(): Promise<Tag[]>;
  creators(name: string): Promise<Tag[]>;
  latest(): Promise<Update[]>;
  title(id: string): Promise<Title | null>;
  feed(id: string): Promise<Feed>;
  pages(chapterId: string): Promise<string[]>;
};
export const card = (t: Title): TitleCard => ({
  id: t.id,
  source: t.source,
  title: t.title,
  cover: t.cover,
  authors: t.authors,
  format: t.format,
  year: t.year,
  rating: t.rating,
  malId: t.malId,
});
export const titlePath = (t: TitleCard) => `/title/${t.source}/${t.id}`;
export const readerPath = (t: TitleCard, chapter: string) => `/read/${t.source}/${t.id}/${chapter}`;
export const chapterName = (c: Chapter) =>
  c.number != null ? `Ch. ${c.number}` : c.name || "Unnumbered chapter";
export const keyOf = (t: TitleCard) => t.source + ":" + t.id;
export function nearby(chapters: Chapter[], id: string) {
  const index = chapters.findIndex((c) => c.id === id);
  const current = chapters[index];
  function find(step: number) {
    if (!current) return;
    for (let i = index + step; i >= 0 && i < chapters.length; i += step) {
      const candidate = chapters[i];
      if (!candidate.hosted) continue;
      if (
        current.number !== null &&
        candidate.number === current.number &&
        candidate.volume === current.volume
      )
        continue;
      return candidate;
    }
  }
  return { current, prev: find(-1), next: find(1) };
}
