// Το Πρόχειρο: σημειώσεις με γραφίδα, δάχτυλο ή ποντίκι, σε δικό του παράθυρο. Όπως το app/sketch.py των Windows.
import {BG_VERSION, CHALK, Eraser, INK, SHAPES, Stroke, angleOf, angleParts, centre, drawBackground, drawProtractor, grow, inside, isDark, map, readNotes,
  rectOf, snap, tableParts, turn, unite} from './sketch-model.js';
import {filled} from './sketch-fill.js';
import {A4, pdf} from './pdf.js';
import {download} from './download.js';

const $ = id => document.getElementById(id);
const TOOLS = [
  ['select', 'Επιλογή', 'V', 'κλικ σε αντικείμενο ή πλαίσιο γύρω από πολλά. Λαβές για μέγεθος, πλάτος, ύψος και περιστροφή. Delete σβήνει, Ctrl+C αντιγράφει'],
  ['pen', 'Πένα', 'P', 'ελεύθερο γράψιμο, με γραφίδα ανάλογα με την πίεση'],
  ['marker', 'Μαρκαδόρος', 'M', 'ημιδιάφανη υπογράμμιση'],
  ['eraser', 'Γόμα', 'E', 'σβήνει μόνο όπου ακουμπά· για ολόκληρο αντικείμενο, επίλεξέ το και πάτα Delete'],
  ['fill', 'Γέμισμα', 'F', 'κλικ μέσα σε σχήμα, κελί πίνακα ή κλειστή γραμμή, για να γεμίσει με το χρώμα'],
  ['line', 'Χάρακας', 'L', 'ευθεία γραμμή (Shift: ανά 15°)'],
  ['angle', 'Μοιρογνωμόνιο', 'G', 'πάτα στην κορυφή και σύρε· η γωνία μετριέται από την οριζόντια (Shift: ανά 15°)'],
  ['arrow', 'Βέλος', 'A', 'Shift: ανά 15°'],
  ['rect', 'Ορθογώνιο', 'R', 'Shift: τετράγωνο'],
  ['ellipse', 'Έλλειψη', 'O', 'Shift: κύκλος'],
  ['rrect', 'Στρογγυλεμένο ορθογώνιο', 'U', 'Shift: τετράγωνο'],
  ['para', 'Πλάγιο παραλληλόγραμμο', 'Q', 'π.χ. είσοδος ή έξοδος διαγράμματος ροής'],
  ['tri', 'Τρίγωνο', 'I', 'Shift: ίση βάση και ύψος'],
  ['text', 'Κείμενο', 'T', 'κλικ για να γράψεις· κλικ σε υπάρχον κείμενο για διόρθωση'],
  ['hand', 'Μετακίνηση', 'H', 'μετακίνηση της σελίδας (και με ροδέλα, μεσαίο κουμπί ή δύο δάχτυλα)'],
];
const COLORS = [INK, '#1D4ED8', '#DC2626', '#15803D', '#EA580C', '#7C3AED'];
const MARKER_COLORS = ['#FDE047', '#86EFAC', '#F9A8D4', '#93C5FD', '#FDBA74', '#C4B5FD'];
const BACKGROUNDS = ['Λευκό - κενό', 'Λευκό - γραμμές', 'Λευκό - τετραγωνάκια', 'Πράσινο - κενό', 'Πράσινο - γραμμές', 'Πράσινο - τετραγωνάκια'];
const BG_SWATCHES = ['#FFFFFF', '#FFFBEB', '#F0F9FF', '#F5F3FF', '#1F3A2E', '#1E293B', '#111827'];
const PALETTES = {ink: COLORS, marker: MARKER_COLORS, fill: MARKER_COLORS};
// όσα εικονίδια δεν υπάρχουν στα Windows
const ICONS = {
  fill: '<path d="M4 12.5 L11.5 5 L18.5 12 L11 19.5 a1.6 1.6 0 0 1 -2.2 0 L4 14.7 a1.6 1.6 0 0 1 0 -2.2 Z" fill="#FDE68A" stroke="#B45309" stroke-width="1.3"/><path d="M11.5 5 L9 2.5" stroke="currentColor" stroke-width="1.5"/><path d="M20.6 15 c1.2 1.8 1.8 2.8 1.8 3.7 a1.8 1.8 0 0 1 -3.6 0 c0 -.9 .6 -1.9 1.8 -3.7 Z" fill="#3B82F6"/>',
  cross: '<path d="M12 4 V20 M4 12 H20" stroke="currentColor" stroke-width="1.8"/>',
  arrow_cursor: '<path d="M7 3.5 V18 L10.6 14.6 L13 20 L15.4 19 L13 13.7 H18 Z" fill="currentColor" stroke="currentColor" stroke-width="1"/>',
};
const BLUE = '#2563EB', HANDLE = 14;
const CURSORS = {select: 'default', text: 'text', hand: 'grab'};          // στα υπόλοιπα, ό,τι διάλεξε ο χρήστης

// ================= κατάσταση =================
const canvas = $('board'), g = canvas.getContext('2d');
let notes = readNotes({}), undo = [], redo = [];               // αναίρεση: [σελίδα, τα αντικείμενά της πριν]
let tool = 'pen', pointer = stored('sketch-pointer') === 'default' ? 'default' : 'crosshair';
const colors = {ink: COLORS[0], marker: MARKER_COLORS[0], fill: MARKER_COLORS[3]};
const paletteOf = name => name === 'marker' || name === 'fill' ? name : 'ink';
let zoom = 1, offset = {x: 0, y: 0};
let selection = [], groupFrame = null;                         // πλαίσιο ομάδας που περιστράφηκε: {of: selection, r, ang}
let action = null, hover = null, cache = null, penSeen = false;
const page = () => notes.pages[notes.page];
const widths = {pen: 3, marker: 4, eraser: 4, ...stored('sketch-widths')};
const penWidth = () => Number($('size').value), eraserRadius = () => 6 + penWidth() * 2.5;

