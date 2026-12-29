"use client";
import Link from "next/link";
import { usePrefs } from "@/components/preferences";
import { Cards, HistoryList } from "@/components/cards";
export function LibraryView({ history }: { history: boolean }) {
  const { library, ready } = usePrefs();
  if (!ready) return <div className="skeleton h-40" role="status" aria-label="Loading library" />;
  if (history ? library.history.length : library.bookmarks.length)
    return history ? <HistoryList items={library.history} /> : <Cards items={library.bookmarks} />;
  return (
    <div className="empty">
      <h2>{history ? "No reading history yet" : "No bookmarks yet"}</h2>
      <p>
        {history
          ? "Start a chapter to save your place here."
          : "Use the bookmark icon on a title to save it here."}
      </p>
      <Link className="btn" href="/browse" prefetch={false}>
        Browse titles
      </Link>
    </div>
  );
}
