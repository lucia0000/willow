import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { KINDS, geometry, makeCat, makeFlyer, makeFish, rng } from './models.js';

const $ = id => document.getElementById(id), canvas = $('view');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SIZES = [{ half: 8 }, { half: 22 }, { half: 48 }];
const LAND = [8, 12, 16, 22, 30, 38, 48]; // your own garden (size 0) grows through these
const NEAR = 30; // beyond this distance, simpler versions of the models are used

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, .5, 400);
const hemi = new THREE.HemisphereLight('#EAF3FF', '#A9B383', 1.7), sun = new THREE.DirectionalLight('#FFF0D2', 2.7);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .035;
scene.add(hemi, sun, sun.target);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: .08, minPolarAngle: .2, maxPolarAngle: 1.4, minDistance: 6, screenSpacePanning: false });

// ---------- materials ----------
const time = { value: 0 };
function windy(amount) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 });
  m.onBeforeCompile = s => {
    s.uniforms.uT = time;
    s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float ph = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .5;
      float am = ${amount.toFixed(3)} * position.y * .022;
      transformed.x += sin(uT * 1.3 + ph + position.y) * am; transformed.z += cos(uT * 1.05 + ph) * am * .7;
      #endif`);
  };
  m.customProgramCacheKey = () => 'wind' + amount;
  return m;
}
const mats = {
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .1, transparent: true, opacity: .3, depthWrite: false }),
  water: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .18, transparent: true, opacity: .86 }),
  glow: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#FFC861', emissiveIntensity: .15 }),
};
const windMats = {};
const matFor = (k, layer) => layer === 'solid' ? (windMats[KINDS[k].sway] ??= windy(KINDS[k].sway)) : mats[layer];

// ---------- the garden is plain data: [kind, x, z, turn, scale] ----------
let items = [], size = 0, selected = null, picked = null, undo = [], dirty = true;
const batches = [], geos = {};
for (const k in KINDS) for (const layer of ['solid', 'glass', 'water', 'glow']) if (KINDS[k][layer]) for (const far of [0, 1]) batches.push({ k, layer, far, mesh: null, cap: 0 });
const geoOf = (k, l, far) => geos[k + l + far] ??= geometry(k, l, far ? .4 : 1);

// Hedges and fences join up with their neighbours by themselves.
const JOIN = ['hedge', 'box', 'fence'], SIDES = [[1, 0, 0], [0, -1, Math.PI / 2], [-1, 0, Math.PI], [0, 1, -Math.PI / 2]];
const cell = (x, z) => Math.round(x) + ',' + Math.round(z);
let drawn = [];
function rebuild() {
  const at = {}; for (const i of items) if (JOIN.includes(i.k)) at[cell(i.x, i.z)] = i.k;
  drawn = items.slice();
  for (const i of items) if (JOIN.includes(i.k)) for (const [dx, dz, t] of SIDES) if (at[cell(i.x + dx, i.z + dz)] === i.k) drawn.push({ k: i.k + 'Arm', x: i.x, z: i.z, t, s: 1 });
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
const lastCam = new THREE.Vector3(1e9), lastShadow = new THREE.Vector3(1e9);
function refresh() {
  const groups = {};
  for (const it of drawn) {
    const far = Math.hypot(it.x - camera.position.x, camera.position.y, it.z - camera.position.z) > NEAR + (SIZES[size].half <= 22 ? 16 : 0) ? 1 : 0;
    (groups[it.k + far] ??= []).push(it);
  }
  for (const b of batches) {
    const list = groups[b.k + b.far] || [];
    if (list.length > b.cap) {
      if (b.mesh) { scene.remove(b.mesh); b.mesh.dispose(); }
      b.cap = Math.ceil(list.length * 1.3) + 8;
      b.mesh = new THREE.InstancedMesh(geoOf(b.k, b.layer, b.far), matFor(b.k, b.layer), b.cap);
      b.mesh.frustumCulled = false; b.mesh.castShadow = b.layer === 'solid'; b.mesh.receiveShadow = b.layer !== 'glass';
      scene.add(b.mesh);
    }
    if (!b.mesh) continue;
    b.mesh.count = list.length; b.mesh.visible = list.length > 0;
    list.forEach((it, i) => b.mesh.setMatrixAt(i, M.compose(P.set(it.x, 0, it.z), Q.setFromAxisAngle(UP, it.t), S.setScalar(it.s))));
    b.mesh.instanceMatrix.needsUpdate = true;
  }
  lastCam.copy(camera.position);
}
function placeSun(force) {
  if (!force && lastShadow.distanceTo(controls.target) < 5) return;
  lastShadow.copy(controls.target);
  const r = Math.min(SIZES[size].half * 1.35, 26), c = sun.shadow.camera;
  sun.target.position.copy(controls.target); sun.position.copy(controls.target).add(P.set(-16, 26, 13));
  Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 80 }); c.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true;
}

