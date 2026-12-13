# AGENTS.md — AI Coding Agent Guide for `sehirler-yarisiyor`

This document equips future AI coding agents and human contributors with the exact architectural invariants, Turkish locale rules, cross-platform constraints, API/WebSocket contracts, and verification commands for **Şehirler Yarışıyor**.

---

## 0. Starting a New Session (read first)

Every feature or fix is done in its **own new chat session**, which starts with no memory of earlier ones. This file is that memory: it is loaded automatically (`CLAUDE.md` imports it). Keep it current so the next session never has to rediscover anything.

**To save tokens:** do not read the whole repository. Use §3 (file map) and §4 (contracts) to find the 1–3 files a task touches, then `grep` / read only those parts. `CHANGELOG.md` and `ROADMAP.md` are long; read only their top / the relevant section.

**Checklist for every task:**
1. `git fetch origin main` and start from the latest `main` (earlier sessions' PRs are auto-merged there; the new work goes on this session's `claude/...` branch).
2. `npm install` if `node_modules/` is missing. For screen tests in a cloud session: `CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:ui` (no browser download needed).
3. Make the change + tests (§5). `server/` changes → `tests/game-engine.test.js` (or the matching test file); `public/` changes → `npm run test:ui` must pass.
4. Version bump (one step, §2.4): `npm version X.Y.Z --no-git-tag-version`. Current version: `package.json`.
5. Docs in the same PR (§2.4 table): `CHANGELOG.md` always; `README.md` (Turkish, user-facing), `ROADMAP.md`, `AGENTS.md` when they apply. The CHANGELOG entry names the PR number: the next number after the highest open/merged PR (`gh api "repos/rifatcan98/sehirler-yarisiyor/pulls?state=all&per_page=1"`).
6. `npm test` and `npm run release:check` pass → commit → push → PR to `main` (template: `.github/pull_request_template.md`, Turkish). PRs are squash-merged automatically when the checks pass, so push only finished work.
7. **Learned something the next session must know** (a gotcha, a new rule, a new file, a new contract)? Write it here in the right section in the same PR. Short, factual, no history.

**Conventions:** user-facing text (UI, README, PR template) is Turkish; code, comments, AGENTS.md, ROADMAP and CHANGELOG are English. Commit titles: `feat|fix|docs|test: … (vX.Y.Z)`.

---

## 1. Project Overview

**Şehirler Yarışıyor** is a real-time, zero-bundler interactive TikTok Live game built on Node.js (`>=20.0.0`, pure ESM) and vanilla browser ES Modules. Viewers join one of Turkey's 81 provinces via chat comments and send TikTok gifts to construct buildings (`kulube` → `ev` → `apartman` → `gokdelen` → `anit`), level up cities (`Boş` → `Köy` → `Kasaba` → `İlçe` → `Metropol` → `Başkent`), and trigger `#1` leadership takeovers on a live SVG map designed for desktop Studio (`16:9`), TikTok vertical broadcasts (`9:16`), and OBS Studio Browser Sources.

---

## 2. Non-Negotiable Engineering Rules

### 2.1 Cross-Platform (Windows 10/11 + macOS)
1. **Pure ESM (`"type": "module"`), Node `>=20.0.0`:** Never mix CommonJS `require()` into `server/` or `tests/`.
2. **Zero Native C++ Dependencies:** Keep `package.json` strictly pure-JS (`express`, `ws`, `tiktok-live-connector`). Never introduce `node-gyp`, `canvas`, `sharp`, `better-sqlite3`, or platform-specific bundler binaries. The only dev dependency is `playwright-core` (pure JS, downloads no browser on `npm install`) for the screen tests; Chromium is installed separately and only where screen tests run.
3. **Pure Node npm Scripts:** Never use bash-only syntax (`rm -rf`, `export FOO=1`, `NODE_ENV=... cmd`) in `package.json`. Keep `start`, `dev`, and `test` runnable in Windows PowerShell, Command Prompt, and macOS zsh.
4. **Safe Path Handling:** Always construct filesystem paths with `path.join(...)` / `path.resolve(...)` and `fileURLToPath(import.meta.url)`.
5. **Line Endings:** Enforce LF (`\n`) via `.gitattributes` and `.editorconfig`.

