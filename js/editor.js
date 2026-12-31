// Ο επεξεργαστής κώδικα (CodeMirror) με τη συμπεριφορά του επεξεργαστή των Windows (app/editor.py).
import {
  EditorState, StateField, StateEffect, RangeSet, RangeSetBuilder, Compartment, Prec, EditorSelection, Transaction,
  EditorView, Decoration, ViewPlugin, GutterMarker, gutterLineClass, lineNumbers, highlightActiveLine,
  highlightActiveLineGutter, drawSelection, keymap, dropCursor, history, historyKeymap, defaultKeymap, indentMore,
  indentLess, indentUnit, bracketMatching, autocompletion, completionKeymap, acceptCompletion, startCompletion,
  completionStatus, closeCompletion, selectedCompletion, isolateHistory, search, searchKeymap, highlightSelectionMatches, setDiagnostics,
} from '../vendor/codemirror.js';
import {
  L, KEYWORDS, ALG_KEYWORDS, GOTO_WORDS, TYPES, WORD_OPERATORS, CONSTANTS, BUILTINS, WORD_BEFORE, algSpell, candidates,
  convertDocument, inStringOrComment, isAlgorithm, isWordChar, latinFix, normalize,
} from './language.js';

const INDENT = '    ';
export const options = {upper: true, latin: true, goto: false};
let view, algorithm = false, handlers = {};

export const isAlg = () => algorithm;
export const code = () => view.state.doc.toString();

// ================= χρωματισμός (ίδιοι κανόνες με το highlighter.py) =================
const TOKEN = /(?<str>'[^']*'?|"[^"]*"?)|(?<cmt>!.*)|(?<word>[\p{L}_][\p{L}\p{N}_]*)|(?<num>\d+(?:\.\d+)?)|(?<assign><-|←|^\s*&)|(?<op><=|>=|<>|[+\-*/^=<>≤≥≠])/gu;
const mark = Object.fromEntries(['str', 'cmt', 'num', 'assign', 'op', 'keyword', 'type', 'wordop', 'const', 'builtin', 'latin']
  .map(k => [k, Decoration.mark({class: 'g-' + k})]));

function wordKind(word, algorithm) {
  const w = normalize(word);
  if (KEYWORDS.has(w) || (algorithm && ALG_KEYWORDS.has(w)) || (options.goto && GOTO_WORDS.has(w))) return 'keyword';
  if (TYPES.has(w)) return 'type';
  if (WORD_OPERATORS.has(w)) return 'wordop';
  if (CONSTANTS.has(w)) return 'const';
  return BUILTINS.has(w) ? 'builtin' : null;
}

/** Τα κομμάτια μιας γραμμής που χρωματίζονται, με τη σειρά. */
export function* tokens(line, alg = algorithm) {
  for (const m of line.matchAll(TOKEN)) {
    const [group, text] = Object.entries(m.groups).find(([, t]) => t !== undefined);
    const kind = group === 'word' ? wordKind(text, alg) : group;
    if (kind) yield {at: m.index, length: text.length, kind};
    else for (const l of text.matchAll(/[A-Za-z]+/g)) yield {at: m.index + l.index, length: l[0].length, kind: 'latin'};
  }
}

/** Μια γραμμή κώδικα έξω από τον επεξεργαστή (εγχειρίδιο, εκτύπωση), με τα ίδια χρώματα. */
export function coloured(line, alg) {
  const out = document.createDocumentFragment();
  let last = 0;
  for (const {at, length, kind} of tokens(line, alg)) {
    const s = document.createElement('span');
    s.className = 'g-' + kind;
    s.textContent = line.slice(at, at + length);
    out.append(line.slice(last, at), s);
    last = at + length;
  }
  out.append(line.slice(last));
  return out;
}

function colour(v) {
  const b = new RangeSetBuilder();
  for (const {from, to} of v.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = v.state.doc.lineAt(pos);
      for (const {at, length, kind} of tokens(line.text)) b.add(line.from + at, line.from + at + length, mark[kind]);
      pos = line.to + 1;
    }
  }
  return b.finish();
}
const recolour = StateEffect.define();
const highlighter = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = colour(v); }
  update(u) {
    if (u.docChanged || u.viewportChanged || u.transactions.some(t => t.effects.some(e => e.is(recolour)))) this.decorations = colour(u.view);
  }
}, {decorations: p => p.decorations});