// ---------- land ----------
let land = new THREE.Group(); scene.add(land);
function rounded(h, r) { const s = new THREE.Shape(); s.moveTo(-h + r, -h).lineTo(h - r, -h).quadraticCurveTo(h, -h, h, -h + r).lineTo(h, h - r).quadraticCurveTo(h, h, h - r, h).lineTo(-h + r, h).quadraticCurveTo(-h, h, -h, h - r).lineTo(-h, -h + r).quadraticCurveTo(-h, -h, -h + r, -h); return s; }
function slab(half, depth, bevel, color, top) {
  const g = new THREE.ExtrudeGeometry(rounded(half - bevel, Math.min(half * .28, 2.6)), { depth: depth - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 14 });
  g.rotateX(Math.PI / 2).translate(0, top - bevel, 0);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: .95 })); m.receiveShadow = true; return m;
}
function makeLand() {
  land.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); land.clear();
  const h = SIZES[size].half, d = 1.5 + h * .03, grass = slab(h, .55, .22, '#8DBB62', 0);
  grass.material.onBeforeCompile = s => { // neat mowing stripes
    s.vertexShader = 'varying float vX;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvX = position.x;');
    s.fragmentShader = 'varying float vX;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.93, 1.06, step(.5, fract((vX + .5) * .25)));');
  };
  land.add(grass, slab(h - .12, d, .3, '#A9764F', -.38), slab(h - .7, d * .8, .4, '#87593C', -d * .8));
  grid.scale.set(h * 2 - 1, 1, h * 2 - 1); if (grid.userData.n !== h) { grid.geometry.dispose(); grid.geometry = new THREE.GridHelper(1, h * 2 - 1).geometry; grid.userData.n = h; }
}
const grid = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: .4 })); grid.position.y = .07; grid.visible = false; scene.add(grid);

