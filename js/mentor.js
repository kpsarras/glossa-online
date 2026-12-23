// Μέντωρ-ΑΙ: συζήτηση στη δεξιά στήλη, όπως στα Windows, ή σε δικό του παράθυρο (mentor-page.js), με πάροχο και κλειδί που βάζει ο ίδιος ο χρήστης.
import * as ed from './editor.js';
import {el, inline} from './dom.js';
import {PANEL, KEY_DIALOG} from './mentor-view.js';
import {system, question} from './mentor-prompt.js';
import {owl, typed} from './owl.js';
import {ask, customUrl, ProviderError, PROVIDERS} from './providers.js';

const $ = id => document.getElementById(id);
const KEY = 'glossa-online/mentor-key', MAX_CODE = 12000, HISTORY = 2;
const LABELS = {error: '🐞 Τι φταίει;', hint: '💡 Υπόδειξη', explain: '🔍 Εξήγησε', ask: '💬 Ερώτηση'};
$('panel-mentor').innerHTML = PANEL;
document.body.insertAdjacentHTML('beforeend', KEY_DIALOG);
const box = $('mentor-chat'), input = $('mentor-text'), form = $('mentor-key').querySelector('form');
let app, talk = [], running = null, asking = false;

// ================= κλειδιά =================
// Ένα κλειδί για κάθε πάροχο, στη μνήμη της καρτέλας ή στον browser αν το ζητήσει ο χρήστης.
const area = kind => { try { return window[kind]; } catch { return null; } };
let memory = {};
function readKeys() {
  for (const k of ['sessionStorage', 'localStorage']) {
    let v = null;
    try { v = area(k)?.getItem(KEY); } catch { /* κλειστή αποθήκη */ }
    if (!v) continue;
    try { return JSON.parse(v); } catch { return {gemini: v}; }        // η πρώτη έκδοση είχε μόνο το κλειδί του Gemini, σκέτο
  }
  return memory;
}
function writeKeys(keys, remember) {
  memory = keys;
  const any = Object.keys(keys).length > 0;
  for (const k of ['sessionStorage', 'localStorage']) {
    try { if (any && (k === 'localStorage') === remember) area(k).setItem(KEY, JSON.stringify(keys)); else area(k).removeItem(KEY); } catch { /* κλειστή αποθήκη */ }
  }
}
function options() {
  const {model, ...o} = app.store.get('mentor') ?? {};
  return {provider: 'gemini', url: '', remember: false, adult: false, ...o, models: o.models ?? (model ? {gemini: model} : {})};
}
/** Ό,τι χρειάζεται μια ερώτηση, ή null αν λείπει κάτι. */
function current() {
  const o = options(), p = PROVIDERS[o.provider], key = readKeys()[o.provider], model = o.models[o.provider] || p.model;
  return key && model && (o.adult || !p.adults) ? {provider: o.provider, key, model, url: customUrl(o.url)} : null;
}

