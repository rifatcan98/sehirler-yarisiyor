/**
 * Şehirler Yarışıyor — Main Application Entry Point
 *
 * Parses URL query params (?layout=9x16|16x9&obs=1&bg=transparent|chroma&demo=1&safezone=1&sound=1&phone=1&orient=portrait&welcome=0&howto=0&admin=TOKEN),
 * initializes the 81-province Turkey SVG Map Renderer, Broadcast HUD Controller,
 * WebSocket Client, SoundFX synthesizer, and Streamer Control Panel.
 */

import { TurkeyMapRenderer } from "./map-renderer.js";
import { HudController } from "./hud-controller.js";
import { GameWSClient } from "./ws-client.js";
import { StreamerPanel } from "./streamer-panel.js";
import { SoundFX } from "./sound-fx.js";
import { initStageScaler } from "./stage-scaler.js";
import { captureAdminToken } from "./admin-token.js";
import { initPhoneMode } from "./phone-mode.js";
import { Onboarding } from "./onboarding.js";

function parseInitialConfig() {
  captureAdminToken();
  const params = new URLSearchParams(window.location.search);

  // Phone broadcast mode (TikTok screen-share LIVE): vertical, no controls.
  const phone = params.get("phone") === "1" || params.get("phone") === "true";
  // TikTok's mobile gaming LIVE streams the screen sideways: landscape by default.
  const orient = phone ? (params.get("orient") === "portrait" ? "portrait" : "landscape") : null;
  const obs = phone || params.get("obs") === "1" || params.get("obs") === "true";
  const demo = params.get("demo") === "1" || params.get("demo") === "true";
  const safezone = params.get("safezone") === "1" || params.get("safezone") === "true";

  let savedLayout = "";
  let savedSound = false;
  let savedWelcome = null;
  let savedHowto = null;
  try {
    savedLayout = localStorage.getItem("sy_layout") || "";
    savedSound = localStorage.getItem("sy_sound") === "1";
    savedWelcome = localStorage.getItem("sy_welcome");
    savedHowto = localStorage.getItem("sy_howto");
  } catch {
    // ignore storage restrictions (e.g. sandboxed OBS contexts)
  }

  const rawLayout = params.get("layout");
  const layout = phone
    ? "9x16"
    : rawLayout === "9x16" || rawLayout === "16x9"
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

  // Newcomer onboarding (welcome toast, rules card / how-to lines): on by
  // default; ?welcome=0 / ?howto=0 turn them off (OBS has its own storage).
  const onOff = (raw, saved) => (raw === "0" || raw === "false" ? false : raw === "1" || raw === "true" ? true : saved !== "0");
  const welcome = onOff(params.get("welcome"), obs ? null : savedWelcome);
  const howto = onOff(params.get("howto"), obs ? null : savedHowto);

  return { layout, bg, obs, demo, safezone, soundEnabled, phone, orient, welcome, howto };
}

function bootstrap() {
  const config = parseInitialConfig();
  if (config.phone) {
    for (const el of [document.documentElement, document.body, document.getElementById("app")]) {
      el?.setAttribute("data-phone", "1");
      el?.setAttribute("data-orient", config.orient);
    }
  }

  const soundFx = new SoundFX({ enabled: config.soundEnabled });
  const hud = new HudController();
  const onboarding = new Onboarding({ welcome: config.welcome, howto: config.howto });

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
          onboarding.updateBoard(data);
          streamerPanel?.syncSimulation(data?.simulation);
          streamerPanel?.syncTikTok(data?.tiktok);
          streamerPanel?.syncTimer?.(data?.timer);
          streamerPanel?.setPublicUrl?.(data?.publicUrl);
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
          onboarding.updateBoard(data);
          hud.prependActivity({ ...data, type: "city:build" });
          soundFx.playBuild(Number(data?.housesAdded ?? 1));
          break;

        case "city:sabotage":
          mapRenderer.handleCitySabotage?.(data);
          if (data?.stats) hud.updateStats(data.stats, data.round);
          if (Array.isArray(data?.topCities)) hud.renderTopCities(data.topCities);
          if (Array.isArray(data?.topBuilders)) hud.renderTopBuilders(data.topBuilders);
          if ("closeRace" in (data || {})) hud.updateCloseRace(data.closeRace);
          onboarding.updateBoard(data);
          hud.prependActivity({ ...data, type: "city:sabotage" });
          // A fizzled sabotage (no rival had houses) damaged nothing.
          if (!data?.fizzled) soundFx.playSabotage?.(Boolean(data?.blocked));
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

        case "viewer:enter":
          onboarding.handleViewerEnter(data);
          break;

        // Game questions get an on-screen answer; viewers without a city a call-out.
        case "chat:message":
          onboarding.handleChatMessage(data);
          break;

        case "viewer:callout":
          onboarding.handleCallout(data);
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
    onConfigChange: (cfg) => onboarding.setOptions({ welcome: cfg.welcome, howto: cfg.howto }),
  });

  wsClient.onControlDenied = (message) => streamerPanel?.showNotice(message, true);

  // Scales the 9:16 stage up to fill OBS (1080×1920) and large previews.
  // Runs after StreamerPanel has applied the initial data-layout.
  initStageScaler(document.getElementById("app"));

  if (config.phone) {
    initPhoneMode({ soundFx, orient: config.orient, onSoundChange: () => streamerPanel?.syncSoundIcon() });
  }

  wsClient.start();

  // Expose lightweight debug handle for QA/testing without polluting globals
  window.__sehirlerApp = {
    config,
    mapRenderer,
    hud,
    wsClient,
    streamerPanel,
    soundFx,
    onboarding,
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
