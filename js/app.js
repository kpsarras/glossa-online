// Η εφαρμογή: κουμπιά, συντομεύσεις, εκτέλεση, ρυθμίσεις.
import {L, algSpell, normalize} from './language.js';
import * as ed from './editor.js';
import * as files from './files.js';
import * as ui from './panels.js';
import * as flow from './flow.js';
import * as flowPage from './flow-window.js';
import * as watch from './watch-window.js';
import * as printing from './print.js';
import * as manual from './manual.js';
import * as lab from './lab.js';
import * as share from './share.js';
import * as mentor from './mentor.js';
import * as mentorWindow from './mentor-window.js';

const $ = id => document.getElementById(id);
const {el} = ui;

// ================= ρυθμίσεις (ξεχωριστό πρόθεμα: το GitHub Pages έχει κοινή αποθήκη για όλες τις σελίδες) =================
const store = {
  get(key) { try { return JSON.parse(localStorage.getItem('glossa-online/' + key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem('glossa-online/' + key, JSON.stringify(value)); } catch { /* ιδιωτική περιήγηση */ } },
};
// Ο Μέντωρ-ΑΙ είναι σε δοκιμή: φαίνεται μόνο σε browser που άνοιξε μία φορά τη σελίδα με ?mentor (?mentor=off τον κρύβει)
const wanted = new URLSearchParams(location.search).get('mentor');
if (wanted !== null) store.set('trial', wanted !== 'off');
const trial = wanted !== null ? wanted !== 'off' : !!store.get('trial');
const settings = {
  theme: 'light', size: 15, decimals: -1, warnings: true, upper: true, latin: true, autoArrays: true, foldLatin: false,
  goto: false, speed: 5, flowLabels: 'ΝΑΙ/ΟΧΙ', flowLayout: 'lr', palette: innerWidth > 1250, ...store.get('settings'),
};
const PROGRAM = 'ΠΡΟΓΡΑΜΜΑ Νέο_πρόγραμμα\nΜΕΤΑΒΛΗΤΕΣ\n    ΑΚΕΡΑΙΕΣ: \nΑΡΧΗ\n    \nΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ';
const ALGORITHM = 'Αλγόριθμος Όνομα\n\nΤέλος Όνομα';
const TYPE_HINT = {'ΑΚΕΡΑΙΑ': 'ακέραιος', 'ΠΡΑΓΜΑΤΙΚΗ': 'αριθμός', 'ΧΑΡΑΚΤΗΡΑΣ': 'κείμενο'};

function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  mentorWindow.theme(settings.theme);
  watch.theme(settings.theme);
  document.documentElement.style.setProperty('--code-size', settings.size + 'px');
  $('theme-icon').src = settings.theme === 'dark' ? 'icons/sun.svg' : 'icons/moon.svg';
  $('work').classList.toggle('no-palette', !settings.palette);
  Object.assign(ed.options, {upper: settings.upper, latin: settings.latin, goto: settings.goto});
  ed.refreshColours();
  post('configure', {options: settings});
  store.set('settings', settings);
  refreshFlow();
}

// ================= διερμηνευτής =================
let worker, ready = false, state = 'idle', asking = null, tab = 'vars', tabBefore = 'vars', watchdog;
const post = (type, data = {}) => worker?.postMessage({type, ...data});
/** Ερώτηση στον διερμηνευτή με απάντηση (διάγραμμα, AlgoLab)· {error} αν δεν γίνεται. */
let requests = 0;
const replies = new Map();
let randomLine = {};                      // η γραμμή «! Τυχαία: …» που δείχνει το παράθυρο του «?»
const request = (type, data) => new Promise(resolve => { replies.set(++requests, resolve); post(type, {id: requests, ...data}); });

function startWorker() {
  worker = new Worker(new URL('./worker.js', import.meta.url), {type: 'module'});
  worker.onmessage = ({data}) => on[data.type](data);
  worker.onerror = e => on.failed({message: e.message});
  ready = false;
  post('configure', {options: settings});
}
function restartWorker(message) {
  worker.terminate();
  for (const resolve of replies.values()) resolve({error: 'Ο διερμηνευτής ξαναφορτώνεται.'});
  replies.clear();
  startWorker();
  hideAsk(null);
  ed.showExecLine(null);
  showFlowLine(null);
  setState('idle');
  ui.write([[message, 'info', false]]);
}

const on = {
  ready() { ready = true; setState(state); refreshFlow(); },
  reply({id, data}) { replies.get(id)?.(data); replies.delete(id); },
  failed({message}) {
    $('state').textContent = 'Σφάλμα φόρτωσης';
    ui.write([['Ο διερμηνευτής δεν φορτώθηκε. Έλεγξε τη σύνδεση και ξαναφόρτωσε τη σελίδα.', 'error', true], ['    ' + message, 'normal', false]]);
  },
  crashed({message}) {
    restartWorker('Ο διερμηνευτής σταμάτησε απρόσμενα και ξαναφορτώνεται.');
    console.error(message);
  },
  out({lines, top}) {
    ui.write(lines, () => { post('read'); if (top) $('console').scrollTop = 0; });
  },
  marks({marks, first}) {
    ed.showMarks(marks);
    const error = marks.find(m => m.severity === 'error' && m.line);
    if (error && (first || state !== 'idle')) ed.goTo(error.line);
  },
  started({arrays}) {
    if (settings.autoArrays && arrays && !watch.isOpen('arrays') && !['arrays', 'flow', 'mentor'].includes(tab)) showTab('arrays');
    else if (!arrays && tab === 'arrays') showTab('vars');
  },
  state({paused, line}) {
    if (line === 'last') line = lastLine;
    if (line) lastLine = line;
    ed.showExecLine(line);
    showFlowLine(line);
    setState(paused ? 'paused' : 'running');
  },
  view: data => ui.update(data),
  ask({ask}) {
    asking = ask;
    if (hidden.console) setHidden('console', false);           // εκεί γράφεται η τιμή
    ed.showExecLine(ask.line);
    showFlowLine(ask.line);
    setState('input');
    ui.startWait(ask.name);
    $('ask-name').textContent = ask.name + ' =';
    $('ask-type').textContent = TYPE_HINT[ask.type] ? `(${TYPE_HINT[ask.type]})` : '';
    $('ask-value').value = '';
    $('ask').hidden = false;
    $('ask-value').focus();
    requestAnimationFrame(() => { $('console').scrollTop = $('console').scrollHeight; });      // η λωρίδα μίκρυνε την Οθόνη
  },
  random({value}) { $('ask-value').value = value; $('ask-value').select(); },
  finished({state: how}) {
    clearTimeout(watchdog);
    hideAsk(null);
    if (how === 'stopped') ui.write([['■ Η εκτέλεση διακόπηκε από τον χρήστη.', 'info', false]]);
    ed.showExecLine(null);
    showFlowLine(null);
    setState('idle');
    if (how === 'check') ui.resetPanels('Διόρθωσε τα λάθη και πάτα ξανά «Εκτέλεση».');
  },
};
let lastLine = null;

function setState(s) {
  state = s;
  flowPage.run();
  watch.run();
  const running = s !== 'idle';
  const [text, cls] = {idle: ready ? ['● Έτοιμο', ''] : ['Φορτώνει ο διερμηνευτής…', 'wait'], running: ready ? ['▶ Εκτελείται', 'run'] : ['Φορτώνει ο διερμηνευτής…', 'wait'],
    paused: ['⏸ Παύση', 'pause'], input: ['⌨ Περιμένει τιμή', 'pause']}[s];
  $('state').textContent = text;
  $('state').className = 'chip ' + cls;
  $('run-label').textContent = s === 'paused' ? 'Συνέχεια' : 'Εκτέλεση';
  button('run').disabled = s === 'running' || s === 'input';
  button('check').disabled = running;
  button('stop').disabled = !running;
  ed.setReadOnly(running);
  $('message').textContent = {paused: 'F10 βήμα · F5 συνέχεια · Shift+F5 διακοπή', input: 'Γράψε την τιμή στην Οθόνη και πάτα Enter', running: '', idle: ''}[s];
}
const button = act => document.querySelector(`.toolbar [data-act="${act}"]`);

function begin(extra = {}) {
  ui.clearConsole();
  ui.resetPanels('Ξεκινά η εκτέλεση…');
  ed.showMarks([]);
  lastLine = null;
  setState('running');
  post('start', {code: ed.code(), speed: settings.speed, breakpoints: ed.breakpointLines(), random: $('random').checked, ...extra});
}
function answer(all = false) {
  if (!asking) return;
  const value = $('ask-value').value;
  hideAsk(`${asking.name} ← ${value}`);
  setState('running');
  post('input', {value, all});
}
function hideAsk(text) {
  asking = null;
  $('ask').hidden = true;
  ui.endWait(text);
}

// ================= αρχεία =================
let file = {name: null, handle: null}, saved = '';
const modified = () => ed.code() !== saved;

function load(text, name = null, handle = null, select) {
  if (state !== 'idle') { toast('Πρώτα διάκοψε την εκτέλεση (Esc).'); return; }
  const lost = modified() && ed.code().trim() && ed.code() !== PROGRAM;
  file = {name, handle};
  saved = text;
  ed.setCode(text, select);
  ui.clearConsole();
  ui.resetPanels('Η εκτέλεση δεν έχει ξεκινήσει.');
  title();
  ed.focusEditor();
  if (lost) toast('Ο προηγούμενος κώδικας επιστρέφει με Ctrl+Z.');
}
function title() {
  const code = ed.code();
  $('file-name').textContent = (file.name ?? files.suggestedName(code, ed.isAlg()).replace(/\.\w+$/, '')) + (modified() ? ' ●' : '');
  const n = code.split('\n').length;
  $('file-info').textContent = `${n} ${n === 1 ? 'γραμμή' : 'γραμμές'}`;
  $('mode').textContent = ed.isAlg() ? 'Αλγόριθμος' : 'ΓΛΩΣΣΑ';
}
async function save() {
  const code = ed.code();
  const r = await files.saveFile(code, file.name ?? files.suggestedName(code, ed.isAlg()), file.handle);
  if (!r) return;
  file = {name: r.name, handle: r.handle};
  saved = code;
  title();
  remember();
  toast((r.downloaded ? 'Κατέβηκε στις Λήψεις' : 'Αποθηκεύτηκε') +
    (r.ansi ? '.' : ' σε UTF-8: έχει χαρακτήρες (π.χ. ←) που ο παλιός Διερμηνευτής της ΓΛΩΣΣΑΣ δεν διαβάζει.'));
}
const remember = () => store.set('draft', {code: ed.code(), name: file.name, saved});
let draftTimer;

// ================= κοινοποίηση με link =================
// store «linked»: το πρόγραμμα όπως ήρθε από το τελευταίο link και ο κώδικας (own) που υπήρχε πριν από αυτό
const titleOf = (code, name) => (name ?? files.suggestedName(code, false)).replace(/\.\w+$/, '');
async function openShare() {
  const code = ed.code(), link = await share.makeLink(code, file.name);
  $('share-link').value = link;
  $('share-send').hidden = !navigator.share;
  $('share-note').textContent = link.length > share.LONG
    ? `Το link είναι μεγάλο (${link.length.toLocaleString('el')} χαρακτήρες) και κάποιες εφαρμογές ίσως το κόψουν. Αν δεν ανοίξει, στείλε το πρόγραμμα ως αρχείο.`
    : 'Ο κώδικας βρίσκεται μέσα στο ίδιο το link και δεν ανεβαίνει πουθενά. Αν αλλάξεις το πρόγραμμα, φτιάξε νέο link.';
  const list = share.kept(store);
  $('kept').hidden = !list.length;
  $('kept-list').replaceChildren(...list.map(k => {
    const b = el('button', '', titleOf(k.code, k.name));
    b.type = 'button';
    b.append(el('span', 'sub', new Date(k.time).toLocaleString('el-GR', {day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit'})));
    b.onclick = () => { $('share').close(); restore(k); };
    return b;
  }));
  $('share').showModal();
  $('share-link').select();
}
$('share-copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('share-link').value); $('share-note').textContent = 'Αντιγράφηκε. Κάνε επικόλληση όπου θέλεις να το στείλεις.'; }
  catch { $('share-link').select(); $('share-note').textContent = 'Ο browser δεν επέτρεψε την αντιγραφή. Το link είναι επιλεγμένο: πάτα Ctrl+C.'; }
};
$('share-send').onclick = () => navigator.share({title: titleOf(ed.code(), file.name) + ' · Glossa++', url: $('share-link').value}).catch(() => { /* το ακύρωσε */ });

/** Κρατά ό,τι υπάρχει στον επεξεργαστή, αν είναι δουλειά του χρήστη. Επιστρέφει τον κώδικα που κρατήθηκε. */
function keepOwn() {
  const code = ed.code();
  if (!code.trim() || code === PROGRAM || code === ALGORITHM || code === store.get('linked')?.code) return null;
  return share.keep(store, {code, name: file.name}) ? code : null;
}
async function idle() {
  if (state !== 'idle') actions.stop();
  while (state !== 'idle') await new Promise(r => setTimeout(r, 30));
}
async function openLink() {
  if (!share.isLink(location.hash)) return;
  const hash = location.hash;
  history.replaceState(null, '', location.pathname + location.search);       // η ανανέωση να μη σβήνει όσα γράφονται μετά
  let shared;
  try { shared = await share.readLink(hash); }
  catch (e) { console.warn(e); return toast('Το link δεν είναι ολόκληρο και δεν άνοιξε. Ζήτησε να σου το ξαναστείλουν.'); }
  await idle();
  if (shared.code === ed.code()) return;
  const own = keepOwn() ?? (ed.code() === store.get('linked')?.code ? store.get('linked').own : null);
  load(shared.code, shared.name);
  store.set('linked', {code: shared.code, title: titleOf(shared.code, shared.name), own});
  remember();
  showLinked();
}
async function restore(item) {
  await idle();
  keepOwn();
  share.forget(store, item.code);
  store.set('linked', null);
  load(item.code, item.name);
  remember();
  showLinked();
}
function showLinked() {
  const l = store.get('linked'), own = !!l?.own && share.kept(store).some(k => k.code === l.own);
  $('linked').hidden = !l || !!l.hidden;
  $('linked-back').hidden = !own;
  if (l) $('linked-text').textContent = `Από link: ${l.title}.` + (own ? ' Το δικό σου πρόγραμμα κρατήθηκε.' : '');
}
addEventListener('hashchange', openLink);

let toastTimer;
function toast(text) {
  $('message').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setState(state), 6000);
}

// ================= ενέργειες =================
const actions = {
  'new-program': () => load(PROGRAM, null, null, [10, 10 + 'Νέο_πρόγραμμα'.length]),
  'new-algorithm': () => load(ALGORITHM, null, null, [11, 16]),
  async open() {
    const f = await files.openFile($('file'));
    if (f) load(f.text, f.name, f.handle);
  },
  save,
  print: () => printing.open(),
  share: openShare,
  'linked-back'() { const own = share.kept(store).find(k => k.code === store.get('linked')?.own); if (own) restore(own); },
  'linked-close'() { store.set('linked', {...store.get('linked'), hidden: true}); showLinked(); },
  'phone-close'() { store.set('phone-closed', true); $('phone').hidden = true; },
  'print-trace': () => printing.open('trace'),
  'print-flow': () => printing.open('flow'),
  check() {
    if (state !== 'idle') return;
    ui.clearConsole();
    ed.showMarks([]);
    post('check', {code: ed.code()});
  },
  run() {
    if (state === 'idle') begin();
    else if (state === 'paused') { setState('running'); post('resume'); }
    else if (state === 'input') $('ask-value').focus();
  },
  step() {
    if (state === 'idle') begin({step: true});
    else if (state === 'input') $('ask-value').focus();
    else post('step');
  },
  'run-to'() {
    if (state === 'idle') begin({runTo: ed.cursorLine()});
    else if (state === 'paused') post('resume', {runTo: ed.cursorLine()});
  },
  stop() {
    if (state === 'idle') return;
    post('stop');
    // μια εντολή που υπολογίζει πολλή ώρα (π.χ. τεράστια δύναμη) δεν ακούει τη διακοπή: νέος διερμηνευτής
    clearTimeout(watchdog);
    watchdog = setTimeout(() => { if (state !== 'idle') { restartWorker('■ Η εκτέλεση διακόπηκε από τον χρήστη.'); } }, 1500);
  },
  clear() { if (state !== 'input') ui.clearConsole(); },
  async 'copy-output'() { await navigator.clipboard.writeText(ui.consoleText()); toast('Αντιγράφηκε η Οθόνη.'); },
  async 'copy-trace'() { toast(await ui.copyTrace() ? 'Αντιγράφηκε ο πίνακας τιμών για Word ή Excel.' : 'Ο πίνακας τιμών είναι κενός.'); },
  'random-one': () => post('random'),
  'random-all'() {
    if ($('ask-value').value.trim()) return answer(true);
    const old = on.random;                      // πρώτα μια τυχαία τιμή για αυτή τη ΔΙΑΒΑΣΕ
    on.random = d => { on.random = old; old(d); answer(true); };
    post('random');
  },
  palette() { settings.palette = !settings.palette; applySettings(); },
  theme() { settings.theme = settings.theme === 'dark' ? 'light' : 'dark'; applySettings(); },
  async manual() {
    if (manual.isOpen() && !hidden.side && !ed.hasFocus()) return actions['manual-close']();
    await openManual(ed.hasFocus() ? ed.wordAtCursor() : '');
  },
  'manual-close'() { manual.close(); ed.focusEditor(); },
  'hide-side': () => setHidden('side', !hidden.side),
  'hide-console': () => setHidden('console', !hidden.console),
  arrays() { toggleTab('arrays'); },
  flow() {
    toggleTab('flow');
    if (tab === 'flow' && matchMedia('(max-width:820px)').matches) $('side').scrollIntoView({block: 'end'});      // στο κινητό είναι πιο κάτω
  },
  help: () => $('help').showModal(),
  async 'random-help'() {
    const r = randomLine = await request('random-line', {code: ed.code()}), running = state !== 'idle';
    const text = $('random-line-text'), can = !r.error && !!r.text && !running;
    $('random-line-note').textContent = running ? 'Για να αλλάξεις τη γραμμή, σταμάτησε πρώτα την εκτέλεση.'
      : r.error ? 'Το πρόγραμμα έχει κάποιο λάθος. Διόρθωσέ το (F7) και η γραμμή του θα ετοιμαστεί εδώ. Για παράδειγμα:'
      : r.found ? `Η γραμμή υπάρχει ήδη στο πρόγραμμα (γραμμή ${r.found}). Άλλαξέ την εδώ, αν θέλεις:`
      : r.text ? 'Έτοιμη γραμμή για το πρόγραμμά σου. Άλλαξέ την όπως θέλεις:'
      : 'Το πρόγραμμα δεν έχει ΔΙΑΒΑΣΕ, οπότε δεν χρειάζεται τυχαίες τιμές. Για παράδειγμα:';
    text.value = r.text || '! Τυχαία: ΒΑΘΜΟΣ 1..100, ΦΥΛΟ Α/Κ, ΟΝ επώνυμο';
    text.readOnly = !can;
    $('random-line-put').hidden = !can;
    $('random-line-put').textContent = r.found ? 'Αλλαγή στο πρόγραμμα' : 'Βάλε τη στο πρόγραμμα';
    $('random-line').returnValue = '';
    $('random-line').showModal();
  },
  'random-manual'() { $('random-line').close(); return openManual('ΔΙΑΒΑΣΕ'); },
  'flow-wide'() { flowWide = !flowWide; showTab('flow'); },
  'flow-window'() {
    if (!flowPage.open()) toast('Ο browser εμπόδισε το παράθυρο του διαγράμματος. Επίτρεψε τα αναδυόμενα παράθυρα για αυτή τη σελίδα.');
  },
  'trace-window': () => openWatch('trace', 'του πίνακα τιμών'),
  'arrays-window': () => openWatch('arrays', 'των πινάκων'),
  'flow-in': () => flow.zoomBy(1.2),
  'flow-out': () => flow.zoomBy(1 / 1.2),
  'flow-fit': flow.fit,
  'flow-full': flow.fullSize,
  async 'flow-copy'() { if (await flow.copyImage(paperFlow)) toast('Αντιγράφηκε. Κάνε επικόλληση (Ctrl+V) σε Word ή PowerPoint.'); },
  'flow-png': () => flow.saveImage(paperFlow, 'png'),
  'flow-svg': () => flow.saveImage(paperFlow, 'svg'),
  sketch() {
    // ίδιο όνομα παραθύρου: αν είναι ήδη ανοιχτό, έρχεται μπροστά όπως το άφησες
    if (sketchWindow && !sketchWindow.closed) return sketchWindow.focus();
    sketchWindow = window.open('sketch.html', 'glossa-online-sketch', `popup,width=${Math.min(1100, screen.availWidth - 40)},height=${Math.min(760, screen.availHeight - 60)}`);
    if (!sketchWindow) toast('Ο browser εμπόδισε το παράθυρο του Προχείρου. Επίτρεψε τα αναδυόμενα παράθυρα για αυτή τη σελίδα.');
  },
  mentor() {
    if (!trial) return;
    toggleTab('mentor');
    if (tab !== 'mentor') return;
    if (matchMedia('(max-width:820px)').matches) $('side').scrollIntoView({block: 'end'});
    mentor.focus();
  },
  'mentor-key': mentor.key,
  'mentor-new': mentor.clear,
  'mentor-window'() {
    if (mentor.busy()) return toast('Περίμενε πρώτα να τελειώσει η απάντηση.');
    if (!mentorWindow.open()) toast('Ο browser εμπόδισε το παράθυρο του Μέντωρ-ΑΙ. Επίτρεψε τα αναδυόμενα παράθυρα για αυτή τη σελίδα.');
  },
  'mentor-back': mentorWindow.close,
  'lab-library': () => lab.openLibrary(),
  'lab-data': () => lab.newData(),
  'lab-compare': () => lab.openCompare(),
  breakpoint: () => ed.toggleBreakpoint(),
  convert() { if (state === 'idle') ed.convertCode(); },
  settings: openSettings,
};
let sketchWindow = null;
function openWatch(name, whose) {
  if (!watch.open(name)) toast(`Ο browser εμπόδισε το παράθυρο ${whose}. Επίτρεψε τα αναδυόμενα παράθυρα για αυτή τη σελίδα.`);
}
async function act(name) {
  // κουμπί νεότερης έκδοσης με παλιότερο κώδικα στη μνήμη του browser
  if (!actions[name]) return toast('Βγήκε νέα έκδοση. Κάνε ανανέωση της σελίδας (Ctrl+F5).');
  try { await actions[name](); }
  catch (e) { console.error(e); toast('Δεν έγινε: ' + e.message); }
}

const KEYS = {
  F1: 'manual', F5: 'run', 'Shift+F5': 'stop', F7: 'check', F8: 'flow', F9: 'arrays', F10: 'step', F12: 'sketch', 'Ctrl+F10': 'run-to', 'Ctrl+O': 'open',
  'Ctrl+S': 'save', 'Ctrl+P': 'print', 'Ctrl+Shift+H': 'mentor', 'Ctrl+L': 'lab-library', 'Ctrl+Shift+L': 'lab-data', 'Ctrl+B': 'breakpoint', 'Ctrl+Shift+D': 'theme', 'Ctrl+Shift+P': 'palette',
};
addEventListener('keydown', e => {
  const key = e.key.startsWith('F') && e.key.length > 1 ? e.key : e.code.replace(/^Key/, '');       // Ctrl+S και με ελληνικό πληκτρολόγιο
  const name = KEYS[(e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.shiftKey ? 'Shift+' : '') + key];
  if (name && !e.altKey) {
    e.preventDefault();
    e.stopPropagation();
    if (!document.querySelector('dialog[open]')) act(name);
  } else if (e.key === 'Escape' && state !== 'idle' && !document.querySelector('dialog[open], .cm-search')) act('stop');
}, true);

document.addEventListener('click', e => {
  const opener = e.target.closest('[data-menu]');
  for (const m of document.querySelectorAll('.menu')) {
    const show = opener?.dataset.menu === m.id && m.hidden;
    m.hidden = !show;
    if (show) {
      const r = opener.getBoundingClientRect();
      m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
      m.style.top = (r.bottom + 4 + m.offsetHeight > innerHeight ? r.top - 4 - m.offsetHeight : r.bottom + 4) + 'px';
      m.querySelector('button').focus();
    }
  }
  const b = e.target.closest('[data-act]');
  if (b) act(b.dataset.act);
});
$('random-line').onclose = () => {
  let text = $('random-line-text').value.replace(/\s*\n\s*/g, ' ').trim();
  if ($('random-line').returnValue !== 'put' || !text) return;
  if (!text.startsWith('!')) text = '! ' + text;
  ed.putLine(text, randomLine);
  $('random').checked = true;
  toast('Η γραμμή μπήκε στο πρόγραμμα. Πάτα «Εκτέλεση».');
};
$('random-line-text').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.target.readOnly) $('random-line-put').click(); } };
$('ask').onsubmit = e => { e.preventDefault(); answer(); };

// ================= καρτέλες, παλέτα, παραδείγματα =================
function toggleTab(name) {
  const covered = manual.isOpen() || hidden.side;       // δεν φαίνεται τώρα: πρώτα να φανεί
  setHidden('side', false);
  manual.close();
  showTab(tab === name && !covered ? tabBefore : name);
}
async function openManual(word) {
  await manual.open(word);
  setHidden('side', false);
  if (matchMedia('(max-width:820px)').matches) $('manual').scrollIntoView();
}
manual.setup({
  open(code) {
    if (state !== 'idle') return toast('Πρώτα διάκοψε την εκτέλεση (Esc).');
    load(code);
    if (matchMedia('(max-width:820px)').matches) $('editor-card').scrollIntoView({block: 'center'});
  },
  insert(template) {
    if (state !== 'idle') return toast('Πρώτα διάκοψε την εκτέλεση (Esc).');
    ed.insertTemplate(template, true);
    toast('Μπήκε στον κώδικα, στη θέση του κέρσορα.');
  },
});

const TABS = ['vars', 'trace', 'arrays', 'flow', ...(trial ? ['mentor'] : [])];
function showTab(name) {
  if (name !== tab) tabBefore = tab;
  tab = name;
  $('work').classList.toggle('flow-wide', flowWide && name === 'flow');
  $('flow-wide').setAttribute('aria-pressed', flowWide);
  for (const t of TABS) {
    $('panel-' + t).hidden = t !== name;
    $('tab-' + t).setAttribute('aria-selected', t === name);
    $('tab-' + t).tabIndex = t === name ? 0 : -1;
  }
  ui.refresh();
  refreshFlow();
}
document.querySelector('[role=tablist]').addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) showTab(t.dataset.tab); });
document.querySelector('[role=tablist]').addEventListener('keydown', e => {
  const d = {ArrowRight: 1, ArrowLeft: TABS.length - 1}[e.key];
  if (d) { showTab(TABS[(TABS.indexOf(tab) + d) % TABS.length]); $('tab-' + tab).focus(); }
});

