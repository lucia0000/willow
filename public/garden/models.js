// Every model here is original and made from simple shapes in code.
import * as THREE from 'three';
import { mergeGeometries } from './lib/BufferGeometryUtils.js';

const PI = Math.PI;
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Colours a shape from c (bottom) to c2 (top), then places it. */
function part(geo, c, c2, p = [0, 0, 0], s = 1, r = [0, 0, 0], wobble = 0) {
  geo.deleteAttribute('uv');
  const pos = geo.attributes.position;
  if (wobble) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const k = 1 + wobble * (Math.sin(x * 5 + p[0] * 9) + Math.sin(y * 6 + p[1] * 7) + Math.sin(z * 5.5 + p[2] * 8)) / 3;
      pos.setXYZ(i, x * k, y * k, z * k);
    }
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox, a = new THREE.Color(c), b = new THREE.Color(c2 || c), t = new THREE.Color();
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) t.lerpColors(a, b, (pos.getY(i) - min.y) / (max.y - min.y || 1)).toArray(col, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const sc = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s);
  geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), sc));
  return geo;
}
const seg = (n, q, m = 3) => Math.max(m, Math.round(n * q));
const ball = (q, n = 14) => new THREE.SphereGeometry(1, seg(n, q, 5), seg(n * .7, q, 4));
const tube = (a, b, h, q, n = 10) => new THREE.CylinderGeometry(a, b, h, seg(n, q, 4), 1).translate(0, h / 2, 0);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
const cone = (r, h, q, n = 14) => new THREE.ConeGeometry(r, h, seg(n, q, 5), 1).translate(0, h / 2, 0);
const around = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * PI * 2, i));

/** A box with soft, rounded edges. */
function soft(w, h, d, q, p = .32) {
  const g = new THREE.SphereGeometry(1, seg(20, q, 8), seg(12, q, 6)), a = g.attributes.position, f = v => Math.sign(v) * Math.abs(v) ** p;
  for (let i = 0; i < a.count; i++) a.setXYZ(i, f(a.getX(i)) * w / 2, f(a.getY(i)) * h / 2 + h / 2, f(a.getZ(i)) * d / 2);
  g.computeVertexNormals(); return g;
}
const slabs = (q, base, list) => [part(box(1, .035, 1), base), ...list];
/** One square of a flower bed: soil with a neat 3 by 3 planting. */
const bed = (name, head, h = .34, far) => ({ name, tab: 'Beds', paint: 'ground', h: .5, r: .5, sway: .8, solid(q) {
  const o = [part(box(1, .09, 1), '#6B4A33', '#7D5840')];
  if (q > .7) o.push(part(ball(.8, 12), '#447C38', '#6DA84C', [0, .05, 0], [.56, .15, .56], [0, 0, 0], .2));
  if (q > .7) for (const x of [-.33, 0, .33]) for (const z of [-.33, 0, .33]) o.push(...head(x, h + .05 * Math.sin(x * 9 + z * 5), z, Math.round((x + z) * 3) & 1));
  else { o.push(part(ball(.4, 9), '#4E8A3C', '#6DA84C', [0, .1, 0], [.5, .17, .5])); for (const [x, z] of [[-.25, -.25], [.25, -.25], [0, 0], [-.25, .25], [.25, .25]]) o.push(part(ball(.35, 8), ...far, [x, h, z], [.17, .1, .17])); }
  return o; } });
const stem = (x, h, z, q = .5) => [part(tube(.012, .016, h, q, 5), '#4E8A3C', '#6DA84C', [x, 0, z]), part(ball(.5, 8), '#4E8A3C', '#7DB85A', [x + .04, h * .5, z], [.03, .11, .05], [0, 0, -.5])];
const tulips = (a, b) => (x, h, z) => [...stem(x, h, z), part(ball(.6, 9), a, b, [x, h + .05, z], [.088, .125, .088])];
/** Hedges and fences: a centre piece, plus arms that reach towards their neighbours. */
const arm = solid => ({ hidden: 1, h: 1, r: .5, sway: 0, solid });

