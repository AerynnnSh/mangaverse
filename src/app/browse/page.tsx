import { TitleIndex } from "@/components/title-index";
import { card } from "@/lib/model";
import { sourceFor } from "@/lib/sources";
import { parseFilters, type Query } from "@/lib/query";

export const metadata = { title: "Browse" };
export default async function Browse({ searchParams }: { searchParams: Promise<Query> }) {
  const filters = parseFilters(await searchParams);
  const source = sourceFor(filters.source)!;
  const [catalog, genres, creators] = await Promise.all([
    source.catalog(filters).catch(() => null),
    source.genres().catch(() => null),
    filters.q ? source.creators(filters.q).catch(() => null) : [],
  ]);
  return (
    <div className="wrap page">
      <TitleIndex
        filters={filters}
        genres={genres}
        creators={creators}
        items={catalog?.items.map(card) ?? []}
        total={catalog?.total ?? null}
        failed={!catalog}
      />
    </div>
  );
}
