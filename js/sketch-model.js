// Τα αντικείμενα του Προχείρου: γεωμετρία, σχεδίαση, «τι αγγίζω». Ίδια μορφή δεδομένων με το app/sketch.py των Windows.

export const SHAPES = ['line', 'arrow', 'rect', 'ellipse', 'rrect', 'para', 'tri'];
const BOX_SHAPES = ['rect', 'ellipse', 'rrect', 'para', 'tri'];
const BOXED = ['text', 'image', ...BOX_SHAPES];              // περιστρέφονται γύρω από το κέντρο τους
export const BG_COUNT = 6, DEFAULT_BACKGROUND = 2, BG_VERSION = 2;
const OLD_BACKGROUND = {0: 0, 1: 2, 2: 1, 3: 5, 4: 4, 5: 3};          // παλιά αρίθμηση των Windows (έως 27/11/2026)
const FONT = '"Segoe UI",system-ui,sans-serif', TEXT_BASE = 40, LINE = 1.33;     // το κείμενο σχεδιάζεται στα 40px και κλιμακώνεται ομαλά
export const INK = '#1F2937', CHALK = '#F8FAFC';
const {PI, abs, atan2, cos, hypot, max, min, round, sin, sqrt} = Math;
const rad = deg => deg * PI / 180;

// ================= ορθογώνια {x, y, w, h} και μετασχηματισμοί =================
export const rectOf = (a, b) => ({x: min(a.x, b.x), y: min(a.y, b.y), w: abs(a.x - b.x), h: abs(a.y - b.y)});
export const grow = (r, d) => ({x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d});
export const centre = r => ({x: r.x + r.w / 2, y: r.y + r.h / 2});
export const inside = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
const corners = r => [{x: r.x, y: r.y}, {x: r.x + r.w, y: r.y}, {x: r.x + r.w, y: r.y + r.h}, {x: r.x, y: r.y + r.h}];
export function around(points) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const low = a => a.reduce((m, v) => min(m, v)), high = a => a.reduce((m, v) => max(m, v));
  return rectOf({x: low(xs), y: low(ys)}, {x: high(xs), y: high(ys)});
}
export const unite = rects => rects.length ? around(rects.flatMap(corners)) : null;
export const turn = (c, deg) => new DOMMatrix().translateSelf(c.x, c.y).rotateSelf(deg).translateSelf(-c.x, -c.y);
export const map = (m, p) => ({x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f});

const by = (m, h) => { const {a, b, c, d, e, f} = m.multiply(new DOMMatrix(h.m)); return {...h, m: [a, b, c, d, e, f]}; };
const measure = document.createElement('canvas').getContext('2d'), layer = document.createElement('canvas').getContext('2d');

export class Stroke {
  /** pts: [[x, y, πίεση]…]· εικόνα: [πάνω αριστερά, κάτω δεξιά]· περιοχή (area): πολύγωνα, με τον αριθμό τους στη θέση της πίεσης.
      text: το κείμενο, ή για εικόνα το PNG σε base64. fill: χρώμα γεμίσματος σχήματος.
      holes: ό,τι έσβησε η γόμα, [{m: πίνακας 2x3, r: ακτίνα, pts: [[x, y]…]}]. */
  constructor(tool, color, width, pts, text = '', angle = 0, fill = '', holes = []) { Object.assign(this, {tool, color, width, pts, text, angle, fill, holes}); }
  static from(d) {
    if (![...BOXED, 'pen', 'marker', 'line', 'arrow', 'area'].includes(d.tool) || !d.pts.length || !d.pts.flat().every(Number.isFinite)) throw new TypeError('άγνωστο αντικείμενο');
    return new Stroke(d.tool, d.color, d.width, d.pts, d.text ?? '', d.angle ?? 0, d.fill ?? '', d.holes ?? []);
  }
  toJSON() {
    const r = (v, n) => Number(v.toFixed(n));
    return {tool: this.tool, color: this.color, width: r(this.width, 3), pts: this.pts.map(([x, y, p]) => [r(x, 1), r(y, 1), r(p, 2)]),
      text: this.text, ...(this.angle && {angle: r(this.angle, 2)}), ...(this.fill && {fill: this.fill}),
      ...(this.holes.length && {holes: this.holes.map(h => ({m: h.m.map(v => r(v, 5)), r: r(h.r, 1), pts: h.pts.map(([x, y]) => [r(x, 1), r(y, 1)])}))})};
  }
  copy() { return Object.assign(new Stroke(), this); }
  /** Παίρνει πίσω τη μορφή του o (αρχή ενός συρσίματος). */
  reset(o) { this.pts = o.pts; this.width = o.width; this.angle = o.angle; this.holes = o.holes; }

