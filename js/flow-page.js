// Η αυτόνομη σελίδα του διαγράμματος (flow.html). Τα σχήματα έρχονται από την κύρια σελίδα (js/flow-window.js)·
// αν εκείνη κλείσει, το τελευταίο διάγραμμα μένει και αποθηκεύεται ή τυπώνεται κανονικά.
import * as flow from './flow.js';

const $ = id => document.getElementById(id);
const KEY = 'glossa-online/flow-page';
const PAPER = [680, 1000];                           // A4 με περιθώρια 15 χιλ., σε εικονοστοιχεία
const store = {
  get() { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } },
  set(value) { try { sessionStorage.setItem(KEY, JSON.stringify(value)); } catch { /* γεμάτη ή κλειστή αποθήκη */ } },
};
let last = store.get(), timer;

function say(text, lasting = false) {
  clearTimeout(timer);
  $('message').textContent = text;
  $('message').hidden = !text;
  if (text && !lasting) timer = setTimeout(say, 5000, '');
}
/** Μήνυμα στην κύρια σελίδα· false αν έχει κλείσει. */
function send(type, value) {
  if (!opener || opener.closed) {
    say('Η σελίδα με τον κώδικα έκλεισε. Το διάγραμμα μένει όπως ήταν.');
    return false;
  }
  opener.postMessage({from: 'flow-page', type, value}, location.origin);
  return true;
}
const chosen = () => ({group: $('flow-group').checked, mono: $('flow-mono').checked});
const tick = o => { $('flow-group').checked = o.group; $('flow-mono').checked = o.mono; };

function show({data, dark}) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('wait').hidden = true;
  flow.show(data);
  retitle();
}
function retitle() {
  const text = $('flow-block').selectedOptions[0]?.text;
  document.title = (text ? text + ' · ' : '') + 'Διάγραμμα ροής';
}
const on = {
  options: tick,
  data(d) {
    show(d);
    if (!d.data.error) store.set(last = {...d, options: chosen()});
  },
  run({line, state, name}) {
    flow.highlight(line);
    retitle();
    if (state === 'input') say(`Το πρόγραμμα περιμένει τιμή για ${name} στη σελίδα με τον κώδικα.`, true);
    else if ($('message').textContent.startsWith('Το πρόγραμμα')) say('');
  },
};
addEventListener('message', e => {
  if (e.origin === location.origin && e.source === opener && e.data?.from === 'flow-main') on[e.data.type]?.(e.data.value);
});

if (last) { tick(last.options); show(last); }
const hello = () => send('hello', last ? chosen() : null);
if (!hello() && !last) {
  $('wait').textContent = 'Άνοιξε το διάγραμμα από το Glossa++: καρτέλα «Διάγραμμα», κουμπί «Νέο παράθυρο».';
  say('');
}
new BroadcastChannel('glossa-online-flow').onmessage = () => { if (opener && !opener.closed) hello(); };       // η κύρια σελίδα ξαναφορτώθηκε

flow.onLine(line => send('line', line));
$('flow-block').addEventListener('change', retitle);
$('flow-group').onchange = $('flow-mono').onchange = () => { if (!hello() && last) tick(last.options); };

// ================= κουμπιά και πλήκτρα =================
const paper = async () => last.paper;                // πάντα με φωτεινά χρώματα
const actions = {
  in: () => flow.zoomBy(1.2),
  out: () => flow.zoomBy(1 / 1.2),
  fit: flow.fit,
  full: flow.fullSize,
  async copy() { if (await flow.copyImage(paper)) say('Αντιγράφηκε. Κάνε επικόλληση (Ctrl+V) σε Word ή PowerPoint.'); },
  png: () => flow.saveImage(paper, 'png'),
  svg: () => flow.saveImage(paper, 'svg'),
  print: () => print(),
};
document.addEventListener('click', async e => {
  const name = e.target.closest('[data-do]')?.dataset.do;
  if (!name) return;
  try { await actions[name](); }
  catch (error) { console.error(error); say('Δεν έγινε: ' + error.message); }
});
// Η εκτέλεση ελέγχεται και από εδώ, για να φαίνεται μεγάλο το διάγραμμα στο βήμα-βήμα.
const KEYS = {F5: 'run', 'Shift+F5': 'stop', F10: 'step', Escape: 'stop'};
addEventListener('keydown', e => {
  const name = !e.ctrlKey && !e.metaKey && !e.altKey && KEYS[(e.shiftKey ? 'Shift+' : '') + e.key];
  if (!name) return;
  e.preventDefault();
  send('act', name);
});

// ================= εκτύπωση (και με Ctrl+P): το τμήμα που φαίνεται, σε μία σελίδα =================
addEventListener('beforeprint', () => {
  const block = last?.paper.blocks[$('flow-block').value || 0];
  if (!block) return;
  const [, , w, h] = block.box, wide = w > h, [short, long] = PAPER;
  const scale = Math.min((wide ? long : short) / w, ((wide ? short : long) - 40) / h, 1.5);
  const svg = flow.draw(block, block.title), title = document.createElement('h1');
  svg.setAttribute('width', w * scale);
  svg.setAttribute('height', h * scale);
  title.textContent = block.title;
  $('paper').replaceChildren(title, svg);
  $('paper-size').textContent = `@page { size:A4 ${wide ? 'landscape' : 'portrait'}; margin:15mm; }`;
});