// ================= διάγραμμα ροής =================
// Φτιάχνεται από τον κώδικα όσο η καρτέλα είναι ανοιχτή· σε συντακτικό λάθος μένει το προηγούμενο, ξεθωριασμένο.
let flowLine = null;
function showFlowLine(line) { flowLine = line; flow.highlight(line); }
let flowTurn = 0, flowWide = false, flowCode = '', flowTimer;
const askFlow = (code, dark, group = $('flow-group').checked, mono = $('flow-mono').checked) => request('flow', {code, dark, group, mono});
async function refreshFlow() {
  clearTimeout(flowTimer);
  if (ready) flowPage.refresh();
  if (tab !== 'flow') return;
  const code = ed.code(), turn = ++flowTurn, data = await askFlow(code, settings.theme === 'dark');
  if (turn !== flowTurn) return;
  if (!data.error) flowCode = code;
  flow.show(data);
}
const paperFlow = () => askFlow(flowCode, false);          // η εικόνα βγαίνει πάντα με φωτεινά χρώματα
$('flow-group').onchange = $('flow-mono').onchange = refreshFlow;
/** Πλήκτρο εκτέλεσης από άλλο παράθυρο. */
function remote(name) { if (['run', 'step', 'stop'].includes(name) && !document.querySelector('dialog[open]')) act(name); }
flowPage.setup({
  ask: (dark, group, mono) => askFlow(ed.code(), dark, group, mono),
  dark: () => settings.theme === 'dark',
  options: () => ({group: $('flow-group').checked, mono: $('flow-mono').checked}),
  run: () => ({line: flowLine, state, name: asking?.name}),
  goTo: line => ed.goTo(line),
  act: remote,
});
watch.setup({dark: () => settings.theme === 'dark', run: () => ({state, name: asking?.name}), act: remote});
flow.onLine(line => { ed.goTo(line); if (matchMedia('(min-width:821px)').matches) ed.focusEditor(); });