  get boxed() { return BOXED.includes(this.tool); }
  get closed() { return BOX_SHAPES.includes(this.tool); }
  get first() { return {x: this.pts[0][0], y: this.pts[0][1]}; }
  get last() { const p = this.pts.at(-1); return {x: p[0], y: p[1]}; }
  get fontPx() { return 14 + this.width * 2.5; }
  image(loaded) {
    if (!this.img) {
      this.img = new Image();
      this.img.src = 'data:image/png;base64,' + this.text;
    }
    if (!this.img.complete && loaded) this.img.addEventListener('load', loaded, {once: true});
    return this.img;
  }
  textSize() {
    measure.font = `${TEXT_BASE}px ${FONT}`;
    const lines = this.text.split('\n'), k = this.fontPx / TEXT_BASE;
    return {w: max(...lines.map(l => measure.measureText(l).width)) * k, h: lines.length * TEXT_BASE * LINE * k};
  }
  /** Το ορθογώνιο του αντικειμένου χωρίς περιστροφή. */
  local() {
    if (this.tool === 'text') return {...this.first, ...this.textSize()};
    return this.boxed ? rectOf(this.first, this.last) : around(this.pts.map(([x, y]) => ({x, y})));
  }
  rotation() { return turn(centre(this.local()), this.angle); }
  bounds() {
    const r = grow(this.local(), this.tool === 'image' || this.tool === 'area' ? 0 : this.tool === 'text' ? 4 : this.width * 2.5 + 4);
    if (!this.angle) return r;
    const m = this.rotation();
    return around(corners(r).map(p => map(m, p)));
  }

  /** Τα σβησμένα ακολουθούν το αντικείμενο. */
  follow(m) { if (this.holes.length) this.holes = this.holes.map(h => by(m, h)); }
  shift(dx, dy) { this.pts = this.pts.map(([x, y, p]) => [x + dx, y + dy, p]); }
  move(dx, dy) { this.shift(dx, dy); this.follow(new DOMMatrix().translateSelf(dx, dy)); }
  through(m) { this.follow(m); this.pts = this.pts.map(([x, y, p]) => { const q = map(m, {x, y}); return [q.x, q.y, p]; }); }
  scaleFont(f) { this.width = max(-4, (this.fontPx * f - 14) / 2.5); }
  scale(o, f) {
    this.follow(new DOMMatrix().translateSelf(o.x, o.y).scaleSelf(f).translateSelf(-o.x, -o.y));
    this.pts = this.pts.map(([x, y, p]) => [o.x + (x - o.x) * f, o.y + (y - o.y) * f, p]);
    if (this.tool === 'text') this.scaleFont(f);
    else if (this.tool !== 'image') this.width = min(40, max(.5, this.width * f));
  }
  /** Μόνο πλάτος ή ύψος: m = η απεικόνιση, fx/fy στους άξονες πλαισίου στραμμένου κατά ang. Το πάχος δεν αλλάζει. */
  stretch(m, fx, fy, ang) {
    if (!this.boxed) return this.through(m);
    const place = () => { const r = this.local(); return this.rotation().translateSelf(r.x, r.y).scaleSelf(max(r.w, 1), max(r.h, 1)); };
    const c = centre(this.local()), to = map(m, c), was = place();
    this.resize(to, c, fx, fy, ang);
    this.follow(place().multiplySelf(was.invertSelf()));
  }
  resize(to, c, fx, fy, ang) {
    if (this.tool === 'text') {
      this.scaleFont(sqrt(fx * fy));
      const {w, h} = this.textSize();
      this.pts = [[to.x - w / 2, to.y - h / 2, this.pts[0][2]]];
      return;
    }
    const rel = ((this.angle - ang) % 180 + 180) % 180;
    const [sw, sh] = rel < 10 || rel > 170 ? [fx, fy] : rel > 80 && rel < 100 ? [fy, fx] : [sqrt(fx * fy), sqrt(fx * fy)];
    this.pts = this.pts.map(([x, y, p]) => [to.x + (x - c.x) * sw, to.y + (y - c.y) * sh, p]);
  }
  rotate(c, deg) {
    const m = turn(c, deg);
    if (!this.boxed) return this.through(m);
    const from = centre(this.local()), to = map(m, from);
    this.shift(to.x - from.x, to.y - from.y);
    this.follow(m);
    this.angle = ((this.angle + deg) % 360 + 360) % 360;
  }

