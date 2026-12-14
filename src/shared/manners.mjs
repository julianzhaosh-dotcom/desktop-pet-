// Pure desktop-manners policy: no-nag hunger, render/AX power modes.
// Kept free of DOM / Electron so unit tests can cover it.

export const HUNGRY_THRESHOLD = 25;
export const HUNGRY_COOLDOWN_MS = 2 * 3600e3;
export const HUNGRY_INTERACT_GRACE_MS = 8 * 60e3;

// Mention hunger at most once per hungry spell. Feeding (hunger back above
// the reset line) allows a later, single mention. Never a repeating nag.
export const HUNGRY_RESET_HUNGER = 40;

export function canHungryNudge({
  hunger, count = 0, lastAt = 0, lastInteractAt = 0, now = Date.now(),
  calm = false, paused = false, userIdle = false, busy = false, hidden = false,
} = {}) {
  if (hidden || calm || paused || userIdle || busy) return false;
  if ((hunger ?? 100) >= HUNGRY_THRESHOLD) return false;
  if (count >= 1) return false;
  if (now - (lastAt || 0) < HUNGRY_COOLDOWN_MS) return false;
  if (now - (lastInteractAt || 0) < HUNGRY_INTERACT_GRACE_MS) return false;
  return true;
}

export function shouldResetHungryCount(hunger) {
  return (hunger ?? 0) >= HUNGRY_RESET_HUNGER;
}

export function axPollIntervalSec({ hidden = false, tucked = false, perchedOnOs = false } = {}) {
  if (hidden) return null; // user Hide: no need to watch other windows
  if (tucked) return 1.0;  // still need to notice when fullscreen ends
  if (perchedOnOs) return 0.8;
  return 2.5;
}

// FPS / overlay power bands live in power.mjs (idle 20fps default, active 30, slow 10).
export {
  renderPowerMode, cursorPollMs, targetFps, frameDelayMs, pixelRatioCap,
  isActiveMotion, computeOverlayBounds, overlayMovedEnough, viewOrigin,
  IDLE_FPS, ACTIVE_FPS, SLOW_FPS, PIXEL_RATIO_CAP, AUTO_IDLE_MS,
} from './power.mjs';
