// Εγχειρίδιο της ΓΛΩΣΣΑΣ, στη θέση της δεξιάς στήλης ώστε ο κώδικας να φαίνεται δίπλα.
// Οι σελίδες έρχονται από το app/manual.py των Windows (data/manual.json, tools/sync_core.py), με την ίδια απλή σήμανση.
import * as ed from './editor.js';
import {L, normalize} from './language.js';
import {el} from './panels.js';

const $ = id => document.getElementById(id);
const view = $('manual-view'), search = $('manual-search'), back = $('manual-back');
let pages, app, current = null;

/** app: {open(κώδικας), insert(πρότυπο)} */
export function setup(a) { app = a; }
export const isOpen = () => !$('manual').hidden;

async function load() {
  if (!pages) {
    const r = await fetch(new URL('../data/manual.json', import.meta.url));
    if (!r.ok) throw new Error('δεν φορτώθηκε το εγχειρίδιο');
    pages = await r.json();
  }
}
export const allPages = async () => { await load(); return pages; };
/** Στη σελίδα της λέξης, αλλιώς εκεί που είχε μείνει ο αναγνώστης. */
export async function open(word = '') {
  await load();
  $('manual').hidden = false;
  $('work').classList.add('reading');
  const page = pageOf(word);
  if (page) show(page, word, true);
  else if (!view.childElementCount) contents();
}
export function close() {
  $('manual').hidden = true;
  $('work').classList.remove('reading');
}
export const pageOf = word => L.manualWords[normalize(word.trim())];

// ================= περιεχόμενα και αναζήτηση =================
export function contents() {
  current = null;
  back.hidden = true;
  const q = normalize(search.value.trim()), nav = el('nav');
  let section, list;
  for (const p of pages) {
    if (q && !normalize(p.title + '\n' + p.text).includes(q)) continue;
    if (p.section !== section) {
      section = p.section;
      nav.append(el('h3', '', section), list = el('ul'));
    }
    const b = el('button', '', p.title), li = el('li');
    b.onclick = () => show(p.id, search.value.trim());
    li.append(b);
    list.append(li);
  }
  if (!list) nav.append(el('p', 'empty', 'Δεν βρέθηκε σελίδα.'));
  view.replaceChildren(nav);
  view.scrollTop = 0;
}
search.oninput = contents;
search.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); view.querySelector('nav button')?.click(); } };
back.onclick = () => { const id = current; contents(); [...view.querySelectorAll('nav button')].find(b => b.textContent === pages.find(p => p.id === id).title)?.focus(); };

// ================= σελίδα =================
function show(id, highlight = '', wholeWord = false) {
  const i = pages.findIndex(p => p.id === id), page = pages[i];
  current = id;
  back.hidden = false;
  const article = el('article');
  article.append(el('p', 'sub', page.section), el('h2', '', page.title), ...render(page.text));
  const next = el('p', 'm-next');
  for (const [p, text] of [[pages[i - 1], '‹ '], [pages[i + 1], '']]) {
    if (!p) { next.append(el('span')); continue; }
    const b = el('button', 'mini', text + p.title + (text ? '' : ' ›'));
    b.onclick = () => { show(p.id); view.focus(); };
    next.append(b);
  }
  article.append(next);
  view.replaceChildren(article);
  view.scrollTop = 0;
  if (highlight) mark(article, normalize(highlight), wholeWord);
}

export function inline(parent, text) {
  text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).forEach((t, i) => {
    if (i % 2) parent.append(t[0] === '`' ? el('code', '', t.slice(1, -1)) : el('b', '', t.slice(2, -2)));
    else if (t) parent.append(t);
  });
  return parent;
}
function render(text) {
  const out = [];
  let para = [], list = null, table = null;
  const flush = () => { if (para.length) out.push(inline(el('p'), para.join(' '))); para = []; list = table = null; };
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].trim();
    if (s.startsWith('```')) {
      flush();
      const from = ++i;
      while (i < lines.length && !lines[i].startsWith('```')) i++;
      out.push(codeBlock(lines.slice(from, i)));
    } else if (!s) flush();
    else if (s.startsWith('## ')) { flush(); out.push(inline(el('h3'), s.slice(3))); }
    else if (s.startsWith('- ')) {
      if (!list) { flush(); out.push(list = el('ul')); }
      list.append(inline(el('li'), s.slice(2)));
    } else if (s.startsWith('|')) {
      const first = !table;
      if (first) {
        flush();
        const box = el('div', 'm-table');
        box.append(table = el('table'));
        out.push(box);
      }
      const tr = el('tr');
      for (const c of s.replace(/^\||\|$/g, '').split('|')) tr.append(inline(el(first ? 'th' : 'td'), c.trim()));
      table.append(tr);
    } else { if (list || table) flush(); para.push(s); }
  }
  flush();
  return out;
}
function codeBlock(lines) {
  const code = lines.join('\n'), first = normalize(code.trim().split(/\s/)[0]);
  const algorithm = first === 'ΑΛΓΟΡΙΘΜΟΣ', full = algorithm || first === 'ΠΡΟΓΡΑΜΜΑ';
  const box = el('div', 'm-code'), pre = el('pre');
  lines.forEach((line, n) => { if (n) pre.append('\n'); pre.append(ed.coloured(line, algorithm)); });
  const b = el('button', 'mini', full ? '▶ Άνοιγμα στον επεξεργαστή' : '＋ Εισαγωγή στον κώδικα');
  b.onclick = () => {
    if (full) return app.open(code + '\n');
    // η εσοχή του παραδείγματος (4 κενά) γίνεται {I}, όπως στα πρότυπα της παλέτας
    const template = lines.map(l => l.replace(/^ */, m => '{I}'.repeat(m.length / 4))).join('\n');
    app.insert(template + (lines.length > 1 ? '\n$' : '$'));
  };
  box.append(pre, b);
  return box;
}

/** Σημαδεύει τη λέξη που ζητήθηκε και πηγαίνει στην πρώτη εμφάνισή της. */
function mark(root, word, whole) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), hits = [];
  // μια λέξη με χρωματισμό γράμματος-γράμματος δεν υπάρχει, άρα αρκεί κάθε κομμάτι κειμένου μόνο του
  while (walker.nextNode()) {
    const node = walker.currentNode, text = normalize(node.data);
    if (node.parentElement.closest('button, .sub') || text.length !== node.data.length) continue;
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
      const edge = ch => !whole || !ch || !/[\p{L}\p{N}_]/u.test(ch) || !/[\p{L}\p{N}_]/u.test(word[0]);
      if (edge(text[at - 1]) && edge(text[at + word.length])) hits.push([node, at]);
    }
  }
  for (const [node, at] of hits.reverse()) {          // από το τέλος, ώστε οι θέσεις να μένουν σωστές
    const r = new Range();
    r.setStart(node, at);
    r.setEnd(node, at + word.length);
    r.surroundContents(el('mark'));
  }
  const first = root.querySelector('mark');
  if (first) view.scrollTop += first.getBoundingClientRect().top - view.getBoundingClientRect().top - view.clientHeight / 3;
}