// ---------- ready-made layouts, all symmetrical ----------
const mk = (k, x, z, t = 0, s = 1) => ({ k, x, z, t, s }), Q90 = Math.PI / 2;
function plan() {
  const ground = new Map(), edge = new Map(); let things = [];
  const g = (k, x, z) => { ground.set(cell(x, z), [k, x, z]); edge.delete(cell(x, z)); }, e = (k, x, z) => { if (!ground.has(cell(x, z))) edge.set(cell(x, z), [k, x, z]); };
  const put = (...a) => things.push(mk(...a));
  return { g, e, put, clear(r) { for (const m of [ground, edge]) for (const [c, v] of m) if (Math.hypot(v[1], v[2]) <= r) m.delete(c); things = things.filter(i => Math.hypot(i.x, i.z) > r); },
    done: () => [...[...ground.values(), ...edge.values()].map(v => mk(...v)), ...things] };
}
const each = (n, f) => { for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) f(i, j, Math.max(Math.abs(i), Math.abs(j)), Math.hypot(i, j)); };
const ROOMS = {
  roses(p, g, e, put) { each(7, (i, j, m) => { if (!i || !j || m === 7 || m === 3) g('gravel', i, j); else if (m <= 2) g(m === 2 ? 'bedLavender' : 'slab', i, j); else g(['bedPink', 'bedDaisy', 'bedRose'][m - 4], i, j); }); put('spiral', 0, 0, 0, 1.5); for (const x of [-7, 7]) for (const z of [-7, 7]) put('topiary', x, z); return 'box'; },
  kitchen(p, g, e, put) { each(7, (i, j) => { if (j >= -2) { const a = Math.abs(i); g(j >= 0 && j % 2 === 0 && a > 1 && a < 7 ? ['bedCabbage', 'bedOrange', 'bedCabbage', 'bedLavender'][j / 2] : 'gravel', i, j); } else if (j === -7) g('bedYellow', i, j); else if (!i && j > -4) g('gravel', i, j); }); put('greenhouse', 0, -4.6, 0, 1.15); for (const s of [-1, 1]) { put('apple', s * 5, -4.6, s, .95); put('urn', s * 2.2, -3); } return 'fence'; },
  water(p, g, e, put) { each(8, (i, j, m, d) => { if ((d >= 4.6 && d < 5.8) || ((!i || !j) && d >= 4.6)) g('slab', i, j); }); put('pond', 0, 0, 0, 2.2); for (const x of [-6.6, 6.6]) { put('willow', x, -6.6, x, 1); put('birch', x, 6.6, x, 1); } for (const x of [-1, 1]) for (const z of [-1, 1]) { put('hydrangea', x * 6.6, z * 2.4, x); put('hydrangea', x * 2.4, z * 6.6, z); } put('bench', 2, -6.3); put('bench', -2, -6.3); return null; },
  orchard(p, g, e, put) { each(7, (i, j, m) => { if (!i || !j) g('gravel', i, j); if (m <= 1) g('cobble', i, j); }); let n = 0; for (const x of [-6, -2.6, 2.6, 6]) for (const z of [-6, -2.6, 2.6, 6]) { put(Math.abs(x) === Math.abs(z) ? 'apple' : 'cherry', x, z, n++, .95); } put('table', 0, 0); return 'box'; },
  gazebo(p, g, e, put) { each(7, (i, j, m, d) => { if (!i || !j || d <= 3.3) g(d <= 3.3 ? 'checker' : 'slab', i, j); else if (d < 4.6) g('bedLavender', i, j); else if (d < 5.7) g('bedDaisy', i, j); }); put('gazebo', 0, 0); for (const x of [-6.5, 6.5]) for (const z of [-6.5, 6.5]) put('cherry', x, z, x); return 'box'; },
};
function room(p, name, cx, cz, h) {
  const g = (k, i, j) => p.g(k, cx + i, cz + j), e = (k, i, j) => p.e(k, cx + i, cz + j), put = (k, i, j, t, s) => p.put(k, cx + i, cz + j, t, s);
  const edge = ROOMS[name](p, g, e, put);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(cx + dx * 9) < h - 2 && Math.abs(cz + dz * 9) < h - 2) for (const n of [8, 9]) g(name === 'water' || name === 'gazebo' ? 'slab' : 'gravel', dx * n, dz * n);
  if (edge) each(8, (i, j, m) => { if (m === 8) e(edge, i, j); });
}
function formal(n) {
  const h = SIZES[n].half, p = plan(), { g, e, put } = p, out = h - 1;
  if (n === 0) {
    each(7, (i, j, m, d) => { if (d <= 2.3) g('checker', i, j); else if ((!i && j > -7) || (!j && m < 7)) g('slab', i, j); });
    for (const s of [-1, 1]) { each(2, (i, j, m) => { if (m === 2) e('box', s * 4 + i, 4 + j); else if (m === 1) g(s < 0 ? 'bedPink' : 'bedYellow', s * 4 + i, 4 + j); }); put('spiral', s * 4, 4); put('bench', s * 4.2, 1.05, Math.PI); put('cherry', s * 1.9, -5.6, s, .85); put('lamp', s, 3.4); put('topiary', s * 1.4, 6.1); }
    for (let i = 2; i < 7; i++) { g('gravel', i, -3); g('bedCabbage', i, -2); g('bedLavender', i, -1); } put('greenhouse', 4.6, -4.9);
    put('pond', -4.3, -3, 0, .95); put('willow', -5.3, -5.5, 0, .85); put('hydrangea', -6.2, -1); put('hydrangea', -2.2, -1.1);
    each(7, (i, j, m) => { if (m === 7 && !(j === 7 && Math.abs(i) < 1)) e('fence', i, j); }); put('arch', 0, 7, 0, .75); put('fountain', 0, 0);
    return p.done();
  }
  const lines = n === 1 ? [0] : [-44, -22, 0, 22, 44], mids = n === 1 ? [-11, 11] : [-33, -11, 11, 33], names = ['water', 'kitchen', 'roses', 'orchard', 'gazebo'];
  for (const l of lines) for (let t = -out; t <= out; t++) for (const w of [-1, 0, 1]) { g(w ? 'brick' : 'slab', l + w, t); g(w ? 'brick' : 'slab', t, l + w); }
  mids.forEach((x, i) => mids.forEach((z, j) => { const inner = Math.abs(x) === 11 && Math.abs(z) === 11; room(p, inner ? (z < 0 ? (x < 0 ? 'water' : 'kitchen') : x < 0 ? 'roses' : 'orchard') : names[(i * 2 + j + 4) % 5], x, z, h); }));
  const free = t => lines.every(l => Math.abs(t - l) > 3.5);
  for (const l of lines) for (let t = -out + 3; t <= out - 3; t++) if (free(t)) { const c = Math.abs(t) % 4; for (const s of [-2.1, 2.1]) if (Math.abs(l + s) < out - .5) { if (c === 1) { put('cypress', l + s, t, 0, .9); put('cypress', t, l + s, 0, .9); } else if (c === 3 && s > 0 === t % 8 > 0) { put('lamp', l + s, t); put('lamp', t, l + s); } } }
  p.clear(6.4);
  each(6, (i, j, m, d) => { if (d <= 5.2) g(d <= 3.2 ? 'cobble' : 'checker', i, j); else if (d <= 6.4) g('brick', i, j); });
  put('fountain', 0, 0, 0, 2); for (const x of [-1, 1]) for (const z of [-1, 1]) { put('bench', x * 3.4, z * 3.4, Math.atan2(-x, -z)); put('urn', x * 1.9, z * 4.6); put('urn', x * 4.6, z * 1.9); }
  each(out, (i, j, m) => { if (m === out) e('hedge', i, j); });
  for (const l of lines) for (const s of [-out, out]) { put('arch', l, s, 0, 1.75); put('arch', s, l, Q90, 1.75); }
  return p.done();
}

