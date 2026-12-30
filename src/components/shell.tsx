"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Moon, Sun, Search } from "lucide-react";
import { usePrefs } from "./preferences";

export function Logo() {
  return (
    <Link className="logo" href="/" prefetch={false} aria-label="Mangaverse home">
      <svg width="39" height="34" viewBox="0 0 42 36" fill="none" aria-hidden="true">
        <path fill="currentColor" d="M1 31 6 4h7l7 13L31 4h9l-5 27h-8l3-15-12 14-7-14-3 15Z" />
        <path fill="var(--accent)" d="M15 4h12l-7 8Z" />
      </svg>
      Mangaverse
    </Link>
  );
}
export function Header() {
  const pathname = usePathname();
  const { theme, setTheme } = usePrefs();
  const isDark = theme === "dark";
  if (pathname.startsWith("/read/")) return null;
  return (
    <header className="masthead">
      <div className="wrap mast">
        <Logo />
        <nav aria-label="Main">
          {Object.entries({
            "/": "Home",
            "/browse": "Browse",
            "/library": "Library",
            "/settings": "Settings",
          }).map(([href, label]) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={pathname === href ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex gap-2 items-center">
          <Link
            href="/browse#title-search"
            prefetch={false}
            className="icon-button"
            aria-label="Search titles"
            onClick={() => document.getElementById("title-search")?.focus()}
          >
            <Search size={19} />
          </Link>
          <button
            className="icon-button"
            aria-label={isDark ? "Use light mode" : "Use dark mode"}
            onClick={() => setTheme(isDark ? "light" : "dark")}
          >
            {isDark ? <Sun size={19} /> : <Moon size={18} />}
          </button>
        </div>
      </div>
    </header>
  );
}
export function Footer() {
  const pathname = usePathname();
  if (pathname.startsWith("/read/")) return null;
  return (
    <footer className="wrap flex flex-wrap gap-3 justify-between items-center">
      <Logo />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span>
          Catalog &amp; chapters from{" "}
          <a className="underline" href="https://mangadex.org">
            MangaDex
          </a>
        </span>
        <a
          className="underline sm:border-l sm:border-[var(--line)] sm:pl-3"
          href="https://github.com/AerynnnSh/mangaverse"
          aria-label="Mangaverse on GitHub"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
      </p>
    </footer>
  );
}
