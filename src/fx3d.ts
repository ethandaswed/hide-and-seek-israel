// Scènes 3D (Three.js) : terrain tactique sur l'accueil, confettis à la fin, éclat à la création.
// Chargé à part : si la 3D n'est pas disponible, le jeu fonctionne avec l'animation CSS.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer = canvas => {
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  return r;
};

// ---------- Accueil : la zone qui rétrécit, chasseurs et cachés, balayage radar ----------
function hero() {
  const box = document.querySelector<HTMLInputElement>('.scene'), canvas = document.createElement('canvas');
  const r = renderer(canvas), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 2, .1, 100);
  cam.position.set(0, 7.2, 9); cam.lookAt(0, -.3, 0);
  const world = new THREE.Group(); scene.add(world);
  const glow = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const flat = m => { m.rotation.x = -Math.PI / 2; world.add(m); return m; };

  const grid = new THREE.GridHelper(12, 24, 0x5a1012, 0x331014); world.add(grid);
  const ring = flat(new THREE.Mesh(new THREE.RingGeometry(3.86, 4, 72), glow(0xe10600)));
  const next = flat(new THREE.Mesh(new THREE.RingGeometry(2.77, 2.82, 72), glow(0xffffff, .4)));
  const sweep = flat(new THREE.Mesh(new THREE.CircleGeometry(3.86, 24, 0, Math.PI / 4), glow(0xe10600, .28)));
  // Bâtiments
  const edges = new THREE.LineBasicMaterial({ color: 0x6b6b7a, transparent: true, opacity: .55 });
  [[-2.2, -1.4, .9, 1.3], [-.9, -2.3, .7, .8], [1.8, -1.7, 1.1, 1], [2.4, .9, .7, 1.5], [-2.5, 1.3, 1, .6], [.4, 1.9, .8, .9], [.2, -.3, .6, 1.8]].forEach(([x, z, w, h]) => {
    const g = new THREE.BoxGeometry(w, h, w), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x15151c, transparent: true, opacity: .85 }));
    m.position.set(x, h / 2, z); m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), edges)); world.add(m);
  });
  // Joueurs
  const pawn = (color, i, n, speed) => {
    const p = new THREE.Mesh(new THREE.ConeGeometry(.17, .55, 12), new THREE.MeshBasicMaterial({ color }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(.3, 12, 12), glow(color, .35)); halo.position.y = .42; p.add(halo);
    p.userData = { a: i / n * Math.PI * 2, speed, k: i + 1 }; world.add(p); return p;
  };
  const pawns = [pawn(0xff2a1f, 0, 2, .34), pawn(0xff2a1f, 1, 2, .34), ...[0, 1, 2, 3].map(i => pawn(0x2a8cff, i, 4, -.19))];
  const dust = new THREE.BufferGeometry();
  dust.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 450 }, (_, i) => i % 3 == 1 ? Math.random() * 3.5 : (Math.random() - .5) * 11), 3));
  const points = new THREE.Points(dust, new THREE.PointsMaterial({ color: 0xff5a4f, size: .05, transparent: true, opacity: .8 })); world.add(points);

  const resize = () => { const w = box.clientWidth || 320, h = box.clientHeight || 200; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  let id = 0;
  const frame = ms => {
    const s = ms / 1000, z = 1 - (s % 8) / 8 * .28;
    ring.scale.set(z, z, 1); next.scale.set(z, z, 1); sweep.rotation.z = -s * 1.4;
    pawns.forEach(p => {
      const u = p.userData, a = u.a + s * u.speed, d = (u.speed > 0 ? 3.1 : 2.2 + Math.sin(s * .7 + u.k) * .7) * z;
      p.position.set(Math.cos(a) * d, .3 + Math.abs(Math.sin(s * 4 + u.k)) * .08, Math.sin(a) * d);
    });
    points.rotation.y = s * .03; world.rotation.y = Math.sin(s * .16) * .6;
    r.render(scene, cam);
    if (!calm) id = requestAnimationFrame(frame);
  };
  box.append(canvas); box.classList.add('has3d'); resize();
  addEventListener('resize', () => { resize(); if (calm) frame(3000); });
  // La scène ne tourne que si elle est visible (batterie)
  const set = on => { cancelAnimationFrame(id); if (on && !document.hidden) { resize(); id = requestAnimationFrame(calm ? () => frame(3000) : frame); } };
  window.scene3d = screen => set(screen === 'home');
  document.addEventListener('visibilitychange', () => set(document.getElementById('home').classList.contains('on')));
  set(document.getElementById('home').classList.contains('on'));
}

// ---------- Particules plein écran : confettis de victoire, pluie sombre de défaite, éclat ----------
function particles(kind) {
  if (calm) return;
  const canvas = document.createElement('canvas'); canvas.className = 'fx3d'; document.body.append(canvas);
  const r = renderer(canvas), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .1, 100);
  r.setSize(innerWidth, innerHeight, false); cam.position.z = 10;
  const colors = kind === 'lose' ? [0x6b0300, 0x444450, 0x2a2a33] : [0xe10600, 0xffffff, 0xffd400, 0x2a8cff];
  const geo = new THREE.PlaneGeometry(.16, .3), mats = colors.map(c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true }));
  const bits = Array.from({ length: kind === 'burst' ? 70 : 130 }, (_, i) => {
    const m = new THREE.Mesh(geo, mats[i % mats.length]), a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 7;
    if (kind === 'burst') m.userData.v = [Math.cos(a) * v, Math.sin(a) * v, (Math.random() - .3) * 6];
    else { m.position.set((Math.random() - .5) * 11, 7 + Math.random() * 9, (Math.random() - .5) * 5); m.userData.v = [(Math.random() - .5), -(2.5 + Math.random() * 3.5), 0]; }
    scene.add(m); return m;
  });
  const life = kind === 'burst' ? 1.2 : 4.5; let start, last;
  const frame = ms => {
    start ??= ms; const dt = Math.min(.05, (ms - (last ?? ms)) / 1000), s = (ms - start) / 1000; last = ms;
    bits.forEach((m, i) => { const v = m.userData.v; m.position.x += v[0] * dt; m.position.y += v[1] * dt; m.position.z += v[2] * dt; m.rotation.x += dt * (2 + i % 5); m.rotation.y += dt * 3; });
    mats.forEach(m => m.opacity = Math.min(1, (life - s) * 2));
    r.render(scene, cam);
    if (s < life) requestAnimationFrame(frame); else { r.dispose(); r.forceContextLoss(); canvas.remove(); }
  };
  requestAnimationFrame(frame);
}

try {
  hero();
  window.fx3d = { celebrate: won => particles(won ? 'win' : 'lose'), burst: () => particles('burst') };
} catch (e) { console.warn('3D indisponible', e); }
