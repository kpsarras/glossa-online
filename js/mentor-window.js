// Ο Μέντωρ-ΑΙ σε δικό του παράθυρο (mentor.html), από την πλευρά του επεξεργαστή. Η συζήτηση είναι μία: όσο το παράθυρο
// είναι ανοιχτό ζει εκεί, και όταν κλείσει γυρίζει στη δεξιά στήλη. Εδώ μένει πάντα ένα αντίγραφο, για την επιστροφή.
import * as mentor from './mentor.js';
import {el} from './dom.js';

const panel = document.getElementById('panel-mentor');
let app, view = null, latest = null, timer = 0;

const away = el('div', 'ai-away');
away.hidden = true;
const button = (text, act, cls) => { const b = el('button', cls, text); b.dataset.act = act; return b; };
away.append(el('p', '', 'Ο Μέντωρ-ΑΙ είναι ανοιχτός σε δικό του παράθυρο.'), button('Δείξε το παράθυρο', 'mentor-window', 'primary'), button('Φέρε τον πίσω εδώ', 'mentor-back', 'mini'));

const send = (type, value) => { if (view && !view.closed) view.postMessage({from: 'mentor-main', type, value}, location.origin); };
function detached(on) {
  for (const e of panel.children) if (e !== away) e.classList.toggle('ai-gone', on);
  away.hidden = !on;
  clearInterval(timer);
  if (on) timer = setInterval(() => { if (view.closed) home(); }, 400);
}
function home() {
  view = null;
  detached(false);
  if (latest) { mentor.takeKeys(latest.keys); mentor.restore(latest.talk); }
  latest = null;
}

/** app: {context() → {code, console}, dark()} */
export function setup(a) {
  app = a;
  panel.append(away);
  addEventListener('message', e => {
    if (e.origin !== location.origin || e.data?.from !== 'mentor-page') return;
    const {type, value} = e.data;
    if (type === 'hello') {                                // νέο παράθυρο, ανανέωσή του, ή ανανέωση αυτής της σελίδας
      view = e.source;
      latest = value ?? latest ?? {talk: mentor.snapshot(), keys: mentor.keys()};
      send('start', {...latest, theme: app.dark() ? 'dark' : 'light'});
      detached(true);
    } else if (e.source !== view) return;
    else if (type === 'changed') latest = value;
    else if (type === 'context') send('context', {id: value, ...app.context()});
    else if (type === 'back') close();
  });
  const channel = new BroadcastChannel('glossa-online-mentor');
  channel.postMessage('here');                             // αν το παράθυρο είναι ήδη ανοιχτό, ας ξαναπαρουσιαστεί
  channel.close();
}
export const theme = name => send('theme', name);

export function open() {
  if (view && !view.closed) { view.focus(); return true; }
  return !!window.open('mentor.html', 'glossa-online-mentor', `popup,width=${Math.min(520, screen.availWidth - 40)},height=${Math.min(820, screen.availHeight - 60)}`);
}
export function close() { if (view) { view.close(); setTimeout(() => { if (view?.closed) home(); }, 50); } }
