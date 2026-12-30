import { notFound } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { lookup } from "@/lib/sources";
import { card, sources, type SourceAdapter, type TitleCard } from "@/lib/model";
import { Cover } from "@/components/cards";
import { MalTracker } from "@/components/mal-tracker";
import { ChapterList, ReadActions, Synopsis } from "@/components/chapters";
import { Failure } from "@/components/title-index";
import { browsePath, parseFilters } from "@/lib/query";

async function loadFeed(adapter: SourceAdapter, id: string) {
  let feed = await adapter.feed(id).catch(() => null);
  // Verify a lone reading option before offering "Start reading". Never fan out
  // across a whole feed or treat temporary network errors as missing chapters.
  let available = feed?.chapters.filter((c) => c.hosted).map((c) => c.id) ?? [];
  if (feed && available.length === 1) {
    const pages = await adapter.pages(available[0]).catch(() => null);
    if (pages?.length === 0) {
      feed = { ...feed, chapters: feed.chapters.map((c) => c.hosted ? { ...c, hosted: false } : c) };
      available = [];
    }
  }
  return { feed, available };
}

type ReleaseProps = { item: TitleCard; releases: ReturnType<typeof loadFeed> };

async function Actions({ item, releases }: ReleaseProps) {
  return <ReadActions title={item} available={(await releases).available} />;
}

async function Releases({ item, releases }: ReleaseProps) {
  const { feed } = await releases;
  return feed ? <ChapterList title={item} feed={feed} /> : <Failure />;
}

export default async function Details({ params }: { params: Promise<{ source: string; id: string }> }) {
  const { source, id } = await params;
  const match = await lookup(source, id);
  if (!match) notFound();
  const { title: t, adapter } = match;
  const item = card(t);
  const releases = loadFeed(adapter, id);
  return (
    <div className="wrap page">
      <Link className="text-link mb-7" prefetch={false} href="/browse">
        <ArrowLeft size={17} />
        Browse titles
      </Link>
      <div className="detail">
        <div className="detail-cover">
          <Cover item={item} eager large />
        </div>
        <div className="min-w-0">
          <p className="meta">
            {[t.format, t.year, t.rating, sources[t.source]].filter(Boolean).join("  ·  ")}
          </p>
          <h1>{t.title}</h1>
          <dl>
            {[
              ["Author", t.authors.join(", ")],
              ["Artist", t.artists.join(", ")],
            ].map(([role, name]) => (
              <div className="flex gap-4" key={role}>
                <dt>{role}</dt>
                <dd>{name || "Unknown"}</dd>
              </div>
            ))}
          </dl>
          {t.genres.length > 0 && (
            <div className="chips">
              {t.genres.map((g) => (
                <Link
                  key={g.id}
                  prefetch={false}
                  href={browsePath(parseFilters({}), { genres: [g.id] })}
                >
                  {g.name}
                </Link>
              ))}
            </div>
          )}
          <Synopsis text={t.description} />
          <Suspense fallback={<div className="skeleton h-12 w-48" />}>
            <Actions item={item} releases={releases} />
          </Suspense>
          <a href={t.url} target="_blank" rel="noreferrer" className="text-link text-sm mt-5">
            View on {sources[t.source]} <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
      <MalTracker key={t.id} id={t.id} title={t.title} />
      <section className="section">
        <div className="section-head">
          <h2>English chapters</h2>
        </div>
        <Suspense fallback={<div className="skeleton h-44" role="status" aria-label="Loading chapters" />}>
          <Releases item={item} releases={releases} />
        </Suspense>
      </section>
    </div>
  );
}
