"use client";

import Link from "next/link";
import { useState } from "react";
import { BookOpen, ArrowDownUp, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { chapterName, keyOf, readerPath, type Feed, type TitleCard } from "@/lib/model";
import { BookmarkButton } from "./cards";
import { usePrefs } from "./preferences";

export function Synopsis({ text }: { text: string | null }) {
  const [expanded, toggle] = useState(false);
  return (
    <div className="synopsis my-6">
      <p>
        {text
          ? !expanded && text.length > 440
            ? text.slice(0, 440) + "…"
            : text
          : "English synopsis unavailable."}
      </p>
      {text && text.length > 440 && (
        <button className="text-link mt-2" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  );
}
export function ReadActions({ title, available }: { title: TitleCard; available: string[] }) {
  const { library } = usePrefs();
  const current = library.history.find(
    (p) => keyOf(p.title) === keyOf(title) && available.includes(p.chapter),
  );
  return (
    <div className="flex flex-wrap gap-3 items-center">
      {available.length > 0 && (
        <Link
          prefetch={false}
          href={readerPath(title, current?.chapter || available[0])}
          className="btn"
        >
          <BookOpen size={17} />
          {current ? "Continue reading" : "Start reading"}
        </Link>
      )}
      <BookmarkButton item={title} full />
    </div>
  );
}
export function ChapterList({ title, feed }: { title: TitleCard; feed: Feed }) {
  const [descending, setOrder] = useState(true);
  const [hosted, setHosted] = useState(false);
  const [index, setIndex] = useState(0);
  const { library } = usePrefs();
  const available = feed.chapters.filter((c) => c.hosted);
  const items = hosted ? available : feed.chapters;
  const ordered = descending ? [...items].reverse() : items;
  const perPage = 25;
  const pages = Math.ceil(items.length / perPage);
  const jump = (next: number) => {
    setIndex(next);
    document.getElementById("chapter-list")?.scrollIntoView();
  };
  if (!feed.chapters.length) return <p className="notice">No published English chapters found.</p>;
  return (
    <div id="chapter-list">
      {feed.truncated && (
        <p className="notice">MangaDex returned a partial feed. Some chapters may be missing.</p>
      )}
      {!available.length && (
        <p className="notice">
          No English chapters are available to read here. External releases are marked below.
        </p>
      )}
      <div className="chapter-tools">
        <span>
          {available.length} readable · {feed.chapters.length} releases
        </span>
        {!!available.length && available.length < feed.chapters.length && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={hosted}
              onChange={(e) => {
                setHosted(e.target.checked);
                setIndex(0);
              }}
            />
            Readable only
          </label>
        )}
        {items.length > 1 && (
          <button
            className="text-link"
            onClick={() => {
              setOrder(!descending);
              setIndex(0);
            }}
          >
            <ArrowDownUp size={16} />
            {descending ? "Descending" : "Ascending"}
          </button>
        )}
      </div>
      <ul>
        {ordered.slice(index * perPage, index * perPage + perPage).map((c) => {
          const saved = library.history.find(
            (p) => p.chapter === c.id && keyOf(p.title) === keyOf(title),
          );
          return (
            <li key={c.id} className="release">
              <div className="min-w-0">
                <h3>
                  {c.volume && "Vol. " + c.volume + " · "}
                  {chapterName(c)}
                  {c.number && c.name ? " — " + c.name : ""}
                </h3>
                <p className="muted text-sm mt-1">
                  {c.groups.join(", ") || "Group unknown"} ·{" "}
                  {new Date(c.published).toLocaleDateString("en-GB", { timeZone: "UTC" })}
                </p>
              </div>
              {c.hosted ? (
                <Link className="details" prefetch={false} href={readerPath(title, c.id)}>
                  {saved ? "Page " + saved.page : "Read"} <BookOpen size={15} />
                </Link>
              ) : (
                <div className="unavailable">
                  {c.external ? (
                    <>
                      External · Unavailable here
                      <a href={c.external} className="text-link" target="_blank" rel="noreferrer">
                        Visit source <ArrowUpRight size={13} />
                      </a>
                    </>
                  ) : (
                    "Unavailable"
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {pages > 1 && (
        <div className="pagination">
          <button
            className="icon-button"
            aria-label="Previous releases"
            disabled={index === 0}
            onClick={() => jump(index - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <label>
            Page{" "}
            <select value={index} onChange={(e) => jump(Number(e.target.value))}>
              {Array.from({ length: pages }, (_, i) => (
                <option key={i} value={i}>
                  {i + 1}
                </option>
              ))}
            </select>{" "}
            of {pages}
          </label>
          <button
            className="icon-button"
            aria-label="Next releases"
            disabled={index === pages - 1}
            onClick={() => jump(index + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
