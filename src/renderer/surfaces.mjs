// Geometry helpers for desktop surfaces (title bars, menu bar, dock, notch, floor).
// Screen space: x right, y down. A pet's (x, y) is its feet.

export const DEFAULT_TITLEBAR_H = 28;
export const TRAFFIC_LIGHTS_WIDTH = 86;
export const DOCK_END_CAP = 56;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function surfaceTop(s) {
  if (!s) return 0;
  if (s.kind === 'dock' || s.kind === 'floor') return s.y;
  return s.y + (s.h || 0);
}

export function pointOnSurface(x, s, pad = 24) {
  if (!s || !s.w) return false;
  return x >= s.x + pad && x <= s.x + s.w - pad;
}

export function nearSurface(x, y, s, xPad = 20, ySlop = 40) {
  if (!s) return false;
  const top = surfaceTop(s);
  return x >= s.x - xPad && x <= s.x + s.w + xPad && Math.abs(y - top) <= ySlop;
}

// Highest (smallest y) surface the pet is over and close enough to land on.
export function landingSurface(x, y, surfaces = [], slop = 22) {
  let best = null;
  let bestTop = Infinity;
  for (const s of surfaces || []) {
    if (s.kind === 'floor') continue;
    if (!pointOnSurface(x, s, 8)) continue;
    const top = surfaceTop(s);
    if (y <= top + slop && top < bestTop) {
      best = s;
      bestTop = top;
    }
  }
  return best;
}

export function floorAt(bounds, workArea = null) {
  if (workArea && Number.isFinite(workArea.height)) return workArea.y + workArea.height - 8;
  return (bounds && bounds.height ? bounds.height : 800) - 8;
}

export function surfaceById(surfaces, id) {
  return (surfaces || []).find((s) => s.id === id) || null;
}

export function estimateNotchWidth(bounds = {}) {
  const w = bounds.width || 1280;
  return Math.max(150, Math.min(230, Math.round(w * 0.145)));
}

// Built-in laptop-like displays may have a camera housing. External / large
// desktop displays do not, so we must not invent a 180px notch on them.
export function likelyNotchedDisplay({ isMac = false, internal, bounds } = {}) {
  if (!isMac) return false;
  if (internal === false) return false;
  const w = bounds && bounds.width || 0;
  const h = bounds && bounds.height || 0;
  if (w > 2000 || h > 1400) return false;
  return true;
}

export function defaultMenubarReserved(surface, { notchWidth = 0, menusWidth, statusWidth } = {}) {
  if (!surface) return [];
  const w = surface.w || 0;
  const menus = menusWidth != null ? menusWidth : Math.max(240, Math.min(400, Math.round(w * 0.28)));
  const status = statusWidth != null ? statusWidth : Math.max(140, Math.min(220, Math.round(w * 0.14)));
  const reserved = [
    { x: surface.x, w: menus, kind: 'menus' },
    { x: surface.x + w - status, w: status, kind: 'status' },
  ];
  if (notchWidth > 0) {
    reserved.push({ x: surface.x + w / 2 - notchWidth / 2, w: notchWidth, kind: 'notch' });
  }
  return reserved;
}

export function defaultTitlebarReserved(surface, { lightsWidth = TRAFFIC_LIGHTS_WIDTH } = {}) {
  if (!surface) return [];
  return [{ x: surface.x, w: Math.min(lightsWidth, surface.w || lightsWidth), kind: 'traffic-lights' }];
}

export function defaultDockReserved(surface, { endCap = DOCK_END_CAP } = {}) {
  if (!surface) return [];
  const cap = Math.min(endCap, Math.max(16, (surface.w || 0) * 0.2));
  const mid = (surface.w || 0) - cap * 2;
  if (mid <= 8) return [{ x: surface.x, w: surface.w, kind: 'dock-icons' }];
  return [{ x: surface.x + cap, w: mid, kind: 'dock-icons' }];
}

export function applyDefaultReserved(surface) {
  if (!surface) return surface;
  if (surface.reserved && surface.reserved.length) return surface;
  if (surface.kind === 'menubar') surface.reserved = defaultMenubarReserved(surface, { notchWidth: surface.notchWidth || 0 });
  else if (surface.kind === 'titlebar') surface.reserved = defaultTitlebarReserved(surface);
  else if (surface.kind === 'dock') surface.reserved = defaultDockReserved(surface);
  else if (surface.kind === 'notch') surface.reserved = [];
  return surface;
}

export function mergeReserved(bands = []) {
  if (!bands.length) return [];
  const sorted = bands.slice().sort((a, b) => a.x - b.x);
  const out = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && b.x <= last.x + last.w + 24) {
      const end = Math.max(last.x + last.w, b.x + (b.w || 0));
      last.w = end - last.x;
      if (b.y != null && last.y != null) {
        const top = Math.min(last.y, b.y);
        const bottom = Math.max(last.y + (last.h || 0), b.y + (b.h || 0));
        last.y = top;
        last.h = bottom - top;
      }
    } else {
      out.push({ ...b });
    }
  }
  return out;
}

