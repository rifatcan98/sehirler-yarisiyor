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
 * - iPad / iPhone Safari draws its own "X" (exit fullscreen) button over a
 *   fullscreen page, top left, and never hides it: the page cannot cover or
 *   remove it, and TikTok broadcasts it. So on iOS Safari fullscreen is off by
 *   default; the card recommends the home-screen app (no X, no browser bars)
 *   and offers Safari fullscreen as an opt-in checkbox (`sy_ios_fullscreen`).
 *   While it is used, `data-ios-fullscreen="1"` moves the header's title to
 *   the right so the X sits over empty space.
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

export const IOS_FULLSCREEN_KEY = "sy_ios_fullscreen";

/**
 * Whether "Yayına Başla" requests browser fullscreen, and what the start card
 * says about it. Pure, so the decision is unit-tested.
 */
export function planFullscreen({ standalone = false, available = false, ios = false, iosOptIn = false } = {}) {
  if (standalone) {
    return {
      request: false,
      offerIosToggle: false,
      note: "Ana ekran uygulaması olarak açık: tarayıcı çubukları ve X tuşu yok. ✓",
    };
  }
  if (ios) {
    return {
      request: available && iosOptIn,
      offerIosToggle: available,
      note:
        "En temiz görüntü (X tuşu ve adres çubuğu yok): Safari'de Paylaş → Ana Ekrana Ekle, sonra oyunu ana ekrandaki simgeden açın. " +
        "Panelin yerel ağ (Wi-Fi) bağlantısını kullanın; tünel adresi her açılışta değişir.",
    };
  }
  if (!available) {
    return { request: false, offerIosToggle: false, note: "Bu tarayıcı tam ekranı desteklemiyor; Chrome ile açmayı deneyin." };
  }
  return { request: true, offerIosToggle: false, note: "Tam ekran açılacak; çıkarsanız ekrana bir kez dokunun." };
}

function readIosOptIn() {
  try {
    return localStorage.getItem(IOS_FULLSCREEN_KEY) === "1";
  } catch {
    return false;
  }
}

function saveIosOptIn(on) {
  try {
    localStorage.setItem(IOS_FULLSCREEN_KEY, on ? "1" : "0");
  } catch {
    // storage restricted: the choice still applies to this start
  }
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
  return el("div", { className: "phone-rotate", attrs: { id: "phone-rotate", role: "status" } }, [
    el("div", { className: "phone-rotate__icon", text: "📱" }),
    el("p", { className: "phone-rotate__title", text: "Telefonu yan çevirin" }),
    el("p", {
      className: "phone-rotate__text",
      text: "TikTok oyun modu yayını yatay gösterir. Otomatik döndürme kapalıysa açın.",
    }),
  ]);
}

function buildStartCard({ fullscreenNote, wakeNote, soundEnabled, orient, iosToggle, iosOptIn }) {
  const sound = el("input", { attrs: { type: "checkbox", id: "phone-start-sound" } });
  sound.checked = Boolean(soundEnabled);
  const iosFullscreen = iosToggle ? el("input", { attrs: { type: "checkbox", id: "phone-start-ios-fullscreen" } }) : null;
  if (iosFullscreen) iosFullscreen.checked = Boolean(iosOptIn);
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
    ...(iosFullscreen
      ? [
          el("label", { className: "phone-start__option", attrs: { for: "phone-start-ios-fullscreen" } }, [
            iosFullscreen,
            document.createTextNode(" Safari tam ekranı (sol üstte gizlenemeyen X tuşu yayında görünür)"),
          ]),
        ]
      : []),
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
  return { overlay, start, sound, iosFullscreen };
}

export function initPhoneMode({ soundFx, onSoundChange, orient = "landscape" } = {}) {
  if (typeof document === "undefined") return null;

  const wakeLock = createWakeLock();
  const standalone = isStandaloneDisplay();
  const fullscreenAvailable = canRequestFullscreen();
  const ios = isIOSDevice();

  const iosOptIn = ios && readIosOptIn();
  const plan = planFullscreen({ standalone, available: fullscreenAvailable, ios, iosOptIn });
  let wakeNote = "Ekran yayın boyunca açık kalacak. ✓";
  if (!wakeLock.supported) {
    wakeNote = ios
      ? "Ekranın kararmaması için: Ayarlar → Ekran ve Parlaklık → Otomatik Kilit → Hiçbir Zaman."
      : "Ekranın kararmaması için: Ayarlar → Ekran → Ekran zaman aşımı süresini uzatın.";
  }

  const { overlay, start, sound, iosFullscreen } = buildStartCard({
    fullscreenNote: plan.note,
    wakeNote,
    soundEnabled: soundFx?.isEnabled?.(),
    orient,
    iosToggle: plan.offerIosToggle,
    iosOptIn,
  });
  if (orient === "landscape") document.body.append(buildRotatePrompt());
  document.body.append(overlay);
  start.focus({ preventScroll: true });

  let live = false;
  let useFullscreen = plan.request;

  // iOS Safari fullscreen shows its X top left: keep the title clear of it.
  const markIosFullscreen = () => {
    const on = ios && isFullscreen();
    for (const node of [document.documentElement, document.getElementById("app")]) {
      if (!node) continue;
      if (on) node.setAttribute("data-ios-fullscreen", "1");
      else node.removeAttribute("data-ios-fullscreen");
    }
  };
  document.addEventListener("fullscreenchange", markIosFullscreen);
  document.addEventListener("webkitfullscreenchange", markIosFullscreen);

  start.addEventListener("click", async () => {
    soundFx?.setEnabled?.(sound.checked);
    onSoundChange?.(sound.checked);
    if (iosFullscreen) {
      saveIosOptIn(iosFullscreen.checked);
      useFullscreen = fullscreenAvailable && iosFullscreen.checked;
    }
    overlay.hidden = true;
    live = true;
    document.body.setAttribute("data-phone-live", "1");
    if (useFullscreen && !isFullscreen()) {
      await enterFullscreen(orient);
    }
    markIosFullscreen();
    await wakeLock.enable();
  });

  // Leaving fullscreen (back gesture) is undone by the next tap anywhere.
  document.addEventListener(
    "pointerdown",
    () => {
      if (live && useFullscreen && !isFullscreen()) enterFullscreen(orient);
    },
    { passive: true }
  );

  return { overlay, wakeLock };
}