let paletteMode;
function renderPalette() {
  paletteMode = ed.isAlg();
  const q = normalize($('palette-search').value.trim()), list = $('palette-list');
  list.replaceChildren();
  for (const g of L.palette) {
    const items = g.items.filter(i => i.mode !== (paletteMode ? 'glossa' : 'alg') && normalize(i.label + ' ' + i.help).includes(q));
    if (!items.length) continue;
    const d = el('details');
    d.open = !!q || !g.inline;
    d.append(el('summary', '', g.group));
    for (const i of items) {
      const b = el('button', '', paletteMode ? algSpell(i.label) : i.label);
      b.title = i.help;
      b.onclick = () => ed.insertTemplate(i.template, !g.inline && !i.template.startsWith('<-'));
      const row = el('div', 'p-item');
      row.append(b);
      if (manual.pageOf(i.word)) {
        const ask = el('button', 'p-ask', '?');
        ask.title = 'Τι κάνει; (εγχειρίδιο)';
        ask.setAttribute('aria-label', `Τι κάνει: ${i.label}`);
        ask.onclick = () => openManual(i.word).catch(e => toast('Δεν έγινε: ' + e.message));
        row.append(ask);
      }
      d.append(row);
    }
    list.append(d);
  }
  if (!list.childElementCount) list.append(el('p', 'empty', 'Δεν βρέθηκε εντολή.'));
}
$('palette-search').oninput = renderPalette;

