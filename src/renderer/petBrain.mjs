// Behaviour state machine for the desktop pet (screen-space movement + pose targets).
import { defaultPose } from './petModel.mjs';
import { surfaceTop, pointOnSurface, nearSurface, landingSurface, floorAt, surfaceById, clampToClearSit } from './surfaces.mjs';
import { floorYAt } from '../shared/displays.mjs';
import { canHungryNudge, shouldResetHungryCount } from '../shared/manners.mjs';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const KNOWN = ['sit', 'lie', 'sleep', 'tilt', 'jump', 'play', 'excited', 'idle', 'run', 'walk',
  'happy', 'nuzzle', 'nod', 'stretch', 'look', 'sad', 'roll', 'petted', 'eat',
  'wave', 'paw', 'beg', 'groom', 'zoomies', 'shake', 'yawn', 'come', 'reach',
  'dizzy', 'scratch'];

const FACE_STATES = ['idle', 'sit', 'lie', 'sleep', 'tilt', 'nod', 'nuzzle', 'happy', 'stretch', 'look',
  'sad', 'petted', 'eat', 'wave', 'paw', 'beg', 'groom', 'yawn'];

const AIR = ['falling', 'thrown', 'tumble'];
const BUSY = ['dragged', 'falling', 'thrown', 'tumble'];
/** States that move the pet across the desktop — must be upright. */
export const LOCOMOTION = ['walk', 'run', 'come', 'follow', 'play', 'zoomies', 'seek'];
/** Rest poses that fold the hips/legs — leave these before locomotion. */
export const REST_POSES = ['sit', 'lie', 'sleep'];

const PERSONALITY = {
  mochi:  { wag: 1.15, bounce: 1.0, nod: 1.08, tilt: 1.0, stretch: 0.95, sad: 0.95 },
  lumi:   { wag: 0.72, bounce: 0.52, nod: 0.85, tilt: 1.12, stretch: 1.05, sad: 1.05 },
  bamboo: { wag: 0.88, bounce: 0.62, nod: 0.92, tilt: 0.95, stretch: 1.18, sad: 1.0 },
};

export class PetBrain {
  constructor(bounds) {
    this.bounds = bounds; // {width,height}
    this.workArea = null;
    this.x = bounds.width * 0.7;
    this.y = bounds.height * 0.85;
    this.yaw = 0;
    this.targetYaw = 0;
    this.state = 'idle';
    this.timer = 2;
    this.stateTime = 0;
    this.target = null;
    this.jumpV = 0;
    this.jumpH = 0;
    this.speed = 0;
    this.stats = { hunger: 80, energy: 80, happy: 80 };
    this.paused = false; // e.g. while the panel is open: stay calm & attentive
    this.chromeClamp = true; // scoot off reserved chrome when settled; demos may hold a blocked sit
    this.onStateChange = null;
    this.margin = 90;
    this.scale = 52;
    this.restYaw = 0;
    this.species = 'mochi';
    this._rising = 0; // stand-up time left before locomotion may move

    this.cursor = null; // {x,y,moving,stillFor}
    this.surfaces = [];
    this.perch = null; // {id, ox}
    this.calm = false;
    this.followMode = false;
    this.perchEnabled = true;
    this.idleSleepEnabled = true;
    this.userIdle = false;
    this.pending = null; // 'zoomies' | 'groom' | 'wave' ...
    this.vx = 0;
    this.vy = 0;
    this._dragVx = 0;
    this._dragVy = 0;
    this.throwCount = 0;
    this.lastThrowAt = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.lookX = 0;
    this.lookY = 0;
    this._cursorStill = 0;
    this._cursorMoved = 0;
    this._lingerClose = 0;
    this._settleOnCursor = false;
    this._seekCount = 0;
    this._lastSeekAt = 0;
    this._lastInteractAt = 0;
    this._hungryCount = 0;
    this._lastHungryAt = 0;
    this._groomKind = 'ear';
    this.idleSleepMs = 75000;
    this.idleYawnMs = 45000;
    this._sleptFromIdle = false;
    this._greetOnReturn = false;
    this._zoomCenter = null;
    this.minY = 170;
  }

  personality() { return PERSONALITY[this.species] || PERSONALITY.mochi; }

  setBounds(b) { this.bounds = b; this.clampPos(); }
  setWorkArea(wa) { this.workArea = wa; }
  setDisplays(list) { this.displays = list || []; }

  floorY() {
    if (this.displays && this.displays.length) return floorYAt(this.x, this.displays, (this.bounds && this.bounds.height) || 800);
    return floorAt(this.bounds, this.workArea);
  }

  _locomoting() {
    return ['walk', 'run', 'come', 'follow', 'play', 'zoomies', 'seek'].includes(this.state);
  }

  clampPos() {
    if (AIR.includes(this.state) || this.state === 'dragged') return;
    const m = this.margin;
    this.x = clamp(this.x, m, this.bounds.width - m);
    if (this.perch) {
      const s = surfaceById(this.surfaces, this.perch.id);
      if (s) {
        this.y = surfaceTop(s);
        // Don't snap off chrome while walking there, or when a demo is holding a blocked sit.
        if (this.chromeClamp !== false && !this._locomoting()) {
          const nx = clampToClearSit(this.x, s, this.sitRadius());
          if (nx != null) this.x = nx;
        }
        return;
      }
    }
    const floor = this.floorY();
    const minY = this.perchEnabled ? 36 : this.minY;
    this.y = clamp(this.y, minY, floor);
  }

  set(state, duration, opts = {}) {
    const prev = this.state;
    this.state = state;
    this.timer = duration ?? rand(2, 5);
    this.stateTime = 0;
    this.target = opts.target || null;
    if (FACE_STATES.includes(state)) this.restYaw = rand(-0.28, 0.28);
    if (state === 'jump' || state === 'excited') { this.jumpV = opts.jumpV ?? 520; this.jumpH = 0; }
    if (state === 'zoomies') this._zoomCenter = { x: this.x, y: this.y };
    if (state === 'groom') this._groomKind = opts.kind || (Math.random() < 0.5 ? 'ear' : 'face');
    // Sit/lie/sleep fold the legs — stand up before any locomotion so we don't scoot-sit.
    if (LOCOMOTION.includes(state) && REST_POSES.includes(prev) && !opts.skipRise) {
      this._rising = opts.riseFor ?? 0.28;
    } else if (!LOCOMOTION.includes(state)) {
      this._rising = 0;
    }
    if (this.onStateChange && prev !== state) this.onStateChange(state, prev);
  }