  // ---------- σχεδίαση ----------
  /** dark: σκούρο φόντο· το μαύρο μελάνι φαίνεται λευκό (το χρώμα που αποθηκεύεται δεν αλλάζει). outline: χωρίς το γέμισμα. */
  draw(g, look = {}) {
    if (!this.holes.length) return this.ink(g, look);
    // σβησμένα σημεία: το αντικείμενο σχεδιάζεται χωριστά, αφαιρούνται, και μπαίνει στη θέση του
    const t = g.getTransform(), {ceil, floor} = Math, b = around(corners(this.bounds()).map(p => map(t, p)));
    const x = max(0, floor(b.x) - 1), y = max(0, floor(b.y) - 1);
    const w = min(g.canvas.width, ceil(b.x + b.w) + 1) - x, h = min(g.canvas.height, ceil(b.y + b.h) + 1) - y;
    if (w <= 0 || h <= 0) return;
    layer.canvas.width = w;
    layer.canvas.height = h;
    layer.setTransform(t.a, t.b, t.c, t.d, t.e - x, t.f - y);
    this.ink(layer, look);
    layer.globalCompositeOperation = 'destination-out';
    layer.lineCap = layer.lineJoin = 'round';
    for (const {m, r, pts} of this.holes) {
      layer.save();
      layer.transform(...m);
      layer.lineWidth = 2 * r;
      trace(layer, [...pts, pts.at(-1)].map(([x, y]) => ({x, y})));
      layer.stroke();
      layer.restore();
    }
    g.save();
    g.resetTransform();
    g.drawImage(layer.canvas, x, y);
    g.restore();
  }
  ink(g, {loaded, dark, outline}) {
    g.save();
    if (this.angle && this.boxed) { const m = this.rotation(); g.transform(m.a, m.b, m.c, m.d, m.e, m.f); }
    g.strokeStyle = g.fillStyle = dark && this.color.toUpperCase() === INK ? CHALK : this.color;
    g.lineCap = g.lineJoin = 'round';
    g.lineWidth = this.width;
    this.paint(g, loaded, !outline && this.fill);
    g.restore();
  }
  paint(g, loaded, fill) {
    const {tool, pts, width} = this, thick = p => width * (.4 + 1.2 * p);
    if (tool === 'marker') {
      g.globalAlpha = 110 / 255;
      g.lineWidth = width * 5;
      g.lineCap = 'butt';
      trace(g, pts.map(([x, y]) => ({x, y})));
      g.stroke();
    } else if (tool === 'pen') {
      if (pts.length === 1) {
        g.beginPath();
        g.arc(pts[0][0], pts[0][1], thick(pts[0][2]) / 2, 0, 2 * PI);
        g.fill();
      } else if (pts.every(p => abs(p[2] - pts[0][2]) < .005)) {          // ποντίκι: ομαλή καμπύλη από τα μέσα των τμημάτων
        g.lineWidth = thick(pts[0][2]);
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
        g.lineTo(this.last.x, this.last.y);
        g.stroke();
      } else {
        for (let i = 1; i < pts.length; i++) {                                 // γραφίδα: πάχος ανάλογα με την πίεση
          const [a, b] = [pts[i - 1], pts[i]];
          g.lineWidth = thick((a[2] + b[2]) / 2);
          g.beginPath();
          g.moveTo(a[0], a[1]);
          g.lineTo(b[0], b[1]);
          g.stroke();
        }
      }
    } else if (tool === 'area') {
      this.path(g);
      g.fill('evenodd');
    } else if (tool === 'image') {
      const img = this.image(loaded), r = this.local();
      if (img.complete && img.naturalWidth) g.drawImage(img, r.x, r.y, r.w, r.h);
    } else if (tool === 'text') {
      const k = this.fontPx / TEXT_BASE;
      g.translate(this.first.x, this.first.y);
      g.scale(k, k);
      g.font = `${TEXT_BASE}px ${FONT}`;
      g.textBaseline = 'alphabetic';
      this.text.split('\n').forEach((l, i) => g.fillText(l, 0, TEXT_BASE * (1.07 + i * LINE)));
    } else if (tool === 'line' || tool === 'arrow') {
      const {first: a, last: b} = this;
      trace(g, [a, b]);
      g.stroke();
      if (tool === 'arrow' && abs(a.x - b.x) + abs(a.y - b.y) > 2) {
        const t = atan2(b.y - a.y, b.x - a.x), L = 10 + width * 3;
        trace(g, [b, ...[-.4, .4].map(d => ({x: b.x - L * cos(t + d), y: b.y - L * sin(t + d)}))], true);
        g.fill();
        g.stroke();
      }
    } else {
      this.path(g);
      if (fill) { const ink = g.fillStyle; g.fillStyle = fill; g.fill(); g.fillStyle = ink; }
      g.stroke();
    }
  }

