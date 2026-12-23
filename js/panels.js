// Οθόνη και δεξιά στήλη: μεταβλητές, πίνακας τιμών, οπτικοποίηση πινάκων.
const $ = id => document.getElementById(id);
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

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
export function clearConsole() { queue = []; count = 0; waitLine = null; box.replaceChildren(); }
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
let trace, view = {}, lastVars = new Map(), dirty = false, traceStale = true;
export function resetPanels(message) {
  trace = {columns: [], rows: [], truncated: 0};
  view = {message};
  lastVars = new Map();
  traceStale = true;
  $('trace').replaceChildren();
  refresh();
}
export function update(data) {
  if (data.trace) {
    if (data.trace.columns.length !== trace.columns.length) traceStale = true;
    trace.columns = data.trace.columns;
    trace.truncated = data.trace.truncated;
    trace.rows.push(...data.trace.rows);
  }
  if (data.vars) view = data;
  refresh();
}
export function refresh() {
  if (dirty) return;
  dirty = true;
  requestAnimationFrame(() => { dirty = false; renderVars(); renderTrace(); renderArrays(); });
}

const empty = text => el('p', 'empty', text);

// ================= μεταβλητές =================
function renderVars() {
  const p = $('panel-vars');
  if (!view.vars) { p.replaceChildren(empty(view.message)); return; }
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

// ================= πίνακας τιμών =================
const onlyChanges = $('only-changes');
onlyChanges.onchange = () => { traceStale = true; refresh(); };

const traceCells = r => [String(r.line), ...trace.columns.map((_, i) => r.cells[i] ?? (onlyChanges.checked ? '' : r.rest[i] ?? '')), r.out];
const traceHead = () => ['Γραμμή', ...trace.columns, 'Έξοδος'];

function renderTrace() {
  if ($('panel-trace').hidden) return;
  const holder = $('trace');
  if (!trace.rows.length) { holder.replaceChildren(empty('Εδώ γράφεται μία γραμμή για κάθε εντολή που αλλάζει κάτι.')); traceStale = true; return; }
  let body = holder.querySelector('tbody');
  if (traceStale || !body) {
    const table = el('table', 'grid trace'), thead = el('thead'), tr = el('tr');
    for (const h of traceHead()) tr.append(el('th', '', h));
    thead.append(tr);
    body = el('tbody');
    table.append(thead, body);
    holder.replaceChildren(table);
    traceStale = false;
  }
  body.querySelector('.last')?.classList.remove('last');
  const f = document.createDocumentFragment();
  for (const r of trace.rows.slice(body.childElementCount)) {
    const tr = el('tr');
    traceCells(r).forEach((c, i) => tr.append(el(i ? 'td' : 'th', i > 0 && i <= trace.columns.length && r.cells[i - 1] === undefined ? 'same' : '', c)));
    f.append(tr);
  }
  const added = f.childElementCount;
  body.append(f);
  body.lastElementChild.classList.add('last');
  if (trace.truncated && !holder.querySelector('.note')) holder.append(el('p', 'note', `Καταγράφηκαν οι πρώτες ${trace.truncated} γραμμές.`));
  if (added) holder.scrollTop = holder.scrollHeight;
}
export const traceTable = () => ({head: traceHead(), rows: trace.rows.map(traceCells), truncated: trace.truncated});
export async function copyTrace() {
  if (!trace.rows.length) return false;
  const rows = [traceHead(), ...trace.rows.map(traceCells)];
  const table = el('table');
  table.border = 1;
  table.style.borderCollapse = 'collapse';
  rows.forEach((r, i) => { const tr = el('tr'); r.forEach(c => tr.append(el(i ? 'td' : 'th', '', c))); table.append(tr); });
  const text = rows.map(r => r.map(c => c.replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
  await navigator.clipboard.write([new ClipboardItem({
    'text/html': new Blob([table.outerHTML], {type: 'text/html'}), 'text/plain': new Blob([text], {type: 'text/plain'}),
  })]);
  return true;
}

// ================= πίνακες =================
const direction = $('arrays-direction'), bars = $('arrays-bars');
direction.onchange = bars.onchange = refresh;

function cell(a, i, scale) {
  const c = el('div', 'cell', a.cells[i]);
  for (const k of ['sorted', 'dimmed', 'changed', 'read', 'write']) if (a.marks[k]?.includes(i)) c.classList.add(k);
  if (a.cells[i] === '–') c.classList.add('none');
  const n = a.numbers[i];
  if (scale && n !== null) { c.classList.add('bar'); c.style.setProperty('--size', `${Math.abs(n) / scale * 100}%`); }
  return c;
}
function renderArrays() {
  if ($('panel-arrays').hidden) return;
  const holder = $('arrays');
  if (!view.arrays?.items.length) {
    holder.replaceChildren(empty(view.arrays ? 'Δεν υπάρχει πίνακας σε αυτό το σημείο του προγράμματος.' : 'Στην εκτέλεση εμφανίζονται εδώ οι πίνακες του προγράμματος.'));
    return;
  }
  const vertical = direction.value === 'v';
  const wrap = el('div', 'arrays ' + (vertical ? 'v' : 'h'));
  for (const a of view.arrays.items) {
    const box = el('div', 'array');
    box.append(el('h3', '', `${a.name}[${a.dims.join(', ')}]`));
    const scale = bars.checked ? Math.max(...a.numbers.map(n => Math.abs(n ?? 0))) : 0;
    if (a.dims.length === 2) {
      const g = el('div', 'matrix');
      g.style.gridTemplateColumns = `auto repeat(${a.cols}, auto)`;
      g.append(el('span', 'ix'));
      for (let c = 0; c < a.cols; c++) g.append(el('span', 'ix', a.from[1] + c + 1));
      a.cells.forEach((_, i) => {
        if (i % a.cols === 0) g.append(el('span', 'ix', a.from[0] + i / a.cols + 1));
        g.append(cell(a, i, 0));
      });
      box.append(g);
    } else {
      const l = el('div', 'list');
      a.cells.forEach((_, i) => {
        const item = el('div', 'item');
        item.append(el('span', 'ix', a.from[0] + i + 1), cell(a, i, scale), el('span', 'ptr', a.pointers?.[i]?.join(', ') ?? ''));
        l.append(item);
      });
      box.append(l);
    }
    if (a.partial) box.append(el('p', 'note', 'Ο πίνακας είναι μεγάλος· φαίνεται ένα μέρος του.'));
    wrap.append(box);
  }
  const {compare, write: writes} = view.arrays.stats;
  const x = holder.scrollLeft, y = holder.scrollTop;
  holder.replaceChildren(wrap, el('p', 'stats', `Συγκρίσεις στοιχείων: ${compare}  ·  Εγγραφές σε στοιχεία: ${writes}`));
  holder.scrollTo(x, y);
  holder.querySelector('.cell.write, .cell.read, .cell.changed')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
}
