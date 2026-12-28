# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Russian-speaking anime fans on Windows (confirmed by the user). They use one Windows PC to track their watchlist with AniList, get anime via torrents, watch episodes in mpv, and read manga.

## Product Purpose

iluhaAnime is a Windows desktop app that tracks anime with AniList, searches and downloads torrents, plays video in mpv, and reads manga in one place. Success means a user can go from finding a title to watching or reading it without leaving the app. (From repository docs.)

## Positioning

An all-in-one native Windows app (confirmed by the user): AniList tracker, torrent search and downloads, mpv player, and manga reader in one desktop client.

## Operating Context

The app is a native Windows desktop client built with Tauri 2. The Rust backend owns networking, torrents, the file system, the player (libmpv), persistence (SQLite), and credentials (OS keyring). The frontend is React 19 with TanStack Router and Query, Tailwind CSS 4, and Base UI. (From repository docs.)

## Capabilities and Constraints

- Watchlist and catalog through AniList, plus collection cards, daily pool, news, and search. (From repository docs.)
- Torrent client with file selection, powered by librqbit. (From repository docs.)
- mpv player for local files and streams, with optional cabinet overlay and CRT shader modes. (From repository docs.)
- Manga reader with MangaDex search. (From repository docs.)
- Production UI copy is Russian-only; documentation is English. (From repository docs.)
- Windows desktop app; the UI is not a mobile or web product. (From repository docs.)

## Brand Commitments

- Name: iluhaAnime.
- Russian-only interface for production users. (From repository docs.)
- The established Windows 95 visual language is a binding reference for current work; see `.docs/DESIGN.md`. Preserve it unless the user approves a change. (From repository docs.)
- House rule (user instruction): do not add code comments, and keep copy and docs short. No verbose text or filler.

## Evidence on Hand

- Real product screenshots in `public/readme/` (catalog, title details, player, torrent, manga).
- Existing UI implementation and tokens in `src/` and `.docs/DESIGN.md`.
- Local fonts in `public/fonts/`.
- No testimonials, pricing, press, or benchmarks on hand; do not invent them.

## Product Principles

1. One place for the whole anime workflow: track, find, download, watch, and read.
2. Native Windows performance with local data ownership.
3. Speak the user's language: Russian-only interface copy.
4. Keep the app's established identity unless the user approves a change.
5. Short text: no code comments, no long copy.
