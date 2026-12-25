// A simple clay-style 3D avatar that replaces the portrait photo.
// Progressive enhancement: the photo stays if WebGL or this module fails.
import * as THREE from 'three';

(() => {
  const frame = document.querySelector('.portrait');
  const canvas = frame && frame.querySelector('.avatar');
  if (!canvas) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (e) {
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 4 / 5, 0.1, 50);
  camera.position.set(0, 1.2, 9.4);
  camera.lookAt(0, 0.85, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4d6, 1.2));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(3, 5, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9db4ff, 1.4);
  rim.position.set(-4, 3, -5);
  scene.add(rim);

  // Clay materials, colours taken from the photo
  const clay = (color, rough = 0.82) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
  const M = {
    skin: clay(0xa8704c),
    hair: clay(0x1b1513, 0.7),
    beard: clay(0x241a15, 0.9),
    eye: clay(0x24180f, 0.4),
    white: clay(0xffffff, 0.3),
    lip: clay(0x7a4535),
    frame: clay(0x151515, 0.45),
    accent: clay(0xa8343a, 0.5),
    blazer: clay(0x1f2a40),
    lapel: clay(0x18213a),
    shirt: clay(0xb3c7e6),
    collar: clay(0xc4d4ee),
    button: clay(0xe8eef7, 0.4),
  };
  const add = (parent, geo, mat, [x, y, z] = [0, 0, 0], [sx, sy, sz] = [1, 1, 1]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    parent.add(m);
    return m;
  };
  const capsuleBetween = (parent, a, b, r, mat) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const len = A.distanceTo(B);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 12), mat);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
    parent.add(m);
    return m;
  };

  const avatar = new THREE.Group();
  scene.add(avatar);

  // ---------- Body: blazer, shirt V, lapels, collar ----------
  const body = new THREE.Group();
  avatar.add(body);
  const DEPTH = 0.62; // torso is flattened front-to-back
  const profile = [[0, 0.42], [0.45, 0.38], [1.1, 0.18], [1.45, -0.1], [1.6, -0.6], [1.62, -2.6], [0, -2.6]];
  body.add(new THREE.Mesh(
    new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 64).scale(1, 1, DEPTH),
    M.blazer
  ));
  const radiusAt = y => {
    for (let i = 1; i < profile.length; i++) {
      const [r0, y0] = profile[i - 1], [r1, y1] = profile[i];
      if (y <= y0 && y >= y1) return r0 + (r1 - r0) * ((y0 - y) / (y0 - y1 || 1));
    }
    return 0.4;
  };
  const surfaceZ = (x, y) => DEPTH * Math.sqrt(Math.max(0, radiusAt(y) ** 2 - x * x));
  // A flat triangle bent onto the torso's front surface
  function patch(a, b, c, mat, lift) {
    const n = 18, pos = [], idx = [], rowStart = [];
    for (let i = 0; i <= n; i++) {
      rowStart.push(pos.length / 3);
      for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n, w = 1 - u - v;
        const x = a[0] * w + b[0] * u + c[0] * v, y = a[1] * w + b[1] * u + c[1] * v;
        pos.push(x, y, surfaceZ(x, y) + lift);
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++) {
        const p = rowStart[i] + j, q = rowStart[i + 1] + j;
        idx.push(p, q, p + 1);
        if (j < n - i - 1) idx.push(p + 1, q, q + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.material.side = THREE.DoubleSide;
    body.add(m);
  }
  patch([-0.44, 0.38], [-0.8, 0.05], [-0.03, -1.35], M.lapel, 0.012);
  patch([0.44, 0.38], [0.03, -1.35], [0.8, 0.05], M.lapel, 0.012);
  patch([-0.4, 0.37], [0, -1.22], [0.4, 0.37], M.shirt, 0.022);
  patch([-0.46, 0.4], [-0.1, 0.24], [-0.32, -0.08], M.collar, 0.03);
  patch([0.46, 0.4], [0.32, -0.08], [0.1, 0.24], M.collar, 0.03);
  for (const y of [-0.45, -0.85]) add(body, new THREE.SphereGeometry(0.035, 12, 8), M.button, [0, y, surfaceZ(0, y) + 0.04]);

  // Right arm (viewer's left): hidden inside the torso at rest, raised to wave on hover
  const shoulder = new THREE.Group();
  shoulder.position.set(-1.2, 0.02, 0.08);
  body.add(shoulder);
  const UPPER = 1.05, FORE = 0.95;
  add(shoulder, new THREE.CapsuleGeometry(0.25, UPPER - 0.25, 6, 16), M.blazer, [0, -UPPER / 2, 0]);
  const elbow = new THREE.Group();
  elbow.position.set(0, -UPPER, 0);
  shoulder.add(elbow);
  add(elbow, new THREE.CapsuleGeometry(0.21, FORE - 0.3, 6, 16), M.blazer, [0, -FORE / 2, 0]);
  add(elbow, new THREE.CylinderGeometry(0.18, 0.18, 0.1, 18), M.shirt, [0, -FORE + 0.06, 0]);
  const hand = new THREE.Group();
  hand.position.set(0, -FORE - 0.14, 0);
  hand.scale.setScalar(1.3);
  elbow.add(hand);
  add(hand, new THREE.SphereGeometry(0.2, 20, 16), M.skin, [0, -0.06, 0], [0.95, 1.2, 0.55]);
  capsuleBetween(hand, [0.12, 0.02, 0.04], [0.24, -0.12, 0.06], 0.06, M.skin); // thumb

  // Neck
  add(body, new THREE.CylinderGeometry(0.34, 0.38, 0.9, 24), M.skin, [0, 0.72, 0.02]);

  // ---------- Head ----------
  const neck = new THREE.Group();          // pivot at the top of the neck
  neck.position.set(0, 0.82, 0);
  avatar.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 0.85, 0.05);
  neck.add(head);

  const HS = [0.86, 1.05, 0.92];
  add(head, new THREE.SphereGeometry(1, 48, 40), M.skin, [0, 0, 0], HS);
  // Ears
  for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(0.17, 20, 16), M.skin, [s * 0.85, 0.02, 0.02], [0.45, 1, 0.7]);
  // Hair: a shell over the top that leaves the face open, with sideburns, plus a side-swept quiff
  const HAIR = [HS[0] * 1.035, HS[1] * 1.03, HS[2] * 1.035];
  add(head, new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.3), M.hair, [0, 0, 0], HAIR);
  // phi = PI/2 faces forward (+z); leave a wedge open for the face
  add(head, new THREE.SphereGeometry(1, 48, 24, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.56), M.hair, [0, 0, 0], HAIR);
  const quiff = add(head, new THREE.SphereGeometry(0.46, 32, 20), M.hair, [0.06, 0.74, 0.5], [1.45, 0.42, 0.9]);
  quiff.rotation.set(0.62, 0, -0.14);

  // Eyes, brows, nose, mouth
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = add(head, new THREE.SphereGeometry(0.085, 20, 16), M.eye, [s * 0.31, 0.12, 0.8], [1, 1, 0.55]);
    add(e, new THREE.SphereGeometry(0.025, 8, 8), M.white, [0.03, 0.035, 0.08]);
    eyes.push(e);
    capsuleBetween(head, [s * 0.2, 0.33, 0.86], [s * 0.44, 0.33, 0.77], 0.032, M.hair);
  }
  add(head, new THREE.SphereGeometry(0.12, 20, 16), M.skin, [0, -0.07, 0.92], [1, 0.95, 1]);
  const ARC = Math.PI * 0.62;
  const mouth = add(head, new THREE.TorusGeometry(0.15, 0.026, 8, 24, ARC), M.lip, [0, -0.3, 0.9]);
  mouth.rotation.z = -Math.PI / 2 - ARC / 2;

  // Mustache and goatee
  capsuleBetween(head, [-0.19, -0.27, 0.86], [-0.02, -0.22, 0.92], 0.045, M.beard);
  capsuleBetween(head, [0.19, -0.27, 0.86], [0.02, -0.22, 0.92], 0.045, M.beard);
  add(head, new THREE.SphereGeometry(0.2, 24, 16), M.beard, [0, -0.72, 0.6], [1.15, 0.9, 0.62]);
  capsuleBetween(head, [0, -0.5, 0.84], [0, -0.58, 0.8], 0.035, M.beard);

  // Glasses: rounded-rectangle frames with a red accent at the hinges, like the real pair
  const frameShape = (w, h, r) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return s;
  };
  const rim2 = frameShape(0.46, 0.29, 0.07);
  rim2.holes.push(frameShape(0.37, 0.2, 0.05));
  const rimGeo = new THREE.ExtrudeGeometry(rim2, { depth: 0.04, bevelEnabled: false, curveSegments: 8 });
  for (const s of [-1, 1]) {
    const lens = add(head, rimGeo, M.frame, [s * 0.31, 0.13, 0.93]);
    lens.rotation.y = s * 0.12;
    capsuleBetween(head, [s * 0.55, 0.15, 0.9], [s * 0.66, 0.15, 0.68], 0.022, M.accent);
    capsuleBetween(head, [s * 0.66, 0.15, 0.68], [s * 0.8, 0.13, 0.08], 0.02, M.frame);
  }
  capsuleBetween(head, [-0.09, 0.17, 0.97], [0.09, 0.17, 0.97], 0.02, M.frame);

  // ---------- Animation ----------
  const pointer = { x: 0, y: 0, active: false };
  // Wave: hover on mouse/trackpad, tap on touch screens
  let waveTarget = 0, wave = 0, tapTimer = 0;
  frame.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') setWave(1); });
  frame.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') setWave(0); });
  frame.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    setWave(1);
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => setWave(0), 2600);
  });
  function setWave(v) {
    waveTarget = v;
    if (reduced) {           // no animation: show the raised hand as a still pose
      wave = v; armPose(0); renderer.render(scene, camera);
    }
  }
  function armPose(t) {
    const k = wave * wave * (3 - 2 * wave);            // smoothstep
    shoulder.visible = k > 0.02;                        // tucked away at rest
    shoulder.rotation.z = -0.06 - k * 2.55;              // swing up and out
    shoulder.rotation.x = -k * 0.25;                    // bring it a little toward the camera
    elbow.rotation.z = -k * (0.62 + Math.sin(t * 9) * 0.34); // forearm waves at the elbow
    hand.rotation.z = -k * Math.sin(t * 9 + 0.6) * 0.25;
    avatar.position.x = k * 0.42;                       // keep the hand inside the frame
  }
  const look = { x: 0, y: 0 };
  if (finePointer && !reduced) {
    addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height * 0.35;
      pointer.x = Math.max(-1, Math.min(1, (e.clientX - cx) / (innerWidth * 0.5)));
      pointer.y = Math.max(-1, Math.min(1, (e.clientY - cy) / (innerHeight * 0.5)));
      pointer.active = true;
    }, { passive: true });
  }

  let nextBlink = 2.5, blinkT = -1;
  function pose(t, dt) {
    const tx = pointer.active ? pointer.x : Math.sin(t * 0.45) * 0.35;
    const ty = pointer.active ? pointer.y : Math.sin(t * 0.3) * 0.15;
    look.x += (tx - look.x) * Math.min(1, dt * 4);
    look.y += (ty - look.y) * Math.min(1, dt * 4);
    neck.rotation.y = look.x * 0.5;
    neck.rotation.x = look.y * 0.22;
    neck.rotation.z = -look.x * 0.05;
    body.rotation.y = look.x * 0.14;
    avatar.position.y = Math.sin(t * 1.6) * 0.015;
    wave += (waveTarget - wave) * Math.min(1, dt * 6);
    armPose(t);
    // Blink every few seconds
    if (t > nextBlink && blinkT < 0) blinkT = 0;
    if (blinkT >= 0) {
      blinkT += dt;
      const k = Math.min(1, blinkT / 0.14);
      const s = 1 - Math.sin(k * Math.PI) * 0.9;
      eyes.forEach(e => (e.scale.y = s));
      if (k >= 1) { blinkT = -1; nextBlink = t + 2.5 + Math.random() * 3; }
    }
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  let running = false, last = 0, t = 0, visible = true;
  function tick(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now; t += dt;
    pose(t, dt);
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }
  function setRunning(on) {
    if (reduced) return;
    if (on && !running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
    if (!on) running = false;
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; setRunning(visible && !document.hidden); }).observe(frame);
  document.addEventListener('visibilitychange', () => setRunning(visible && !document.hidden));

  resize();
  renderer.render(scene, camera);
  frame.classList.add('is-3d');
  frame.setAttribute('aria-label', '3D avatar of Anantharaj Shanmugam');
  setRunning(true);
})();