function crown(q, list, c, c2) { return list.map(([x, y, z, r]) => part(ball(q, q > .7 ? 26 : 14), c, c2, [x, y, z], r, [0, x, 0], .1)); }
function flower(q, stem, petals) {
  const n = q > .7 ? 5 : 3, o = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, r = i ? .2 : 0, h = .42 + (i % 3) * .09, x = Math.cos(a) * r, z = Math.sin(a) * r;
    o.push(part(tube(.012, .016, h, q, 5), '#4E8A3C', '#6DA84C', [x, 0, z]));
    if (stem) o.push(part(ball(q * .6, 8), '#4E8A3C', '#7DB85A', [x + .05, h * .35, z], [.035, .13, .06], [0, 0, -.5]));
    o.push(...petals(x, h, z, i));
  }
  return o;
}

const K = {
  willow: { name: 'Willow', h: 4.4, r: 1.7, sway: 1, solid(q) {
    const R = rng(4), o = [part(tube(.17, .34, 2.5, q), '#7A5B40', '#9A7752'), part(tube(.08, .15, 1.2, q), '#8A6848', '#9A7752', [.05, 1.9, 0], 1, [0, 0, -.6]), part(tube(.08, .15, 1.2, q), '#8A6848', '#9A7752', [-.05, 1.8, 0], 1, [.3, 0, .6])];
    o.push(...crown(q, [[0, 3.25, 0, 1.05], [.75, 3, .2, .8], [-.75, 3.05, -.15, .8], [.1, 3, .8, .75], [-.1, 3, -.8, .75]], '#7FA94A', '#B4D26E'));
    const n = q > .7 ? 46 : 18;
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2 + R() * .2, d = 1.05 + R() * .55, len = .85 + R() * .65, w = q > .7 ? .1 : .17;
      o.push(part(ball(q * .6, 9), i % 3 ? '#86B04E' : '#9CC25C', '#B7D573', [Math.cos(a) * d, 2.85 - len * .72, Math.sin(a) * d], [w, len, w], [Math.sin(a) * -.1, 0, Math.cos(a) * .1]));
    }
    return o; } },
  apple: { name: 'Apple tree', h: 2.9, r: 1, sway: .7, solid(q) {
    const o = [part(tube(.12, .21, 1.4, q), '#7B573B', '#9B744F'), ...crown(q, [[0, 2.05, 0, .82], [.55, 1.75, .15, .55], [-.5, 1.8, .2, .58], [.05, 1.75, -.55, .55], [0, 1.65, .55, .5]], '#4F8F3F', '#86BC56')];
    around(q > .7 ? 12 : 5, (a, i) => o.push(part(ball(q * .6, 9), '#C5302B', '#E8574A', [Math.cos(a) * .9, 1.45 + (i * 7 % 5) * .2, Math.sin(a) * .9], .1)));
    return o; } },
  cherry: { name: 'Cherry tree', h: 3, r: 1.1, sway: .7, solid: q => [part(tube(.1, .19, 1.6, q), '#5E4438', '#7D5D4C'), part(tube(.05, .09, .9, q), '#6B4E40', '#7D5D4C', [0, 1.1, 0], 1, [0, 0, -.8]), part(tube(.05, .09, .9, q), '#6B4E40', '#7D5D4C', [0, 1.2, 0], 1, [.2, 0, .8]),
    ...crown(q, [[0, 2.3, 0, .8], [.72, 1.95, .1, .56], [-.72, 2, .05, .58], [.1, 1.95, .62, .52], [-.05, 1.95, -.62, .54]], '#E79DB6', '#FBDCE6')] },
  birch: { name: 'Birch', h: 3.5, r: .8, sway: .9, solid: q => [part(tube(.08, .13, 2.6, q), '#E9E4D8', '#F7F4EC'), ...[.5, .9, 1.25, 1.6].map((y, i) => part(tube(.118 - i * .008, .12 - i * .008, .05, q), '#4B4640', 0, [0, y, 0])),
    ...crown(q, [[0, 3, 0, .52], [.28, 2.5, .1, .52], [-.27, 2.35, -.05, .5], [0, 2.1, .24, .45]], '#8DB552', '#CFE07E')] },
  pine: { name: 'Pine', h: 3.4, r: .9, sway: .4, solid: q => [part(tube(.11, .17, .8, q), '#6B4C35', '#85624A'), ...[[.95, 1.25, .55], [.76, 1.15, 1.15], [.56, 1, 1.75], [.34, .85, 2.35]].map(([r, h, y]) => part(cone(r, h, q), '#2F6B4A', '#5E9A66', [0, y, 0]))] },
  hydrangea: { name: 'Hydrangea', h: .95, r: .55, sway: .4, solid: q => [part(ball(q), '#3F7D3C', '#6DA653', [0, .36, 0], [.55, .42, .55], [0, 0, 0], .15),
    ...around(q > .7 ? 9 : 5, (a, i) => part(ball(q * .8, 10), ['#6C8CE0', '#8FA3E6', '#A98BD6'][i % 3], '#D3DDFB', [Math.cos(a) * .4, .48 + (i % 3) * .1, Math.sin(a) * .4], .18, [0, 0, 0], .25)), part(ball(q * .8, 10), '#7F98E4', '#DCE4FC', [0, .8, 0], .2, [0, 0, 0], .25)] },
  lavender: { name: 'Lavender', h: .7, r: .35, sway: 1, solid: q => [part(ball(q, 10), '#6E8F62', '#93B07E', [0, .13, 0], [.28, .18, .28]),
    ...around(q > .7 ? 11 : 5, (a, i) => { const t = .13 + (i % 3) * .11; return [part(tube(.01, .012, .45, q, 4), '#7C9C6B', 0, [0, .08, 0], 1, [Math.sin(a) * t * 2, 0, -Math.cos(a) * t * 2]), part(ball(q * .6, 8), '#7A5CB8', '#B79BE6', [Math.cos(a) * t * 1.05, .58 - t * .3, Math.sin(a) * t * 1.05], [.042, .14, .042], [Math.sin(a) * t * 2, 0, -Math.cos(a) * t * 2])]; }).flat()] },
  tulip: { name: 'Tulips', h: .7, r: .3, sway: 1, solid: q => flower(q, 1, (x, h, z, i) => [part(ball(q * .8, 10), ['#E2483D', '#F2B632', '#E9789B'][i % 3], ['#F58A6B', '#FBDD7C', '#F9BFD0'][i % 3], [x, h + .07, z], [.075, .115, .075])]) },
  daisy: { name: 'Daisies', h: .65, r: .3, sway: 1, solid: q => flower(q, 0, (x, h, z) => [...around(q > .7 ? 8 : 4, a => part(ball(q * .5, 7), '#F4F1E6', '#FFFFFF', [x + Math.cos(a) * .075, h, z + Math.sin(a) * .075], [.055, .014, .028], [0, -a, 0])), part(ball(q * .6, 8), '#E7A81E', '#F9CE4B', [x, h + .01, z], [.042, .03, .042])]) },
  poppy: { name: 'Poppies', h: .65, r: .3, sway: 1, solid: q => flower(q, 0, (x, h, z) => [part(ball(q * .8, 10), '#D8371F', '#F6714A', [x, h + .02, z], [.12, .065, .12], [.25, 0, .15], .2), part(ball(q * .5, 7), '#26211F', 0, [x, h + .075, z], [.035, .025, .035])]) },
  sunflower: { name: 'Sunflowers', h: 1.35, r: .3, sway: 1, solid(q) {
    const o = [];
    [[0, 0, 1.15], [.22, .12, .92], [-.2, .13, 1]].forEach(([x, z, h]) => {
      o.push(part(tube(.02, .028, h, q, 6), '#4E8A3C', '#77AC50', [x, 0, z]), part(ball(q * .6, 8), '#4E8A3C', '#7DB85A', [x + .1, h * .5, z], [.13, .025, .07], [0, 0, .4]));
      around(q > .7 ? 12 : 6, a => o.push(part(ball(q * .5, 7), '#EFA91B', '#FFD34D', [x + Math.cos(a) * .15, h + Math.sin(a) * .15, z + .05], [.075, .034, .016], [0, 0, a])));
      o.push(part(ball(q * .8, 10), '#54361F', '#7B5230', [x, h, z + .06], [.1, .1, .035]));
    }); return o; } },
  cactus: { name: 'Cactus', h: 1.3, r: .4, sway: 0, solid: q => [part(new THREE.CapsuleGeometry(.17, .8, 4, seg(12, q, 6)), '#4F8E63', '#7FB886', [0, .57, 0]), part(new THREE.CapsuleGeometry(.09, .25, 4, seg(10, q, 5)), '#5A9A6D', '#8AC292', [.3, .75, 0]), part(new THREE.CapsuleGeometry(.08, .12, 4, seg(10, q, 5)), '#5A9A6D', 0, [.2, .6, 0], 1, [0, 0, PI / 2]), part(new THREE.CapsuleGeometry(.08, .2, 4, seg(10, q, 5)), '#5A9A6D', '#8AC292', [-.28, .62, 0]), part(new THREE.CapsuleGeometry(.07, .1, 4, seg(10, q, 5)), '#5A9A6D', 0, [-.18, .5, 0], 1, [0, 0, PI / 2]), part(ball(q * .7, 9), '#E9789B', '#FBC4D4', [0, 1.17, 0], [.09, .07, .09])] },
  tuft: { hidden: 1, h: .25, r: .15, sway: 1, solid: q => around(q > .7 ? 6 : 3, a => part(cone(.025, .24, q, 4), '#6FA24B', '#A9CE73', [Math.cos(a) * .05, 0, Math.sin(a) * .05], 1, [Math.sin(a) * .4, 0, -Math.cos(a) * .4])) },
  stone: { name: 'Stepping stone', h: .1, r: .4, sway: 0, solid: q => [part(ball(q), '#A9A296', '#D4CEC2', [0, .02, 0], [.4, .07, .33], [0, 0, 0], .15)] },
  rock: { name: 'Rocks', h: .45, r: .45, sway: 0, solid: q => [part(ball(q, 9), '#85817A', '#BDB8AE', [0, .15, 0], [.36, .28, .3], [0, 0, 0], .3), part(ball(q, 8), '#8E8A82', '#C5C0B6', [.35, .09, .12], [.18, .15, .17], [0, 1, 0], .3)] },
  bench: { name: 'Bench', h: .95, r: .8, sway: 0, solid: () => [...[-.55, .55].flatMap(x => [part(box(.09, .45, .09), '#8B5E3C', 0, [x, 0, .2]), part(box(.09, .92, .09), '#8B5E3C', 0, [x, 0, -.2], 1, [-.06, 0, 0])]), ...[-.13, .04, .21].map(z => part(box(1.45, .055, .14), '#B07C50', '#CB9A6B', [0, .43, z])), ...[.6, .79].map(y => part(box(1.45, .13, .05), '#B07C50', '#CB9A6B', [0, y, -.24]))] },
  lamp: { name: 'Lamp', h: 1.9, r: .25, sway: 0, solid: q => [part(tube(.1, .15, .12, q), '#2C3545', 0), part(tube(.032, .045, 1.5, q), '#2C3545', '#465268'), part(cone(.19, .16, q, 8), '#2C3545', '#465268', [0, 1.72, 0]), part(tube(.09, .07, .05, q), '#2C3545', 0, [0, 1.46, 0])], glow: q => [part(ball(q, 10), '#FFE9B0', 0, [0, 1.61, 0], [.1, .12, .1])] },
  greenhouse: { name: 'Greenhouse', h: 2.3, r: 1.5, sway: 0, solid(q) {
    const w = '#F7F5EE', o = [part(box(2.5, .28, 1.9), '#B9806A', '#D09A82')], P = (x, y, z, a, b, c, r) => o.push(part(box(a, b, c), w, 0, [x, y, z], 1, r || [0, 0, 0]));
    for (const x of [-1.2, -.4, .4, 1.2]) { for (const z of [-.9, .9]) P(x, .28, z, .06, 1.1, .06); P(x, 1.36, .9, .05, 1.16, .05, [-.9, 0, 0]); P(x, 1.36, -.9, .05, 1.16, .05, [.9, 0, 0]); }
    for (const z of [-.9, .9]) P(0, 1.34, z, 2.48, .07, .07); P(0, 2.05, 0, 2.5, .08, .08);
    for (const x of [-1.2, 1.2]) P(x, 1.34, 0, .06, .06, 1.8);
    [-.8, 0, .8].forEach((x, i) => o.push(part(tube(.17, .12, .25, q), '#B4613F', '#CF7E58', [x, .28, .35]), part(ball(q), '#3F7D3C', ['#86BC56', '#E9789B', '#F2B632'][i], [x, .72, .35], [.24, .28, .24], [0, 0, 0], .25)));
    return o; }, glass: () => [part(box(2.42, 1.08, 1.78), '#CFE6EE', 0, [0, .28, 0]), part(box(2.42, .02, 1.16), '#CFE6EE', 0, [0, 1.7, .45], 1, [.671, 0, 0]), part(box(2.42, .02, 1.16), '#CFE6EE', 0, [0, 1.7, -.45], 1, [-.671, 0, 0])] },
  pond: { name: 'Pond', h: .3, r: 1.7, sway: 0, solid(q) {
    const o = around(q > .7 ? 22 : 12, (a, i) => part(ball(q * .8, 9), '#8D897F', '#CDC8BC', [Math.cos(a) * 1.72, .04, Math.sin(a) * 1.35], [.2 + (i % 3) * .05, .13 + (i % 2) * .05, .19], [0, -a, 0], .25));
    [[-.8, .4], [-.5, .75], [.95, -.45]].forEach(([x, z], i) => { o.push(part(tube(.22, .22, .012, q, 12), '#4F9450', '#6DB060', [x, .075, z])); if (i !== 1) around(6, a => o.push(part(ball(q * .5, 7), '#F2A7BF', '#FFE4EC', [x + Math.cos(a) * .06, .13, z + Math.sin(a) * .06], [.03, .075, .05], [0, -a, -.5]))); });
    return o; }, water: q => [part(tube(1, 1, .06, q, 30), '#3E8FA8', '#5DB3C4', [0, 0, 0], [1.7, 1, 1.33])] },
  fountain: { name: 'Fountain', h: 1.3, r: .9, sway: 0, solid: q => [part(tube(.85, .9, .3, q, 20), '#C9C2B4', '#E5DFD2'), part(tube(.1, .16, .75, q), '#C9C2B4', '#E5DFD2', [0, .3, 0]), part(tube(.42, .16, .14, q, 16), '#C9C2B4', '#E5DFD2', [0, .95, 0]), part(ball(q, 9), '#E5DFD2', 0, [0, 1.18, 0], .08)], water: q => [part(tube(.74, .74, .02, q, 20), '#5DB3C4', 0, [0, .3, 0]), part(tube(.36, .36, .02, q, 14), '#6FC0CF', 0, [0, 1.08, 0]), ...around(6, a => part(ball(q * .6, 8), '#A7DDE6', 0, [Math.cos(a) * .47, .72, Math.sin(a) * .47], [.025, .36, .025]))] },
};
const tree = ['willow', 'apple', 'cherry', 'birch', 'pine', 'cactus'], place = ['stone', 'rock', 'bench', 'lamp', 'greenhouse', 'pond', 'fountain'];
for (const k in K) K[k].tab = tree.includes(k) ? 'Trees' : place.includes(k) ? 'Places' : 'Flowers';
const block = { willow: .4, apple: .3, cherry: .3, birch: .25, pine: .5, cactus: .3, rock: .4, bench: .6, lamp: .15, greenhouse: 1.35, pond: 1.6, fountain: .95, hydrangea: .45 };
for (const k in block) K[k].block = block[k];

