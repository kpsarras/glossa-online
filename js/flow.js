// Διάγραμμα ροής: τα σχήματα έρχονται έτοιμα (θέσεις, χρώματα) από το app/flowchart.py και εδώ γίνονται SVG.
import {FLOW_FONTS} from './fonts.js';
import {el} from './panels.js';
import {download} from './download.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const holder = $('flow'), pick = $('flow-block'), problem = $('flow-error');
let blocks = [], highlightColor = '', current = 0, line = null, svg = null, zoom = 1, auto = true, lineClicked = () => {};

export const onLine = f => { lineClicked = f; };

export function draw(block, title) {
  const s = document.createElementNS(NS, 'svg'), [x, y, w, h] = block.box;
  const node = (parent, tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    parent.append(e);
    return e;
  };
  s.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  s.setAttribute('width', w);
  s.setAttribute('height', h);
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', 'Διάγραμμα ροής: ' + title);
  for (const i of block.items) {
    if (i.text !== undefined) {
      const t = node(s, 'text', {x: i.x, y: i.y, fill: i.fill, 'pointer-events': 'none'}, i.text);
      t.style.font = FLOW_FONTS[i.font];
      t.style.whiteSpace = 'pre';
      continue;
    }
    const p = node(s, 'path', {d: i.d, fill: i.fill, stroke: i.stroke, 'stroke-width': i.width, 'stroke-linejoin': 'round'});
    if (i.line) {
      p.dataset.line = i.line;
      p.dataset.lines = (i.lines ?? []).join(' ');
      node(p, 'title', {}, `Γραμμή ${i.line}: κλικ για μετάβαση στον κώδικα`);
    }
  }
  return s;
}

export function show(data) {
  problem.hidden = !data.error;
  holder.classList.toggle('old', !!data.error);
  if (data.error) {
    problem.textContent = `Το διάγραμμα θα ενημερωθεί όταν διορθωθεί το λάθος${data.line ? ` στη γραμμή ${data.line}` : ''}: ${data.error}`;
    return;
  }
  const old = blocks[current]?.title;
  blocks = data.blocks;
  highlightColor = data.highlight;
  current = Math.max(0, blocks.findIndex(b => b.title === old));
  pick.replaceChildren(...blocks.map((b, i) => new Option(b.title, i)));
  render();
  highlight(line);
}
function render() {
  pick.value = current;
  svg = draw(blocks[current], blocks[current].title);
  const x = holder.scrollLeft, y = holder.scrollTop;
  holder.replaceChildren(svg);
  if (auto) fitWidth(); else setZoom(zoom);
  holder.scrollTo(x, y);
}
pick.onchange = () => { current = Number(pick.value); render(); holder.scrollTo(0, 0); mark(); };

// ================= η εντολή που εκτελείται =================
export function highlight(n) {
  line = n;
  if (!blocks.length) return;
  const i = n ? blocks.findIndex(b => b.from <= n && n <= b.to) : -1;
  if (i >= 0 && i !== current) { current = i; render(); }
  mark();
}
function mark() {
  for (const p of svg.querySelectorAll('.now')) { p.classList.remove('now'); p.style.fill = ''; }
  if (!line) return;
  const now = svg.querySelectorAll(`[data-lines~="${line}"]`);
  for (const p of now) { p.classList.add('now'); p.style.fill = highlightColor; }
  if (now.length) reveal(now[0]);
}
function reveal(p) {
  const a = p.getBoundingClientRect(), b = holder.getBoundingClientRect(), mx = 40, my = 60;
  const move = (lo, hi, from, to, m) => (hi - lo + 2 * m > to - from || lo < from + m ? lo - from - m : hi > to - m ? hi - to + m : 0);
  holder.scrollBy(move(a.left, a.right, b.left, b.right, mx), move(a.top, a.bottom, b.top, b.bottom, my));
}

// ================= ζουμ και μετακίνηση =================
function setZoom(z) {
  zoom = Math.min(4, Math.max(.1, z));
  if (!svg) return;
  svg.setAttribute('width', blocks[current].box[2] * zoom);
  svg.setAttribute('height', blocks[current].box[3] * zoom);
}
function fitWidth() { if (holder.clientWidth) setZoom(Math.min(1, Math.max(.55, holder.clientWidth / blocks[current].box[2]))); }
export function zoomBy(f, x = holder.clientWidth / 2, y = holder.clientHeight / 2) {
  const old = zoom, left = holder.scrollLeft, top = holder.scrollTop;
  auto = false;
  setZoom(zoom * f);
  const k = zoom / old;
  holder.scrollTo((left + x) * k - x, (top + y) * k - y);
}
export function fit() {
  if (!svg) return;
  const [, , w, h] = blocks[current].box;
  auto = false;
  setZoom(Math.min(1, (holder.clientWidth - 2) / w, (holder.clientHeight - 2) / h));
}
export function fullSize() { auto = false; setZoom(1); }
new ResizeObserver(() => { if (auto && svg) fitWidth(); }).observe(holder);

holder.addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const r = holder.getBoundingClientRect();
  zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
}, {passive: false});

let drag = null, moved = false;
holder.addEventListener('pointerdown', e => {
  moved = false;
  if (e.pointerType === 'mouse' && e.button === 0 && e.target !== holder) drag = {x: e.clientX, y: e.clientY, left: holder.scrollLeft, top: holder.scrollTop};
});
addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!moved && Math.hypot(dx, dy) < 5) return;
  moved = true;
  holder.classList.add('drag');
  holder.scrollTo(drag.left - dx, drag.top - dy);
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { drag = null; holder.classList.remove('drag'); });
holder.addEventListener('click', e => {
  const p = e.target.closest('[data-line]');
  if (p && !moved) lineClicked(Number(p.dataset.line));
});

// ================= εικόνα =================
/** Το τμήμα που φαίνεται, ξανασχεδιασμένο για χαρτί: άσπρο φόντο, φωτεινά χρώματα, χωρίς φωτισμένη εντολή. */
async function paper(ask) {
  const data = await ask(), block = data.blocks[current], s = draw(block, block.title);
  const [x, y, w, h] = block.box, white = document.createElementNS(NS, 'rect');
  for (const [k, v] of Object.entries({x, y, width: w, height: h, fill: '#FFFFFF'})) white.setAttribute(k, v);
  s.prepend(white);
  return {name: 'διάγραμμα_' + block.name, w, h, blob: new Blob([new XMLSerializer().serializeToString(s)], {type: 'image/svg+xml'})};
}
async function png({w, h, blob}) {
  const url = URL.createObjectURL(blob), img = new Image(), canvas = el('canvas');
  try {
    img.src = url;
    await img.decode();
    const scale = Math.min(2, 16000 / Math.max(w, h), Math.sqrt(6e7 / (w * h)));       // όρια των browser στον καμβά
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error('το διάγραμμα είναι πολύ μεγάλο')), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
export async function copyImage(ask) {
  if (!blocks.length) return false;
  await navigator.clipboard.write([new ClipboardItem({'image/png': paper(ask).then(png)})]);
  return true;
}
export async function saveImage(ask, type) {
  if (!blocks.length) return;
  const p = await paper(ask);
  download(type === 'svg' ? p.blob : await png(p), `${p.name}.${type}`);
}
