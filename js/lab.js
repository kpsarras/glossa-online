// AlgoLab: βιβλιοθήκη αλγορίθμων, νέα δεδομένα, σύγκριση. Αλγόριθμοι και μετρήσεις έρχονται από την Python (py/app/lab.py).
import {el} from './panels.js';

const $ = id => document.getElementById(id);
const SIZES = [10, 20, 50, 100, 200], NS = 'http://www.w3.org/2000/svg';
const INTRO = 'Τρέχει κάθε αλγόριθμο στα ίδια δεδομένα και μετρά πόσες συγκρίσεις και εγγραφές κάνει, για πίνακες διαφορετικού μεγέθους.';
const library = $('lab'), form = library.querySelector('form'), dialog = $('compare'), options = dialog.querySelector('form');
let app, info, last;

/** app: {store, ask(action, options), code(), load(code), replace(code)} */
export function setup(functions) {
  app = functions;
  last = {algo: 'bubble', n: 10, kind: 'Τυχαία', key: 'Υπάρχει στον πίνακα', ...app.store.get('lab')};
}
async function ask(action, data) {
  const r = await app.ask(action, data);
  if (r.error) throw new Error(r.error);
  return r;
}
const algo = id => info.algos.find(a => a.id === id);
async function prepare() {
  if (info) return;
  info = await ask('library');
  if (!algo(last.algo)) last.algo = info.algos[0].id;
  form.kind.append(...info.kinds.map(k => new Option(k)));
  form.key.append(...info.keys.map(k => new Option(k)));
  options.kind.append(...info.kinds.map(k => new Option(k)));
  options.metric.append(...Object.entries(info.metrics).map(([title, id]) => new Option(title, id)));
  for (const g of info.groups) {
    $('lab-list').append(el('h3', '', g.title));
    for (const a of g.ids.map(algo)) $('lab-list').append(choice('radio', 'algo', a.id, `${a.icon}  ${a.title}`));
  }
  for (const a of info.algos.filter(x => x.kind === 'sort' || x.kind === 'search')) $('c-algos').append(choice('checkbox', 'algos', a.id, a.title, true));
  for (const n of SIZES) $('c-sizes').append(choice('checkbox', 'sizes', n, n, true));
}
function choice(type, name, value, text, checked = false) {
  const label = el('label', 'check'), input = Object.assign(el('input'), {type, name, value, checked});
  label.append(input, ' ' + text);
  return label;
}

for (const b of document.querySelectorAll('.lab-close')) b.onclick = () => b.closest('dialog').close();

// ================= βιβλιοθήκη =================
let code = '', turn = 0;
async function preview() {
  const a = algo(last.algo), mine = ++turn;
  $('lab-title').textContent = a.title;
  $('lab-about').textContent = a.about;
  $('lab-note').textContent = a.note;
  $('lab-key').hidden = a.kind !== 'search';
  form.kind.disabled = !a.data;
  const r = await ask('code', last);
  if (mine !== turn) return;
  code = r.code;
  $('lab-code').textContent = code;
}
export async function openLibrary() {
  await prepare();
  form.n.value = last.n;
  form.kind.value = last.kind;
  form.key.value = last.key;
  form.querySelector(`[name=algo][value=${last.algo}]`).checked = true;
  await preview();
  library.returnValue = '';
  library.showModal();
  form.querySelector('[name=algo]:checked').focus();
}
form.onchange = () => {
  if (!form.n.checkValidity()) { form.n.reportValidity(); return; }
  last = {algo: form.querySelector('[name=algo]:checked').value, n: Number(form.n.value), kind: form.kind.value, key: form.key.value};
  app.store.set('lab', last);
  preview().catch(console.error);
};
$('lab-again').onclick = () => preview().catch(console.error);
form.onsubmit = async e => {
  if (e.submitter?.value !== 'load') return;
  e.preventDefault();
  if (Number(form.n.value) !== last.n) form.onchange();          // Enter μέσα στο πεδίο Ν
  while (!code.includes(`Ν = ${last.n}\n`)) await new Promise(r => setTimeout(r, 20));
  library.close();
  app.load(code);
};

/** Ξαναγράφει μόνο τη γραμμή «! Είσοδος». Αν ο κώδικας δεν είναι του AlgoLab, ανοίγει τη βιβλιοθήκη. */
export async function newData() {
  const r = await ask('data', {code: app.code(), kind: last.kind, key: last.key});
  if (r.code) await app.replace(r.code); else await openLibrary();
}

