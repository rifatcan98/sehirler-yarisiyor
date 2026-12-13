/**
 * 9:16 Broadcast Stage Scaler
 *
 * The 9:16 TikTok layout is designed on a fixed 480 × 853.33 px stage. When the
 * window can show that stage at full size or larger (OBS Browser Source at
 * 1080 × 1920 or 720 × 1280, a desktop preview), the whole stage is scaled up
 * with a CSS transform so it fills the frame instead of sitting in a 480 px
 * column. Composition, safe zones and font proportions stay identical at every
 * size. Smaller windows (phones) keep the fluid 9:16 layout.
 *
 * Phone broadcast mode (`?phone=1`, data-phone="1"): the phone screen itself
 * is the broadcast (TikTok screen-share LIVE), so the stage is always scaled,
 * also below 1, and stretched to the phone's taller aspect ratio (--stage-h)
 * so it fills the whole screen with the same proportional safe zones.
 *
 * Phone landscape (`?phone=1`, default; data-orient="landscape"): TikTok's
 * mobile gaming LIVE broadcasts the screen sideways, so the compact layout is
 * re-arranged on a landscape stage (746.67 × 420 design) that is stretched
 * to the phone's aspect ratio in both directions (--stage-w, --stage-h).
 *
 * Sets on <body> and #app:
 *   - data-stage="scaled" | "fluid"
 *   - --stage-scale and, in phone mode, --stage-h / --stage-w (on #app)
 */

export const STAGE_WIDTH = 480;
export const STAGE_HEIGHT = (STAGE_WIDTH * 16) / 9;

export function computeStageScale(viewportWidth, viewportHeight) {
  const w = Number(viewportWidth) || 0;
  const h = Number(viewportHeight) || 0;
  if (w <= 0 || h <= 0) return 0;
  return Math.min(w / STAGE_WIDTH, h / STAGE_HEIGHT);
}

/**
 * Phone mode: fill the screen width and, on screens taller than 9:16, the
 * height too by stretching the stage. Wider screens (tablets) letterbox.
 * Returns `{ scale, height }` in stage pixels, or null for an empty viewport.
 */
export function computePhoneStage(viewportWidth, viewportHeight) {
  const w = Number(viewportWidth) || 0;
  const h = Number(viewportHeight) || 0;
  if (w <= 0 || h <= 0) return null;
  if (h / w >= STAGE_HEIGHT / STAGE_WIDTH) {
    const scale = w / STAGE_WIDTH;
    return { scale, height: h / scale };
  }
  return { scale: computeStageScale(w, h), height: STAGE_HEIGHT };
}

export const LANDSCAPE_STAGE_HEIGHT = 420;
export const LANDSCAPE_STAGE_WIDTH = (LANDSCAPE_STAGE_HEIGHT * 16) / 9;
// Stage height from which the landscape layout has room for the how-to card.
export const TALL_LANDSCAPE_STAGE_HEIGHT = 480;

/**
 * Phone landscape: scale so the 746.67 × 420 design fits, then stretch the
 * stage to the remaining space so it fills the whole screen.
 * Returns `{ scale, width, height }` in stage pixels, or null.
 */
export function computeLandscapeStage(viewportWidth, viewportHeight) {
  const w = Number(viewportWidth) || 0;
  const h = Number(viewportHeight) || 0;
  if (w <= 0 || h <= 0) return null;
  const scale = Math.min(w / LANDSCAPE_STAGE_WIDTH, h / LANDSCAPE_STAGE_HEIGHT);
  return { scale, width: w / scale, height: h / scale };
}

export function initStageScaler(appEl = document.getElementById("app")) {
  if (!appEl || typeof window === "undefined") return () => {};

  let frame = 0;

  const update = () => {
    frame = 0;
    const isVertical = appEl.getAttribute("data-layout") === "9x16";
    const isPhone = appEl.getAttribute("data-phone") === "1";
    const isLandscape = isPhone && appEl.getAttribute("data-orient") === "landscape";
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let phoneStage = null;
    if (isVertical && isLandscape) {
      phoneStage = computeLandscapeStage(vw, vh);
    } else if (isVertical && isPhone) {
      const portrait = computePhoneStage(vw, vh);
      phoneStage = portrait && { ...portrait, width: null };
    }
    const scale = phoneStage ? phoneStage.scale : computeStageScale(vw, vh);
    const scaled = isVertical && (phoneStage ? scale > 0 : scale >= 1);
    const mode = scaled ? "scaled" : "fluid";

    if (scaled) {
      appEl.style.setProperty("--stage-scale", scale.toFixed(4));
    } else {
      appEl.style.removeProperty("--stage-scale");
    }
    if (scaled && phoneStage) {
      appEl.style.setProperty("--stage-h", `${phoneStage.height.toFixed(2)}px`);
    } else {
      appEl.style.removeProperty("--stage-h");
    }
    if (scaled && phoneStage?.width) {
      appEl.style.setProperty("--stage-w", `${phoneStage.width.toFixed(2)}px`);
    } else {
      appEl.style.removeProperty("--stage-w");
    }
    // Landscape screens taller than 16:9 (iPad 4:3) show the how-to card.
    const tall = Boolean(scaled && phoneStage?.width && phoneStage.height >= TALL_LANDSCAPE_STAGE_HEIGHT);
    if ((appEl.getAttribute("data-stage-tall") === "1") !== tall) {
      if (tall) appEl.setAttribute("data-stage-tall", "1");
      else appEl.removeAttribute("data-stage-tall");
    }
    if (document.body.getAttribute("data-stage") !== mode) {
      document.body.setAttribute("data-stage", mode);
    }
    if (appEl.getAttribute("data-stage") !== mode) {
      appEl.setAttribute("data-stage", mode);
    }
  };

  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };

  window.addEventListener("resize", schedule);
  // Phones: rotation and the browser bar showing/hiding do not always fire
  // a window resize.
  window.addEventListener("orientationchange", schedule);
  window.visualViewport?.addEventListener("resize", schedule);
  // The layout toggle (16:9 ⇄ 9:16) only changes data-layout attributes.
  const observer = new MutationObserver(update);
  observer.observe(appEl, { attributes: true, attributeFilter: ["data-layout", "data-phone", "data-orient"] });
  update();

  return () => {
    window.removeEventListener("resize", schedule);
    window.removeEventListener("orientationchange", schedule);
    window.visualViewport?.removeEventListener("resize", schedule);
    observer.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
  };
}
