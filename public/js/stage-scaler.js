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
 * Sets on <body> and #app:
 *   - data-stage="scaled" | "fluid"
 *   - --stage-scale (CSS custom property on #app)
 */

export const STAGE_WIDTH = 480;
export const STAGE_HEIGHT = (STAGE_WIDTH * 16) / 9;

export function computeStageScale(viewportWidth, viewportHeight) {
  const w = Number(viewportWidth) || 0;
  const h = Number(viewportHeight) || 0;
  if (w <= 0 || h <= 0) return 0;
  return Math.min(w / STAGE_WIDTH, h / STAGE_HEIGHT);
}

export function initStageScaler(appEl = document.getElementById("app")) {
  if (!appEl || typeof window === "undefined") return () => {};

  let frame = 0;

  const update = () => {
    frame = 0;
    const isVertical = appEl.getAttribute("data-layout") === "9x16";
    const scale = computeStageScale(window.innerWidth, window.innerHeight);
    const scaled = isVertical && scale >= 1;
    const mode = scaled ? "scaled" : "fluid";

    if (scaled) {
      appEl.style.setProperty("--stage-scale", scale.toFixed(4));
    } else {
      appEl.style.removeProperty("--stage-scale");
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
  observer.observe(appEl, { attributes: true, attributeFilter: ["data-layout"] });
  update();

  return () => {
    window.removeEventListener("resize", schedule);
    observer.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
  };
}