  /** Το περίγραμμα σχήματος, εικόνας ή περιοχής, χωρίς περιστροφή. */
  path(g) {
    const {tool} = this, r = this.local();
    if (tool === 'area') {
      g.beginPath();
      this.pts.forEach(([x, y, n], i) => i && this.pts[i - 1][2] === n ? g.lineTo(x, y) : g.moveTo(x, y));
    } else if (tool === 'ellipse') { g.beginPath(); g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 2 * PI); }
    else if (tool === 'rrect') { g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, min(r.w, r.h) * .22); }
    else trace(g, polygon(tool, r), true);
  }
  contains(p) {
    if (this.angle) p = map(this.rotation().invertSelf(), p);
    this.path(measure);
    return measure.isPointInPath(p.x, p.y, 'evenodd');
  }
  /** Το εμβαδόν μέσα από το περίγραμμα ενός σχήματος. */
  area() {
    const r = this.local(), w = max(1, r.w - this.width), h = max(1, r.h - this.width);
    if (this.tool === 'para') return h * (w - min(r.w * .25, r.h * .6));
    return w * h * ({ellipse: PI / 4, tri: .5}[this.tool] ?? 1);
  }

  /** Αγγίζει το αντικείμενο ο κύκλος ακτίνας r στο p; */
  hits(p, r) {
    if (!inside(grow(this.bounds(), r), p)) return false;
    if (this.tool === 'text' || this.tool === 'image') return inside(grow(this.local(), r), this.angle ? map(this.rotation().invertSelf(), p) : p);
    if ((this.fill || this.tool === 'area') && this.contains(p)) return true;
    if (this.angle && this.boxed) p = map(this.rotation().invertSelf(), p);
    const tol = r + this.width * (this.tool === 'marker' ? 2.5 : .8);
    const near = (a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      const t = L ? max(0, min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
      return hypot(a.x + t * dx - p.x, a.y + t * dy - p.y) <= tol;
    };
    if (this.tool === 'line' || this.tool === 'arrow') return near(this.first, this.last);
    if (!this.boxed) {
      const at = i => ({x: this.pts[i][0], y: this.pts[i][1]});
      return this.pts.length === 1 ? near(at(0), at(0)) : this.pts.some((_, i) => i && near(at(i - 1), at(i)));
    }
    const box = this.local();
    if (this.tool === 'ellipse') {                    // απόσταση από το περίγραμμα, κατά προσέγγιση
      const c = centre(box), a = max(box.w / 2, 1), b = max(box.h / 2, 1);
      return abs(hypot((p.x - c.x) / a, (p.y - c.y) / b) - 1) * min(a, b) <= tol;
    }
    return polygon(this.tool, box).some((a, i, all) => near(a, all[(i + 1) % all.length]));
  }

  // ---------- γόμα ----------
  /** Γραμμή χωρίς ό,τι πέφτει στον κύκλο (q, r): τα κομμάτια που μένουν, ή null αν δεν την αγγίζει. */
  cut(q, r) {
    if (!inside(grow(this.bounds(), r), q)) return null;
    const {tool, pts, width} = this, reach = p => r + (tool === 'pen' ? width * (.4 + 1.2 * p) : width) / 2;
    if (pts.length === 1) return hypot(pts[0][0] - q.x, pts[0][1] - q.y) <= reach(pts[0][2]) ? [] : null;
    const pieces = [];
    let piece = [pts[0]], touched = false;
    const close = () => { if (piece.length > 1) pieces.push(piece); piece = []; };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], [dx, dy] = [b[0] - a[0], b[1] - a[1]], [x, y] = [a[0] - q.x, a[1] - q.y];
      const A = dx * dx + dy * dy, B = x * dx + y * dy, D = B * B - A * (x * x + y * y - reach((a[2] + b[2]) / 2) ** 2);
      const from = (-B - sqrt(D)) / A, to = (-B + sqrt(D)) / A, at = t => a.map((v, k) => v + (b[k] - v) * t);
      if (!(D > 0 && A > 0 && to > 0 && from < 1)) { if (!piece.length) piece.push(a); piece.push(b); continue; }
      touched = true;
      if (from > 0) { if (!piece.length) piece.push(a); piece.push(at(from)); } else piece.pop();
      close();
      if (to < 1) piece = [at(to), b];
    }
    if (!touched) return null;
    const tip = piece.length > 1;                              // έμεινε το τέλος: εκεί είναι η μύτη του βέλους
    close();
    const long = p => p.reduce((sum, v, i) => i ? sum + hypot(v[0] - p[i - 1][0], v[1] - p[i - 1][1]) : 0, 0);
    return pieces.flatMap((p, i) => {
      const head = tool === 'arrow' && tip && i === pieces.length - 1, c = this.copy();
      if (long(p) < (head ? 10 + width * 3 : 1)) return [];
      c.pts = p;
      if (tool === 'arrow' && !head) c.tool = 'line';
      return [c];
    });
  }
  /** Έμεινε κάτι ορατό μετά τη γόμα; */
  get visible() {
    const b = grow(this.bounds(), 2), k = min(1, 500 / max(b.w, b.h)), c = document.createElement('canvas');
    c.width = max(1, b.w * k);
    c.height = max(1, b.h * k);
    const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
    this.draw(g);
    return g.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 40);
  }
}

