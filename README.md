# Mangaverse

Mangaverse is a web reader for English translations of manga, manhwa, and manhua from MangaDex. You can browse, read, and save your place without an account. Connect MyAnimeList to sync chapter progress.

[Open Mangaverse](https://mangaverse-rho.vercel.app/) · [Browse titles](https://mangaverse-rho.vercel.app/browse) · [Settings](https://mangaverse-rho.vercel.app/settings)

## Features

- **Discovery** — Search by title or creator, filter by genre, format, and rating, or explore popular titles and recent releases.
- **Reader** — Switch between Single, Double, and Webtoon modes. Turn pages by tapping, clicking, or using the arrow keys. Jump to a page with the slider.
- **Library** — Bookmark titles and resume from the last page you read. Bookmarks, history, reading mode, and theme stay in the current browser.
- **MyAnimeList** — Send finished chapter numbers to matched entries on your manga list. Sync is optional and one-way.

The catalog includes only `safe` and `suggestive` titles. Latest Updates orders hosted English chapters by publication time. External releases link to their source and cannot be read in Mangaverse.

## Screenshots

Both screenshots are from the live site.

### Home

<img src="docs/screenshots/home.png" alt="Mangaverse home page with the cover gallery and featured title" width="900">

### Reader

<img src="docs/screenshots/reader.png" alt="Two pages side by side in Double mode, with the page slider and reading controls above" width="900">

## Technology

| Area | Stack |
| --- | --- |
| Application | Next.js App Router, React, TypeScript, Tailwind CSS |
| Catalog and images | MangaDex API, MangaDex@Home, Next.js image proxy |
| Browser storage | `localStorage` for the library and preferences |
| Account connection | MyAnimeList OAuth 2.0 with PKCE, Upstash Redis for production sessions |
| Deployment | Vercel |

## Run locally

Use Node.js 22.14 or later and npm. The catalog, reader, and local library work without environment variables. The server needs HTTPS access to MangaDex.

```sh
git clone https://github.com/AerynnnSh/mangaverse.git
cd mangaverse
npm ci
npm run dev
```

Open `http://127.0.0.1:3000` in your browser.

### Checks and production build

```sh
npm test
npm run typecheck
npm run build
npm start
```

## MyAnimeList setup

To connect on the live site, open [Settings](https://mangaverse-rho.vercel.app/settings), select **Connect MyAnimeList**, and approve access on MyAnimeList. Settings displays your connected username. **Disconnect** ends the session and preserves your local library.

When you reach the end of a chapter, Mangaverse checks the MangaDex link to MyAnimeList, title or alias, format, and publication year when available. It skips ambiguous matches, fractional chapters, completed entries, and updates that would lower your progress. Only the chapter count is updated.

### Production configuration

1. Register the following redirect URI in the MyAnimeList app. It must match exactly, including the protocol and path.

   ```text
   https://mangaverse-rho.vercel.app/api/mal/callback
   ```

2. Connect Upstash Redis to the Vercel project. Configure the server-side variables below in **Settings → Environment Variables** for **Production**.
3. Redeploy the project and verify the connection in Settings.

| Variable | Purpose |
| --- | --- |
| `MAL_CLIENT_ID` | Identifies the registered MyAnimeList app |
| `MAL_CLIENT_SECRET` | Authenticates the app during token exchange and refresh |
| `KV_REST_API_URL` | Upstash Redis REST endpoint |
| `KV_REST_API_TOKEN` | Read and write access to the session store |

The server stores encrypted tokens in Redis. The browser receives an opaque session ID in an HTTP-only cookie. Keep credentials out of Git and client-side code.

## Project structure

```text
src/
  app/             Pages, layouts, and loading states
    api/           Cover, chapter page, and MyAnimeList routes
  components/      Catalog, reader, library, and settings UI
  lib/
    library/       Bookmarks and reading history
    mal/           OAuth, session storage, and progress updates
    sources/       MangaDex adapter and image handling
tests/             Automated tests and metadata fixtures
docs/screenshots/  Production screenshots
```

## Release status

| Phase | Delivered | Status |
| --- | --- | --- |
| 1 | Catalog, reader, and local library | Live |
| 2 | Cover caching, loading states, and reader controls | Live |
| 3 | MyAnimeList sign-in and chapter progress sync | Live |

## Personal use

Mangaverse is a personal project. Cover art, chapter pages, and translations belong to their respective rights holders. Please respect the terms of the content providers and the work of creators and translation groups.
