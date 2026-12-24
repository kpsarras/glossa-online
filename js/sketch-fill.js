// Ο κουβάς του Προχείρου: βρίσκει την κλειστή περιοχή γύρω από ένα σημείο και την κάνει πολύγωνο.
import {Stroke, grow, inside, unite} from './sketch-model.js';

const {abs, ceil, hypot, max, min, sqrt} = Math;
const WALLS = ['pen', 'line', 'arrow', 'rect', 'ellipse', 'rrect', 'para', 'tri'];      // κείμενο, εικόνες και μαρκαδόρος δεν κλείνουν περιοχή

/** {shape} αν η περιοχή είναι όλο το εσωτερικό ενός σχήματος, {pts} για οποιαδήποτε άλλη, null αν δεν είναι κλειστή. */
export function region(strokes, p) {
  const walls = strokes.filter(s => WALLS.includes(s.tool));
  if (!walls.length) return null;
  const r = grow(unite(walls.map(s => s.bounds())), 4);
  if (!inside(r, p)) return null;
  const k = min(2, sqrt(4e6 / (r.w * r.h))), w = ceil(r.w * k), h = ceil(r.h * k);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', {willReadFrequently: true});
  g.setTransform(k, 0, 0, k, -r.x * k, -r.y * k);
  for (const s of walls) { s.draw(g, {outline: true}); join(g, s); }
  const cells = flood(g.getImageData(0, 0, w, h).data, w, h, (p.x - r.x) * k, (p.y - r.y) * k);
  if (!cells) return null;
  const shape = walls.findLast(s => s.closed && s.contains(p) && abs(cells.count / k ** 2 / s.area() - .95) < .15);
  if (shape) return {shape};
  const pts = rings(cells.mask, w, h).flatMap((ring, i) => ring.map(([x, y]) => [x / k + r.x, y / k + r.y, i]));
  return pts.length ? {pts} : null;
}

/** Μια γραμμή με το χέρι που σχεδόν κλείνει, θεωρείται κλειστή. */
function join(g, s) {
  const {first: a, last: b} = s;
  if (s.tool !== 'pen' || s.pts.length < 8 || hypot(a.x - b.x, a.y - b.y) > max(14, s.width * 3)) return;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.stroke();
}

function flood(data, w, h, px, py) {
  const free = i => data[i * 4 + 3] < 40, mask = new Uint8Array(w * h);
  let start = -1;
  for (let d = 0; d < 6 && start < 0; d++) {                  // κλικ πάνω στη γραμμή: το κοντινότερο ελεύθερο σημείο
    for (const [x, y] of [[px, py], [px + d, py], [px - d, py], [px, py + d], [px, py - d]].map(q => q.map(Math.floor))) {
      if (start < 0 && x >= 0 && y >= 0 && x < w && y < h && free(y * w + x)) start = y * w + x;
    }
  }
  if (start < 0) return null;
  const stack = [start];
  let count = 0;
  mask[start] = 1;
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    if (!x || x === w - 1 || i < w || i >= w * (h - 1)) return null;      // βγήκε έξω: ανοιχτή περιοχή
    count++;
    for (const j of [i - 1, i + 1, i - w, i + w]) if (!mask[j] && free(j)) { mask[j] = 1; stack.push(j); }
  }
  const wide = mask.slice();                                   // λίγο κάτω από τις γραμμές, για να μη μένει λευκή ρίγα
  for (let i = 0; i < mask.length; i++) if (mask[i]) wide[i - 1] = wide[i + 1] = wide[i - w] = wide[i + w] = 1;
  return {mask: wide, count};
}

/** Τα περιγράμματα της μάσκας: το εξωτερικό και τα νησιά της. */
function rings(mask, w, h) {
  const next = new Map(), W = w + 1;
  const edge = (a, b) => next.has(a) ? next.get(a).push(b) : next.set(a, [b]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = y * W + x;
    if (!mask[i]) continue;
    if (!y || !mask[i - w]) edge(v, v + 1);
    if (x === w - 1 || !mask[i + 1]) edge(v + 1, v + 1 + W);
    if (y === h - 1 || !mask[i + w]) edge(v + 1 + W, v + W);
    if (!x || !mask[i - 1]) edge(v + W, v);
  }
  const out = [];
  for (const [from, ends] of next) while (ends.length) {
    const ring = [];
    let v = from;
    do { ring.push([v % W, Math.floor(v / W)]); v = next.get(v).pop(); } while (v !== from);
    const area = abs(ring.reduce((sum, [x, y], i) => { const [X, Y] = ring[(i + 1) % ring.length]; return sum + x * Y - X * y; }, 0)) / 2;
    if (area < 12) continue;
    const far = ring.reduce((best, q, i) => dist(q, ring[0]) > dist(ring[best], ring[0]) ? i : best, 0);
    out.push([...simplify(ring.slice(0, far + 1)).slice(0, -1), ...simplify([...ring.slice(far), ring[0]]).slice(0, -1)]);
  }
  return out;
}
const dist = (a, b) => hypot(a[0] - b[0], a[1] - b[1]);
function simplify(pts) {                                       // Ramer-Douglas-Peucker
  const keep = new Uint8Array(pts.length), todo = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), [x, y] = pts[a], dx = pts[b][0] - x, dy = pts[b][1] - y, L = hypot(dx, dy) || 1;
    let best = 0, at = 0;
    for (let i = a + 1; i < b; i++) { const d = abs((pts[i][0] - x) * dy - (pts[i][1] - y) * dx) / L; if (d > best) { best = d; at = i; } }
    if (best > .9) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Οι γραμμές της σελίδας με γεμισμένη την περιοχή γύρω από το p, ή null αν δεν είναι κλειστή. */
export function filled(strokes, p, colour) {
  const found = region(strokes, p);
  if (!found) return null;
  if (found.shape) { const s = found.shape.copy(); s.fill = colour; return strokes.map(x => x === found.shape ? s : x); }
  const fresh = new Stroke('area', colour, 1, found.pts), box = fresh.local();
  const near = (a, b) => abs(a - b) < 4;
  const same = s => { const o = s.local(); return s.tool === 'area' && !s.holes.length && near(o.x, box.x) && near(o.y, box.y) && near(o.w, box.w) && near(o.h, box.h); };
  const rest = strokes.filter(s => !same(s));                  // ξαναγέμισμα: το νέο χρώμα παίρνει τη θέση του παλιού
  const below = rest.findLastIndex(s => (s.tool === 'area' || s.tool === 'image' || s.fill) && s.contains(p));
  return rest.toSpliced(below + 1, 0, fresh);                  // κάτω από τις γραμμές, πάνω από ό,τι ήδη γεμίζει εκεί
}
