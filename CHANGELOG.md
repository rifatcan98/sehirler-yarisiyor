# Changelog

All notable changes to **Şehirler Yarışıyor** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