// ================= σύγκριση =================
let results = new Map(), sizes = [], run = 0;           // αλγόριθμος -> {Ν: μετρήσεις}
export async function openCompare() {
  await prepare();
  if (!dialog.open) dialog.showModal();
  category();
  show();
}
const chosen = name => [...options.querySelectorAll(`[name=${name}]:checked`)].filter(i => !i.closest('label').hidden).map(i => i.value);
function category() {
  for (const i of options.querySelectorAll('[name=algos]')) i.closest('label').hidden = algo(i.value).kind !== options.category.value;
  $('c-kind').hidden = options.category.value !== 'sort';
}
options.onchange = e => {
  if (e.target.name === 'category') {
    stop();
    category();
    results = new Map();
    $('c-status').textContent = '';
  }
  if (e.target.name === 'category' || e.target.name === 'metric') show();
};
function stop() { run++; $('c-run').disabled = false; }
dialog.onclose = () => { if ($('c-run').disabled) { stop(); $('c-status').textContent = ''; } };
new ResizeObserver(() => { if (dialog.open && results.size) drawChart(); }).observe($('c-chart'));

$('c-run').onclick = async () => {
  const ids = chosen('algos'), ns = chosen('sizes').map(Number), mine = ++run, kind = options.kind.value;
  if (!ids.length || !ns.length) { $('c-status').textContent = 'Διάλεξε τουλάχιστον έναν αλγόριθμο και ένα μέγεθος.'; return; }
  $('c-run').disabled = true;
  const found = new Map(ids.map(id => [id, {}]));
  try {
    for (const n of ns) for (const id of ids) {
      $('c-status').textContent = `Εκτελείται: ${algo(id).title}, Ν = ${n}…`;
      const r = await ask('measure', {algo: id, n, kind});
      if (mine !== run) return;
      found.get(id)[n] = r;
    }
    results = found;
    sizes = ns;
    $('c-status').textContent = 'Έτοιμο. Ίδια δεδομένα σε όλους.' + (algo(ids[0]).kind === 'search' ? ' Μέσος όρος 10 αναζητήσεων σε ταξινομημένο πίνακα.' : '');
    show();
  } catch (e) { if (mine === run) $('c-status').textContent = 'Σφάλμα: ' + e.message; }
  finally { if (mine === run) $('c-run').disabled = false; }
};

const number = v => v.toLocaleString('el-GR', {maximumFractionDigits: 1});
/** Το χρώμα ανήκει στον αλγόριθμο, όχι στη σειρά του: δεν αλλάζει όταν ξετσεκάρεις κάποιον άλλο. */
function series() {
  const metric = options.metric.value;
  return [...results].map(([id, byN]) => {
    const a = algo(id), slot = info.algos.filter(x => x.kind === a.kind).indexOf(a);
    return {title: a.title, slot, values: sizes.map(n => byN[n][metric])};
  });
}
function show() {
  const empty = !results.size;
  $('c-table').replaceChildren();
  $('c-chart').replaceChildren();
  $('c-insight').textContent = INTRO;
  if (empty) { $('c-chart').append(el('p', 'empty', 'Διάλεξε αλγορίθμους και πάτα «Σύγκριση».')); return; }
  drawChart();
  const table = el('table', 'grid'), head = el('tr'), body = el('tbody'), thead = el('thead');
  head.append(el('th', '', 'Αλγόριθμος'), ...sizes.map(n => el('th', '', `Ν = ${n}`)));
  for (const s of series()) {
    const tr = el('tr'), th = el('th');
    th.append(key(s.slot), s.title);
    tr.append(th, ...s.values.map(v => el('td', '', number(v))));
    body.append(tr);
  }
  thead.append(head);
  table.append(thead, body);
  $('c-table').append(table);
  insight();
}
/** Τι συμβαίνει όταν το Ν μεγαλώνει, και ποιος έκανε τα λιγότερα. */
function insight() {
  const p = $('c-insight'), all = series();
  if (sizes.length < 2) { p.textContent = 'Διάλεξε τουλάχιστον δύο μεγέθη Ν για να φανεί πώς μεγαλώνει το κόστος.'; return; }
  const [a, b] = sizes.slice(-2), times = v => '×' + v.toFixed(1).replace('.', ',');
  const parts = all.filter(s => s.values.at(-2) && s.values.at(-1)).flatMap((s, i) => [i ? ' · ' : '', el('b', '', s.title), ': ' + times(s.values.at(-1) / s.values.at(-2))]);
  const least = Math.min(...all.map(s => s.values.at(-1))), best = all.filter(s => s.values.at(-1) === least).map(s => s.title);
  p.replaceChildren(`Όταν το Ν μεγαλώνει από ${a} σε ${b} (×${number(b / a)}), η μέτρηση πολλαπλασιάζεται: `, ...parts, '.', el('br'),
    `Για Ν = ${b} τα λιγότερα: `, el('b', '', best.join(' και ')), '. Αν διπλασιάζεται το Ν και η μέτρηση γίνεται περίπου ×4, ο αλγόριθμος είναι «τετραγωνικός»· αν γίνεται ×2, «γραμμικός»· αν μεγαλώνει ελάχιστα, «λογαριθμικός».');
}