function stored(key) { try { return JSON.parse(localStorage.getItem('glossa-online/' + key)); } catch { return null; } }
function store(key, value) { try { localStorage.setItem('glossa-online/' + key, JSON.stringify(value)); } catch { /* ιδιωτική περιήγηση */ } }

let messageTimer;
function say(text) {
  $('message').textContent = text;
  $('message').hidden = false;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { $('message').hidden = true; }, 5000);
}

/** Νέα αντικείμενα στη σελίδα, με βήμα αναίρεσης. before: όπως ήταν πριν από την ενέργεια. */
function commit(strokes, before = page().strokes) {
  undo.push([page(), before]);
  if (undo.length > 200) undo.shift();
  redo = [];
  page().strokes = strokes;
  changed();
}
function travel(from, to) {
  const step = from.pop();
  if (!step) return;
  to.push([step[0], step[0].strokes]);
  step[0].strokes = step[1];
  notes.page = notes.pages.indexOf(step[0]);
  changed();
}
function changed() {
  if (selection.some(s => !page().strokes.includes(s))) select(selection.filter(s => page().strokes.includes(s)));
  repaint(true);
  refreshButtons();
  saveSoon();
}
function select(items) { selection = items; groupFrame = null; repaint(true); }

// ================= προβολή =================
const toPage = p => ({x: (p.x - offset.x) / zoom, y: (p.y - offset.y) / zoom});
const view = () => rectOf(toPage({x: 0, y: 0}), toPage({x: canvas.clientWidth, y: canvas.clientHeight}));
function setZoom(z, anchor = {x: canvas.clientWidth / 2, y: canvas.clientHeight / 2}) {
  const p = toPage(anchor);
  zoom = Math.max(.25, Math.min(4, z));
  offset = {x: anchor.x - p.x * zoom, y: anchor.y - p.y * zoom};
  $('zoom').textContent = Math.round(zoom * 100) + '%';
  repaint(true);
}
function pan(dx, dy) { offset = {x: offset.x + dx, y: offset.y + dy}; repaint(true); }

// ================= πλαίσιο επιλογής =================
/** Το πλαίσιο της επιλογής χωρίς περιστροφή (r) και η γωνία του. Μια ομάδα κρατά τη γωνία της μέχρι να αλλάξει η επιλογή. */
function frame() {
  if (!selection.length) return null;
  const [s] = selection;
  if (selection.length === 1 && s.boxed) return {r: grow(s.local(), s.tool === 'text' || s.tool === 'image' ? 8 : s.width * 2 + 8), ang: s.angle};
  if (groupFrame?.of === selection) return groupFrame;
  return {r: grow(unite(selection.map(x => x.bounds())), 4), ang: 0};
}
const turned = f => turn(centre(f.r), f.ang);
function handles(f) {
  const {x, y, w, h} = f.r, all = {rotate: {x: x + w / 2, y: y - 28 / zoom}, scale: {x: x + w, y: y + h}};
  if (selection.length > 1 || selection[0].tool !== 'text') Object.assign(all, {sx: {x: x + w, y: y + h / 2}, sy: {x: x + w / 2, y: y + h}});
  return all;
}
/** Τι πιάνει ο δείκτης στο πλαίσιο της επιλογής: λαβή, 'inside' ή null. */
function grab(p, touch) {
  const f = frame();
  if (!f) return null;
  const q = map(turned(f).invertSelf(), p), reach = (touch ? 20 : 12) / zoom;
  for (const [name, at] of Object.entries(handles(f))) if (Math.hypot(q.x - at.x, q.y - at.y) <= reach) return name;
  return inside(f.r, q) ? 'inside' : null;
}
function pick(p) {
  return page().strokes.findLast(s => {
    if (!s.boxed) return s.hits(p, 7 / zoom);
    return inside(grow(s.local(), 6), s.angle ? map(s.rotation().invertSelf(), p) : p);
  });
}

// ================= σχεδίαση =================
let frameId = 0;
function repaint(all = false) {
  if (all) cache = null;
  frameId ||= requestAnimationFrame(() => { frameId = 0; paint(); });
}
const redrawImages = () => repaint(true), dark = () => isDark(notes.background, notes.own);
function paint() {
  const dpr = devicePixelRatio, w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; cache = null; }
  const look = {loaded: redrawImages, dark: dark()}, moving = action?.orig ? selection : [];
  if (!cache) {
    cache = document.createElement('canvas');
    cache.width = w;
    cache.height = h;
    const c = cache.getContext('2d');
    c.setTransform(zoom * dpr, 0, 0, zoom * dpr, offset.x * dpr, offset.y * dpr);
    drawBackground(c, view(), notes.background, notes.own, zoom);
    for (const s of page().strokes) if (!moving.includes(s)) s.draw(c, look);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(cache, 0, 0);
  g.setTransform(zoom * dpr, 0, 0, zoom * dpr, offset.x * dpr, offset.y * dpr);
  for (const s of moving) s.draw(g, look);
  if (action?.stroke) {
    if (action.stroke.tool === 'angle') {
      const [v, r, deg] = angleNow();
      drawProtractor(g, v, r, deg, zoom);
      for (const s of angleParts(v, r, deg, action.stroke.color, action.stroke.width)) s.draw(g, look);
    } else action.stroke.draw(g, look);
  }
  if (selection.length) paintFrame(frame());
  placeSelectionBar();
  g.lineWidth = 1 / zoom;
  g.setLineDash([4 / zoom, 3 / zoom]);
  if (action?.band) {
    const b = action.band;
    g.strokeStyle = BLUE;
    g.fillStyle = 'rgb(37 99 235 / .12)';
    g.fillRect(b.x, b.y, b.w, b.h);
    g.strokeRect(b.x, b.y, b.w, b.h);
  }
  if (hover && (tool === 'eraser' || action?.erase)) {
    g.strokeStyle = 'rgb(120 120 120 / .8)';
    g.beginPath();
    g.arc(hover.x, hover.y, eraserRadius(), 0, 7);
    g.stroke();
  }
  g.setLineDash([]);
}
function paintFrame(f) {
  const m = turned(f), {x, y, w, h} = f.r, all = handles(f), z = zoom;
  g.save();
  g.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  g.strokeStyle = BLUE;
  g.lineWidth = 1.4 / z;
  g.setLineDash([5 / z, 3 / z]);
  g.strokeRect(x, y, w, h);
  g.setLineDash([]);
  g.beginPath();
  g.moveTo(x + w / 2, y);
  g.lineTo(all.rotate.x, all.rotate.y);
  g.stroke();
  g.fillStyle = BLUE;
  g.strokeStyle = '#fff';
  for (const [name, p] of Object.entries(all)) {
    const a = HANDLE / z * (name === 'scale' ? 1 : .85);
    g.beginPath();
    if (name === 'rotate') g.arc(p.x, p.y, 8 / z, 0, 7); else g.rect(p.x - a / 2, p.y - a / 2, a, a);
    g.fill();
    g.stroke();
  }
  g.beginPath();
  g.arc(all.rotate.x, all.rotate.y, 4.5 / z, .5, 5.2);
  g.stroke();
  g.restore();
}

