// Saved favorite perch / “go home” target. Calm and Go Home walk here.
import { displayById, displayContaining, nearestDisplay, primaryDisplay, floorYAt } from './displays.mjs';

export const HOME_KINDS = ['bottom-right', 'dock', 'menubar', 'titlebar', 'spot'];

export function defaultHome() {
  return { kind: 'bottom-right' };
}

export function normalizeHome(home) {
  if (!home || typeof home !== 'object') return defaultHome();
  const kind = HOME_KINDS.includes(home.kind) ? home.kind : 'bottom-right';
  return {
    kind,
    x: Number.isFinite(home.x) ? home.x : null,
    y: Number.isFinite(home.y) ? home.y : null,
    surfaceId: home.surfaceId || null,
    displayId: home.displayId != null ? home.displayId : null,
  };
}

function workRect(display, fallback) {
  if (display) return display.workArea || display.bounds;
  return fallback;
}

function surfaceOfKind(surfaces, kind, display, preferId) {
  const list = surfaces || [];
  if (preferId) {
    const hit = list.find((s) => s.id === preferId);
    if (hit) return hit;
  }
  const matches = list.filter((s) => s.kind === kind);
  if (!matches.length) return null;
  if (!display) return matches[0];
  const b = display.bounds || display;
  const mid = { x: (b.x || 0) + b.width / 2, y: (b.y || 0) + 8 };
  return matches.find((s) => s.x <= mid.x && mid.x <= s.x + s.w) || matches[0];
}

// home + layout are in the same coordinate space (overlay-local for the app).
export function resolveHome(home, layout = {}) {
  const h = normalizeHome(home);
  const displays = layout.displays || [];
  const surfaces = layout.surfaces || [];
  const bounds = layout.bounds || { x: 0, y: 0, width: layout.W || 1280, height: layout.H || 800 };
  const current = layout.current || { x: bounds.width * 0.7, y: bounds.height * 0.8 };
  const preferred = (h.displayId != null && displayById(displays, h.displayId))
    || displayContaining(current, displays)
    || primaryDisplay(displays)
    || nearestDisplay(current, displays);
  const wa = workRect(preferred, bounds);
  const floor = preferred ? floorYAt((wa.x || 0) + (wa.width || 0) * 0.5, displays, bounds.height) : ((wa.y || 0) + (wa.height || bounds.height) - 8);

  if (h.kind === 'spot' && h.x != null && h.y != null) {
    return { x: h.x, y: h.y, perchId: h.surfaceId || null, kind: 'spot' };
  }
  if (h.kind === 'dock') {
    const s = surfaceOfKind(surfaces, 'dock', preferred, h.surfaceId);
    if (s) return { x: s.x + s.w * 0.5, y: s.y, perchId: s.id, kind: 'dock' };
  }
  if (h.kind === 'menubar') {
    const s = surfaceOfKind(surfaces, 'menubar', preferred, h.surfaceId);
    if (s) return { x: s.x + s.w * 0.72, y: s.y + s.h, perchId: s.id, kind: 'menubar' };
  }
  if (h.kind === 'titlebar') {
    const s = surfaceOfKind(surfaces, 'titlebar', preferred, h.surfaceId);
    if (s) return { x: s.x + s.w * 0.62, y: s.y + s.h, perchId: s.id, kind: 'titlebar' };
  }
  // bottom-right of the chosen work area (and fallback if a perch kind is missing)
  const x = (wa.x || 0) + (wa.width || bounds.width) - 90;
  return { x, y: floor, perchId: null, kind: 'bottom-right' };
}

export function snapshotHomeHere({ x, y, perch, displays } = {}) {
  const d = displayContaining({ x, y }, displays || []);
  if (perch && perch.id) {
    const kind = perch.kind === 'dock' || perch.kind === 'menubar' || perch.kind === 'titlebar' ? perch.kind : 'spot';
    return normalizeHome({ kind, x, y, surfaceId: perch.id, displayId: d ? d.id : null });
  }
  return normalizeHome({ kind: 'spot', x, y, displayId: d ? d.id : null });
}

export function homeLabel(home) {
  const h = normalizeHome(home);
  return {
    'bottom-right': 'Bottom-right of the desk',
    dock: 'The Dock',
    menubar: 'The menu bar',
    titlebar: 'A window title bar',
    spot: 'A saved spot',
  }[h.kind] || 'Bottom-right of the desk';
}