  // Interaction triggers
  react(kind) {
    if (this.state === 'dragged') return;
    this._lastInteractAt = performance.now ? performance.now() : Date.now();
    if (kind === 'click') this.set('happy', 1.9);
    else if (kind === 'pet') this.set('nuzzle', 2.5);
    else if (kind === 'eat') this.set('eat', 2.2);
    else if (kind === 'levelup') this.set('excited', 2.0, { jumpV: 650 });
    else if (kind === 'come') this.comeToCursor();
    else if (KNOWN.includes(kind)) this.pickSpecific(kind);
  }

  pickSpecific(s) {
    switch (s) {
      case 'sleep': return this.set('sleep', rand(14, 24));
      case 'lie': return this.set('lie', rand(5, 9));
      case 'sit': return this.set('sit', rand(4, 8));
      case 'tilt': return this.set('tilt', 2.0);
      case 'jump': return this.set('jump', 1.0);
      case 'play': return this.set('play', 4.4, { target: this.randomTarget(240) });
      case 'excited': return this.set('excited', 1.6);
      case 'walk': return this.set('walk', 8, { target: this.randomTarget(300) });
      case 'run': return this.set('run', 6, { target: this.randomTarget(600) });
      case 'happy': return this.set('happy', 2.2);
      case 'nuzzle':
      case 'petted': return this.set('nuzzle', 2.6);
      case 'nod': return this.set('nod', 2.6);
      case 'stretch': return this.set('stretch', 2.8);
      case 'look': return this.set('look', 2.4);
      case 'sad': return this.set('sad', 3.4);
      case 'roll': return this.set('roll', 2.3);
      case 'eat': return this.set('eat', 2.2);
      case 'wave': return this.set('wave', 2.6);
      case 'paw': return this.set('paw', 1.8);
      case 'beg': return this.set('beg', 2.4);
      case 'groom': return this.set('groom', rand(2.4, 3.4));
      case 'zoomies': return this.set('zoomies', 4.4);
      case 'shake': return this.set('shake', 1.15);
      case 'yawn': return this.set('yawn', 2.0);
      case 'reach': return this.set('reach', 1.2);
      case 'dizzy': return this.set('dizzy', 1.6);
      case 'scratch': return this.set('scratch', 1.8);
      case 'come': return this.comeToCursor();
      default: return this.set('idle', rand(2, 4));
    }
  }

  comeToCursor(pt = this.cursor) {
    const tgt = pt && Number.isFinite(pt.x)
      ? { x: clamp(pt.x, this.margin, this.bounds.width - this.margin), y: this._comeY(pt) }
      : this.randomTarget(200);
    if (this.perch) {
      const s = surfaceById(this.surfaces, this.perch.id);
      if (!s || tgt.y < surfaceTop(s) - 8 || tgt.x < s.x - 12 || tgt.x > s.x + s.w + 12) this.perch = null;
    }
    this.set('come', 8, { target: tgt });
  }

  _comeY(pt) {
    // Walk to the pointer: ride a nearby perch, otherwise the floor of that display.
    const hit = landingSurface(pt.x, (pt.y || 0) + 10, this.surfaces, 50);
    if (hit && this.perchEnabled && !this.calm) return surfaceTop(hit);
    if (this.displays && this.displays.length) return floorYAt(pt.x, this.displays, (this.bounds && this.bounds.height) || 800);
    return this.floorY();
  }