// ---------- animals ----------
const cat = makeCat(); cat.position.set(1.3, 0, 5.2); cat.rotation.y = .5; cat.scale.setScalar(1.35); scene.add(cat);
let hop = 0;
const flyers = ['butterfly', 'butterfly', 'butterfly', 'butterfly', 'butterfly', 'bee', 'bee', 'bee', 'bee', 'bird', 'bird'].map((kind, i) => { const o = makeFlyer(kind); scene.add(o); return { o, kind, i, home: [0, 0] }; });
function homes() { const b = items.filter(i => i.k.startsWith('bed') || KINDS[i.k].tab === 'Flowers').sort((a, c) => Math.hypot(a.x, a.z) - Math.hypot(c.x, c.z)).slice(0, 160); flyers.forEach((f, i) => { const at = b[Math.floor(i * b.length / flyers.length)]; f.home = at ? [at.x, at.z] : [i - 5, 2]; }); }
const fish = [0, 1, 2, 3].map(() => { const f = makeFish(); scene.add(f); return f; });
const ring = new THREE.Mesh(new THREE.RingGeometry(.94, 1.06, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1F3A2A', depthTest: false, transparent: true })); ring.renderOrder = 9; ring.visible = false; scene.add(ring);
function animate(t) {
  const { head, tail } = cat.userData;
  tail.rotation.z = Math.sin(t * 1.6) * .5; head.rotation.y = Math.sin(t * .5) * .5; head.rotation.x = Math.sin(t * .37) * .08; cat.scale.y = 1.35 * (1 + Math.sin(t * 2) * .012);
  hop = Math.max(0, hop - .03); cat.position.y = Math.sin(hop * Math.PI) * .6;
  if (walking) { const dx = walking.x - cat.position.x, dz = walking.z - cat.position.z, d = Math.hypot(dx, dz); if (d > 14) { cat.position.x = walking.x + Math.sin(walking.yaw) * 3; cat.position.z = walking.z + Math.cos(walking.yaw) * 3; } else if (d > 2.4) { cat.position.x += dx / d * .055; cat.position.z += dz / d * .055; cat.position.y = Math.abs(Math.sin(t * 9)) * .13; cat.rotation.y = Math.atan2(dx, dz); } }
  for (const f of flyers) {
    const { o, kind, i, home } = f, bird = kind === 'bird', v = bird ? .28 : kind === 'bee' ? 1 : .55, r = bird ? 6 + i * .2 : 1.1, a = t * v + i * 2.1;
    const at = q => [bird ? Math.cos(q) * r : home[0] + Math.sin(q) * r + Math.sin(q * 2.3) * .4, (bird ? 5.6 : .95) + Math.sin(q * 2.7) * (bird ? .4 : .28), bird ? Math.sin(q) * r : home[1] + Math.cos(q * 1.3) * r];
    o.position.set(...at(a)); o.lookAt(...at(a + .06));
    const w = Math.sin(t * (bird ? 9 : kind === 'bee' ? 60 : 13) + i) * (bird ? .55 : .95); o.userData.wings[0].rotation.z = -w; o.userData.wings[1].rotation.z = w;
  }
  const pond = items.find(i => i.k === 'pond');
  fish.forEach((f, i) => { f.visible = !!pond; if (!pond) return; const a = t * (.35 + i * .06) + i * 1.6, r = .5 + i * .17; f.position.set(pond.x + Math.cos(a) * r * 1.3 * pond.s, .075, pond.z + Math.sin(a) * r * pond.s); f.rotation.y = -Math.atan2(Math.cos(a) * r, -Math.sin(a) * r * 1.3) + Math.PI / 2 + Math.sin(t * 6 + i) * .12; });
}

// ---------- saving, undo, and the buttons ----------
const KEY = 'willow-garden-sample-2-', OLD = 'willow-garden-sample-1';
const copy = () => Object.assign(items.map(i => ({ ...i })), { half: SIZES[size].half });
function save() { if (!testing) try { localStorage.setItem(KEY + size, JSON.stringify(items.map(i => [i.k, +i.x.toFixed(2), +i.z.toFixed(2), +i.t.toFixed(2), +i.s.toFixed(2)]))); if (size === 0) localStorage.setItem(KEY + 'land', SIZES[0].half); localStorage.setItem(KEY + 'at-' + size, Date.now()); } catch { /* the garden still works without saving */ } }
// ---------- growing: enough plants open a new ring of land ----------
const isPlant = i => i.k !== 'tuft' && ['Trees', 'Flowers', 'Beds'].includes(KINDS[i.k].tab);
const needed = h => Math.ceil((2 * h - 1) ** 2 * .2); // a sample rule: about a fifth of the land planted
const nextLand = () => size === 0 ? LAND.find(l => l > SIZES[0].half) : undefined;
/** Moves the outer fence or hedge to the new border, with its gates, and lengthens the paths to reach it. */
function moveBorder(list, from, to) {
  const a = from - 1, b = to - 1, on = i => Math.max(Math.abs(i.x), Math.abs(i.z)) === a, wall = list.filter(i => on(i) && KINDS[i.k].paint === 'edge');
  if (wall.length < a * 4) return list; // no full border to move
  const gates = list.filter(i => on(i) && i.k === 'arch'), out = list.filter(i => !wall.includes(i) && !gates.includes(i)), open = new Set();
  for (const g of gates) {
    const side = Math.abs(g.z) === a, s = Math.sign(side ? g.z : g.x), at = n => side ? [g.x, s * n] : [s * n, g.z], ground = (x, z) => list.find(i => i.x === x && i.z === z && KINDS[i.k].paint === 'ground'), path = ground(...at(a)) || ground(...at(a - 1));
    for (let n = a + 1; n <= b; n++) if (path) out.push(mk(path.k, ...at(n)));
    const [x, z] = at(b); out.push({ ...g, x, z }); const w = Math.max(0, Math.round(g.s - .5)); for (let n = -w; n <= w; n++) open.add(side ? cell(x + n, z) : cell(x, z + n));
  }
  each(b, (x, z, m) => { if (m === b && !open.has(cell(x, z))) out.push(mk(wall[0].k, x, z)); });
  return out;
}
function setLand(h) { SIZES[0].half = h; makeLand(); view(); }
$('grow').onclick = () => {
  const to = nextLand(); if (!to || testing || walking) return;
  remember(); select(null); pick(null); items = moveBorder(items, SIZES[0].half, to); setLand(to); changed(); save(); say('New land is open. Everything you planted is still here.');
};
function progress() {
  const plants = items.filter(isPlant).length, to = nextLand(), left = to ? needed(SIZES[0].half) - plants : 0, ready = !!to && left <= 0;
  $('count').textContent = `${plants.toLocaleString('en')} plants` + (size || testing ? '' : !to ? '. Your garden is at its biggest here.' : ready ? '. New land is ready.' : `. ${left} more to open new land.`);
  $('grow').hidden = !ready || !!testing || !!walking;
}
function load(key = KEY + size) { try { const d = JSON.parse(localStorage.getItem(key)); if (Array.isArray(d)) return d.filter(i => KINDS[i[0]]).map(i => mk(...i)); } catch { /* start fresh */ } return null; }
const say = t => { $('hint').textContent = t; };
function changed() { rebuild(); homes(); dirty = true; placeSun(true); progress(); $('undo').disabled = !undo.length; }
function remember() { undo.push(copy()); if (undo.length > 40) undo.shift(); }
function select(it) { selected = it; $('tools').hidden = !it; ring.visible = !!it; if (it) { pick(null); say(`${KINDS[it.k].name}: drag it to move it.`); } else say(HELP); }
const HELP = 'Drag to turn, pinch to zoom. Pick something below to add it.';
function pick(k) {
  picked = k; const paint = k === 'clear' || KINDS[k]?.paint;
  for (const b of $('tray').children) b.setAttribute('aria-pressed', b.dataset.k === k);
  grid.visible = !!k; controls.touches.ONE = paint ? -1 : THREE.TOUCH.ROTATE; controls.touches.TWO = paint ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN; controls.mouseButtons.LEFT = paint ? -1 : THREE.MOUSE.ROTATE;
  if (!k) return; if (selected) select(null), pick(k);
  say(k === 'clear' ? 'Drag over things to clear them. Use two fingers to turn.' : paint ? `Drag to draw: ${KINDS[k].name}. Use two fingers to turn.` : `Tap where you want it: ${KINDS[k].name}.`);
}
function view() { const h = SIZES[size].half, narrow = Math.max(1, 1.25 / camera.aspect); controls.target.set(0, .3, 0); controls.maxDistance = h * 7 * narrow; camera.position.set(.3, .72, 1).normalize().multiplyScalar(h * (h > 12 ? 3.9 : 4.7) * Math.min(narrow, 2.1)); controls.update(); }
function open(n, keep) {
  size = n; select(null); pick(null); undo = [];
  if (n === 0) { let h = keep?.half; try { h ??= +localStorage.getItem(KEY + 'land'); } catch { /* start small */ } SIZES[0].half = LAND.includes(h) ? h : 8; }
  items = keep || load() || formal(n);
  for (const b of document.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed', +b.dataset.size === n);
  makeLand(); view(); refresh(); changed();
}
$('undo').onclick = () => { if (!undo.length) return; items = undo.pop(); select(null); if (size === 0 && items.half !== SIZES[0].half) setLand(items.half); changed(); save(); };
$('turn').onclick = () => { remember(); selected.t += KINDS[selected.k].turns ? Q90 : Math.PI / 4; changed(); save(); };
$('remove').onclick = () => { remember(); items = items.filter(i => i !== selected); select(null); changed(); save(); };
$('done').onclick = () => select(null);
for (const b of document.querySelectorAll('[data-size]')) b.onclick = () => open(+b.dataset.size);
let evening = false;
function light() {
  document.body.classList.toggle('eve', evening); $('light').textContent = evening ? 'Day' : 'Evening'; $('light').setAttribute('aria-pressed', evening);
  hemi.color.set(evening ? '#C3CEFA' : '#EAF3FF'); hemi.groundColor.set(evening ? '#76789A' : '#A9B383'); hemi.intensity = evening ? 1.75 : 1.7;
  sun.color.set(evening ? '#FFC49A' : '#FFF0D2'); sun.intensity = evening ? 1.35 : 2.7; mats.glow.emissiveIntensity = evening ? 2.6 : .15;
}
$('light').onclick = () => { evening = !evening; light(); };

// ---------- touching the garden ----------
const ray = new THREE.Raycaster(), ground = new THREE.Plane(UP, 0), hit = new THREE.Vector3(), ball = new THREE.Sphere(), mouse = new THREE.Vector2();
function aim(e) { const r = canvas.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(mouse, camera); return ray.ray.intersectPlane(ground, hit); }
const inside = p => { const h = SIZES[size].half - .45; return Math.abs(p.x) < h && Math.abs(p.z) < h; };
function under(e) {
  aim(e); let best = null, d = 1e9;
  for (const it of items) { const k = KINDS[it.k]; if (k.hidden || k.paint) continue; // drawn things are changed by drawing
 
    for (const y of k.h > 1.2 ? [.08, .3, .7] : [.4]) { // trunk, middle and top of tall things
      ball.center.set(it.x, k.h * it.s * y, it.z); ball.radius = Math.max(.4, Math.min(k.r, k.h * .5 + .3) * it.s * (y < .5 && k.h > 2.5 ? .5 : 1));
      const p = ray.ray.intersectSphere(ball, P); if (p) { const q = p.distanceTo(camera.position); if (q < d) { d = q; best = it; } }
    }
  }
  return best;
}
// Drawing paving, beds, hedges and fences one square at a time.
let stroke = null; const half = v => Math.round(v * 2) / 2;
function draw(e) {
  if (!aim(e)) return; const x1 = Math.round(hit.x), z1 = Math.round(hit.z), [x0, z0] = stroke.at || [x1, z1], n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0), 1); stroke.at = [x1, z1];
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + (x1 - x0) * i / n), z = Math.round(z0 + (z1 - z0) * i / n), c = cell(x, z); if (!inside({ x, z }) || stroke.seen.has(c)) continue; stroke.seen.add(c);
    const here = o => Math.abs(o.x - x) <= .5 && Math.abs(o.z - z) <= .5, layer = KINDS[picked]?.paint;
    items = items.filter(o => !(here(o) && (picked === 'clear' || KINDS[o.k].paint === layer || (layer === 'ground' && KINDS[o.k].paint === 'edge') || (layer === 'ground' && o.k === 'tuft'))));
    if (picked !== 'clear') items.push(mk(picked, x, z)); rebuild(); dirty = true; renderer.shadowMap.needsUpdate = true;
  }
}
let down = null, moving = null; const fingers = new Set();
canvas.addEventListener('pointerdown', e => {
  fingers.add(e.pointerId); if (testing) return;
  if (walking) { walking.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
  if (stroke && fingers.size > 1) { items = stroke.before; stroke = null; changed(); down = null; return; } // a second finger means turning, not drawing
  if (picked && (picked === 'clear' || KINDS[picked].paint)) { if (fingers.size === 1 && e.button === 0) { stroke = { before: copy(), seen: new Set() }; draw(e); } return; }
  down = fingers.size === 1 ? { x: e.clientX, y: e.clientY } : null;
  if (selected && fingers.size === 1 && under(e) === selected && aim(e)) { moving = { dx: selected.x - hit.x, dz: selected.z - hit.z, before: copy(), went: false }; controls.enabled = false; }
}, true);
addEventListener('pointermove', e => { if (stroke) { draw(e); return; } const L = walking?.look; if (L && L.id === e.pointerId) { walking.yaw += (e.clientX - L.x) * .0042; walking.pitch = THREE.MathUtils.clamp(walking.pitch + (e.clientY - L.y) * .0032, -.8, .6); L.x = e.clientX; L.y = e.clientY; return; } if (moving && aim(e)) { const x = half(hit.x + moving.dx), z = half(hit.z + moving.dz); if (inside({ x, z })) { if (x !== selected.x || z !== selected.z) { selected.x = x; selected.z = z; moving.went = true; dirty = true; } } } });
function up(e) {
  fingers.delete(e.pointerId);
  if (walking) { if (walking.look?.id === e.pointerId) walking.look = null; return; }
  if (stroke) { undo.push(stroke.before); stroke = null; changed(); save(); return; }
  if (moving) { if (moving.went) { undo.push(moving.before); changed(); save(); } moving = null; down = null; if (!testing) controls.enabled = true; return; }
  if (!down || testing || e.type === 'pointercancel' || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) { down = null; return; }
  down = null;
  if (picked) { if (aim(e) && inside(hit)) { remember(); const it = mk(picked, half(hit.x), half(hit.z), KINDS[picked].turns ? 0 : Math.random() * 6.28, 1); items.push(it); changed(); save(); say(`${KINDS[picked].name} placed. Tap again for another, or tap it in the tray to stop.`); } else say('Tap somewhere on the grass.'); return; }
  aim(e); ball.center.copy(cat.position).setY(.35); ball.radius = .45; if (ray.ray.intersectsSphere(ball)) { hop = 1; return; }
  select(under(e));
}
addEventListener('pointerup', up); addEventListener('pointercancel', up);

// ---------- pictures for the tray ----------
const shelves = {}, choose = k => { pick(picked === k ? null : k); if (!picked) say(HELP); };
const textButton = (label, f, k) => { const b = document.createElement('button'); b.className = 'text'; b.textContent = label; if (k) b.dataset.k = k; b.onclick = f; return b; };
const layout = make => () => { remember(); select(null); items = make(); changed(); save(); say('New layout. Undo brings the last one back.'); };
function shelf(n) {
  if (picked) { pick(null); say(HELP); }
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.textContent === n);
  let list = shelves[n];
  if (n === 'Layouts') { list = [textButton('Formal garden', layout(() => size ? formal(size) : LAND.reduce((l, h, i) => i && h <= SIZES[0].half ? moveBorder(l, LAND[i - 1], h) : l, formal(0)))), textButton('Empty lawn', layout(() => []))]; if (size === 0 && load(OLD)) list.push(textButton('My first garden', layout(() => load(OLD)))); }
  else if (n === 'Paving' || n === 'Beds' || n === 'Edges') list = [textButton('Clear', () => choose('clear'), 'clear'), ...list];
  $('tray').replaceChildren(...list); $('tray').scrollLeft = 0; for (const b of list) if (b.dataset.k) b.setAttribute('aria-pressed', false);
}
function tray() {
  const cam = new THREE.PerspectiveCamera(26, 1, .1, 60), sc = new THREE.Scene(), l = new THREE.DirectionalLight('#FFF0D2', 2.6), c2 = document.createElement('canvas'); c2.width = c2.height = 160;
  l.position.set(-3, 6, 5); sc.add(new THREE.HemisphereLight('#fff', '#A9B383', 2), l);
  renderer.setPixelRatio(1); renderer.setSize(160, 160, false);
  for (const k in KINDS) {
    const K = KINDS[k]; if (K.hidden) continue;
    const g = new THREE.Group(); for (const L of ['solid', 'glass', 'water', 'glow']) if (K[L]) g.add(new THREE.Mesh(geoOf(k, L, 0), L === 'solid' ? matFor(k, L) : mats[L]));
    sc.add(g); const r = Math.max(K.h * .56, K.r); cam.position.set(1.6, 1.5, 3).normalize().multiplyScalar(r * 5.2).add(P.set(0, K.h * .48, 0)); cam.lookAt(0, K.h * .48, 0);
    renderer.render(sc, cam); const x = c2.getContext('2d'); x.clearRect(0, 0, 160, 160); x.drawImage(canvas, 0, 0, 160, 160); sc.remove(g);
    const b = document.createElement('button'), im = new Image(); im.alt = ''; im.src = c2.toDataURL(); b.dataset.k = k; b.append(im, K.name); (shelves[K.tab] ??= []).push(b); b.onclick = () => choose(k);
  }
  for (const n of ['Paving', 'Beds', 'Edges', 'Trees', 'Flowers', 'Places', 'Layouts']) { const b = document.createElement('button'); b.textContent = n; b.setAttribute('role', 'tab'); b.onclick = () => shelf(n); $('tabs').append(b); }
  shelf('Paving');
}