for (const x of L.examples) {
  const b = el('button', '', x.title + (x.algorithm ? ' (αλγόριθμος)' : ''));
  b.onclick = async () => load(await (await fetch('examples/' + x.file)).text(), x.file);
  $('menu-examples').append(b);
}

// ================= παράθυρο ρυθμίσεων =================
const form = $('settings').querySelector('form');
form.decimals.append(new Option('Αυτόματα', -1), ...Array.from({length: 11}, (_, n) => new Option(`${n} δεκαδικ${n === 1 ? 'ό' : 'ά'}`, n)));
function openSettings() {
  for (const f of form.elements) if (f.name in settings) f[f.type === 'checkbox' ? 'checked' : 'value'] = settings[f.name];
  $('settings').showModal();
}
form.onchange = e => {
  const f = e.target;
  if (f.type === 'checkbox') settings[f.name] = f.checked;
  else if (f.checkValidity() && f.value !== '') settings[f.name] = typeof settings[f.name] === 'number' ? Number(f.value) : f.value;
  applySettings();
};
$('speed').value = settings.speed;
$('speed').oninput = () => {
  settings.speed = Number($('speed').value);
  $('speed').parentElement.title = 'Ταχύτητα εκτέλεσης: ' + (settings.speed === 10 ? 'μέγιστη' : `${settings.speed}/10`);
  store.set('settings', settings);
  post('speed', {speed: settings.speed});
};