  randomTarget(maxDist = 450) {
    const m = this.margin;
    const floor = this.floorY();
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = rand(120, maxDist);
      const tx = this.x + Math.cos(a) * d;
      const ty = this.y + Math.sin(a) * d * 0.45;
      if (tx > m && tx < this.bounds.width - m && ty > 200 && ty < floor) return { x: tx, y: ty };
    }
    return {
      x: clamp(this.bounds.width / 2 + rand(-200, 200), m, this.bounds.width - m),
      y: clamp(this.bounds.height * 0.8, 200, floor),
    };
  }

  moveToward(tgt, speed, dt) {
    if (!tgt) return 0;
    const dx = tgt.x - this.x, dy = tgt.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 6) return dist;
    const step = Math.min(dist, speed * dt);
    this.x += (dx / dist) * step;
    this.y += (dy / dist) * step;
    this.targetYaw = Math.atan2(dx, dy * 1.6 + Math.abs(dx) * 0.7); // bias toward the viewer so the face stays visible
    return dist - step;
  }

  setCursor(pt) {
    const prev = this.cursor;
    const moving = !!(prev && pt && Math.hypot((pt.x - prev.x) || 0, (pt.y - prev.y) || 0) > 3);
    this.cursor = pt ? { x: pt.x, y: pt.y, moving } : null;
    if (moving) {
      this._cursorMoved += 1;
      this._cursorStill = 0;
      if (this._settleOnCursor && (this.state === 'sleep' || this.state === 'lie' || this.state === 'sit')) {
        // Startle awake when the still cursor they settled on moves again.
        this._settleOnCursor = false;
        if (this.state === 'sleep' || this.state === 'lie') this.set('stretch', 2.0);
      }
    }
  }

  setSurfaces(list) {
    const prev = this.perch ? surfaceById(this.surfaces, this.perch.id) : null;
    this.surfaces = list || [];
    if (this.perch) {
      const s = surfaceById(this.surfaces, this.perch.id);
      if (!s) {
        this.perch = null;
        if (!AIR.includes(this.state) && this.state !== 'dragged') this.beginFall({ reason: 'surface-gone' });
        return;
      }
      if (prev) {
        const dx = s.x - prev.x;
        const dy = surfaceTop(s) - surfaceTop(prev);
        if (dx || dy) {
          this.x += dx;
          this.y += dy;
        }
        // Only fall if the window has collapsed or jumped off-screen.
        // A large dy while the surface still exists is a ride (user dragged the window).
        const gone = (s.w || 0) < 40 || (s.h || 0) < 4
          || s.y + (s.h || 0) < -40
          || s.y > (this.bounds.height || 0) + 80;
        if (gone && this.state !== 'dragged') {
          this.perch = null;
          this.beginFall({ reason: 'surface-moved', vx: dx * 4 });
        }
      }
    }
  }

  sitRadius() { return Math.max(36, (this.scale || 52) * 1.05); }

  // Move feet to a clear sit band so we don't cover traffic lights, menus, or Dock icons.
  // Returns the new x, or null if the surface has no room (caller should dismount).
  scootOnSurface({ animate = false } = {}) {
    if (!this.perch) return this.x;
    const s = surfaceById(this.surfaces, this.perch.id);
    if (!s) return this.x;
    const nx = clampToClearSit(this.x, s, this.sitRadius());
    if (nx == null) return null;
    if (Math.abs(nx - this.x) > 3) {
      if (animate && !BUSY.includes(this.state) && Math.abs(nx - this.x) > 48) {
        const dist = Math.abs(nx - this.x);
        // A purposeful trot, faster than idle wandering, so a menu-bar scoot can finish.
        this._scootSpeed = dist > 200 ? 210 : 150;
        const dur = Math.min(3.6, Math.max(0.55, dist / this._scootSpeed + 0.25));
        this.set('walk', dur, { target: { x: nx, y: surfaceTop(s) } });
      } else {
        this.x = nx;
      }
    }
    this.y = surfaceTop(s);
    return this.state === 'walk' ? nx : this.x;
  }

  mountSurface(id, { sit = true, scoot = true } = {}) {
    const s = surfaceById(this.surfaces, id);
    if (!s) return false;
    this.perch = { id: s.id };
    this.x = clamp(this.x, s.x + 28, s.x + s.w - 28);
    this.y = surfaceTop(s);
    this.jumpH = 0; this.jumpV = 0;
    if (scoot) {
      const nx = clampToClearSit(this.x, s, this.sitRadius());
      if (nx == null) {
        this.perch = null;
        return false;
      }
      this.x = nx;
    }
    if (sit) this.set('sit', rand(5, 10));
    return true;
  }

  tryLandOnSurface(x = this.x, y = this.y) {
    if (!this.perchEnabled) return null;
    const s = landingSurface(x, y, this.surfaces, 26);
    if (!s) return null;
    const nx = clampToClearSit(clamp(x, s.x + 28, s.x + s.w - 28), s, this.sitRadius());
    if (nx == null) return null;
    this.perch = { id: s.id };
    this.x = nx;
    this.y = surfaceTop(s);
    return s;
  }

  dismountIfWalkedOff() {
    if (!this.perch) return;
    const s = surfaceById(this.surfaces, this.perch.id);
    if (!s) { this.perch = null; this.beginFall({ reason: 'surface-gone' }); return; }
    const pad = 16;
    if (this.x < s.x + pad || this.x > s.x + s.w - pad) {
      this.perch = null;
      this.beginFall({ reason: 'walk-off', vx: this.x < s.x + pad ? -80 : 80 });
    }
  }

  beginFall({ reason = 'drop', vx = 0, vy = 0, thrown = false } = {}) {
    this.perch = null;
    this.vx = vx;
    this.vy = vy;
    this.jumpH = 0;
    this.jumpV = 0;
    this._fallReason = reason;
    this._fallHard = thrown || Math.hypot(vx, vy) > 700;
    this._fallFromY = this.y;
    if (reason === 'walk-off' || reason === 'surface-gone' || reason === 'surface-moved') this._throwLandY = this.floorY();
    this.set(thrown || this._fallHard ? 'thrown' : 'falling', 999);
  }

  // Called from the app on mouseup after a drag. lift is the pixels the pet was raised while held.
  dropFromDrag({ vx = 0, vy = 0, lift = 0 } = {}) {
    const speed = Math.hypot(vx, vy);
    const now = Date.now();
    if (now - this.lastThrowAt > 20000) this.throwCount = 0;
    const thrown = speed > 520;
    if (thrown) {
      this.throwCount += 1;
      this.lastThrowAt = now;
    }
    const over = this.perchEnabled ? landingSurface(this.x, this.y, this.surfaces, 40) : null;
    if (!thrown && over) {
      this.mountSurface(over.id);
      this.set('shake', 1.0);
      return;
    }
    if (thrown) {
      if (this.perch) { this.perch = null; this._throwLandY = this.floorY(); }
      else this._throwLandY = this.y - (lift || this.scale * 0.6);
      this.beginFall({ reason: 'throw', vx, vy, thrown: true });
    } else {
      // Gentle drop: short hop down from the lift, land in place (or on a surface below).
      this.vx = 0;
      this.vy = 0;
      this.jumpH = Math.max(lift, this.scale * 0.45);
      this.jumpV = 0;
      this.y -= this.jumpH;
      this._fallReason = 'drop';
      this._fallHard = false;
      this.set('falling', 999);
    }
  }

  _airPhysics(dt) {
    const g = 2400;
    if (this.state === 'falling' && this.jumpH > 0 && Math.abs(this.vx) < 20 && Math.abs(this.vy) < 20) {
      // In-place hop (gentle drop).
      this.jumpV -= g * dt;
      this.jumpH = Math.max(0, this.jumpH + this.jumpV * dt);
      if (this.jumpH <= 0) { this.jumpH = 0; this.jumpV = 0; this._onLand({ hard: false }); }
      return;
    }
    this.vy += g * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Soft bounce on the left/right of the screen; tumble if we clipped an edge hard.
    const m = 40;
    if (this.x < m) { this.x = m; this.vx = Math.abs(this.vx) * 0.35; }
    if (this.x > this.bounds.width - m) { this.x = this.bounds.width - m; this.vx = -Math.abs(this.vx) * 0.35; }
    const floor = this.floorY();
    let hit = this.perchEnabled ? landingSurface(this.x, this.y, this.surfaces, 18) : null;
    // Don't immediately re-catch the title bar we just walked off of.
    if (hit && this._fallFromY != null && surfaceTop(hit) >= this._fallFromY - 18) hit = null;
    const hitTop = hit ? surfaceTop(hit) : null;
    const landingY = hitTop != null && hitTop < floor - 20 ? hitTop : floor;
    // Mid-desktop throws without a surface still land on the current plane once vertical speed returns.
    const midPlane = !hit && this._fallReason === 'throw' && this.vy > 200 && this.y >= (this._throwLandY ?? floor);
    if (this.y >= landingY && this.vy >= 0) {
      this.y = landingY;
      if (hit && landingY === hitTop) {
        this.perch = { id: hit.id };
        const nx = clampToClearSit(this.x, hit, this.sitRadius());
        if (nx == null) this.perch = null;
        else this.x = nx;
      }
      else this.perch = null;
      this.vx = 0; this.vy = 0; this.jumpH = 0; this.jumpV = 0;
      this._onLand({ hard: this._fallHard || this.state === 'thrown' || this.state === 'tumble' });
    } else if (midPlane && this.y >= this._throwLandY) {
      this.y = this._throwLandY;
      this.vx = 0; this.vy = 0;
      this._onLand({ hard: this._fallHard });
    }
  }

  _onLand({ hard = false } = {}) {
    this._fallFromY = null;
    const tossedALot = this.throwCount >= 4;
    if (tossedALot) this.set('sad', 3.2);
    else if (hard) this.set('dizzy', 1.5);
    else this.set('shake', 1.15);
  }

  chooseNext() {
    const s = this.stats;
    if (this.pending) {
      const n = this.pending; this.pending = null;
      return this.pickSpecific(n);
    }
    if (this.paused) return this.set(Math.random() < 0.6 ? 'idle' : 'sit', rand(3, 6));
    if (this.calm) {
      return this.set(Math.random() < 0.5 ? 'idle' : (Math.random() < 0.3 ? 'groom' : 'sit'), rand(3, 6));
    }
    if (s.energy < 15 && Math.random() < 0.8) return this.set('sleep', rand(20, 35));
    const tired = s.energy < 40;
    const happy = s.happy > 60;
    const hungry = s.hunger < 28;
    const options = [
      ['idle', 2.4], ['walk', 4.2], ['run', happy && !tired ? 1.0 : 0.2], ['sit', 2.0], ['lie', tired ? 2.4 : 0.7],
      ['sleep', tired ? 1.8 : 0.2], ['tilt', 0.8], ['look', 1.4], ['stretch', tired ? 1.3 : 0.8],
      ['jump', happy ? 0.28 : 0.08], ['play', happy ? 0.85 : 0.15], ['happy', happy ? 0.4 : 0.08],
      ['groom', 0.7], ['yawn', tired ? 0.5 : 0.12],
      ['beg', hungry ? 0.35 : 0],
    ];
    if (this.showoffStretch) {
      const i = options.findIndex((o) => o[0] === 'stretch');
      if (i >= 0) options[i][1] = (options[i][1] || 0) + 1.4;
    }
    const total = options.reduce((a, o) => a + o[1], 0);
    let r = Math.random() * total;
    for (const [st, w] of options) { if ((r -= w) < 0) return this.pickSpecific(st); }
    return this.pickSpecific('idle');
  }

  onUserIdle() {
    if (!this.idleSleepEnabled || this.paused || BUSY.includes(this.state)) return;
    if (this.state === 'sleep' || this.state === 'yawn' || this.state === 'lie') return;
    this._sleptFromIdle = true;
    this.set('yawn', 2.0);
    this.pending = 'sleep';
  }

  onUserReturn() {
    if (!this._sleptFromIdle && !this._greetOnReturn) return;
    this._sleptFromIdle = false;
    this._greetOnReturn = false;
    if (BUSY.includes(this.state)) return;
    this.pending = 'wave';
    this.set('stretch', 2.2);
  }

  // Soft, hard-capped attention seek. Returns a line to speak, or null.
  maybeSeek(now) {
    if (this.calm || this.paused || this.userIdle) return null;
    if (this._seekCount >= 1) return null;
    if (now - (this._lastSeekAt || 0) < 2 * 3600e3) return null;
    if (now - (this._lastInteractAt || 0) < 8 * 60e3) return null;
    if (BUSY.includes(this.state) || this.state === 'sleep') return null;
    const lonely = (this.stats.happy || 80) < 45 || (this.stats.hunger || 80) < 30;
    if (!lonely && now - (this._lastInteractAt || 0) < 20 * 60e3) return null;
    this._seekCount += 1;
    this._lastSeekAt = now;
    const tgt = this.cursor
      ? { x: clamp(this.cursor.x, this.margin + 40, this.bounds.width - this.margin - 40), y: this.y }
      : { x: this.bounds.width * 0.5, y: this.y };
    this.set('walk', 5, { target: tgt });
    this.pending = 'sad';
    return 'seek';
  }

  // Soft, hard-capped hungry mention — same contract as maybeSeek (once, then quiet).
  maybeHungry(now) {
    if (shouldResetHungryCount(this.stats.hunger)) this._hungryCount = 0;
    const ok = canHungryNudge({
      hunger: this.stats.hunger,
      count: this._hungryCount,
      lastAt: this._lastHungryAt,
      lastInteractAt: this._lastInteractAt,
      now,
      calm: this.calm,
      paused: this.paused,
      userIdle: this.userIdle,
      busy: BUSY.includes(this.state) || this.state === 'sleep',
    });
    if (!ok) return null;
    this._hungryCount += 1;
    this._lastHungryAt = now;
    return 'hungry';
  }

  // Called each frame. Returns pose targets for the model.
  update(dt, t) {
    this.stateTime += dt;
    if (this.state !== 'dragged' && !AIR.includes(this.state)) this.timer -= dt;
    const p = defaultPose();
    let moveSpeed = 0;
    const s = this.state;
    const k = this.personality();

    if (this.cursor) {
      if (this.cursor.moving) this._cursorStill = 0;
      else this._cursorStill += dt;
    }

    this._updateLook(dt, p);

    if (LOCOMOTION.includes(s)) {
      // Always upright while moving — never keep a sit/lie hip fold during locomotion.
      p.sit = 0;
      p.lie = 0;

      const rising = (this._rising || 0) > 0;
      if (rising) {
        this._rising = Math.max(0, this._rising - dt);
        // Short get-up: unfold legs, slight stretch, weight shift — no scooting yet.
        const u = Math.min(1, 1 - this._rising / 0.28);
        p.stretch = (1 - u) * 0.35;
        p.legAmp = 0.12 + u * 0.15;
        p.legSpeed = 4;
        p.bob = 0.03;
        p.earPerk = 0.35;
        p.tailAmp = 0.25;
        // Hold the loco timer so a short rise doesn't burn the whole walk.
        this.timer += dt;
      } else {
        if (s === 'follow' && this.cursor) this.target = this._followTarget();
        if (s === 'zoomies') this.target = this._zoomTarget();
        const tgt = this.target || (this.target = this.randomTarget(s === 'play' || s === 'zoomies' ? 220 : 450));
        moveSpeed = s === 'run' || s === 'zoomies' ? 260 : s === 'play' ? 150 : s === 'follow' ? 140 : s === 'come' ? 160 : 85;
        if (s === 'zoomies') moveSpeed = 320;
        if (s === 'walk' && this._scootSpeed) moveSpeed = this._scootSpeed;
        if (this.stats.energy < 40) moveSpeed *= 0.88;
        if (this.stats.hunger < 25) moveSpeed *= 0.92;
        const left = this.moveToward(tgt, moveSpeed, dt);
        if (s !== 'play' && s !== 'zoomies' && left < 6) {
          this.timer = 0;
          this._scootSpeed = 0;
        }
        if (s === 'play' && left < 8) this.target = this.randomTarget(200);
        if (s === 'zoomies' && left < 16) this.target = this._zoomTarget(true);
        if (s === 'play' || s === 'zoomies') this.targetYaw = this.targetYaw * 0.35 + (this.restYaw || 0.2) * 0.65;
        if (s === 'come' && left < 10) {
          this.timer = 0;
          this.pending = 'sit';
          this.set('paw', 1.3);
        }
        if (s !== 'play' && s !== 'zoomies') {
          p.legAmp = (s === 'run' || s === 'follow' || s === 'come') ? 0.7 : 0.5;
          p.legSpeed = (s === 'run' || s === 'follow' || s === 'come') ? 14 : 9;
          p.bob = (s === 'run') ? 0.16 : 0.07;
          p.tailSpeed = (s === 'run') ? 5 : 3;
          p.tailAmp = 0.5;
          p.earPerk = (s === 'run') ? 0.6 : 0.2;
          p.lean = (s === 'run') ? 0.12 : 0.04;
          if (s === 'run') p.mouth = 1;
        }
        if (this.perch) this.dismountIfWalkedOff();
      }
    } else if (s !== 'dragged' && s !== 'roll' && !AIR.includes(s)) {
      // face camera (slightly angled) when not moving, unless looking at the cursor
      if (Math.abs(this.lookYaw) < 0.04) this.targetYaw = this.restYaw ?? 0;
    }

    switch (s) {
      case 'idle':
        p.headTilt = Math.sin(t * 0.7) * 0.06;
        p.headYaw = Math.sin(t * 0.33) * 0.28 + this.lookYaw;
        p.headPitch = this.lookPitch;
        p.eyeLookX = this.lookX; p.eyeLookY = this.lookY;
        p.tailAmp = 0.3;
        p.breathe = 1.15;
        this._maybeReachOrFollow(dt, p);
        break;
      case 'sit':
        p.sit = 1; p.tailAmp = 0.2; p.headTilt = Math.sin(t * 0.5) * 0.08;
        p.headYaw = this.lookYaw; p.headPitch = this.lookPitch;
        p.eyeLookX = this.lookX; p.eyeLookY = this.lookY;
        this._maybeReachOrFollow(dt, p);
        break;
      case 'lie':
        p.lie = 1; p.tailAmp = 0.12; p.eyeOpen = 0.75; p.headPitch = 0.06 + this.lookPitch * 0.4;
        p.headYaw = this.lookYaw * 0.6;
        p.eyeLookX = this.lookX; p.eyeLookY = this.lookY;
        break;
      case 'sleep':
        p.lie = 1; p.eyeOpen = 0; p.tailAmp = 0.04; p.headPitch = 0.22; p.headTilt = 0.18;
        p.breathe = 3; p.earPerk = -0.4;
        break;
      case 'tilt':
        p.headTilt = 0.48 * k.tilt * Math.sin(Math.min(1, this.stateTime * 3) * Math.PI / 2);
        p.earPerk = 1; p.sit = 0.4; p.headPitch = -0.08;
        break;
      case 'petted':
      case 'nuzzle': {
        const belly = clamp((this.stateTime - 1.05) / 0.45, 0, 1);
        p.happy = 1; p.mouth = 1;
        p.sit = 0.8 * (1 - belly);
        p.lie = 0.9 * belly;
        p.headYaw = Math.sin(this.stateTime * 4.2) * (0.48 - belly * 0.15);
        p.headTilt = 0.2 + Math.sin(this.stateTime * 3.1) * 0.14;
        p.headPitch = 0.08 + belly * 0.1;
        p.tailAmp = 0.78 * k.wag; p.tailSpeed = 6.4 * k.wag;
        p.earPerk = -0.18; p.lean = 0.08 * (1 - belly);
        break;
      }
      case 'eat':
        p.headPitch = 0.35 + Math.abs(Math.sin(t * 9)) * 0.15; p.sit = 0.5;
        p.happy = this.stateTime > 1.2 ? 1 : 0;
        p.mouth = Math.sin(t * 9) > 0 ? 1 : 0;
        p.tailAmp = 0.6; p.tailSpeed = 5;
        break;
      case 'happy': {
        p.happy = 1; p.mouth = 1;
        p.sit = 0.28;
        p.headTilt = Math.sin(this.stateTime * 5.2) * 0.16;
        p.headYaw = Math.sin(this.stateTime * 2.4) * 0.12;
        p.tailAmp = 0.88 * k.wag; p.tailSpeed = 7.2 * k.wag;
        p.earPerk = 0.85;
        p.jump = Math.abs(Math.sin(this.stateTime * 8)) * 0.1 * k.bounce;
        p.bob = 0.05; p.legAmp = 0.18; p.legSpeed = 8;
        break;
      }
      case 'nod': {
        const env = this.stateTime < 2.15 ? 1 : Math.max(0, 1 - (this.stateTime - 2.15) / 0.35);
        p.headPitch = Math.sin(this.stateTime * Math.PI * 1.85) * 0.52 * k.nod * env;
        p.earPerk = 0.55; p.sit = 0.42; p.tailAmp = 0.38; p.tailSpeed = 3.2;
        p.headTilt = 0.04;
        p.bob = 0.02 * Math.max(0, Math.sin(this.stateTime * Math.PI * 1.85));
        break;
      }
      case 'stretch': {
        const up = Math.min(1, this.stateTime / 0.35);
        const hold = this.stateTime < 1.85 ? 1 : Math.max(0, 1 - (this.stateTime - 1.85) / 0.7);
        p.stretch = up * hold * k.stretch;
        p.squash = -0.13 * p.stretch;
        p.headPitch = -0.3 * p.stretch;
        p.breathe = 1.8; p.eyeOpen = 0.62;
        p.mouth = p.stretch > 0.55 ? 1 : 0;
        p.earPerk = -0.22; p.tailAmp = 0.14;
        break;
      }
      case 'look':
        p.earPerk = 0.75;
        p.headYaw = Math.sin(this.stateTime * 1.45) * 0.52 + this.lookYaw * 0.4;
        p.headTilt = Math.sin(this.stateTime * 0.9) * 0.14;
        p.headPitch = -0.07 + this.lookPitch;
        p.sit = 0.18; p.tailAmp = 0.28;
        p.eyeLookX = this.lookX; p.eyeLookY = this.lookY;
        break;
      case 'sad':
        p.sit = 0.7; p.headPitch = 0.4 * k.sad; p.headTilt = 0.16;
        p.earPerk = -0.85; p.tailAmp = 0.06; p.tailSpeed = 1.0;
        p.eyeOpen = 0.55; p.happy = 0; p.mouth = 0; p.frown = 1; p.brow = 1;
        p.breathe = 0.65;
        break;
      case 'roll': {
        p.lie = 1; p.happy = 1; p.mouth = this.stateTime > 0.35 ? 1 : 0;
        p.eyeOpen = 1; p.tailAmp = 0.55 * k.wag; p.tailSpeed = 5;
        const turn = Math.min(1, this.stateTime / 1.7);
        this.targetYaw = (this.restYaw || 0) + turn * Math.PI * 2;
        p.squash = Math.sin(turn * Math.PI) * 0.1;
        p.headTilt = 0.15;
        break;
      }
      case 'play': {
        p.legAmp = 0.7; p.legSpeed = 14;
        p.happy = 1; p.mouth = 1;
        p.tailAmp = 0.85 * k.wag; p.tailSpeed = 7 * k.wag;
        p.earPerk = 0.7;
        p.jump = Math.abs(Math.sin(this.stateTime * 5.5)) * 0.22 * k.bounce;
        p.squash = -Math.abs(Math.sin(this.stateTime * 5.5)) * 0.06;
        p.bob = 0.1; p.lean = 0.06;
        break;
      }
      case 'zoomies': {
        p.legAmp = 0.95; p.legSpeed = 22;
        p.happy = 1; p.mouth = 1;
        p.tailAmp = 1 * k.wag; p.tailSpeed = 9 * k.wag;
        p.earPerk = 1;
        p.jump = Math.abs(Math.sin(this.stateTime * 9)) * 0.38 * k.bounce;
        p.squash = -Math.abs(Math.sin(this.stateTime * 9)) * 0.1;
        p.bob = 0.16; p.lean = 0.14;
        p.dangle = 0.15;
        break;
      }
      case 'jump':
      case 'excited': {
        this.jumpV -= 1600 * dt;
        this.jumpH = Math.max(0, this.jumpH + this.jumpV * dt);
        const air = this.jumpH > 0.5;
        p.jump = this.jumpH / this.scale;
        p.legAmp = air ? 0 : 0;
        p.squash = air ? -0.08 : (this.stateTime < 0.08 ? 0.15 : 0);
        p.earPerk = 1; p.tailAmp = 0.8; p.tailSpeed = 7;
        if (s === 'excited') { p.happy = 1; p.mouth = 1; }
        p.dangle = air ? 0.4 : 0;
        if (this.jumpH <= 0 && this.jumpV < 0) {
          if (s === 'excited' && this.stateTime < this.timer - 0.3) { this.jumpV = 420; }
          else { this.jumpV = 0; }
        }
        break;
      }
      case 'dragged':
        p.dangle = 1; p.kick = 1; p.legAmp = 0; p.mouth = 1; p.earPerk = 1;
        p.tailAmp = 0.95; p.tailSpeed = 7;
        p.headTilt = Math.sin(t * 8) * 0.28;
        p.headPitch = 0.15 + Math.sin(t * 11) * 0.12;
        p.lean = clamp(this._dragVx / 900, -0.45, 0.45);
        p.squash = -0.04;
        break;
      case 'falling':
      case 'thrown':
      case 'tumble': {
        this._airPhysics(dt);
        p.jump = this.jumpH / this.scale;
        p.dangle = 0.85; p.kick = s === 'thrown' || s === 'tumble' ? 1 : 0.55;
        p.earPerk = 1; p.mouth = s === 'thrown' ? 1 : 0;
        p.tailAmp = 0.6; p.tailSpeed = 5;
        p.headTilt = Math.sin(t * 10) * 0.3;
        if (s === 'thrown' || s === 'tumble') {
          this.targetYaw = (this.targetYaw || 0) + this.vx * dt * 0.008 + dt * 7;
          p.squash = -0.08;
        }
        break;
      }
      case 'shake': {
        const env = this.stateTime < 0.75 ? 1 : Math.max(0, 1 - (this.stateTime - 0.75) / 0.35);
        p.shake = env;
        p.squash = Math.sin(this.stateTime * 32) * 0.1 * env;
        p.earPerk = -0.2; p.tailAmp = 0.55; p.tailSpeed = 8;
        p.sit = 0.15; p.dangle = 0.2 * env;
        p.headTilt = Math.sin(this.stateTime * 28) * 0.25 * env;
        // A gentle drop is only mildly annoyed, never a full sad frown.
        if (this._fallHard) p.brow = 0.4 * env;
        break;
      }
      case 'dizzy': {
        p.dizzy = 1; p.sit = 0.55;
        p.headYaw = Math.sin(this.stateTime * 6) * 0.7;
        p.headTilt = Math.cos(this.stateTime * 5) * 0.35;
        p.headPitch = 0.12;
        p.eyeOpen = 0.45; p.earPerk = -0.35; p.tailAmp = 0.12;
        p.frown = 0.2;
        break;
      }
      case 'wave': {
        p.sit = 0.55; p.pawLift = 1; p.pawSide = 1; p.wave = 1;
        p.happy = 0.2; p.mouth = 1;
        p.earPerk = 0.7; p.tailAmp = 0.55 * k.wag; p.tailSpeed = 4.5;
        p.headTilt = 0.08; p.headYaw = -0.12;
        break;
      }
      case 'paw': {
        p.sit = 0.6; p.pawLift = 1; p.pawSide = 1;
        p.earPerk = 0.8; p.tailAmp = 0.45; p.tailSpeed = 4;
        p.headTilt = 0.12; p.happy = 0.15; p.mouth = 1;
        p.bob = 0.04;
        break;
      }
      case 'beg': {
        p.sit = 0.85; p.pawLift = 1; p.pawSide = 0; // both paws
        p.headPitch = -0.28; p.earPerk = 1;
        p.tailAmp = 0.4; p.tailSpeed = 3.5;
        p.breathe = 1.4; p.lean = -0.04;
        if ((this.stats.hunger || 80) < 40) { p.frown = 0.35; p.brow = 0.25; }
        else { p.mouth = 1; }
        break;
      }
      case 'reach': {
        p.sit = 0.25; p.pawLift = 0.85; p.pawSide = this.lookX >= 0 ? 1 : -1;
        p.lean = 0.12 * Math.sign(this.lookX || 1);
        p.headYaw = this.lookYaw; p.headPitch = this.lookPitch;
        p.eyeLookX = this.lookX; p.eyeLookY = this.lookY;
        p.earPerk = 0.7; p.tailAmp = 0.35;
        break;
      }
      case 'groom': {
        const ear = this._groomKind === 'ear';
        p.sit = 0.7; p.groom = ear ? 0.85 : 1;
        p.pawLift = 1; p.pawSide = ear ? 1 : 0;
        p.headTilt = ear ? 0.42 : Math.sin(this.stateTime * 7) * 0.18;
        p.headPitch = ear ? 0.18 : 0.28;
        p.headYaw = ear ? -0.2 : Math.sin(this.stateTime * 5) * 0.12;
        p.eyeOpen = 0.7; p.earPerk = ear ? -0.4 : -0.15;
        p.tailAmp = 0.22; p.breathe = 1.2;
        break;
      }
      case 'yawn': {
        const open = Math.sin(Math.min(1, this.stateTime / 0.45) * Math.PI * 0.9);
        const hold = this.stateTime < 1.25 ? 1 : Math.max(0, 1 - (this.stateTime - 1.25) / 0.6);
        p.mouth = open * hold > 0.25 ? 1 : 0;
        p.eyeOpen = 0.35 + 0.2 * (1 - hold);
        p.headPitch = -0.18 * open * hold;
        p.stretch = 0.25 * hold;
        p.earPerk = -0.3; p.sit = 0.35; p.tailAmp = 0.1;
        p.breathe = 1.6;
        break;
      }
      case 'scratch': {
        p.sit = 0.2; p.pawLift = 0.9; p.pawSide = 1;
        p.groom = 0.4;
        p.headYaw = this.lookYaw || 0.4;
        p.headPitch = -0.05;
        p.earPerk = 0.4; p.tailAmp = 0.2;
        p.lean = 0.16;
        // Rapid scratch motion lives in the paw cycle (pawLift + time).
        p.legSpeed = 14;
        break;
      }
      case 'follow':
        // locomotion fields already applied above
        p.earPerk = 0.55;
        p.headYaw = this.lookYaw; p.headPitch = this.lookPitch;
        p.eyeLookX = this.lookX; p.eyeLookY = this.lookY;
        break;
      case 'come':
        p.earPerk = 0.6;
        p.tailAmp = 0.55;
        break;
    }

    // Apply look offsets on top of states that already set a base head pose,
    // except when the state fully owns the head (nod, roll, sleep, nuzzle...).
    if (['idle', 'sit', 'lie', 'look', 'reach', 'follow'].includes(s)) {
      p.headYaw = (p.headYaw || 0);
      p.headPitch = (p.headPitch || 0);
      p.eyeLookX = this.lookX; p.eyeLookY = this.lookY;
    }

    // Re-assert stand-up after the state switch (play/zoomies also set legs).
    if ((this._rising || 0) > 0 && LOCOMOTION.includes(s)) {
      const u = Math.min(1, 1 - this._rising / 0.28);
      p.sit = 0;
      p.lie = 0;
      p.stretch = (1 - u) * 0.35;
      p.legAmp = 0.12 + u * 0.15;
      p.legSpeed = 4;
      p.bob = 0.03;
      p.jump = 0;
      p.dangle = 0;
    }

    if (this.paused && (s === 'idle' || s === 'sit')) this.restYaw = 0.0;

    // turning
    let dy = this.targetYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * 8);

    if (this.timer <= 0 && s !== 'dragged' && !AIR.includes(s)) {
      if (s === 'sleep' && this.stats.energy < 60 && !this._sleptFromIdle) this.timer = 5;
      else if (s === 'sleep') this.set('stretch', 2.2);
      else if (s === 'dizzy') this.set('shake', 1.1);
      else if (s === 'shake' && this._fallHard && !this.pending) this.set('stretch', 1.8);
      else if (s === 'eat' && (this.stats.happy || 0) > 70 && Math.random() < 0.55) this.set('zoomies', 4.2);
      else if (s === 'eat') this.set('groom', 2.6);
      else if (s === 'nuzzle' && (this.stats.happy || 0) > 85 && Math.random() < 0.4) this.set('zoomies', 4.0);
      else if (this.pending) { const n = this.pending; this.pending = null; this.pickSpecific(n); }
      else this.chooseNext();
    }
    this.clampPos();
    this.speed = moveSpeed;
    if (this.perkyEars && (this.state === 'idle' || this.state === 'sit' || this.state === 'lie' || (p.sit || 0) > 0.3)) {
      p.earPerk = Math.max(p.earPerk || 0, 0.55);
    }
    return p;
  }

  _updateLook(dt, _p) {
    const c = this.cursor;
    const canLook = c && !BUSY.includes(this.state) && this.state !== 'sleep' && this.state !== 'roll'
      && this.state !== 'zoomies' && this.state !== 'play';
    let ty = 0, tp = 0, lx = 0, ly = 0;
    if (canLook) {
      const dx = c.x - this.x;
      const dy = c.y - (this.y - this.scale * 1.35); // aim at the head, not the feet
      const dist = Math.hypot(dx, dy) || 1;
      ty = clamp(dx / (this.scale * 7), -0.7, 0.7);
      tp = clamp(-dy / (this.scale * 8), -0.4, 0.45); // cursor above = look up (negative pitch in our rig is mixed)
      lx = clamp(dx / (this.scale * 5), -1, 1);
      ly = clamp(-dy / (this.scale * 5), -1, 1);
      // Face toward the cursor a little when it's off to the side.
      if (['idle', 'sit', 'lie', 'look', 'reach'].includes(this.state) && Math.abs(dx) > 40) {
        this.targetYaw = clamp(Math.atan2(dx, 220), -0.7, 0.7);
      }
      const close = dist < this.scale * 2.4;
      if (close && !c.moving) this._lingerClose += dt;
      else this._lingerClose = Math.max(0, this._lingerClose - dt * 2);

      // Scratch at a far edge when the cursor is out of reach / blocked.
      if (!this.calm && !this.paused && (this.state === 'idle' || this.state === 'sit')
          && dist > this.scale * 9 && (c.x < 30 || c.x > this.bounds.width - 30 || c.y < 40)
          && Math.random() < dt * 0.15) {
        this.set('scratch', 1.6);
      }
    } else {
      this._lingerClose = 0;
    }
    const k = 1 - Math.exp(-dt * 6);
    this.lookYaw += (ty - this.lookYaw) * k;
    this.lookPitch += (tp - this.lookPitch) * k;
    this.lookX += (lx - this.lookX) * k;
    this.lookY += (ly - this.lookY) * k;
  }

  _maybeReachOrFollow(dt) {
    if (this.paused || this.calm) return;
    if (this.state !== 'idle' && this.state !== 'sit') return;
    if (this._lingerClose > 0.7 && this._lingerClose < 3) {
      this._lingerClose = 0;
      this.set('reach', 1.15);
      return;
    }
    if (this.followMode && this.cursor) {
      const d = Math.hypot(this.cursor.x - this.x, this.cursor.y - this.y);
      if (this._cursorStill > 2.8 && d < this.scale * 3.5) {
        this._settleOnCursor = true;
        if (this._cursorStill > 6 && this.state !== 'sleep') this.set('sleep', 20);
        else if (this.state !== 'sit' && this.state !== 'sleep') this.set('sit', 6);
        return;
      }
      if (this.cursor.moving || d > this.scale * 2.8) {
        this.set('follow', 4, { target: this._followTarget() });
      }
      return;
    }
    // Occasional curiosity: trot toward the cursor, then settle.
    if (this.cursor && !this.followMode && (this.state === 'idle') && Math.random() < dt * 0.04) {
      const d = Math.hypot(this.cursor.x - this.x, this.cursor.y - this.y);
      if (d > 160 && d < 700) this.set('follow', 3.5, { target: this._followTarget() });
    }
  }

  _followTarget() {
    const c = this.cursor;
    if (!c) return this.randomTarget(180);
    // Stand a little short of the pointer so we never pin or steal it.
    const dx = c.x - this.x, dy = (c.y + this.scale * 0.2) - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const standoff = Math.max(this.scale * 1.6, 70);
    const scale = dist <= standoff ? 0 : (dist - standoff) / dist;
    return {
      x: clamp(this.x + dx * scale, this.margin, this.bounds.width - this.margin),
      y: clamp(this.y + dy * scale, this.perchEnabled ? 40 : 170, this.floorY()),
    };
  }

  _zoomTarget(force = false) {
    const c = this._zoomCenter || { x: this.x, y: this.y };
    if (!force && this.target) return this.target;
    const a = Math.random() * Math.PI * 2;
    const r = rand(80, 200);
    return {
      x: clamp(c.x + Math.cos(a) * r, this.margin, this.bounds.width - this.margin),
      y: clamp(c.y + Math.sin(a) * r * 0.4, 200, this.floorY()),
    };
  }
}
