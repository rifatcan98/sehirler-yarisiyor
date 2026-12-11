# ROADMAP — Şehirler Yarışıyor

This roadmap outlines the completed foundation (`v1.0`) and planned milestones for future human and AI contributors. Each phase preserves the core principles: **Windows + macOS zero-friction setup**, **Turkish locale accuracy (`tr-TR`)**, and **OBS Studio broadcast reliability**.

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

## v1.1 — Persistence, Round History & Streamer Presets (Next)
- [ ] **Zero-Native Persistence:** Optional local JSON snapshot auto-save (`data/state.json`) or Node built-in `node:sqlite` (once unflagged across target LTS releases) so accidental restarts never lose an active broadcast round.
- [ ] **Round History & Hall of Fame:** Store winning cities, MVP builders, and total houses across rounds with a dedicated post-round podium summary card.
- [ ] **Custom Gift Multiplier Presets:** Allow streamers to customize coin-to-house ratios and enable "2x Altın Saat (Happy Hour)" bonus windows from the Streamer Panel.
- [ ] **Streamer Config Export/Import:** Save and load OBS overlay preferences and custom gift tables as a single JSON file.

---

## v1.2 — Custom Sound Packs, Audio Cues & City Battles
- [ ] **Web Audio / Custom Sound Packs:** Built-in synthesized broadcast chimes plus drop-in streamer `.mp3`/`.ogg` sound packs for `Kulübe`, `Gökdelen`, `Anıt`, and `Liderlik Değişti` events with per-category volume sliders.
- [ ] **City-vs-City Duel Mode (Derbi Modu):** Streamer picks 2 rival provinces (e.g., `İstanbul vs Ankara` or `İzmir vs Bursa`) for a timed 3-minute head-to-head sprint.
- [ ] **Regional Alliances (7 Bölge Savaşı):** Toggleable mode aggregating all 81 provinces into Turkey's 7 geographical regions (`Marmara`, `Ege`, `Akdeniz`, `İç Anadolu`, `Karadeniz`, `Doğu Anadolu`, `Güneydoğu Anadolu`).
- [ ] **Milestone Confetti & Landmark Badges:** Province-specific iconic silhouettes (e.g., Galata Tower, Anıtkabir, Saat Kulesi, Sümela) when a city reaches `Başkent` (Level 5).

---

## v1.3 — Multi-Round Tournaments & Multi-Platform Bridges
- [ ] **Timed Tournament Bracket:** Configurable countdown timer (5 / 10 / 15 min) with automatic round lock, winner celebration screen, and countdown to next round.
- [ ] **Twitch & YouTube Live Bridges:** Pluggable adapter interface (`LiveBridge`) alongside `TikTokBridge` so streamers can run cross-platform broadcasts (TikTok + YouTube + Twitch simultaneously).
- [ ] **Viewer Profile Badges:** Display TikTok subscriber/gifter level badges and persistent season builder ranks.
- [ ] **Moderator Commands:** Allow trusted chat moderators to trigger `!sifirla`, `!mutlu-saat`, or `!duello 34 06` directly from chat.

---

## v2.0 — 3D / WebGL Map Mode & Community Mods
- [ ] **Optional 3D Extruded Turkey Map:** Toggleable WebGL/Three.js renderer where provinces extrude vertically by house count with real-time 3D city skylines, while keeping the lightweight 2D SVG renderer as the default for low-CPU OBS setups.
- [ ] **Multi-Country Map Packs:** Plugin schema for community-created maps (e.g., European countries, Turkish districts of İstanbul/Ankara, or custom fantasy maps) using the same `GameEngine` core.
- [ ] **Desktop Launcher Packaging:** Optional one-click Windows/macOS tray launcher for non-technical streamers who prefer not to open a terminal.
