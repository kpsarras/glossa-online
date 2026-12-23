// Το παράθυρο του Μέντωρ-ΑΙ (mentor.html). Τον κώδικα και τα μηνύματα της Οθόνης τα ζητά από την κύρια σελίδα τη στιγμή
// της ερώτησης (js/mentor-window.js)· αν εκείνη κλείσει, μένουν οι ερωτήσεις χωρίς κώδικα.
import * as mentor from './mentor.js';

const $ = id => document.getElementById(id);
const store = {
  get(key) { try { return JSON.parse(localStorage.getItem('glossa-online/' + key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem('glossa-online/' + key, JSON.stringify(value)); } catch { /* ιδιωτική περιήγηση */ } },
};
let timer, started = false, turn = 0;
const waiting = new Map();
function say(text) {
  clearTimeout(timer);
  $('message').textContent = text;
  $('message').hidden = !text;
  if (text) timer = setTimeout(say, 5000, '');
}
const connected = () => !!opener && !opener.closed;
const send = (type, value) => { if (connected()) opener.postMessage({from: 'mentor-page', type, value}, location.origin); };
const all = () => ({talk: mentor.snapshot(), keys: mentor.keys()});

let pages;
mentor.setup({
  store, toast: say,
  pages: () => pages ??= fetch('data/manual.json').then(r => { if (!r.ok) throw new Error('δεν φορτώθηκε το εγχειρίδιο'); return r.json(); }).catch(e => { pages = null; throw e; }),
  context: () => new Promise(done => {
    if (!connected()) return done(null);
    const id = ++turn;
    waiting.set(id, done);
    send('context', id);
    setTimeout(() => { if (waiting.delete(id)) done(null); }, 3000);
  }),
  changed: () => send('changed', all()),
});
const on = {
  start({talk, keys, theme}) {
    on.theme(theme);
    if (started) return;                                   // ξαναφορτώθηκε η κύρια σελίδα: η συζήτηση είναι ήδη εδώ
    started = true;
    mentor.takeKeys(keys);
    mentor.restore(talk);
    mentor.focus();
  },
  theme(name) { document.documentElement.dataset.theme = name; },
  context({id, ...value}) { waiting.get(id)?.(value); waiting.delete(id); },
};
addEventListener('message', e => {
  if (e.origin === location.origin && e.source === opener && e.data?.from === 'mentor-main') on[e.data.type]?.(e.data.value);
});
const hello = () => send('hello', started ? all() : null);
new BroadcastChannel('glossa-online-mentor').onmessage = hello;
addEventListener('pagehide', () => { if (started) send('changed', all()); });
hello();

const actions = {'mentor-key': mentor.key, 'mentor-new': mentor.clear, 'mentor-back'() { if (connected()) send('back'); else close(); }};
document.addEventListener('click', e => actions[e.target.closest('[data-act]')?.dataset.act]?.());
const out = $('mentor-out');                               // εδώ το ίδιο κουμπί φέρνει τον Μέντωρα πίσω
Object.assign(out, {textContent: '⧉ Πίσω', title: 'Πίσω στη δεξιά στήλη του Glossa++, με την ίδια συζήτηση'});
out.dataset.act = 'mentor-back';
out.setAttribute('aria-label', 'Πίσω στο Glossa++');