// ================= διαχωριστικά =================
const hidden = {side: false, console: false, ...store.get('hidden')};
function setHidden(part, hide) {
  hidden[part] = hide;
  $('work').classList.toggle('no-side', hidden.side);
  $('left').classList.toggle('no-console', hidden.console);
  for (const [p, what] of [['side', 'δεξιάς στήλης'], ['console', 'Οθόνης']]) {
    const b = $('hide-' + p);
    b.setAttribute('aria-expanded', !hidden[p]);
    b.title = (hidden[p] ? 'Εμφάνιση ' : 'Απόκρυψη ') + what;
    b.setAttribute('aria-label', b.title);
  }
  store.set('hidden', hidden);
}
/** part: το τμήμα που αλλάζει μέγεθος και κρύβεται, με σύρσιμο ως την άκρη ή διπλό κλικ. */
function splitter(id, part, variable, measure, min, max) {
  const s = $(id), work = $('work');
  const apply = px => {
    const hide = px < min * .6;
    if (hide !== hidden[part]) setHidden(part, hide);
    if (hide) return;
    const v = Math.round(Math.min(Math.max(px, min), max()));
    work.style.setProperty(variable, v + 'px');
    store.set(variable, v);
  };
  s.onpointerdown = e => { s.setPointerCapture(e.pointerId); e.preventDefault(); };
  s.onpointermove = e => { if (s.hasPointerCapture(e.pointerId)) apply(measure(e)); };
  s.onkeydown = e => {
    const d = {ArrowUp: 20, ArrowLeft: 20, ArrowDown: -20, ArrowRight: -20}[e.key];
    if (d) { e.preventDefault(); apply((hidden[part] ? 0 : part === 'side' ? $(manual.isOpen() ? 'manual' : 'side').offsetWidth : $('console-card').offsetHeight) + (hidden[part] && d > 0 ? min : d)); }
  };
  s.ondblclick = () => setHidden(part, !hidden[part]);
  const old = store.get(variable), before = hidden[part];
  if (old) apply(old);
  setHidden(part, before);
}
splitter('split-col', 'side', '--side', e => $('work').getBoundingClientRect().right - e.clientX - 12, 240, () => innerWidth * .6);
splitter('split-row', 'console', '--console', e => $('left').getBoundingClientRect().bottom - e.clientY - 4, 110, () => innerHeight * .7);