let draft;                     // όσα γράφονται στο παράθυρο για κάθε πάροχο, μέχρι την αποθήκευση
form.provider.append(...Object.entries(PROVIDERS).map(([id, p]) => new Option(p.name, id)));
function showProvider() {
  const id = draft.provider = form.provider.value, p = PROVIDERS[id], custom = id === 'custom';
  form.key.value = draft.keys[id] ?? '';
  form.model.value = draft.models[id] ?? '';
  form.model.placeholder = custom ? 'π.χ. openai/gpt-6-luna' : 'προεπιλογή: ' + p.model;
  $('mentor-model-label').textContent = custom ? 'Μοντέλο' : 'Μοντέλο (προαιρετικό)';
  $('mentor-url').hidden = !custom;
  $('mentor-page').hidden = custom;
  $('mentor-page').querySelector('a').href = p.page ?? '';
  $('mentor-page').querySelector('a').textContent = 'σελίδα κλειδιών: ' + p.label;
  $('mentor-adults').hidden = !p.adults;
  $('mentor-terms').hidden = !!p.adults;
  $('mentor-remove').hidden = !readKeys()[id];
  $('mentor-key-error').textContent = '';
}
function openKey() {
  const o = options();
  draft = {keys: {...readKeys()}, models: {...o.models}};
  form.provider.value = o.provider;
  form.url.value = o.url;
  form.remember.checked = o.remember;
  form.adult.checked = o.adult;
  form.key.type = 'password';
  showProvider();
  $('mentor-key').showModal();
  form.key.focus();
}
/** Τα κλειδιά για το άλλο παράθυρο: η μνήμη της καρτέλας δεν είναι κοινή. */
export const keys = () => ({keys: readKeys(), remember: options().remember});
export function takeKeys({keys, remember}) { writeKeys(keys, remember); state(); }
form.provider.onchange = showProvider;
form.key.oninput = () => { draft.keys[draft.provider] = form.key.value; };
form.model.oninput = () => { draft.models[draft.provider] = form.model.value; };
form.onsubmit = e => {
  if (e.submitter?.value !== 'save') return;
  const id = draft.provider, p = PROVIDERS[id], key = form.key.value.trim(), model = form.model.value.trim().replace(/^models\//, '');
  const wrong = key.length < 10 || /[^\x21-\x7e]/.test(key) ? 'Επικόλλησε ολόκληρο το κλειδί σου.'
    : id === 'custom' && !customUrl(form.url.value) ? 'Γράψε τη διεύθυνση του παρόχου (https://…).'
    : id === 'custom' && !model ? 'Γράψε το όνομα του μοντέλου.'
    : model && !/^[\w.\-:/@]+$/.test(model) ? 'Το όνομα του μοντέλου δεν είναι σωστό.'
    : p.adults && !form.adult.checked ? 'Η Google επιτρέπει το Gemini API μόνο σε άτομα 18 ετών και άνω.' : '';
  if (wrong) { e.preventDefault(); $('mentor-key-error').textContent = wrong; return; }
  const o = options();
  writeKeys({...readKeys(), [id]: key}, form.remember.checked);
  app.store.set('mentor', {provider: id, models: {...o.models, [id]: model}, url: form.url.value.trim(), remember: form.remember.checked, adult: form.adult.checked});
  state();
  app.changed();
};
$('mentor-show').onclick = () => { form.key.type = form.key.type === 'password' ? 'text' : 'password'; };
$('mentor-cancel').onclick = () => $('mentor-key').close();
$('mentor-remove').onclick = () => {
  const {[draft.provider]: gone, ...rest} = readKeys();
  writeKeys(rest, options().remember);
  $('mentor-key').close();
  state();
  app.changed();
};

// ================= εμφάνιση =================
/** Απλό markdown της απάντησης. Όλα μπαίνουν ως κείμενο, ποτέ ως HTML. */
function render(text) {
  const out = [], lines = text.split('\n');
  let list = null;
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].trim();
    if (s.startsWith('```')) {
      const from = ++i;
      while (i < lines.length && !lines[i].trim().startsWith('```')) i++;
      const code = lines.slice(from, i), pre = el('pre'), alg = /^\s*(Αλγόριθμος|Διάβασε|Εμφάνισε|Αν|Για|Όσο|Αρχή_επανάληψης)\s/m.test(code.join('\n'));
      code.forEach((l, n) => { if (n) pre.append('\n'); pre.append(ed.coloured(l, alg)); });
      const last = list?.lastElementChild;
      (last && /^\s/.test(lines[from - 1]) ? last : {append: e => { list = null; out.push(e); }}).append(pre);
      continue;
    }
    if (/^\|.*\|$/.test(s)) {
      const table = el('table'), wrap = el('div', 'm-table');
      for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
        const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()), tr = el('tr');
        if (cells.every(c => /^:?-+:?$/.test(c))) continue;
        for (const c of cells) tr.append(inline(el(table.rows.length ? 'td' : 'th'), c));
        table.append(tr);
      }
      i--;
      list = null;
      wrap.append(table);
      out.push(wrap);
      continue;
    }
    const heading = s.match(/^#{1,6}\s+(.*)$/), item = s.match(/^(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (!s || /^(-{3,}|\*{3,})$/.test(s)) continue;
    if (heading) { list = null; out.push(inline(el('h3'), heading[1].replace(/\*\*/g, ''))); }
    else if (item) {
      const tag = item[1] ? 'OL' : 'UL', nested = /^\s{2,}/.test(lines[i]) && list;
      const li = inline(el('li'), item[2]);
      if (nested) {
        let sub = list.lastElementChild.lastElementChild;
        if (sub?.tagName !== tag) list.lastElementChild.append(sub = el(tag));
        sub.append(li);
      } else {
        if (list?.tagName !== tag) { out.push(list = el(tag)); if (item[1]) list.start = Number(item[1]); }
        list.append(li);
      }
    } else if (list && /^\s{2,}/.test(lines[i])) list.lastElementChild.append(inline(el('p'), s));
    else { list = null; out.push(inline(el('p'), s)); }
  }
  return out;
}
const button = (text, title, f) => { const b = el('button', 'mini', text); b.title = title; b.onclick = f; return b; };
function bubble(m) {
  const row = el('div', 'ai-row ' + m.role);
  if (m.role === 'user') {
    const b = el('div', 'ai-me', m.text || LABELS[m.mode]), n = m.code ? m.code.split('\n').filter(l => l.trim()).length : 0;
    const with_ = [n && `📄 Κώδικας · ${n} ${n === 1 ? 'γραμμή' : 'γραμμές'}`, m.console && '⚠ Μηνύματα Οθόνης', m.cut && 'μόνο η αρχή του κώδικα'].filter(Boolean);
    if (with_.length) b.append(el('span', 'ai-with', with_.join('  ·  ')));
    row.append(b);
  } else {
    m.body = el('div', 'ai-text');
    m.tools = el('div', 'ai-tools');
    m.caption = el('p', 'sub');
    const head = el('div', 'ai-head'), face = el('span', 'owl');
    m.owl = owl(face, 'think');
    head.append(face, m.caption);
    row.append(head, m.body, m.tools);
  }
  m.row = row;
  box.append(row);
}
function paint(m, old = false) {
  m.row.classList.toggle('bad', !!m.error);
  m.owl.mode(m.error ? 'sad' : m.done ? old ? 'idle' : 'hop' : m.text ? 'write' : 'think');
  m.caption.textContent = `Μέντωρ-ΑΙ · ${LABELS[m.mode]} · ${m.model}`;
  if (m.error) {
    m.body.replaceChildren(el('p', '', '⚠ ' + m.error), ...(m.detail ? [el('p', 'sub', 'Αιτία: ' + m.detail)] : []));
    m.tools.replaceChildren(button('↻ Δοκίμασε ξανά', '', () => send(m)), ...(m.badKey ? [button('🗝 Κλειδί', '', () => openKey())] : []));
  } else if (!m.text) m.body.replaceChildren(el('p', 'ai-wait', 'Ο Μέντωρ-ΑΙ σκέφτεται'));
  else m.body.replaceChildren(...render(m.text), ...(m.cut ? [el('p', 'sub', m.cut)] : []));
  if (!m.error) m.tools.replaceChildren(...(m.done ? [
    button('📋 Αντιγραφή', 'Αντιγραφή της απάντησης', async () => { await navigator.clipboard.writeText(m.text); app.toast('Αντιγράφηκε η απάντηση.'); }),
    button('↻ Άλλη εξήγηση', 'Δεν το κατάλαβες; Θα το εξηγήσει αλλιώς, πιο απλά', () => start(m.mode, 'Δεν το κατάλαβα. Εξήγησέ το αλλιώς, πιο απλά.')),
  ] : []));
}
function state() {
  const c = current(), on = !!c;
  $('mentor-setup').hidden = on || !!talk.length;
  $('mentor-hello').hidden = !on || !!talk.length;
  $('mentor-model').textContent = on ? `${PROVIDERS[c.provider].label} · ${c.model}` : 'Βοηθός ΓΛΩΣΣΑΣ · δοκιμαστικά';
  $('mentor-send').textContent = running ? '■' : '↑';
  $('mentor-send').title = running ? 'Διακοπή' : 'Αποστολή (Enter)';
  $('mentor-send').setAttribute('aria-label', $('mentor-send').title);
  for (const b of document.querySelectorAll('[data-mentor]')) b.disabled = !!running;
}

