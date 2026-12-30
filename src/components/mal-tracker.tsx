"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Pencil, Search } from "lucide-react";
import type { Candidate, TrackerInput, TrackerResult } from "@/lib/mal/tracker";

const labels = {
  reading: "Reading", completed: "Completed", on_hold: "On hold",
  dropped: "Dropped", plan_to_read: "Plan to read",
};
const problems = {
  changed: "Your account, match or list changed. Reload the tracker before editing.",
  invalid: "Check the chapter count, score and status.",
  missing: "This title is unavailable. Reload or choose another match.",
  query: "MyAnimeList couldn’t search for this title. Try a different name.",
  rejected: "MyAnimeList rejected the update. Check your entries and try again.",
  unconfirmed: "Couldn’t confirm the update. Reload the tracker to check your list.",
};
type Account = Extract<TrackerResult, { user: number }>;
type Entry = Extract<Account, { status: "matched" }>["entry"];
type Reply = TrackerResult | { status: "disconnected" | "expired" };
type Mode = "view" | "search" | "edit";

async function request(input: TrackerInput, signal?: AbortSignal): Promise<Reply> {
  const res = await fetch("/api/mal/tracker", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input), signal, cache: "no-store",
  });
  if (!res.ok && res.status !== 401 && res.status !== 400) throw new Error();
  return res.json();
}

function Editor({ entry, save, cancel }: {
  entry: Entry;
  save: (next: Extract<TrackerInput, { op: "edit" }>["next"]) => void;
  cancel: () => void;
}) {
  return (
    <form className="tracker-edit" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      save({
        status: data.get("status") as keyof typeof labels,
        chapters: Number(data.get("chapters")), score: Number(data.get("score")),
      });
    }}>
      <label>Status
        <select name="status" defaultValue={entry.status ?? "reading"}>
          {Object.entries(labels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label>Chapters read{entry.total ? " / " + entry.total : ""}
        <input name="chapters" type="number" min="0" step="1" max={entry.total || 9999999}
          required inputMode="numeric" defaultValue={entry.chapters} />
      </label>
      <label>Score
        <select name="score" defaultValue={entry.score}>
          <option value="0">Unrated</option>
          {Array.from({ length: 10 }, (_, i) => <option key={i} value={10 - i}>{10 - i} / 10</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn">Save changes</button>
        <button type="button" className="text-link" onClick={cancel}>Cancel</button>
      </div>
    </form>
  );
}

export function MalTracker({ id, title }: { id: string; title: string }) {
  const [account, setAccount] = useState<Account>();
  const [guest, setGuest] = useState<"expired" | "disconnected">();
  const [mode, setMode] = useState<Mode>("view");
  const [results, setResults] = useState<Candidate[]>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const entry = account?.status === "matched" ? account.entry : undefined;

  function show(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
    setResults(undefined);
  }

  async function run(input: TrackerInput, signal?: AbortSignal) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const reply = await request(input, signal);
      if (signal?.aborted) return;
      switch (reply.status) {
        case "disconnected":
        case "expired":
          setAccount(undefined);
          setGuest(reply.status);
          break;
        case "matched":
        case "unmatched":
          setGuest(undefined);
          setAccount(reply);
          show(reply.status === "matched" ? "view" : "search");
          if (reply.status === "matched" && input.op === "match") setNotice("Match saved for future chapters.");
          if (reply.status === "matched" && input.op === "edit") {
            const { status, chapters, score } = reply.entry;
            if (status === input.next.status && chapters === input.next.chapters && score === input.next.score)
              setNotice("Saved to MyAnimeList.");
            else setNotice("MyAnimeList returned different values. Review your list above.");
          }
          break;
        case "results":
          setResults(reply.results);
          break;
        default:
          setError(problems[reply.status] || "MyAnimeList is unavailable. Please try again.");
      }
    } catch {
      if (!signal?.aborted) setError(input.op === "edit" || input.op === "match"
        ? "Couldn’t confirm your changes. Reload the tracker to check before trying again."
        : "Couldn’t reach MyAnimeList. Please try again.");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void run({ op: "load", id }, controller.signal);
    return () => controller.abort();
  }, [id]);

  return (
    <section className="tracker" aria-labelledby="tracker-title" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="tracker-title" className="text-xl">MyAnimeList</h2>
        {entry && mode === "view" &&
          <button className="text-link" disabled={busy} onClick={() => show("search")}>Change match</button>}
      </div>
      {guest && <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
        <p className="muted">{guest === "expired" ? "Your session expired." : "Track this title and sync finished chapters."}</p>
        <Link className="btn outline-btn" href="/settings">Connect in Settings</Link>
      </div>}
      {account && <fieldset disabled={busy} className="min-w-0">
        {mode === "search" ? <>
          <p className="muted my-3">{entry ? "Current match: " + entry.title : "No confirmed match."} Choose the exact title to sync future chapters.</p>
          <form className="flex gap-2" onSubmit={event => {
            event.preventDefault();
            const q = String(new FormData(event.currentTarget).get("query")).trim();
            if (!q) return setError("Enter a manga title to search.");
            void run({ op: "search", id, user: account.user, q });
          }}>
            <input name="query" type="search" aria-label="MyAnimeList title" required maxLength={200}
              defaultValue={title.slice(0, 200)} onChange={() => setResults(undefined)} />
            <button className="btn"><Search size={16} /> Search</button>
          </form>
          {results?.length === 0 && <p role="status" className="mt-3">No titles found. Try another name.</p>}
          <ul>{results?.map(result => (
            <li key={result.id}>
              <div>
                <strong>{result.title}</strong>
                <p className="muted text-sm">{[result.media_type.replaceAll("_", " "), result.start_date?.slice(0, 4), "MAL #" + result.id].filter(Boolean).join(" · ")}</p>
              </div>
              <button className="btn outline-btn" onClick={() => run({ op: "match", id, user: account.user, malId: result.id })}>Use match</button>
            </li>
          ))}</ul>
          {entry && <button className="text-link" onClick={() => show("view")}>Cancel</button>}
        </> : entry && <>
          <h3 className="text-lg mt-2">{entry.title}</h3>
          {mode === "edit" ? <Editor entry={entry} cancel={() => show("view")} save={next => {
            const { malId, status, chapters, score } = entry;
            void run({ op: "edit", id, user: account.user, malId, previous: { status, chapters, score }, next });
          }} /> : <div className="tracker-row">
            <dl>
              <div><dt>Status</dt><dd>{entry.status ? labels[entry.status] : "Not on list"}</dd></div>
              <div><dt>Chapters</dt><dd>{entry.chapters} / {entry.total || "?"}</dd></div>
              <div><dt>Score</dt><dd>{entry.score ? entry.score + " / 10" : "Unrated"}</dd></div>
            </dl>
            <button className="btn outline-btn" onClick={() => show("edit")}><Pencil size={16} /> Edit</button>
          </div>}
        </>}
      </fieldset>}
      {(busy || notice) && <p role="status" className="muted text-sm mt-2">{busy ? "Checking MyAnimeList…" : notice}</p>}
      {error && <div role="alert" className="mt-2">{error}{" "}
        <button className="text-link" onClick={() => run({ op: "load", id })}>Reload tracker</button>
      </div>}
    </section>
  );
}
