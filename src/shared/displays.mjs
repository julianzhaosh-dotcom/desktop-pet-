// Multi-display geometry. Overlay windows cover the union of all displays.
// Points and rects use the same origin as the input (screen or overlay-local).

export function unionBounds(displays) {
  const list = (displays || []).map((d) => d.bounds || d).filter((b) => b && Number.isFinite(b.width));
  if (!list.length) return { x: 0, y: 0, width: 0, height: 0 };
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const b of list) {
    const x = b.x || 0, y = b.y || 0;
    x1 = Math.min(x1, x);
    y1 = Math.min(y1, y);
    x2 = Math.max(x2, x + b.width);
    y2 = Math.max(y2, y + (b.height || 0));
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function pointInRect(pt, r) {
  if (!pt || !r) return false;
  const x = r.x || 0, y = r.y || 0;
  return pt.x >= x && pt.y >= y && pt.x < x + r.width && pt.y < y + r.height;
}

export function displayContaining(point, displays) {
  const list = displays || [];
  const hits = list.filter((d) => pointInRect(point, d.bounds || d));
  if (!hits.length) return null;
  // Prefer the smallest hit (a built-in laptop panel overlapping a mirrored set).
  hits.sort((a, b) => {
    const A = (a.bounds || a), B = (b.bounds || b);
    return (A.width * A.height) - (B.width * B.height);
  });
  return hits[0];
}

export function nearestDisplay(point, displays) {
  const hit = displayContaining(point, displays);
  if (hit) return hit;
  let best = null, bestD = Infinity;
  for (const d of (displays || [])) {
    const b = d.bounds || d;
    const cx = (b.x || 0) + b.width / 2;
    const cy = (b.y || 0) + (b.height || 0) / 2;
    const dist = (point.x - cx) ** 2 + (point.y - cy) ** 2;
    if (dist < bestD) { bestD = dist; best = d; }
  }
  return best;
}

export function displayById(displays, id) {
  return (displays || []).find((d) => String(d.id) === String(id)) || null;
}

export function primaryDisplay(displays) {
  return (displays || []).find((d) => d.primary) || (displays || [])[0] || null;
}

// Floor (feet Y, downward-positive) on the display under x, else the fallback height.
export function floorYAt(x, displays, fallbackHeight = 800) {
  const pt = { x, y: fallbackHeight / 2 };
  const d = displayContaining(pt, displays) || nearestDisplay(pt, displays);
  const wa = d && (d.workArea || d.bounds);
  if (wa && Number.isFinite(wa.height)) return (wa.y || 0) + wa.height - 8;
  return fallbackHeight - 8;
}

// Shift screen-space display metrics into overlay-local coordinates (window origin).
export function localizeDisplays(displays, origin) {
  const ox = (origin && origin.x) || 0;
  const oy = (origin && origin.y) || 0;
  const shift = (r) => (r ? { x: (r.x || 0) - ox, y: (r.y || 0) - oy, width: r.width, height: r.height } : r);
  return (displays || []).map((d) => ({
    ...d,
    bounds: shift(d.bounds || d),
    workArea: shift(d.workArea || d.bounds || d),
  }));
}

export function summarizeDisplays(displays) {
  const n = (displays || []).length;
  if (n <= 1) return n === 1 ? '1 display' : 'No displays';
  return `${n} displays`;
}