/** Μία κίνηση της γόμας. Οι λεπτές γραμμές κόβονται σε κομμάτια· στα υπόλοιπα μένει μια τρύπα που τα ακολουθεί. */
export class Eraser {
  constructor(r) { this.r = r; this.step = 0; this.open = new Map(); }        // open: αντίγραφο -> η τρύπα που συνεχίζεται
  /** Από την προηγούμενη θέση ως το p· οι γραμμές που μένουν, ή οι ίδιες αν δεν άγγιξε τίποτα. */
  to(p, strokes) {
    const a = this.at ?? p, n = max(1, Math.ceil(hypot(p.x - a.x, p.y - a.y) / (this.r / 3)));
    for (let i = 1; i <= n; i++) strokes = this.dab({x: a.x + (p.x - a.x) * i / n, y: a.y + (p.y - a.y) * i / n}, strokes);
    this.at = p;
    return strokes;
  }
  dab(q, strokes) {
    this.step++;
    let touched = false;
    const out = strokes.flatMap(s => {
      if (['pen', 'line', 'arrow'].includes(s.tool)) {
        const pieces = s.cut(q, this.r);
        touched ||= !!pieces;
        return pieces ?? [s];
      }
      if (!s.hits(q, this.r)) return [s];
      touched = true;
      if (!this.open.has(s)) { s = s.copy(); s.holes = [...s.holes]; this.open.set(s, {step: -1}); }
      const o = this.open.get(s);
      if (o.step !== this.step - 1) s.holes.push(o.hole = {m: [1, 0, 0, 1, 0, 0], r: this.r, pts: []});
      const last = o.hole.pts.at(-1);
      if (!last || hypot(last[0] - q.x, last[1] - q.y) >= this.r / 5) o.hole.pts.push([q.x, q.y]);
      o.step = this.step;
      return [s];
    });
    return touched ? out : strokes;
  }
  /** Στο τέλος: φεύγουν όσα σβήστηκαν ολόκληρα. */
  end(strokes) { return strokes.filter(s => !this.open.has(s) || s.visible); }
}

