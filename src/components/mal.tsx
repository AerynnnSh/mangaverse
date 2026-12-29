"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Link2, Unlink } from "lucide-react";

const notices: Record<string, string> = {
  denied: "MyAnimeList access was declined. Your local library is unchanged.",
  invalid: "This sign-in link is invalid or expired. Please connect again.",
  failed: "Could not connect to MyAnimeList. Please try again.",
  setup: "MyAnimeList sign-in is not configured on this site.",
  logout: "Could not confirm disconnection. Please try again.",
};

export function MalSettings() {
  const [notice, setNotice] = useState("");
  const [account, setAccount] = useState<{ status: string; username?: string }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const message = query.get("mal");
    if (message && Object.hasOwn(notices, message)) {
      setNotice(notices[message]);
      history.replaceState(history.state, "", "/settings");
    }
    const controller = new AbortController();
    fetch("/api/mal/status", { cache: "no-store", signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        if (!controller.signal.aborted) setAccount(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccount({ status: "unavailable" });
      });
    return () => controller.abort();
  }, [attempt]);

  const state = account?.status;
  const connected = state === "connected";
  const connectable = state === "disconnected" || state === "expired";
  return (
    <section className="mt-10 max-w-xl" aria-labelledby="mal-heading">
      <h2 id="mal-heading" className="text-xl mb-2">MyAnimeList</h2>
      <p className="muted">
        Sync finished chapters to your manga list when the title matches.
        Bookmarks and page history stay in this browser.
      </p>
      <div className="mt-5" aria-live="polite">
        {notice && <p className="mb-3 text-sm">{notice}</p>}
        {!state ? <div className="skeleton h-6 w-40" aria-label="Checking connection" /> :
          state === "unavailable" ? (
            <>
              <p>Couldn’t check your connection.</p>
              <button className="btn mt-4" onClick={() => { setAccount(undefined); retry(n => n + 1); }}>
                Try again
              </button>
            </>
          ) : (
            <>
              <p className="font-semibold [overflow-wrap:anywhere]">
                {connected ? "Connected as " + account.username : "Not connected"}
              </p>
              {state === "expired" && <p className="muted text-sm">Session expired. Connect again to sync.</p>}
              {connected || connectable ? (
                <form method="post" action={connected ? "/api/mal/logout" : "/api/mal/login"} className="mt-4">
                  <button className={connected ? "btn outline-btn" : "btn"}>
                    {connected ? <Unlink size={17} /> : <Link2 size={17} />}
                    {connected ? "Disconnect" : "Connect MyAnimeList"}
                  </button>
                </form>
              ) : (
                <p className="muted text-sm mt-1">
                  {state === "unsupported" ? "Sign-in is unavailable on this domain." :
                   state === "storage" ? "Sign-in requires server session storage." :
                   "MyAnimeList sign-in isn’t configured on this site."}
                </p>
              )}
            </>
          )}
      </div>
    </section>
  );
}

const results: Record<string, string> = {
  synced: "Chapter progress synced to MyAnimeList.",
  current: "Your MyAnimeList progress is already up to date.",
  unmatched: "MyAnimeList · No confirmed chapter match. Nothing was sent to your list.",
  expired: "MyAnimeList session expired.",
  unavailable: "Couldn’t sync to MyAnimeList. Your local progress is unchanged.",
};

export function MalProgress({ id, chapter, finished }: { id: string; chapter: string; finished: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  const sent = useRef(false);
  const [result, setResult] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    if (!finished || !end.current || sent.current) return;
    // A long Webtoon page can be loaded long before its bottom is in view.
    let visible = false;
    function sync() {
      if (!visible || sent.current || document.hidden) return;
      sent.current = true;
      observer.disconnect();
      fetch("/api/mal/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, chapter }),
        keepalive: true,
      })
        .then(res => res.json())
        .then(({ status }) => {
          if (status === "disconnected" || status === "unsupported") return;
          setResult(Object.hasOwn(results, status) ? status : "unavailable");
        })
        .catch(() => setResult("unavailable"));
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(end.current);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [id, chapter, finished, attempt]);

  return (
    <>
      <div className="relative h-px -mt-px" ref={end} />
      {finished && results[result] && (
        <div role="status" className="text-center text-sm pt-4 px-4">
          {results[result]}{" "}
          {result === "expired" && <Link className="text-link min-h-11" href="/settings">Settings</Link>}
          {result === "unavailable" && (
            <button className="text-link min-h-11" onClick={() => {
              sent.current = false;
              setResult("");
              retry(n => n + 1);
            }}>Try again</button>
          )}
        </div>
      )}
    </>
  );
}