// ================= δείκτης: ποντίκι, γραφίδα, δάχτυλα =================
const fingers = new Map();
const spot = e => { const r = canvas.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
const pressure = e => e.pointerType === 'pen' ? Math.max(.05, Math.min(1, e.pressure)) : .5;

canvas.onpointerdown = e => {
  e.preventDefault();
  canvas.focus({preventScroll: true});
  closeMenu();
  const at = spot(e), touch = e.pointerType === 'touch';
  if (e.pointerType === 'pen') penSeen = true;
  if (touch) {
    fingers.set(e.pointerId, at);
    if (fingers.size === 2) { cancel(); action = {pinch: pinch()}; }
  }
  if (action) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* ο δείκτης έφυγε κιόλας */ }
  // αφού φανεί γραφίδα, το δάχτυλο μόνο μετακινεί τη σελίδα (η παλάμη δεν γράφει)
  if (e.button === 1 || tool === 'hand' || touch && penSeen) { action = {id: e.pointerId, pan: at}; canvas.style.cursor = 'grabbing'; return; }
  if (e.button !== 0 && e.button !== 5) return;
  press(toPage(at), pressure(e), e.shiftKey, e.button === 5 || e.buttons & 32, touch);
  if (action) action.id = e.pointerId;
};
canvas.onpointermove = e => {
  const at = spot(e);
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, at);
  if (action?.pinch) return pinchMove();
  if (action && action.id !== e.pointerId) return;
  if (action?.pan) { pan(at.x - action.pan.x, at.y - action.pan.y); action.pan = at; return; }
  hover = toPage(at);
  const many = action?.stroke && e.getCoalescedEvents?.();        // όλα τα ενδιάμεσα σημεία, για ομαλή γραμμή
  for (const x of many?.length ? many : [e]) drag(toPage(spot(x)), pressure(x), e.shiftKey);
  if (!action && tool === 'select') canvas.style.cursor = cursorAt(hover);
  if (action || tool === 'eraser') repaint();
};
canvas.onpointerup = e => {
  fingers.delete(e.pointerId);
  if (action?.pinch) { if (!fingers.size) action = null; return; }
  if (action?.id === e.pointerId) release();
};
canvas.onpointercancel = e => {
  fingers.delete(e.pointerId);
  if (action?.pinch ? !fingers.size : action?.id === e.pointerId) cancel();
};
canvas.onpointerleave = () => { if (!action) { hover = null; repaint(); } };
canvas.oncontextmenu = e => e.preventDefault();
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const k = e.deltaMode ? 30 : 1, dx = e.deltaX * k, dy = e.deltaY * k;
  if (e.ctrlKey || e.metaKey) setZoom(zoom * Math.exp(Math.max(-150, Math.min(150, -dy)) * .0014 * (Math.abs(dy) < 30 ? 5 : 1)), spot(e));
  else if (e.shiftKey && !dx) pan(-dy, 0);
  else pan(-dx, -dy);
}, {passive: false});

function pinch() {
  const [a, b] = [...fingers.values()];
  return {mid: {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))};
}
function pinchMove() {
  if (fingers.size !== 2) return;
  const old = action.pinch, now = action.pinch = pinch();
  pan(now.mid.x - old.mid.x, now.mid.y - old.mid.y);
  setZoom(zoom * now.d / old.d, now.mid);
}
/** Αφήνει την ενέργεια στη μέση (π.χ. μπήκε δεύτερο δάχτυλο), όπως ήταν πριν. */
function cancel() {
  const a = action;
  action = null;
  if (a?.before) {
    const chosen = selection.map(s => page().strokes.indexOf(s));
    page().strokes = a.before;
    select(a.orig ? chosen.map(i => a.before[i]) : []);
  }
  resetCursor();
  repaint(true);
}

