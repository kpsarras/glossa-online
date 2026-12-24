// Ο πίνακας τιμών και η εικόνα των πινάκων: ίδια στη δεξιά στήλη (panels.js) και στο δικό τους παράθυρο (watch-page.js).
import {el} from './dom.js';

const empty = text => el('p', 'empty', text);

// ================= πίνακας τιμών =================
/** holder: πού μπαίνει· onlyChanges: το κουτάκι «Μόνο οι αλλαγές». */
export function traceView(holder, onlyChanges) {
  let trace, stale;
  const reset = () => { trace = {columns: [], rows: [], truncated: 0}; stale = true; holder.replaceChildren(); };
  const cells = r => [String(r.line), ...trace.columns.map((_, i) => r.cells[i] ?? (onlyChanges.checked ? '' : r.rest[i] ?? '')), r.out];
  const head = () => ['Γραμμή', ...trace.columns, 'Έξοδος'];
  reset();
  return {
    reset,
    /** Μόνο οι νέες γραμμές, όπως έρχονται από τον διερμηνευτή. */
    update({columns, truncated, rows}) {
      if (columns.length !== trace.columns.length) stale = true;
      trace.columns = columns;
      trace.truncated = truncated;
      for (const r of rows) trace.rows.push(r);
    },
    redraw() { stale = true; },
    all: () => trace,
    table: () => ({head: head(), rows: trace.rows.map(cells), truncated: trace.truncated}),
    render() {
      if (!trace.rows.length) { holder.replaceChildren(empty('Εδώ γράφεται μία γραμμή για κάθε εντολή που αλλάζει κάτι.')); stale = true; return; }
      let body = holder.querySelector('tbody');
      if (stale || !body) {
        const table = el('table', 'grid trace'), thead = el('thead'), tr = el('tr');
        for (const h of head()) tr.append(el('th', '', h));
        thead.append(tr);
        body = el('tbody');
        table.append(thead, body);
        holder.replaceChildren(table);
        stale = false;
      }
      body.querySelector('.last')?.classList.remove('last');
      const f = document.createDocumentFragment();
      for (const r of trace.rows.slice(body.childElementCount)) {
        const tr = el('tr');
        cells(r).forEach((c, i) => tr.append(el(i ? 'td' : 'th', i > 0 && i <= trace.columns.length && r.cells[i - 1] === undefined ? 'same' : '', c)));
        f.append(tr);
      }
      const added = f.childElementCount;
      body.append(f);
      body.lastElementChild.classList.add('last');
      if (trace.truncated && !holder.querySelector('.note')) holder.append(el('p', 'note', `Καταγράφηκαν οι πρώτες ${trace.truncated} γραμμές.`));
      if (added) holder.scrollTop = holder.scrollHeight;
    },
    /** Για Word ή Excel· false αν είναι κενός. */
    async copy() {
      if (!trace.rows.length) return false;
      const rows = [head(), ...trace.rows.map(cells)];
      const table = el('table');
      table.border = 1;
      table.style.borderCollapse = 'collapse';
      rows.forEach((r, i) => { const tr = el('tr'); r.forEach(c => tr.append(el(i ? 'td' : 'th', '', c))); table.append(tr); });
      const text = rows.map(r => r.map(c => c.replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([table.outerHTML], {type: 'text/html'}), 'text/plain': new Blob([text], {type: 'text/plain'}),
      })]);
      return true;
    },
  };
}

// ================= πίνακες =================
function cell(a, i, scale) {
  const c = el('div', 'cell', a.cells[i]);
  for (const k of ['sorted', 'dimmed', 'changed', 'read', 'write']) if (a.marks[k]?.includes(i)) c.classList.add(k);
  if (a.cells[i] === '–') c.classList.add('none');
  const n = a.numbers[i];
  if (scale && n !== null) { c.classList.add('bar'); c.style.setProperty('--size', `${Math.abs(n) / scale * 100}%`); }
  return c;
}
/** arrays: {items, stats}, ή undefined πριν από την εκτέλεση. */
export function drawArrays(holder, arrays, vertical, bars) {
  if (!arrays?.items.length) {
    holder.replaceChildren(empty(arrays ? 'Δεν υπάρχει πίνακας σε αυτό το σημείο του προγράμματος.' : 'Στην εκτέλεση εμφανίζονται εδώ οι πίνακες του προγράμματος.'));
    return;
  }
  const wrap = el('div', 'arrays ' + (vertical ? 'v' : 'h'));
  for (const a of arrays.items) {
    const box = el('div', 'array');
    box.append(el('h3', '', `${a.name}[${a.dims.join(', ')}]`));
    const scale = bars ? Math.max(...a.numbers.map(n => Math.abs(n ?? 0))) : 0;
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
  const {compare, write: writes} = arrays.stats;
  const x = holder.scrollLeft, y = holder.scrollTop;
  holder.replaceChildren(wrap, el('p', 'stats', `Συγκρίσεις στοιχείων: ${compare}  ·  Εγγραφές σε στοιχεία: ${writes}`));
  holder.scrollTo(x, y);
  holder.querySelector('.cell.write, .cell.read, .cell.changed')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
}