// ================= γραμμές: εκτέλεση, λάθη, σημεία διακοπής =================
const setExec = StateEffect.define(), setMarks = StateEffect.define(), toggleBp = StateEffect.define(), clearBps = StateEffect.define();
const lineClass = c => Decoration.line({class: c});
const lineAt = (state, n) => state.doc.line(Math.min(Math.max(n, 1), state.doc.lines));

const execLine = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setExec)) deco = e.value ? Decoration.set(lineClass('g-exec').range(lineAt(tr.state, e.value).from)) : Decoration.none;
    return deco;
  },
  provide: f => EditorView.decorations.from(f),
});
const errorLines = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMarks)) {
      const worst = new Map();
      for (const m of e.value) if (m.line && worst.get(m.line) !== 'error') worst.set(m.line, m.severity);
      deco = Decoration.set([...worst].map(([n, s]) => lineClass('g-line-' + s).range(lineAt(tr.state, n).from)), true);
    }
    return deco;
  },
  provide: f => EditorView.decorations.from(f),
});
const dot = new class extends GutterMarker { elementClass = 'g-breakpoint'; }();
const breakpoints = StateField.define({
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(clearBps)) set = RangeSet.empty;
      if (!e.is(toggleBp)) continue;
      let had = false;
      set.between(e.value, e.value, () => { had = true; });
      set = had ? set.update({filter: from => from !== e.value}) : set.update({add: [dot.range(e.value)]});
    }
    return set;
  },
  provide: f => gutterLineClass.from(f),
});

export function breakpointLines() {
  const out = new Set();
  view.state.field(breakpoints).between(0, view.state.doc.length, from => { out.add(view.state.doc.lineAt(from).number); });
  return [...out];
}
export const cursorLine = () => view.state.doc.lineAt(view.state.selection.main.head).number;
/** Η λέξη κάτω από τον κέρσορα, ή η επιλογή (για το εγχειρίδιο). */
export function wordAtCursor() {
  const {from, to, head} = view.state.selection.main, line = view.state.doc.lineAt(head), col = head - line.from;
  if (from !== to) return view.state.sliceDoc(from, Math.min(to, from + 60)).trim();
  if (line.text.slice(Math.max(col - 2, 0), col + 2).includes('<-')) return '<-';
  let i = col, j = col;
  while (i > 0 && isWordChar(line.text[i - 1])) i--;
  while (j < line.text.length && isWordChar(line.text[j])) j++;
  return line.text.slice(i, j);
}
export const hasFocus = () => view.hasFocus;
export function toggleBreakpoint(line = cursorLine()) {
  view.dispatch({effects: toggleBp.of(lineAt(view.state, line).from)});
  handlers.breakpoints?.();
}
export function clearBreakpoints() { view.dispatch({effects: clearBps.of(null)}); handlers.breakpoints?.(); }

export function showExecLine(line) {
  const effects = [setExec.of(line)];
  if (line) effects.push(EditorView.scrollIntoView(lineAt(view.state, line).from, {y: 'nearest', yMargin: 60}));
  view.dispatch({effects});
}
export function showMarks(marks) {
  const list = marks.filter(m => m.line && m.line <= view.state.doc.lines);
  view.dispatch({effects: setMarks.of(list)});
  view.dispatch(setDiagnostics(view.state, list.map(m => {
    const l = view.state.doc.line(m.line), start = l.from + l.text.length - l.text.trimStart().length;
    return {from: Math.min(start, l.to), to: l.to, severity: m.severity, message: m.message};
  })));
}
export function goTo(line) {
  const l = lineAt(view.state, line);
  view.dispatch({selection: {anchor: l.from}, effects: EditorView.scrollIntoView(l.from, {y: 'center'})});
  view.focus();
}

// ================= πληκτρολόγηση =================
const leftOf = (state, pos) => { const l = state.doc.lineAt(pos); return l.text.slice(0, pos - l.from); };

