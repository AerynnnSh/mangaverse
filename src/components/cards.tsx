"use client";

import Link from "next/link";
import { ArrowUpRight, Bookmark, BookmarkCheck, BookOpen, History } from "lucide-react";
import { useCallback, useState } from "react";
import { keyOf, readerPath, sources, titlePath, type TitleCard } from "@/lib/model";
import { toggleBookmark, uniqueTitles, type Progress } from "@/lib/library/store";
import { usePrefs } from "./preferences";

export function Cover({
  item,
  eager = false,
  large = false,
  decor = false,
}: {
  item: TitleCard;
  eager?: boolean;
  large?: boolean;
  decor?: boolean;
}) {
  const [failed, setFailed] = useState("");
  const [loaded, setLoaded] = useState("");
  // Stored bookmarks from Phase 1 also carry the original MangaDex cover URL.
  const original = item.cover?.replace(/^https:\/\/uploads\.mangadex\.org\/covers\//, "/api/cover/");
  const cover = large ? original : original?.replace(/\.512\.jpg$/, ".256.jpg");
  const available = cover?.startsWith("/api/cover/") && failed !== cover;
  const shown = available && loaded === cover;
  // A cached image can finish before React attaches the load/error handlers.
  const checkCover = useCallback((img: HTMLImageElement | null) => {
    if (!cover || !img?.complete) return;
    if (img.naturalWidth) setLoaded(cover);
    else setFailed(cover);
  }, [cover]);
  const variant = item.id.charCodeAt(0) % 3;
  return (
    <span className={"cover jacket design-" + variant}>
      {!available && (
        <span className="type-cover" aria-hidden={decor}>
          <span className="stamp">
            {item.format}
            {item.year ? " / " + item.year : ""}
          </span>
          <strong>{item.title}</strong>
          <span className="art-state">Cover unavailable</span>
        </span>
      )}
      {available && (
        <img
          ref={checkCover}
          className={shown ? "visible" : "cover-pending"}
          src={cover}
          alt={decor ? "" : item.title}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : decor ? "low" : "auto"}
          decoding="async"
          onLoad={(e) => checkCover(e.currentTarget)}
          onError={(e) => checkCover(e.currentTarget)}
        />
      )}
    </span>
  );
}
export function BookmarkButton({ item, full }: { item: TitleCard; full?: boolean }) {
  const { library, ready, change } = usePrefs();
  const added = library.bookmarks.some((t) => keyOf(t) === keyOf(item));
  const label = added ? "Remove bookmark" : "Bookmark";
  return (
    <button
      aria-label={label + " · " + item.title}
      aria-pressed={added}
      disabled={!ready}
      className={full ? "btn outline-btn" : "icon-button bookmark"}
      title={label}
      onClick={() => change((l) => toggleBookmark(l, item))}
    >
      {added ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
      {full && (added ? "Bookmarked" : "Bookmark")}
    </button>
  );
}
export function Cards({ items, aboveFold = true }: { items: TitleCard[]; aboveFold?: boolean }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 cards">
      {items.map((t, i) => (
        <article className="min-w-0 flex flex-col" key={keyOf(t)}>
          <div className="relative">
            <Link className="poster" prefetch={false} href={titlePath(t)} aria-label={t.title}>
              <Cover item={t} eager={aboveFold && i < 4} />
            </Link>
            <BookmarkButton item={t} />
          </div>
          <p className="meta">{[t.format, t.year, sources[t.source]].filter(Boolean).join("  ·  ")}</p>
          <h3 className="card-name">
            <Link prefetch={false} href={titlePath(t)}>
              {t.title}
            </Link>
          </h3>
          <p className="muted text-sm truncate mb-4" title={t.authors.join(", ")}>
            {t.authors.join(", ") || "Unknown author"}
          </p>
          <Link
            prefetch={false}
            href={titlePath(t)}
            className="details mt-auto self-start"
            aria-label={"Details · " + t.title}
          >
            Details <ArrowUpRight size={15} />
          </Link>
        </article>
      ))}
    </div>
  );
}
export function HistoryList({ items }: { items: Progress[] }) {
  return (
    <div className="grid sm:grid-cols-2 gap-x-10">
      {items.map((p) => (
        <Link
          prefetch={false}
          className="row-item"
          key={keyOf(p.title) + p.chapter}
          href={readerPath(p.title, p.chapter)}
        >
          <Cover item={p.title} />
          <div className="min-w-0 grow">
            <h3 className="line-clamp-2">{p.title.title}</h3>
            <p className="muted text-sm truncate">
              {p.label} · Page {p.page} of {p.total}
            </p>
            <progress value={p.page} max={p.total} aria-label="Chapter progress" />
          </div>
          <BookOpen size={19} className="shrink-0" />
        </Link>
      ))}
    </div>
  );
}
export function ContinueReading() {
  const { library, ready } = usePrefs();
  if (!ready || !library.history.length) return null;
  return (
    <section className="section">
      <div className="section-head">
        <h2>Continue Reading</h2>
        <Link href="/library?tab=history" className="text-link">
          <History size={17} />
          History
        </Link>
      </div>
      <HistoryList items={uniqueTitles(library.history).slice(0, 4)} />
    </section>
  );
}