function press(p, pr, shift, tail, touch) {
  if (tail || tool === 'eraser') { action = {erase: new Eraser(eraserRadius()), before: page().strokes}; hover = p; drag(p, pr, shift); return; }
  if (tool === 'select') return pressSelect(p, shift, touch);
  if (tool === 'text') { action = {text: p}; return; }          // το παράθυρο ανοίγει αφού σηκωθεί η γραφίδα
  if (tool === 'fill') { action = {fill: p}; return; }
  const at = [p.x, p.y, pr];
  action = {stroke: new Stroke(tool, colors[paletteOf(tool)], penWidth(), SHAPES.includes(tool) || tool === 'angle' ? [at, at] : [at])};
  repaint();
}
function drag(p, pr, shift) {
  if (!action) return;
  const s = action.stroke;
  if (action.mode) dragSelect(p, shift);
  else if (action.erase) {
    const keep = action.erase.to(p, page().strokes);
    if (keep !== page().strokes) { page().strokes = keep; repaint(true); }
  } else if (s && SHAPES.includes(s.tool)) {
    const b = shift ? snap(s.first, p, s.tool) : p;
    s.pts[1] = [b.x, b.y, pr];
  } else if (s?.tool === 'angle') { s.pts[1] = [p.x, p.y, pr]; action.shift = shift; }
  else if (s && Math.hypot(p.x - s.last.x, p.y - s.last.y) >= 1.2) s.pts.push([p.x, p.y, pr]);
}
function angleNow() {
  const {first: v, last: b} = action.stroke;
  return [v, Math.hypot(b.x - v.x, b.y - v.y), angleOf(v, b, action.shift)];
}
function release() {
  const a = action, s = a.stroke;
  if (s) {
    const tiny = (SHAPES.includes(s.tool) || s.tool === 'angle') && Math.hypot(s.first.x - s.last.x, s.first.y - s.last.y) < 3;
    const made = tiny ? [] : s.tool === 'angle' ? angleParts(...angleNow(), s.color, s.width) : [s];
    action = null;
    if (made.length) commit([...page().strokes, ...made]); else repaint();
    return;
  }
  action = null;
  if (a.erase && page().strokes !== a.before) commit(a.erase.end(page().strokes), a.before);
  else if (a.fill) {
    const next = filled(page().strokes, a.fill, colors.fill);
    if (next) commit(next); else say('Η περιοχή δεν είναι κλειστή. Κλείσε το περίγραμμα και ξαναδοκίμασε.');
  } else if (a.text) editText(a.text);
  else if (a.mode === 'band') {
    const near = grow(a.band, 30);
    const found = page().strokes.filter(x => { const b = x.bounds(); return inside(a.band, centre(b)) && inside(near, b) && inside(near, {x: b.x + b.w, y: b.y + b.h}); });
    select([...new Set([...selection, ...found])]);
  } else if (a.mode && a.moved) commit(page().strokes, a.before);
  else repaint(true);
  resetCursor();
}

// ---------- επιλογή: μετακίνηση, μέγεθος, περιστροφή ----------
/** Αντίγραφα των επιλεγμένων, ώστε η αναίρεση να κρατά τα παλιά αμετάβλητα. */
function detach() {
  const copies = new Map(selection.map(s => [s, s.copy()])), kept = groupFrame?.of === selection ? groupFrame : null;
  page().strokes = page().strokes.map(s => copies.get(s) ?? s);
  selection = selection.map(s => copies.get(s));
  groupFrame = kept && {...kept, of: selection};
}
function pressSelect(p, shift, touch) {
  let mode = grab(p, touch);
  if (mode === 'inside') mode = selection.length > 1 || selection.includes(pick(p)) ? 'move' : null;
  if (!mode) {
    const hit = pick(p);
    if (hit) { select(shift ? [...new Set([...selection, hit])] : [hit]); mode = 'move'; }
    else { if (!shift) select([]); action = {mode: 'band', from: p, band: {...p, w: 0, h: 0}}; return; }
  }
  const before = page().strokes;
  detach();
  action = {mode, from: p, before, orig: selection.map(s => s.copy()), frame: frame(), centre: centre(unite(selection.map(s => s.bounds()))), rotated: !!groupFrame};
  repaint(true);
}
function dragSelect(p, shift) {
  const a = action, d = {x: p.x - a.from.x, y: p.y - a.from.y};
  if (a.mode === 'band') { a.band = rectOf(a.from, p); return; }
  if (!a.moved && Math.hypot(d.x, d.y) * zoom < 2) return;         // απλό κλικ
  a.moved = true;
  const {r, ang} = a.frame, t = turned(a.frame), q = map(turned(a.frame).invertSelf(), p);
  const each = change => selection.forEach((s, i) => { s.reset(a.orig[i]); change(s); });
  if (a.mode === 'move') {
    each(s => s.move(d.x, d.y));
    if (a.rotated) groupFrame = {of: selection, r: {...r, x: r.x + d.x, y: r.y + d.y}, ang};
  } else if (a.mode === 'scale') {                                  // προβολή του δείκτη στη διαγώνιο· η απέναντι γωνία μένει ακίνητη
    const f = Math.max(.05, ((q.x - r.x) * r.w + (q.y - r.y) * r.h) / Math.max(r.w ** 2 + r.h ** 2, 1)), fixed = map(t, r);
    each(s => s.scale(fixed, f));
    if (a.rotated) {
      const w = r.w * f, h = r.h * f, half = map(turn({x: 0, y: 0}, ang), {x: w / 2, y: h / 2});
      groupFrame = {of: selection, r: {x: fixed.x + half.x - w / 2, y: fixed.y + half.y - h / 2, w, h}, ang};
    }
  } else if (a.mode === 'rotate') {
    const c = a.centre, angle = v => Math.atan2(v.y - c.y, v.x - c.x) * 180 / Math.PI;
    let deg = angle(p) - angle(a.from);
    if (shift) deg = Math.round(deg / 15) * 15;
    each(s => s.rotate(c, deg));
    if (selection.length > 1 || !selection[0].boxed) {
      const from = centre(r), to = map(turn(c, deg), from);
      groupFrame = {of: selection, r: {...r, x: r.x + to.x - from.x, y: r.y + to.y - from.y}, ang: (ang + deg) % 360};
    }
  } else {                                                          // μόνο πλάτος (sx) ή μόνο ύψος (sy)
    const one = a.orig.length === 1 && a.orig[0].boxed, box = one ? a.orig[0].local() : a.rotated ? r : grow(r, -4);
    const right = v => v.x + v.w, low = v => v.y + v.h;
    const fx = a.mode === 'sx' ? Math.max(.05, (q.x - (right(r) - right(box)) - box.x) / Math.max(box.w, 1)) : 1;
    const fy = a.mode === 'sy' ? Math.max(.05, (q.y - (low(r) - low(box)) - box.y) / Math.max(box.h, 1)) : 1;
    const m = DOMMatrix.fromMatrix(t).translateSelf(box.x, box.y).scaleSelf(fx, fy).translateSelf(-box.x, -box.y).multiplySelf(turned(a.frame).invertSelf());
    each(s => s.stretch(m, fx, fy, ang));
    if (a.rotated) {
      const n = {x: box.x, y: box.y, w: box.w * fx, h: box.h * fy}, to = map(t, centre(n));
      groupFrame = {of: selection, r: {...n, x: to.x - n.w / 2, y: to.y - n.h / 2}, ang};
    }
  }
}
function cursorAt(p) {
  const what = grab(p);
  if (what === 'rotate') return 'pointer';
  if (what === 'scale') return 'nwse-resize';
  if (what === 'sx' || what === 'sy') { const side = frame().ang % 180; return (what === 'sy') !== (side > 45 && side < 135) ? 'ns-resize' : 'ew-resize'; }
  return what === 'inside' || pick(p) ? 'move' : 'default';
}
const resetCursor = () => { canvas.style.cursor = CURSORS[tool] ?? pointer; };