/** Μικρά → ΚΕΦΑΛΑΙΑ χωρίς τόνους την ώρα που γράφονται (μόνο στη ΓΛΩΣΣΑ, όχι σε κείμενα και σχόλια). */
const upperFilter = EditorState.transactionFilter.of(tr => {
  if (!options.upper || algorithm || !tr.docChanged || !tr.isUserEvent('input.type') || tr.isUserEvent('input.type.compose')) return tr;
  const changes = [];
  let differs = false;
  tr.changes.iterChanges((from, to, _a, _b, ins) => {
    let text = ins.toString();
    if (/^\p{L}$/u.test(text) && !inStringOrComment(leftOf(tr.startState, from))) {
      const up = normalize(text);
      if (up !== text && up.length === text.length) { text = up; differs = true; }
    }
    changes.push({from, to, insert: text});
  });
  return differs ? {changes, selection: tr.newSelection, effects: tr.effects, scrollIntoView: true, userEvent: 'input.type'} : tr;
});

/** Τέλος λέξης: grapse → ΓΡΑΨΕ, και ό,τι έμεινε με μικρά ή τόνους (π.χ. από «νεκρό» πλήκτρο τόνου) → κεφαλαία. */
function finishWord(v, end) {
  const left = leftOf(v.state, end), m = left.match(WORD_BEFORE);
  if (!m || inStringOrComment(left)) return;
  const word = m[0];
  let fixed = (options.latin && latinFix(word, algorithm)) || word;
  if (algorithm) fixed = fixed === word ? word : L.algSpelling[fixed] ?? fixed;
  else if (options.upper) fixed = normalize(fixed);
  if (fixed === word) return;
  const head = v.state.selection.main.head;
  v.dispatch({
    changes: {from: end - word.length, to: end, insert: fixed}, userEvent: 'input.complete',
    selection: {anchor: head >= end ? head + fixed.length - word.length : head},
  });
}
const wordEnd = EditorView.updateListener.of(u => {
  if (!u.docChanged || !u.transactions.some(t => t.isUserEvent('input.type'))) return;
  const head = u.state.selection.main.head, last = head ? u.state.sliceDoc(head - 1, head) : '';
  if (last && last !== '\n' && !isWordChar(last)) setTimeout(() => {
    if (view.state.selection.main.head === head) finishWord(view, head - 1);
  });
});

const indentOf = t => t.length - t.trimStart().length;
/** Η πρώτη γραμμή μιας εντολής που συνεχίζεται με «&». */
function statementStart(state, line) {
  while (line.number > 1 && line.text.trimStart().startsWith('&')) line = state.doc.line(line.number - 1);
  return line;
}

function newline(v) {
  if (v.state.readOnly) return true;
  if (v.state.selection.main.empty) finishWord(v, v.state.selection.main.head);
  const {state} = v, {from, to} = state.selection.main;
  const line = state.doc.lineAt(from), left = line.text.slice(0, from - line.from);
  const first = statementStart(state, line);
  let indent = ' '.repeat(first.number === line.number ? indentOf(left + 'x') : indentOf(first.text)), text = left.trim();
  if (first.number !== line.number) {
    const parts = [];
    for (let n = first.number; n < line.number; n++) parts.push(state.doc.line(n).text);
    text = [...parts, left].map(s => s.trim().replace(/^&\s*/, '')).join(' ');
  }
  const t = normalize(text);
  if (L.indentEquals.includes(t) || L.indentStarts.some(s => t.startsWith(s)) || L.indentEnds.some(s => t.endsWith(s))) indent += INDENT;
  v.dispatch({changes: {from, to, insert: '\n' + indent}, selection: {anchor: from + 1 + indent.length}, scrollIntoView: true, userEvent: 'input'});
  return true;
}
function enter(v) {
  if (completionStatus(v.state) === 'active') {
    // αν η λέξη είναι ήδη ολόκληρη (π.χ. ΑΡΧΗ), το Enter αλλάζει γραμμή αντί να την ξαναγράψει
    const typed = leftOf(v.state, v.state.selection.main.head).match(WORD_BEFORE)?.[0];
    if (selectedCompletion(v.state)?.insert !== typed) return acceptCompletion(v);
    closeCompletion(v);
  }
  return newline(v);
}
function continuation(v) {
  const {state} = v, {from, to} = state.selection.main;
  const insert = '\n' + ' '.repeat(indentOf(statementStart(state, state.doc.lineAt(from)).text)) + INDENT + '& ';
  v.dispatch({changes: {from, to, insert}, selection: {anchor: from + insert.length}, scrollIntoView: true, userEvent: 'input'});
  return true;
}
/** Backspace μέσα στην εσοχή: πάει στη στήλη της δομής που περικλείει. */
function backspace(v) {
  const {state} = v, sel = state.selection.main;
  if (!sel.empty || state.readOnly) return false;
  const line = state.doc.lineAt(sel.head), col = sel.head - line.from;
  if (!col || line.text.slice(0, col).trim()) return false;
  let target = Math.floor((col - 1) / 4) * 4;
  for (let n = line.number - 1; n >= 1; n--) {
    const t = state.doc.line(n).text;
    if (t.trim() && indentOf(t) < col) { target = indentOf(t); break; }
  }
  v.dispatch({changes: {from: line.from + target, to: sel.head}, userEvent: 'delete.backward'});
  return true;
}
function tab(v) {
  if (completionStatus(v.state) === 'active') return acceptCompletion(v);
  if (!v.state.selection.main.empty) return indentMore(v);
  finishWord(v, v.state.selection.main.head);
  v.dispatch(v.state.replaceSelection(INDENT), {scrollIntoView: true, userEvent: 'input'});
  return true;
}

