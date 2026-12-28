import Link from "next/link";
import { LibraryView } from "./view";
import type { Query } from "@/lib/query";
export const metadata = { title: "Library" };
export default async function Library({ searchParams }: { searchParams: Promise<Query> }) {
  const history = (await searchParams).tab === "history";
  return (
    <div className="wrap page">
      <h1 className="section-title">My library</h1>
      <p className="muted mt-2">Saved in this browser on this device.</p>
      <nav className="tabs my-7" aria-label="Library">
        <Link href="/library" aria-current={!history ? "page" : undefined}>
          Bookmarks
        </Link>
        <Link href="/library?tab=history" aria-current={history ? "page" : undefined}>
          Reading history
        </Link>
      </nav>
      <LibraryView history={history} />
    </div>
  );
}
