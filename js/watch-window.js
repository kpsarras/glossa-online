// Ο πίνακας τιμών και οι πίνακες σε δικά τους παράθυρα (watch.html), από την πλευρά του επεξεργαστή: στέλνει ό,τι βγάζει
// ο διερμηνευτής, δέχεται τα πλήκτρα της εκτέλεσης. Κάθε παράθυρο παρουσιάζεται μόνο του («hello»), και μετά από ανανέωση.
import * as ui from './panels.js';

const SIZES = {trace: [720, 720], arrays: [820, 640]};
const views = {};
let app;

const alive = name => !!views[name] && !views[name].closed;
const send = (name, type, value) => { if (alive(name)) views[name].postMessage({from: 'watch-main', type, value}, location.origin); };
const all = (type, value) => { for (const name of Object.keys(views)) send(name, type, value); };

/** app: {dark(), run() → {state, name}, act(όνομα)} */
export function setup(a) {
  app = a;
  addEventListener('message', e => {
    if (e.origin !== location.origin || e.data?.from !== 'watch-page') return;
    const {type, value} = e.data;
    if (type === 'hello' && Object.hasOwn(SIZES, value)) {
      views[value] = e.source;
      send(value, 'start', {...ui.snapshot(), theme: app.dark() ? 'dark' : 'light'});
      send(value, 'run', app.run());
    } else if (type === 'act') app.act(value);
  });
  ui.onData((type, data) => {
    if (type === 'reset') return all('reset');
    if (data.trace) send('trace', 'trace', data.trace);
    if (data.vars) send('arrays', 'arrays', data.arrays);
  });
  const channel = new BroadcastChannel('glossa-online-watch');
  channel.postMessage('here');                       // όσα παράθυρα είναι ήδη ανοιχτά, ας ξαναπαρουσιαστούν
  channel.close();
}
export const isOpen = alive;
export const theme = name => all('theme', name);
export const run = () => { if (app) all('run', app.run()); };

export function open(name) {
  if (alive(name)) { views[name].focus(); return true; }
  const [w, h] = SIZES[name];
  return !!window.open('watch.html?show=' + name, 'glossa-online-' + name, `popup,width=${Math.min(w, screen.availWidth - 40)},height=${Math.min(h, screen.availHeight - 60)}`);
}
