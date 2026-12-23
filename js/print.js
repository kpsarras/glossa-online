// Εκτύπωση και PDF: κώδικας, έξοδος, πίνακας τιμών και διάγραμμα ροής (ίδιο περιεχόμενο με το app/printing.py των Windows).
// Ο browser χωρίζει σε σελίδες και δίνει εκτυπωτή, αντίτυπα, όψεις και «Αποθήκευση ως PDF».
import * as ed from './editor.js';
import * as ui from './panels.js';
import {draw} from './flow.js';

const $ = id => document.getElementById(id);
const {el} = ui;
const dialog = $('print'), form = dialog.querySelector('form'), preview = $('print-preview');
const CONTENT = ['code', 'output', 'trace', 'flow'];
const defaults = {code: true, color: true, output: false, trace: false, flow: false, subs: true, header: true, name: '', class: '', landscape: false};
// χρήσιμη επιφάνεια Α4 με περιθώρια 15 mm, σε px (96 ανά ίντσα)
const LONG = 1009, SHORT = 680;
let app, preset = null, build = 0;

/** app: {store, title(), askFlow(code)} */
export function setup(a) { app = a; }

const options = () => Object.fromEntries(Object.keys(defaults).map(k => [k, form[k].type === 'checkbox' ? form[k].checked : form[k].value]));

export function open(only) {
  preset = only ?? null;
  const saved = {...defaults, ...app.store.get('print')};
  for (const [k, v] of Object.entries(saved)) if (form[k]) form[k][form[k].type === 'checkbox' ? 'checked' : 'value'] = v;
  if (preset) for (const k of CONTENT) form[k].checked = k === preset;
  form.landscape.value = saved.landscape ? '1' : '';
  dialog.showModal();
  refresh();
}
function remember() {
  const o = {...options(), landscape: !!form.landscape.value};
  if (preset) for (const k of CONTENT) delete o[k];          // το κουμπί μιας καρτέλας δεν αλλάζει τις συνηθισμένες επιλογές
  app.store.set('print', {...app.store.get('print'), ...o});
}

// ================= το φύλλο =================
function codeBlock(coloured) {
  const box = el('div', 'p-code' + (coloured ? ' coloured' : ''));
  ed.code().split('\n').forEach((line, i) => {
    const row = el('div'), text = el('span');
    let last = 0;
    for (const {at, length, kind} of ed.tokens(line)) {
      text.append(line.slice(last, at), el('span', 'g-' + kind, line.slice(at, at + length)));
      last = at + length;
    }
    text.append(line.slice(last));
    row.append(el('i', '', i + 1), text);
    box.append(row);
  });
  return box;
}
function traceBlock() {
  const {head, rows, truncated} = ui.traceTable();
  if (!rows.length) return [el('p', 'p-note', '(Δεν υπάρχει· εκτέλεσε πρώτα το πρόγραμμα.)')];
  const table = el('table'), thead = el('thead'), body = el('tbody');
  const line = (tag, cells) => { const tr = el('tr'); for (const c of cells) tr.append(el(tag, '', c)); return tr; };
  thead.append(line('th', head));
  body.append(...rows.map(r => line('td', r)));
  table.append(thead, body);
  return truncated ? [table, el('p', 'p-note', `(μόνο οι πρώτες ${truncated} γραμμές)`)] : [table];
}

/** Κάθε στοιχείο της λίστας αρχίζει σε νέα σελίδα. */
async function pages(o) {
  const first = el('section'), list = [first];
  first.append(el('h1', '', app.title()));
  if (o.header) {
    const p = el('p', 'p-info');
    const add = (label, value) => { if (value) { if (p.childNodes.length) p.append('  ·  '); p.append(label + ': ', el('b', '', value)); } };
    add('Όνομα', o.name.trim());
    add('Τμήμα', o.class.trim());
    add('Ημερομηνία', new Date().toLocaleDateString('el-GR', {day: '2-digit', month: '2-digit', year: 'numeric'}));
    first.append(p);
  }
  if (o.code) first.append(codeBlock(o.color));
  if (o.output) first.append(el('h2', '', 'Έξοδος'), el('pre', 'p-output', ui.consoleText().trim() || '(κενή)'));
  if (o.trace) first.append(el('h2', '', 'Πίνακας τιμών'), ...traceBlock());
  if (!o.flow) return list;
  const data = await app.askFlow(ed.code(), !o.color);
  if (data.error) { first.append(el('h2', '', 'Διάγραμμα ροής'), el('p', 'p-note', `(Δεν έγινε: ${data.error})`)); return list; }
  const [w, h] = o.landscape ? [LONG, SHORT] : [SHORT, LONG];
  data.blocks.slice(0, o.subs ? undefined : 1).forEach((block, i) => {
    let page = first;
    if (i || o.code || o.output || o.trace) list.push(page = el('section'));
    const svg = draw(block, block.title), [, , bw, bh] = block.box;
    const room = h * .92 - (page === first ? 90 : 0);          // στην πρώτη σελίδα υπάρχει και η κεφαλίδα
    const scale = Math.min(w / bw, room / bh, 1.5);
    svg.setAttribute('width', bw * scale);
    svg.setAttribute('height', bh * scale);
    page.append(el('h2', '', 'Διάγραμμα ροής' + (i ? ' — ' + block.title : '')), svg);
  });
  return list;
}