if (trial) for (const e of document.querySelectorAll('[data-trial]')) e.hidden = false;
const mentorContext = () => ({code: ed.code(), console: ui.consoleText()});
mentor.setup({store, context: async () => mentorContext(), pages: manual.allPages, toast, changed() {}});
if (trial) mentorWindow.setup({context: mentorContext, dark: () => settings.theme === 'dark'});

lab.setup({
  store,
  ask: (action, options = {}) => request('lab', {action, options}),
  code: ed.code,
  load(code) {
    if (state !== 'idle') return toast('Πρώτα διάκοψε την εκτέλεση (Esc).');
    load(code);
    setHidden('side', false);
    manual.close();
    showTab('arrays');
    if (settings.speed === 10) { $('speed').value = 6; $('speed').oninput(); }          // αλλιώς δεν προλαβαίνει να φανεί τίποτα
    toast('AlgoLab: F10 βήμα-βήμα ή F5 για αυτόματη εκτέλεση. Ctrl+Shift+L νέα δεδομένα.');
  },
  async replace(code) {
    if (state !== 'idle') { actions.stop(); while (state !== 'idle') await new Promise(r => setTimeout(r, 30)); }
    ed.setCode(code);
    ui.clearConsole();
    ui.resetPanels('Η εκτέλεση δεν έχει ξεκινήσει.');
    toast('Νέα δεδομένα στη γραμμή «! Είσοδος».');
  },
});