function trace(g, points, close = false) {
  g.beginPath();
  points.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
  if (close) g.closePath();
}
function polygon(tool, r) {
  if (tool === 'tri') return [{x: r.x + r.w / 2, y: r.y}, {x: r.x + r.w, y: r.y + r.h}, {x: r.x, y: r.y + r.h}];
  if (tool !== 'para') return corners(r);
  const s = min(r.w * .25, r.h * .6);
  return [{x: r.x + s, y: r.y}, {x: r.x + r.w, y: r.y}, {x: r.x + r.w - s, y: r.y + r.h}, {x: r.x, y: r.y + r.h}];
}

/** Shift: γωνίες ανά 15° για γραμμές και βέλη, ίσες πλευρές για τα σχήματα. */
export function snap(a, b, tool) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (BOX_SHAPES.includes(tool)) {
    const s = max(abs(dx), abs(dy));
    return {x: a.x + (dx < 0 ? -s : s), y: a.y + (dy < 0 ? -s : s)};
  }
  const t = round(atan2(dy, dx) / (PI / 12)) * PI / 12, r = hypot(dx, dy);
  return {x: a.x + r * cos(t), y: a.y + r * sin(t)};
}

// ================= μοιρογνωμόνιο =================
/** Γωνία του v→b από την οριζόντια, σε ακέραιες μοίρες 0-359· με Shift ανά 15°. */
export function angleOf(v, b, shift) {
  const step = shift ? 15 : 1, a = (atan2(v.y - b.y, b.x - v.x) * 180 / PI + 360) % 360;
  return round(a / step) * step % 360;
}
/** Η γωνία ως απλά αντικείμενα: δύο πλευρές, τόξο και ετικέτα. */
export function angleParts(v, r, deg, color, width) {
  const at = (d, len) => [v.x + len * cos(rad(d)), v.y - len * sin(rad(d)), .5], top = [v.x, v.y, .5];
  const parts = [new Stroke('line', color, width, [top, at(0, r)]), new Stroke('line', color, width, [top, at(deg, r)])];
  const ra = max(14, min(46, r * .3)), n = max(2, Math.floor(deg / 4) + 1);
  if (deg > 0) parts.push(new Stroke('pen', color, max(1, width * .6), Array.from({length: n + 1}, (_, i) => at(deg * i / n, ra))));
  const [x, y] = at(deg / 2, ra + 16);
  parts.push(new Stroke('text', color, 1, [[x - 6, y - 12, .5]], deg + '°'));
  return parts;
}
/** Το διάφανο μοιρογνωμόνιο όσο σχεδιάζεται η γωνία (δεν αποθηκεύεται). */
export function drawProtractor(g, v, r, deg, zoom) {
  const R = max(r, 60), full = deg > 180, z = zoom;
  const at = (a, len) => ({x: v.x + len * cos(rad(a)), y: v.y - len * sin(rad(a))});
  g.save();
  g.strokeStyle = 'rgb(37 99 235 / .63)';
  g.lineWidth = 1.2 / z;
  g.beginPath();
  if (full) g.arc(v.x, v.y, R, 0, 2 * PI); else { g.arc(v.x, v.y, R, PI, 0); g.closePath(); }
  g.fillStyle = 'rgb(37 99 235 / .09)';
  g.fill();
  g.stroke();
  g.fillStyle = g.strokeStyle;
  g.font = `${max(9, 11 / z)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let a = 0; a < (full ? 360 : 181); a += 5) {
    trace(g, [at(a, R), at(a, R - (a % 30 ? a % 10 ? 5 : 9 : 14) / z)]);
    g.stroke();
    if (a % 30 === 0) { const q = at(a, R - 26 / z); g.fillText(a, q.x, q.y); }
  }
  g.restore();
}

// ================= φόντο =================
const lightness = colour => { const rgb = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16) / 255); return (max(...rgb) + min(...rgb)) / 2; };
export const isDark = (background, own) => own ? lightness(own) <= .55 : background > 2;
/** background: 0-2 λευκό, 3-5 πράσινος πίνακας· υπόλοιπο με 3: κενό, γραμμές, τετραγωνάκια. */
export function drawBackground(g, r, background, own, zoom) {
  const fill = own || (background > 2 ? '#1F3A2E' : '#FFFFFF');
  const line = isDark(background, own) ? 'rgb(255 255 255 / .16)' : own ? 'rgb(0 0 0 / .13)' : '#DCE3EA';
  g.fillStyle = fill;
  g.fillRect(r.x, r.y, r.w, r.h);
  g.strokeStyle = line;
  g.lineWidth = 1 / zoom;
  g.beginPath();
  // το μοτίβο είναι «κολλημένο» στη σελίδα και συνεχίζει όπου κι αν τη μετακινήσεις
  const rows = (step, from) => { for (let y = Math.floor((r.y - from) / step) * step + from; y < r.y + r.h; y += step) { g.moveTo(r.x, y); g.lineTo(r.x + r.w, y); } };
  if (background % 3 === 1) rows(32, 40);
  if (background % 3 === 2) {
    rows(24, 0);
    for (let x = Math.floor(r.x / 24) * 24; x < r.x + r.w; x += 24) { g.moveTo(x, r.y); g.lineTo(x, r.y + r.h); }
  }
  g.stroke();
}

// ================= πίνακας =================
/** Πίνακας με κέντρο το c, από απλά αντικείμενα. rows = 0: μονοδιάστατος (vertical: τα κελιά το ένα κάτω από το άλλο). */
export function tableParts(c, {rows, cols, name, indices, vertical}, color) {
  const cell = 46, one = !rows, down = one && vertical;
  const [R, C, cw] = down ? [cols, 1, cell * 1.6] : [rows || 1, cols, cell];
  const w = C * cw, h = R * cell, x0 = c.x - w / 2, y0 = c.y - h / 2;
  const text = (x, y, t, width = -1, col = '#64748B') => new Stroke('text', col, width, [[x, y, .5]], String(t));
  const out = [new Stroke('rect', color, 2, [[x0, y0, .5], [x0 + w, y0 + h, .5]])];
  for (let j = 1; j < C; j++) out.push(new Stroke('line', color, 1.4, [[x0 + j * cw, y0, .5], [x0 + j * cw, y0 + h, .5]]));
  for (let i = 1; i < R; i++) out.push(new Stroke('line', color, 1.4, [[x0, y0 + i * cell, .5], [x0 + w, y0 + i * cell, .5]]));
  if (indices) {
    if (!down) for (let j = 0; j < C; j++) out.push(text(x0 + j * cw + cw / 2 - 5, y0 - 22, j + 1));
    if (!one || down) for (let i = 0; i < R; i++) out.push(text(x0 - (down ? 26 : 22), y0 + i * cell + cell / 2 - 9, i + 1));
  }
  if (name) {
    out.push(down ? text(x0 + w / 2 - 6 * name.length, y0 - 40, name, 3, color)
      : text(x0 - (!one && indices ? 44 : 18) - 12 * name.length, one ? y0 + h / 2 - 14 : y0 - 34, name, 3, color));
  }
  return out;
}

// ================= αρχείο =================
export function readNotes(d) {
  const pages = (d.pages?.length ? d.pages : [[]]).map(p => ({strokes: p.map(Stroke.from)}));
  let bg = d.background ?? DEFAULT_BACKGROUND;
  if ('background' in d && (d.bg_version ?? 1) < BG_VERSION) bg = OLD_BACKGROUND[bg];
  return {pages, page: max(0, min(d.page ?? 0, pages.length - 1)), background: bg >= 0 && bg < BG_COUNT ? bg : DEFAULT_BACKGROUND,
    own: /^#[0-9a-f]{6}$/i.test(d.bg_color ?? '') ? d.bg_color : ''};
}
