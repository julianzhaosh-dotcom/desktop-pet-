// Mix-and-match look parts for the 3D chibi creator.
// Species stays the mesh base (Mochi/Lumi/Bamboo); parts change ears/face/colors/silhouette
// enough that two of the same species can look clearly different — without melting proportions.

export const EARS = {
  // mesh: true — authored GLB ear parts swapped at runtime (not bone-scale fakes)
  floppy:  { id: 'floppy',  name: 'Floppy',  hint: 'Soft drop ears', starter: true, mesh: true,
    earScale: [1, 1, 1], ear2Scale: [1, 1, 1],
    earRx: 0.04, earRz: 0.20, ear2Rx: 0.08, perkBias: 0.05, outBias: 0.22 },
  perky:   { id: 'perky',   name: 'Perky',   hint: 'Alert upright ears', starter: true, mesh: true,
    earScale: [1, 1, 1], ear2Scale: [1, 1, 1],
    earRx: -0.08, earRz: 0.08, ear2Rx: -0.03, perkBias: 0.55, outBias: 0.12 },
  long:    { id: 'long',    name: 'Long',    hint: 'Extra-tall ears', starter: true, mesh: true,
    earScale: [1, 1, 1], ear2Scale: [1, 1, 1],
    earRx: -0.05, earRz: 0.1, ear2Rx: -0.02, perkBias: 0.25, outBias: 0.1 },
  folded:  { id: 'folded',  name: 'Folded',  hint: 'Tips tip over', starter: true, mesh: true,
    earScale: [1, 1, 1], ear2Scale: [1, 1, 1],
    earRx: -0.03, earRz: 0.1, ear2Rx: 0.35, perkBias: 0.12, outBias: 0.12 },
  tufted:  { id: 'tufted',  name: 'Tufted',  hint: 'Soft tufts', starter: true, mesh: true,
    earScale: [1, 1, 1], ear2Scale: [1, 1, 1],
    earRx: 0.02, earRz: 0.1, ear2Rx: 0.05, perkBias: 0.12, outBias: 0.14 },
};

export const FACES = {
  // mesh: true — distinct authored eye / blush / lid sets per style
  round:   { id: 'round',   name: 'Round',   hint: 'Soft classic eyes', starter: true, mesh: true,
    eyeScale: [1, 1, 1], eyeSpread: 0, eyeY: 0, blushScale: 1, muzzleZ: 0, browY: 0 },
  sparkle: { id: 'sparkle', name: 'Sparkle', hint: 'Bigger glossy eyes', starter: true, mesh: true,
    eyeScale: [1, 1, 1], eyeSpread: 0, eyeY: 0, blushScale: 1, muzzleZ: 0, browY: 0.01 },
  soft:    { id: 'soft',    name: 'Soft',    hint: 'Gentle sleepy lids', starter: true, mesh: true,
    eyeScale: [1, 1, 1], eyeSpread: 0, eyeY: 0, blushScale: 1, muzzleZ: 0.01, browY: -0.01 },
  sharp:   { id: 'sharp',   name: 'Sharp',   hint: 'Keen almond eyes', starter: true, mesh: true,
    eyeScale: [1, 1, 1], eyeSpread: 0, eyeY: 0, blushScale: 1, muzzleZ: -0.01, browY: 0.03 },
  tiny:    { id: 'tiny',    name: 'Tiny',    hint: 'Cute button eyes', starter: true, mesh: true,
    eyeScale: [1, 1, 1], eyeSpread: 0, eyeY: 0, blushScale: 1, muzzleZ: 0.01, browY: 0 },
};

export const COATS = {
  cream:    { id: 'cream',    name: 'Cream',    tint: '#fff6ea', rim: '#ffe2c4', starter: true },
  peach:    { id: 'peach',    name: 'Peach',    tint: '#ffd8c8', rim: '#ffb89a', starter: true },
  snow:     { id: 'snow',     name: 'Snow',     tint: '#f4f8ff', rim: '#d8e6ff', starter: true },
  cocoa:    { id: 'cocoa',    name: 'Cocoa',    tint: '#e8c4a8', rim: '#c4895c', starter: true },
  midnight: { id: 'midnight', name: 'Midnight', tint: '#3a3550', rim: '#8f7fbf', starter: true },
  mintfog:  { id: 'mintfog',  name: 'Mint fog', tint: '#d9ffe8', rim: '#9fe8c4', starter: true },
  lavender: { id: 'lavender', name: 'Lavender', tint: '#e8ddff', rim: '#b9a6ff', starter: true },
  honey:    { id: 'honey',    name: 'Honey',    tint: '#ffe6a8', rim: '#f0c45a', starter: false, unlock: { level: 10 } },
};

