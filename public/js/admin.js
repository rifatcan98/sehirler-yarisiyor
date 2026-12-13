/**
 * Şehirler Yarışıyor — Admin / Test Panel (public/admin.html, served at /admin)
 *
 * A testing cockpit next to the broadcast: pick a real viewer from the server
 * (GET /api/players) and act as them (comments, gifts, likes), run one-click
 * scenarios, control the round / bot / TikTok link, and watch a live preview,
 * the leaderboard and a filterable WebSocket event log.
 *
 * Every action goes through the same REST endpoints as the Streamer Panel, so
 * the POST guard (loopback or ADMIN_TOKEN) applies unchanged.
 *
 * Two views (tabs): "Kontrol" (this file) and "İzleyiciler & Yorumlar"
 * (js/admin-viewers.js: everyone the stream has seen, live chat).
 */

import { GameWSClient } from "./ws-client.js";
import { captureAdminToken } from "./admin-token.js";
import { withDative } from "./hud-controller.js";
import { initViewersView } from "./admin-viewers.js";

captureAdminToken();

const $ = (id) => document.getElementById(id);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => Number(n || 0).toLocaleString("tr-TR");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {
  get(key, fallback) {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // ignore storage restrictions
    }
  },
};

function mmss(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function clock(ts = Date.now()) {
  return new Date(ts).toLocaleTimeString("tr-TR", { hour12: false });
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const S = {
  conn: "connecting",
  cities: [], // [{ code, plate, name }] sorted by plate
  cityByCode: new Map(),
  gifts: [],
  topCities: [],
  stats: {},
  round: 1,
  timer: { durationSec: 300, remainingSec: 300, running: false, isGoldenMinute: false },
  intermissionUntil: 0,
  sim: { enabled: false, speed: "normal" },
  tiktok: { state: "disconnected", message: "Bağlı değil" },
  players: [],
  actorInfo: null,
  playersTotal: 0,
  actor: store.get("sy_admin_actor", ""),
  count: 1,
  search: "",
  testOnly: store.get("sy_admin_test_only", "0") === "1",
  // A stale or hand-edited value must not break the panel on load.
  preview: ["9x16", "16x9", "off"].includes(store.get("sy_admin_preview", "9x16"))
    ? store.get("sy_admin_preview", "9x16")
    : "9x16",
  log: [],
  logSeq: 0,
  logPaused: false,
  filters: new Set(["join", "build", "sabotage", "shield", "takeover", "round", "system"]),
};

const cityName = (code) => S.cityByCode.get(String(code))?.name || String(code || "");

// ---------------------------------------------------------------------------
// WebSocket + REST
// ---------------------------------------------------------------------------
const client = new GameWSClient({
  onConnectionChange: (status) => {
    S.conn = status;
    renderStatus();
    if (status === "connected") refreshPlayers();
  },
  onEvent: (type, data) => handleEvent(type, data),
});

client.onControlDenied = (message) => {
  const el = $("adm-denied");
  el.textContent = `${message} Bu panel yayın bilgisayarında açılmalı ya da sunucu ADMIN_TOKEN ile başlatılıp adrese ?admin=ANAHTAR eklenmeli.`;
  el.hidden = false;
};

async function getPlayers(params) {
  const res = await fetch(`/api/players?${new URLSearchParams(params)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Event handling
// ---------------------------------------------------------------------------
function handleEvent(type, data) {
  if (!data) return;
  viewersView?.handleEvent(type, data);
  switch (type) {
    case "state:sync":
      applySnapshot(data);
      break;
    case "player:join":
      if (data.stats) S.stats = data.stats;
      schedulePlayersRefresh();
      break;
    case "city:build":
    case "city:sabotage":
    case "city:shield":
      if (data.stats) S.stats = data.stats;
      if (Array.isArray(data.topCities)) S.topCities = data.topCities;
      if (data.timer) S.timer = data.timer;
      renderBoard();
      break;
    case "timer:tick":
      S.timer = data;
      S.round = data.round ?? S.round;
      break;
    case "round:ended":
      S.timer = { ...S.timer, running: false };
      S.intermissionUntil = Date.now() + (Number(data.nextRoundInSec) || 0) * 1000;
      break;
    case "tiktok:status":
      S.tiktok = data;
      renderTikTok();
      break;
    case "sim:status":
      S.sim = data;
      renderBot();
      break;
    default:
      break;
  }
  if (type !== "pong") addLog(type, data);
  renderStatus();
  renderTimer();
}

function applySnapshot(snap) {
  if (snap.cities && S.cities.length === 0) {
    S.cities = Object.values(snap.cities)
      .map((c) => ({ code: c.code, plate: c.plate, name: c.name }))
      .sort((a, b) => a.plate - b.plate);
    S.cityByCode = new Map(S.cities.map((c) => [c.code, c]));
    buildCityInputs();
  }
  if (Array.isArray(snap.giftCatalog) && S.gifts.length === 0) {
    S.gifts = snap.giftCatalog;
    renderGifts();
  }
  S.round = snap.round ?? S.round;
  S.stats = snap.stats || S.stats;
  S.topCities = snap.topCities || [];
  if (snap.timer) S.timer = snap.timer;
  if (snap.simulation) S.sim = snap.simulation;
  if (snap.tiktok) S.tiktok = snap.tiktok;
  S.intermissionUntil = 0;
  renderBoard();
  renderBot();
  renderTikTok();
  schedulePlayersRefresh();
}

// ---------------------------------------------------------------------------
// Status bar, timer, bot, TikTok
// ---------------------------------------------------------------------------
function setPill(el, text, tone) {
  el.textContent = text;
  el.className = `pill${tone ? ` pill--${tone}` : ""}`;
}

function renderStatus() {
  const conn = { connected: ["Bağlı", "ok"], connecting: ["Bağlanıyor", "wait"], reconnecting: ["Yeniden bağlanıyor", "wait"], offline: ["Kapalı", "bad"] }[S.conn] || ["?", "wait"];
  setPill($("st-conn"), conn[0], conn[1]);
  const tk = { connected: ["@" + (S.tiktok.username || ""), "ok"], connecting: ["Bağlanıyor", "wait"], error: ["Hata", "bad"] }[S.tiktok.state] || ["Bağlı değil", ""];
  setPill($("st-tiktok"), tk[0], tk[1]);
  const speedLabel = { slow: "Yavaş", normal: "Normal", fast: "Hızlı", chaos: "Kaos" }[S.sim.speed] || S.sim.speed;
  setPill($("st-bot"), S.sim.enabled ? `Açık · ${speedLabel}` : "Kapalı", S.sim.enabled ? "ok" : "");
  $("st-round").textContent = `#${fmt(S.round)}`;
  const t = S.timer;
  const timerEl = $("st-timer");
  timerEl.textContent = t.durationSec > 0 ? mmss(t.remainingSec) + (t.isGoldenMinute ? " ×2" : "") : "Süresiz";
  timerEl.className = `tabular${t.isGoldenMinute ? " pill--gold" : ""}`;
  $("st-players").textContent = fmt(S.stats.totalPlayers);
  $("st-houses").textContent = fmt(S.stats.totalHouses);
}

function renderTimer() {
  const t = S.timer;
  const big = $("timer-big");
  big.textContent = t.durationSec > 0 ? mmss(t.remainingSec) : "∞";
  big.classList.toggle("is-golden", Boolean(t.isGoldenMinute));
  const left = Math.ceil((S.intermissionUntil - Date.now()) / 1000);
  let state;
  if (left > 0) state = `Şampiyon ekranı · yeni tur ${left} sn`;
  else if (t.durationSec <= 0) state = "Süresiz tur";
  else if (t.running) state = t.isGoldenMinute ? "Altın dakika ×2" : "Çalışıyor";
  else state = "Duraklatıldı · ilk hediyede başlar";
  $("timer-state").textContent = state;
  $("btn-timer-toggle").textContent = t.running ? "Duraklat" : "Başlat";
  $("btn-timer-toggle").disabled = t.durationSec <= 0;
  const auto = $("btn-auto-restart");
  auto.textContent = `Otomatik yeni tur: ${t.autoRestart ? "Açık" : "Kapalı"}`;
  auto.classList.toggle("is-active", Boolean(t.autoRestart));
  auto.setAttribute("aria-pressed", String(Boolean(t.autoRestart)));
  auto.disabled = t.durationSec <= 0;
  auto.title = t.durationSec <= 0 ? "Süresiz turda tur bitmez; önce bir tur süresi seçin." : "";
  for (const b of $("timer-durations").querySelectorAll("[data-duration]")) {
    b.classList.toggle("is-active", Number(b.dataset.duration) === Number(t.durationSec));
  }
}

function renderBot() {
  $("btn-bot").textContent = S.sim.enabled ? "Botu durdur" : "Botu başlat";
  $("btn-bot").classList.toggle("btn-danger", S.sim.enabled);
  $("btn-bot").classList.toggle("btn-primary", !S.sim.enabled);
  for (const b of $("bot-speeds").querySelectorAll("[data-speed]")) {
    b.classList.toggle("is-active", b.dataset.speed === S.sim.speed);
  }
  renderStatus();
}

function renderTikTok() {
  const st = S.tiktok.state;
  $("tiktok-msg").textContent = S.tiktok.message || "Bağlı değil.";
  $("btn-tiktok-off").hidden = !(st === "connected" || st === "connecting");
  $("btn-tiktok").disabled = st === "connecting";
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------
function renderBoard() {
  const list = (S.topCities || []).filter((c) => Number(c.houses) > 0 || Number(c.playersCount) > 0);
  if (list.length === 0) {
    $("board").innerHTML = '<li class="empty">Henüz şehir yok. Bir senaryo çalıştırın ya da izleyici ekleyin.</li>';
    return;
  }
  const max = Math.max(1, ...list.map((c) => Number(c.houses) || 0));
  $("board").innerHTML = list
    .map(
      (c, i) => `<li>
        <span class="rk">${i + 1}</span>
        <span class="nm">${esc(c.name)} <span class="tag">${esc(c.levelLabel || "")}</span>
          ${c.shieldActive ? '<span class="tag tag--shield">kalkan</span>' : ""}
          ${c.teamFireActive ? '<span class="tag tag--fire">takım ateşi ×1.5</span>' : ""}
          <span class="tag">${fmt(c.playersCount)} oyuncu</span>
          ${c.mayor?.username ? `<span class="tag tag--mayor">lider @${esc(c.mayor.username)}</span>` : ""}
        </span>
        <span class="hs tabular">${fmt(c.houses)}</span>
        <span class="br"><i style="width:${Math.round(((Number(c.houses) || 0) / max) * 100)}%"></i></span>
      </li>`
    )
    .join("");
}

// ---------------------------------------------------------------------------
// Viewers
// ---------------------------------------------------------------------------
let playersTimer = 0;
function schedulePlayersRefresh() {
  clearTimeout(playersTimer);
  playersTimer = setTimeout(refreshPlayers, 350);
}

async function refreshPlayers() {
  const search = S.search || (S.testOnly ? "test_" : "");
  try {
    const res = await getPlayers({ limit: 200, search });
    let players = res.players || [];
    if (S.testOnly) players = players.filter((p) => p.username.startsWith("test_"));
    S.players = players;
    S.playersTotal = res.total || 0;
    // The selected viewer may be hidden by the filter ("Yalnızca test_"):
    // look it up on its own so its team is still known.
    S.actorInfo = null;
    if (S.actor && !players.some((p) => p.username === S.actor)) {
      const own = await getPlayers({ limit: 20, search: S.actor });
      S.actorInfo = (own.players || []).find((p) => p.username === S.actor) || null;
    }
  } catch {
    return;
  }
  renderViewers();
  renderActor();
}

function renderViewers() {
  const ul = $("viewers");
  if (S.players.length === 0) {
    ul.innerHTML = `<li class="empty">${S.search || S.testOnly ? "Eşleşen izleyici yok." : "Henüz izleyici yok. Yukarıdan bir test izleyicisi ekleyin."}</li>`;
  } else {
    ul.innerHTML = S.players
      .map(
        (p) => `<li><button type="button" class="viewer" data-user="${esc(p.username)}" aria-pressed="${p.username === S.actor}">
          <span class="who">@${esc(p.username)}</span><span class="team">${esc(p.cityName)}</span>
        </button></li>`
      )
      .join("");
  }
  $("viewers-count").textContent = S.playersTotal > S.players.length
    ? `${fmt(S.players.length)} / ${fmt(S.playersTotal)} izleyici gösteriliyor`
    : `${fmt(S.players.length)} izleyici`;
}

function actorPlayer() {
  return (
    S.players.find((p) => p.username === S.actor) ||
    (S.actorInfo?.username === S.actor ? S.actorInfo : null)
  );
}

function renderActor() {
  const p = actorPlayer();
  $("actor-name").textContent = S.actor ? `@${S.actor}` : "Kimse seçilmedi";
  const team = $("actor-team");
  team.textContent = p ? `${p.cityName} takımı` : S.actor ? "Takımsız" : "—";
  team.className = `team${p ? "" : " team--none"}`;
  const disabled = !S.actor;
  for (const b of document.querySelectorAll("#gifts-build .gift, #gifts-tactic .gift, .gifts--social .gift")) {
    b.disabled = disabled;
  }
  $("in-comment").disabled = disabled;
}

function selectActor(username) {
  S.actor = username;
  store.set("sy_admin_actor", username);
  renderViewers();
  renderActor();
}

// ---------------------------------------------------------------------------
// Gifts & inputs
// ---------------------------------------------------------------------------
function buildCityInputs() {
  $("city-list").innerHTML = S.cities.map((c) => `<option value="${esc(c.name)}">${esc(c.code)}</option>`).join("");
  const byName = S.cities.slice().sort((a, b) => a.name.localeCompare(b.name, "tr"));
  $("sel-target").innerHTML =
    '<option value="">Otomatik (canlıdaki gibi: en güçlü rakip)</option>' +
    byName.map((c) => `<option value="${esc(c.code)}">${esc(c.name)} (${esc(c.code)})</option>`).join("");
}

function renderGifts() {
  const build = S.gifts.filter((g) => !g.action || g.action === "build");
  const tactic = S.gifts.filter((g) => g.action === "sabotage" || g.action === "shield");
  $("gifts-build").innerHTML = build
    .map((g) => `<button type="button" class="gift" data-gift="${esc(g.id)}"><b>${esc(g.emoji)} ${esc(g.label)}</b><span>+${fmt(g.houses)} ev · ${fmt(g.coins)} jeton</span></button>`)
    .join("");
  $("gifts-tactic").innerHTML = tactic
    .map((g) =>
      g.action === "shield"
        ? `<button type="button" class="gift gift--shield" data-gift="${esc(g.id)}"><b>${esc(g.emoji)} ${esc(g.label)}</b><span>${fmt(g.shieldSeconds || 30)} sn koruma · ${fmt(g.coins)} jeton</span></button>`
        : `<button type="button" class="gift gift--sabotage" data-gift="${esc(g.id)}"><b>${esc(g.emoji)} ${esc(g.label)}</b><span>−${fmt(g.houses)} ev · ${fmt(g.coins)} jeton</span></button>`
    )
    .join("");
  renderActor();
}

// ---------------------------------------------------------------------------
// Result descriptions (what the server actually did)
// ---------------------------------------------------------------------------
function setResult(html, tone = "") {
  const el = $("result");
  el.className = `result${tone ? ` result--${tone}` : ""}`;
  el.innerHTML = html;
}

function describeJoin(evt) {
  if (!evt) return null;
  const u = `<b>@${esc(evt.username)}</b>`;
  if (evt.unchanged) return `${u} zaten <b>${esc(evt.cityName)}</b> takımında.`;
  if (evt.switched) return `${u} <b>${esc(cityName(evt.previousCityCode))}</b> takımından <b>${esc(evt.cityName)}</b> takımına geçti.`;
  return `${u} <b>${esc(evt.cityName)}</b> takımına katıldı.`;
}

function describeGift(res) {
  if (res.queued) return ["Tur arası (şampiyon ekranı): hediye <b>sıraya alındı</b>, yeni tur başlayınca işlenecek.", "warn"];
  const e = res.event;
  if (!e) return ["Sunucu hediyeyi işlemedi.", "bad"];
  const u = `@${esc(e.username)}`;
  if (e.type === "city:sabotage") {
    if (e.fizzled) return [`${esc(e.gift?.label)} boşa gitti: ${u} için evi olan rakip şehir yok.`, "warn"];
    if (e.blocked) return [`<b>Engellendi!</b> ${esc(e.gift?.label)} ${esc(withDative(e.cityName))} düştü ama kalkan açıktı, hasar 0.`, "info"];
    let s = `${esc(e.gift?.label)} ×${e.repeatCount} → <b>${esc(withDative(e.cityName))}</b> −${fmt(e.damage)} ev (${esc(e.cityName)} şimdi ${fmt(e.city?.houses)} ev). Gönderen takım: ${esc(cityName(e.attackerCityCode))}.`;
    if (res.takeover) s += ` <b>Liderlik değişti:</b> ${esc(res.takeover.newLeader?.name)} 1. sırada.`;
    return [s, "ok"];
  }
  if (e.type === "city:shield") {
    return [`${esc(e.cityName)} kalkanı açık: <b>${fmt(e.shieldSeconds)} sn</b> boyunca sabotajlar engellenir.`, "info"];
  }
  const mult = [];
  if (e.isGoldenMinute) mult.push("altın dakika ×2");
  if (e.teamFireActive) mult.push("takım ateşi ×1.5");
  let s = `${esc(e.gift?.label)} ×${e.repeatCount} → <b>${esc(withDative(e.cityName))} +${fmt(e.housesAdded)} ev</b>${mult.length ? ` (${mult.join(", ")})` : ""}. ${esc(e.cityName)}: ${fmt(e.city?.houses)} ev, ${esc(e.city?.levelLabel || "")}.`;
  if (e.autoAssigned) s += ` Takımı yoktu; rastgele <b>${esc(e.cityName)}</b> takımına atandı.`;
  if (e.leveledUp) s += ` <b>Seviye atladı!</b>`;
  if (e.teamFireTriggered) s += ` <b>Takım ateşi başladı!</b>`;
  if (res.takeover) s += ` <b>Liderlik değişti:</b> ${esc(res.takeover.newLeader?.name)} 1. sırada.`;
  return [s, "ok"];
}

function describeSocial(type, res) {
  const label = { like: "Beğeni", follow: "Takip", share: "Paylaşım" }[type];
  if (!res.accepted) return [`${label} sayılmadı: ${esc(res.message || "önce bir takıma katılmalı ya da tur sınırına ulaşıldı.")}`, "warn"];
  if (!res.housesAdded) return [`${label} sayıldı; şehir bir sonraki ev için beğeni biriktiriyor (ilk beğeni ödülü bu tur kullanıldı; şehir genelinde 100 beğeni = 1 ev).`, "info"];
  return [`${label} → ${esc(withDative(res.event?.cityName))} +${fmt(res.housesAdded)} ev.`, "ok"];
}

async function run(button, fn) {
  if (button) button.disabled = true;
  try {
    await fn();
  } catch (err) {
    setResult(`İstek başarısız: ${esc(err.message || err)}`, "bad");
  } finally {
    if (button) button.disabled = false;
    renderActor();
    schedulePlayersRefresh();
  }
}

// ---------------------------------------------------------------------------
// Low-level actions (also used by scenarios)
// ---------------------------------------------------------------------------
const act = {
  join: (username, city) => client.simulateComment({ username, text: `!katil ${city}` }),
  gift: async (username, giftId, repeatCount = 1, cityCode = "") => {
    let left = Math.max(1, Math.round(repeatCount));
    let last;
    while (left > 0) {
      const n = Math.min(500, left);
      last = await client.simulateGift({ username, giftId, repeatCount: n, cityCode });
      left -= n;
    }
    return last;
  },
  state: () => client.fetchState(),
};

const NON_LEADER_CITIES = ["61", "55", "42", "16"];

async function leaderInfo() {
  const st = await act.state();
  const list = (st.topCities || []).filter((c) => c.houses > 0);
  return { st, list, leader: list[0] || null, second: list[1] || null };
}

async function ensureBoard() {
  const info = await leaderInfo();
  if (info.list.length >= 2) return info;
  // By title, not index: the list order changes when scenarios are added.
  await SCENARIOS.find((s) => s.title === "Dört şehirlik başlangıç").run();
  return leaderInfo();
}

// ---------------------------------------------------------------------------
// One-click scenarios
// ---------------------------------------------------------------------------
const SCENARIOS = [
  {
    title: "Yeni gelenler",
    desc: "4 test izleyicisi yayına girer: biri şehir yazar, biri sohbet eder, biri beğenir, biri sessiz kalır. İzleyiciler sekmesinde görün.",
    async run() {
      const people = [
        ["test_yeni_ali", "Ali", "Merhaba! Erzurum"],
        ["test_yeni_zeynep", "Zeynep", "bu oyun nasıl oynanıyor?"],
        ["test_yeni_mert", "Mert", null],
        ["test_yeni_ece", "Ece", null],
      ];
      for (const [username, nickname, text] of people) {
        await client.simulateEnter({ username, nickname });
        if (text) await client.simulateComment({ username, text });
        await sleep(120);
      }
      await client.simulateSocial({ username: "test_yeni_mert", type: "like", count: 25 });
      return "4 kişi girdi: 1 şehir seçti, 3 kişi şehirsiz (İzleyiciler & Yorumlar sekmesine bakın).";
    },
  },
  {
    title: "Dört şehirlik başlangıç",
    desc: "test_ist, test_ank, test_izm, test_trb katılır; İstanbul +60, Ankara +40, İzmir +30, Trabzon +12 ev.",
    async run() {
      const plan = [["test_ist", "34", 60], ["test_ank", "06", 40], ["test_izm", "35", 30], ["test_trb", "61", 12]];
      for (const [u, city] of plan) await act.join(u, city);
      for (const [u, , n] of plan) await act.gift(u, "rose", n);
      return "Dört şehir hazır. Sıralamaya ve önizlemeye bakın.";
    },
  },
  {
    title: "Kıyasıya yarış",
    desc: "Bursa ve Antalya liderin üstüne çıkar, aralarında 6 ev kalır: kırmızı “kıyasıya yarış” bandı.",
    async run() {
      const { leader } = await leaderInfo();
      const base = (leader?.houses || 0) + 20;
      await act.join("test_brs", "16");
      await act.join("test_ant", "07");
      await act.gift("test_brs", "rose", base);
      await act.gift("test_ant", "rose", base - 6);
      return "Bursa ve Antalya ilk iki sırada, fark 6 ev (altın dakikada çarpan farkı değiştirebilir).";
    },
  },
  {
    title: "Liderlik değişimi",
    desc: "2. şehre bir test izleyicisi katılır ve lideri 1 ev farkla geçecek kadar gül atar.",
    async run() {
      const { leader, second } = await ensureBoard();
      const gap = leader.houses - second.houses + 1;
      await act.join("test_takipci", second.code);
      const res = await act.gift("test_takipci", "rose", gap);
      return res?.takeover ? `${second.name} lideri geçti: “Liderlik değişti” bandı çıktı.` : `${second.name} ${gap} ev aldı.`;
    },
  },
  {
    title: "Meteor: lideri vur",
    desc: "test_saldiran lider olmayan bir şehre katılır ve meteor atar; meteor otomatik olarak lideri vurur.",
    async run() {
      const { leader } = await ensureBoard();
      const city = NON_LEADER_CITIES.find((c) => c !== leader.code);
      await act.join("test_saldiran", city);
      const res = await act.gift("test_saldiran", "meteor", 1);
      const [text, tone] = describeGift(res);
      setResult(text, tone);
      return null;
    },
  },
  {
    title: "Kalkan engeli",
    desc: "Liderin takımından test_koruyucu kalkan açar, ardından test_saldiran meteor atar: ENGEL.",
    async run() {
      const { leader } = await ensureBoard();
      await act.join("test_koruyucu", leader.code);
      await act.gift("test_koruyucu", "shield", 1);
      const city = NON_LEADER_CITIES.find((c) => c !== leader.code);
      await act.join("test_saldiran", city);
      const res = await act.gift("test_saldiran", "meteor", 1);
      const [text, tone] = describeGift(res);
      setResult(text, tone);
      return null;
    },
  },
  {
    title: "Takım ateşi",
    desc: "3 farklı test izleyicisi Konya'ya katılıp art arda hediye atar: 25 sn boyunca ×1.5.",
    async run() {
      for (const u of ["test_ates1", "test_ates2", "test_ates3"]) await act.join(u, "42");
      let res;
      for (const u of ["test_ates1", "test_ates2", "test_ates3"]) res = await act.gift(u, "finger_heart", 2);
      const [text, tone] = describeGift(res);
      setResult(text, tone);
      return null;
    },
  },
  {
    title: "Altın dakika",
    desc: "Tur süresini 65 sn yapıp başlatır; 5 sn sonra son 60 saniyenin ×2 çarpanı başlar.",
    async run() {
      await client.configureTimer({ durationSec: 65, running: true });
      return "Zamanlayıcı 65 sn'den başladı. 5 sn sonra hediyeler ×2 ev verir.";
    },
  },
  {
    title: "Kalabalık giriş",
    desc: "20 test izleyicisi il adı, plaka ve kısaltma karışık yorumlarla farklı illere katılır.",
    async run() {
      const forms = (c, i) => [c.name, c.code, `!katil ${c.name.toLocaleLowerCase("tr-TR")}`][i % 3];
      const pool = S.cities.slice().sort(() => Math.random() - 0.5).slice(0, 20);
      for (let i = 0; i < pool.length; i += 1) {
        await client.simulateComment({ username: `test_izleyici_${String(i + 1).padStart(2, "0")}`, text: forms(pool[i], i) });
      }
      return `${pool.length} test izleyicisi katıldı.`;
    },
  },
  {
    title: "Beğeni yağmuru",
    desc: "Seçili izleyici (yoksa test_ist) 5 × 100 beğeni gönderir: ilk beğeni +1 ev, her 100 beğeni +1 ev.",
    async run() {
      const user = actorPlayer() ? S.actor : "test_ist";
      if (!actorPlayer()) await act.join("test_ist", "34");
      let houses = 0;
      for (let i = 0; i < 5; i += 1) {
        const res = await client.simulateSocial({ username: user, type: "like", count: 100 });
        houses += res?.housesAdded || 0;
      }
      return `@${user}: 500 beğeni → +${houses} ev.`;
    },
  },
  {
    title: "Tur sonu + hediye kuyruğu",
    desc: "Turu bitirir (şampiyon ekranı), hemen ardından test_ist 5 gül atar: hediye sıraya alınır ve yeni turda işlenir.",
    async run() {
      await ensureBoard();
      await client.configureTimer({ finishNow: true });
      const res = await act.gift("test_ist", "rose", 5);
      return res?.queued
        ? "Tur bitti; 5 gül sıraya alındı. ~10 sn sonra yeni turda İstanbul +5 ev ile başlar."
        : "Tur bitti.";
    },
  },
];

function renderScenarios() {
  $("scenarios").innerHTML = SCENARIOS.map(
    (s, i) => `<button type="button" class="scenario" data-scenario="${i}"><b>${esc(s.title)}</b><span>${esc(s.desc)}</span></button>`
  ).join("");
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------
const PREVIEW = {
  "9x16": { w: 480, h: (480 * 16) / 9, src: "/?layout=9x16&obs=1" },
  "16x9": { w: 1280, h: 720, src: "/?layout=16x9&obs=1" },
};

function renderPreview() {
  const box = $("preview");
  for (const b of $("preview-modes").querySelectorAll("[data-preview]")) {
    b.classList.toggle("is-active", b.dataset.preview === S.preview);
  }
  box.classList.toggle("is-wide", S.preview === "16x9");
  box.classList.toggle("is-off", S.preview === "off");
  if (S.preview === "off") {
    box.innerHTML = '<p class="hint">Önizleme kapalı (oyun ekranını ayrı sekmede açabilirsiniz).</p>';
    return;
  }
  const cfg = PREVIEW[S.preview];
  box.innerHTML = `<iframe title="Oyun önizlemesi" src="${cfg.src}" width="${cfg.w}" height="${Math.round(cfg.h)}" loading="lazy"></iframe>`;
  fitPreview();
}

function fitPreview() {
  const cfg = PREVIEW[S.preview];
  const frame = $("preview").querySelector("iframe");
  if (!cfg || !frame) return;
  const box = $("preview");
  const scale = Math.min(box.clientWidth / cfg.w, box.clientHeight / cfg.h);
  frame.style.transform = `translateX(-50%) scale(${scale})`;
}

const previewObserver = new ResizeObserver(fitPreview);
previewObserver.observe($("preview"));

// ---------------------------------------------------------------------------
// Event log
// ---------------------------------------------------------------------------
const LOG_KINDS = [
  ["chat", "Yorum"],
  ["enter", "Giriş"],
  ["join", "Katılım"],
  ["build", "İnşa"],
  ["sabotage", "Sabotaj"],
  ["shield", "Kalkan"],
  ["takeover", "Liderlik"],
  ["round", "Tur"],
  ["system", "Sistem"],
  ["timer", "Zamanlayıcı"],
];
const MAX_LOG = 300;

function describeEvent(type, d) {
  switch (type) {
    case "player:join":
      return ["join", describeJoin(d)];
    case "chat:message":
      return ["chat", `<b>@${esc(d.username)}</b>: ${esc(d.text)}${d.cityName ? ` → ${esc(d.cityName)}` : ""}`];
    case "viewer:enter":
      return ["enter", `<b>@${esc(d.username)}</b> yayına girdi${d.joinedCity ? ` (${esc(d.joinedCity.name)} takımı)` : " · henüz şehir yok"}`];
    case "city:build": {
      const what = d.source ? { like: `Beğeni ×${fmt(d.socialCount)}`, follow: "Takip", share: "Paylaşım" }[d.source] : `${esc(d.gift?.label)} ×${d.repeatCount}`;
      const mult = d.multiplier > 1 ? ` (×${d.multiplier})` : "";
      return ["build", `<b>@${esc(d.username)}</b> ${what} → ${esc(withDative(d.cityName))} +${fmt(d.housesAdded)} ev${mult}`];
    }
    case "city:sabotage":
      return ["sabotage", d.fizzled
        ? `<b>@${esc(d.username)}</b> ${esc(d.gift?.label)} boşa gitti (rakip yok)`
        : d.blocked
          ? `<b>@${esc(d.username)}</b> ${esc(d.gift?.label)} → ${esc(d.cityName)} <b>kalkana çarptı</b>`
          : `<b>@${esc(d.username)}</b> ${esc(d.gift?.label)} → ${esc(withDative(d.cityName))} −${fmt(d.damage)} ev`];
    case "city:shield":
      return ["shield", `<b>@${esc(d.username)}</b> ${esc(d.cityName)} için kalkan açtı (${fmt(d.shieldSeconds)} sn)`];
    case "city:takeover":
      return ["takeover", `<b>${esc(d.newLeader?.name)}</b> lider oldu${d.previousLeader ? ` (${esc(d.previousLeader.name)} geçildi)` : ""}${d.triggerPlayer?.username ? ` · @${esc(d.triggerPlayer.username)}` : ""}`];
    case "round:ended":
      return ["round", `Tur #${fmt(d.round)} bitti · şampiyon ${d.champion ? `<b>${esc(d.champion.name)}</b> (${fmt(d.champion.houses)} ev)` : "yok"}${d.mvp ? ` · MVP @${esc(d.mvp.username)}` : ""}`];
    case "state:sync":
      return ["round", `Durum eşitlendi · tur #${fmt(d.round)}`];
    case "timer:tick":
      return ["timer", `Zamanlayıcı ${mmss(d.remainingSec)}${d.running ? "" : " (duraklatıldı)"}${d.isGoldenMinute ? " · altın dakika" : ""}`];
    case "tiktok:status":
      return ["system", `TikTok: ${esc(d.message || d.state)}`];
    case "sim:status":
      return ["system", `Demo bot ${d.enabled ? `açık (${esc(d.speed)})` : "kapalı"}`];
    default:
      return ["system", esc(type)];
  }
}

function addLog(type, data) {
  const [kind, text] = describeEvent(type, data);
  const entry = { id: ++S.logSeq, ts: Date.now(), type, kind, text, data };
  S.log.unshift(entry);
  if (S.log.length > MAX_LOG) S.log.length = MAX_LOG;
  if (S.logPaused || !S.filters.has(kind)) return;
  const ul = $("log");
  ul.insertAdjacentHTML("afterbegin", logItem(entry));
  while (ul.children.length > MAX_LOG) ul.lastElementChild.remove();
}

function logItem(e) {
  return `<li class="k-${e.kind}" data-id="${e.id}"><details><summary><time>${clock(e.ts)}</time><span>${e.text}</span></summary><pre></pre></details></li>`;
}

function renderLog() {
  $("log").innerHTML = S.log.filter((e) => S.filters.has(e.kind)).map(logItem).join("");
  $("log-filters").innerHTML = LOG_KINDS.map(
    ([k, label]) => `<button type="button" class="chip" data-kind="${k}" aria-pressed="${S.filters.has(k)}">${label}</button>`
  ).join("");
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------
function bind() {
  // Round & timer
  $("timer-durations").addEventListener("click", (e) => {
    const b = e.target.closest("[data-duration]");
    if (b) run(b, () => client.configureTimer({ durationSec: Number(b.dataset.duration) }));
  });
  $("btn-timer-toggle").addEventListener("click", (e) => run(e.currentTarget, () => client.configureTimer({ running: !S.timer.running })));
  $("btn-golden").addEventListener("click", (e) => run(e.currentTarget, () => client.configureTimer({ durationSec: 65, running: true })));
  $("btn-finish").addEventListener("click", (e) => run(e.currentTarget, () => client.configureTimer({ finishNow: true })));
  $("btn-auto-restart").addEventListener("click", (e) =>
    run(e.currentTarget, async () => {
      const res = await client.configureTimer({ autoRestart: !S.timer.autoRestart });
      if (res?.timer) S.timer = res.timer;
      renderTimer();
      setResult(
        S.timer.autoRestart
          ? "Otomatik yeni tur açık: her tur bitince yeni tur kendiliğinden başlar ve süre işler."
          : "Otomatik yeni tur kapalı: yeni turun süresi ilk hediyede ya da Başlat ile başlar.",
        "ok"
      );
    })
  );

  let armTimer = 0;
  $("btn-reset").addEventListener("click", (e) => {
    const b = e.currentTarget;
    if (!b.classList.contains("is-armed")) {
      b.classList.add("is-armed");
      b.textContent = "Emin misiniz? Tekrar tıklayın";
      armTimer = setTimeout(() => {
        b.classList.remove("is-armed");
        b.textContent = "Yeni tur başlat (sıfırla)";
      }, 3500);
      return;
    }
    clearTimeout(armTimer);
    b.classList.remove("is-armed");
    b.textContent = "Yeni tur başlat (sıfırla)";
    run(b, async () => {
      await client.resetGame();
      setResult("Yeni tur başladı. İzleyicilerin takımları korundu.", "ok");
    });
  });

  // Bot
  $("btn-bot").addEventListener("click", (e) =>
    run(e.currentTarget, async () => {
      const res = await client.setDemoBot({ enabled: !S.sim.enabled, speed: S.sim.speed });
      if (res?.simulation) S.sim = res.simulation;
      renderBot();
    })
  );
  $("bot-speeds").addEventListener("click", (e) => {
    const b = e.target.closest("[data-speed]");
    if (!b) return;
    run(b, async () => {
      const res = await client.setDemoBot({ speed: b.dataset.speed });
      if (res?.simulation) S.sim = res.simulation;
      renderBot();
    });
  });

  // TikTok
  $("form-tiktok").addEventListener("submit", (e) => {
    e.preventDefault();
    const username = $("in-tiktok").value.trim().replace(/^@+/, "");
    if (!username) {
      $("tiktok-msg").textContent = "Bir TikTok kullanıcı adı yazın.";
      return;
    }
    run($("btn-tiktok"), async () => {
      try {
        await client.connectTikTok(username);
      } catch (err) {
        $("tiktok-msg").textContent = err.message || "Bağlanılamadı.";
      }
    });
  });
  $("btn-tiktok-off").addEventListener("click", (e) => run(e.currentTarget, () => client.disconnectTikTok()));

  // Viewers
  $("form-join").addEventListener("submit", (e) => {
    e.preventDefault();
    const username = $("in-new-user").value.trim().replace(/^@+/, "");
    const city = $("in-new-city").value.trim();
    if (!username || !city) {
      setResult("Kullanıcı adı ve şehir yazın.", "warn");
      return;
    }
    run(e.submitter, async () => {
      const res = await act.join(username, city);
      if (!res.matched) {
        setResult(`“${esc(city)}” bir ile eşleşmedi. İl adı, plaka (ör. 35) ya da kısaltma (ör. urfa) deneyin.`, "bad");
        return;
      }
      selectActor(username);
      setResult(describeJoin(res.event), "ok");
    });
  });

  let searchTimer = 0;
  $("in-search").addEventListener("input", (e) => {
    S.search = e.target.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(refreshPlayers, 250);
  });
  $("chk-test-only").checked = S.testOnly;
  $("chk-test-only").addEventListener("change", (e) => {
    S.testOnly = e.target.checked;
    store.set("sy_admin_test_only", S.testOnly ? "1" : "0");
    refreshPlayers();
  });
  $("viewers").addEventListener("click", (e) => {
    const b = e.target.closest("[data-user]");
    if (b) selectActor(b.dataset.user);
  });

  // Actor actions
  $("form-comment").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("in-comment").value.trim();
    if (!S.actor || !text) return;
    run(e.submitter, async () => {
      const res = await client.simulateComment({ username: S.actor, text });
      $("in-comment").value = "";
      if (res.matched) setResult(`Yorum “${esc(text)}”: ${describeJoin(res.event)}`, "ok");
      else setResult(`Yorum “${esc(text)}” hiçbir ile eşleşmedi; takım değişmedi.`, "warn");
    });
  });

  $("gift-counts").addEventListener("click", (e) => {
    const b = e.target.closest("[data-count]");
    if (!b) return;
    S.count = Number(b.dataset.count) || 1;
    for (const x of $("gift-counts").querySelectorAll("[data-count]")) x.classList.toggle("is-active", x === b);
  });

  const onGift = (e) => {
    const b = e.target.closest("[data-gift]");
    if (!b || !S.actor) return;
    const gift = S.gifts.find((g) => g.id === b.dataset.gift);
    const target = gift?.action === "sabotage" ? $("sel-target").value : "";
    run(b, async () => {
      const res = await act.gift(S.actor, b.dataset.gift, S.count, target);
      const [text, tone] = describeGift(res);
      setResult(text, tone);
    });
  };
  $("gifts-build").addEventListener("click", onGift);
  $("gifts-tactic").addEventListener("click", onGift);

  document.querySelector(".gifts--social").addEventListener("click", (e) => {
    const b = e.target.closest("[data-social]");
    if (!b || !S.actor) return;
    const type = b.dataset.social;
    run(b, async () => {
      const res = await client.simulateSocial({ username: S.actor, type, count: Number(b.dataset.count) || 1 });
      const [text, tone] = describeSocial(type, res);
      setResult(text, tone);
    });
  });

  // Scenarios
  $("scenarios").addEventListener("click", (e) => {
    const b = e.target.closest("[data-scenario]");
    if (!b) return;
    const sc = SCENARIOS[Number(b.dataset.scenario)];
    setResult(`Senaryo çalışıyor: <b>${esc(sc.title)}</b>…`, "info");
    run(b, async () => {
      const summary = await sc.run();
      if (summary) setResult(`<b>${esc(sc.title)}:</b> ${esc(summary)}`, "ok");
    });
  });

  // Preview
  $("preview-modes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-preview]");
    if (!b) return;
    S.preview = b.dataset.preview;
    store.set("sy_admin_preview", S.preview);
    renderPreview();
  });

  // Log
  $("log-filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-kind]");
    if (!b) return;
    const k = b.dataset.kind;
    if (S.filters.has(k)) S.filters.delete(k);
    else S.filters.add(k);
    renderLog();
  });
  $("btn-log-pause").addEventListener("click", (e) => {
    S.logPaused = !S.logPaused;
    e.currentTarget.setAttribute("aria-pressed", String(S.logPaused));
    e.currentTarget.textContent = S.logPaused ? "Devam et" : "Duraklat";
    if (!S.logPaused) renderLog();
  });
  $("btn-log-clear").addEventListener("click", () => {
    S.log = [];
    renderLog();
  });
  $("log").addEventListener(
    "toggle",
    (e) => {
      const det = e.target;
      if (!det.open) return;
      const id = Number(det.closest("li")?.dataset.id);
      const entry = S.log.find((x) => x.id === id);
      const pre = det.querySelector("pre");
      if (entry && pre && !pre.textContent) pre.textContent = JSON.stringify({ type: entry.type, data: entry.data }, null, 2);
    },
    true
  );
}

