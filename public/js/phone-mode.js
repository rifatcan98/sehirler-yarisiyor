/**
 * Phone Broadcast Mode (`?phone=1`)
 *
 * For streamers who go LIVE from the TikTok phone app with screen sharing:
 * the phone browser shows the game and TikTok broadcasts the phone screen.
 *
 * - A start card explains the steps (Do Not Disturb, start the screen-share
 *   LIVE, come back) and disappears on "Yayına Başla", so nothing but the game
 *   is on screen during the broadcast.
 * - Requests fullscreen where the browser allows it (Android Chrome) and
 *   re-enters it on the next tap if it was left; iPhone Safari has no page
 *   fullscreen, so the card explains "Ana Ekrana Ekle" (manifest + apple meta
 *   open the game without browser bars from the home screen).
 * - Keeps the screen awake with the Screen Wake Lock API (https only: the
 *   tunnel link or the home-screen app); otherwise it tells the streamer to
 *   turn auto-lock off.
 * - After the start, taps on the map are ignored (no tooltips or city
 *   selection on stream).
 * - Landscape by default (`orient`), because TikTok's mobile gaming LIVE
 *   broadcasts the screen sideways: fullscreen locks to landscape where the
 *   browser allows it, and a "rotate your phone" prompt (CSS, orientation
 *   media query) covers the screen while the phone is held upright.
 *   `?phone=1&orient=portrait` keeps the vertical 9:16 broadcast.
 */

export function isStandaloneDisplay() {
  if (typeof window === "undefined") return false;
  const media = (query) => window.matchMedia?.(query).matches === true;
  return media("(display-mode: fullscreen)") || media("(display-mode: standalone)") || navigator.standalone === true;
}

export function isIOSDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  // iPadOS reports itself as a Mac with touch.
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function canRequestFullscreen() {
  const root = document.documentElement;
  return Boolean(
    (document.fullscreenEnabled && root.requestFullscreen) ||
      (document.webkitFullscreenEnabled && root.webkitRequestFullscreen)
  );
}

function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

async function enterFullscreen(orient = "landscape") {
  const root = document.documentElement;
  try {
    if (root.requestFullscreen) {
      await root.requestFullscreen({ navigationUI: "hide" });
    } else if (root.webkitRequestFullscreen) {
      root.webkitRequestFullscreen();
    }
    await window.screen?.orientation?.lock?.(orient === "portrait" ? "portrait" : "landscape");
  } catch {
    // Refused (no user gesture, unsupported orientation lock): keep going.
  }
}

/** Screen Wake Lock that is re-acquired when the page becomes visible again. */
export function createWakeLock(nav = typeof navigator !== "undefined" ? navigator : undefined) {
  const supported = Boolean(nav && "wakeLock" in nav && typeof window !== "undefined" && window.isSecureContext);
  let sentinel = null;
  let wanted = false;

  async function acquire() {
    if (!supported || !wanted || sentinel || document.visibilityState !== "visible") return;
    try {
      sentinel = await nav.wakeLock.request("screen");
      sentinel.addEventListener?.("release", () => {
        sentinel = null;
      });
    } catch {
      sentinel = null;
    }
  }

  if (supported) {
    // Switching to the TikTok app releases the lock; take it back on return.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") acquire();
    });
  }

  return {
    supported,
    enable() {
      wanted = true;
      return acquire();
    },
    isActive() {
      return Boolean(sentinel);
    },
  };
}

function el(tag, { className, text, attrs } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  for (const [name, value] of Object.entries(attrs || {})) node.setAttribute(name, value);
  for (const child of children) node.append(child);
  return node;
}

/** A list item with a bold lead-in, built without innerHTML. */
function step(lead, rest) {
  return el("li", {}, [el("strong", { text: lead }), document.createTextNode(` ${rest}`)]);
}

function buildRotatePrompt() {
  return el("div", { className: "phone-rotate", attrs: { id: "phone-rotate", "aria-hidden": "true" } }, [
    el("div", { className: "phone-rotate__icon", text: "📱" }),
    el("p", { className: "phone-rotate__title", text: "Telefonu yan çevirin" }),
    el("p", {
      className: "phone-rotate__text",
      text: "TikTok oyun modu yayını yatay gösterir. Otomatik döndürme kapalıysa açın.",
    }),
  ]);
}

