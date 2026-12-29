import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Bookmark, BookOpen, Star } from "lucide-react";
import { card, chapterName, readerPath, titlePath, type Title, type TitleCard } from "@/lib/model";
import { parseFilters } from "@/lib/query";
import { sourceFor } from "@/lib/sources";
import { ContinueReading, Cover } from "@/components/cards";
import { Failure, TitleIndex } from "@/components/title-index";

export const dynamic = "force-dynamic";
function Rails({ items }: { items: TitleCard[] }) {
  return (
    <div className="rails" aria-hidden="true">
      {["left", "right"].map((side, i) => (
        <div className={side} key={side}>
          {Array.from({ length: 12 }, (_, j) => {
            const t = items[(j * 5 + i * 4) % items.length];
            return (
              t && (
                <div key={j}>
                  <Cover item={t} decor />
                </div>
              )
            );
          })}
        </div>
      ))}
    </div>
  );
}
function Hero({ items }: { items?: TitleCard[] }) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <h1>
          Your next <br />
          <span>
            chapter
            <svg viewBox="0 0 300 22" preserveAspectRatio="none" aria-hidden="true">
              <path fill="var(--accent)" d="M1 14 Q96 -7 294 7 Q306 10 292 15 Q145 5 7 22 Q0 24 1 14Z" />
            </svg>
          </span>{" "}
          <br />
          starts here.
        </h1>
        <p>Explore manga, manhwa, and manhua in English.</p>
        <div className="flex flex-wrap gap-3">
          <Link className="btn" href="/browse" prefetch={false}>
            Browse titles <ArrowRight size={18} />
          </Link>
          <Link className="btn outline-btn" href="/library">
            <Bookmark size={17} />
            My library
          </Link>
        </div>
      </div>
      <div className="showcase">
        <div className="sunburst" aria-hidden="true" />
        <svg className="swoosh" viewBox="0 0 580 456" aria-hidden="true">
          <path
            d="M32 79l-17 -9m32 -8L28 38m38 17 -4 -19M513 394l23 15m-12 -34 26 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            fill="currentColor"
            d="M472 5q4 30 29 31-25 4-29 32-3-28-30-32 27-3 30-31M39 350q4 24 23 26-19 3-23 26-4-23-24-26 20-3 24-26"
          />
          <path fill="var(--accent)" d="M509 40q2 16 16 17-14 2-16 18-2-16-16-18 14-1 16-17" />
        </svg>
        {!items && [0, 1, 2].map((i) => <i className="panel skeleton" aria-hidden key={i} />)}
        {items?.slice(0, 3).map((t) => (
          <Link
            className="panel"
            key={t.id}
            href={titlePath(t)}
            prefetch={false}
            aria-label={t.title}
            title={t.title}
          >
            <Cover item={t} eager large />
          </Link>
        ))}
        {items?.length === 0 && (
          <div className="fallback-art">
            <BookOpen size={64} />
            <span>Covers unavailable</span>
          </div>
        )}
      </div>
    </section>
  );
}
function Featured({ item }: { item: Title }) {
  return (
    <section className="featured">
      <Link className="feature-cover" aria-label={item.title} href={titlePath(item)} prefetch={false}>
        <Cover item={card(item)} eager />
      </Link>
      <div className="min-w-0">
        <p className="eyebrow flex gap-2 items-center">
          <Star size={15} fill="currentColor" />
          Featured
        </p>
        <h2 className="line-clamp-2">{item.title}</h2>
        <p className="feature-text line-clamp-2">
          {item.description || item.authors.join(", ") || "English synopsis unavailable."}
        </p>
      </div>
      <Link className="btn" href={titlePath(item)} prefetch={false}>
        Title details <ArrowUpRight size={17} />
      </Link>
    </section>
  );
}
async function Latest() {
  const updates = await sourceFor()!
    .latest()
    .catch(() => null);
  return (
    <section className="section">
      <div className="section-head">
        <h2>Latest Updates</h2>
      </div>
      {!updates ? (
        <Failure />
      ) : !updates.length ? (
        <p className="notice">No hosted English chapters found.</p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-x-12">
          {updates.map(({ title: t, chapter: c }) => (
            <article key={c.id} className="row-item">
              <Link href={titlePath(t)} prefetch={false} className="shrink-0" aria-label={t.title}>
                <Cover item={t} />
              </Link>
              <div className="min-w-0 grow">
                <h3 className="line-clamp-2">
                  <Link href={titlePath(t)} prefetch={false}>
                    {t.title}
                  </Link>
                </h3>
                <Link className="text-link text-sm" prefetch={false} href={readerPath(t, c.id)}>
                  {chapterName(c)} <ArrowUpRight size={14} />
                </Link>
                <time className="muted text-xs ml-3" dateTime={c.published}>
                  {new Date(c.published).toLocaleString("en-GB", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "UTC",
                  })}{" "}
                  UTC
                </time>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
export default function Home() {
  return (
    <Suspense fallback={<div className="wrap"><Hero /><div className="skeleton h-40" /></div>}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const filters = parseFilters({ sort: "popular" });
  const source = sourceFor()!;
  const [catalog, genres] = await Promise.all([
    source.catalog(filters).catch(() => null),
    source.genres().catch(() => null),
  ]);
  const items = catalog?.items ?? [];
  const withArt = items.filter((t) => t.cover);
  const covers = withArt.map(card);
  const triptych = [covers[4], covers[0], covers[5], ...covers]
    .filter((t, i, a) => t && a.indexOf(t) === i)
    .slice(0, 3);
  const pick = withArt.find((t) => !triptych.some((c) => c.id === t.id) && t.description) || items[0];
  return (
    <div className="home">
      {covers.length > 0 && <Rails items={covers} />}
      <div className="wrap relative">
        <Hero items={triptych} />
        {pick && <Featured item={pick} />}
        <ContinueReading />
        <div className="section">
          <TitleIndex
            filters={filters}
            genres={genres}
            items={items.map(card)}
            total={catalog?.total ?? null}
            home
            failed={!catalog}
          />
        </div>
        <Suspense fallback={<div role="status" aria-label="Loading updates" className="skeleton mt-10 h-32" />}>
          <Latest />
        </Suspense>
      </div>
    </div>
  );
}
