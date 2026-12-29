"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Dices,
  Flame,
  Search,
  X,
} from "lucide-react";
import {
  formats,
  ratings,
  sources,
  titlePath,
  type Filters,
  type TitleCard,
  type Tag,
} from "@/lib/model";
import { browsePath, maxItems, pageSize } from "@/lib/query";
import { Cards } from "./cards";

type Props = {
  filters: Filters;
  genres: Tag[] | null;
  creators?: Tag[] | null;
  items: TitleCard[];
  total: number | null;
  home?: boolean;
  failed?: boolean;
};
function Select({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: [string, string][];
  change: (v: string) => void;
}) {
  return (
    <label className="select-box">
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        <option value="">{label}</option>
        {options.map(([val, name]) => (
          <option key={val} value={val}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  );
}
const mainGenres = ["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Romance", "Slice of Life"];
export function TitleIndex({ filters: f, genres, creators, items, total, home, failed }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [showAll, expand] = useState(false);
  const [showNames, expandNames] = useState(false);
  const [query, setQuery] = useState(f.q);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setQuery(f.q);
    if (location.hash === "#title-search") input.current?.focus();
  }, [f.q, home]);
  const go = (patch: Partial<Filters>) => {
    const term = query.trim();
    start(() =>
      router.push(browsePath(f, { q: term, ...(term !== f.q ? { creator: "" } : {}), ...patch })),
    );
  };
  const hits = total === null ? null : Math.ceil(Math.min(total, maxItems) / pageSize);
  const visibleGenres = genres?.filter(
    (g) => showAll || mainGenres.includes(g.name) || f.genres.includes(g.id),
  );
  const H = home ? "h2" : "h1";
  const selected = creators?.find((c) => c.id === f.creator);
  return (
    <section className="title-index" aria-busy={pending}>
      <div className="section-head">
        <H>Title index</H>
        {items.length > 0 && (
          <button
            className="text-link"
            title="Open a random title from these results"
            onClick={() => router.push(titlePath(items[Math.floor(Math.random() * items.length)]))}
          >
            <Dices size={19} />
            Surprise me
          </button>
        )}
      </div>
      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          go({ creator: "", popular: false });
        }}
      >
        <div className="search-box">
          <Search size={18} />
          <input
            ref={input}
            type="search"
            placeholder="Title or creator"
            id="title-search"
            maxLength={120}
            aria-label="Title or creator"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button aria-label="Search" type="submit">
            <ArrowRight size={18} />
          </button>
        </div>
        <Select
          label="All formats"
          options={formats.map((v) => [v, v])}
          value={f.format}
          change={(v) => go({ format: v as Filters["format"] })}
        />
        <Select
          label="All ratings"
          options={ratings.map((v) => [v, v[0].toUpperCase() + v.slice(1)])}
          value={f.rating}
          change={(v) => go({ rating: v as Filters["rating"] })}
        />
        <Select
          label="All sources"
          options={Object.entries(sources)}
          value={f.source}
          change={(v) => go({ source: v as Filters["source"] })}
        />
        <button
          className="picks"
          aria-pressed={f.popular}
          type="button"
          onClick={() => go({ popular: home || !f.popular })}
        >
          <Flame size={17} />
          Popular picks
        </button>
      </form>
      <div className="chips">
        {visibleGenres?.map((g) => {
          const selected = f.genres.includes(g.id);
          return (
            <button
              key={g.id}
              aria-pressed={selected}
              onClick={() =>
                go({ genres: selected ? f.genres.filter((id) => id !== g.id) : [...f.genres, g.id] })
              }
            >
              {g.name}
              {selected && <X size={13} />}
            </button>
          );
        })}
        {genres && genres.length > mainGenres.length && (
          <button className="more" onClick={() => expand(!showAll)} aria-expanded={showAll}>
            {showAll ? "Fewer genres" : "More genres"}
            {showAll ? <ArrowUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
        {!genres && <span className="muted text-sm">Genres unavailable right now.</span>}
        {f.q || f.genres.length || f.format || f.rating || f.source || f.creator ? (
          <Link className="text-link" prefetch={false} href="/browse" onClick={() => setQuery("")}>
            Reset
          </Link>
        ) : null}
      </div>
      {f.q && !f.creator && creators && creators.length > 0 && (
        <div className="matches">
          <strong>Matching creators</strong>
          {creators.slice(0, showNames ? creators.length : 4).map((c) => (
            <button key={c.id} onClick={() => go({ q: f.q, creator: c.id })}>
              {c.name} ↗
            </button>
          ))}
          {creators.length > 4 && (
            <button onClick={() => expandNames(!showNames)}>{showNames ? "Less" : "More"}</button>
          )}
        </div>
      )}
      {f.q && creators === null && (
        <p className="muted text-sm">Creator search unavailable right now.</p>
      )}
      {f.creator && (
        <div className="matches">
          <strong>Creator</strong>
          <button onClick={() => go({ creator: "" })}>{selected?.name || "Selected creator"} ×</button>
        </div>
      )}
      <div className="results-bar">
        {home && <h2>Popular</h2>}
        {total !== null && (
          <span>
            {total.toLocaleString("en-US")} {total === 1 ? "title" : "titles"}
          </span>
        )}
        {!home && total === null && !failed && <span>{items.length} on this page</span>}
        {home && (
          <Link className="text-link ml-auto" href={browsePath(f)} prefetch={false}>
            View all <ArrowRight size={17} />
          </Link>
        )}
        {pending && <span className="skeleton h-3 w-14" role="status" aria-label="Updating titles" />}
      </div>
      {failed ? (
        <Failure />
      ) : items.length ? (
        <Cards items={home ? items.slice(0, 4) : items} aboveFold={!home} />
      ) : (
        <p className="notice">No titles found. Try a different search or clear a filter.</p>
      )}
      {!home && !failed && (
        <div className="pagination">
          {f.page > 1 && (
            <Link
              className="icon-button"
              aria-label="Previous page"
              href={browsePath(f, { page: f.page - 1 })}
              prefetch={false}
            >
              <ChevronLeft size={18} />
            </Link>
          )}
          {(f.page > 1 || (hits ?? 0) > 1) && (
            <span>
              Page {f.page}
              {hits && hits >= f.page ? " of " + hits : ""}
            </span>
          )}
          {(hits !== null ? f.page < hits : f.page * pageSize < maxItems && items.length > 0) && (
            <Link
              className="icon-button"
              aria-label="Next page"
              href={browsePath(f, { page: f.page + 1 })}
              prefetch={false}
            >
              <ChevronRight size={18} />
            </Link>
          )}
        </div>
      )}
      {!home && total !== null && total > maxItems && (
        <p className="muted text-sm text-center">
          MangaDex allows paging through the first 10,000 results. Narrow your filters to see more.
        </p>
      )}
    </section>
  );
}
export function Failure() {
  return (
    <div className="notice">
      MangaDex couldn’t load this section.{" "}
      <button className="underline" onClick={() => location.reload()}>
        Try again
      </button>
    </div>
  );
}