### 2.2 Turkish Locale Rules (`tr-TR`)
- JavaScript's default `.toLowerCase()` corrupts Turkish `İ` (`U+0130` → `i\u0307`) and `I` (`U+0049` → `i` instead of `ı`).
- **Always** normalize Turkish user input via `normalizeTurkishText()` in `server/cities-data.js` (`.toLocaleLowerCase('tr-TR')` + combining mark stripping + canonical ASCII folding) for matching.
- **Always display** official Turkish orthography in UI and payloads (`İstanbul`, `İzmir`, `Şanlıurfa`, `Diyarbakır`, `Muğla`, `Çanakkale`, `Ağrı`, `Iğdır`, `Kırklareli`, `Gümüşhane`, `Kahramanmaraş`).
- **Prevent False Positives:** Short aliases (`ist`, `ank`, `ts`) must only match whole tokens, never substrings (e.g., `"bunu cok isterim"` must NOT match `ist`). Numeric plate codes (`01`–`81`) must only match standalone messages or explicit command arguments (`!katil 34`), never arbitrary numbers in sentences (`"34 yasindayim"`).

### 2.3 OBS Studio & Broadcast Performance
- Avoid heavy `backdrop-filter: blur()` over transparent OBS Browser Source backgrounds (causes dark compositing halos in OBS CEF).
- Keep SVG animations GPU-composited (`transform`, `opacity`), cap concurrent floating `+Ev` burst particles, and honor `@media (prefers-reduced-motion: reduce)`.
- Respect TikTok Live `9:16` safe zones (top ~12.5% streamer bar, bottom ~33% chat & gift area).
- The 9:16 layout is designed on a fixed `480 × 853.33px` stage. When the window fits it at scale ≥ 1, `stage-scaler.js` sets `data-stage="scaled"` and `--stage-scale`, and the stage is scaled with `transform` (fixed overlays then live inside the stage). Inside the scaled stage never use `vw`/`vh`/`dvh`: use stage pixels (e.g. `calc(853.333px * 0.125)` for the top safe zone). Narrower windows keep the fluid layout (`data-stage="fluid"`).
- **Phone broadcast mode (`?phone=1`, `data-phone="1"`):** for TikTok screen-share LIVE from the phone app. It forces `layout=9x16` + `obs=1`, always scales the stage (also below 1) and stretches its height to the phone's aspect via the inline `--stage-h` (`computePhoneStage()`). Scaled-stage CSS must therefore use `var(--stage-h, 853.333px)`, never a hard-coded `853.333px`. `phone-mode.js` shows a start card at `<body>` level (outside the stage), requests fullscreen / screen wake lock on the user's tap and sets `data-phone-live="1"`, after which the stage ignores pointer events. Phone mode is **landscape by default** (`data-orient="landscape"`; `?phone=1&orient=portrait` for vertical) because TikTok's mobile gaming LIVE streams the screen sideways: the layout stays `9x16` (compact components), but `.app-shell[data-layout="9x16"][data-orient="landscape"]` re-arranges them in a grid (map left; podium + gift strip right; header top; ticker bottom) on a 746.67 × 420 stage stretched to the phone via inline `--stage-w` / `--stage-h` (`computeLandscapeStage()`). **iOS Safari fullscreen draws a fixed "X" (exit) button top left that the page can neither hide nor cover, and TikTok broadcasts it:** on iPad / iPhone (not standalone) `planFullscreen()` therefore never requests fullscreen by default; the start card recommends "Ana Ekrana Ekle" (home-screen app: no X, no bars; use the stable LAN link) and offers Safari fullscreen as an opt-in checkbox (`localStorage` `sy_ios_fullscreen`). While iOS fullscreen is active, `data-ios-fullscreen="1"` (on `<html>` and `.app-shell`) pads `.brand-lockup` so the title is right of the X. While a landscape-mode phone is held upright, a CSS `(orientation: portrait)` prompt (`.phone-rotate`) covers the screen. Landscape stages at least `TALL_LANDSCAPE_STAGE_HEIGHT` (480) tall (iPad 4:3) get `data-stage-tall="1"` and show the `.howto-card` ("Nasıl oynanır?") in the right column; banners are centred over the map (`left: calc(50% - 104px)`).
- OBS background modes (`data-bg`) must also be set on `<html>`, which paints the page canvas; otherwise `bg=transparent` is opaque in OBS.
- **Newcomer onboarding (`public/js/onboarding.js`):** the game rules live **only** in `HOW_TO_STEPS` (rules card, iPad `.howto-card`) and `HOW_TO_TIPS` (rotating lines); `tests/frontend-helpers.test.js` checks their numbers against the engine and the gift catalog, so change both together. The rules card (`#rules-card`) and the welcome toast (`#welcome-toast`) live inside `.map-canvas-wrap` and must never cover the top-3 cards, header, gift strip or ticker (screen tests check it). One toast slot, by priority: answer to a game question (`chat:message.isQuestion`, `formatQuestionAnswer()`, never quotes the comment) › welcome (`viewer:enter`, batched/rate-limited by `WelcomeQueue`) › "şehrini yaz" call-out (`viewer:callout`, `formatCallout()`); at most one per `welcomeMinIntervalMs`. A shown toast sets `data-welcome="1"` on the app (hides the close-race banner, moves the rules card to the bottom of the map) and gives way to a takeover alert. Question detection lives on the server (`server/chat-intents.js`) so it uses `normalizeTurkishText()`; keep it conservative (a missed question costs nothing, a wrong answer is noise). Call-out candidates come from `engine.nextCityCallout(now)` (options `calloutMinAgeMs` 60 s, `calloutActiveWithinMs` 5 min, `calloutMaxNames` 3, `calloutMaxPerRound` 2; per-round `calloutCounts` are exported/imported). `?welcome=0` / `?howto=0` (and the Streamer Panel toggles, `localStorage` `sy_welcome` / `sy_howto`) switch them off; the copied OBS link carries a switched-off setting. Overlay only: never post to TikTok.

