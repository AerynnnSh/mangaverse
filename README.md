<h1 align="center">Mangaverse</h1>

<p align="center">Read manga, manhwa, and manhua in English from MangaDex and pick up where you left off.</p>

<p align="center"><strong><a href="https://mangaverse-rho.vercel.app/">Open Mangaverse →</a></strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-191917?style=flat" alt="Next.js">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat" alt="TypeScript">
  <img src="https://img.shields.io/badge/MangaDex-FFAC81?style=flat" alt="MangaDex">
  <img src="https://img.shields.io/badge/MyAnimeList-2E51A2?style=flat" alt="MyAnimeList">
</p>

<p align="center">
  <img src="docs/screenshots/home.png" width="100%" alt="Mangaverse Home with the cover gallery, Browse titles and My library buttons, and a featured title">
</p>

Browse the catalog, read chapters, and save bookmarks without an account. Your library stays in your browser. Connect MyAnimeList if you want to sync finished chapters or edit your manga list from a title page.

## Features

- **Discovery.** Search by title or creator and filter by genre, format, or rating. Latest Updates shows hosted English chapters in publication order, newest first.
- **Reader.** Switch between Single, Double, and Webtoon modes. Use the page slider to jump ahead, or turn pages with a tap, click, or arrow key in paged modes.
- **Library.** Bookmark titles and resume from your last page through Continue Reading. Bookmarks, history, reading mode, and theme stay in the current browser.
- **Navigation.** The header stays visible as you scroll through Home, Browse, Library, Settings, and title details. The reader has its own controls. Light and dark themes work throughout the site.
- **Automatic MyAnimeList sync.** Finishing a matched chapter can advance the chapter count on your list. Automatic sync never lowers progress or changes your score.
- **Manual MyAnimeList tracker.** Review the matched title, edit status, chapters read, and score, or change the match for future syncs.

### Catalog and availability

Mangaverse uses MangaDex as its only source. The catalog includes titles rated `safe` or `suggestive` with English releases. Only available English chapters hosted on MangaDex open in the reader. External and unavailable releases cannot be read here. **Visit source** appears when MangaDex provides a valid external link.

The chapter list and reader credit the scanlation group when MangaDex supplies its name. The reader also links to the original chapter on MangaDex.

## Screenshots

All three screenshots come from the live site. The Home view appears above.

### Title details

<img src="docs/screenshots/detail.png" width="100%" alt="Title details for BOYTOPBOYBOT with a guest MyAnimeList panel, Connect in Settings link, and chapter credit for Veri Scans">

### Reader

<img src="docs/screenshots/reader.png" width="100%" alt="Pages 3 and 4 side by side in Double mode with the page slider and reader controls above">

## Technology

| Area | Tools |
| --- | --- |
| Application | Next.js App Router, React, TypeScript, Tailwind CSS |
| Catalog and images | MangaDex API, MangaDex@Home, server-side image proxy |
| Local library and preferences | Browser `localStorage` |
| MyAnimeList | OAuth 2.0 with PKCE, Upstash Redis for production sessions and title matches |
| Deployment | Vercel |

## Run locally

Use Node.js 22.14 or later and npm. Guest reading needs no environment variables. The server needs HTTPS access to MangaDex.

```sh
git clone https://github.com/AerynnnSh/mangaverse.git
cd mangaverse
npm ci
npm run dev
```

Open `http://127.0.0.1:3000` in your browser.

### Checks and production build

Stop the development server first. After the checks and build succeed, `npm start` serves the production build on port 3000.

```sh
npm test
npm run typecheck
npm run build
npm start
```

## MyAnimeList setup

On the live site, open [Settings](https://mangaverse-rho.vercel.app/settings), select **Connect MyAnimeList**, and approve access on MyAnimeList. **Disconnect** ends the session and preserves your local library.

### Automatic progress

When you reach the end of a chapter, Mangaverse uses your saved match if one exists. Otherwise, it checks the MangaDex link against the MyAnimeList ID, title or alias, format, and publication year when available. It skips uncertain matches, fractional or ambiguous chapter numbers, completed entries, and counts at or ahead of the chapter you just read. Only the chapter count is sent.

### Manual tracking

Open a title and select **Edit** in the MyAnimeList panel. Set the status, chapters read, and score, then select **Save changes**. You can correct the chapter count manually in either direction.

If there is no confirmed match, search by title and select **Use match**. To replace an existing match, select **Change match**. Choosing a match saves the association for your account without editing your manga list. Production matches are stored for up to one year from selection.

### Production configuration

The public MyAnimeList app has one registered redirect URI. Local guest reading works independently of this connection.

```text
https://mangaverse-rho.vercel.app/api/mal/callback
```

Connect Upstash Redis to the Vercel project. In **Settings → Environment Variables**, configure the following server-side variables for **Production**, then redeploy. [`.env.example`](.env.example) lists the names with empty values.

| Variable | Purpose |
| --- | --- |
| `MAL_CLIENT_ID` | Identifies the registered MyAnimeList app |
| `MAL_CLIENT_SECRET` | Authenticates the app during token exchange and refresh |
| `KV_REST_API_URL` | Upstash Redis REST endpoint |
| `KV_REST_API_TOKEN` | Read and write access to the store |

The server stores encrypted sessions in Redis and refreshes expired access tokens. The browser receives an opaque session ID in an HTTP-only cookie. Keep credentials out of Git and client-side code.

## Project structure

```text
src/
  app/             Routes, layouts, and loading states
    api/           Cover, chapter page, and MyAnimeList endpoints
  components/      Catalog, reader, tracker, and shared controls
  lib/
    library/       Bookmarks and reading history
    mal/           OAuth, sessions, title matching, and list updates
    sources/       MangaDex adapter and image handling
tests/             Automated tests and metadata fixtures
docs/screenshots/  Production screenshots
```

## Release status

| Phase | Delivered | Status |
| --- | --- | --- |
| 1 | Catalog, reader, and local library | Live |
| 2 | Cover caching, loading states, and reader controls | Live |
| 3 | MyAnimeList sign-in and automatic chapter progress sync | Live |
| 4 | Sticky header and manual MyAnimeList tracker | Live |

## Personal use

Mangaverse is a personal project. Cover art, chapter pages, and translations belong to their respective rights holders. Mangaverse respects the rights of creators and publishers and honors removal requests from scanlation groups and rights holders.

## License

The [MIT License](LICENSE) applies only to the Mangaverse project code. Cover art, chapter pages, translations, and other third-party content remain the property of their respective rights holders and are excluded from this license.