// ================= αυτόματη συμπλήρωση και παλέτα =================
function insertAt(v, from, to, template, base) {
  const text = template.replaceAll('{I}', INDENT).replaceAll('\n', '\n' + base);
  const caret = text.indexOf('$'), insert = text.replace('$', '');
  v.dispatch({changes: {from, to, insert}, selection: {anchor: from + (caret < 0 ? insert.length : caret)}, scrollIntoView: true, userEvent: 'input.complete'});
  v.focus();
}
function complete(ctx) {
  const line = ctx.state.doc.lineAt(ctx.pos), left = line.text.slice(0, ctx.pos - line.from);
  const prefix = left.match(WORD_BEFORE)?.[0] ?? '';
  if (inStringOrComment(left) || (!ctx.explicit && prefix.length < 2)) return null;
  const list = candidates(prefix, code(), line.number - 1, ctx.pos - line.from, algorithm, options.latin);
  if (!list.length || (!ctx.explicit && list.length === 1 && list[0].insert === prefix)) return null;
  const base = ' '.repeat(indentOf(line.text));
  return {
    from: ctx.pos - prefix.length, filter: false,
    options: list.map(c => ({
      label: c.label, insert: c.insert, type: {'δομή': 'block', 'συνάρτηση': 'builtin', 'μεταβλητή': 'name', 'τύπος': 'type', 'σταθερά': 'const'}[c.kind] ?? 'keyword',
      apply: (v, _c, from, to) => insertAt(v, from, to, c.kind === 'μεταβλητή' && options.upper && !algorithm ? normalize(c.insert) : c.insert, base),
    })),
  };
}
/** Από την παλέτα εντολών: ολόκληρες εντολές σε δική τους γραμμή, τελεστές και συναρτήσεις στη θέση του κέρσορα. */
export function insertTemplate(template, statement) {
  if (view.state.readOnly) return;
  if (algorithm) template = algSpell(template);
  const {from, to} = view.state.selection.main, line = view.state.doc.lineAt(from);
  const base = ' '.repeat(indentOf(line.text)), before = line.text.slice(0, from - line.from);
  if (!statement) return insertAt(view, from, to, (before && !/[\s([]$/.test(before) ? ' ' : '') + template, base);
  if (before.trim()) insertAt(view, line.to, line.to, '\n' + template, base);
  else insertAt(view, line.from, Math.max(to, line.from + base.length), base + template, base);
}

// ================= δημιουργία =================
const readOnly = new Compartment();
const PHRASES = {
  Find: 'Εύρεση', Replace: 'Αντικατάσταση', next: 'επόμενο', previous: 'προηγούμενο', all: 'όλα', 'match case': 'πεζά/κεφαλαία',
  'by word': 'ολόκληρη λέξη', regexp: 'κανονική έκφραση', replace: 'αντικατάσταση', 'replace all': 'όλων', close: 'κλείσιμο',
  'Go to line': 'Μετάβαση στη γραμμή', go: 'πήγαινε',
};

export function createEditor(parent, on) {
  handlers = on;
  view = new EditorView({
    parent,
    state: EditorState.create({
      extensions: [
        EditorState.phrases.of(PHRASES),
        lineNumbers({domEventHandlers: {mousedown(v, block) { toggleBreakpoint(v.state.doc.lineAt(block.from).number); return true; }}}),
        highlightActiveLine(), highlightActiveLineGutter(), drawSelection(), dropCursor(), history(), bracketMatching(),
        highlightSelectionMatches({wholeWords: true}), search({top: true}),
        indentUnit.of(INDENT), EditorState.tabSize.of(4), readOnly.of([]),
        execLine, errorLines, breakpoints, highlighter, upperFilter, wordEnd,
        autocompletion({override: [complete], defaultKeymap: false, icons: false, maxRenderedOptions: 60}),
        Prec.highest(keymap.of([
          {key: 'Enter', run: enter, shift: continuation}, {key: 'Tab', run: tab, shift: indentLess},
          {key: 'Backspace', run: backspace}, {key: 'Ctrl-Space', run: startCompletion},
        ])),
        keymap.of([...completionKeymap.filter(k => k.key !== 'Enter'), ...searchKeymap, ...historyKeymap, ...defaultKeymap]),
        EditorView.contentAttributes.of({'aria-label': 'Κώδικας ΓΛΩΣΣΑΣ', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off'}),
        EditorView.updateListener.of(u => {
          if (u.docChanged) {
            const alg = isAlgorithm(u.state.doc.sliceString(0, 2000));
            if (alg !== algorithm) { algorithm = alg; setTimeout(() => view.dispatch({effects: recolour.of(null)})); }
            handlers.change?.();
            if (u.state.field(breakpoints).size) handlers.breakpoints?.();
          }
          if (u.docChanged || u.selectionSet) handlers.cursor?.(u.state.selection.main.head);
        }),
      ],
    }),
  });
  return view;
}

/** Νέος κώδικας (άνοιγμα, παράδειγμα): καθαρό ιστορικό αναίρεσης δεν χρειάζεται, το Ctrl+Z φέρνει πίσω τον προηγούμενο.
    first: ο πρώτος κώδικας της σελίδας δεν αναιρείται, αλλιώς το Ctrl+Z θα άδειαζε τον επεξεργαστή. */
export function setCode(text, select, first = false) {
  view.dispatch({
    changes: {from: 0, to: view.state.doc.length, insert: text},
    selection: select ? EditorSelection.range(...select) : {anchor: 0},
    effects: [setMarks.of([]), setExec.of(null), clearBps.of(null), EditorView.scrollIntoView(0)],
    annotations: [Transaction.userEvent.of('load'), first ? Transaction.addToHistory.of(false) : isolateHistory.of('full')],
  });
  handlers.breakpoints?.();
}
export function convertCode() {
  const now = code(), text = convertDocument(now, algorithm);
  if (text !== now) view.dispatch({changes: {from: 0, to: now.length, insert: text}, selection: {anchor: Math.min(view.state.selection.main.head, text.length)}});
}
export function setReadOnly(on) {
  view.dispatch({effects: readOnly.reconfigure(on ? EditorState.readOnly.of(true) : [])});
}
/** Νέα γραμμή κάτω από τη γραμμή after, ή στη θέση της γραμμής found αν υπάρχει ήδη. */
export function putLine(text, {after, found}) {
  const l = lineAt(view.state, found ?? after), from = found ? l.from : l.to, insert = found ? text : '\n' + text;
  view.dispatch({changes: {from, to: l.to, insert}, selection: {anchor: from + insert.length}, scrollIntoView: true, userEvent: 'input'});
  view.focus();
}
export const refreshColours = () => view.dispatch({effects: recolour.of(null)});
export const focusEditor = () => view.focus();
export function position(head) {
  const l = view.state.doc.lineAt(head);
  return {line: l.number, column: head - l.from + 1, lines: view.state.doc.lines};
}
