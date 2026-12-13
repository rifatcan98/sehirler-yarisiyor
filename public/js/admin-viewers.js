/**
 * Admin panel — "İzleyiciler & Yorumlar" screen.
 *
 * Shows everyone the stream has seen (entered the LIVE, commented, liked or
 * gifted; joined a city or not) from GET /api/viewers, a detail card for the
 * selected viewer and the live chat (GET /api/comments + `chat:message`).
 * Read-only: actions go back to the Control view through `onActAs`.
 *
 * Usernames, nicknames and comments come from TikTok: always render them
 * through esc() or textContent.
 */

import { withDative } from "./hud-controller.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => Number(n || 0).toLocaleString("tr-TR");
const $ = (id) => document.getElementById(id);

export function relativeTime(ts, now = Date.now()) {
  if (!ts) return "—";
  const sec = Math.max(0, Math.round((now - ts) / 1000));
  if (sec < 10) return "şimdi";
  if (sec < 60) return `${sec} sn önce`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} dk önce`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} sa önce`;
  return new Date(ts).toLocaleDateString("tr-TR");
}

function clock(ts) {
  return ts ? new Date(ts).toLocaleTimeString("tr-TR", { hour12: false }) : "—";
}

function avatar(v, large = false) {
  const cls = `avatar${large ? " avatar--lg" : ""}`;
  const url = typeof v?.avatarUrl === "string" && v.avatarUrl.startsWith("https://") ? v.avatarUrl : "";
  // First character, not first UTF-16 unit: "🔥Ali" → "🔥".
  const initial = esc(Array.from(String(v?.nickname || v?.username || "?").trim())[0] || "?");
  if (!url) return `<span class="${cls}" aria-hidden="true">${initial}</span>`;
  return `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-initial="${initial}">`;
}

function cityTag(v) {
  return v.cityName
    ? `<span class="city-tag">${esc(v.cityName)}</span>`
    : '<span class="city-tag city-tag--none">Şehir yok</span>';
}

function joinBadge(c) {
  if (!c.cityName) return "";
  const text = {
    joined: `→ ${withDative(c.cityName)} katıldı`,
    switched: `→ ${withDative(c.cityName)} geçti`,
    same: `${c.cityName} (zaten)`,
  }[c.joinResult] || c.cityName;
  return `<span class="city-tag">${esc(text)}</span>`;
}

