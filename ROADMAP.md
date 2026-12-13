# ROADMAP — Şehirler Yarışıyor

This roadmap outlines the completed milestones and planned work for future human and AI contributors. Each phase preserves the core principles: **Windows + macOS zero-friction setup**, **Turkish locale accuracy (`tr-TR`)**, and **OBS Studio broadcast reliability**.

**Versions:** every PR raises the version by one step and is listed in [CHANGELOG.md](./CHANGELOG.md) (PATCH for fixes, MINOR for medium updates, MAJOR for big ones; see AGENTS.md §2.4). Completed items name the version that shipped them; planned phases get a version only when they ship. When a planned item ships, tick it here in the same PR.

---

## v1.0 — Core Interactive Broadcast Platform (Completed)
- [x] Pure ESM Node.js (`>=20.0.0`) backend with Express + WebSocket + `tiktok-live-connector` (zero native C++ dependencies).
- [x] Authoritative 81-province game engine (`01` Adana – `81` Düzce) with `tr-TR` locale-aware comment matching, plate numbers, and common Turkish aliases.
- [x] Gift-to-house engine (`kulube`, `ev`, `apartman`, `gokdelen`, `anit`), 6 city levels (`Boş` → `Başkent`), combo tracking, Top Cities / Top Builders leaderboards, and `#1` takeover detection.
- [x] Streak-delta deduplication for TikTok Live `giftType === 1` combos.
- [x] Built-in Turkish Demo Bot simulator (`slow`, `normal`, `fast`, `chaos`) and manual comment/gift test triggers.
- [x] Interactive 81-province Turkey SVG map with GPU-composited animations, 16:9 Studio mode, 9:16 TikTok vertical mode, and OBS transparent/chroma overlay modes.
- [x] Automated `node --test` unit and REST/WS integration test suite + Windows/macOS/OBS documentation.

---

## v1.1 — Competition & Tension Pack (Completed)
- [x] Round timer (`3 dk` / `5 dk` / `10 dk` / `Sınırsız`) with `2x Altın Dakika` in the final 60 seconds and a `Tur Şampiyonu` overlay.
- [x] Sabotage (`Fırtına`, `Meteor`) and `Kalkan` shield gifts, city mayors (`Belediye Başkanı`), team fire (`🔥 1.5x`), and the `KRİTİK FARK!` close-race banner.
- [x] Viewer cities persist across rounds; gifts sent during the champion overlay are queued into the next round (`v1.1.2`).
- [x] **Otomatik yeni tur:** optional auto mode that starts every new round's countdown by itself after the champion screen (`v1.11.0`).

---

## v1.2 – v1.8 — Persistence, Broadcast Anywhere & Audience (In Progress)
- [x] **Zero-Native Persistence:** Local JSON snapshot auto-save (`data/state.json`, atomic, throttled) so accidental restarts never lose an active broadcast round (`v1.2.0`).
- [x] **Free Interactions:** TikTok likes, follows and shares reward the viewer's city with capped bonus houses (`v1.2.0`).
- [x] **Control Panel Security:** Control endpoints restricted to the streamer's PC, optional `ADMIN_TOKEN` for other devices, cross-site (CSRF) requests refused (`v1.2.0`).
- [x] **OBS 1080×1920:** the 9:16 view scales to fill the whole OBS frame; transparent background fixed (`v1.3.0`).
- [x] **Admin / Test Panel:** `/admin` testing cockpit with one-click scenarios, live preview and event log (`v1.4.0`).
- [x] **Broadcast anywhere:** Cloudflare tunnel for TikTok LIVE Studio (`v1.5.0`), phone screen-share mode with QR link (`v1.6.0`), landscape for TikTok's mobile gaming LIVE (`v1.7.0`) and iPad (`v1.8.0`); iPad without Safari's fixed fullscreen X (`v1.11.0`).
- [x] **Audience screen:** admin "İzleyiciler & Yorumlar" view with everyone who entered, commented, liked or gifted, and the full live chat (`v1.8.0`).
- [x] **Quality pass:** fixes from the external code & QA audit (`v1.8.1`), tests for the remaining audit gaps (`v1.8.2`), enforced CHANGELOG / version rules (`v1.8.3`), automated screen tests for every layout in CI (`v1.8.4`).
- [ ] **Round History & Hall of Fame:** Store winning cities, MVP builders, and total houses across rounds with a dedicated post-round podium summary card.
- [ ] **Custom Gift Multiplier Presets:** Allow streamers to customize coin-to-house ratios and trigger manual "2x Altın Saat (Happy Hour)" bonus windows (beyond the automatic final-minute `Altın Dakika`) from the Streamer Panel.
- [ ] **Streamer Config Export/Import:** Save and load OBS overlay preferences and custom gift tables as a single JSON file.

---

## Next — Newcomer Onboarding ("Yeni izleyici karşılama", planned)

Goal: someone who opens the LIVE for the first time understands the game within ~10 seconds and joins a city, without the streamer repeating the rules all the time.

**TikTok rules first.** Everything below happens on the broadcast picture (our own overlay), in the admin panel, or through the streamer's own hands and voice. The game never posts chat messages, DMs or replies on TikTok by itself: TikTok's terms forbid automated accounts and unofficial posting APIs (risk of losing the account), and `tiktok-live-connector` is read-only by design. No fake viewers, no fake gifts.

Data we already have: `viewer:enter` (someone entered the LIVE), `chat:message` (every comment, with or without a city), likes from viewers without a city, and the per-viewer audience log (`GET /api/viewers`).