// ---------- speed test ----------
let testing = null;
const panels = () => [$('tray'), $('tabs'), $('walk'), document.querySelector('.seg')];
const SECONDS = 7, WARM = 1.5;
$('test').onclick = () => {
  if (testing) return;
  const mine = copy(); select(null); pick(null);
  testing = { stage: -1, out: [], mine, from: size }; controls.enabled = false; $('test').disabled = true; for (const e of panels()) e.hidden = true; next();
};
function next() {
  const T = testing; T.stage++;
  if (T.stage === 3) { finish(); return; }
  size = T.stage; if (size === 0) SIZES[0].half = 8; items = formal(T.stage); select(null); makeLand(); view(); refresh(); changed(); T.start = 0; T.frames = [];
  say(`Testing the ${['small', 'bigger', 'huge'][T.stage]} garden. Keep this page open and don't touch it.`);
}
function finish() {
  const T = testing, names = ['Small', 'Bigger', 'Huge']; testing = null; controls.enabled = true; $('test').disabled = false; for (const e of panels()) e.hidden = false;
  const word = f => f >= 50 ? 'Smooth' : f >= 28 ? 'Usable' : 'Slow';
  $('rows').replaceChildren(...T.out.map((r, i) => { const d = document.createElement('div'), b = document.createElement('b'), n = document.createElement('b'), s = document.createElement('span'); d.className = 'res'; b.textContent = names[i]; n.textContent = word(r.fps); s.textContent = `${r.things.toLocaleString('en')} things. ${Math.round(r.fps)} pictures a second, ${Math.round(r.low)} in the slowest moments.`; d.append(b, n, s); return d; }));
  const ok = T.out.map(r => word(r.fps));
  const capped = T.out.every(r => r.fps > 27 && r.fps < 34); // a power limit gives about 30 whatever the size
  $('verdict').textContent = capped ? 'Something is holding every garden at about 30, so this result does not tell us the real limit. Turn off Low Power Mode, touch the garden once, and run it again.' : ok[2] === 'Smooth' ? 'Even the huge garden runs smoothly here.' : ok[1] === 'Smooth' ? 'The bigger garden is smooth. The huge one needs more simplifying.' : ok[0] === 'Smooth' ? 'Only the small garden is smooth on this device.' : 'This device struggles, even with the small garden.';
  $('tech').textContent = `Take a screenshot of this. Screen drawn at ${canvas.width} × ${canvas.height}. `.trim();
  open(T.from, T.mine); $('result').hidden = false; $('close').focus();
}
$('close').onclick = () => { $('result').hidden = true; };