// ================= ερώτηση =================
/** Τα μηνύματα λάθους και προειδοποίησης της Οθόνης, χωρίς την υπόλοιπη έξοδο. */
function errors(screen) {
  const keep = [];
  let take = false;
  for (const l of screen.split('\n')) {
    if (/^\s*(✖|⚠|🧠|Λάθος|Σφάλμα)/.test(l)) take = true;
    else if (!l.startsWith('    ')) take = false;
    if (take && l.trim()) keep.push(l.trimEnd());
  }
  return keep.join('\n').slice(0, 1500);
}
async function start(mode, text) {
  if (running || asking) return;
  if (!current()) return openKey();
  const needs = mode !== 'ask';
  let whole = '', screen = '';
  if (needs || $('mentor-code').checked) {
    asking = true;
    const now = await app.context().finally(() => { asking = false; });
    if (!now && needs) return app.toast('Η σελίδα με τον κώδικα δεν απαντά. Άνοιξε ξανά το Glossa++.');
    if (now) ({code: whole, console: screen} = now);
  }
  if (needs && !whole.trim()) return app.toast('Γράψε πρώτα κώδικα στον επεξεργαστή.');
  if (!needs && !text) return input.focus();
  const me = {role: 'user', mode, text, code: whole.slice(0, MAX_CODE), cut: whole.length > MAX_CODE, console: whole.trim() ? errors(screen) : ''};
  const answer = {role: 'model', mode, me, past: past()};
  $('mentor-setup').hidden = $('mentor-hello').hidden = true;
  for (const m of [me, answer]) { talk.push(m); bubble(m); }
  input.value = '';
  grow();
  return send(answer);
}
/** Οι δύο τελευταίες ολοκληρωμένες ερωτήσεις, για να καταλαβαίνει το «δεν κατάλαβα». */
const past = () => talk.filter(m => m.done).slice(-HISTORY).flatMap(m => [
  {role: 'user', text: m.me.text || LABELS[m.mode]}, {role: 'model', text: m.text.slice(0, 3000)}]);