export function initViewersView({ onActAs, onUnseenChange } = {}) {
  const S = {
    visible: false,
    filter: "all",
    sort: "recent",
    search: "",
    viewers: [],
    counts: {},
    totals: {},
    total: 0,
    selected: null,
    comments: [],
    chatFilter: "all",
    chatPaused: false,
    unseen: 0,
    newIds: new Set(),
  };

  // Only the newest request may render: an older, slower answer must not
  // overwrite a newer filter or search.
  let viewersSeq = 0;
  let commentsSeq = 0;

  async function refreshViewers() {
    const seq = ++viewersSeq;
    const params = new URLSearchParams({ limit: "500", filter: S.filter, sort: S.sort, search: S.search });
    try {
      const res = await fetch(`/api/viewers?${params}`);
      if (!res.ok || seq !== viewersSeq) return;
      const body = await res.json();
      if (seq !== viewersSeq) return;
      S.viewers = body.viewers || [];
      S.counts = body.counts || {};
      S.totals = body.totals || {};
      S.total = body.total || 0;
    } catch {
      return;
    }
    renderSummary();
    renderRows();
    renderDetail();
  }

  async function refreshComments() {
    const seq = ++commentsSeq;
    try {
      const res = await fetch("/api/comments?limit=200");
      if (!res.ok || seq !== commentsSeq) return;
      const fetched = (await res.json()).comments || [];
      if (seq !== commentsSeq) return;
      // Keep live comments that arrived while the request was in flight.
      const newest = fetched.reduce((max, c) => Math.max(max, Number(c.id) || 0), 0);
      const live = S.comments.filter((c) => (Number(c.id) || 0) > newest);
      S.comments = [...live, ...fetched].slice(0, 300);
    } catch {
      return;
    }
    renderChat();
    renderDetail();
  }

  let viewersTimer = 0;
  function scheduleViewers(delay = 700) {
    if (!S.visible) return;
    if (viewersTimer) return;
    viewersTimer = setTimeout(() => {
      viewersTimer = 0;
      refreshViewers();
    }, delay);
  }

  function renderSummary() {
    $("sum-all").textContent = fmt(S.counts.all);
    $("sum-joined").textContent = fmt(S.counts.joined);
    $("sum-notjoined").textContent = fmt(S.counts.notJoined);
    $("sum-comments").textContent = fmt(S.totals.comments);
    $("sum-likes").textContent = fmt(S.totals.likes);
    $("sum-coins").textContent = fmt(S.totals.coins);
    for (const key of ["all", "joined", "notJoined", "live", "test"]) {
      const el = $(`cnt-${key}`);
      if (el) el.textContent = fmt(S.counts[key]);
    }
    $("vw-count").textContent =
      S.total > S.viewers.length ? `${fmt(S.viewers.length)} / ${fmt(S.total)} gösteriliyor` : `${fmt(S.total)} izleyici`;
  }

  function renderRows() {
    const tbody = $("vw-rows");
    if (S.viewers.length === 0) {
      const empty =
        S.search || S.filter !== "all"
          ? "Eşleşen izleyici yok."
          : "Henüz kimse görülmedi. TikTok'a bağlanınca yayına girenler, yorum ve beğeni yapanlar burada listelenir.";
      tbody.innerHTML = `<tr><td colspan="8" class="empty">${empty}</td></tr>`;
      return;
    }
    const now = Date.now();
    tbody.innerHTML = S.viewers
      .map((v) => {
        const selected = v.username === S.selected;
        const nick = v.nickname && v.nickname !== v.username ? v.nickname : "";
        return `<tr tabindex="0" data-user="${esc(v.username)}" aria-selected="${selected}">
          <td><div class="vw-who">${avatar(v)}<div><b>${esc(nick || "@" + v.username)}${v.isTest ? '<span class="test-tag">test</span>' : ""}</b>${nick ? `<small>@${esc(v.username)}</small>` : ""}</div></div></td>
          <td>${cityTag(v)}</td>
          <td class="num">${fmt(v.comments)}</td>
          <td class="num">${fmt(v.likes)}</td>
          <td class="num">${v.gifts ? `${fmt(v.gifts)} <span class="hint">· ${fmt(v.coins)} jeton</span>` : "0"}</td>
          <td class="num">${fmt(v.houses)}</td>
          <td class="vw-when" title="${esc(clock(v.lastActiveAt))}" data-ts="${Number(v.lastActiveAt) || 0}">${esc(relativeTime(v.lastActiveAt, now))}</td>
          <td><div class="vw-last" title="${esc(v.lastComment || "")}">${v.lastComment ? esc(v.lastComment) : '<span class="hint">—</span>'}</div></td>
        </tr>`;
      })
      .join("");
  }

  function renderDetail() {
    const box = $("vw-detail");
    const v = S.viewers.find((x) => x.username === S.selected);
    if (!v) {
      box.innerHTML = S.selected
        ? `<p class="hint">@${esc(S.selected)} bu filtrede görünmüyor.</p>`
        : '<p class="hint">Ayrıntılarını görmek için listeden bir izleyici seçin.</p>';
      return;
    }
    const mine = S.comments.filter((c) => c.username === v.username).slice(0, 8);
    const nick = v.nickname && v.nickname !== v.username ? v.nickname : "";
    box.innerHTML = `
      <div class="vw-detail-head">${avatar(v, true)}
        <div><h2>${esc(nick || "@" + v.username)}</h2>
          <span class="hint">@${esc(v.username)}</span> ${cityTag(v)}${v.isTest ? '<span class="test-tag">test</span>' : ""}
        </div>
      </div>
      ${
        v.cityName
          ? ""
          : `<p class="vw-tip">Henüz şehir seçmedi. Yayında söyleyebilirsiniz: “@${esc(v.username)}, şehrini yorumlara yaz, hemen takımına katıl!”</p>`
      }
      <dl class="vw-stats">
        <div><dt>Yorum</dt><dd>${fmt(v.comments)}</dd></div>
        <div><dt>Beğeni</dt><dd>${fmt(v.likes)}</dd></div>
        <div><dt>Ev</dt><dd>${fmt(v.houses)}</dd></div>
        <div><dt>Hediye</dt><dd>${fmt(v.gifts)}</dd></div>
        <div><dt>Jeton</dt><dd>${fmt(v.coins)}</dd></div>
        <div><dt>Takip / Paylaşım</dt><dd>${fmt(v.follows)} / ${fmt(v.shares)}</dd></div>
      </dl>
      <ul class="vw-facts">
        <li>İlk görülme: ${esc(clock(v.firstSeenAt))}</li>
        <li>Yayına giriş: ${v.enteredAt ? `${esc(clock(v.enteredAt))} (${fmt(v.visits)} kez)` : "görülmedi"}</li>
        <li>Son etkinlik: <span data-ts="${Number(v.lastActiveAt) || 0}">${esc(relativeTime(v.lastActiveAt))}</span></li>
      </ul>
      <h3>Son yorumları</h3>
      ${
        mine.length
          ? `<ol class="chat">${mine.map((c) => chatItem(c, false)).join("")}</ol>`
          : v.lastComment
            ? `<p>${esc(v.lastComment)} <span class="hint">(${esc(clock(v.lastCommentAt))})</span></p>`
            : '<p class="hint">Yorum yok.</p>'
      }
      <div class="row">
        <button type="button" class="btn btn-primary" data-act-as="${esc(v.username)}">Bu izleyici olarak test et</button>
        <button type="button" class="btn" data-copy="@${esc(v.username)}">@ adını kopyala</button>
      </div>`;
  }

  function chatItem(c, interactive = true) {
    const cls = [c.cityName ? "is-city" : "", S.newIds.has(c.id) ? "is-new" : ""].filter(Boolean).join(" ");
    const name = esc(c.nickname && c.nickname !== c.username ? c.nickname : "@" + c.username);
    return `<li class="${cls}">${avatar(c)}<div>
      <div class="meta">${interactive ? `<button type="button" data-user="${esc(c.username)}">${name}</button>` : `<b>${name}</b>`}
        <time>${esc(clock(c.timestamp))}</time>${joinBadge(c)}${c.isTest ? '<span class="test-tag">test</span>' : ""}</div>
      <p>${esc(c.text)}</p></div></li>`;
  }

  function renderChat() {
    // Hidden or paused: render when the view opens / resumes.
    if (S.chatPaused || !S.visible) return;
    const list = S.comments.filter((c) =>
      S.chatFilter === "city" ? Boolean(c.cityName) : S.chatFilter === "other" ? !c.cityName : true
    );
    $("chat").innerHTML = list.length
      ? list.slice(0, 150).map((c) => chatItem(c)).join("")
      : '<li class="empty">Henüz yorum yok.</li>';
    S.newIds.clear();
  }

  function select(username) {
    S.selected = username;
    for (const tr of $("vw-rows").querySelectorAll("tr[data-user]")) {
      tr.setAttribute("aria-selected", String(tr.dataset.user === username));
    }
    renderDetail();
  }

  function setUnseen(n) {
    S.unseen = n;
    onUnseenChange?.(n);
  }

  // ----- bindings -----
  let searchTimer = 0;
  $("vw-search").addEventListener("input", (e) => {
    S.search = e.target.value.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(refreshViewers, 250);
  });
  $("vw-filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-filter]");
    if (!b) return;
    S.filter = b.dataset.filter;
    for (const x of $("vw-filters").querySelectorAll("[data-filter]")) x.setAttribute("aria-pressed", String(x === b));
    refreshViewers();
  });
  $("vw-sort").addEventListener("change", (e) => {
    S.sort = e.target.value;
    refreshViewers();
  });
  $("vw-rows").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-user]");
    if (tr) select(tr.dataset.user);
  });
  $("vw-rows").addEventListener("keydown", (e) => {
    const tr = e.target.closest("tr[data-user]");
    if (!tr) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select(tr.dataset.user);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? tr.nextElementSibling : tr.previousElementSibling;
      if (next?.dataset.user) {
        next.focus();
        select(next.dataset.user);
      }
    }
  });
  $("chat").addEventListener("click", (e) => {
    const b = e.target.closest("[data-user]");
    if (!b) return;
    clearTimeout(searchTimer); // a pending search must not undo this
    S.search = "";
    $("vw-search").value = "";
    S.filter = "all";
    for (const x of $("vw-filters").querySelectorAll("[data-filter]")) {
      x.setAttribute("aria-pressed", String(x.dataset.filter === "all"));
    }
    S.selected = b.dataset.user;
    refreshViewers();
  });
  $("chat-filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-chat]");
    if (!b) return;
    S.chatFilter = b.dataset.chat;
    for (const x of $("chat-filters").querySelectorAll("[data-chat]")) x.setAttribute("aria-pressed", String(x === b));
    renderChat();
  });
  $("btn-chat-pause").addEventListener("click", (e) => {
    S.chatPaused = !S.chatPaused;
    e.currentTarget.setAttribute("aria-pressed", String(S.chatPaused));
    e.currentTarget.textContent = S.chatPaused ? "Devam et" : "Duraklat";
    if (!S.chatPaused) renderChat();
  });
  $("vw-detail").addEventListener("click", async (e) => {
    const act = e.target.closest("[data-act-as]");
    if (act) {
      onActAs?.(act.dataset.actAs);
      return;
    }
    const copy = e.target.closest("[data-copy]");
    if (copy) {
      try {
        await navigator.clipboard.writeText(copy.dataset.copy);
        copy.textContent = "Kopyalandı!";
        setTimeout(() => {
          copy.textContent = "@ adını kopyala";
        }, 1500);
      } catch {
        // clipboard unavailable: nothing to do
      }
    }
  });
  // Avatar images TikTok refuses to serve fall back to the initial.
  document.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.classList.contains("avatar")) return;
      const span = document.createElement("span");
      span.className = img.className;
      span.setAttribute("aria-hidden", "true");
      span.textContent = img.dataset.initial || "?";
      img.replaceWith(span);
    },
    true
  );
  // Keeps "12 sn önce" fresh without rebuilding the table (keeps focus,
  // does not re-request avatars).
  setInterval(() => {
    if (!S.visible) return;
    const now = Date.now();
    for (const el of document.querySelectorAll("#vw-rows [data-ts], #vw-detail [data-ts]")) {
      el.textContent = relativeTime(Number(el.dataset.ts), now);
    }
  }, 15000);

  return {
    setVisible(visible) {
      S.visible = visible;
      if (visible) {
        setUnseen(0);
        refreshViewers();
        refreshComments();
      }
    },
    handleEvent(type, data) {
      switch (type) {
        case "chat:message":
          if (!data) return;
          S.comments.unshift(data);
          if (S.comments.length > 300) S.comments.length = 300;
          S.newIds.add(data.id);
          if (S.newIds.size > 300) S.newIds.clear();
          renderChat();
          if (S.visible) {
            scheduleViewers();
          } else if (!data.isTest) {
            setUnseen(S.unseen + 1);
          }
          break;
        case "state:sync":
          // Also sent after a reconnect: fetch the comments we missed.
          if (S.visible) refreshComments();
          scheduleViewers();
          break;
        case "viewer:activity":
        case "viewer:enter":
        case "player:join":
        case "city:build":
        case "city:sabotage":
        case "city:shield":
          scheduleViewers();
          break;
        default:
          break;
      }
    },
  };
}
