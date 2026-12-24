// Το παράθυρο του πίνακα τιμών ή των πινάκων (watch.html?show=trace ή arrays). Τα δεδομένα έρχονται από την κύρια σελίδα
// (js/watch-window.js)· αν εκείνη κλείσει, μένουν τα τελευταία.
import {drawArrays, traceView} from './watch.js';

const $ = id => document.getElementById(id);
const name = new URLSearchParams(location.search).get('show') === 'arrays' ? 'arrays' : 'trace', KEY = 'glossa-online/watch-' + name;
const TITLE = {trace: 'Πίνακας τιμών', arrays: 'Πίνακες'}[name];
const holder = $('content'), only = $('only-changes'), direction = $('arrays-direction'), bars = $('arrays-bars');
const trace = traceView(holder, only);
let arrays, dirty = false, timer, size = 1;

document.title = TITLE + ' · Glossa++';
for (const e of document.querySelectorAll('[data-for]')) e.hidden = e.dataset.for !== name;

function render() {
  if (dirty) return;
  dirty = true;
  requestAnimationFrame(() => {
    dirty = false;
    if (name === 'trace') trace.render(); else drawArrays(holder, arrays, direction.value === 'v', bars.checked);
  });
}
function say(text, lasting = false) {
  clearTimeout(timer);
  $('message').textContent = text;
  $('message').hidden = !text;
  if (text && !lasting) timer = setTimeout(say, 5000, '');
}
function send(type, value) {
  if (!opener || opener.closed) return false;
  opener.postMessage({from: 'watch-page', type, value}, location.origin);
  return true;
}

// ================= επιλογές: δικές του, στην αρχή όπως στη στήλη =================
let options = null;
try { options = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* κλειστή αποθήκη */ }
function apply(o) {
  only.checked = o.only;
  direction.value = o.direction;
  bars.checked = o.bars;
  size = o.size ?? 1;
  holder.style.zoom = size;
}
function remember() {
  options = {only: only.checked, direction: direction.value, bars: bars.checked, size};
  try { sessionStorage.setItem(KEY, JSON.stringify(options)); } catch { /* κλειστή αποθήκη */ }
}
only.onchange = direction.onchange = bars.onchange = () => { remember(); trace.redraw(); render(); };
function resize(f) { size = Math.round(Math.max(.6, Math.min(3, size * f)) * 100) / 100; holder.style.zoom = size; remember(); }

const on = {
  start(d) {
    document.documentElement.dataset.theme = d.theme;
    apply(options ?? d.options);
    trace.reset();
    trace.update(d.trace);
    arrays = d.arrays;
    render();
  },
  reset() { trace.reset(); arrays = undefined; render(); },
  trace(d) { trace.update(d); render(); },
  arrays(d) { arrays = d; render(); },
  theme(t) { document.documentElement.dataset.theme = t; },
  run({state, name: variable}) {
    if (state === 'input') say(`Το πρόγραμμα περιμένει τιμή για ${variable} στη σελίδα με τον κώδικα.`, true);
    else if ($('message').textContent.startsWith('Το πρόγραμμα')) say('');
  },
};
addEventListener('message', e => {
  if (e.origin === location.origin && e.source === opener && e.data?.from === 'watch-main') on[e.data.type]?.(e.data.value);
});
if (!send('hello', name)) holder.textContent = `Άνοιξε αυτό το παράθυρο από το Glossa++: καρτέλα «${TITLE}», κουμπί «Παράθυρο».`;
new BroadcastChannel('glossa-online-watch').onmessage = () => send('hello', name);       // η κύρια σελίδα ξαναφορτώθηκε

// ================= κουμπιά και πλήκτρα =================
const actions = {
  smaller: () => resize(1 / 1.15),
  larger: () => resize(1.15),
  async copy() { say(await trace.copy() ? 'Αντιγράφηκε ο πίνακας τιμών για Word ή Excel.' : 'Ο πίνακας τιμών είναι κενός.'); },
  print: () => print(),
};
document.addEventListener('click', async e => {
  const act = e.target.closest('[data-do]')?.dataset.do;
  if (!act) return;
  try { await actions[act](); }
  catch (error) { console.error(error); say('Δεν έγινε: ' + error.message); }
});
const KEYS = {F5: 'run', 'Shift+F5': 'stop', F10: 'step', Escape: 'stop'};       // η εκτέλεση ελέγχεται και από εδώ
addEventListener('keydown', e => {
  const act = !e.ctrlKey && !e.metaKey && !e.altKey && KEYS[(e.shiftKey ? 'Shift+' : '') + e.key];
  if (!act) return;
  e.preventDefault();
  if (!send('act', act)) say('Η σελίδα με τον κώδικα έκλεισε. Εδώ μένει ό,τι υπήρχε.');
});

// Στο χαρτί πάντα φωτεινά χρώματα.
let screenTheme;
addEventListener('beforeprint', () => { screenTheme = document.documentElement.dataset.theme; document.documentElement.dataset.theme = 'light'; });
addEventListener('afterprint', () => { document.documentElement.dataset.theme = screenTheme; });