// ---------------------------------------------------------------------------
// Views (tabs): Kontrol / İzleyiciler & Yorumlar
// ---------------------------------------------------------------------------
let viewersView = null;

function showView(view) {
  const viewers = view === "viewers";
  $("view-control").hidden = viewers;
  $("view-viewers").hidden = !viewers;
  $("tab-control").setAttribute("aria-selected", String(!viewers));
  $("tab-viewers").setAttribute("aria-selected", String(viewers));
  store.set("sy_admin_view", viewers ? "viewers" : "control");
  if (location.hash !== (viewers ? "#izleyiciler" : "")) {
    history.replaceState(null, "", viewers ? "#izleyiciler" : location.pathname + location.search);
  }
  viewersView?.setVisible(viewers);
}

function bindViews() {
  viewersView = initViewersView({
    onActAs: (username) => {
      selectActor(username);
      showView("control");
      refreshPlayers();
      $("actor-card").scrollIntoView({ behavior: "smooth", block: "start" });
      setResult(`<b>@${esc(username)}</b> seçildi: bu izleyici adına yorum, hediye veya beğeni gönderebilirsiniz.`, "info");
    },
    onUnseenChange: (n) => {
      const badge = $("tab-viewers-badge");
      badge.hidden = n <= 0;
      badge.textContent = n > 99 ? "99+" : String(n);
    },
  });
  $("tab-control").addEventListener("click", () => showView("control"));
  $("tab-viewers").addEventListener("click", () => showView("viewers"));
  const start = location.hash === "#izleyiciler" ? "viewers" : store.get("sy_admin_view", "control");
  showView(start === "viewers" ? "viewers" : "control");
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
renderScenarios();
renderLog();
renderPreview();
renderBoard();
renderActor();
renderTimer();
bind();
bindViews();
client.start();
// Keeps the champion-overlay countdown moving between server ticks.
setInterval(renderTimer, 1000);
