"use client";

import Link from "next/link";
import { useEffect, useState, useRef, useCallback, useLayoutEffect } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GalleryVertical,
  BookOpen,
  ImageOff,
} from "lucide-react";
import {
  chapterName,
  keyOf,
  readerPath,
  sources,
  titlePath,
  type Chapter,
  type TitleCard,
} from "@/lib/model";
import { updateProgress } from "@/lib/library/store";
import { usePrefs } from "./preferences";

type Props = { title: TitleCard; current: Chapter; prev?: string; next?: string };
function ChapterLinks({ title, prev, next }: Props) {
  return (
    <nav className="chapter-links" aria-label="Chapters">
      {prev && (
        <Link prefetch={false} className="text-link" href={readerPath(title, prev)}>
          <ChevronLeft size={16} />
          Previous chapter
        </Link>
      )}
      {next && (
        <Link prefetch={false} className="text-link" href={readerPath(title, next)}>
          Next chapter
          <ChevronRight size={16} />
        </Link>
      )}
    </nav>
  );
}
export function Reader(props: Props) {
  const { title, current: c } = props;
  const { ready, library } = usePrefs();
  const [pages, setPages] = useState<string[]>([]);
  const [error, setError] = useState<"missing" | "temporary" | null>(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`/api/pages/${title.source}/${title.id}/${c.id}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 404) {
          if (!controller.signal.aborted) setError("missing");
          return;
        }
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!data.pages?.length) throw Error();
        if (!controller.signal.aborted) setPages(data.pages);
      } catch {
        if (!controller.signal.aborted) setError("temporary");
      }
    };
    void load();
    return () => controller.abort();
  }, [title.source, title.id, c.id, attempt]);
  const saved = library.history.find((p) => p.chapter === c.id && keyOf(p.title) === keyOf(title));
  return (
    <div className="reader">
      <div className="reader-info">
        <Link className="text-link" href={titlePath(title)} prefetch={false}>
          <ArrowLeft size={18} />
          {title.title}
        </Link>
        <h1>
          {c.volume && "Vol. " + c.volume + " · "}
          {chapterName(c)}
          {c.name && c.number ? " — " + c.name : ""}
        </h1>
        <p className="muted text-sm">
          Translation by {c.groups.join(", ") || "unknown group"} ·{" "}
          <a href={c.url} target="_blank" rel="noreferrer" className="text-link">
            Open on {sources[title.source]}
            <ArrowUpRight size={14} />
          </a>
        </p>
        <ChapterLinks {...props} />
      </div>
      {error === "missing" ? (
        <p className="notice">
          Chapter unavailable.{" "}
          <Link className="underline" href={titlePath(title)} prefetch={false}>
            Title details
          </Link>
        </p>
      ) : error ? (
        <div className="notice">
          Couldn’t load chapter pages.{" "}
          <button
            className="underline"
            onClick={() => {
              setError(null);
              retry((a) => a + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : ready && pages.length ? (
        <Pages
          {...props}
          pages={pages}
          start={Math.min(saved?.page ?? 1, pages.length)}
          refresh={() => {
            setPages([]);
            retry((a) => a + 1);
          }}
        />
      ) : (
        <p className="notice" role="status">
          Loading pages…
        </p>
      )}
    </div>
  );
}
function Pages({
  title,
  current,
  prev,
  next,
  pages,
  start,
  refresh,
}: Props & { pages: string[]; start: number; refresh: () => void }) {
  const { mode, setMode, change } = usePrefs();
  const scroll = mode === "scroll";
  const [page, setPage] = useState(start);
  const [states, setStates] = useState<Record<number, "loaded" | "failed">>({});
  const bar = useRef<HTMLDivElement>(null);
  const index = useRef(page);
  const stack = useRef<HTMLDivElement>(null);
  const position = useCallback((n: number) => {
    const target = stack.current?.querySelector<HTMLElement>(`[data-page="${n}"]`);
    if (target && bar.current) {
      const top = window.scrollY + target.getBoundingClientRect().top - bar.current.offsetHeight;
      window.scrollTo({ top, behavior: "instant" });
    }
  }, []);
  const jump = useCallback(
    (n: number) => {
      if (n < 1 || n > pages.length) return;
      index.current = n;
      setPage(n);
      if (scroll) position(n);
      else bar.current?.scrollIntoView({ block: "start" });
    },
    [scroll, pages.length, position],
  );
  useLayoutEffect(() => {
    if (index.current > 1) position(index.current);
    else window.scrollTo(0, 0);
    if (!scroll) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!stack.current) return;
        const mark = (bar.current?.offsetHeight ?? 0) + window.innerHeight * 0.25;
        let n = 1;
        for (const node of stack.current.children) {
          if (node.getBoundingClientRect().top > mark) break;
          n = Number((node as HTMLElement).dataset.page);
        }
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2)
          n = pages.length;
        index.current = n;
        setPage(n);
      });
    };
    // A width change scales every preceding sheet. Restore the current page
    // before the next scroll measurement can overwrite the saved position.
    let width = window.innerWidth;
    const resize = () => {
      if (width === window.innerWidth) return;
      width = window.innerWidth;
      cancelAnimationFrame(frame);
      if (index.current > 1) position(index.current);
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", resize);
    };
  }, [scroll, position, pages.length]);
  const loaded = states[page] === "loaded";
  useEffect(() => {
    if (!loaded) return;
    change((lib) =>
      updateProgress(lib, {
        title,
        chapter: current.id,
        label: chapterName(current),
        page,
        total: pages.length,
        updatedAt: Date.now(),
      }),
    );
  }, [page, loaded, title, current, pages.length, change]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        jump(index.current + (e.key === "ArrowLeft" ? -1 : 1));
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [jump]);
  return (
    <>
      <div ref={bar} className="reader-bar">
        <div className="flex items-center gap-1">
          <Link
            href={titlePath(title)}
            prefetch={false}
            className="icon-button"
            aria-label="Title details"
          >
            <ArrowLeft size={17} />
          </Link>
          <button
            aria-label="Vertical scroll"
            title="Vertical scroll"
            aria-pressed={scroll}
            onClick={() => setMode("scroll")}
          >
            <GalleryVertical size={17} />
            <span>Scroll</span>
          </button>
          <button
            aria-label="Single page"
            title="Single page"
            aria-pressed={!scroll}
            onClick={() => setMode("paged")}
          >
            <BookOpen size={17} />
            <span>Page</span>
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button aria-label="Previous page" disabled={page === 1} onClick={() => jump(page - 1)}>
            <ChevronLeft size={18} />
          </button>
          <select aria-label="Page number" value={page} onChange={(e) => jump(Number(e.target.value))}>
            {pages.map((_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} / {pages.length}
              </option>
            ))}
          </select>
          <button aria-label="Next page" disabled={page === pages.length} onClick={() => jump(page + 1)}>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div ref={stack} className={"page-stack " + (scroll ? "scroll" : "paged")}>
        {pages.map((url, i) => {
          const n = i + 1;
          if (!scroll && n !== page) return null;
          return (
            <div className={"sheet " + (states[n] || "waiting")} key={url} data-page={n}>
              {states[n] === "failed" ? (
                <div className="failed-image">
                  <ImageOff size={26} />
                  <h2>Page {n} unavailable</h2>
                  <p>The image server didn’t deliver this page.</p>
                  <button className="btn" onClick={refresh}>
                    Reload chapter
                  </button>
                  <a className="text-link" target="_blank" rel="noreferrer" href={current.url}>
                    Open on {sources[title.source]} <ArrowUpRight size={16} />
                  </a>
                </div>
              ) : (
                <img
                  src={url}
                  alt={"Page " + n}
                  loading={n === page ? "eager" : "lazy"}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    img.dataset.long = String(img.naturalHeight > img.naturalWidth * 2.5);
                    setStates((s) => ({ ...s, [n]: "loaded" }));
                  }}
                  onError={() => setStates((s) => ({ ...s, [n]: "failed" }))}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="reader-info bottom">
        <ChapterLinks title={title} current={current} prev={prev} next={next} />
        <Link className="text-link" href={titlePath(title)} prefetch={false}>
          Back to title details <ArrowUpRight size={16} />
        </Link>
      </div>
    </>
  );
}