/** Πίνακας με πολλές στήλες: μικρότερα γράμματα, και αν δεν φτάνει αυτό, αναδίπλωση μέσα στα κελιά. */
function fitTable(sheet) {
  const table = sheet.querySelector('table');
  if (!table) return;
  const room = table.parentElement.clientWidth - parseFloat(getComputedStyle(table.parentElement).paddingLeft) * 2;
  for (let size = 9; size >= 6; size -= .5) {
    table.style.fontSize = size + 'pt';
    if (table.offsetWidth <= room + 1) return;
  }
  table.classList.add('tight');
}

async function refresh() {
  const id = ++build, o = {...options(), landscape: !!form.landscape.value}, button = $('print-go');
  form.color.disabled = !o.code && !o.flow;
  form.subs.disabled = !o.flow;
  form.name.disabled = form.class.disabled = !o.header;
  button.disabled = true;
  $('print-note').textContent = o.flow ? 'Ετοιμάζεται το διάγραμμα…' : '';
  const list = await pages(o);
  if (id !== build) return;
  const sheet = el('div', 'sheet' + (o.landscape ? ' landscape' : ''));
  sheet.append(...list);
  preview.replaceChildren(sheet);
  scale();
  fitTable(sheet);
  $('print-note').textContent = sheet.querySelector('.tight') && !o.landscape ? 'Ο πίνακας τιμών έχει πολλές στήλες· θα διαβάζεται καλύτερα σε οριζόντια σελίδα.' : '';
  button.disabled = !CONTENT.some(k => o[k]);
}
function scale() {
  const sheet = preview.firstElementChild;
  if (sheet && preview.clientWidth) sheet.style.zoom = Math.min(1, (preview.clientWidth - 24) / (sheet.classList.contains('landscape') ? 1123 : 794));
}
new ResizeObserver(scale).observe(preview);
let timer;
form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refresh, 200); });
dialog.addEventListener('close', () => { build++; clearTimeout(timer); preview.replaceChildren(); });

// ================= εκτύπωση =================
form.onsubmit = async e => {
  if (e.submitter?.id !== 'print-go') return;
  e.preventDefault();
  clearTimeout(timer);
  await refresh();                                             // ό,τι γράφτηκε την τελευταία στιγμή
  remember();
  const sheet = preview.firstElementChild, page = el('style'), title = document.title;
  sheet.style.zoom = '';
  sheet.id = 'sheet';
  page.textContent = `@page { size:A4 ${form.landscape.value ? 'landscape' : 'portrait'}; margin:15mm;
    @bottom-center { content:counter(page) " / " counter(pages); font:9pt "Segoe UI",system-ui,sans-serif; color:#666; } }`;
  document.body.append(sheet);
  document.head.append(page);
  document.body.classList.add('printing');
  document.title = app.title();                                // το όνομα που προτείνει ο browser για το PDF
  dialog.close();
  const clean = () => {
    sheet.remove();
    page.remove();
    document.body.classList.remove('printing');
    document.title = title;
    removeEventListener('pointerdown', clean, true);
    removeEventListener('keydown', clean, true);
  };
  print();
  // Σε κινητά η print() γυρίζει πριν ετοιμαστεί η εκτύπωση, γι' αυτό το φύλλο φεύγει στην επόμενη κίνηση του χρήστη.
  addEventListener('pointerdown', clean, true);
  addEventListener('keydown', clean, true);
};
