import * as THREE from '../../node_modules/three/build/three.module.js';
window.__ready = new Promise(async (resolve) => {
  try {
    const { buildPet, defaultPose, starMesh, toon } = await import('../../src/renderer/petModel.mjs');
    const cfg = JSON.parse(new URLSearchParams(location.search).get('cfg'));
    if (cfg.thumbs) {
      const { gearThumb, petPortrait } = await import('../../src/renderer/thumbs.mjs');
      const { GEAR, RARITIES } = await import('../../src/shared/items.mjs');
      document.body.style.cssText = 'margin:0;background:#fdf6f0;font:600 12px system-ui;display:flex;flex-wrap:wrap;gap:10px;padding:14px';
      for (const sp of ['mochi', 'lumi', 'bamboo']) { const d = document.createElement('div'); d.style.cssText = 'width:120px;text-align:center'; d.innerHTML = `<img src="${petPortrait(sp, sp === 'lumi' ? { head: 'wizard_hat' } : {})}" style="width:96px;height:96px;border-radius:20px;background:#fff">`; document.body.appendChild(d); }
      for (const g of GEAR) { const d = document.createElement('div'); d.style.cssText = `width:120px;text-align:center;background:#fff;border:3px solid ${RARITIES[g.rarity].color};border-radius:14px;padding:6px`; d.innerHTML = `<img src="${gearThumb(g)}" style="width:96px;height:96px"><div>${g.name}</div>`; document.body.appendChild(d); }
      await new Promise((r) => setTimeout(r, 200));
      resolve(true); return;
    }
    if (cfg.duel) {
      const { w, h, a, b, lunge } = cfg.duel;
      const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      r.setPixelRatio(1); r.setSize(w, h); r.outputColorSpace = THREE.SRGBColorSpace;
      r.setClearColor(0x2a1a4a, 1);
      document.body.appendChild(r.domElement);
      const sc = new THREE.Scene();
      sc.background = new THREE.Color('#3d2a6e');
      sc.add(new THREE.HemisphereLight(0xfff4ff, 0x6a4a8a, 1.5));
      const dl = new THREE.DirectionalLight(0xffffff, 1.7); dl.position.set(-3, 6, 6); sc.add(dl);
      const rim = new THREE.DirectionalLight(0xff9adf, 0.8); rim.position.set(3, 2, -4); sc.add(rim);
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.6, 64), toon('#8fd16a'));
      plat.position.y = -0.3; sc.add(plat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(5.25, 0.12, 8, 64), toon('#f5d06b'));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; sc.add(ring);
      const center = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), toon('#a7e07f'));
      center.rotation.x = -Math.PI / 2; center.position.y = 0.012; sc.add(center);
  // decorative stars: only on an arc BEHIND the pets (z < -2), so depth keeps them off faces; they twinkle instead of spinning edge-on
      for (let i = 0; i < 13; i++) {
        const a = Math.PI * (1.1 + 0.8 * (i / 12));
        const s = starMesh(i % 3 === 0 ? 0.22 : 0.15, i % 3 === 0 ? 0.1 : 0.07, i % 2 ? '#ffd23f' : '#ff9ec4', 0.05, '#7a4a7a');
        s.position.set(Math.cos(a) * 7.2, 2.7 + Math.sin(i * 1.7) * 0.9 + Math.abs(Math.cos(a)) * 0.6, -3.2 + Math.sin(a) * 3.2);
        s.userData.twinkle = 0.8 + (i % 4) * 0.35; s.userData.phase = i * 1.3; s.userData.baseS = 1;
        sc.add(s);
      }
      const P = (o) => Object.assign(defaultPose(), o);
      const mk = (spec, side) => {
        const m = buildPet(spec.sp, spec.gear || {});
        const home = new THREE.Vector3(side === 'a' ? -2.6 : 2.6, 0, 0);
        m.root.position.copy(home);
        m.yawG.rotation.y = side === 'a' ? 0.62 : -0.62;
        sc.add(m.root);
        return { m, home, side };
      };
      const A = mk(a, 'a'), B = mk(b, 'b');
      const apply = (F, pose, extra = {}) => {
        const pz = P({ ...pose, ...extra });
        F.m.nextBlink = 999;
        for (let k = 0; k < 80; k++) F.m.update(pz, 0.03, k * 0.03);
        F.m.update(pz, 0.0001, 2.4);
      };
      if (lunge === 'a' || lunge === 'both') {
        const dir = B.home.clone().sub(A.home).normalize();
        A.m.root.position.copy(A.home).addScaledVector(dir, 2.0);
        A.m.yawG.rotation.y = 0.62 * 0.72;
        apply(A, { legAmp: 0.8, legSpeed: 18, mouth: 1, lean: 0.10, jump: lunge === 'a' ? 0.7 : 0.15, weaponSwing: 0.6, earPerk: 0.8 });
        apply(B, { eyeOpen: 0.35, squash: 0.1, lean: 0.04, earPerk: 0.4, headYaw: 0.1 });
        B.m.root.position.x += 0.25;
      } else if (lunge === 'b') {
        const dir = A.home.clone().sub(B.home).normalize();
        B.m.root.position.copy(B.home).addScaledVector(dir, 2.0);
        B.m.yawG.rotation.y = -0.62 * 0.72;
        apply(B, { legAmp: 0.8, legSpeed: 18, mouth: 1, lean: 0.10, jump: 0.7, weaponSwing: 0.6, earPerk: 0.8 });
        apply(A, { eyeOpen: 0.35, squash: 0.1, lean: 0.04, earPerk: 0.4 });
        A.m.root.position.x -= 0.25;
      } else {
        apply(A, { legAmp: 0.12, legSpeed: 6, bob: 0.03, earPerk: 0.6, lean: 0.04, tailAmp: 0.5 });
        apply(B, { legAmp: 0.12, legSpeed: 6, bob: 0.03, earPerk: 0.6, lean: 0.04, tailAmp: 0.5 });
      }
      const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 100);
      const mid = A.m.root.position.clone().lerp(B.m.root.position, 0.5);
      cam.position.set(mid.x * 0.22, 2.35, 11.4);
      cam.lookAt(mid.x * 0.35, 1.15, mid.z * 0.35);
      r.render(sc, cam);
      resolve(true);
      return;
    }
    if (cfg.reel) {
      const w = cfg.w || 1280, h = cfg.h || 800;
      const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      r.setPixelRatio(1); r.setSize(w, h); r.outputColorSpace = THREE.SRGBColorSpace;
      r.setClearColor(0xfdf6f0, 1);
      document.body.style.cssText = 'margin:0;background:#fdf6f0;overflow:hidden';
      document.body.appendChild(r.domElement);
      const sc = new THREE.Scene();
      sc.background = new THREE.Color('#fdf6f0');
      sc.add(new THREE.HemisphereLight(0xffffff, 0xffe0d0, 1.6));
      const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(-2, 3, 4); sc.add(dl);
      const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(60,40,60,0.35)'); gr.addColorStop(1, 'rgba(60,40,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
      const P = (o) => Object.assign(defaultPose(), o);
      const sps = ['mochi', 'lumi', 'bamboo'];
      const pets = [];
      for (let i = 0; i < 3; i++) {
        const m = buildPet(sps[i], {});
        m.root.position.set((i - 1) * 3.15, 0, 0);
        m.yawG.rotation.y = 0.28;
        sc.add(m.root);
        const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
        sh.rotation.x = -Math.PI / 2; sh.position.set((i - 1) * 3.15, 0.002, 0); sc.add(sh);
        m.nextBlink = 1.2 + i * 0.8;
        pets.push(m);
      }
      const hud = document.createElement('div');
      hud.style.cssText = 'position:absolute;left:0;right:0;top:22px;text-align:center;font:600 26px system-ui,sans-serif;color:#3e2c34;pointer-events:none;letter-spacing:0.01em';
      hud.innerHTML = 'AI Desktop Pet<div style="margin-top:6px;font:500 15px system-ui,sans-serif;color:#826c74">Mochi the Cloud Pup &nbsp;·&nbsp; Lumi the Star Kitten &nbsp;·&nbsp; Bamboo the Leaf Bunny</div>';
      document.body.appendChild(hud);
      const names = document.createElement('div');
      names.style.cssText = 'position:absolute;left:0;right:0;bottom:28px;display:flex;justify-content:space-around;padding:0 70px;font:600 16px system-ui,sans-serif;color:#5a4248;pointer-events:none';
      names.innerHTML = '<span>Mochi</span><span>Lumi</span><span>Bamboo</span>';
      document.body.appendChild(names);
      const cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 100);
      cam.position.set(0, 2.45, 12.0); cam.lookAt(0, 1.38, 0);
      const smooth = (t) => t * t * (3 - 2 * t);
      const hold = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
      function poseAt(t) {
        const happy = smooth(hold(t, 3.2, 4.0)) * (1 - smooth(hold(t, 7.6, 8.4)))
                    + smooth(hold(t, 16.0, 16.6)) * (1 - smooth(hold(t, 19.4, 20.2)));
        const frown = smooth(hold(t, 10.0, 10.8)) * (1 - smooth(hold(t, 13.6, 14.4)));
        const jump = 0.42 * smooth(hold(t, 16.2, 16.7)) * (1 - smooth(hold(t, 17.05, 17.7)));
        return P({
          happy, frown, brow: frown,
          sit: 0.18 + 0.22 * happy + 0.16 * frown,
          earPerk: 0.3 + 0.45 * happy - 0.4 * frown,
          tailAmp: 0.32 + 0.45 * happy, bob: 0.03,
          jump, mouth: happy > 0.65 ? 1 : 0,
          headTilt: 0.1 * frown + 0.035 * Math.sin(t * 0.7),
        });
      }
      const t0 = performance.now();
      const loop = () => {
        const t = ((performance.now() - t0) / 1000) % 20.8;
        const pz = poseAt(t);
        const dt = 1 / 30;
        for (const m of pets) m.update(pz, dt, t);
        r.render(sc, cam);
        requestAnimationFrame(loop);
      };
      loop();
      resolve(true);
      return;
    }
    const { w, h, cols, cells } = cfg;
    const rows = Math.ceil(cells.length / cols); const cw = w / cols, ch = h / rows;
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(w, h); r.outputColorSpace = THREE.SRGBColorSpace; r.setScissorTest(true);
    document.body.appendChild(r.domElement);
    const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(60,40,60,0.35)'); gr.addColorStop(1, 'rgba(60,40,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    const P = (o) => Object.assign(defaultPose(), o);
    const POSES = {
      idle: P({}), sit: P({ sit: 1, headTilt: 0.06 }), lie: P({ lie: 1, eyeOpen: 0.75, tailAmp: 0.12 }),
      sleep: P({ lie: 1, eyeOpen: 0, tailAmp: 0.04, headPitch: 0.22, headTilt: 0.18, breathe: 3, earPerk: -0.4 }),
      walk: P({ legAmp: 0.5, legSpeed: 9, bob: 0.07, earPerk: 0.2, lean: 0.04, _t: 0.35 }),
      run: P({ legAmp: 0.85, legSpeed: 17, bob: 0.16, earPerk: 0.6, lean: 0.12, mouth: 1, _t: 0.1 }),
      jump: P({ jump: 0.7, squash: -0.08, earPerk: 1, dangle: 0.4, tailAmp: 0.8 }),
      play: P({ legAmp: 0.6, legSpeed: 14, happy: 1, mouth: 1, tailAmp: 0.8, jump: 0.3, squash: -0.06, _t: 0.2 }),
      tilt: P({ headTilt: 0.42, earPerk: 1, sit: 0.4, headPitch: -0.08 }),
      excited: P({ happy: 1, mouth: 1, jump: 0.45, squash: -0.08, earPerk: 1, tailAmp: 0.8, tailSpeed: 7, dangle: 0.4 }),
      smile: P({ happy: 1, sit: 0.35, earPerk: 0.5, tailAmp: 0.45 }),
      frown: P({ frown: 1, brow: 1, sit: 0.35, earPerk: -0.15, headTilt: 0.1, tailAmp: 0.12 }),
    };
    const items = [];
    for (const [i, c] of cells.entries()) {
      const sc = new THREE.Scene();
      const bg = c.bg || '#fdf6f0'; sc.background = new THREE.Color(bg);
      sc.add(new THREE.HemisphereLight(0xffffff, 0xffe0d0, 1.6));
      const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(-2, 3, 4); sc.add(dl);
      const m = buildPet(c.sp, c.gear || {});
      sc.add(m.root);
      m.yawG.rotation.y = c.yaw || 0;
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.002; sc.add(sh);
      const pose = POSES[c.pose || 'idle'];
      const T = pose._t ?? 1.0; const pz = { ...pose }; delete pz._t;
      m.nextBlink = 999;
      for (let k = 0; k < 80; k++) m.update(pz, 0.03, k * 0.03);
      if (pose._t !== undefined) { m._phase = T * Math.PI * 2; m.update(pz, 0.0001, 3); }
      m.update(pz, 0.0001, 2.4);
      const cam = new THREE.PerspectiveCamera(c.fov || 24, cw / ch, 0.1, 100);
      const d = c.dist || 9.5; const ty = c.ty ?? 1.45;
      cam.position.set(0, ty + (c.camY ?? 0.9), d); cam.lookAt(0, ty, 0);
      items.push({ sc, cam, i });
    }
    for (const it of items) {
      const col = it.i % cols, row = Math.floor(it.i / cols);
      const x = col * cw, y = h - (row + 1) * ch;
      r.setViewport(x, y, cw, ch); r.setScissor(x, y, cw, ch); r.render(it.sc, it.cam);
      if (cells[it.i].label) { const d = document.createElement('div'); d.className = 'lbl'; d.textContent = cells[it.i].label; d.style.left = (x + 8) + 'px'; d.style.top = (row * ch + 6) + 'px'; document.body.appendChild(d); }
    }
    resolve(true);
  } catch (e) { console.log('ERR', e.stack || e); resolve(false); }
});
