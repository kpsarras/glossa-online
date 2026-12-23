// Μέντωρ-ΑΙ: συζήτηση στη δεξιά στήλη, όπως στα Windows, με κλειδί που βάζει ο ίδιος ο χρήστης.
import * as ed from './editor.js';
import {el} from './panels.js';
import {inline, allPages} from './manual.js';
import {system, question} from './mentor-prompt.js';
import {ask, GeminiError, MODEL} from './gemini.js';

const $ = id => document.getElementById(id);
const KEY = 'glossa-online/mentor-key', MAX_CODE = 12000, HISTORY = 2;
const LABELS = {error: '🐞 Τι φταίει;', hint: '💡 Υπόδειξη', explain: '🔍 Εξήγησε', ask: '💬 Ερώτηση'};
const box = $('mentor-chat'), input = $('mentor-text'), form = $('mentor-key').querySelector('form');
let app, talk = [], running = null;

// ================= κλειδί =================
// Στη μνήμη της καρτέλας, ή στον browser αν το ζητήσει ο χρήστης.
const area = kind => { try { return window[kind]; } catch { return null; } };
const readKey = () => { for (const k of ['sessionStorage', 'localStorage']) { try { const v = area(k)?.getItem(KEY); if (v) return v; } catch { /* κλειστή αποθήκη */ } } return memory; };
let memory = '';
function writeKey(key, remember) {
  memory = key;
  for (const k of ['sessionStorage', 'localStorage']) {
    try { if (key && (k === 'localStorage') === remember) area(k).setItem(KEY, key); else area(k).removeItem(KEY); } catch { /* κλειστή αποθήκη */ }
  }
}
const options = () => app.store.get('mentor') ?? {};
const ready = () => !!readKey() && !!options().adult;

function openKey(message = '') {
  form.key.value = readKey();
  form.model.value = options().model ?? '';
  form.model.placeholder = 'προεπιλογή: ' + MODEL;
  form.remember.checked = !!options().remember;
  form.adult.checked = !!options().adult;
  form.key.type = 'password';
  $('mentor-key-error').textContent = message;
  $('mentor-remove').hidden = !readKey();
  $('mentor-key').showModal();
  form.key.focus();
}
form.onsubmit = e => {
  if (e.submitter?.value !== 'save') return;
  const key = form.key.value.trim(), model = form.model.value.trim().replace(/^models\//, '');
  const wrong = key.length < 20 || /[^\x21-\x7e]/.test(key) ? 'Επικόλλησε ολόκληρο το κλειδί σου.'
    : model && !/^[\w.-]+$/.test(model) ? 'Το όνομα του μοντέλου δεν είναι σωστό.'
    : !form.adult.checked ? 'Η Google επιτρέπει το Gemini API μόνο σε άτομα 18 ετών και άνω.' : '';
  if (wrong) { e.preventDefault(); $('mentor-key-error').textContent = wrong; return; }
  writeKey(key, form.remember.checked);
  app.store.set('mentor', {model, remember: form.remember.checked, adult: true});
  state();
};
$('mentor-show').onclick = () => { form.key.type = form.key.type === 'password' ? 'text' : 'password'; };
$('mentor-cancel').onclick = () => $('mentor-key').close();
$('mentor-remove').onclick = () => { writeKey('', false); app.store.set('mentor', null); $('mentor-key').close(); state(); };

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
    row.append(el('p', 'sub', `Μέντωρ-ΑΙ · ${LABELS[m.mode]}`), m.body, m.tools);
  }
  m.row = row;
  box.append(row);
}
function paint(m) {
  m.row.classList.toggle('bad', !!m.error);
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
  const on = ready(), {model} = options();
  $('mentor-setup').hidden = on || !!talk.length;
  $('mentor-hello').hidden = !on || !!talk.length;
  $('mentor-model').textContent = on ? `Gemini · ${model || MODEL}` : 'Βοηθός ΓΛΩΣΣΑΣ · δοκιμαστικά';
  $('mentor-send').textContent = running ? '■' : '↑';
  $('mentor-send').title = running ? 'Διακοπή' : 'Αποστολή (Enter)';
  $('mentor-send').setAttribute('aria-label', $('mentor-send').title);
  for (const b of document.querySelectorAll('[data-mentor]')) b.disabled = !!running;
}

// ================= ερώτηση =================
/** Τα μηνύματα λάθους και προειδοποίησης της Οθόνης, χωρίς την υπόλοιπη έξοδο. */
function errors() {
  const keep = [];
  let take = false;
  for (const l of app.console().split('\n')) {
    if (/^\s*(✖|⚠|🧠|Λάθος|Σφάλμα)/.test(l)) take = true;
    else if (!l.startsWith('    ')) take = false;
    if (take && l.trim()) keep.push(l.trimEnd());
  }
  return keep.join('\n').slice(0, 1500);
}
function start(mode, text) {
  if (running) return;
  if (!ready()) return openKey();
  const needs = mode !== 'ask', whole = needs || $('mentor-code').checked ? ed.code() : '';
  if (needs && !whole.trim()) return app.toast('Γράψε πρώτα κώδικα στον επεξεργαστή.');
  if (!needs && !text) return input.focus();
  const me = {role: 'user', mode, text, code: whole.slice(0, MAX_CODE), cut: whole.length > MAX_CODE, console: whole.trim() ? errors() : ''};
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
  if (!ready()) return openKey();
  const stop = running = new AbortController();
  Object.assign(m, {text: '', error: '', detail: '', badKey: false, done: false, cut: ''});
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
      key: readKey(), model: options().model || MODEL, signal: stop.signal, system: system(await allPages(), m.mode),
      turns: [...m.past, {role: 'user', text: question(m.me)}],
      onText(text) { m.text = text; frame ||= requestAnimationFrame(draw); },
    });
    Object.assign(m, {text: r.text, done: true, cut: r.cut ? '(Η απάντηση κόπηκε. Ρώτα κάτι πιο συγκεκριμένο.)' : ''});
  } catch (e) {
    if (e.name === 'AbortError') Object.assign(m, m.text ? {done: true, cut: '(Τη διέκοψες.)'} : {error: 'Διέκοψες την ερώτηση.'});
    else if (e instanceof GeminiError) Object.assign(m, {error: e.message, detail: e.detail, badKey: e.key});
    else { console.error(e); Object.assign(m, {error: 'Κάτι πήγε στραβά. Δοκίμασε ξανά.', detail: e.message}); }
  }
  cancelAnimationFrame(frame);
  if (running === stop) running = null;
  if (m.row.isConnected) paint(m);
  state();
}
function reset() {
  running?.abort();
  running = null;
  talk = [];
  box.replaceChildren();
  state();
  input.focus();
}

// ================= χειρισμός =================
function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight + 2, 150) + 'px'; }
input.oninput = grow;
input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); start('ask', input.value.trim()); } };
$('mentor-send').onclick = () => { if (running) running.abort(); else start('ask', input.value.trim()); };
for (const b of document.querySelectorAll('[data-mentor]')) b.onclick = () => start(b.dataset.mentor, b.dataset.ask ?? input.value.trim());

/** app: {store, console(), toast(κείμενο)} */
export function setup(a) { app = a; state(); }
export const key = () => openKey();
export const clear = reset;
export const focus = () => { if (ready() && matchMedia('(min-width:821px)').matches) input.focus(); };