### Phase A — On-screen guidance (overlay only) — completed (`v1.9.0`, `v1.10.0`)
- [x] **Welcome toast:** when a viewer enters (`viewer:enter`), a small "Hoş geldin @ali! Şehrini yorumlara yaz 👉" card slides in at the top of the map. Batched and rate-limited (e.g. "Hoş geldiniz @ali, @ece ve 3 kişi daha!", at most one toast per 8 s), never covering the TikTok safe zones; can be turned off in the Streamer Panel (`v1.9.0`).
- [x] **Rotating how-to:** the ticker shows a short how-to line every ~30 s on every layout ("1️⃣ Şehrini yaz · 2️⃣ Beğen = +1 ev · 3️⃣ Hediye = ev"); the iPad landscape layout already has a permanent "Nasıl oynanır?" card (`v1.9.0`).
- [x] **"Nasıl oynanır?" rules card:** the four rules (write your city, like, gift, win) over the map in every layout; always on an empty board, then every 3 minutes for 12 s; `?howto=0` / panel toggle (`v1.9.0`).
- [x] **"Şehrini yaz" call-outs:** viewers who entered or liked but have not picked a city after ~60 s appear in a rotating strip ("@zeynep, @mert: şehrinizi yazın, takımınıza katılın!"), max 3 names at a time, each name at most twice per round (`v1.10.0`: server-picked every 20 s, `viewer:callout`, fair rotation).
- [x] **Question bubble:** comments that look like a question about the game ("nasıl oynanır", "ne yapıyoruz", "şehir nasıl seçilir", ending with "?") get an on-screen answer bubble addressed to that viewer. Turkish matching through `normalizeTurkishText()`; never quotes arbitrary text beyond the username (`v1.10.0`: `server/chat-intents.js`, opens the rules card too).

### Phase B — Streamer tools (admin panel)
- [ ] **Pinned-comment text:** a ready-to-copy rules comment ("📍 Şehrini yorumlara yaz → takımına katıl! ❤️ İlk beğeni +1 ev · 🎁 Hediye = ev") that the streamer posts and pins **manually** in TikTok.
- [ ] **Newcomer queue:** the "İzleyiciler & Yorumlar" screen highlights viewers without a city and game questions, so the streamer can greet them by name on camera; one click marks them as greeted.
- [ ] **Settings:** toggles and timings for Phase A (welcome toast, call-outs, question bubble) saved with the game state.

### Phase C — Optional voice (browser text-to-speech)
- [ ] **Spoken welcome:** the game screen can read a short welcome or a "liderlik değişti" line with the browser's built-in Turkish voice (`speechSynthesis`, no extra service), off by default, rate-limited, and only on the device that streams (phone/iPad screen share or OBS).

### Acceptance
- Newcomer toast/call-out never covers the map leader, the top-3 cards or TikTok's UI zones in 9:16, phone landscape and iPad layouts.
- Works with zero, one and hundreds of entries per minute (batching keeps it readable).
- Unit tests for batching/rate limits and question detection; browser QA in all layouts.

---

## Planned — Custom Sound Packs & City Battles
- [ ] **Custom Sound Packs:** Extend the built-in Web Audio cues (`public/js/sound-fx.js`) with drop-in streamer `.mp3`/`.ogg` sound packs for `Kulübe`, `Gökdelen`, `Anıt`, and `Liderlik Değişti` events with per-category volume sliders.
- [ ] **City-vs-City Duel Mode (Derbi Modu):** Streamer picks 2 rival provinces (e.g., `İstanbul vs Ankara` or `İzmir vs Bursa`) for a timed 3-minute head-to-head sprint.
- [ ] **Regional Alliances (7 Bölge Savaşı):** Toggleable mode aggregating all 81 provinces into Turkey's 7 geographical regions (`Marmara`, `Ege`, `Akdeniz`, `İç Anadolu`, `Karadeniz`, `Doğu Anadolu`, `Güneydoğu Anadolu`).
- [ ] **Milestone Confetti & Landmark Badges:** Province-specific iconic silhouettes (e.g., Galata Tower, Anıtkabir, Saat Kulesi, Sümela) when a city reaches `Başkent` (Level 5).

---

## Planned — Tournaments & Multi-Platform Bridges
- [ ] **Tournament Bracket:** Chain multiple timed rounds into a bracket/season with cumulative standings (single-round timers and the champion screen already shipped in v1.1).
- [ ] **Twitch & YouTube Live Bridges:** Pluggable adapter interface (`LiveBridge`) alongside `TikTokBridge` so streamers can run cross-platform broadcasts (TikTok + YouTube + Twitch simultaneously).
- [ ] **Viewer Profile Badges:** Display TikTok subscriber/gifter level badges and persistent season builder ranks.
- [ ] **Moderator Commands:** Allow trusted chat moderators to trigger `!sifirla`, `!mutlu-saat`, or `!duello 34 06` directly from chat.

---

## Planned (major) — 3D / WebGL Map Mode & Community Mods
- [ ] **Optional 3D Extruded Turkey Map:** Toggleable WebGL/Three.js renderer where provinces extrude vertically by house count with real-time 3D city skylines, while keeping the lightweight 2D SVG renderer as the default for low-CPU OBS setups.
- [ ] **Multi-Country Map Packs:** Plugin schema for community-created maps (e.g., European countries, Turkish districts of İstanbul/Ankara, or custom fantasy maps) using the same `GameEngine` core.
- [ ] **Desktop Launcher Packaging:** Optional one-click Windows/macOS tray launcher for non-technical streamers who prefer not to open a terminal.
