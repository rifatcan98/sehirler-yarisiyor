# Changelog

All notable changes to **Şehirler Yarışıyor** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-11

### Added
- **Competition & Tension Pack (`server/`, `public/`):**
  - **Round Timer & 2x Golden Minute (`Altın Dakika`):** Configurable countdown rounds (`3 dk`, `5 dk`, `10 dk`, `Sınırsız`) with automatic `2x` gift multiplier during the final 60 seconds, `POST /api/game/timer` REST endpoint, `timer:tick` / `round:ended` WebSocket events, Round Champion victory overlay (`Tur Şampiyonu` + `MVP`), and cross-round championship win streaks (`🏆` / `🔥`).
  - **Tactical Sabotage & City Shield Gifts:** Added `storm` (`⛈️ Fırtına`, `-5 Ev` against `#1`), `meteor` (`☄️ Meteor`, `-25 Ev` against `#1`), and `shield` (`🛡️ Kalkan`, `30 sn` sabotage immunity) with `city:sabotage` / `city:shield` WebSocket events, map strike/shield flashes, floating tactical bursts, and Web Audio sound effects.
  - **City Mayors (`Belediye Başkanı`):** Each province tracks its top individual builder (`👑 @username`) directly in the Top Cities leaderboard.
  - **Team Combo Fire (`🔥 1.5x`):** When 3+ distinct viewers build in the same city within 20 seconds, the city ignites for 25 seconds with a `1.5x` house multiplier (stacks with Golden Minute).
  - **Close-Race Tension Banner (`KRİTİK FARK!`):** Automatically displays a pulsing tension bar whenever `#2` closes within `10` houses of `#1`.
  - Updated Demo Bot (`server/simulator.js`), Gift Legend, Streamer Panel quick actions, and unit test suite (`tests/game-engine.test.js`).

### Fixed
- **Builder vs. City Score Consistency (`server/game-engine.js`, `public/js/hud-controller.js`):** `En İyi İnşaatçılar` now exposes `currentCityHouses` and `citiesCount`, clearly displaying multi-city contributions (`Şehir (X) · N şehir`) so a builder's cross-city total never appears to exceed their current city's total. Also fixed `giftsSent` badge rendering.
- **City-Loyal Demo Bot (`server/simulator.js`):** Demo bot now prefers spawning new viewers rather than constantly switching existing builders across cities (preventing `0 oyuncu` high-house cities).
- **HUD Polish (`public/js/hud-controller.js`, `public/js/app.js`, `public/css/components.css`):** Fixed duplicate `TUR Tur #1` header label (now `TUR #1`), synced `DEMO BOT AKTİF` status pill immediately on `?demo=1`, and balanced right-sidebar height so `Hediye & Yapı Rehberi` is never clipped.
- **Primary City & Feed Quantity Accuracy (`server/game-engine.js`, `server/simulator.js`, `public/js/hud-controller.js`):** `En İyi İnşaatçılar` now always displays each builder's highest-contribution primary city (not their last switched city); `Canlı Akış` displays exact `repeatCount` (`×N`) matching `+Ev` instead of cumulative 12s `combo`; Demo Bot viewers stay 100% loyal to their city; and `👑 Belediye Başkanı` sits on a dedicated non-truncated row.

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