### 2.4 Documentation & Versioning (MANDATORY — never skip)
This rule is absolute: a change is not finished, and a PR is not ready, until its documentation is written **in the same PR**. "I will document it later", "it is only a small fix" and "the tests pass" are not exceptions.

1. **Every change goes where it belongs:**
   | Document | Must be updated when … |
   | --- | --- |
   | `CHANGELOG.md` | **always** — every PR, every change (features, fixes, refactors, tests, CI, docs) |
   | `README.md` | anything a user / streamer sees or does changes (features, commands, chat rules, setup, URLs, panels, troubleshooting, project tree) |
   | `ROADMAP.md` | a planned item ships (tick it and name the version), is added, changes or is dropped |
   | `AGENTS.md` | a REST / WebSocket contract, the file map, an invariant or a rule changes |
2. **Every PR raises the version by exactly one step** (`package.json` is the single source; `server/index.js` reads it):
   - **PATCH** `1.2.3` → `1.2.4`: fixes and small updates (also tests, CI, docs-only PRs).
   - **MINOR** `1.2.3` → `1.3.0`: medium-sized updates, e.g. a new feature, panel or mode; PATCH goes back to `0`.
   - **MAJOR** `1.2.3` → `2.0.0`: big updates (a redesign, breaking changes to saved state, REST/WS contracts or setup); MINOR and PATCH go back to `0`.
   - Change it with `npm version X.Y.Z --no-git-tag-version` so `package-lock.json` follows.
3. **CHANGELOG format:** a new `## [X.Y.Z] - YYYY-MM-DD` heading at the top, then `_PR [#N](https://github.com/rifatcan98/sehirler-yarisiyor/pull/N)_` and Keep a Changelog sections (`Added`, `Changed`, `Fixed`, `Security`, `Removed`, `Docs`). One bullet per user-visible change, naming the files. Never park changes under `[Unreleased]`, never edit or delete older version entries.
4. **Enforced:** `tests/release.test.js` (part of `npm test`) fails when the CHANGELOG, `package.json` and `package-lock.json` disagree, a step is skipped, an entry is undated or empty, or `[Unreleased]` has content. The PR workflow additionally runs `node scripts/check-release.js origin/main`, which fails when the version was not raised over `main`. Run `npm run release:check` before pushing. PRs are auto-merged when these checks pass (`.github/workflows/auto-merge.yml`), so push only when code **and** documentation are complete.

---

## 3. Repository File Map