function removeSelected() {
  if (selection.length) commit(page().strokes.filter(s => !selection.includes(s)));
}
function changeSelected(change) {
  const before = page().strokes;
  detach();
  change(selection);
  commit(page().strokes, before);
}
function nudge(dx, dy) {
  if (!selection.length) return;
  changeSelected(all => all.forEach(s => s.move(dx, dy)));
  if (groupFrame) groupFrame.r = {...groupFrame.r, x: groupFrame.r.x + dx, y: groupFrame.r.y + dy};
}
function addSelected(items) {
  setTool('select');
  commit([...page().strokes, ...items]);
  select(items);
}

// ================= κείμενο, πίνακας =================
/** Ανοίγει ένα παράθυρο διαλόγου· true αν πατήθηκε το κουμπί του. */
const ask = dialog => new Promise(resolve => {
  dialog.returnValue = '';
  dialog.onclose = () => { resolve(dialog.returnValue === 'ok'); canvas.focus(); };
  dialog.showModal();
});
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close('');
$('text').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('text').close('ok'); } };

async function editText(p) {
  const old = page().strokes.findLast(s => s.tool === 'text' && inside(s.bounds(), p)), field = $('text-value');
  field.value = old?.text ?? '';
  const answer = ask($('text'));
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
  if (!await answer || field.value === (old?.text ?? '')) return;
  const text = field.value, blank = !text.trim();
  if (!old) { if (!blank) commit([...page().strokes, new Stroke('text', colors.ink, penWidth(), [[p.x, p.y, .5]], text)]); return; }
  const next = new Stroke('text', old.color, old.width, old.pts, text, old.angle);
  commit(page().strokes.flatMap(s => s !== old ? [s] : blank ? [] : [next]));
}

const form = $('table').querySelector('form');
form.onchange = () => { form.rows.disabled = form.kind.value === '1'; form.vertical.disabled = form.kind.value !== '1'; };
form.onchange();
async function askTable() {
  if (!await ask($('table'))) return;
  addSelected(tableParts(centre(view()), {rows: form.kind.value === '1' ? 0 : Number(form.rows.value), cols: Number(form.cols.value),
    name: form.elements.name.value.trim(), indices: form.indices.checked, vertical: !!form.vertical.value}, colors.ink));
}

// ================= εικόνες, αντιγραφή, επικόλληση =================
function drawing(r, background, strokes, k = 1) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(r.w * k);
  c.height = Math.ceil(r.h * k);
  const x = c.getContext('2d');
  x.setTransform(k, 0, 0, k, -r.x * k, -r.y * k);
  if (background) drawBackground(x, r, notes.background, notes.own, 1);
  for (const s of strokes) s.draw(x, {dark: background && dark()});
  return c;
}
const blobOf = (c, type = 'image/png') => new Promise((resolve, reject) => c.toBlob(b => b ? resolve(b) : reject(new Error('η εικόνα είναι πολύ μεγάλη')), type, .95));
const loaded = strokes => Promise.all(strokes.filter(s => s.tool === 'image').map(s => s.image().decode().catch(() => {})));

/** Όλη η σελίδα: ό,τι φαίνεται τώρα, και ό,τι δεν φαίνεται. */
const extent = strokes => unite([{x: 0, y: 0, w: canvas.clientWidth, h: canvas.clientHeight}, ...strokes.map(s => grow(s.bounds(), 20))]);
const numbered = () => notes.pages.length > 1 ? `Πρόχειρο ${notes.page + 1}` : 'Πρόχειρο';
async function savePage() {
  const {strokes} = page(), name = numbered();
  await loaded(strokes);
  download(await blobOf(drawing(extent(strokes), true, strokes)), name + '.png');
  say('Η σελίδα κατέβηκε ως εικόνα στις Λήψεις.');
}
/** Κάθε σελίδα σε ένα φύλλο Α4, όρθιο ή πλαγιαστό· το φόντο συνεχίζει ώστε να γεμίσει το φύλλο. */
async function savePdf(pages, name) {
  const sheets = [];
  for (const {strokes} of pages) {
    await loaded(strokes);
    const r = extent(strokes), ratio = r.w > r.h ? A4.long / A4.short : A4.short / A4.long;
    if (r.w / r.h > ratio) r.h = r.w / ratio; else r.w = r.h * ratio;
    const c = drawing(r, true, strokes, Math.min(2, Math.sqrt(12e6 / (r.w * r.h))));
    sheets.push({jpeg: await blobOf(c, 'image/jpeg'), w: c.width, h: c.height});
  }
  download(await pdf(sheets), name + '.pdf');
  say(sheets.length > 1 ? `Κατέβηκε PDF με ${sheets.length} σελίδες στις Λήψεις.` : 'Η σελίδα κατέβηκε ως PDF στις Λήψεις.');
}

