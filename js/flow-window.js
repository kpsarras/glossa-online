// Το διάγραμμα σε δική του σελίδα (flow.html), από την πλευρά του επεξεργαστή: στέλνει σχήματα και τρέχουσα εντολή,
// δέχεται κλικ και πλήκτρα. Η σελίδα παρουσιάζεται μόνη της («hello»), οπότε ξαναβρίσκονται και μετά από ανανέωση.
let app, view = null, options = {}, turn = 0;

/** app: {ask(dark, group, mono), dark(), options(), run(), goTo(line), act(name)} */
export function setup(a) {
  app = a;
  addEventListener('message', e => {
    if (e.origin !== location.origin || e.data?.from !== 'flow-page') return;
    const {type, value} = e.data;
    if (type === 'hello') {
      view = e.source;
      options = value ?? app.options();
      send('options', options);
      refresh();
      run();
    } else if (type === 'line') app.goTo(value);
    else if (type === 'act') app.act(value);
  });
  const channel = new BroadcastChannel('glossa-online-flow');
  channel.postMessage('here');                       // αν η σελίδα είναι ήδη ανοιχτή από πριν, ας ξαναπαρουσιαστεί
  channel.close();
}
const send = (type, value) => { if (view && !view.closed) view.postMessage({from: 'flow-main', type, value}, location.origin); };

export async function refresh() {
  if (!view || view.closed) return;
  const id = ++turn, dark = app.dark(), {group, mono} = options;
  const data = await app.ask(dark, group, mono);
  const paper = dark && !data.error ? await app.ask(false, group, mono) : data;      // για εικόνα και εκτύπωση
  if (id === turn) send('data', {data, paper, dark});
}
export const run = () => send('run', app.run());

export function open() {
  if (view && !view.closed) { view.focus(); return true; }
  // ίδιο όνομα παραθύρου, ώστε να μην ανοίγει δεύτερο
  const w = window.open('flow.html', 'glossa-online-flow', `popup,width=${Math.min(900, screen.availWidth - 40)},height=${Math.min(900, screen.availHeight - 60)}`);
  return !!w;
}
