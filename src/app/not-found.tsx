import Link from "next/link";
export default function NotFound() {
  return (
    <div className="wrap py-24">
      <h1 className="section-title">Page unavailable</h1>
      <p className="muted my-5">This page doesn’t exist or is outside the English catalog.</p>
      <Link className="btn" href="/browse" prefetch={false}>
        Browse titles
      </Link>
    </div>
  );
}
