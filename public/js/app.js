/**
 * Şehirler Yarışıyor — Main Application Entry Point
 *
 * Parses URL query params (?layout=9x16|16x9&obs=1&bg=transparent|chroma&demo=1&safezone=1&sound=1&admin=TOKEN),
 * initializes the 81-province Turkey SVG Map Renderer, Broadcast HUD Controller,
 * WebSocket Client, SoundFX synthesizer, and Streamer Control Panel.
 */

import { TurkeyMapRenderer } from "./map-renderer.js";
import { HudController } from "./hud-controller.js";
import { GameWSClient } from "./ws-client.js";
import { StreamerPanel } from "./streamer-panel.js";
import { SoundFX } from "./sound-fx.js";
import { initStageScaler } from "./stage-scaler.js";

/**
 * `?admin=ANAHTAR` stores the server's ADMIN_TOKEN for this browser (needed
 * only when the panel is used from another device) and removes it from the
 * address bar so it never ends up in screenshots or copied OBS URLs.
 */
function captureAdminToken() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("admin")) return;
  const token = (params.get("admin") || "").trim();
  try {
    if (token) localStorage.setItem("sy_admin_token", token);
    else localStorage.removeItem("sy_admin_token");
  } catch {
    // ignore storage restrictions
  }
  params.delete("admin");
  const query = params.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`
  );
}

function parseInitialConfig() {
  captureAdminToken();
  const params = new URLSearchParams(window.location.search);

  const obs = params.get("obs") === "1" || params.get("obs") === "true";
  const demo = params.get("demo") === "1" || params.get("demo") === "true";
  const safezone = params.get("safezone") === "1" || params.get("safezone") === "true";

  let savedLayout = "";
  let savedSound = false;
  try {
    savedLayout = localStorage.getItem("sy_layout") || "";
    savedSound = localStorage.getItem("sy_sound") === "1";
  } catch {
    // ignore storage restrictions (e.g. sandboxed OBS contexts)
  }

  const rawLayout = params.get("layout");
  const layout =
    rawLayout === "9x16" || rawLayout === "16x9"
      ? rawLayout
      : !obs && (savedLayout === "9x16" || savedLayout === "16x9")
        ? savedLayout
        : window.innerWidth <= 540
          ? "9x16"
          : "16x9";

  const rawBg = params.get("bg");
  const bg =
    rawBg === "transparent" || rawBg === "chroma" || rawBg === "sea" ? rawBg : "sea";

  const rawSound = params.get("sound");
  const soundEnabled =
    rawSound === "1" ? true : rawSound === "0" || obs ? false : savedSound;

  return { layout, bg, obs, demo, safezone, soundEnabled };
}

function bootstrap() {
  const config = parseInitialConfig();

  const soundFx = new SoundFX({ enabled: config.soundEnabled });
  const hud = new HudController();

  let streamerPanel = null;

  const mapRenderer = new TurkeyMapRenderer({
    svgEl: document.getElementById("turkey-map-svg"),
    tooltipEl: document.getElementById("map-tooltip"),
    burstLayerEl: document.getElementById("map-burst-layer"),
    onCitySelect: (code, name) => {
      streamerPanel?.selectCityForSimulation(code, name);
    },
  });

  let demoAutoStarted = false;

  const wsClient = new GameWSClient({
    onConnectionChange: (status) => {
      hud.setTransportStatus(status);
      if (status === "connected" && config.demo && !demoAutoStarted) {
        demoAutoStarted = true;
        wsClient
          .setDemoBot({ enabled: true, speed: "normal" })
          .then((res) => {
            if (res?.simulation) {
              hud.setSimulationStatus(res.simulation);
              streamerPanel?.syncSimulation(res.simulation);
            }
          })
          .catch(() => {});
      }
    },
    onEvent: (type, data) => {
      switch (type) {
        case "state:sync":
          mapRenderer.syncState(data);
          hud.syncState(data);
          streamerPanel?.syncSimulation(data?.simulation);
          streamerPanel?.syncTikTok(data?.tiktok);
          streamerPanel?.syncTimer?.(data?.timer);
          break;

        case "player:join":
          mapRenderer.handlePlayerJoin(data);
          if (data?.stats) hud.updateStats(data.stats);
          if (!data?.unchanged) {
            hud.prependActivity({ ...data, type: "player:join" });
          }
          break;

        case "city:build":
          mapRenderer.handleCityBuild(data);
          if (data?.stats) hud.updateStats(data.stats, data.round);
          if (Array.isArray(data?.topCities)) hud.renderTopCities(data.topCities);
          if (Array.isArray(data?.topBuilders)) hud.renderTopBuilders(data.topBuilders);
          if ("closeRace" in (data || {})) hud.updateCloseRace(data.closeRace);
          if (data?.timer) {
            hud.updateTimer(data.timer);
            streamerPanel?.syncTimer?.(data.timer);
          }
          hud.prependActivity({ ...data, type: "city:build" });
          soundFx.playBuild(Number(data?.housesAdded ?? 1));
          break;

        case "city:sabotage":
          mapRenderer.handleCitySabotage?.(data);
          if (data?.stats) hud.updateStats(data.stats, data.round);
          if (Array.isArray(data?.topCities)) hud.renderTopCities(data.topCities);
          if (Array.isArray(data?.topBuilders)) hud.renderTopBuilders(data.topBuilders);
          if ("closeRace" in (data || {})) hud.updateCloseRace(data.closeRace);
          hud.prependActivity({ ...data, type: "city:sabotage" });
          soundFx.playSabotage?.(Boolean(data?.blocked));
          break;

        case "city:shield":
          mapRenderer.handleCityShield?.(data);
          if (data?.stats) hud.updateStats(data.stats, data.round);
          if (Array.isArray(data?.topCities)) hud.renderTopCities(data.topCities);
          hud.prependActivity({ ...data, type: "city:shield" });
          soundFx.playShield?.();
          break;

        case "city:takeover":
          hud.showTakeoverBanner(data);
          hud.prependActivity({ ...data, type: "city:takeover" });
          soundFx.playTakeover();
          break;

        case "timer:tick":
          hud.updateTimer(data);
          streamerPanel?.syncTimer?.(data);
          break;

        case "round:ended":
          hud.showRoundChampion(data);
          soundFx.playTakeover();
          break;

        case "tiktok:status":
          hud.setTikTokStatus(data);
          streamerPanel?.syncTikTok(data);
          break;

        case "sim:status":
          hud.setSimulationStatus(data);
          streamerPanel?.syncSimulation(data);
          break;

        default:
          break;
      }
    },
  });

  streamerPanel = new StreamerPanel({
    wsClient,
    soundFx,
    initialConfig: config,
  });

  wsClient.onControlDenied = (message) => streamerPanel?.showNotice(message, true);

  // Scales the 9:16 stage up to fill OBS (1080×1920) and large previews.
  // Runs after StreamerPanel has applied the initial data-layout.
  initStageScaler(document.getElementById("app"));

  wsClient.start();

  // Expose lightweight debug handle for QA/testing without polluting globals
  window.__sehirlerApp = {
    config,
    mapRenderer,
    hud,
    wsClient,
    streamerPanel,
    soundFx,
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