// ---------- walking ----------
let walking = null, solids = []; const keys = new Set(), push = { x: 0, y: 0 };
$('walk').onclick = () => {
  if (testing) return;
  if (walking) { walking = null; controls.enabled = true; view(); fit(); }
  else { select(null); pick(null); solids = items.filter(i => KINDS[i.k].block); controls.enabled = false; walking = { x: 0, z: SIZES[size].half - 2.6, yaw: 0, pitch: -.06, look: null }; fit(); }
  const on = !!walking; for (const e of panels()) if (e !== $('walk')) e.hidden = on; $('stick').hidden = !on; document.querySelector('.title').style.visibility = on ? 'hidden' : ''; $('test').hidden = on; $('undo').hidden = on; $('walk').textContent = on ? 'Stop walking' : 'Walk around'; keys.clear(); push.x = push.y = 0; $('stick').firstChild.style.transform = '';
  say(on ? 'Use the round control to walk. Drag anywhere else to look.' : HELP); dirty = true; placeSun(true); progress();
};
function step(dt) {
  const w = walking, has = (...k) => k.some(x => keys.has(x)) ? 1 : 0, f = has('ArrowUp', 'w') - has('ArrowDown', 's') - push.y, r = has('d') - has('a') + push.x; w.yaw -= (has('ArrowRight') - has('ArrowLeft')) * dt * 1.7;
  const len = Math.max(1, Math.hypot(f, r)), v = 3.3 * dt / len, sn = Math.sin(w.yaw), cs = Math.cos(w.yaw);
  w.x += (-sn * f + cs * r) * v; w.z += (-cs * f - sn * r) * v;
  for (const i of solids) { const R = KINDS[i.k].block * i.s + .28, dx = w.x - i.x, dz = w.z - i.z, d = Math.hypot(dx, dz); if (d < R && d > .001) { w.x = i.x + dx / d * R; w.z = i.z + dz / d * R; } }
  const h = SIZES[size].half - .5; w.x = THREE.MathUtils.clamp(w.x, -h, h); w.z = THREE.MathUtils.clamp(w.z, -h, h);
  camera.position.set(w.x, 1.35 + (calm ? 0 : Math.sin(time.value * 9) * .018 * Math.min(1, Math.hypot(f, r))), w.z); camera.rotation.set(w.pitch, w.yaw, 0, 'YXZ'); controls.target.set(w.x, .3, w.z);
}
addEventListener('keydown', e => { if (walking) { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; keys.add(k); if (k.startsWith('Arrow')) e.preventDefault(); if (k === 'Escape') $('walk').click(); } });
addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key)); addEventListener('blur', () => keys.clear());
{
  const s = $('stick'); let id = null;
  const go = e => { const b = s.getBoundingClientRect(); let x = (e.clientX - b.left - b.width / 2) / 44, y = (e.clientY - b.top - b.height / 2) / 44; const l = Math.max(1, Math.hypot(x, y)); push.x = x / l; push.y = y / l; s.firstChild.style.transform = `translate(${push.x * 38}px,${push.y * 38}px)`; };
  s.addEventListener('pointerdown', e => { id = e.pointerId; try { s.setPointerCapture(id); } catch { /* fine without it */ } go(e); e.preventDefault(); });
  s.addEventListener('pointermove', e => { if (e.pointerId === id) go(e); });
  for (const t of ['pointerup', 'pointercancel']) s.addEventListener(t, () => { id = null; push.x = push.y = 0; s.firstChild.style.transform = ''; });
}

