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

## v1.1 — Competition & Tension Pack (Completed)
- [x] Round timer (`3 dk` / `5 dk` / `10 dk` / `Sınırsız`) with `2x Altın Dakika` in the final 60 seconds and a `Tur Şampiyonu` overlay.
- [x] Sabotage (`Fırtına`, `Meteor`) and `Kalkan` shield gifts, city mayors (`Belediye Başkanı`), team fire (`🔥 1.5x`), and the `KRİTİK FARK!` close-race banner.
- [x] Viewer cities persist across rounds; gifts sent during the champion overlay are queued into the next round (`v1.1.2`).

---

## v1.2 — Persistence, Round History & Streamer Presets (In Progress)
- [x] **Zero-Native Persistence:** Local JSON snapshot auto-save (`data/state.json`, atomic, throttled) so accidental restarts never lose an active broadcast round (`v1.2.0`).
- [x] **Free Interactions:** TikTok likes, follows and shares reward the viewer's city with capped bonus houses (`v1.2.0`).
- [x] **Control Panel Security:** Control endpoints restricted to the streamer's PC, optional `ADMIN_TOKEN` for other devices, cross-site (CSRF) requests refused (`v1.2.0`).
- [ ] **Round History & Hall of Fame:** Store winning cities, MVP builders, and total houses across rounds with a dedicated post-round podium summary card.
- [ ] **Custom Gift Multiplier Presets:** Allow streamers to customize coin-to-house ratios and trigger manual "2x Altın Saat (Happy Hour)" bonus windows (beyond the automatic final-minute `Altın Dakika`) from the Streamer Panel.
- [ ] **Streamer Config Export/Import:** Save and load OBS overlay preferences and custom gift tables as a single JSON file.

---

## v1.3 — Custom Sound Packs & City Battles
- [ ] **Custom Sound Packs:** Extend the built-in Web Audio cues (`public/js/sound-fx.js`) with drop-in streamer `.mp3`/`.ogg` sound packs for `Kulübe`, `Gökdelen`, `Anıt`, and `Liderlik Değişti` events with per-category volume sliders.
- [ ] **City-vs-City Duel Mode (Derbi Modu):** Streamer picks 2 rival provinces (e.g., `İstanbul vs Ankara` or `İzmir vs Bursa`) for a timed 3-minute head-to-head sprint.
- [ ] **Regional Alliances (7 Bölge Savaşı):** Toggleable mode aggregating all 81 provinces into Turkey's 7 geographical regions (`Marmara`, `Ege`, `Akdeniz`, `İç Anadolu`, `Karadeniz`, `Doğu Anadolu`, `Güneydoğu Anadolu`).
- [ ] **Milestone Confetti & Landmark Badges:** Province-specific iconic silhouettes (e.g., Galata Tower, Anıtkabir, Saat Kulesi, Sümela) when a city reaches `Başkent` (Level 5).

---

## v1.4 — Tournaments & Multi-Platform Bridges
- [ ] **Tournament Bracket:** Chain multiple timed rounds into a bracket/season with cumulative standings (single-round timers and the champion screen already shipped in v1.1).
- [ ] **Twitch & YouTube Live Bridges:** Pluggable adapter interface (`LiveBridge`) alongside `TikTokBridge` so streamers can run cross-platform broadcasts (TikTok + YouTube + Twitch simultaneously).
- [ ] **Viewer Profile Badges:** Display TikTok subscriber/gifter level badges and persistent season builder ranks.
- [ ] **Moderator Commands:** Allow trusted chat moderators to trigger `!sifirla`, `!mutlu-saat`, or `!duello 34 06` directly from chat.

---

## v2.0 — 3D / WebGL Map Mode & Community Mods
- [ ] **Optional 3D Extruded Turkey Map:** Toggleable WebGL/Three.js renderer where provinces extrude vertically by house count with real-time 3D city skylines, while keeping the lightweight 2D SVG renderer as the default for low-CPU OBS setups.
- [ ] **Multi-Country Map Packs:** Plugin schema for community-created maps (e.g., European countries, Turkish districts of İstanbul/Ankara, or custom fantasy maps) using the same `GameEngine` core.
- [ ] **Desktop Launcher Packaging:** Optional one-click Windows/macOS tray launcher for non-technical streamers who prefer not to open a terminal.