/* Ο browser δεν αφήνει δική μας μορφή στο πρόχειρο του συστήματος. Εκεί πάει η εικόνα (για Word, PowerPoint) και εδώ κρατάμε
   τα αντικείμενα: αν η εικόνα που επικολλάται είναι η ίδια, μπαίνουν τα αντικείμενα. */
let copied = null;
async function copySelected() {
  if (!selection.length) return;
  const chosen = page().strokes.filter(s => selection.includes(s)), r = unite(chosen.map(s => s.bounds()));
  copied = {items: chosen.map(s => s.toJSON()), times: 0, image: null};
  const image = loaded(chosen).then(() => { copied.image = drawing(r, false, chosen); return blobOf(copied.image); });
  try {
    await navigator.clipboard.write([new ClipboardItem({'image/png': image})]);
    say('Αντιγράφηκε. Επικόλληση με Ctrl+V, εδώ ή σε άλλο πρόγραμμα.');
  } catch { say('Αντιγράφηκε για επικόλληση μέσα στο Πρόχειρο.'); copied.only = true; }
}
function sameImage(a, b) {
  if (!a || a.width !== b.width || a.height !== b.height) return false;
  const [x, y] = [a, b].map(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
  let wrong = 0;
  for (let i = 3; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) > 3) wrong++;
  return wrong < x.length / 4 * .001;
}
function pasteCopied() {
  const items = copied.items.map(Stroke.from), c = centre(unite(items.map(s => s.bounds())));
  const to = hover && inside(view(), hover) ? {x: hover.x - c.x, y: hover.y - c.y} : {x: 24 * ++copied.times, y: 24 * copied.times};
  for (const s of items) s.move(to.x, to.y);
  addSelected(items);
}
const pastePoint = () => { const v = view(); return hover ?? {x: v.x + 40, y: v.y + 40}; };
async function pasteImage(blob) {
  const url = URL.createObjectURL(blob), img = new Image();
  img.src = url;
  try { await img.decode(); } catch { say('Αυτή η εικόνα δεν διαβάζεται.'); return; } finally { URL.revokeObjectURL(url); }
  const at = pastePoint(), v = view(), w = img.naturalWidth || 300, h = img.naturalHeight || 300;
  const k = Math.min(1, Math.max(v.x + v.w - at.x - 20, 200) / w, Math.max(v.y + v.h - at.y - 20, 150) / h);
  const c = document.createElement('canvas'), small = w * h > 4e6 ? k : 1;        // οι πολύ μεγάλες μικραίνουν στην αποθήκευση
  c.width = Math.round(w * small);
  c.height = Math.round(h * small);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  if (copied && sameImage(copied.image, c)) return pasteCopied();
  const s = new Stroke('image', '#000000', 1, [[at.x, at.y, 0], [at.x + w * k, at.y + h * k, 0]], c.toDataURL('image/png').split(',')[1]);
  await s.image().decode();
  addSelected([s]);
}
function pasteText(text) {
  const at = pastePoint();
  addSelected([new Stroke('text', colors.ink, tool === 'select' ? widths.pen : penWidth(), [[at.x, at.y, .5]], text.replace(/\r\n?/g, '\n').trimEnd())]);
}
addEventListener('paste', e => {
  if (document.querySelector('dialog[open]')) return;
  e.preventDefault();
  const file = [...e.clipboardData.files].find(f => f.type.startsWith('image/')), text = e.clipboardData.getData('text/plain');
  if (copied?.only) pasteCopied();
  else if (file) pasteImage(file);
  else if (text.trim()) pasteText(text);
  else if (copied) pasteCopied();
  else say('Δεν υπάρχει κείμενο ή εικόνα για επικόλληση.');
});
async function pasteButton() {
  hover = null;
  if (copied?.only) return pasteCopied();
  let items;
  try { items = await navigator.clipboard.read(); } catch { say('Πάτα Ctrl+V για επικόλληση.'); return; }
  for (const i of items) {
    const type = i.types.find(t => t.startsWith('image/'));
    if (type) return pasteImage(await i.getType(type));
  }
  for (const i of items) if (i.types.includes('text/plain')) { const t = await (await i.getType('text/plain')).text(); if (t.trim()) return pasteText(t); }
  say('Δεν υπάρχει κείμενο ή εικόνα για επικόλληση.');
}
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
  if (f) { hover = toPage(spot(e)); pasteImage(f); }
});

// ================= εργαλεία και χρώματα =================
function setTool(name) {
  tool = name;
  if (name !== 'select' && name !== 'hand') $('size').value = widths[name] ?? 3;
  if (name !== 'select' && selection.length) select([]);
  for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.tool === name);
  resetCursor();
  refreshSwatches();
  repaint();
}
$('size').oninput = () => {
  if (tool === 'select' || tool === 'hand') return;
  widths[tool] = penWidth();
  store('sketch-widths', widths);
};
const shown = c => c === INK && dark() ? CHALK : c;
function refreshSwatches() {
  const kind = paletteOf(tool), now = colors[kind];
  [...$('swatches').querySelectorAll('.swatch')].forEach((b, i) => {
    const c = PALETTES[kind][i];
    b.dataset.color = c;
    b.style.setProperty('--swatch', shown(c));
    b.setAttribute('aria-pressed', c.toLowerCase() === now.toLowerCase());
  });
  $('colour').value = now;
}
function setColor(c) {
  colors[paletteOf(tool)] = c;
  if (tool === 'select') recolour(c);
  if (tool === 'eraser') setTool('pen');
  refreshSwatches();
}
function recolour(c) {
  if (selection.some(s => s.tool !== 'image')) changeSelected(all => { for (const s of all) if (s.tool !== 'image') s.color = c; });
}
const refill = c => changeSelected(all => { for (const s of all) if (s.closed) s.fill = c; });