export function clearSpans(surface, { inset = 8, minWidth = 0 } = {}) {
  if (!surface || !surface.w) return [];
  const left = surface.x + inset;
  const right = surface.x + surface.w - inset;
  if (right <= left) return [];
  const bands = mergeReserved(surface.reserved || []);
  const spans = [];
  let cursor = left;
  for (const b of bands) {
    const a = Math.max(left, b.x);
    const c = Math.min(right, b.x + (b.w || 0));
    if (c <= cursor) continue;
    if (a > cursor) spans.push({ x: cursor, w: a - cursor });
    cursor = Math.max(cursor, c);
  }
  if (cursor < right) spans.push({ x: cursor, w: right - cursor });
  return spans.filter((s) => s.w >= minWidth);
}

// Nearest x on a surface that keeps the pet's body off reserved chrome
// (traffic lights, menu items, Dock icons, notch). Null if there is no room.
export function clampToClearSit(x, surface, radius = 36) {
  if (!surface) return null;
  const trySpans = (minWidth, inset) => clearSpans(surface, { inset, minWidth });
  let spans = trySpans(Math.max(16, radius * 1.2), Math.min(16, radius * 0.4));
  if (!spans.length) spans = trySpans(12, 4);
  if (!spans.length) return null;
  const project = (span, px) => {
    const pad = Math.min(radius, span.w / 2);
    return clamp(px, span.x + pad, span.x + span.w - pad);
  };
  // Prefer a roomy span (so a large pet is not squeezed against a menu or the notch)
  // unless the current x is already comfortably inside a span.
  const roomy = spans.filter((s) => s.w >= radius * 3.2);
  const inSpan = (s, px) => {
    const lo = s.x + Math.min(radius, s.w / 2);
    const hi = s.x + s.w - Math.min(radius, s.w / 2);
    return px >= lo && px <= hi;
  };
  if (roomy.length && !spans.some((s) => inSpan(s, x))) {
    spans = roomy;
  } else {
    for (const s of spans) if (inSpan(s, x)) return x;
  }
  let best = null, bestD = Infinity;
  for (const s of spans) {
    const nx = project(s, x);
    const d = Math.abs(nx - x);
    if (d < bestD) { bestD = d; best = nx; }
  }
  return best;
}

export function overlapReserved(x, surface, radius = 36) {
  if (!surface) return false;
  const nx = clampToClearSit(x, surface, radius);
  return nx == null || Math.abs(nx - x) > 2;
}

// Click-through helper: is this point on a reserved chrome hotspot?
export function hitsReservedHotspot(x, y, surfaces = [], slop = 2) {
  for (const s of surfaces || []) {
    for (const b of s.reserved || []) {
      const bx = b.x, bw = b.w || 0;
      const by = b.y != null ? b.y : s.y;
      const bh = b.h != null ? b.h : (s.h || (s.kind === 'dock' ? 50 : 28));
      if (x >= bx - slop && x <= bx + bw + slop && y >= by - slop && y <= by + bh + slop) {
        return { surface: s, band: b };
      }
    }
  }
  return null;
}

// A window that covers almost the whole display (fullscreen or a game).
export function isImmersiveRect(rect, displayBounds, { coverage = 0.95, topSlop = 40 } = {}) {
  if (!rect || !displayBounds) return false;
  const dw = displayBounds.width || 0, dh = displayBounds.height || 0;
  if (dw < 100 || dh < 100) return false;
  const rw = rect.w != null ? rect.w : rect.width;
  const rh = rect.h != null ? rect.h : rect.height;
  const rx = rect.x, ry = rect.y;
  if (rw < dw * coverage || rh < dh * coverage) return false;
  if (ry > (displayBounds.y || 0) + topSlop) return false;
  if (rx > (displayBounds.x || 0) + 40) return false;
  return true;
}

export function buildChromeSurfaces({ bounds, workArea, isMac = false, internal } = {}) {
  const b = bounds || { x: 0, y: 0, width: 1280, height: 800 };
  const w = workArea || b;
  const surfaces = [];
  if (w.y > b.y) {
    const menubar = { id: 'menubar', kind: 'menubar', x: b.x, y: b.y, w: b.width, h: w.y - b.y };
    const notched = likelyNotchedDisplay({ isMac, internal, bounds: b });
    const notchW = notched ? estimateNotchWidth(b) : 0;
    menubar.notchWidth = notchW;
    menubar.reserved = defaultMenubarReserved(menubar, { notchWidth: notchW });
    surfaces.push(menubar);
    if (notchW > 0) {
      // The notch itself is sit-able (it isn't a click target). The menubar
      // reserved band already keeps the pet off the housing when sitting on the bar.
      surfaces.push({
        id: 'notch', kind: 'notch',
        x: b.x + b.width / 2 - notchW / 2,
        y: b.y,
        w: notchW,
        h: w.y - b.y,
        reserved: [],
      });
    }
  }
  const pushDock = (id, x, y, width, height) => {
    const dock = { id, kind: 'dock', x, y, w: width, h: height };
    dock.reserved = defaultDockReserved(dock);
    surfaces.push(dock);
  };
  if (w.y + w.height < b.y + b.height) {
    pushDock('dock', w.x, w.y + w.height, w.width, (b.y + b.height) - (w.y + w.height));
  }
  if (w.x > b.x) {
    pushDock('dock-left', b.x, w.y, w.x - b.x, w.height);
  }
  if (w.x + w.width < b.x + b.width) {
    pushDock('dock-right', w.x + w.width, w.y, (b.x + b.width) - (w.x + w.width), w.height);
  }
  return surfaces;
}

