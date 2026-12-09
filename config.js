/* NAVAR — catalog API configuration.
 *
 * LIVE-FIRST catalog: when NAVAR_CATALOG_API is set to a base URL, the app
 * fetches live data from it (trending / hero, search, details) and merges it
 * with the bundled local data. When it is empty (default) or unreachable,
 * the app silently uses ONLY the bundled local files (data/movies.json,
 * data/channels.json) — the site always works offline. The switch is
 * invisible to the user: same rows, same search box, same detail view.
 *
 * Expected API shape (TMDB-compatible JSON, no key needed in this file —
 * the API server holds its own key; NEVER put a key or token here):
 *   GET {API}/trending/movie/week?language=fa-IR
 *       -> { "results": [ { "id", "media_type": "movie"|"tv",
 *            "title"|"name", "original_title"|"original_name",
 *            "poster_path", "backdrop_path", "vote_average",
 *            "release_date"|"first_air_date", "overview", "genre_ids": [] } ] }
 *   GET {API}/search/multi?query=...&language=fa-IR
 *       -> { "results": [ ...same item shape... ] }
 *   GET {API}/movie/{id}?language=fa-IR   (or /tv/{id})
 *       -> { "id", "title"|"name", "overview", "vote_average", "runtime",
 *            "genres": [{ "name" }], "poster_path", "backdrop_path" }
 *   GET {API}/movie/{id}/images   (or /tv/{id}/images)
 *       -> { "logos": [ { "file_path", "iso_639_1": "fa"|"en"|null } ] }
 * Items whose shape does not match are skipped silently. Every request has
 * a short timeout and any failure falls back to the bundled data.
 *
 * Example (when a catalog API exists):
 *   window.NAVAR_CATALOG_API = 'https://catalog.example.com';
 */
window.NAVAR_CATALOG_API = 'https://noir-tmdb-catalog.babakzangenemohebi.workers.dev';

/* NAVAR — stream sources for movie/series playback.
 *
 * Two embedded third-party players, free, no key and no sign-up:
 *   FrameX TV (framextv.cc) — primary. Documented embed, movies
 *   /embed/{tmdbId}, TV /embed/{tmdbId}/{season}/{episode}; the
 *   docs invite embedding in any site. No Persian subtitles.
 *   ThugTV (embed.thugtv.st) — secondary. Documented embed,
 *   /movie/{tmdbId} and /tv/{tmdbId}/{season}/{episode}; it posts
 *   events (ready / unavailable / ended / episode) that the app
 *   listens to, and the app falls back to FrameX when a title is
 *   unavailable. Ads are mandatory inside its player; it will not
 *   start sandboxed, ad-blocked, covered or hidden.
 * Hosts live here so a domain rotation is a one-line change.
 * Both are unlicensed third-party streams; either can vanish or
 * block embedding without notice — the app always offers the
 * other source instead of a dead player.
 */
window.NAVAR_STREAM_SOURCES = {
  framex: 'https://framextv.cc/embed',
  thugtv: 'https://embed.thugtv.st',
};