// ---------- running ----------
function fit() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = walking ? 58 : 28; camera.near = walking ? .08 : .5; if (walking) camera.clearViewOffset(); else camera.setViewOffset(w, h, 0, Math.round(h * .09), w, h); camera.updateProjectionMatrix(); }
let last = 0, checked = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = now - last; last = now;
  time.value = calm ? 0 : now / 1000; animate(calm ? 1 : now / 1000);
  if (testing) {
    const T = testing; T.start ||= now; const s = (now - T.start) / 1000, a = s * .5 + .5, R = SIZES[size].half * (3.9 - 1.6 * Math.sin(s / SECONDS * Math.PI)) * Math.min(2.1, Math.max(1, 1.25 / camera.aspect));
    camera.position.set(Math.sin(a) * R * .85, R * .5, Math.cos(a) * R * .85); camera.lookAt(0, .3, 0);
    if (s > WARM) T.frames.push(dt);
    if (s > SECONDS) { const f = T.frames.sort((x, y) => x - y), sum = f.reduce((x, y) => x + y, 0), slow = f.slice(Math.floor(f.length * .95)); T.out.push({ fps: 1000 * f.length / sum, low: 1000 * slow.length / slow.reduce((x, y) => x + y, 0), things: items.length }); next(); return; }
  } else if (walking) { step(Math.min(dt, 60) / 1000); placeSun(); }
  else { controls.update(); const l = SIZES[size].half * .9; controls.target.x = THREE.MathUtils.clamp(controls.target.x, -l, l); controls.target.z = THREE.MathUtils.clamp(controls.target.z, -l, l); controls.target.y = .3; placeSun(); }
  if (dirty || (now - checked > 200 && lastCam.distanceTo(camera.position) > 2)) { refresh(); dirty = false; checked = now; }
  if (moving) renderer.shadowMap.needsUpdate = true;
  if (selected) { ring.position.set(selected.x, .05, selected.z); ring.scale.setScalar(Math.max(.45, KINDS[selected.k].r * selected.s)); }
  renderer.render(scene, camera);
}
try { tray(); fit(); open(0); light(); addEventListener('resize', () => { fit(); renderer.render(scene, camera); }); // resizing wipes the picture, so redraw at once
  document.addEventListener('visibilitychange', () => renderer.render(scene, camera));
  addEventListener('storage', e => { if (e.key === KEY + size && e.newValue && !testing && !walking && !stroke && !moving) open(size); }); // changed on another device
  frame(performance.now()); window.garden = { get walking() { return walking; }, get size() { return size; }, renderer, camera, controls, get items() { return items; } }; }
catch (e) { $('count').textContent = 'The 3D garden could not start on this device.'; say(String(e.message || e)); throw e; }