function bandFromRect(r, kind) {
  return { x: r.left, y: r.top, w: r.width, h: r.height, kind };
}

function padBand(b, px = 4) {
  return { ...b, x: b.x - px, w: b.w + px * 2, y: b.y != null ? b.y - 1 : b.y, h: b.h != null ? b.h + 2 : b.h };
}

// Read demo-wallpaper chrome (menu bar, fake document window, dock) as perchable surfaces.
export function readDemoSurfaces() {
  const out = [];
  if (typeof document === 'undefined') return out;
  const bars = document.querySelectorAll('.demo-menubar');
  bars.forEach((bar, i) => {
    const r = bar.getBoundingClientRect();
    const reserved = [];
    for (const el of bar.querySelectorAll(':scope > span')) {
      const kind = el.classList.contains('demo-menu-right') ? 'status' : 'menus';
      reserved.push(padBand(bandFromRect(el.getBoundingClientRect(), kind), 6));
    }
    const notch = bar.querySelector('.demo-notch') || (i === 0 ? document.querySelector('.demo-notch') : null);
    if (notch && bar.contains(notch)) reserved.push(bandFromRect(notch.getBoundingClientRect(), 'notch'));
    const id = i === 0 ? 'demo-menubar' : `demo-menubar-${i + 1}`;
    out.push({ id, kind: 'menubar', x: r.left, y: r.top, w: r.width, h: r.height, reserved: mergeReserved(reserved) });
  });
  const notch = document.querySelector('.demo-notch');
  if (notch) {
    const r = notch.getBoundingClientRect();
    out.push({ id: 'demo-notch', kind: 'notch', x: r.left, y: r.top, w: r.width, h: r.height, reserved: [] });
  }
  const win = document.querySelector('.demo-window');
  if (win) {
    const r = win.getBoundingClientRect();
    const barEl = win.querySelector('.bar');
    const barH = barEl ? barEl.getBoundingClientRect().height : 34;
    const reserved = [];
    for (const el of win.querySelectorAll('.bar i')) {
      reserved.push(padBand(bandFromRect(el.getBoundingClientRect(), 'traffic-lights'), 6));
    }
    if (!reserved.length) {
      reserved.push(...defaultTitlebarReserved({ x: r.left, w: r.width, y: r.top, h: barH, kind: 'titlebar' }));
    }
    out.push({
      id: 'demo-titlebar', kind: 'titlebar', x: r.left, y: r.top, w: r.width, h: barH, windowId: 'demo-window',
      reserved: mergeReserved(reserved),
    });
  }
  const docks = document.querySelectorAll('.demo-dock');
  docks.forEach((dock, i) => {
    const r = dock.getBoundingClientRect();
    const reserved = [];
    for (const el of dock.querySelectorAll(':scope > span')) {
      reserved.push(padBand(bandFromRect(el.getBoundingClientRect(), 'dock-icons'), 2));
    }
    if (!reserved.length) reserved.push(...defaultDockReserved({ x: r.left, w: r.width, y: r.top, h: r.height, kind: 'dock' }));
    const id = i === 0 ? 'demo-dock' : `demo-dock-${i + 1}`;
    out.push({ id, kind: 'dock', x: r.left, y: r.top, w: r.width, h: r.height, reserved: mergeReserved(reserved) });
  });
  return out;
}

export function convertScreenSurfaces(payload, winBounds) {
  // Main-process surfaces are in screen pixels; convert to the overlay's local coords.
  if (!payload) return [];
  const ox = winBounds ? winBounds.x : 0;
  const oy = winBounds ? winBounds.y : 0;
  const shift = (b) => (b ? {
    ...b,
    x: b.x - ox,
    y: b.y != null ? b.y - oy : b.y,
  } : b);
  const out = [];
  for (const s of payload.surfaces || []) {
    const local = { ...s, x: s.x - ox, y: s.y - oy };
    if (s.reserved) local.reserved = s.reserved.map(shift);
    else applyDefaultReserved(local);
    out.push(local);
  }
  for (const w of payload.windows || []) {
    const titleH = w.titleH || DEFAULT_TITLEBAR_H;
    const local = {
      id: w.id || `win-${w.x}-${w.y}`,
      kind: 'titlebar',
      x: w.x - ox,
      y: w.y - oy,
      w: w.w,
      h: titleH,
      app: w.app,
    };
    if (w.reserved) local.reserved = w.reserved.map(shift);
    else local.reserved = defaultTitlebarReserved(local);
    out.push(local);
  }
  return out;
}
