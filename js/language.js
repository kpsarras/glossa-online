// Λέξεις της ΓΛΩΣΣΑΣ και ορθογραφία. Οι λίστες έρχονται από το data/language.json (tools/sync_core.py)·
// οι κανόνες είναι οι ίδιοι με τα keywords.py και editor.py της έκδοσης Windows.

export const L = await (await fetch(new URL('../data/language.json', import.meta.url))).json();

const set = (...lists) => new Set(lists.flat());
export const KEYWORDS = set(L.keywords), ALG_KEYWORDS = set(L.algKeywords), GOTO_WORDS = set(L.gotoWords);
export const TYPES = set(L.types), WORD_OPERATORS = set(L.wordOperators), CONSTANTS = set(L.constants), BUILTINS = set(L.builtins);
export const RESERVED = set(L.keywords, L.types, L.wordOperators, L.constants);

/** Κεφαλαία χωρίς τόνους: «Αρχή» → «ΑΡΧΗ». */
export const normalize = s => s.normalize('NFD').replace(/\p{Mn}/gu, '').toUpperCase();

export const WORD = /[\p{L}_][\p{L}\p{N}_]*/u;
export const WORD_BEFORE = /[\p{L}_][\p{L}\p{N}_]*$/u;
export const isWordChar = ch => /[\p{L}\p{N}_]/u.test(ch);

export function isAlgorithm(source) {
  for (const line of source.split('\n')) {
    const s = line.split('!', 1)[0].trim();
    if (s) return normalize(s.split(/\s+/)[0]) === 'ΑΛΓΟΡΙΘΜΟΣ';
  }
  return false;
}

/** Το τέλος αυτού του κειμένου είναι μέσα σε 'κείμενο' ή σε σχόλιο; */
export function inStringOrComment(left) {
  const outside = left.replace(/'[^']*'|"[^"]*"/g, '');
  return outside.includes('!') || outside.includes("'") || outside.includes('"');
}

export const algSpell = text => text.replace(new RegExp(WORD, 'gu'), w => L.algSpelling[normalize(w)] ?? w);

/** ΓΛΩΣΣΑ: κεφαλαία χωρίς τόνους. Αλγόριθμος: ορθογραφία του βιβλίου. Κείμενα και σχόλια μένουν ίδια. */
export function convertDocument(text, algorithm) {
  const conv = algorithm ? algSpell : normalize;
  return text.split('\n').map(line =>
    line.split(/('[^']*'?|"[^"]*"?|!.*)/).map((part, i) => i % 2 ? part : conv(part)).join('')).join('\n');
}

// ---------- δεσμευμένες λέξεις γραμμένες με αγγλικά (grapse ή grace → ΓΡΑΨΕ) ----------
const KEYBOARD = Object.fromEntries([...'abcdefghijklmnoprstuvwxyz'].map((c, i) => [c, [...'αβψδεφγηιξκλμνοπρστθωςχυζ'][i]]));
const GREEKLISH = {a: 'α', b: 'β', v: 'β', g: 'γ', d: 'δ', e: 'ε', z: 'ζ', h: 'η', i: 'ι', k: 'κ', l: 'λ', m: 'μ', n: 'ν', o: 'ο',
  p: 'π', r: 'ρ', s: 'σ', t: 'τ', y: 'υ', u: 'υ', f: 'φ', w: 'ω', c: 'κ', q: 'κ', j: 'τζ'};
const DIGRAPHS = [['ps', 'ψ'], ['ks', 'ξ'], ['th', 'θ'], ['ch', 'χ'], ['kh', 'χ']];
const hasLatin = s => /[a-z]/i.test(s);
const fromKeyboard = w => normalize([...w].map(c => KEYBOARD[c.toLowerCase()] ?? c).join(''));

function phonetic(word) {
  let t = word;
  for (const [a, b] of [['ΕΙ', 'Ι'], ['ΟΙ', 'Ι'], ['ΕΥ', 'ΕΒ'], ['ΑΥ', 'ΑΒ'], ['Ξ', 'ΚΣ'], ['Ψ', 'ΠΣ']]) t = t.replaceAll(a, b);
  return t.replace(/[ΗΥ]/g, 'Ι').replace(/Ω/g, 'Ο');
}

function greeklish(word) {
  let w = word.toLowerCase();
  for (const [a, b] of DIGRAPHS) w = w.replaceAll(a, b);
  let out = [''];
  for (const ch of w) out = out.flatMap(v => (ch === 'x' ? ['χ', 'ξ'] : [GREEKLISH[ch] ?? ch]).map(o => v + o)).slice(0, 16);
  return out.map(normalize);
}

const FIXABLE = new Set([...KEYWORDS, ...TYPES, ...CONSTANTS, ...BUILTINS, 'ΚΑΙ', 'ΟΧΙ', ...[...ALG_KEYWORDS].filter(w => w !== 'ΤΕΛΟΣ')]);
const BY_SOUND = new Map([...FIXABLE].map(w => [phonetic(w), w]));

export function latinFix(word, algorithm) {
  if (word.length < 2 || !hasLatin(word) || ['DIV', 'MOD'].includes(normalize(word))) return null;
  const known = w => FIXABLE.has(w) || (algorithm && w === 'ΤΕΛΟΣ');
  const typed = fromKeyboard(word);
  if (known(typed)) return typed;
  for (const v of greeklish(word)) {
    const p = phonetic(v);
    const hit = BY_SOUND.get(p) ?? (algorithm && p === 'ΤΕΛΟΣ' ? 'ΤΕΛΟΣ' : null);
    if (hit) return hit;
  }
  return null;
}

const latinForms = prefix => hasLatin(prefix) ? [phonetic(fromKeyboard(prefix)), ...greeklish(prefix).map(phonetic)] : [];

// ---------- αυτόματη συμπλήρωση ----------
const ORDER = {'λέξη': 0, 'τύπος': 0, 'τελεστής': 0, 'σταθερά': 0, 'μεταβλητή': 1, 'δομή': 2, 'συνάρτηση': 3};

/** Ονόματα που υπάρχουν ήδη στον κώδικα (όχι σε κείμενα/σχόλια), εκτός από τη λέξη που γράφεται τώρα. */
function identifiers(text, skipLine, skipCol) {
  const names = new Map();
  text.split('\n').forEach((line, n) => {
    const clean = line.replace(/'[^']*'?|"[^"]*"?|!.*/g, m => ' '.repeat(m.length));
    for (const m of clean.matchAll(new RegExp(WORD, 'gu'))) {
      if (n === skipLine && m.index <= skipCol && skipCol <= m.index + m[0].length) continue;
      const key = normalize(m[0]);
      if (!RESERVED.has(key) && !BUILTINS.has(key) && !names.has(key)) names.set(key, m[0]);
    }
  });
  return names;
}

export function candidates(prefix, text, line, col, algorithm, latin) {
  const np = normalize(prefix), forms = latin ? latinForms(prefix) : [];
  const list = L.completions[algorithm ? 'alg' : 'glossa'].filter(c => c.key.startsWith(np) ||
    (!['DIV', 'MOD', 'ΔΙΩ', 'ΜΟΔ'].includes(c.key) && forms.some(f => phonetic(c.key).startsWith(f))));
  for (const [key, name] of identifiers(text, line, col))
    if (key.startsWith(np)) list.push({label: name, key, insert: name, kind: 'μεταβλητή'});
  return list.sort((a, b) => (a.key !== np) - (b.key !== np) || ORDER[a.kind] - ORDER[b.kind] ||
    a.key.length - b.key.length || a.label.localeCompare(b.label, 'el')).slice(0, 60);
}
