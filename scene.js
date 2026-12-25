// Page backdrop: a long circuit board in perspective. Scrolling the page travels across it,
// and signal pulses run along its traces.
// Progressive enhancement: if WebGL or the module fails, the page is unchanged.
import * as THREE from 'three';

(() => {
  const canvas = document.querySelector('.board');
  if (!canvas) return;
  const root = document.documentElement;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const small = matchMedia('(max-width: 760px)');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch (e) {
    return; // no WebGL: keep the flat page
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, small.matches ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);

  // Palette (matches style.css tokens)
  const C = {
    paper: 0xedf1f4,
    ink: 0x0f1b2d,
    graphite: 0x4a5868,
    signal: 0x1f3fd1,
    solder: 0xe8b10c,
    lit: 0xffd65a,
    trace: 0xb4c1cf,
  };

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(C.paper, 20, 58);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d2db, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-6, 14, 8);
  scene.add(sun);

  const board = new THREE.Group();
  scene.add(board);

  // ---------- Procedural layout (seeded, so the board is the same on every visit) ----------
  let seed = 2018;
  const rand = () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));

  const S = 0.5;                 // grid step in world units
  const GW = 110, GH = 240;      // grid size in cells: long in depth so the page can travel
  const occ = new Uint8Array(GW * 2 * GH * 2); // half-cell occupancy
  const ox = -GW * S / 2, oz = 25 - GH * S; // board runs from z=+25 back to z=-95
  const toWorld = (gx, gz) => new THREE.Vector3(ox + gx * S, 0, oz + gz * S);
  const hidx = (hx, hz) => hz * GW * 2 + hx;
  const inBounds = (gx, gz) => gx > 1 && gz > 1 && gx < GW - 2 && gz < GH - 2;
  const free = (hx, hz) => hx >= 0 && hz >= 0 && hx < GW * 2 && hz < GH * 2 && !occ[hidx(hx, hz)];
  const mark = (hx, hz) => { if (hx >= 0 && hz >= 0 && hx < GW * 2 && hz < GH * 2) occ[hidx(hx, hz)] = 1; };

  // Chips
  const chips = [];
  for (let tries = 0; tries < 3000 && chips.length < 46; tries++) {
    const w = randInt(4, 9), d = randInt(4, 8);
    const gx = randInt(4, GW - w - 4), gz = randInt(4, GH - d - 4);
    let ok = true;
    for (let x = gx - 3; x <= gx + w + 3 && ok; x++)
      for (let z = gz - 3; z <= gz + d + 3; z++)
        if (!free(x * 2, z * 2)) { ok = false; break; }
    if (!ok) continue;
    for (let x = gx * 2 - 1; x <= (gx + w) * 2 + 1; x++)
      for (let z = gz * 2 - 1; z <= (gz + d) * 2 + 1; z++) mark(x, z);
    chips.push({ gx, gz, w, d });
  }

  // Trace router: straight, 45-degree bend, straight; stops at the first blocked cell
  const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const traces = [];
  function route(gx, gz, dirIndex) {
    const pts = [[gx, gz]];
    let x = gx, z = gz, di = dirIndex;
    const legs = [randInt(2, 9), randInt(1, 6), randInt(3, 16)];
    const turn = rand() < 0.5 ? 1 : -1;
    let steps = 0;
    for (let leg = 0; leg < legs.length; leg++) {
      if (leg === 1) di = (di + turn + 8) % 8;
      if (leg === 2) di = (di - turn + 8) % 8;
      const [dx, dz] = DIRS[di];
      let moved = 0;
      for (let i = 0; i < legs[leg]; i++) {
        const nx = x + dx, nz = z + dz;
        if (!inBounds(nx, nz) || !free(nx * 2, nz * 2) || !free(x * 2 + dx, z * 2 + dz)) break;
        mark(x * 2 + dx, z * 2 + dz); mark(nx * 2, nz * 2);
        x = nx; z = nz; moved++; steps++;
      }
      if (moved) pts.push([x, z]);
      if (moved < legs[leg]) break;
    }
    if (steps < 3) return null;
    return pts;
  }

  const pins = [];
  for (const c of chips) {
    const sides = [
      { n: c.w, at: i => [c.gx + i, c.gz - 1], dir: 6 },
      { n: c.w, at: i => [c.gx + i, c.gz + c.d + 1], dir: 2 },
      { n: c.d, at: i => [c.gx - 1, c.gz + i], dir: 4 },
      { n: c.d, at: i => [c.gx + c.w + 1, c.gz + i], dir: 0 },
    ];
    for (const s of sides) {
      for (let i = 1; i < s.n; i++) {
        const [px, pz] = s.at(i);
        pins.push({ px, pz, dir: s.dir });
        if (rand() < 0.62) {
          mark(px * 2, pz * 2);
          const pts = route(px, pz, s.dir);
          if (pts) traces.push({ pts, fromChip: true });
        }
      }
    }
  }
  // Free-standing traces between vias fill the rest of the board
  for (let i = 0; i < 1100; i++) {
    const gx = randInt(2, GW - 3), gz = randInt(2, GH - 3);
    if (!free(gx * 2, gz * 2)) continue;
    mark(gx * 2, gz * 2);
    const pts = route(gx, gz, randInt(0, 7));
    if (pts) traces.push({ pts, fromChip: false });
  }

  // ---------- Geometry ----------
  const TRACE_W = 0.11, TRACE_H = 0.025;
  const segGeo = new THREE.BoxGeometry(1, TRACE_H, TRACE_W);
  const jointGeo = new THREE.CylinderGeometry(TRACE_W / 2, TRACE_W / 2, TRACE_H, 10);
  const traceMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  let segCount = 0, jointCount = 0;
  for (const t of traces) { segCount += t.pts.length - 1; jointCount += t.pts.length - 2; }
  const segs = new THREE.InstancedMesh(segGeo, traceMat, segCount);
  const joints = new THREE.InstancedMesh(jointGeo, traceMat, Math.max(jointCount, 1));

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let si = 0, ji = 0;
  traces.forEach((t, n) => {
    t.active = t.fromChip ? rand() < 0.45 : rand() < 0.14;
    col.set(t.active ? C.signal : C.trace);
    if (t.active) col.lerp(new THREE.Color(C.trace), 0.25);
    t.world = t.pts.map(([x, z]) => toWorld(x, z));
    t.lengths = [0];
    for (let i = 1; i < t.world.length; i++) {
      const a = t.world[i - 1], b = t.world[i];
      const len = a.distanceTo(b);
      t.lengths.push(t.lengths[i - 1] + len);
      v.addVectors(a, b).multiplyScalar(0.5).setY(TRACE_H / 2);
      q.setFromAxisAngle(up, -Math.atan2(b.z - a.z, b.x - a.x));
      sc.set(len + TRACE_W * 0.4, 1, 1);
      segs.setMatrixAt(si, m4.compose(v, q, sc));
      segs.setColorAt(si++, col);
      if (i < t.world.length - 1) {
        joints.setMatrixAt(ji, m4.makeTranslation(b.x, TRACE_H / 2, b.z));
        joints.setColorAt(ji++, col);
      }
    }
    t.total = t.lengths[t.lengths.length - 1];
  });
  board.add(segs, joints);

  // Vias at trace ends: solder ring with a dark drill hole
  const viaGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.05, 18);
  const holeGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12);
  const viaMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const holeMat = new THREE.MeshBasicMaterial({ color: C.ink });
  const vias = new THREE.InstancedMesh(viaGeo, viaMat, traces.length);
  const holes = new THREE.InstancedMesh(holeGeo, holeMat, traces.length);
  const viaBase = new THREE.Color(C.solder), viaLit = new THREE.Color(C.lit);
  traces.forEach((t, i) => {
    const e = t.world[t.world.length - 1];
    t.via = i;
    vias.setMatrixAt(i, m4.makeTranslation(e.x, 0.025, e.z));
    vias.setColorAt(i, viaBase);
    holes.setMatrixAt(i, m4.makeTranslation(e.x, 0.04, e.z));
  });
  board.add(vias, holes);

  // Chips and their pins
  const chipMat = new THREE.MeshLambertMaterial({ color: C.ink });
  const capMat = new THREE.MeshLambertMaterial({ color: 0x24344c });
  const dotMat = new THREE.MeshBasicMaterial({ color: C.solder });
  for (const c of chips) {
    const w = (c.w + 1) * S, d = (c.d + 1) * S, h = 0.32 + rand() * 0.18;
    const p = toWorld(c.gx + c.w / 2, c.gz + c.d / 2);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), chipMat);
    body.position.set(p.x, h / 2, p.z);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.02, d * 0.86), capMat);
    cap.position.set(p.x, h + 0.01, p.z);
    const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 14), dotMat);
    dot.position.set(p.x - w * 0.32, h + 0.025, p.z - d * 0.3);
    board.add(body, cap, dot);
  }
  const pinGeo = new THREE.BoxGeometry(0.16, 0.08, 0.16);
  const pinMesh = new THREE.InstancedMesh(pinGeo, new THREE.MeshLambertMaterial({ color: 0x8a97a6 }), pins.length);
  pins.forEach((p, i) => {
    const w = toWorld(p.px, p.pz);
    pinMesh.setMatrixAt(i, m4.makeTranslation(w.x, 0.04, w.z));
  });
  board.add(pinMesh);

  // ---------- Signal pulses ----------
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.22, 'rgba(170,200,255,0.95)');
    r.addColorStop(0.5, 'rgba(31,63,209,0.45)');
    r.addColorStop(1, 'rgba(31,63,209,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  const active = traces.filter(t => t.active && t.total > 2.5);
  const PULSES = Math.min(active.length, small.matches ? 14 : 30);
  const TRAIL = 6;
  const pulses = [];
  for (let i = 0; i < PULSES; i++) {
    const sprites = [];
    for (let k = 0; k < TRAIL; k++) {
      const m = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: true });
      const s = new THREE.Sprite(m);
      const f = 1 - k / TRAIL;
      s.scale.setScalar(0.55 * (0.45 + 0.55 * f));
      m.opacity = f * f;
      board.add(s); sprites.push(s);
    }
    pulses.push({ sprites, trace: null, d: 0, speed: 0, wait: 0 });
  }
  const flash = new Float32Array(traces.length);

  const pointAt = (t, d, out) => {
    d = Math.max(0, Math.min(t.total, d));
    let i = 1;
    while (i < t.lengths.length - 1 && t.lengths[i] < d) i++;
    const a = t.world[i - 1], b = t.world[i];
    const span = t.lengths[i] - t.lengths[i - 1] || 1;
    return out.lerpVectors(a, b, (d - t.lengths[i - 1]) / span).setY(0.09);
  };
  // Pick traces in the stretch of board currently in view, so pulses aren't wasted off screen
  const nearView = () => {
    const zNear = 14 - board.position.z, zFar = -34 - board.position.z;
    for (let n = 0; n < 12; n++) {
      const t = active[Math.floor(rand() * active.length)];
      const z = t.world[0].z;
      if (z < zNear && z > zFar) return t;
    }
    return active[Math.floor(rand() * active.length)];
  };
  const launch = (p, initial) => {
    p.trace = nearView();
    p.speed = 2.6 + rand() * 2.4;
    p.d = initial ? rand() * p.trace.total : 0;
    p.wait = initial ? 0 : rand() * 1.8;
  };
  pulses.forEach(p => launch(p, true));

  function stepPulses(dt) {
    for (const p of pulses) {
      if (p.wait > 0) {
        p.wait -= dt;
        p.sprites.forEach(s => (s.visible = false));
        continue;
      }
      const prev = p.d;
      p.d += p.speed * dt;
      const t = p.trace;
      if (prev < t.total && p.d >= t.total) flash[t.via] = 1; // light the via on arrival
      p.sprites.forEach((s, k) => {
        const d = p.d - k * 0.16;
        s.visible = d > 0 && d < t.total + 0.05;
        if (s.visible) pointAt(t, d, s.position);
      });
      if (p.d - TRAIL * 0.16 > t.total) launch(p, false);
    }
    let dirty = false;
    for (let i = 0; i < flash.length; i++) {
      if (flash[i] <= 0) continue;
      flash[i] = Math.max(0, flash[i] - dt * 1.6);
      const e = traces[i].world[traces[i].world.length - 1];
      const s = 1 + flash[i] * 0.9;
      vias.setMatrixAt(i, m4.compose(v.set(e.x, 0.025, e.z), q.identity(), sc.set(s, 1, s)));
      vias.setColorAt(i, col.copy(viaBase).lerp(viaLit, flash[i]));
      dirty = true;
    }
    if (dirty) { vias.instanceMatrix.needsUpdate = true; vias.instanceColor.needsUpdate = true; }
  }

  // ---------- Camera, framing, input ----------
  const view = { x: 0, y: 0 };      // smoothed pointer
  const target = { x: 0, y: 0 };
  let heroF = 0, pageF = 0;   // scroll through the hero, and through the whole page
  const TRAVEL = 58;           // world units travelled from top to bottom of the page
  let intro = reduced ? 1 : 0;

  function frame() {
    const mobile = small.matches;
    const base = mobile
      ? { pos: new THREE.Vector3(2, 22, 19), look: new THREE.Vector3(1, 0, -1) }
      : { pos: new THREE.Vector3(-2, 18, 21), look: new THREE.Vector3(-7.5, 0, -1.5) };
    const e = 1 - Math.pow(1 - intro, 3);              // ease-out intro
    const rise = (1 - e) * 7;
    const lookX = base.look.x + (mobile ? 0 : heroF * 4.5);   // recentre once past the hero
    camera.position.set(
      base.pos.x + view.x * 1.8 + (mobile ? 0 : heroF * 3),
      base.pos.y + rise - view.y * 0.9 - heroF * 2,
      base.pos.z - rise * 0.6
    );
    camera.lookAt(lookX + view.x * 0.6, 0, base.look.z);
    board.rotation.y = -0.32 + (1 - e) * 0.25;
    board.position.z = pageF * TRAVEL;
  }

  if (finePointer && !reduced) {
    addEventListener('pointermove', ev => {
      target.x = ev.clientX / innerWidth * 2 - 1;
      target.y = ev.clientY / innerHeight * 2 - 1;
    }, { passive: true });
  }
  const hero = document.querySelector('.hero');
  function onScroll() {
    const heroH = hero ? hero.offsetTop + hero.offsetHeight : innerHeight;
    heroF = Math.min(1, Math.max(0, scrollY / heroH));
    root.style.setProperty('--depth', heroF.toFixed(3)); // drives the readability wash in CSS
    if (reduced) { heroF = 0; return; }                  // still board: no travel
    pageF = Math.min(1, Math.max(0, scrollY / Math.max(1, root.scrollHeight - innerHeight)));
  }
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function resize() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 1 ? 42 : 30;
    camera.updateProjectionMatrix();
    render();
  }
  function render() { frame(); renderer.render(scene, camera); }

  // ---------- Loop: pauses while the tab is hidden ----------
  let running = false, last = 0;
  function tick(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (intro < 1) intro = Math.min(1, intro + dt / 1.6);
    view.x += (target.x - view.x) * Math.min(1, dt * 3);
    view.y += (target.y - view.y) * Math.min(1, dt * 3);
    stepPulses(dt);
    render();
    requestAnimationFrame(tick);
  }
  function setRunning(on) {
    if (reduced) return;
    if (on && !running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
    if (!on) running = false;
  }

  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => setRunning(!document.hidden));

  resize();
  if (reduced) stepPulses(0); // a still frame with pulses in place
  render();
  canvas.classList.add('ready');
  setRunning(true);
})();