async function send(m) {
  if (running) return;
  const use = current();
  if (!use) return openKey();
  const stop = running = new AbortController();
  Object.assign(m, {model: use.model, text: '', error: '', detail: '', badKey: false, done: false, cut: ''});
  paint(m);
  state();
  m.row.previousElementSibling.scrollIntoView({block: 'start'});
  let frame = 0;
  const draw = () => {
    frame = 0;
    const low = box.parentElement, follow = low.scrollHeight - low.scrollTop - low.clientHeight < 60;
    paint(m);
    // ακολουθεί το κείμενο όσο φαίνεται ακόμη η αρχή της απάντησης
    if (follow && m.row.offsetHeight < low.clientHeight - 40) low.scrollTop = low.scrollHeight;
  };
  try {
    const r = await ask({
      ...use, signal: stop.signal, system: system(await app.pages(), m.mode),
      turns: [...m.past, {role: 'user', text: question(m.me)}],
      onText(text) { m.text = text; frame ||= requestAnimationFrame(draw); },
    });
    Object.assign(m, {text: r.text, done: true, cut: r.cut ? '(Η απάντηση κόπηκε. Ρώτα κάτι πιο συγκεκριμένο.)' : ''});
  } catch (e) {
    if (e.name === 'AbortError') Object.assign(m, m.text ? {done: true, cut: '(Τη διέκοψες.)'} : {error: 'Διέκοψες την ερώτηση.'});
    else if (e instanceof ProviderError) Object.assign(m, {error: e.message, detail: e.detail, badKey: e.key});
    else { console.error(e); Object.assign(m, {error: 'Κάτι πήγε στραβά. Δοκίμασε ξανά.', detail: e.message}); }
  }
  cancelAnimationFrame(frame);
  if (running === stop) running = null;
  if (talk.includes(m)) { paint(m); if (m.row.offsetHeight < box.parentElement.clientHeight) m.row.scrollIntoView({block: 'nearest'}); }
  state();
  app.changed();
}
function reset() {
  running?.abort();
  running = null;
  talk = [];
  box.replaceChildren();
  state();
  app.changed();
  input.focus();
}

// ================= η συζήτηση πηγαίνει στο άλλο παράθυρο και γυρίζει =================
const KEEP = ['role', 'mode', 'text', 'code', 'cut', 'console', 'model', 'error', 'detail', 'badKey', 'done', 'past'];
export const busy = () => !!running || asking;
/** Η συζήτηση ως απλά δεδομένα. Μια απάντηση που γράφεται ακόμη κρατιέται ως εκεί που έφτασε. */
export const snapshot = () => talk.map(m => {
  const o = Object.fromEntries(KEEP.filter(k => m[k] !== undefined).map(k => [k, m[k]]));
  return m.role === 'model' && !m.done && !m.error ? {...o, ...(m.text ? {done: true, cut: '(Η απάντηση διακόπηκε.)'} : {error: 'Η ερώτηση διακόπηκε.'})} : o;
});
export function restore(list) {
  running?.abort();
  running = null;
  box.replaceChildren();
  talk = list.map(m => ({...m}));
  talk.forEach((m, i) => {
    if (m.role === 'model') m.me = talk[i - 1];
    bubble(m);
    if (m.role === 'model') paint(m, true);
  });
  state();
  box.parentElement.scrollTop = box.parentElement.scrollHeight;
}

// ================= χειρισμός =================
function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight + 2, 150) + 'px'; }
input.oninput = () => { grow(); typed(); };
for (const e of document.querySelectorAll('#panel-mentor [data-owl]')) owl(e, e.dataset.owl);
input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); start('ask', input.value.trim()); } };
$('mentor-send').onclick = () => { if (running) running.abort(); else start('ask', input.value.trim()); };
for (const b of document.querySelectorAll('[data-mentor]')) b.onclick = () => start(b.dataset.mentor, b.dataset.ask ?? input.value.trim());

/** app: {store, context() → {code, console} ή null, pages(), toast(κείμενο), changed()} */
export function setup(a) { app = a; state(); }
export const key = () => openKey();
export const clear = reset;
export const focus = () => { if (current() && matchMedia('(min-width:821px)').matches) input.focus(); };