/* NAVAR — HLS relays for filtered live-TV channels.
 *
 * The player ALWAYS tries a channel's stream URL directly first — except
 * channels flagged vpn (their hosts are known to be filtered in Iran),
 * which start from the first relay instead. Only when the direct load
 * fails does it retry the SAME source URL through a relay, in the order
 * below. Fallback-only keeps the small free tiers from being spent on
 * streams that play directly.
 *   1. Cloudflare Worker «noir-relay» (free, 100k requests/day) —
 *      the ONLY relay since 2026-12-05: the Cloady account («Gorg gorg»)
 *      was suspended by Cloady for breaking its Terms of Service
 *      (confirmed: Google sign-in works, Cloady itself redirects to
 *      /login?error=Blocked), so the Cloady relay is gone and the site
 *      no longer waits ~12s on it before falling back. Babak's call:
 *      keep Cloudflare only. On 2026-12-05 evening the relay did NOT
 *      work from his network (neither YouTube nor TV) although it is
 *      healthy from here — workers.dev is filtered in Iran — so the
 *      Worker was moved to his own domain below (custom domain on his
 *      Cloudflare zone babakzangenemohebi.qzz.io, attached 2026-12-05).
 *      That custom-domain relay was REMOVED 2026-12-08 (17 Azar) at
 *      Babak's request: the whole zone is blocked zone/IP-level on
 *      his mobile data (his test 2026-12-06), so it never answered
 *      from his network and only added a hanging attempt to every
 *      race. The Worker itself («noir-relay») still runs — only the
 *      site's list dropped the domain route; the direct workers.dev
 *      address stays as the Cloudflare relay.
 * It exposes the same contract: GET /hls?url=<urlencoded stream URL>
 * proxies the playlist with every URI rewritten through the relay, so
 * the browser never fetches the filtered host directly. The same three
 * relays also expose GET|POST /fetch?url=<target> (added 2026-12-09,
 * 18 Azar) — a generic JSON/API proxy for the detail modal's
 * «دانلود مستقیم» catalogues (Filmju / Donya / Next Movie / 9movie
 * only, strict host allow-list; Filmju is http-only, so it only ever
 * goes through /fetch, never direct).
 */
window.NAVAR_HLS_RELAYS = [
  'https://noir-relay.babakzangenemohebi.workers.dev',
  'https://noirrelay.enzonic.dev',
  'https://noir-relay.go.altare.global',
];

/* NAVAR — YouTube section (added 2026-12-05).
 *
 * Search and playback go through the relays above (NAVAR_HLS_RELAYS),
 * raced in parallel since 2026-12-07 (Cloudflare + Enzonic
 * noirrelay.enzonic.dev, free panel server, weekly check-in; Cloady
 * account suspended) — a dead relay never blocks the live one.
 * Third relay added 2026-12-08 (17 Azar): Altare free account
 * gorg355g, app noir-relay (node:20-alpine, nl-ams, 128 MB) at
 * noir-relay.go.altare.global, same server.js from the public
 * noir-relay repo. It is the slowest of the three (YouTube manifest
 * 19-39s, sometimes hangs past 50s) but adds redundancy: the race
 * only ever takes the first relay that answers, so a slow Altare
 * can never stall Cloudflare or Enzonic.
 * Manual pick + simultaneous test added 2026-12-08 (17 Azar):
 * the YouTube section has a relay picker (default: auto race) and
 * a «تست رله‌ها» button that probes every relay at once from the
 * viewer's own browser — search stage + real-manifest stage — and
 * shows which relay works right now and how fast. A pinned relay
 * is used for search, player and manifest with no silent fallback.
 * TV channels are NOT affected: they keep direct-first + relay race.
 * /yt/search, /yt/player (HLS manifest), /yt/thumb and /yt/video. No API key is needed for search/playback —
 * the relays talk to YouTube's internal (innertube) API with the public
 * WEB key youtube.com itself ships.
 *
 * Personal feed (subscriptions, liked, watch-later) uses Google sign-in
 * with PKCE OAuth 2.0 for the YouTube Data API v3, scope
 * https://www.googleapis.com/auth/youtube.readonly. Tokens live ONLY in
 * the TV browser's localStorage — never in this file, never in a relay,
 * never in git. Data API calls go through the relays only as a dumb
 * proxy (/yt/api), which forwards the Authorization header.
 *
 * The OAuth client id does NOT exist yet. Create it in Google Cloud
 * (exact steps: YOUTUBE-OAUTH-SETUP.md, next to the site sources) and
 * paste the client id below. Until then the «ورود با گوگل» button says
 * setup is still pending. The redirect URI registered in Google Cloud
 * must be exactly the site URL:
 *   https://thenoirtv.s3-website.ir-central1.arvanstorage.ir/
 */
window.NAVAR_YOUTUBE_OAUTH_CLIENT_ID = '761932391141-869jm50q59iqtki4fsuqvd1ic4i8v11e.apps.googleusercontent.com';
window.NAVAR_YOUTUBE_OAUTH_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
