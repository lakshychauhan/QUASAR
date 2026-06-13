/*
 * QUASAR 2026 — 3D Scene Engine
 * Full Three.js scene: torus knots, particle nebula, Tron grid,
 * orbiting neon lights, mouse parallax, scroll-driven camera dolly.
 */
(function () {
  'use strict';

  const canvas = document.getElementById('webgl-canvas');
  if (!canvas || !window.THREE) return;

  // ── RENDERER ──────────────────────────────────────────────
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.4;

  // ── SCENE ─────────────────────────────────────────────────
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x02020a, 0.026);

  // ── CAMERA ────────────────────────────────────────────────
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(0, 0, 9);

  // ── LIGHTING ──────────────────────────────────────────────
  scene.add(new THREE.AmbientLight(0x0a0a1a, 1.0));

  const cyanLight  = new THREE.PointLight(0x3dc8ff, 10, 35);
  const amberLight = new THREE.PointLight(0xff8c00,  8, 30);
  const purpleLight= new THREE.PointLight(0x9b30ff,  6, 25);
  scene.add(cyanLight, amberLight, purpleLight);

  // ── MAIN TORUS KNOT (cyan hero piece) ─────────────────────
  const tkGeo = new THREE.TorusKnotGeometry(1.9, 0.46, 220, 32, 2, 3);
  const tkMat = new THREE.MeshStandardMaterial({
    color: 0x04101e, emissive: 0x3dc8ff, emissiveIntensity: 0.35,
    metalness: 0.95, roughness: 0.08,
  });
  const tk = new THREE.Mesh(tkGeo, tkMat);
  tk.position.set(3.6, 0.2, -1.5);
  tk.scale.setScalar(0.82);
  scene.add(tk);

  // wireframe overlay
  const tkWire = new THREE.Mesh(tkGeo, new THREE.MeshBasicMaterial({ color: 0x3dc8ff, wireframe: true, transparent: true, opacity: 0.07 }));
  tkWire.position.copy(tk.position);
  tkWire.scale.copy(tk.scale);
  scene.add(tkWire);

  // ── SECONDARY TORUS KNOT (amber, left) ────────────────────
  const tk2Geo = new THREE.TorusKnotGeometry(1.1, 0.28, 140, 24, 3, 5);
  const tk2Mat = new THREE.MeshStandardMaterial({
    color: 0x1a0500, emissive: 0xff8c00, emissiveIntensity: 0.4,
    metalness: 0.9, roughness: 0.12,
  });
  const tk2 = new THREE.Mesh(tk2Geo, tk2Mat);
  tk2.position.set(-3.8, 1.0, -3.0);
  scene.add(tk2);

  // ── PARTICLE NEBULA ───────────────────────────────────────
  const N = 2500;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const palette = [
    new THREE.Color(0x3dc8ff),
    new THREE.Color(0xff8c00),
    new THREE.Color(0x9b30ff),
    new THREE.Color(0x00ff88),
  ];
  for (let i = 0; i < N; i++) {
    const phi   = Math.acos(2 * Math.random() - 1);
    const theta = Math.random() * Math.PI * 2;
    const r     = 6 + Math.random() * 20;
    pos[i*3]   = r * Math.sin(phi) * Math.cos(theta);
    pos[i*3+1] = r * Math.sin(phi) * Math.sin(theta) * 0.55;
    pos[i*3+2] = r * Math.cos(phi) - 6;
    const c = palette[Math.floor(Math.random() * palette.length)];
    col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute('color',    new THREE.BufferAttribute(col, 3));
  const pMat = new THREE.PointsMaterial({
    size: 0.065, vertexColors: true, transparent: true, opacity: 0.72,
    sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  scene.add(particles);

  // ── TRON GRID ─────────────────────────────────────────────
  const grid = new THREE.GridHelper(50, 50, 0x3dc8ff, 0x0d2a3a);
  grid.position.y = -4.5;
  grid.material.transparent = true;
  grid.material.opacity = 0.28;
  scene.add(grid);

  // ── FLOATING RINGS ────────────────────────────────────────
  const ringColors = [0x3dc8ff, 0xff8c00, 0x9b30ff, 0x00ff88];
  for (let i = 0; i < 5; i++) {
    const rg = new THREE.RingGeometry(0.7 + i*0.25, 0.82 + i*0.25, 64);
    const rm = new THREE.MeshBasicMaterial({
      color: ringColors[i % ringColors.length], transparent: true,
      opacity: 0.10 - i * 0.015, side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(rg, rm);
    ring.position.set((Math.random()-0.5)*10, (Math.random()-0.5)*5, -5 - i*1.8);
    ring.rotation.set(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI);
    scene.add(ring);
  }

  // ── STATE ─────────────────────────────────────────────────
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const scroll = { val: 0, target: 0 };

  window.addEventListener('mousemove', e => {
    mouse.tx = (e.clientX / window.innerWidth  - 0.5) * 2;
    mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });

  window.addEventListener('scroll', () => {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scroll.target = window.scrollY / max;
  }, { passive: true });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }, { passive: true });

  // ── VISIBILITY-AWARE ANIMATION LOOP ─────────────────────
  const clock = new THREE.Clock();
  let isCanvasVisible = true;
  let isTabVisible = true;
  let animFrameId = null;

  // Pause rendering when canvas is scrolled out of view
  const canvasObserver = new IntersectionObserver((entries) => {
    isCanvasVisible = entries[0].isIntersecting;
    if (isCanvasVisible && isTabVisible) startLoop();
    else stopLoop();
  }, { threshold: 0.01 });
  canvasObserver.observe(canvas);

  // Pause rendering when tab is hidden
  document.addEventListener('visibilitychange', () => {
    isTabVisible = !document.hidden;
    if (isCanvasVisible && isTabVisible) {
      clock.start(); // Reset clock to avoid large delta after tab switch
      startLoop();
    } else {
      stopLoop();
    }
  });

  function startLoop() {
    if (animFrameId) return; // Already running
    animate();
  }

  function stopLoop() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function animate() {
    animFrameId = requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    // Smooth tracking
    mouse.x  += (mouse.tx  - mouse.x)  * 0.05;
    mouse.y  += (mouse.ty  - mouse.y)  * 0.05;
    scroll.val += (scroll.target - scroll.val) * 0.055;

    // Camera: idle drift + mouse parallax + scroll dolly
    const targetX = Math.sin(t * 0.18) * 0.28 + mouse.x * 1.6;
    const targetY = Math.cos(t * 0.12) * 0.14 + mouse.y * -0.75;
    const targetZ = 9 - scroll.val * 5.0;
    camera.position.x += (targetX - camera.position.x) * 0.04;
    camera.position.y += (targetY - camera.position.y) * 0.04;
    camera.position.z += (targetZ - camera.position.z) * 0.04;
    camera.lookAt(0, 0, -2);

    // Orbiting lights
    cyanLight.position.set(Math.sin(t * 0.38) * 9, Math.sin(t * 0.24) * 4, Math.cos(t * 0.38) * 9);
    amberLight.position.set(Math.sin(t * 0.28 + Math.PI) * 8, Math.cos(t * 0.20) * 3, Math.cos(t * 0.28 + Math.PI) * 8);
    purpleLight.position.set(Math.sin(t * 0.20 + Math.PI/2) * 7, Math.sin(t * 0.32) * 5, Math.cos(t * 0.20 + Math.PI/2) * 7);

    // Torus rotations
    tk.rotation.x  = t * 0.22; tk.rotation.y  = t * 0.14;
    tkWire.rotation.copy(tk.rotation);
    tk2.rotation.x = -t * 0.18; tk2.rotation.z = t * 0.24;

    // Emissive pulse
    tkMat.emissiveIntensity = 0.28 + Math.sin(t * 1.9) * 0.13;
    tk2Mat.emissiveIntensity = 0.35 + Math.cos(t * 1.5) * 0.12;

    // Particles drift
    particles.rotation.y = t * 0.011;
    particles.rotation.x = t * 0.005;

    renderer.render(scene, camera);
  }

  // Kick off the first frame
  startLoop();
}());