```text
sehirler-yarisiyor/
├── .editorconfig                 # UTF-8, LF, 2-space indentation
├── .gitattributes                # Cross-platform LF normalization
├── .gitignore                    # Node/OS ignore rules
├── package.json                  # Pure ESM, Node >=20, 3 pure-JS deps (+ playwright-core dev dep for screen tests)
├── TikTok-Studio-Baslat.bat      # Windows double-click launcher → npm run tunnel (CRLF)
├── TikTok-Studio-Baslat.command  # macOS double-click launcher → npm run tunnel (chmod +x)
├── README.md                     # Turkish user, Windows/macOS, and OBS setup guide
├── AGENTS.md                     # This file (new sessions start at §0)
├── CLAUDE.md                     # Imports AGENTS.md so Claude Code loads it in every session
├── ROADMAP.md                    # Completed & planned milestones (planned ones get a version when they ship)
├── CHANGELOG.md                  # One entry per PR / version (§2.4)
├── .github/
│   ├── workflows/pr-tests.yml    # PRs: npm test + release check (version bump over main) + screen tests
│   ├── workflows/auto-merge.yml  # Squash-merges a PR whose tests passed
│   └── pull_request_template.md  # Version + documentation checklist (§2.4)
├── server/
│   ├── index.js                  # createAppServer() factory + Express static + REST + WS
│   ├── game-engine.js            # GameEngine (81 cities, combos, mayors, team fire, sabotage/shield, round timer, takeovers)
│   ├── cities-data.js            # TURKEY_CITIES (01..81), aliases, normalizeTurkishText, matchCityFromComment, resolveCityCode
│   ├── gift-catalog.js           # GIFT_CATALOG, BUILDING_TIERS, resolveGift, resolveBuildingTier
│   ├── tiktok-bridge.js          # TikTokBridge wrapping tiktok-live-connector v2 with streak-delta dedup + like/follow/share
│   ├── state-store.js            # StateStore: throttled, atomic data/state.json auto-save & restore
│   ├── security.js               # checkControlAccess / createControlGuard for POST /api/*
│   ├── network.js                # getLanAddresses / buildPhoneUrl (phone links, GET /api/network)
│   ├── chat-intents.js           # isGameQuestion(): "how do I play" comments (normalizeTurkishText, conservative)
│   └── simulator.js              # DemoSimulator (slow/normal/fast/chaos Turkish viewer bot)
├── scripts/
│   ├── tunnel.js                 # npm run tunnel: Cloudflare Tunnel for TikTok LIVE Studio (downloads cloudflared)
│   └── check-release.js          # npm run release:check: CHANGELOG ↔ version rules (§2.4)
├── tests/
│   ├── game-engine.test.js       # node --test unit + REST + WebSocket integration tests
│   ├── tunnel.test.js            # scripts/tunnel.js pure helpers
│   ├── phone-mode.test.js        # phone stage math, QR encoder, LAN links, /api/network, manifest
│   ├── tiktok-bridge-v3.test.js  # TikTokBridge with real tiktok-live-proto/v3 messages (chat, likes, gifts → engine)
│   ├── frontend-helpers.test.js  # Browser helpers importable in Node (withDative for all 81 cities; onboarding rules vs. engine, welcome batching)
│   ├── release.test.js           # §2.4 rules: CHANGELOG, package.json, package-lock.json and server version agree
│   └── ui/screens.test.js        # npm run test:ui: every layout + admin in headless Chromium (errors, hidden, cropping, banners, CSS classes, onboarding)
└── public/
    ├── index.html                # Semantic HTML5 shell & DOM contract
    ├── admin.html                # Admin / Test Panel served at GET /admin
    ├── manifest.webmanifest      # "Ana Ekrana Ekle": opens /?phone=1 fullscreen
    ├── icons/                    # icon.svg + PNG icons (192, 512, apple-touch 180)
    ├── css/
    │   ├── tokens.css            # Anatolian Cartographic Broadcast design tokens
    │   ├── layout.css            # 16:9 Studio, 9:16 TikTok Broadcast, OBS transparent/chroma
    │   ├── components.css        # Leaderboards, ticker, gift legend, streamer drawer
    │   ├── admin.css             # Standalone Admin / Test Panel styles
    │   └── map-animations.css    # SVG choropleth, house pop-ins, crowns, takeover banner
    └── js/
        ├── data/
        │   └── turkey-map-paths.js # 81-province SVG paths + centroids (viewBox 0 0 1007.478 527.323)
        ├── ws-client.js          # Auto-reconnecting WS client + offline fallback
        ├── admin-token.js        # captureAdminToken(): ?admin= → localStorage.sy_admin_token (shared by app.js / admin.js)
        ├── admin.js              # Admin / Test Panel "Kontrol" view: act as a viewer, scenarios, preview, event log, tabs
        ├── admin-viewers.js      # Admin "İzleyiciler & Yorumlar" view: audience table, viewer detail, live chat
        ├── map-renderer.js       # SVG map rendering, badges, crowns, +Ev bursts
        ├── hud-controller.js     # Leaderboards, feed, ticker, timer, champion overlay, takeover banners
        ├── sound-fx.js           # Web Audio synthesized build / sabotage / shield / takeover cues
        ├── streamer-panel.js     # Live @user connect, bot controls, manual sim, OBS URL copy
        ├── stage-scaler.js       # Scales the 480×853 9:16 stage to fill OBS 1080×1920 / large windows / phone mode
        ├── phone-mode.js         # ?phone=1 start card, fullscreen (planFullscreen: none by default on iOS), screen wake lock
        ├── onboarding.js         # Newcomer onboarding: "Nasıl oynanır?" rules card, rotating how-to lines, welcome toast (viewer:enter)
        ├── qr-code.js            # Dependency-free QR encoder (byte mode, level M, v1–10) for the panel's phone link
        └── app.js                # Bootstrap, URL query param parser, module wiring
```

