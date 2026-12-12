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
 * Sets on <body> and #app:
 *   - data-stage="scaled" | "fluid"
 *   - --stage-scale and, in phone mode, --stage-h (on #app)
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

export function initStageScaler(appEl = document.getElementById("app")) {
  if (!appEl || typeof window === "undefined") return () => {};

  let frame = 0;

  const update = () => {
    frame = 0;
    const isVertical = appEl.getAttribute("data-layout") === "9x16";
    const isPhone = appEl.getAttribute("data-phone") === "1";
    const phoneStage = isVertical && isPhone ? computePhoneStage(window.innerWidth, window.innerHeight) : null;
    const scale = phoneStage ? phoneStage.scale : computeStageScale(window.innerWidth, window.innerHeight);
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
  // The layout toggle (16:9 ⇄ 9:16) only changes data-layout attributes.
  const observer = new MutationObserver(update);
  observer.observe(appEl, { attributes: true, attributeFilter: ["data-layout", "data-phone"] });
  update();

  return () => {
    window.removeEventListener("resize", schedule);
    observer.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
  };
}