const pave = (name, base, list) => ({ name, tab: 'Paving', paint: 'ground', h: .06, r: .5, sway: 0, solid: q => slabs(q, base, q > .7 || !['Cobbles', 'Gravel'].includes(name) ? list(q) : []) });
Object.assign(K, {
  brick: pave('Brick', '#B8715A', () => [0, 1, 2, 3].flatMap(j => (j % 2 ? [[-.375, .22], [0, .47], [.375, .22]] : [[-.25, .47], [.25, .47]]).map(([x, w], i) => part(box(w, .055, .222), ['#C27B62', '#B56C54', '#CC8A6F'][(i + j) % 3], 0, [x, 0, -.375 + j * .25])))),
  slab: pave('Stone slabs', '#BDB6A8', () => [[-.2, -.25, .57, .47], [.3, -.25, .37, .47], [-.3, .25, .37, .47], [.2, .25, .57, .47]].map(([x, z, w, d], i) => part(box(w, .055, d), ['#D9D3C6', '#CFC8BA', '#E0DBCF'][i % 3], 0, [x, 0, z]))),
  checker: pave('Checkered tiles', '#C9CCD6', () => [[-.25, -.25], [.25, -.25], [-.25, .25], [.25, .25]].map(([x, z], i) => part(box(.485, .055, .485), i === 0 || i === 3 ? '#F4F1E8' : '#8E9DBD', 0, [x, 0, z]))),
  cobble: pave('Cobbles', '#9E978B', q => [-.33, 0, .33].flatMap((x, i) => [-.33, 0, .33].map((z, j) => part(ball(.6, 9), ['#B9B2A5', '#A8A195', '#C6C0B4'][(i + j * 2) % 3], 0, [x, .02, z], [.155, .05, .155])))),
  gravel: pave('Gravel', '#DDCDAA', () => around(9, (a, i) => part(ball(.4, 7), i % 2 ? '#CDBB94' : '#EADDC0', 0, [Math.cos(a * 1.9) * (.12 + i * .036), .035, Math.sin(a * 1.9) * (.12 + i * .036)], [.035, .018, .028]))),
  deck: pave('Wooden deck', '#8F6442', () => [-.375, -.125, .125, .375].map((z, i) => part(box(.99, .06, .225), i % 2 ? '#BE8A5C' : '#B07C50', 0, [0, 0, z]))),

  bedPink: bed('Pink tulips', tulips('#E9789B', '#FBD0DC'), .34, ['#E98FAB', '#F9C6D5']),
  bedYellow: bed('Yellow tulips', tulips('#F0AE2B', '#FCE28A'), .34, ['#F2B93F', '#FBDD7C']),
  bedRose: bed('Red roses', (x, h, z) => [part(ball(.5, 8), '#33682F', '#4F8F3F', [x, h * .55, z], [.13, .15, .13]), part(ball(.6, 9), '#B3202C', '#E4505A', [x, h + .02, z], [.09, .075, .09], [0, 0, 0], .2)], .3, ['#C22F3A', '#E4606A']),
  bedDaisy: bed('White daisies', (x, h, z) => [...stem(x, h, z), part(ball(.6, 10), '#F1EEE4', '#FFFFFF', [x, h, z], [.135, .024, .135]), part(ball(.5, 7), '#E7A81E', '#F9CE4B', [x, h + .015, z], [.042, .03, .042])], .3, ['#F1EEE4', '#FFFFFF']),
  bedLavender: bed('Lavender bed', (x, h, z) => [part(ball(.5, 8), '#6E8F62', '#93B07E', [x, .12, z], [.13, .13, .13]), ...[-.06, 0, .06].map(d => part(ball(.45, 7), '#7A5CB8', '#B79BE6', [x + d, h + .02 - Math.abs(d), z + d * .5], [.032, .13, .032], [0, 0, -d * 3]))], .32, ['#8469C0', '#B79BE6']),
  bedOrange: bed('Marigolds', (x, h, z) => [part(ball(.5, 8), '#3F7D3C', '#6DA653', [x, h * .5, z], [.12, .11, .12]), part(ball(.6, 9), '#E8791E', '#FBB547', [x, h, z], [.1, .06, .1], [0, 0, 0], .25)], .24, ['#EA8428', '#FBB547']),
  bedCabbage: bed('Vegetables', (x, h, z, o) => o ? [part(ball(.6, 9), '#5C9A62', '#B5D98C', [x, h * .7, z], [.14, .11, .14], [0, 0, 0], .3)] : [part(ball(.6, 9), '#7A4C82', '#B58ABA', [x, h * .7, z], [.13, .1, .13], [0, 0, 0], .3)], .22, ['#6FA66A', '#B5D98C']),

  hedge: { name: 'Tall hedge', tab: 'Edges', paint: 'edge', h: 1.4, r: .5, sway: 0, block: .5, solid: q => [part(soft(.76, 1.4, .76, q, .2), '#3F7A3E', '#76AE58')] },
  hedgeArm: arm(q => [part(soft(.9, 1.38, .72, q * .8, .16).translate(.36, 0, 0), '#3F7A3E', '#76AE58')]),
  box: { name: 'Low hedge', tab: 'Edges', paint: 'edge', h: .48, r: .5, sway: 0, block: .35, solid: q => [part(soft(.44, .48, .44, q), '#3F7A3E', '#80B760')] },
  boxArm: arm(q => [part(soft(.6, .46, .42, q * .8).translate(.3, 0, 0), '#3F7A3E', '#80B760')]),
  fence: { name: 'White fence', tab: 'Edges', paint: 'edge', h: .8, r: .5, sway: 0, block: .4, solid: q => [part(box(.1, .78, .1), '#F3F0E7', '#FFFFFF'), part(cone(.085, .1, q, 4), '#FFFFFF', 0, [0, .78, 0])] },
  fenceArm: arm(() => [...[.25, .55].map(y => part(box(.5, .06, .035), '#F3F0E7', 0, [.25, y, 0])), ...[.17, .34].map(x => part(box(.09, .66, .03), '#FAF8F1', '#FFFFFF', [x, .05, .03]))]),
  arch: { name: 'Rose arch', tab: 'Edges', turns: 4, h: 2.3, r: 1, sway: 0, solid(q) {
    const o = [], w = '#F7F5EE';
    for (const x of [-1, 1]) for (const z of [-.2, .2]) o.push(part(box(.06, 1.5, .06), w, 0, [x, 0, z]));
    for (const z of [-.2, .2]) o.push(part(new THREE.TorusGeometry(1, .032, 5, seg(18, q, 8), PI), w, 0, [0, 1.5, z], [1, .75, 1]));
    const n = q > .7 ? 26 : 11;
    for (let i = 0; i < n; i++) { const u = i / (n - 1), a = (u * 1.7 - .35) * PI, side = a < 0 ? 1 : a > PI ? -1 : 0, x = side || Math.cos(a), y = side ? 1.5 - Math.min(1.4, Math.abs(a < 0 ? a : a - PI) * 1.4) : 1.5 + Math.sin(a) * .75, z = (i % 3 - 1) * .16;
      o.push(part(ball(q * .6, 9), '#3F7A3E', '#76AE58', [x, y, z], [.15, .14, .17], [0, i, 0], .25)); if (i % 2) o.push(part(ball(q * .6, 8), i % 4 === 1 ? '#E9789B' : '#F6C3D1', '#FDE6EC', [x * 1.08, y + .06, z + .12], .08)); }
    return o; } },
  cypress: { name: 'Cypress', tab: 'Trees', h: 3.2, r: .45, sway: .25, block: .35, solid: q => [part(tube(.08, .1, .3, q), '#6B4C35'), part(ball(q, 18), '#2E6444', '#6BA065', [0, 1.7, 0], [.42, 1.52, .42], [0, 0, 0], .06)] },
  topiary: { name: 'Round topiary', tab: 'Trees', h: 1.35, r: .4, sway: .1, block: .3, solid: q => [part(tube(.24, .17, .3, q, 14), '#C07352', '#D98F6E'), part(tube(.03, .035, .5, q, 6), '#7A5B40', 0, [0, .3, 0]), part(ball(q, 18), '#3F7A3E', '#80B760', [0, 1.02, 0], .33)] },
  spiral: { name: 'Cone topiary', tab: 'Trees', h: 1.6, r: .4, sway: .1, block: .35, solid: q => [part(soft(.55, .34, .55, q), '#EDE8DC', '#FFFFFF'), ...[0, 1, 2, 3, 4].map(i => part(ball(q, 16), '#3F7A3E', '#80B760', [0, .5 + i * .24, 0], [.33 - i * .055, .17, .33 - i * .055]))] },
  urn: { name: 'Flower urn', tab: 'Places', h: .95, r: .35, sway: .2, block: .3, solid: q => [part(tube(.17, .2, .12, q, 14), '#DAD3C5', '#EFEADF'), part(tube(.27, .08, .42, q, 14), '#DAD3C5', '#F2EEE4', [0, .12, 0]), part(ball(q), '#4E8A3C', '#6DA84C', [0, .56, 0], [.27, .16, .27]), ...around(q > .7 ? 8 : 4, (a, i) => part(ball(q * .6, 8), i % 2 ? '#E9789B' : '#F4F1E6', '#FFFFFF', [Math.cos(a) * .19, .68 + (i % 3) * .04, Math.sin(a) * .19], .075))] },
  table: { name: 'Table and chairs', tab: 'Places', turns: 4, h: .85, r: .9, sway: 0, block: .7, solid: q => [part(tube(.45, .45, .05, q, 20), '#FFFFFF', 0, [0, .62, 0]), part(tube(.04, .05, .62, q, 8), '#E9E5DA'), part(tube(.22, .25, .04, q, 14), '#E9E5DA'), ...[-1, 1].flatMap(s => [part(tube(.21, .21, .05, q, 14), '#8FA3E6', '#A9B9EE', [s * .78, .38, 0]), part(tube(.035, .035, .38, q, 6), '#E9E5DA', 0, [s * .78, 0, 0]), part(soft(.05, .42, .4, q), '#FFFFFF', 0, [s * .98, .42, 0])]), part(tube(.05, .035, .1, q, 10), '#E9789B', '#F6C3D1', [.12, .67, .05]), part(tube(.05, .035, .1, q, 10), '#E9789B', '#F6C3D1', [-.14, .67, -.06])] },
  gazebo: { name: 'Gazebo', tab: 'Places', turns: 4, h: 3.6, r: 1.9, sway: 0, solid: q => [part(tube(1.9, 1.95, .1, q, 8), '#E7E2D6', '#F7F4EC'), ...around(8, a => part(tube(.06, .07, 2.1, q, 8), '#FFFFFF', 0, [Math.cos(a + .39) * 1.65, .1, Math.sin(a + .39) * 1.65])), part(tube(1.85, 1.85, .12, q, 8), '#FFFFFF', 0, [0, 2.2, 0], 1, [0, 0, 0]), part(new THREE.ConeGeometry(2.05, 1.1, 8, 1).translate(0, .55, 0), '#5B78D8', '#8FA3E6', [0, 2.32, 0]), part(ball(q, 10), '#FFFFFF', 0, [0, 3.48, 0], .1)] },
});
for (const k of ['bench', 'greenhouse', 'pond']) K[k].turns = 4;
export const KINDS = K;
export function geometry(kind, layer, q) { const f = K[kind][layer]; return f ? mergeGeometries(f(q)) : null; }

