// Οθόνη και δεξιά στήλη: μεταβλητές, πίνακας τιμών, οπτικοποίηση πινάκων.
import {el} from './dom.js';
import {drawArrays, traceView} from './watch.js';

const $ = id => document.getElementById(id);
export {el};

// ================= Οθόνη =================
const MAX_LINES = 3000, CARET = '▌';
const box = $('console');
let count = 0, queue = [], waitLine = null, scheduled = false;

function lineElement([text, kind, bold]) {
  const d = el('div', `ln ${kind}${bold ? ' b' : ''}`, text);
  d.dataset.n = ++count;
  return d;
}
export function flush() {
  scheduled = false;
  if (!queue.length) return;
  const skip = Math.max(0, queue.length - MAX_LINES);
  count += skip;
  widen(count + queue.length - skip);
  const f = document.createDocumentFragment();
  for (const l of queue.slice(skip)) f.append(lineElement(l));
  queue = [];
  box.append(f);
  while (box.childElementCount > MAX_LINES) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
}
export function write(lines, after) {
  queue.push(...lines);
  if (!scheduled) { scheduled = true; setTimeout(flush, 16); }
  if (!after) return;
  // ο διερμηνευτής συνεχίζει αφού ζωγραφιστούν οι γραμμές, αλλιώς σε ατέρμονο βρόχο η σελίδα δεν προλαβαίνει τη «Διακοπή»
  let done = false;
  const go = () => { if (!done) { done = true; after(); } };
  setTimeout(() => { requestAnimationFrame(() => setTimeout(go)); setTimeout(go, 500); }, 20);       // 500: καρτέλα στο παρασκήνιο
}
/** Η στήλη με τους αριθμούς γραμμών φαρδαίνει όταν δεν χωρούν (100.000 και πάνω). */
function widen(n) { box.style.setProperty('--digits', Math.max(5, String(n).length)); }
export function clearConsole() { widen(0); queue = []; count = 0; waitLine = null; box.replaceChildren(); }
export const consoleText = () => [...box.children].map(d => d.textContent).join('\n');
export function startWait(name) {
  flush();
  waitLine = lineElement([`⌨ ${name} = `, 'input', true]);
  waitLine.append(el('span', 'caret', CARET));
  box.append(waitLine);
  box.scrollTop = box.scrollHeight;
}
export function endWait(text) {
  if (!waitLine) return;
  if (text === null) { waitLine.remove(); count--; }
  else { waitLine.textContent = text; waitLine.classList.remove('b'); }
  waitLine = null;
}

// ================= δεδομένα από τον διερμηνευτή =================
const onlyChanges = $('only-changes'), direction = $('arrays-direction'), bars = $('arrays-bars');
const trace = traceView($('trace'), onlyChanges);
let view = {}, lastVars = new Map(), dirty = false, listener = () => {}, start = () => null;
onlyChanges.onchange = () => { trace.redraw(); refresh(); };
direction.onchange = bars.onchange = refresh;
/** Ό,τι έρχεται από τον διερμηνευτή πηγαίνει και στα παράθυρα (watch-window.js): f('reset') ή f('update', δεδομένα). */
export function onData(f) { listener = f; }
/** Τι δείχνει η καρτέλα «Μεταβλητές» πριν από την εκτέλεση, κάτω από το μήνυμα: f() → στοιχείο ή null. */
export function onStart(f) { start = f; }
/** Όλα όσα χρειάζεται ένα παράθυρο που μόλις άνοιξε. */
export const snapshot = () => ({trace: trace.all(), arrays: view.arrays, options: {only: onlyChanges.checked, direction: direction.value, bars: bars.checked}});
export const NOT_STARTED = 'Η εκτέλεση δεν έχει ξεκινήσει.';
export function resetPanels(message = NOT_STARTED) {
  trace.reset();
  view = {message};
  lastVars = new Map();
  refresh();
  listener('reset');
}
export function update(data) {
  if (data.trace) trace.update(data.trace);
  if (data.vars) view = data;
  refresh();
  listener('update', data);
}
export function refresh() {
  if (dirty) return;
  dirty = true;
  requestAnimationFrame(() => { dirty = false; renderVars(); renderTrace(); renderArrays(); });
}
function renderTrace() { if (!$('panel-trace').hidden) trace.render(); }
function renderArrays() { if (!$('panel-arrays').hidden) drawArrays($('arrays'), view.arrays, direction.value === 'v', bars.checked); }
export const traceTable = trace.table, copyTrace = trace.copy;

const empty = text => el('p', 'empty', text);

// ================= μεταβλητές =================
function renderVars() {
  const p = $('panel-vars');
  if (!view.vars) { p.replaceChildren(empty(view.message), ...[view.message === NOT_STARTED && start()].filter(Boolean)); return; }
  const {frame, stack, line, rows} = view.vars;
  const info = el('p', 'stack');
  info.append(el('b', '', 'Κλήσεις: '), stack.join(' → ') + (line ? `  ·  γραμμή ${line}` : ''));
  const table = el('table', 'grid'), body = el('tbody'), head = el('tr');
  for (const h of ['Όνομα', 'Τύπος', 'Τιμή']) head.append(el('th', '', h));
  const now = new Map();
  for (const [key, name, type, value] of rows) {
    const id = `${frame}/${key}`, tr = el('tr');
    // η ίδια θέση (π.χ. άνοιγμα της καρτέλας) δεν σβήνει την επισήμανση της τελευταίας αλλαγής
    const old = lastVars.get(id), changed = view.shown ? !!old?.changed : old !== undefined && old.value !== value;
    now.set(id, {value, changed});
    if (changed) tr.className = 'changed';
    tr.append(el('th', '', name), el('td', 'type', type), el('td', value === '–' ? 'none' : 'value', value));
    body.append(tr);
  }
  view.shown = true;
  lastVars = now;
  const thead = el('thead');
  thead.append(head);
  table.append(thead, body);
  p.replaceChildren(info, table);
}
