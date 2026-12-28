"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="wrap py-24">
      <h1 className="section-title">Couldn’t load this page</h1>
      <p className="muted my-5">The source may be temporarily unavailable. Try again in a moment.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
