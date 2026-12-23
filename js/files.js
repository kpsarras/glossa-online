// Άνοιγμα και αποθήκευση .glo/.alg, συμβατά με το Glossa++ των Windows και τον «Διερμηνευτή της ΓΛΩΣΣΑΣ».
import {normalize} from './language.js';

const TYPES = [{description: 'Προγράμματα ΓΛΩΣΣΑΣ', accept: {'text/plain': ['.glo', '.gls', '.alg', '.txt']}}];

// Windows-1253: ο browser ξέρει μόνο να το διαβάζει, οπότε ο πίνακας για το γράψιμο βγαίνει ανάποδα
const cp1253 = new Map();
{
  const decoder = new TextDecoder('windows-1253');
  for (let i = 0; i < 256; i++) {
    const ch = decoder.decode(Uint8Array.of(i));
    if (ch !== '\uFFFD') cp1253.set(ch, i);
  }
}

/** Windows-1253 με CRLF· αν υπάρχει χαρακτήρας που δεν χωρά εκεί (π.χ. ←), UTF-8. */
export function encode(text) {
  const crlf = text.replace(/\r?\n/g, '\r\n'), bytes = [];
  for (const ch of crlf) {
    if (!cp1253.has(ch)) return {bytes: new TextEncoder().encode(crlf), ansi: false};
    bytes.push(cp1253.get(ch));
  }
  return {bytes: Uint8Array.from(bytes), ansi: true};
}
export function decode(buffer) {
  let text;
  try { text = new TextDecoder('utf-8', {fatal: true}).decode(buffer); }
  catch { text = new TextDecoder('windows-1253').decode(buffer); }
  return text.replace(/\r\n?/g, '\n');
}

/** «ΠΡΟΓΡΑΜΜΑ Βαθμοί» → Βαθμοί.glo */
export function suggestedName(code, algorithm) {
  const line = code.split('\n').map(l => l.split('!', 1)[0].trim()).find(Boolean) ?? '';
  const [, word, name] = line.match(/^(\S+)\s+(.+)$/) ?? [];
  const ok = word && ['ΠΡΟΓΡΑΜΜΑ', 'ΑΛΓΟΡΙΘΜΟΣ'].includes(normalize(word));
  const clean = ok ? name.replace(/[\\/:*?"<>|]/g, '').slice(0, 80).replace(/^[. ]+|[. ]+$/g, '') : '';
  return (clean || 'πρόγραμμα') + (algorithm ? '.alg' : '.glo');
}

/** Επιστρέφει {name, text, handle} ή null αν ο χρήστης ακύρωσε. */
export async function openFile(input) {
  if (window.showOpenFilePicker) {
    try {
      const [handle] = await showOpenFilePicker({types: TYPES});
      return await readFile(await handle.getFile(), handle);
    } catch (e) {
      if (e.name === 'AbortError') return null;
      throw e;
    }
  }
  return new Promise(resolve => {
    input.value = '';
    input.onchange = async () => resolve(input.files[0] ? await readFile(input.files[0]) : null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
export const readFile = async (file, handle = null) => ({name: file.name, text: decode(await file.arrayBuffer()), handle});

/** Γράφει στο ίδιο αρχείο όπου γίνεται· αλλιώς ρωτά πού, ή το κατεβάζει στις Λήψεις. */
export async function saveFile(text, name, handle) {
  const {bytes, ansi} = encode(text);
  if (window.showSaveFilePicker) {
    try {
      handle ??= await showSaveFilePicker({suggestedName: name, types: TYPES});
      const w = await handle.createWritable();
      await w.write(bytes);
      await w.close();
      return {name: handle.name, handle, ansi};
    } catch (e) {
      if (e.name === 'AbortError') return null;
      if (e.name !== 'SecurityError' && e.name !== 'NotAllowedError') throw e;
    }
  }
  download(new Blob([bytes]), name);
  return {name, handle: null, ansi, downloaded: true};
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
