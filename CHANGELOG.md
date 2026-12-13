# Changelog

All notable changes to **Şehirler Yarışıyor** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

**Every pull request adds its own version entry here and raises the version by one step** (AGENTS.md §2.4, checked by `npm test` and the PR workflow):

- **PATCH** `1.2.3` → `1.2.4`: fixes and small updates.
- **MINOR** `1.2.3` → `1.3.0`: medium-sized updates (new features); PATCH goes back to `0`.
- **MAJOR** `1.2.3` → `2.0.0`: big updates; MINOR and PATCH go back to `0`.

Nothing is parked under `[Unreleased]`: the entry is written in the same PR as the change.

## [1.11.1] - 2026-12-13

_PR [#25](https://github.com/rifatcan98/sehirler-yarisiyor/pull/25)_

### Docs
- `AGENTS.md`: new §0 "Starting a New Session": each feature / fix runs in its own chat session, so AGENTS.md is the project memory; a token-saving reading strategy, a step-by-step task checklist (latest `main`, `npm install`, `CHROMIUM_PATH` for screen tests in cloud sessions, version bump, docs, next PR number, release check, auto-merge) and the rule to record new learnings here. File map lists `CLAUDE.md`.
- `CLAUDE.md` (new): imports `AGENTS.md`, so Claude Code loads the project rules in every new session.
- `README.md`: contribution rules mention that every feature / fix gets a new session and that AGENTS.md is the shared memory.

## [1.11.0] - 2026-12-13

_PR [#24](https://github.com/rifatcan98/sehirler-yarisiyor/pull/24)_

### Added
- **Otomatik yeni tur:** a new **Otomatik Yeni Tur** button in the Streamer Panel's round timer section (`public/index.html`, `public/js/streamer-panel.js`) and **Otomatik yeni tur** in the admin panel's "Tur ve zamanlayıcı" card (`public/admin.html`, `public/js/admin.js`). When it is on, every new round starts its countdown by itself, ~10 s after the champion screen (also after a manual "Yeni tur"), so the streamer no longer has to press Start each round; off, the new round waits for the first gift or Start as before. Switching it never ends the champion screen early; it is disabled for endless rounds ("Süresiz") and saved with the game (a restored timer still stays paused). Engine: `engine.autoRestart`, `configureRoundTimer({ autoRestart })`, `getTimerState().autoRestart`, `exportState().timer.autoRestart` (`server/game-engine.js`); `POST /api/game/timer` accepts `autoRestart` (`server/index.js`, `public/js/ws-client.js`).
- **Tests:** auto mode starts the countdown after the automatic and the manual reset, never for endless rounds, does not end the champion screen, is saved and restored paused; `POST /api/game/timer { autoRestart }` and `/api/state` (`tests/game-engine.test.js`); fullscreen decision per device (`tests/phone-mode.test.js`); screen tests for iPad Safari (no fullscreen by default, opt-in, title right of the X) and for both auto-mode buttons (`tests/ui/screens.test.js`, now 23 screen tests).

### Fixed
- **iPad: the fixed "X" button top left is gone.** iPad Safari draws its own exit-fullscreen X over a fullscreen page, never hides it, and TikTok broadcast it over the game title. Phone mode no longer requests Safari fullscreen on iPad / iPhone by default (`planFullscreen()` in `public/js/phone-mode.js`); the start card recommends opening the game from the home screen (Paylaş → Ana Ekrana Ekle, with the stable Wi-Fi link): fullscreen without the X or browser bars. Safari fullscreen is still available as a remembered checkbox on the start card ("Safari tam ekranı"); while it is used the header title moves right of the X (`data-ios-fullscreen`, `public/css/components.css`).

### Docs
- `README.md`: auto mode in the features and the admin panel controls, iPad broadcast without the X (home-screen app, Wi-Fi link) and an iPad row in the fullscreen table. `ROADMAP.md`: auto new round and iPad fix shipped (`v1.11.0`). `AGENTS.md`: `autoRestart` in `POST /api/game/timer` and `timer:tick`, auto mode in round transitions, iOS fullscreen rule, file map.

## [1.10.0] - 2026-12-13

_PR [#23](https://github.com/rifatcan98/sehirler-yarisiyor/pull/23)_

### Added
- **Answers to game questions on screen (ROADMAP Phase A):** comments that ask how the game works ("nasıl oynanıyor?", "ne yapıyoruz", "şehir nasıl seçilir?", "kuralları anlamadım", "hediye ne işe yarıyor?") get an answer at the top edge of the map, addressed to the viewer by name: "💬 Zeynep, şöyle oynanır: 1️⃣ Yoruma şehrini yaz (İzmir, 34) · 2️⃣ Beğen · 3️⃣ Hediye gönder = ev", or for a viewer who already has a team "Ali, İzmir takımındasın! ❤️ Beğen ve 🎁 hediye gönder: İzmir'e ev kurulur". The comment itself is never quoted; the "Nasıl oynanır?" card opens with it (at most once a minute); the same viewer is answered at most once per 5 minutes. Detection runs on the server (`server/chat-intents.js`, `isGameQuestion()`, Turkish matching through `normalizeTurkishText()`, deliberately conservative: "nasılsın", "ne güzel oyun", "oyun güzel mi?" or city names are not questions).
- **"Şehrini yaz" call-outs (ROADMAP Phase A):** viewers who entered, commented or liked but have not picked a city after 60 seconds are named on screen: "📣 Zeynep, Mert: şehrinizi yazın! 👉 Yoruma şehrinizi yazın (İzmir, 34), takımınıza katılın". The server picks them every 20 seconds (`engine.nextCityCallout()`, WS `viewer:callout`, the same names on every screen): at most 3 names, each at most twice per round, viewers not named yet first, only viewers active in the last 5 minutes, never on the champion screen; the per-round counts are saved with the game.
- **One notification slot with priorities** (`public/js/onboarding.js`): question answer › welcome › call-out, at most one notification per 8 seconds, each kind with its own icon and colour (💬 gold, 👋 teal, 📣 coral). While a notification is on screen the rules card moves to the bottom of the map, so the two never overlap.
- `chat:message` / `GET /api/comments` entries carry `isQuestion` and the viewer's team after the comment (`playerCityCode`, `playerCityName`); `createAppServer({ calloutIntervalMs })` (`0` turns the timer off); engine options `calloutMinAgeMs`, `calloutActiveWithinMs`, `calloutMaxNames`, `calloutMaxPerRound`.
- **Tests:** `isGameQuestion()` against 15 questions and 20 ordinary messages; `chat:message` fields; `nextCityCallout()` (60 s, max 3, twice per round, fair rotation, active only, joined viewers excluded, champion screen, persistence); the server timer broadcasts `viewer:callout`; answer / call-out texts and priorities; 6 new screen tests (answer and call-out inside the map, covering nothing, in every layout; the question also opens the rules card). The new screen test caught the long call-out overlapping the rules card in 9:16 before release.

### Changed
- The Streamer Panel button **Hoş geldin mesajları** is now **Karşılama bildirimleri** and `?welcome=0` switches off all three notifications (welcome, question answers, call-outs).

### Docs
- `README.md`: question answers and call-outs in "Yeni İzleyici Karşılama", panel button name. `ROADMAP.md`: Phase A complete (`v1.10.0`). `AGENTS.md`: `chat:message` fields, `viewer:callout`, `server/chat-intents.js`, call-out options and persistence, notification priorities.

## [1.9.0] - 2026-12-13

_PR [#22](https://github.com/rifatcan98/sehirler-yarisiyor/pull/22)_

### Added
- **Newcomer onboarding on screen, ROADMAP Phase A (`public/js/onboarding.js`):** viewers who open the LIVE for the first time see how to play without the streamer repeating the rules. Everything happens on our own overlay; nothing is posted to TikTok.
  - **"Nasıl oynanır?" rules card** over the map in every layout: 🏙️ write your city (`İzmir, 34`), ❤️ like (first like of the round +1 house, every 100 likes per city +1), 🎁 send gifts (🌹 +1 · 🍩 +10 · 🦁 +250), 🏆 the city with the most houses wins. It stays on while the board is empty (start of a round) and then comes back every 3 minutes for 12 seconds; not during the champion screen; iPad keeps its permanent how-to card, now filled from the same rules.
  - **Rotating how-to lines:** the 16:9 "KATIL" pill rotates through seven short rules (likes, gift values, follow/share, sabotage & shield, golden minute, team fire) every 8 seconds; the 9:16 ticker shows one every 30 seconds for 7 seconds and then goes back to the live event (a new event always wins).
  - **Welcome toast** (`viewer:enter`, now also used by the game screen): "👋 Hoş geldin Ali! 👉 Şehrini yorumlara yaz, takımına katıl" at the top edge of the map; viewers entering together are greeted together ("Hoş geldiniz Ali, Ece ve 3 kişi daha!"), at most one toast per 8 seconds, the same viewer at most once per 10 minutes, returning viewers with their city ("İzmir takımı seni bekliyor"). It never covers the top-3 cards, the gift strip or the ticker, hides the close-race banner while it is shown and gives way to a takeover alert.
  - **Settings:** Streamer Panel buttons **Hoş geldin mesajları** / **Kurallar kartı** (saved in the browser); `?welcome=0` / `?howto=0` for OBS and phones, carried into the copied OBS link when switched off.
- **Tests:** the on-screen rules are checked against the engine (gift values, like/follow/share rewards, storm/meteor damage, shield seconds, golden minute, team fire) and the example comments really join a city; welcome batching, rate limit and repeat rules (`tests/frontend-helpers.test.js`). Screen tests: in all six layouts the rules card and the welcome toast stay inside the map and cover neither the cards, header, gift strip nor ticker; `?welcome=0&howto=0` and the panel buttons work (`tests/ui/screens.test.js`, 15 screen tests).

### Fixed
- The welcome queue folds the Turkish dotless `ı` like the server, so `ALI` and `ali` are one viewer (caught by the new tests).

### Docs
- `README.md`: "Yeni İzleyici Karşılama" section, `welcome` / `howto` URL parameters, project tree. `ROADMAP.md`: Phase A welcome toast and rotating how-to shipped (`v1.9.0`), rules card added. `AGENTS.md`: onboarding module, rules single source (`HOW_TO_STEPS` / `HOW_TO_TIPS`), `viewer:enter` on the game screen, URL parameters, file map.

## [1.8.4] - 2026-12-13

_PR [#21](https://github.com/rifatcan98/sehirler-yarisiyor/pull/21)_

### Added
- **Automated screen tests (`tests/ui/screens.test.js`, `npm run test:ui`):** every broadcast layout (16:9 studio, OBS 9:16 1080×1920, 9:16 in a wide window, phone landscape and portrait after "Yayına Başla", iPad landscape) and the admin panel open in a real headless Chromium. Checked: no console errors or `[ws] … işlenirken hata` lines, all 81 provinces drawn, no `[hidden]` element shown, header / podium / gift strip / ticker / banners / champion card inside the stage and the screen (nothing cropped in OBS or on the phone), gift legend rows on one line, no overflowing gift chips, every class in the markup has a CSS rule (catches renamed selectors that leave a component unstyled), the takeover banner hides the close-race banner and both stay on stage, iPad shows "Nasıl oynanır?", and the admin scenarios run on an empty board. Each check was verified against the bugs fixed in `1.8.1` (double sound icon, wrapped gift row, overlapping banners, crashing scenarios, oversized banner, `.gift-chip` / `.takeover-*` class mismatches): all are caught.
- **PR workflow runs the screen tests** (`.github/workflows/pr-tests.yml`): installs Chromium (`npx playwright-core install --with-deps chromium`) and runs `npm run test:ui` with `UI_TESTS_REQUIRED=1`, so a missing browser fails instead of skipping; a PR whose screens break is not auto-merged. Job timeout 10 → 15 min.
- `playwright-core` `1.63.0` as a **dev dependency** (pure JS, downloads no browser on `npm install`). Locally the screen tests skip with a hint when no Chromium is installed (`npx playwright-core install chromium`, or `CHROMIUM_PATH`); `npm test` stays browser-free.

### Docs
- `AGENTS.md`: screen tests in the file map and §5, `npm run test:ui` required for UI changes, the dev dependency note in §2.1, the class allowlist rule. `README.md`: `npm run test:ui` in the developer commands and project tree. `ROADMAP.md`: quality pass lists `v1.8.4`. PR template: screen test checkbox.

## [1.8.3] - 2026-12-13

_PR [#20](https://github.com/rifatcan98/sehirler-yarisiyor/pull/20)_

### Added
- **Release rules are enforced (`scripts/check-release.js`, `tests/release.test.js`, `.github/workflows/pr-tests.yml`):** Every PR must add its own CHANGELOG entry and raise the version by exactly one step: PATCH (`1.2.3` → `1.2.4`) for fixes and small updates, MINOR (`1.3.0`, patch back to 0) for medium-sized updates, MAJOR (`2.0.0`, minor and patch back to 0) for big updates. `npm test` fails when the CHANGELOG, `package.json` and `package-lock.json` disagree, when a version is skipped or undated, or when changes are parked under `[Unreleased]`; the PR workflow also fails when the version is not one step above `main`. `npm run release:check` runs the same check locally.
- **Documentation rule (AGENTS.md §2.4, mandatory):** every change is recorded where it belongs, in the same PR: CHANGELOG (always), README (anything users or streamers see or do), ROADMAP (planned or completed milestones), AGENTS.md (contracts, file map, rules). A pull request template (`.github/pull_request_template.md`) repeats the checklist.

### Changed
- **CHANGELOG split per PR:** the changes of PRs #9–#19, which had piled up under `[Unreleased]` while the version stayed `1.2.0`, now have their own versions (`1.2.1` … `1.8.2`) following the rules above; #9 and #19 had no entry at all.
- **One version source:** the server reads its version (`/api/health`, start banner) from `package.json` instead of a hard-coded copy; `package-lock.json` had fallen behind at `1.1.2` and is in sync again.
- **README:** the plate rule after a command word (`!` / `/` needed), the admin / phone / TikTok LIVE Studio features in the feature list, an up-to-date project tree (all five test files, `network.js`, `check-release.js`) and a short contribution section.
- **ROADMAP:** planned milestones no longer carry version numbers (`v1.3`, `v1.4`, `v2.0` would collide with the per-PR versions); completed items name the version that shipped them.

## [1.8.2] - 2026-12-13

_PR [#19](https://github.com/rifatcan98/sehirler-yarisiyor/pull/19)_

### Added
- **Tests for the remaining audit gaps:** the macOS `.tgz` cloudflared download through a real gzip stream (folder entry, ustar prefix, broken archives); a known viewer arriving under a new TikTok id (one first-like house, shared follow cap); social limits, the first-like flag, shields and team fire surviving a restart; the Demo Bot (every bot comment matches a city, every bot gift is in the catalog, start/stop/speed, 1500-tick chaos run within `MAX_SIM_VIEWERS`); `withDative()` vowel harmony for all 81 provinces (`tests/frontend-helpers.test.js`). Each new test was checked to fail when the code it covers is broken.

### Changed
- `scripts/tunnel.js`: unpacking the download moved into `unpackCloudflared()` (same behaviour). `server/simulator.js`: `WEIGHTED_GIFTS` and `FEATURED_CITY_COMMENTS` exported read-only (`Object.freeze`). `AGENTS.md` file map lists the new test file.

## [1.8.1] - 2026-12-13

_PR [#18](https://github.com/rifatcan98/sehirler-yarisiyor/pull/18)_

### Fixed
- **Code & QA audit fixes (broadcast):** 9:16 gift strip was unstyled (`.gift-chip`), the gift legend reward wrapped to a second row and tier tags lost their badge colours, the takeover banner ran its text into one line, the close-race banner overlapped the takeover alert, the champion screen covered the streamer drawer, the map tooltip's "En İyi İnşaatçı" showed the last builder instead of the mayor, no `vw` inside the scaled 9:16 stage, both sound icons were drawn at once and the admin "Kes" button never hid (`[hidden]` now always wins over classes).
- **Game & chat:** "il 1. sırada" / "şehir 10 numara" no longer join a city (a plate after a command word needs `!` or `/`); no fake takeover after sabotage drops every city to 0; an ignored gift no longer starts the timer; `Istanbul_34` and `istanbul_34` are one viewer; a viewer merged under a new TikTok id keeps the mayor title and counts once for team fire; Turkish gift names match in any case (`FIRTINA`).
- **TikTok link:** a slow earlier connect can no longer mark the bridge connected to the wrong room, and a disconnected connection can no longer feed events or errors.
- **Server:** `GET /api/viewers?sort=hasOwnProperty` no longer returns 500; gifts queued between rounds and likes that build nothing are auto-saved; a state saved between rounds restores with the timer paused; `npm run tunnel` finds the URL even when cloudflared's output is split across chunks; `POST /api/game/reset` returns `publicUrl`; non-numeric `PORT` falls back to 3000.
- **Admin:** scenarios no longer crash on an empty board; the audience view ignores stale answers, keeps focus (time cells update in place), fetches missed comments after a reconnect, refreshes on likes that build nothing (new WS event `viewer:activity`) and shows the selected viewer's team even when filtered out.
- **Map & accessibility:** the house counter pill grows with the number and is centred, leader label highlight, switching city lowers the old city's player count, top-3 paths are only re-ordered when the order changes (no hover flicker), fizzled sabotage is silent, phone rotation / browser bar changes rescale the stage, the 9:16 letterbox keeps the studio colour, and drawer / bot / rotate-prompt ARIA states follow the UI.

## [1.8.0] - 2026-12-13

_PR [#17](https://github.com/rifatcan98/sehirler-yarisiyor/pull/17)_

### Added
- **Admin "İzleyiciler & Yorumlar" screen (`public/js/admin-viewers.js`, `GET /api/viewers`, `GET /api/comments`):** A second admin tab lists everyone the stream has seen (entered the LIVE, commented, liked or gifted; joined a city or not) with avatar, nickname, city, comment / like / gift / coin / house counts, last activity and last comment; search, filters (joined, without a city, live, test) and sorting; a detail card with the viewer's recent comments, a "who has no city yet" tip and **Bu izleyici olarak test et**; and the full live chat (also comments without a city) with join badges. New WebSocket events `chat:message` and `viewer:enter`; TikTok LIVE entries (`WebcastEvent.MEMBER`) are logged. The audience log survives round resets and restarts. New test scenario "Yeni gelenler" and `POST /api/simulate/enter`.
- **First like = free house:** a viewer who joined a city now gets **+1 house for their first like of each round** (on top of the city-wide 100 likes = +1 house). Game screen, admin and README texts updated.
- **iPad landscape broadcast:** the landscape phone mode fills 4:3 iPad screens; on these taller stages the right column shows a "Nasıl oynanır?" card for newcomers, and the takeover / close-race banners are centred over the map instead of covering the top-3 cards.
- **ROADMAP: newcomer onboarding plan** (on-screen welcome, how-to, call-outs and question bubbles; streamer tools; optional browser voice) within TikTok's rules (no automated chat posting).

### Fixed
- **The same viewer appeared twice (`server/game-engine.js`):** Live TikTok messages do not always carry the same id field for one person, so a comment and a gift from one viewer could create two players in the same city (doubling the city's player count). An unknown id whose username already plays now resolves to that viewer (remembered as an alias), and saved duplicates are merged on restart.

## [1.7.1] - 2026-12-12

_PR [#16](https://github.com/rifatcan98/sehirler-yarisiyor/pull/16)_

### Fixed
- **Live viewers could not join: comments, likes and gifts were ignored (`server/tiktok-bridge.js`):** tiktok-live-connector 2.6 emits raw `tiktok-live-proto/v3` messages, where the chat text is `content` (was `comment`), the handle is `user.displayId` (was `user.uniqueId`), the id is `user.idStr` (was `user.userId`), the like batch is `count` (was `likeCount`) and gift details are in `gift` (was `giftDetails`). The bridge read only the old names, so every comment arrived empty and was dropped (nobody could pick a city), every like/follow/share was discarded for lack of a username and every gift was credited to one placeholder viewer "izleyici". The bridge now reads both shapes through `extractTikTokUser()`, and the server window prints the first comment / gift / like received after connecting, so the streamer can see that TikTok events arrive.

## [1.7.0] - 2026-12-12

_PR [#15](https://github.com/rifatcan98/sehirler-yarisiyor/pull/15)_

### Added
- **Landscape phone broadcast (default for `?phone=1`):** TikTok's mobile gaming LIVE broadcasts the phone screen sideways, so the phone mode now opens in landscape: a big map on the left, the top 3 cities and gift values on the right, the header on top and the ticker at the bottom, scaled to fill the whole phone screen (746.67 × 420 design stretched to the phone's aspect ratio). Fullscreen locks the screen to landscape where the browser allows it, a "Telefonu yan çevirin" prompt appears while the phone is held upright, the start card gets a two-column layout on short landscape screens and the home-screen app is landscape. The Streamer Panel's phone QR code has a **Yatay (oyun modu) / Dikey** choice; `?phone=1&orient=portrait` keeps the vertical 9:16 phone broadcast.

## [1.6.0] - 2026-12-12

_PR [#14](https://github.com/rifatcan98/sehirler-yarisiyor/pull/14)_

### Added
- **Phone broadcast mode (`?phone=1`, `public/js/phone-mode.js`):** For streamers who go LIVE from the TikTok phone app with screen sharing instead of TikTok LIVE Studio. The phone browser shows the 9:16 broadcast filling the whole screen (the stage is scaled to the phone and stretched to its taller aspect ratio, keeping proportional safe zones). A start card lists the steps (Do Not Disturb, start the screen-share LIVE, come back) and disappears on "Yayına Başla"; it enters fullscreen where possible (Android Chrome, re-entered on the next tap), keeps the screen awake with the Screen Wake Lock API on https, explains "Ana Ekrana Ekle" on iPhone, can turn on sound effects, and stops stray touches from opening map tooltips.
- **Home-screen app (`public/manifest.webmanifest`, `public/icons/`):** "Ana Ekrana Ekle" opens the phone mode without browser bars (Android fullscreen, iOS `apple-mobile-web-app-capable`).
- **Phone link + QR code in the Streamer Panel (`public/js/qr-code.js`, `GET /api/network`, `server/network.js`):** The panel shows the phone link for the same Wi-Fi (and the tunnel link when `npm run tunnel` is used) as a QR code to scan with the phone camera. The QR encoder is dependency-free. `/api/network` answers only the streamer's own PC, so private network addresses are never shown through the tunnel. `npm start` and `npm run tunnel` also print the phone links.

## [1.5.0] - 2026-12-12

_PR [#13](https://github.com/rifatcan98/sehirler-yarisiyor/pull/13)_

### Added
- **TikTok LIVE Studio support through Cloudflare Tunnel (`npm run tunnel`, `scripts/tunnel.js`):** TikTok LIVE Studio's Link source refuses `localhost`, so one command now opens a free Cloudflare quick tunnel (`https://*.trycloudflare.com`), starts the game server and prints the 9:16 links (dark, transparent, chroma). `cloudflared` is found on `PATH` (winget / Homebrew) or downloaded automatically from the official GitHub release for Windows, macOS (Intel / Apple Silicon) and Linux, with a SHA-256 check. A fixed address is supported with a named tunnel (`CLOUDFLARE_TUNNEL_TOKEN` + `PUBLIC_URL`). Ctrl+C stops the tunnel and the server together (the server still saves its state).
- **Double-click launchers:** `TikTok-Studio-Baslat.bat` (Windows) and `TikTok-Studio-Baslat.command` (macOS) install dependencies on first run and start the tunnel.
- **TikTok LIVE Studio link in the Streamer Panel:** When started through the tunnel, the server knows its public address (`PUBLIC_URL`, exposed as `publicUrl` in `/api/health` and `state:sync`) and the panel shows a copyable TikTok LIVE Studio link.

### Security
- **Tunnel traffic counted as the streamer's own PC (`server/security.js`):** A tunnel client (Cloudflare Tunnel, ngrok) runs on the streamer's computer, so internet requests reached the server from `127.0.0.1` and skipped the control guard: anyone with the public link could have reset the round or sent fake gifts. Requests with proxy headers (`cf-connecting-ip`, `x-forwarded-for`, ...) are no longer treated as local and need `ADMIN_TOKEN`; viewing the game through the link still works.

## [1.4.0] - 2026-12-12

_PR [#12](https://github.com/rifatcan98/sehirler-yarisiyor/pull/12)_

### Added
- **Admin / Test Panel at `/admin` (`public/admin.html`, `public/css/admin.css`, `public/js/admin.js`):** A full-page testing cockpit next to the broadcast. Pick any viewer (or add a `test_` viewer with a city) and act as them: comments, gifts ×1/×5/×10/×50, likes, follows and shares. Sabotage defaults to automatic targeting, exactly as on TikTok, with an optional fixed target for tests. After each action the panel explains what the server did (houses added and multipliers, who the meteor hit, shield blocks, fizzles, gifts queued during the champion screen, takeovers). Ten one-click scenarios (four-city start, close race, leadership change, meteor on the leader, shield block, team fire, golden minute, crowd join, like rain, round end + gift queue), round/timer/bot/TikTok controls with a two-click reset, a live 9:16 / 16:9 preview, the leaderboard and a filterable, pausable event log with raw JSON. Linked from the Streamer Panel ("Gelişmiş test paneli").
- **`GET /api/players?limit=&search=` (`server/index.js`, `GameEngine.getPlayers()`):** Lists viewers and their city, newest first, with `tr-TR` case-insensitive search by username, nickname or city.

### Changed
- `captureAdminToken()` moved to `public/js/admin-token.js` so the game screen and the admin panel share it.

## [1.3.0] - 2026-12-12

_PR [#11](https://github.com/rifatcan98/sehirler-yarisiyor/pull/11)_

### Changed
- **9:16 fills the whole OBS frame (`public/js/stage-scaler.js`, `public/css/layout.css`):** The 9:16 TikTok view was capped at 480 px wide, so in the recommended `1080 × 1920` OBS Browser Source it filled only 44% of the frame and text was too small to read on TikTok. The 9:16 layout is now drawn on a fixed 480 × 853 stage and scaled to fit (×2.25 at 1080 × 1920, ×1.5 at 720 × 1280, also in desktop previews), keeping the same composition and safe zones. The takeover, close-race and champion overlays and the streamer drawer scale with it; phones keep the fluid layout.
- **#1 takeover banner in 9:16 below TikTok's top bar:** It sat at the very top of the frame, under TikTok's streamer bar; it now appears just below the header, inside the safe zone.
- The 9:16 gift strip and ticker now use the same 10 px side inset as the rest of the layout instead of touching the frame edge.

### Fixed
- **`bg=transparent` was opaque in OBS (`public/css/layout.css`, `public/js/streamer-panel.js`):** The `<html>` element kept its navy background, so the "transparent" overlay covered the whole camera scene. `<html>` now follows the transparent / chroma background mode too.
- **Map tooltip position while the 9:16 stage is scaled (`public/js/map-renderer.js`).**

## [1.2.2] - 2026-12-12

_PR [#10](https://github.com/rifatcan98/sehirler-yarisiyor/pull/10)_

### Fixed
- **Server crash from a single bad WebSocket frame (`server/index.js`):** WebSocket clients had no `error` listener, so one malformed frame (for example a client frame without the mask bit, sent by any device on the same Wi-Fi or a buggy tool) killed the whole Node process in the middle of a broadcast. A faulty client now only loses its own connection; client messages are also capped at 64 KB.
- **Clear message when the port is already in use (`server/index.js`):** Starting the game twice printed a raw `EADDRINUSE` stack trace; it now explains in Turkish that the game is probably already open and how to pick another port, then exits.
- **`+Ev` badges far from their province in 9:16 (`public/js/map-renderer.js`):** Floating `+Ev`, sabotage and shield badges (and the keyboard-focus tooltip) were positioned as a percentage of the map wrapper, but the SVG map is letterboxed inside it. In the 9:16 OBS view a gift to İstanbul showed its badge almost 200 px above the city. Positions now follow the map's real drawing area in every layout.
- **`GameEngine.handleSocial()` hardening (`server/game-engine.js`):** Only own reward rules (`like`, `follow`, `share`) are accepted; a type such as `__proto__` or `constructor` used to turn a city's houses into `NaN`. Not reachable through the REST API or TikTok bridge today, but the engine no longer relies on that.

## [1.2.1] - 2026-12-11

_PR [#9](https://github.com/rifatcan98/sehirler-yarisiyor/pull/9)_

### Added
- **GitHub Actions (`.github/workflows/pr-tests.yml`, `.github/workflows/auto-merge.yml`):** every pull request to `main` runs `npm ci` + `npm test` on Node 20, and a PR whose tests pass is squash-merged automatically.

## [1.2.0] - 2026-12-11

### Added
- **Auto-Save & Restore (`server/state-store.js`, `server/game-engine.js`, `server/index.js`):** The full game (round, houses, players and their cities, mayors, builders, win history, feed, queued gifts, timer) is saved to `data/state.json` and restored on `npm start`, so a closed terminal or crash no longer wipes a live broadcast. Writes are throttled (max one every 2 s), atomic (temp file + rename, with a Windows fallback) and flushed on shutdown; a corrupt file is moved aside instead of blocking startup. The timer comes back paused. `PERSIST=0` disables it, `STATE_FILE` changes the path; `/api/health` reports `persistence`.
- **Likes, Follows & Shares (`server/tiktok-bridge.js`, `server/game-engine.js`):** Free TikTok interactions now count. Every 100 likes in a city add `+1 Ev`, a follow adds `+1 Ev` (once per round) and a share `+1 Ev` (up to 3 per round); each viewer can contribute up to 2000 likes per round. Only viewers who chose a city are rewarded, and these bonuses never count toward builder rankings or mayors. They appear in the live feed and ticker (`❤️ Beğeni`, `➕ Takip`, `🔁 Paylaşım`), in the gift guide, and the Demo Bot sends them too.
- **`POST /api/simulate/social`** and `❤️ 100 Beğeni` / `➕ Takip` / `🔁 Paylaşım` test buttons in the Streamer Panel.

### Security
- **Protected Control Endpoints (`server/security.js`):** Previously anyone on the same Wi-Fi could reset the round, connect a different TikTok account or send fake gifts, and any web page open on the streamer's PC could reset the round with a simple form post. Control requests (`POST /api/*`) are now accepted only from the streamer's own computer or with `ADMIN_TOKEN` (`?admin=ANAHTAR` once in the browser), and cross-site requests are always refused. The OBS overlay, `/api/state` and the WebSocket remain readable from other devices. Refused actions show a notice in the panel.

## [1.1.2] - 2026-12-11

### Fixed
- **Sabotage & Shield UI Crash (`public/js/map-renderer.js`, `public/js/ws-client.js`):** Every `city:sabotage` / `city:shield` event threw `this.activeBursts.add is not a function`, so the leaderboard, live feed, ticker and sound were never updated after a Fırtına, Meteor or Kalkan. Tactical bursts now share the capped `+Ev` burst pool, and `ws-client.js` logs handler exceptions instead of hiding them as "malformed frames".
- **Chat Command False Positives (`server/cities-data.js`):** Command keywords now require a separator, so ordinary chat such as `sehirde 5 kisiyiz` (→ Amasya), `ilk 34 yorum` (→ İstanbul) or `katilmak istiyorum 61` no longer joins a city. Commands are matched case-insensitively with Turkish rules (`!KATİL 34`), and plate numbers are only accepted as the first command argument.
- **Self-Sabotage (`server/game-engine.js`):** A Fırtına/Meteor sent while the sender's city was the only city with houses destroyed the sender's own houses. It now fizzles (`fizzled: true`, shown as `HEDEF YOK`). An explicit sabotage `cityCode` is treated as the target only — it no longer registers a brand-new viewer as a member of the city they attacked.
- **Lost Gifts Between Rounds (`server/game-engine.js`):** Gifts received while the `Tur Şampiyonu` overlay was shown were applied to the finished round and wiped seconds later. They are now queued and replayed at the start of the next round; viewers also keep their chosen city across rounds instead of being randomly re-assigned. Changing the timer during the overlay starts the next round immediately.
- **`2x ALTIN` Badge Always Visible (`public/css/components.css`):** The `hidden` attribute was overridden by `display: inline-flex`.
- **Turkish Grammar (`public/js/hud-controller.js`):** City-name suffixes follow vowel harmony (`İzmir'e`, `Ankara'ya`, `Rize'ye`) instead of a hard-coded `'a`; sabotage ticker uses the actual gift emoji.
- **Manual Gift City Field (`server/game-engine.js`, `public/index.html`):** Accepts city names and aliases (`İzmir`, `urfa`) as well as plate codes, as its label already promised. Parmak Kalp emoji unified to `🫰`.
- **Demo Bot (`server/simulator.js`):** Caps distinct bot viewers at `150` so long chaos sessions don't grow the player list without bound.

### Docs
- `AGENTS.md`: documented `/api/game/timer`, `city:sabotage`, `city:shield`, `timer:tick`, `round:ended`, round-transition rules and `sound-fx.js`. `ROADMAP.md`: marked the shipped v1.1 Competition Pack as completed and renumbered upcoming phases. `README.md`: listed the competition features.

## [1.1.1] - 2026-12-11

### Fixed
- **Builder vs. City Score Consistency (`server/game-engine.js`, `public/js/hud-controller.js`):** `En İyi İnşaatçılar` now exposes `currentCityHouses` and `citiesCount`, always displaying each builder's highest-contribution primary city so totals never appear contradictory. Also fixed `giftsSent` badge rendering.
- **Primary City & Feed Quantity Accuracy (`server/game-engine.js`, `server/simulator.js`, `public/js/hud-controller.js`):** `Canlı Akış` displays exact `repeatCount` (`×N`) matching `+Ev` instead of cumulative 12s `combo`; Demo Bot viewers stay 100% loyal to their city; and `👑 Belediye Başkanı` sits on a dedicated non-truncated row.
- **HUD Polish (`public/js/hud-controller.js`, `public/js/app.js`, `public/css/components.css`, `server/index.js`):** Fixed duplicate `TUR Tur #1` header label (now `TUR #1`), synced `DEMO BOT AKTİF` status pill immediately on `?demo=1`, balanced right-sidebar height so `Hediye & Yapı Rehberi` is never clipped, and printed `v1.1.1` in the server startup banner.

## [1.1.0] - 2026-12-11

### Added
- **Competition & Tension Pack (`server/`, `public/`):**
  - **Round Timer & 2x Golden Minute (`Altın Dakika`):** Configurable countdown rounds (`3 dk`, `5 dk`, `10 dk`, `Sınırsız`) with automatic `2x` gift multiplier during the final 60 seconds, `POST /api/game/timer` REST endpoint, `timer:tick` / `round:ended` WebSocket events, Round Champion victory overlay (`Tur Şampiyonu` + `MVP`), and cross-round championship win streaks (`🏆` / `🔥`).
  - **Tactical Sabotage & City Shield Gifts:** Added `storm` (`⛈️ Fırtına`, `-5 Ev` against `#1`), `meteor` (`☄️ Meteor`, `-25 Ev` against `#1`), and `shield` (`🛡️ Kalkan`, `30 sn` sabotage immunity) with `city:sabotage` / `city:shield` WebSocket events, map strike/shield flashes, floating tactical bursts, and Web Audio sound effects.
  - **City Mayors (`Belediye Başkanı`):** Each province tracks its top individual builder (`👑 @username`) directly in the Top Cities leaderboard.
  - **Team Combo Fire (`🔥 1.5x`):** When 3+ distinct viewers build in the same city within 20 seconds, the city ignites for 25 seconds with a `1.5x` house multiplier (stacks with Golden Minute).
  - **Close-Race Tension Banner (`KRİTİK FARK!`):** Automatically displays a pulsing tension bar whenever `#2` closes within `10` houses of `#1`.
  - Updated Demo Bot (`server/simulator.js`), Gift Legend, Streamer Panel quick actions, and unit test suite (`tests/game-engine.test.js`).

## [1.0.0] - 2026-12-11

### Added
- **Backend & Real-Time Game Engine (`server/`):**
  - Complete 81 Turkish provinces catalog (`01` Adana through `81` Düzce) with official Turkish names, plate codes, regions, and common aliases (`server/cities-data.js`).
  - `tr-TR` locale-aware comment parser supporting plain city names, `!katil` / `!katıl` / `!sehir` / `!şehir` commands, plate codes, and aliases without partial-word false positives.
  - Gift-to-house progression engine (`server/gift-catalog.js`, `server/game-engine.js`) with 5 visual building tiers (`kulube`, `ev`, `apartman`, `gokdelen`, `anit`), 6 city levels (`Boş` → `Başkent`), builder combo tracking, Top Cities & Top Builders leaderboards, and `#1` takeover detection (`city:takeover`).
  - TikTok Live connector bridge (`server/tiktok-bridge.js`) wrapping `tiktok-live-connector` v2 with streak-delta deduplication (`giftType === 1`) and graceful connection status updates.
  - Built-in Turkish Demo Bot simulator (`server/simulator.js`) with 4 speed presets (`slow`, `normal`, `fast`, `chaos`).
  - Express HTTP static + REST API (`/api/health`, `/api/state`, `/api/tiktok/*`, `/api/simulate/*`, `/api/game/reset`) and WebSocket broadcast server (`server/index.js`) with exportable `createAppServer()` factory.
- **Interactive Frontend & OBS Broadcast UI (`public/`):**
  - Accurate 81-province Turkey SVG map (`viewBox="0 0 1007.478 527.323"`) with choropleth level fills, building badges, Top-3 crowns, and GPU-composited `+Ev` burst animations.
  - Studio (`16:9`) and TikTok Live vertical (`9:16`) broadcast layouts with safe-zone support, OBS clean overlay (`?obs=1`), transparent (`?bg=transparent`), and chroma-key (`?bg=chroma`) modes.
  - Live leaderboards, activity ticker, gift legend, takeover banners, and collapsible Streamer Control Panel.
- **Cross-Platform Tooling, Tests & Documentation:**
  - Pure ESM (`"type": "module"`), Node `>=20.0.0`, zero native C++ dependencies (`express`, `ws`, `tiktok-live-connector` only), LF `.gitattributes`, and `.editorconfig` for seamless Windows 10/11 and macOS execution.
  - Automated unit and REST/WebSocket integration test suite (`tests/game-engine.test.js`) powered by built-in `node --test`.
  - Complete Turkish & developer setup guide (`README.md`), AI contributor guide (`AGENTS.md`), and phased roadmap (`ROADMAP.md`).