/** Τα χρώματα δίπλα στην επιλογή: γραμμή ή κείμενο, και γέμισμα για τα σχήματα. */
let barOf = null;
function placeSelectionBar() {
  const bar = $('selection-bar'), items = selection.filter(s => s.tool !== 'image');
  bar.hidden = !items.length || !!action;
  if (bar.hidden) { barOf = null; return; }
  if (barOf !== selection) { barOf = selection; fillSelectionBar(items); }
  const f = frame(), m = turned(f), {x, y, w, h} = f.r;
  const at = [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y - 40 / zoom]].map(([X, Y]) => map(m, {x: X, y: Y}));
  const xs = at.map(p => p.x * zoom + offset.x), ys = at.map(p => p.y * zoom + offset.y), low = Math.max(...ys) + 14, high = Math.min(...ys) - bar.offsetHeight - 8;
  const top = low + bar.offsetHeight < canvas.clientHeight ? low : high > 0 ? high : canvas.clientHeight - bar.offsetHeight - 8;
  bar.style.top = canvas.offsetTop + Math.max(8, top) + 'px';
  bar.style.left = Math.max(8, Math.min((Math.min(...xs) + Math.max(...xs) - bar.offsetWidth) / 2, innerWidth - bar.offsetWidth - 8)) + 'px';
}
function fillSelectionBar(items) {
  const shapes = items.filter(s => s.closed), same = values => values.every(v => v === values[0]) ? values[0].toLowerCase() : null;
  const pale = items.every(s => s.tool === 'marker' || s.tool === 'area');
  const row = (label, palette, now, change, none) => {
    const box = document.createElement('div'), title = document.createElement('span');
    title.textContent = label;
    box.append(title);
    for (const c of none ? ['', ...palette] : palette) {
      const b = document.createElement('button');
      b.className = 'swatch' + (c ? '' : ' none');
      b.title = c ? `${label}: ${c}` : 'Χωρίς γέμισμα';
      b.setAttribute('aria-label', b.title);
      if (c) b.style.setProperty('--swatch', none ? c : shown(c));
      b.setAttribute('aria-pressed', c.toLowerCase() === now);
      b.onclick = () => change(c);
      box.append(b);
    }
    const other = Object.assign(document.createElement('input'), {type: 'color', title: label + ': άλλο χρώμα', value: now || palette[0]});
    other.setAttribute('aria-label', other.title);
    other.onchange = () => change(other.value);
    box.append(other);
    return box;
  };
  $('selection-bar').replaceChildren(row('Χρώμα', pale ? MARKER_COLORS : COLORS, same(items.map(s => s.color)), recolour));
  if (shapes.length) $('selection-bar').append(row('Γέμισμα', MARKER_COLORS, same(shapes.map(s => s.fill)), refill, true));
}
function setPointer(kind) {
  pointer = kind;
  store('sketch-pointer', kind);
  for (const b of document.querySelectorAll('[data-pointer]')) b.setAttribute('aria-pressed', b.dataset.pointer === kind);
  resetCursor();
}
function setBackground(index, own) {
  notes.background = index;
  notes.own = own;
  closeMenu();
  changed();
}
const closeMenu = () => { $('bg-menu').hidden = $('save-menu').hidden = true; };
function openMenu(m, button) {
  const r = button.getBoundingClientRect(), open = m.hidden;
  closeMenu();
  m.hidden = !open;
  m.style.top = r.bottom + 4 + 'px';
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
}

// ================= σελίδες =================
function goPage(d) {
  if (!notes.pages[notes.page + d]) return;
  notes.page += d;
  select([]);
  changed();
}
function deletePage() {
  if (page().strokes.length && !confirm(`Να διαγραφεί η σελίδα ${notes.page + 1} με ό,τι έχει γραμμένο;`)) return;
  const gone = page();
  notes.pages.splice(notes.page, 1);
  if (!notes.pages.length) notes.pages.push({strokes: []});
  notes.page = Math.min(notes.page, notes.pages.length - 1);
  undo = undo.filter(([p]) => p !== gone);
  redo = redo.filter(([p]) => p !== gone);
  select([]);
  changed();
}
function refreshButtons() {
  const off = {undo: !undo.length, redo: !redo.length, clear: !page().strokes.length, prev: !notes.page, next: notes.page === notes.pages.length - 1,
    'del-page': notes.pages.length === 1 && !page().strokes.length};
  for (const [name, value] of Object.entries(off)) document.querySelector(`[data-do="${name}"]`).disabled = value;
  $('page').textContent = `Σελίδα ${notes.page + 1} / ${notes.pages.length}`;
  $('background').value = notes.background;
  refreshSwatches();
}

