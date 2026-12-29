"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Link2, Unlink } from "lucide-react";

const notices: Record<string, string> = {
  denied: "MyAnimeList access was declined. Your local library is unchanged.",
  registration: "MyAnimeList rejected the Client ID or redirect URI before sign-in. Check that the MAL app for this Client ID lists this exact callback URL.",
  flow_store: "The server couldn’t save the sign-in request. Check session storage and try again.",
  flow_read: "The server couldn’t read the sign-in request from session storage. Please reconnect.",
  flow_cookie: "The sign-in cookie was missing. Allow cookies and finish in the same browser.",
  flow_missing: "The sign-in request expired or was already used. Start a new sign-in.",
  state: "The sign-in verification failed. Connect again and use only the newest tab.",
  authorization: "MyAnimeList returned an authorization error. Please start a new sign-in.",
  code: "MyAnimeList did not return a single authorization code. Please reconnect.",
  token_client: "MyAnimeList rejected the app credentials during token exchange. Check that the Client ID and secret belong to the same app.",
  grant: "MyAnimeList rejected the authorization code, callback URL or PKCE verifier. Reconnect using a new sign-in link.",
  token: "The server couldn’t exchange the authorization code with MyAnimeList. Please reconnect.",
  profile: "Authorization succeeded, but the server couldn’t load your MyAnimeList profile. Please reconnect.",
  session_store: "Your profile was verified, but the server couldn’t save the session. Check session storage.",
  session_read: "The server couldn’t read your saved session. Try checking again.",
  refresh: "The server couldn’t refresh your MyAnimeList session. Try checking again.",
  session_cookie: "Sign-in succeeded, but the session cookie was missing. Allow cookies and reconnect.",
  session_missing: "Sign-in succeeded, but the saved session could not be found. Please reconnect.",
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
    if (message && (message === "connected" || Object.hasOwn(notices, message))) {
      setNotice(message);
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
  const checkFailed = state === "unavailable" || state === "session_read" || state === "refresh";
  const problem = notice !== "connected" ? notice :
    state === "disconnected" ? "session_cookie" : state === "expired" ? "session_missing" : "";
  return (
    <section className="mt-10 max-w-xl" aria-labelledby="mal-heading">
      <h2 id="mal-heading" className="text-xl mb-2">MyAnimeList</h2>
      <p className="muted">
        Sync finished chapters to your manga list when the title matches.
        Bookmarks and page history stay in this browser.
      </p>
      <div className="mt-5" aria-live="polite">
        {problem && (
          <p className="mb-3 text-sm" role="alert">
            {notices[problem]}
            {problem === "registration" && (
              <code className="block mt-1 break-all">{window.location.origin}/api/mal/callback</code>
            )}
          </p>
        )}
        {!state ? <div className="skeleton h-6 w-40" aria-label="Checking connection" /> :
          checkFailed ? (
            <>
              <p role="alert">{notices[state] ?? "Couldn’t check your connection."}</p>
              <button className="btn mt-4" onClick={() => { setAccount(undefined); retry(n => n + 1); }}>
                Try again
              </button>
            </>
          ) : (
            <>
              <p className="font-semibold [overflow-wrap:anywhere]">
                {connected ? "Connected as " + account.username : "Not connected"}
              </p>
              {state === "expired" && !problem && <p className="muted text-sm">Session expired. Connect again to sync.</p>}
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