---

## 4. REST API & WebSocket Contracts

### 4.1 REST Endpoints (`server/index.js`)
| Method | Endpoint | Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | `{ ok, mode, tiktokConnected, username, simulationEnabled, simulationSpeed, uptimeMs, persistence, publicUrl, version }` (`persistence`: `{ enabled, lastSavedAt?, error?, restored? }`) |
| `GET` | `/api/players` | `?limit=1..1000&search=` | `{ ok, total, players: [{ userId, username, nickname, cityCode, cityName, joinedAt }] }` (newest first; `search` matches username, nickname or city name, `tr-TR` case-insensitive) |
| `GET` | `/api/viewers` | `?filter=all\|joined\|notJoined\|live\|test&sort=recent\|comments\|likes\|gifts\|houses\|name&search=&limit=1..2000` | `{ ok, total, counts: { all, joined, notJoined, live, test }, totals: { comments, likes, gifts, coins }, viewers: [{ username, nickname, userId, avatarUrl, firstSeenAt, lastActiveAt, enteredAt, visits, comments, lastComment, lastCommentAt, likes, follows, shares, gifts, coins, houses, isTest, cityCode, cityName }] }` (audience log, joined a city or not) |
| `GET` | `/api/comments` | `?limit=` | `{ ok, comments: [{ id, username, nickname, avatarUrl, text, cityCode, cityName, joinResult: "none"\|"joined"\|"switched"\|"same", isTest, isQuestion, playerCityCode, playerCityName, timestamp }] }` (newest first, also comments without a city; `cityCode` = city named in the comment, `playerCity*` = the viewer's team after it, `isQuestion` = asks how to play) |
| `GET` | `/api/network` | — | `{ ok, port, lan: [{ name, address, url, phoneUrl }], publicUrl, publicPhoneUrl }`; **only** for loopback requests without proxy headers (else `403`), so private addresses never leak through the tunnel |
| `GET` | `/api/state` | — | Full snapshot (`round`, `leaderCode`, `cities`, `topCities`, `topBuilders`, `recentEvents`, `stats`, `giftCatalog`, `cityLevels`, `tiktok`, `simulation`, `publicUrl`) |
| `POST` | `/api/tiktok/connect` | `{ username }` | `{ ok: true, tiktok }` or `400`/`502` `{ ok: false, error, tiktok? }` |
| `POST` | `/api/tiktok/disconnect` | — | `{ ok: true, tiktok }` |
| `POST` | `/api/simulate/comment` | `{ username, text }` | `{ ok: true, matched, event? }` |
| `POST` | `/api/simulate/gift` | `{ username, giftId, repeatCount?, cityCode?, giftName?, diamondCount? }` | `{ ok: true, queued, event, takeover }` (`cityCode` accepts a plate or a city name/alias; for sabotage gifts it is the **target**) |
| `POST` | `/api/simulate/social` | `{ username, type, count? }` | `{ ok: true, accepted, housesAdded, event }` (`type`: `like` \| `follow` \| `share`; `400` for other types) |
| `POST` | `/api/simulate/enter` | `{ username, nickname?, userId? }` | `{ ok: true, event }` (a viewer entered the LIVE; audience log only) |
| `POST` | `/api/simulate/bot` | `{ enabled?, speed? }` | `{ ok: true, simulation }` (`speed`: `slow` \| `normal` \| `fast` \| `chaos`) |
| `POST` | `/api/game/timer` | `{ durationSec?, running?, finishNow?, autoRestart? }` | `{ ok: true, timer, result }` (`autoRestart` alone never ends the champion screen early) |
| `POST` | `/api/game/reset` | — | `{ ok: true, state }` (viewers keep their chosen city across rounds) |

### 4.1.0 Admin / Test Panel (`GET /admin`)
- Static page `public/admin.html` (+ `css/admin.css`, `js/admin.js`). It only uses the public REST endpoints above through `GameWSClient`, so the control guard applies unchanged; never add a privileged endpoint just for the panel.
- Scenarios create viewers whose names start with `test_`. Build gifts never send `cityCode` (as on TikTok, the gift goes to the sender's team); sabotage sends `cityCode` only when a target is chosen explicitly (default: automatic = live behaviour).
- Event values are rendered escaped (`esc()`) or via `textContent`; keep it that way, usernames come from TikTok.

### 4.1.1 Control Access (`server/security.js`)
Every non-GET `/api` request passes `createControlGuard()` **before** body parsing:
1. Cross-site requests (`Origin` host ≠ `Host`, `Origin: null`, or `Sec-Fetch-Site: cross-site`) → `403`, even with a token (CSRF protection; `/api/game/reset` needs no body, so form posts would otherwise work).
2. A valid `ADMIN_TOKEN` (`X-Admin-Token` header or `Authorization: Bearer`) → allowed; a wrong token → `401`.
3. Loopback (`127.0.0.1`, `::1`) → allowed without a token, **unless** the request carries proxy/tunnel headers (`cf-connecting-ip`, `cf-ray`, `x-forwarded-for`, `x-forwarded-host`, `x-real-ip`, `forwarded`; see `isProxiedRequest()`). `cloudflared` runs on the streamer PC, so tunnel traffic arrives from `127.0.0.1` but is internet traffic: it needs `ADMIN_TOKEN` like any other remote device.
4. Anything else → `403`. GET endpoints, static files and the WebSocket stay open (OBS on another PC).

The browser stores `?admin=TOKEN` in `localStorage.sy_admin_token` (then strips it from the URL); `ws-client.js` sends it as `X-Admin-Token`. Never add the token to the copied OBS URL.

### 4.1.2 Cloudflare Tunnel (`npm run tunnel`, `scripts/tunnel.js`)
- TikTok LIVE Studio's Link source refuses `localhost`; the script opens a Cloudflare quick tunnel (`https://*.trycloudflare.com`, changes every start) or a named tunnel (`CLOUDFLARE_TUNNEL_TOKEN` + `PUBLIC_URL`) to `http://127.0.0.1:PORT` (never `localhost`: it may resolve to `::1` while the server listens on IPv4).
- `cloudflared` lookup order: `CLOUDFLARED_PATH` → `.tools/cloudflared/` (git-ignored) → `PATH` (winget / Homebrew) → download of the official GitHub release asset, SHA-256 checked when GitHub publishes it; macOS `.tgz` is unpacked in pure Node (no `tar` binary).
- The tunnel starts first, then the game server is spawned with `PUBLIC_URL`, which `createAppServer({ publicUrl })` exposes as `publicUrl` in `/api/health` and `state:sync`; the streamer panel shows it as the TikTok LIVE Studio link. The tunnel token is passed via the `TUNNEL_TOKEN` environment variable, never on the command line.
- Pure helpers are exported and covered by `tests/tunnel.test.js`; keep the module side-effect free when imported.

### 4.2 WebSocket Protocol (`ws://host:port`)
Every frame is a JSON envelope `{ "type": string, "data": object }`:

- **Server → Client:**
  - `state:sync`: Full game state (sent immediately on connect and on round reset).
  - `player:join`: Viewer joined or switched city (`cityCode`, `cityName`, `previousCityCode`, `switched`, `city`, `stats`).
  - `city:build`: Gift built houses (`cityCode`, `cityName`, `gift`, `repeatCount`, `housesAdded`, `coinsAdded`, `visualTier`, `combo`, `leveledUp`, `city`, `topCities`, `topBuilders`, `stats`). Likes/follows/shares reuse this event with `source: "like"|"follow"|"share"`, `socialCount`, `coinsAdded: 0` and `gift.id` = the source.
  - `city:takeover`: `#1` leader changed (`newLeader`, `previousLeader`, `triggerPlayer`, `round`).
  - `city:sabotage`: Storm/Meteor hit (`cityCode` = target, `attackerCityCode`, `damage`, `blocked`, `fizzled`, `topCities`, ...). `fizzled: true` means no rival city had houses, so nothing was damaged.
  - `city:shield`: Shield activated (`cityCode`, `shieldSeconds`, `city`, `topCities`, ...).
  - `timer:tick`: `{ round, durationSec, remainingSec, running, autoRestart, isGoldenMinute, multiplier }`.
  - `round:ended`: Round summary (`champion`, `mvp`, `winStreak`, `topCities`, `topBuilders`, `nextRoundInSec`).
  - `chat:message`: every viewer comment (same shape as `/api/comments` entries), also those that matched no city; `isQuestion: true` gets an on-screen answer (onboarding.js).
  - `viewer:callout`: viewers without a city to name on screen (`viewers: [{ username, nickname }]`, `round`, `timestamp`); sent by the server timer (`createAppServer({ calloutIntervalMs })`, default 20 s, `0` = off) from `engine.nextCityCallout()`.
  - `viewer:enter`: a viewer entered the LIVE (`username`, `nickname`, `avatarUrl`, `visits`, `joinedCity`, `timestamp`); the admin audience view and the game screen's welcome toast use it.
  - `viewer:activity`: a like / follow / share was logged, also when it built nothing (`type`, `username`, `count`, `timestamp`); the admin audience view refreshes on it.
  - `tiktok:status`: `{ state: "disconnected"|"connecting"|"connected"|"error", username, roomId, message, updatedAt }`.
  - `sim:status`: `{ enabled, speed, intervalMs }`.
  - `pong`: `{ ts }`.
- **Client → Server:**
  - `{ "type": "ping" }`
  - `{ "type": "request:sync" }`

### 4.3 Round Transitions
- Player → city assignments survive `resetRound()`; only houses, builders, mayors and events are cleared.
- Between `finishRound()` and the automatic `resetRound()` (`engine.isIntermission()`), `handleGift()` queues gifts (max `MAX_PENDING_GIFTS`) and returns `{ queued: true }`; they are replayed at the start of the next round so paid gifts are never lost.
- Sabotage never damages the sender's own city; with no rival on the board the gift fizzles.
- **Auto mode (`engine.autoRestart`, "Otomatik yeni tur"):** `resetRound()` (automatic after the champion screen or manual) starts the new round's countdown at once when the round has a duration; off, the timer waits for the first accepted gift or Start. Set through `configureRoundTimer({ autoRestart })` / `POST /api/game/timer`, exposed in `getTimerState()`, saved in `exportState().timer.autoRestart`; a restored timer still stays paused.

### 4.3.1 Free Interactions (`engine.handleSocial()`)
- `DEFAULT_SOCIAL_REWARDS`: a joined viewer's **first like of the round** builds `firstLikeHouses` (`1`) house right away; on top of that every `100` likes **per city** (summed across viewers, remainder kept in `city.likeProgress`) → `+1` house; follow `+1` (1×/round), share `+1` (3×/round); likes capped at `2000` per viewer per round. `new GameEngine({ socialRewards: false })` disables them.
- Only viewers who already joined a city count — likes never auto-assign a city. Ignored during intermission. No golden-minute/team-fire multipliers, no coins, no builder/mayor credit (those remain gift-only).
- `TikTokBridge` emits `social` (`{ type, userId, username, nickname, avatarUrl, count }`) from `WebcastEvent.LIKE` (batch size `count` / `likeCount`, never the room total), `FOLLOW` and `SHARE`, and `member` from `WebcastEvent.MEMBER` (`action` 1 = entered the LIVE).

### 4.3.4 Viewer Identity & Audience Log
- **One viewer, one entry:** live TikTok messages do not always carry the same id field for one person (a comment and a gift can differ). `_resolvePlayerKey()` therefore treats an unknown id whose username already plays as the same viewer and stores it in `playerAliases`; `importState()` merges saved duplicates by username. Never key viewers by id alone.
- **Audience log (`engine.viewers`, `recentComments`):** stream-wide, kept across rounds and persisted. `_touchViewer()` records entries (`handleViewerEnter()`), every comment (also those matching no city: `_logComment()`, emits `chat:message`), likes/follows/shares (also from viewers without a city), gifts, coins and houses. `getViewers({ filter, sort, search, limit })` / `getRecentComments()` feed the admin "İzleyiciler & Yorumlar" view (`public/js/admin-viewers.js`). Capped by `maxViewers` (oldest activity evicted) and `maxRecentComments`.

### 4.3.2 Persistence (`exportState()` / `importState()`)
- `createAppServer({ persistence: { filePath } })` loads the file on startup and auto-saves via `StateStore` (throttled to one write per 2 s, temp file + rename, flushed on `close()`/SIGINT). Tests leave `persistence` unset so they never touch disk; `npm start` uses `data/state.json` (`PERSIST=0` disables, `STATE_FILE` overrides; `data/` is git-ignored).
- Bump `STATE_SCHEMA_VERSION` whenever the saved shape changes incompatibly; `importState()` returns `false` for unknown versions.
- Restored timers are paused. A state saved during intermission is resumed by starting the next round (queued gifts are replayed).
- When adding new engine state, add it to both `exportState()` and `importState()` and to the persistence round-trip test.

### 4.3.3 TikTok Message Shapes (`server/tiktok-bridge.js`)
tiktok-live-connector 2.6+ emits **raw `tiktok-live-proto/v3` messages**: chat text `content`, sender handle `user.displayId`, id `user.idStr`/`user.id`, avatar `user.avatarThumb.urlList[0]`, like batch `count` (room total `total`), gift details in `gift` (`name`, `diamondCount`, `type`) plus `extendedGiftInfo` (room gift list: `name`, `diamond_count`). Older versions used `comment`, `user.uniqueId`, `user.userId`, `likeCount`, `giftDetails`. Always read the sender through `extractTikTokUser()` and keep both shapes working; `tests/tiktok-bridge-v3.test.js` builds messages with the real v3 codecs (`tiktok-live-proto/v3`), so add a case there when the connector changes.

### 4.4 TikTok Streak Deduplication (`server/tiktok-bridge.js`)
For streakable TikTok gifts (`giftType === 1`), `TikTokBridge.processGiftPayload()` tracks `lastRepeatCount` per `(userId, giftId, groupId)` and emits only the positive delta (`repeatCount - lastRepeatCount`). When `repeatEnd === true`, the tracker key is deleted. Never bypass this logic when wiring new gift handlers.

---

## 5. Testing & Verification

```bash
# Run all unit & HTTP/WS integration tests (uses PORT=0)
npm test

# Screen tests: every layout + the admin panel in headless Chromium (playwright-core).
# One-time browser install: npx playwright-core install chromium  (or set CHROMIUM_PATH)
npm run test:ui

# CHANGELOG / version rules (§2.4); the PR workflow adds the comparison with main
npm run release:check
node scripts/check-release.js origin/main

# Run server locally for manual or browser QA
npm start
```

Before every push: `npm test` passes, the CHANGELOG entry and version bump are in place, and README / ROADMAP / AGENTS.md are updated where §2.4 requires it. **Any change to `public/` (HTML, CSS, browser JS) must also pass `npm run test:ui`**; the PR workflow runs it with `UI_TESTS_REQUIRED=1` and blocks the auto-merge on failure.

Screen test rules (`tests/ui/screens.test.js`):
- A new layout, overlay or panel gets a case there (layout list, overlay selectors or its own `it`).
- Every class used in the markup needs a CSS rule; a class that is only a JS hook (or deliberately unstyled) goes on `CLASSES_WITHOUT_CSS` with a comment.
- Never weaken a check to make a failing screen pass: fix the screen.

When modifying `server/cities-data.js`, `server/game-engine.js`, or `server/tiktok-bridge.js`, always add or update corresponding assertions in `tests/game-engine.test.js` and confirm `npm test` passes with zero failures.

Frontend WebSocket handlers run inside `ws-client.js`, which logs (but does not rethrow) handler exceptions as `[ws] "<type>" işlenirken hata`. During browser QA always check the console for these lines.

Turkish suffixes on city names must follow vowel harmony: use `withDative()` from `public/js/hud-controller.js` (`İzmir'e`, `Ankara'ya`) instead of hard-coding `'a`.