export const ACCENTS = {
  caramel: { id: 'caramel', name: 'Caramel', color: '#9b6b43', starter: true },
  rose:    { id: 'rose',    name: 'Rose',    color: '#ff8aa8', starter: true },
  leaf:    { id: 'leaf',    name: 'Leaf',    color: '#6cc24a', starter: true },
  gold:    { id: 'gold',    name: 'Gold',    color: '#ffd23f', starter: true },
  lilac:   { id: 'lilac',   name: 'Lilac',   color: '#b98cf0', starter: true },
  charcoal:{ id: 'charcoal',name: 'Charcoal',color: '#4a4258', starter: true },
  sky:     { id: 'sky',     name: 'Sky',     color: '#7eb8e0', starter: false, unlock: { level: 12 } },
};

// Shape deltas are intentionally gentle. Head desired scale is always ~1 so faces/ears
// never egg-stretch. Renderer compensates head against bodyPivot so body volume can
// change without melting the skull.
export const SHAPES = {
  classic: { id: 'classic', name: 'Classic', hint: 'Balanced chibi', starter: true,
    body: [1, 1, 1], head: [1, 1, 1], legs: 1, squashBias: 0 },
  rounder: { id: 'rounder', name: 'Rounder', hint: 'Extra loaf', starter: true,
    body: [1.08, 0.96, 1.07], head: [1, 1, 1], legs: 1.02, squashBias: 0.02 },
  slim:    { id: 'slim',    name: 'Slim',    hint: 'Sleeker silhouette', starter: true,
    body: [0.94, 1.04, 0.95], head: [1, 1, 1], legs: 1.04, squashBias: -0.01 },
  tall:    { id: 'tall',    name: 'Tall',    hint: 'Chibi-tall', starter: true,
    body: [0.96, 1.08, 0.96], head: [1, 1, 1], legs: 1.06, squashBias: -0.015 },
  fluffy:  { id: 'fluffy',  name: 'Fluffy',  hint: 'Puffed-out fluff', starter: true,
    body: [1.10, 1.02, 1.08], head: [1.02, 1.02, 1.02], legs: 1.0, squashBias: 0.03 },
};

export const EAR_STYLE_IDS = Object.keys(EARS);
export const FACE_STYLE_IDS = Object.keys(FACES);
export const PART_KEYS = ['ears', 'face', 'coat', 'accent', 'shape'];

const CATALOGS = { ears: EARS, face: FACES, coat: COATS, accent: ACCENTS, shape: SHAPES };

export function catalog(kind) {
  return Object.values(CATALOGS[kind] || {});
}

export function speciesDefaultLook(species) {
  if (species === 'lumi') {
    // classic shape keeps the Dec-3 kitten silhouette; perky+sparkle still read as Lumi
    return { ears: 'perky', face: 'sparkle', coat: 'midnight', accent: 'lilac', shape: 'classic' };
  }
  if (species === 'bamboo') {
    return { ears: 'long', face: 'round', coat: 'snow', accent: 'leaf', shape: 'classic' };
  }
  return { ears: 'floppy', face: 'round', coat: 'cream', accent: 'caramel', shape: 'classic' };
}

export function isPartAvailable(part, mode = 'create', level = 1) {
  if (!part) return false;
  if (part.starter) return true;
  if (mode === 'create') return false;
  const need = (part.unlock && part.unlock.level) || 1;
  return level >= need;
}

export function normalizeLook(raw = {}, { species = 'mochi', mode = 'create', level = 1 } = {}) {
  const base = speciesDefaultLook(species);
  const out = { ...base };
  for (const key of PART_KEYS) {
    const cat = CATALOGS[key];
    const id = raw[key];
    const part = cat[id];
    if (part && isPartAvailable(part, mode, level)) out[key] = part.id;
    else if (part && mode !== 'create' && part.starter) out[key] = part.id;
    else out[key] = base[key];
  }
  return out;
}

export function looksEqual(a, b) {
  if (!a || !b) return false;
  return PART_KEYS.every((k) => a[k] === b[k]);
}

export function partOptions(kind, { mode = 'create', level = 1 } = {}) {
  return catalog(kind).map((p) => ({
    ...p,
    available: isPartAvailable(p, mode, level),
  }));
}

/** Resolve numeric look mods used by the renderer. */
export function resolveLookMods(look) {
  const ears = EARS[look.ears] || EARS.floppy;
  const face = FACES[look.face] || FACES.round;
  const coat = COATS[look.coat] || COATS.cream;
  const accent = ACCENTS[look.accent] || ACCENTS.caramel;
  const shape = SHAPES[look.shape] || SHAPES.classic;
  return { ears, face, coat, accent, shape };
}
