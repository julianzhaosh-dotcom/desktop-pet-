// Lightweight overlay / FPS / DPR policy for all-day MacBook Air use.
// Pure helpers — no DOM / Electron.
// Pattern matched to Shimeji/Neko: tiny AOT window, low tick, sleep between ticks,
// never uncapped vsync (144 Hz displays would otherwise run WebGL at 144 fps).

export const IDLE_FPS = 20;
export const ACTIVE_FPS = 30;
export const SLOW_FPS = 10;
export const HIDDEN_TICK_MS = 500;

/** Cap Retina backing store; 1.25 is sharp enough for a small chibi. */
export const PIXEL_RATIO_CAP = 1.25;

/** Soft idle after this many ms without input → idle band (not Calm). */
export const AUTO_IDLE_MS = 2500;

/** Pad around the pet for the tight overlay window (CSS px). */
export const PET_PAD_X = 140;
export const PET_PAD_Y = 180;
export const OVERLAY_MIN_W = 320;
export const OVERLAY_MIN_H = 320;
export const OVERLAY_MOVE_THRESHOLD = 28; // ignore tiny window nudges

/**
 * Power / FPS band.
 * - hidden: ~2 Hz (Hide / tuck)
 * - slow: 10 fps (Calm / sleep)
 * - idle: 20 fps (default resting + casual walk)
 * - active: 30 fps (drag / play / zoomies / panel / recent input)
 */
export function renderPowerMode({
  hidden = false,
  tucked = false,
  asleep = false,
  calm = false,
  active = false,
} = {}) {
  if (hidden || tucked) return 'hidden';
  if (asleep || calm) return 'slow';
  if (active) return 'active';
  return 'idle';
}

export function targetFps(mode) {
  if (mode === 'hidden') return 2;
  if (mode === 'slow') return SLOW_FPS;
  if (mode === 'idle') return IDLE_FPS;
  return ACTIVE_FPS;
}

/** Always return a positive delay — never uncapped rAF (kills 120/144 Hz Macs). */
export function frameDelayMs(mode) {
  if (mode === 'hidden') return HIDDEN_TICK_MS;
  if (mode === 'slow') return Math.round(1000 / SLOW_FPS);
  if (mode === 'idle') return Math.round(1000 / IDLE_FPS);
  return Math.round(1000 / ACTIVE_FPS);
}

export function cursorPollMs(mode) {
  if (mode === 'hidden') return 0;
  if (mode === 'slow') return 120;
  if (mode === 'idle') return 100;
  return 50;
}

export function pixelRatioCap(dpr = 1) {
  return Math.min(PIXEL_RATIO_CAP, Math.max(1, Number(dpr) || 1));
}

/**
 * High-energy interaction that warrants the active FPS band.
 * Casual walk/come/run stay on the idle band — Shimeji-like pets walk at ~25 fps.
 */
export function isActiveMotion(state = '') {
  return /^(zoomies|play|jump|dragged|stretch|roll|wave|excited|paw|beg|fetch)/.test(state)
    || state === 'rising';
}

/**
 * Tight overlay rect in screen space around the pet (and optional UI boxes).
 * uiBoxes: array of {x,y,width,height} in screen pixels.
 */
export function computeOverlayBounds({
  petScreenX,
  petScreenY,
  petRadius = 80,
  uiBoxes = [],
  desktop = null,
} = {}) {
  let x1 = petScreenX - petRadius - PET_PAD_X;
  let y1 = petScreenY - petRadius - PET_PAD_Y;
  let x2 = petScreenX + petRadius + PET_PAD_X;
  let y2 = petScreenY + petRadius + PET_PAD_Y;
  for (const b of uiBoxes) {
    if (!b) continue;
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.width);
    y2 = Math.max(y2, b.y + b.height);
  }
  let width = Math.max(OVERLAY_MIN_W, Math.ceil(x2 - x1));
  let height = Math.max(OVERLAY_MIN_H, Math.ceil(y2 - y1));
  let x = Math.round(x1);
  let y = Math.round(y1);
  if (desktop && desktop.width && desktop.height) {
    if (x + width > desktop.x + desktop.width) x = desktop.x + desktop.width - width;
    if (y + height > desktop.y + desktop.height) y = desktop.y + desktop.height - height;
    if (x < desktop.x) x = desktop.x;
    if (y < desktop.y) y = desktop.y;
    width = Math.min(width, desktop.width);
    height = Math.min(height, desktop.height);
  }
  return { x, y, width, height };
}

export function overlayMovedEnough(prev, next, threshold = OVERLAY_MOVE_THRESHOLD) {
  if (!prev || !next) return true;
  return Math.abs(prev.x - next.x) >= threshold
    || Math.abs(prev.y - next.y) >= threshold
    || Math.abs(prev.width - next.width) >= threshold
    || Math.abs(prev.height - next.height) >= threshold;
}

/** Desktop-space origin of the window (brain coords use desktop origin). */
export function viewOrigin(windowBounds, desktopBounds) {
  const w = windowBounds || { x: 0, y: 0 };
  const d = desktopBounds || { x: 0, y: 0 };
  return { x: (w.x || 0) - (d.x || 0), y: (w.y || 0) - (d.y || 0) };
}
