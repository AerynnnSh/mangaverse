"use client";

import Link from "next/link";
import { useEffect, useState, useRef, useCallback, useLayoutEffect } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GalleryVertical,
  File,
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
import { pageRange } from "@/lib/reader";
import { usePrefs } from "./preferences";
import { MalProgress } from "./mal";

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
        <Link prefetch={false} className="text-link ml-auto" href={readerPath(title, next)}>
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
        <div className="skeleton page-stack h-[75svh]" role="status" aria-label="Loading pages" />
      )}
    </div>
  );
}

const modes = [
  ["paged", "Single", File],
  ["double", "Double", BookOpen],
  ["scroll", "Webtoon", GalleryVertical],
] as const;

function PageSlider({ page, total, jump }: { page: number; total: number; jump: (n: number) => void }) {
  const { mode } = usePrefs();
  // Preview while dragging so a swipe does not request every intervening image.
  const [preview, setPreview] = useState<number | null>(null);
  const current = preview ?? page;
  const { first, last, previous, next } = pageRange(current, total, mode);
  const label = first === last ? String(first) : `${first}–${last}`;
  return (
    <div className="reader-progress">
      <button aria-label="Previous page" disabled={!previous} onClick={() => previous && jump(previous)}>
        <ChevronLeft size={20} />
      </button>
      <input
        type="range"
        min={1}
        max={total}
        disabled={total === 1}
        value={current}
        aria-label="Page slider"
        aria-valuetext={`Page ${label} of ${total}`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setPreview(page);
        }}
        onChange={(event) => {
          const n = event.currentTarget.valueAsNumber;
          if (preview === null) jump(n);
          else setPreview(n);
        }}
        onPointerUp={(event) => {
          jump(event.currentTarget.valueAsNumber);
          setPreview(null);
        }}
        onPointerCancel={() => setPreview(null)}
      />
      <label className="page-counter">
        <span aria-hidden="true">{label} / {total}</span>
        <select aria-label="Page number" value={current} onChange={(e) => jump(Number(e.target.value))}>
          {Array.from({ length: total }, (_, i) => (
            <option key={i} value={i + 1}>{i + 1} / {total}</option>
          ))}
        </select>
      </label>
      <button aria-label="Next page" disabled={!next} onClick={() => next && jump(next)}>
        <ChevronRight size={20} />
      </button>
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
  const range = pageRange(page, pages.length, mode);
  const [states, setStates] = useState<Record<number, "loaded" | "failed">>({});
  const bar = useRef<HTMLDivElement>(null);
  const index = useRef(page);
  const stack = useRef<HTMLDivElement>(null);
  const alignedAt = useRef<number | null>(null);
  const position = useCallback((n: number) => {
    const target = scroll ? stack.current?.children[n - 1] : stack.current;
    if (target && stack.current && bar.current) {
      // Native anchoring may follow the preceding image hidden behind the sticky bar.
      stack.current.style.overflowAnchor = scroll ? "none" : "";
      const top = window.scrollY + target.getBoundingClientRect().top - bar.current.offsetHeight;
      window.scrollTo({ top, behavior: "instant" });
      alignedAt.current = window.scrollY;
    }
  }, [scroll]);
  const jump = useCallback(
    (n: number) => {
      if (n < 1 || n > pages.length) return;
      index.current = n;
      setPage(n);
      position(n);
    },
    [pages.length, position],
  );
  useLayoutEffect(() => {
    alignedAt.current = null;
    if (index.current > 1) position(index.current);
    else window.scrollTo(0, 0);
    if (!scroll) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!stack.current || window.scrollY === alignedAt.current) return;
        stack.current.style.overflowAnchor = "";
        alignedAt.current = null;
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
  // A loaded image above the target can replace a taller or shorter skeleton.
  // Keep the chosen page below the toolbar until the reader scrolls manually.
  useLayoutEffect(() => {
    if (scroll && window.scrollY === alignedAt.current) position(index.current);
  }, [scroll, states, position]);
  const loaded = states[page] === "loaded";
  // Turning onto the final pair should complete the chapter once both pages load.
  const progressPage = range.last === pages.length && states[range.last] === "loaded"
    ? range.last
    : page;
  useEffect(() => {
    if (!loaded) return;
    change((lib) =>
      updateProgress(lib, {
        title,
        chapter: current.id,
        label: chapterName(current),
        page: progressPage,
        total: pages.length,
        updatedAt: Date.now(),
      }),
    );
  }, [progressPage, loaded, title, current, pages.length, change]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement ||
          e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const range = pageRange(index.current, pages.length, mode);
        const target = e.key === "ArrowLeft" ? range.previous : range.next;
        if (target) jump(target);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [jump, mode, pages.length]);
  return (
    <>
      <div ref={bar} className="reader-bar">
        <div className="reader-modes">
          <Link
            href={titlePath(title)}
            prefetch={false}
            className="icon-button"
            aria-label="Title details"
          >
            <ArrowLeft size={17} />
          </Link>
          {modes.map(([value, label, Icon]) => (
            <button key={value} aria-pressed={value === mode} onClick={() => setMode(value)}>
              <Icon size={17} />
              {label}
            </button>
          ))}
        </div>
        <PageSlider page={page} total={pages.length} jump={jump} />
      </div>
      <div
        ref={stack}
        className={"page-stack " + (scroll ? "scroll" : mode === "double" ? "paged double" : "paged")}
      >
        {pages.map((url, i) => {
          const n = i + 1;
          if (!scroll && (n < range.first || n > range.last)) return null;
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
                  loading={!scroll || n === page ? "eager" : "lazy"}
                  fetchPriority={n === page ? "high" : "auto"}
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
        {!scroll && (
          <>
            <button
              className="turn-zone left"
              tabIndex={-1}
              aria-label="Turn back"
              disabled={!range.previous}
              onClick={() => range.previous && jump(range.previous)}
            />
            <button
              className="turn-zone right"
              tabIndex={-1}
              aria-label="Turn forward"
              disabled={!range.next}
              onClick={() => range.next && jump(range.next)}
            />
          </>
        )}
      </div>
      <MalProgress
        id={title.id}
        chapter={current.id}
        finished={range.last === pages.length && states[range.first] === "loaded" && states[range.last] === "loaded"}
      />
      <div className="reader-info bottom">
        <ChapterLinks title={title} current={current} prev={prev} next={next} />
        <Link className="text-link" href={titlePath(title)} prefetch={false}>
          Back to title details <ArrowUpRight size={16} />
        </Link>
      </div>
    </>
  );
}