export function makeCat() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), F = '#E3954B', L = '#F6C68D', W = '#FFF4E4';
  const add = (parts, y = 0, z = 0) => { const o = new THREE.Mesh(mergeGeometries(parts), m); o.castShadow = true; o.position.set(0, y, z); g.add(o); return o; };
  add([part(ball(1, 16), F, L, [0, .2, -.02], [.19, .21, .27]), part(ball(1), W, 0, [0, .17, .17], [.11, .13, .09]), ...[-.08, .08].map(x => part(ball(1, 9), W, 0, [x, .04, .24], [.05, .045, .08]))]);
  const head = add([part(ball(1, 16), F, L, [0, .07, 0], [.165, .145, .145]), part(ball(1, 10), W, 0, [0, .035, .115], [.07, .05, .045]), part(ball(1, 7), '#E98C93', 0, [0, .055, .155], [.018, .013, .012]), ...[-1, 1].flatMap(s => [part(cone(.055, .11, 1, 8), F, '#C97A34', [s * .095, .165, 0], 1, [0, 0, -s * .25]), part(ball(1, 8), '#22201E', 0, [s * .062, .09, .127], [.018, .024, .012])])], .36, .16);
  const tail = add([part(new THREE.CapsuleGeometry(.038, .34, 4, 9).translate(0, .18, 0), F, L)], .1, -.24); tail.rotation.x = -.9;
  g.userData = { head, tail }; return g;
}
export function makeFlyer(kind) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }), S = kind === 'bird' ? .26 : kind === 'bee' ? .07 : .13;
  const col = kind === 'bird' ? '#4C79C4' : kind === 'bee' ? '#F0B429' : '#3A302B';
  g.add(new THREE.Mesh(part(ball(.7, 10), col, kind === 'bird' ? '#8FB2E8' : col, [0, 0, 0], [S * .35, S * (kind === 'butterfly' ? .18 : .33), S * .8]), m));
  if (kind === 'bee') g.add(new THREE.Mesh(part(ball(.7, 8), '#33291F', 0, [0, 0, -S * .1], [S * .36, S * .34, S * .16]), m));
  const wing = kind === 'bird' ? '#5F8AD2' : kind === 'bee' ? '#EAF3FA' : ['#F08A4B', '#F4C542', '#E98BB0', '#7FA4EE'][Math.floor(Math.random() * 4)];
  g.userData.wings = [-1, 1].map(s => { const w = new THREE.Mesh(part(ball(.6, 9), wing, 0, [s * S * .6, 0, 0], [S * .6, S * .04, S * .5]), m); g.add(w); return w; });
  return g;
}
export function makeFish() { return new THREE.Mesh(mergeGeometries([part(ball(.7, 9), '#F07A32', '#FFB36B', [0, 0, 0], [.045, .03, .13]), part(cone(.05, .1, .7, 5), '#F07A32', '#FFD9B0', [0, 0, -.19], [1, 1, .4], [PI / 2, 0, 0])]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 })); }