function buildStartCard({ fullscreenNote, wakeNote, soundEnabled, orient }) {
  const sound = el("input", { attrs: { type: "checkbox", id: "phone-start-sound" } });
  sound.checked = Boolean(soundEnabled);
  const start = el("button", {
    className: "btn btn-primary phone-start__button",
    text: "Yayına Başla",
    attrs: { type: "button", id: "phone-start-button" },
  });

  const card = el("div", { className: "phone-start__card" }, [
    el("h2", { className: "phone-start__title", text: "📱 Telefon Yayın Modu", attrs: { id: "phone-start-title" } }),
    el("ol", { className: "phone-start__steps" }, [
      step("Rahatsız Etmeyin", "modunu açın; gelen bildirimler yayında görünür."),
      ...(orient === "landscape"
        ? [step("Telefonu yan çevirin:", "yayın yatay (oyun modu) olarak ayarlı; otomatik döndürme açık olmalı.")]
        : []),
      step("TikTok'ta ekran paylaşımlı LIVE", "başlatın (Mobil Oyun / Ekran paylaşımı), sonra bu sayfaya dönün."),
      step("Yayına Başla'ya", "dokunun. Bu kutu kaybolur, ekranda yalnızca oyun kalır."),
    ]),
    el("ul", { className: "phone-start__notes" }, [
      el("li", { text: fullscreenNote }),
      el("li", { text: wakeNote }),
    ]),
    el("label", { className: "phone-start__sound", attrs: { for: "phone-start-sound" } }, [
      sound,
      document.createTextNode(" Ses efektleri (telefon hoparlöründen)"),
    ]),
    start,
    el("p", {
      className: "phone-start__hint",
      text: "Oyunu bilgisayardaki Yayıncı Paneli'nden yönetin: TikTok'a bağlan, tur süresi, sıfırlama.",
    }),
  ]);

  const overlay = el(
    "div",
    {
      className: "phone-start",
      attrs: { id: "phone-start", role: "dialog", "aria-modal": "true", "aria-labelledby": "phone-start-title" },
    },
    [card]
  );
  return { overlay, start, sound };
}

export function initPhoneMode({ soundFx, onSoundChange, orient = "landscape" } = {}) {
  if (typeof document === "undefined") return null;

  const wakeLock = createWakeLock();
  const standalone = isStandaloneDisplay();
  const fullscreenAvailable = canRequestFullscreen();
  const ios = isIOSDevice();

  let fullscreenNote = "Tam ekran açılacak; çıkarsanız ekrana bir kez dokunun.";
  if (standalone) {
    fullscreenNote = "Ana ekran uygulaması olarak açık: tarayıcı çubukları gizli. ✓";
  } else if (!fullscreenAvailable) {
    fullscreenNote = ios
      ? "Adres çubuğunu gizlemek için Safari'de Paylaş → Ana Ekrana Ekle, sonra oyunu ana ekrandaki simgeden açın."
      : "Bu tarayıcı tam ekranı desteklemiyor; Chrome ile açmayı deneyin.";
  }
  let wakeNote = "Ekran yayın boyunca açık kalacak. ✓";
  if (!wakeLock.supported) {
    wakeNote = ios
      ? "Ekranın kararmaması için: Ayarlar → Ekran ve Parlaklık → Otomatik Kilit → Hiçbir Zaman."
      : "Ekranın kararmaması için: Ayarlar → Ekran → Ekran zaman aşımı süresini uzatın.";
  }

  const { overlay, start, sound } = buildStartCard({
    fullscreenNote,
    wakeNote,
    soundEnabled: soundFx?.isEnabled?.(),
    orient,
  });
  if (orient === "landscape") document.body.append(buildRotatePrompt());
  document.body.append(overlay);
  start.focus({ preventScroll: true });

  let live = false;

  start.addEventListener("click", async () => {
    soundFx?.setEnabled?.(sound.checked);
    onSoundChange?.(sound.checked);
    overlay.hidden = true;
    live = true;
    document.body.setAttribute("data-phone-live", "1");
    if (fullscreenAvailable && !standalone && !isFullscreen()) {
      await enterFullscreen(orient);
    }
    await wakeLock.enable();
  });

  // Leaving fullscreen (back gesture) is undone by the next tap anywhere.
  document.addEventListener(
    "pointerdown",
    () => {
      if (live && fullscreenAvailable && !standalone && !isFullscreen()) enterFullscreen(orient);
    },
    { passive: true }
  );

  return { overlay, wakeLock };
}