// ---------- γράφημα ----------
function shape(tag, attributes, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}
/** Το δείγμα της γραμμής στον πίνακα, στο υπόμνημα και στην ετικέτα του δείκτη. */
function key(slot) {
  const s = shape('svg', {width: 26, height: 10, class: 'c-key', 'aria-hidden': 'true'});
  s.append(shape('line', {x1: 1, x2: 25, y1: 5, y2: 5, class: `c-line s${slot}`}));
  return s;
}
/** Στρογγυλή κορυφή άξονα: 1, 2 ή 5 επί δύναμη του 10 ανά διάστημα. */
function step(max) {
  const raw = max / 4, power = 10 ** Math.floor(Math.log10(raw));
  return Math.max(1, [1, 2, 2.5, 5, 10].find(k => k * power >= raw) * power);
}
function drawChart() {
  const box = $('c-chart'), all = series(), W = Math.max(300, box.clientWidth), H = 260, L = 58, R = 18, T = 30, B = 42, w = W - L - R, h = H - T - B;
  const most = Math.max(1, ...all.flatMap(s => s.values)), by = step(most), top = Math.ceil(most / by) * by;
  const x = n => L + w * n / Math.max(...sizes), y = v => T + h - h * v / top;
  const svg = shape('svg', {viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', tabindex: 0, 'aria-label': `${options.metric.selectedOptions[0].text} ανά πλήθος στοιχείων. Οι τιμές είναι και στον πίνακα.`});
  for (let v = 0; v <= top + by / 2; v += by) {
    svg.append(shape('line', {x1: L, x2: L + w, y1: y(v), y2: y(v), class: v ? 'c-grid' : 'c-axis'}), shape('text', {x: L - 8, y: y(v) + 4, 'text-anchor': 'end'}, number(v)));
  }
  let edge = -99;
  for (const n of [...sizes].reverse()) if (Math.abs(x(n) - edge) > 22) { svg.append(shape('text', {x: x(n), y: T + h + 17, 'text-anchor': 'middle'}, n)); edge = x(n); }
  svg.append(shape('text', {x: L, y: 14}, options.metric.selectedOptions[0].text), shape('text', {x: L + w / 2, y: H - 6, 'text-anchor': 'middle'}, 'Πλήθος στοιχείων Ν'));
  const cross = shape('line', {y1: T, y2: T + h, class: 'c-cross', visibility: 'hidden'});
  svg.append(cross);
  for (const s of all) {
    svg.append(shape('polyline', {points: sizes.map((n, i) => `${x(n)},${y(s.values[i])}`).join(' '), class: `c-line s${s.slot}`}));
    sizes.forEach((n, i) => svg.append(shape('circle', {cx: x(n), cy: y(s.values[i]), r: 4, class: `c-dot s${s.slot}`})));
  }
  const legend = el('div', 'c-legend'), tip = el('div', 'c-tip');
  for (const s of all) { const i = el('span'); i.append(key(s.slot), s.title); legend.append(i); }
  tip.hidden = true;
  let at = -1;
  const point = i => {
    at = i;
    tip.hidden = i < 0;
    cross.setAttribute('visibility', i < 0 ? 'hidden' : 'visible');
    if (i < 0) return;
    cross.setAttribute('x1', x(sizes[i]));
    cross.setAttribute('x2', x(sizes[i]));
    tip.replaceChildren(el('div', 'sub', `Ν = ${sizes[i]}`), ...all.map(s => { const d = el('div'); d.append(key(s.slot), el('b', '', number(s.values[i])), ' ' + s.title); return d; }));
    const left = x(sizes[i]) + 12;
    tip.style.left = Math.max(0, left + tip.offsetWidth > W ? x(sizes[i]) - 12 - tip.offsetWidth : left) + 'px';
    tip.style.top = legend.offsetHeight + T + 'px';
  };
  const nearest = e => { const px = e.clientX - svg.getBoundingClientRect().left; return sizes.reduce((b, n, i) => Math.abs(x(n) - px) < Math.abs(x(sizes[b]) - px) ? i : b, 0); };
  svg.onpointermove = svg.onpointerdown = e => point(nearest(e));
  svg.onpointerleave = svg.onblur = () => point(-1);
  svg.onfocus = () => { if (at < 0 && svg.matches(':focus-visible')) point(sizes.length - 1); };
  svg.onkeydown = e => {
    const d = {ArrowLeft: -1, ArrowRight: 1}[e.key];
    if (d) { e.preventDefault(); point(Math.min(sizes.length - 1, Math.max(0, at + d))); }
  };
  box.replaceChildren(legend, svg, tip);
}