// ================= ενέργειες και πλήκτρα =================
const actions = {
  undo: () => travel(undo, redo),
  redo: () => travel(redo, undo),
  paste: pasteButton,
  clear() { if (page().strokes.length) commit([]); },
  prev: () => goPage(-1),
  next: () => goPage(1),
  'add-page'() { notes.pages.splice(++notes.page, 0, {strokes: []}); select([]); changed(); },
  'del-page': deletePage,
  'zoom-in': () => setZoom(zoom * 1.2),
  'zoom-out': () => setZoom(zoom / 1.2),
  'zoom-reset'() { offset = {x: 0, y: 0}; setZoom(1, {x: 0, y: 0}); },
  'own-colour': () => openMenu($('bg-menu'), document.querySelector('[data-do=own-colour]')),
  'save-menu'() {
    document.querySelector('[data-do="pdf-all"]').hidden = notes.pages.length < 2;
    openMenu($('save-menu'), document.querySelector('[data-do=save-menu]'));
  },
  table: askTable,
  fullscreen: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
  save: () => { closeMenu(); return savePage(); },
  pdf: () => { closeMenu(); return savePdf([page()], numbered()); },
  'pdf-all': () => { closeMenu(); return savePdf(notes.pages, 'Πρόχειρο'); },
  delete: removeSelected,
  copy: copySelected,
  all() { setTool('select'); select([...page().strokes]); },
  escape() { closeMenu(); select([]); },
  left: () => nudge(-5, 0), right: () => nudge(5, 0), up: () => nudge(0, -5), down: () => nudge(0, 5),
};
async function act(name) {
  if (action) return;                                        // στη μέση μιας γραμμής
  try { await actions[name](); }
  catch (e) { console.error(e); say('Δεν έγινε: ' + e.message); }
}
// Ctrl+N και Ctrl+T τα κρατά ο browser για τον εαυτό του
const KEYS = {'Ctrl+Z': 'undo', 'Ctrl+Y': 'redo', 'Ctrl+Shift+Z': 'redo', 'Ctrl+Delete': 'clear', PageUp: 'prev', PageDown: 'next', 'Alt+N': 'add-page', 'Alt+T': 'table',
  'Ctrl+Minus': 'zoom-out', 'Ctrl+NumpadSubtract': 'zoom-out', 'Ctrl+Equal': 'zoom-in', 'Ctrl+Shift+Equal': 'zoom-in', 'Ctrl+NumpadAdd': 'zoom-in', 'Ctrl+Digit0': 'zoom-reset', 'Ctrl+Numpad0': 'zoom-reset',
  F11: 'fullscreen', 'Ctrl+S': 'save', Delete: 'delete', Backspace: 'delete', 'Ctrl+C': 'copy', 'Ctrl+A': 'all', Escape: 'escape',
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down'};
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  const letter = e.code.replace(/^Key/, ''), key = (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + letter;
  const field = e.target.closest?.('select, input');
  if (field && !e.ctrlKey && !e.metaKey && /^(Arrow|Page|Key)/.test(e.code)) return;          // βελάκια και γράμματα σε λίστα ή πάχος
  const t = TOOLS.find(x => x[2] === key);
  if (t && !action) { e.preventDefault(); setTool(t[0]); }
  else if (KEYS[key]) { e.preventDefault(); act(KEYS[key]); }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do], [data-tool], [data-color], [data-own], [data-pointer]');
  if (!e.target.closest('.menu, [data-do=own-colour], [data-do=save-menu]')) closeMenu();
  if (!b) return;
  if (b.dataset.do) act(b.dataset.do);
  else if (b.dataset.tool) setTool(b.dataset.tool);
  else if (b.dataset.pointer) setPointer(b.dataset.pointer);
  else if (b.dataset.color) setColor(b.dataset.color);
  else setBackground(notes.background, b.dataset.own);
});

// ================= αποθήκευση στον browser =================
// IndexedDB: οι εικόνες δεν χωρούν στο localStorage. Αν το Πρόχειρο είναι ανοιχτό και αλλού, ενημερώνεται κι εκεί.
const channel = new BroadcastChannel('glossa-online-sketch');
const database = new Promise((resolve, reject) => {
  const r = indexedDB.open('glossa-online-sketch', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('notes');
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
database.catch(() => {});
async function inStore(mode, work) {
  const t = (await database).transaction('notes', mode), r = work(t.objectStore('notes'));
  return new Promise((resolve, reject) => { t.oncomplete = () => resolve(r.result); t.onerror = t.onabort = () => reject(t.error); });
}
let saveTimer = 0;
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
async function saveNow() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = 0;
  const data = {pages: notes.pages.map(p => p.strokes.map(s => s.toJSON())), page: notes.page, background: notes.background, bg_version: BG_VERSION, bg_color: notes.own};
  try { await inStore('readwrite', s => s.put(data, 'notes')); channel.postMessage('saved'); }
  catch (e) { console.error(e); say('Οι σημειώσεις δεν αποθηκεύονται σε αυτόν τον browser. Κράτησέ τες ως εικόνα.'); }
}
async function loadNotes() {
  const data = await inStore('readonly', s => s.get('notes'));
  if (data && !saveTimer && !action) {
    notes = readNotes(data);
    undo = [];
    redo = [];
    select([]);
  }
  refreshButtons();
}
channel.onmessage = () => loadNotes().catch(console.error);
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
addEventListener('storage', e => { if (e.key === 'glossa-online/settings') document.documentElement.dataset.theme = stored('settings')?.theme ?? 'light'; });

// ================= εκκίνηση =================
const icons = {...await (await fetch('data/sketch-icons.json')).json(), ...ICONS};
const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
for (const [id, label, key, tip] of TOOLS) {
  const b = document.createElement('button');
  b.dataset.tool = id;
  b.title = `${label} (${key}): ${tip}`;
  b.setAttribute('aria-label', label);
  b.innerHTML = svg(id);
  $('tools').append(b);
}
for (const b of document.querySelectorAll('[data-icon]')) { b.innerHTML = svg(b.dataset.icon); b.setAttribute('aria-label', b.title); }
for (const c of COLORS) {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.setAttribute('aria-label', 'Χρώμα ' + (COLORS.indexOf(c) + 1));
  $('swatches').append(b);
}
const other = Object.assign(document.createElement('input'), {type: 'color', id: 'colour', title: 'Άλλο χρώμα', onchange: () => setColor($('colour').value)});
$('swatches').append(other);
BACKGROUNDS.forEach((name, i) => $('background').append(new Option(name, i)));
$('background').onchange = () => { setBackground(Number($('background').value), ''); canvas.focus(); };
for (const c of BG_SWATCHES) {
  const b = document.createElement('button');
  b.dataset.own = c;
  b.className = 'swatch';
  b.title = c;
  b.style.setProperty('--swatch', c);
  $('bg-swatches').append(b);
}
$('bg-colour').onchange = () => setBackground(notes.background, $('bg-colour').value);
document.querySelector('[data-do=fullscreen]').hidden = !document.fullscreenEnabled;
new ResizeObserver(() => repaint(true)).observe(canvas);
setPointer(pointer);
setTool('pen');
refreshButtons();
try { await loadNotes(); } catch (e) { console.error(e); say('Οι παλιές σημειώσεις δεν διαβάστηκαν.'); }
canvas.focus();
document.body.dataset.ready = '1';
