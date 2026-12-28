import { formats, ratings, sources, type Filters } from "./model";

export const pageSize = 12;
export const maxItems = 10_000;
export type Query = Record<string, string | string[] | undefined>;
export const uuid = (s: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(s);

export function parseFilters(query: Query): Filters {
  const param = (k: string) => {
    const v = query[k];
    return typeof v === "string" ? v.trim() : "";
  };
  return {
    q: param("q").slice(0, 120),
    creator: uuid(param("creator")) ? param("creator") : "",
    source: Object.hasOwn(sources, param("source")) ? (param("source") as Filters["source"]) : "",
    format: formats.find((f) => f === param("format")) || "",
    rating: ratings.find((r) => r === param("rating")) || "",
    genres: [...new Set(param("genres").split(",").filter(uuid))].sort().slice(0, 32),
    popular: param("sort") === "popular",
    page: Math.min(Math.ceil(maxItems / pageSize), Math.max(1, Math.floor(Number(param("page"))) || 1)),
  };
}
export function browsePath(f: Filters, patch: Partial<Filters> = {}) {
  const next = { ...f, page: 1, ...patch };
  const params = new URLSearchParams();
  for (const k of ["q", "creator", "format", "rating", "source"] as const)
    if (next[k]) params.set(k, next[k]);
  if (next.genres.length) params.set("genres", next.genres.join(","));
  if (next.popular) params.set("sort", "popular");
  if (next.page > 1) params.set("page", String(next.page));
  return "/browse" + (params.size ? "?" + params : "");
}