printing.setup({
  store,
  askFlow: (code, mono) => askFlow(code, false, true, mono),
  title() {
    const name = files.suggestedName(ed.code(), false).slice(0, -4);
    return name === 'πρόγραμμα' ? file.name?.replace(/\.\w+$/, '') ?? 'Πρόγραμμα' : name;
  },
});

// ================= εκκίνηση =================
ed.createEditor($('editor'), {
  change() {
    title();
    if (paletteMode !== ed.isAlg()) renderPalette();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(remember, 400);
    clearTimeout(flowTimer);
    flowTimer = setTimeout(refreshFlow, 500);
  },
  cursor(head) { const p = ed.position(head); $('position').textContent = `Γραμμή ${p.line}, Στήλη ${p.column}`; },
  breakpoints: () => post('breakpoints', {lines: ed.breakpointLines()}),
});
// Μόνο σε κινητά: τα τάμπλετ έχουν μικρή πλευρά 600 και πάνω. Όποιος ήρθε από link θέλει το πρόγραμμα του link, που ανοίγει εδώ.
const phone = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 600;
$('phone').hidden = !phone || share.isLink(location.hash) || !!store.get('phone-closed');
const draft = store.get('draft');
ui.resetPanels('Η εκτέλεση δεν έχει ξεκινήσει.');
startWorker();
load(draft?.code ?? PROGRAM, draft?.name ?? null, null, draft ? undefined : [10, 10 + 'Νέο_πρόγραμμα'.length]);
if (draft) { saved = draft.saved; title(); }
showTab('vars');
renderPalette();
applySettings();
setState('idle');
showLinked();
openLink();
$('version').textContent = `Διερμηνευτής ${L.version} · ${L.author}`;
addEventListener('pagehide', remember);

addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', async e => {
  const f = e.dataTransfer.files[0];
  if (!f) return;
  e.preventDefault();
  const r = await files.readFile(f);
  load(r.text, r.name);
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
