// Ο διερμηνευτής σε δικό του νήμα, ώστε η σελίδα να μην παγώνει ούτε σε ατέρμονο βρόχο.
// Η Python τρέχει μέσα στον browser με το Pyodide· ο ρυθμός (συνεχώς, αργά, βήμα-βήμα) ρυθμίζεται εδώ.
import {loadPyodide} from '../vendor/pyodide/pyodide.mjs';
import {FLOW_FONTS} from './fonts.js';

const QUIET_MS = 10_000;           // τρέχει τόση ώρα χωρίς να γράφει ή να ρωτά τίποτα: ίσως ατέρμονος βρόχος
const DELAYS = {1: 1500, 2: 1000, 3: 700, 4: 450, 5: 300, 6: 180, 7: 100, 8: 50, 9: 15};   // όπως στα Windows
const MAX_SPEED = 10, SLICE_MS = 40, MAX_UNREAD = 3;

let session, timer = null, speed = 5, breakpoints = [], runTo = 0;
let active = false, paused = false, waiting = false, single = false;
let unread = 0, lastTrace = 0, quietFrom = 0;

const send = (type, data = {}) => postMessage({type, ...data});
const view = finished => send('view', JSON.parse(session.view(finished)));

async function boot() {
  const root = new URL('../', import.meta.url);
  const get = async path => {
    const r = await fetch(new URL(path, root));
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r;
  };
  const list = get('py/files.json').then(r => r.json()).then(names =>
    Promise.all(names.map(async n => [n, await (await get('py/' + n)).text()])));
  const [py, files] = await Promise.all([loadPyodide({indexURL: new URL('vendor/pyodide/', root).href}), list]);
  for (const [name, text] of files) {
    const path = '/glossa/' + name;
    py.FS.mkdirTree(path.slice(0, path.lastIndexOf('/')));
    py.FS.writeFile(path, text);
  }
  py.runPython('import sys; sys.path.insert(0, "/glossa")');
  session = py.pyimport('bridge').session;
  const pen = new OffscreenCanvas(1, 1).getContext('2d');
  session.set_measure((text, kind) => { pen.font = FLOW_FONTS[kind]; return pen.measureText(text).width; });
  send('ready');
}

function schedule(ms) { clearTimeout(timer); timer = setTimeout(tick, ms); }
function next() { if (active && !paused && !waiting) schedule(speed === MAX_SPEED ? 0 : DELAYS[speed]); }

function finish(state) {
  active = paused = waiting = single = false;
  clearTimeout(timer);
  view(state === 'done' ? 'ok' : 'stop');
  send('finished', {state});
}

function tick() {
  timer = null;
  if (!active || waiting) return;
  if (unread >= MAX_UNREAD) return schedule(20);        // η σελίδα δεν πρόλαβε να δείξει την προηγούμενη έξοδο
  const full = speed === MAX_SPEED && !single;
  const r = JSON.parse(session.advance(full ? 1e9 : 1, SLICE_MS, breakpoints, runTo));
  if (r.out.length) { unread++; quietFrom = Date.now(); send('out', {lines: r.out}); }
  if (r.state === 'done' || r.state === 'error') {
    if (r.marks) send('marks', {marks: r.marks});
    return finish(r.state);
  }
  if (r.state === 'input') {
    waiting = true;
    view('');
    return send('ask', {ask: r.ask});
  }
  if (r.state === 'flood') {
    single = false;
    paused = true;
    view('');
    send('state', {running: true, paused: true, line: r.line});
    return send('loop', {loop: r.loop, paused: true});
  }
  if (full && Date.now() - quietFrom > QUIET_MS) {
    quietFrom = Infinity;                               // μία φορά σε κάθε εκτέλεση
    send('loop', {loop: JSON.parse(session.loop()), paused: false});
  }
  if (r.state === 'break' || single) {
    if (r.state === 'break') runTo = 0;
    single = false;
    paused = true;
    view('');
    return send('state', {running: true, paused: true, line: r.line});
  }
  if (!full) { view(''); send('state', {running: true, paused: false, line: r.line}); }
  else if (Date.now() - lastTrace > 400) { lastTrace = Date.now(); send('view', JSON.parse(session.trace())); }
  next();
}

const actions = {
  configure({options}) { session.configure(JSON.stringify(options)); },
  check({code}) {
    const r = JSON.parse(session.check(code));
    send('out', {lines: r.out, top: true});
    send('marks', {marks: r.marks, first: true});
  },
  flow(m) { send('reply', {id: m.id, data: JSON.parse(session.flow(m.code, m.group, m.mono, m.dark))}); },
  'random-line'(m) { send('reply', {id: m.id, data: JSON.parse(session.random_line(m.code))}); },
  lab(m) { send('reply', {id: m.id, data: JSON.parse(session.lab(m.action, JSON.stringify(m.options)))}); },
  start(m) {
    ({speed, breakpoints} = m);
    runTo = m.runTo ?? 0;
    const r = JSON.parse(session.start(m.code, m.random));
    send('out', {lines: r.out, top: !r.ok});
    send('marks', {marks: r.marks, first: !r.ok});
    if (!r.ok) return send('finished', {state: 'check'});
    active = true; paused = waiting = false; single = !!m.step; quietFrom = Date.now();
    send('started', {arrays: r.arrays});
    send('state', {running: true, paused: false, line: null});
    tick();
  },
  resume(m) {
    if (!active || waiting) return;
    if (m.runTo) runTo = m.runTo;
    paused = false; quietFrom = Date.now();
    send('state', {running: true, paused: false, line: null});
    next();
  },
  step() {
    if (!active || waiting) return;
    if (!paused) {                      // τρέχει ήδη: απλώς σταματά στο σημείο που βρίσκεται
      clearTimeout(timer);
      paused = true;
      view('');
      return send('state', {running: true, paused: true, line: 'last'});
    }
    single = true; paused = false;
    tick();
  },
  input({value, all}) {
    if (!active || !waiting) return;
    waiting = false;
    session.give(value, all); quietFrom = Date.now();
    tick();
  },
  random() { send('random', {value: session.random_for_input()}); },
  stop() { if (active) { session.close(); finish('stopped'); } },
  speed(m) { speed = m.speed; quietFrom = Date.now(); if (active && !paused && !waiting) { clearTimeout(timer); next(); } },
  breakpoints(m) { breakpoints = m.lines; },
  read() { unread = Math.max(0, unread - 1); },
};

const ready = boot().catch(e => { send('failed', {message: String(e?.message ?? e)}); throw e; });
onmessage = async ({data}) => {
  await ready;
  try { actions[data.type](data); }
  catch (e) {
    active = false; clearTimeout(timer);
    send('crashed', {message: String(e?.message ?? e)});
  }
};
