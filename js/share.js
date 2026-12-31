// Κοινοποίηση με link: ο κώδικας μπαίνει συμπιεσμένος μέσα στο ίδιο το link, μετά το #, οπότε δεν στέλνεται σε server.
// #p= συμπιεσμένο, #t= χωρίς συμπίεση (παλιοί browser). Το τελικό «e» δείχνει ότι το link δεν κόπηκε στη μεταφορά.
const MAX = 1_000_000, KEEP = 50;
export const LONG = 4000;                            // από εδώ και πάνω κάποιες εφαρμογές κόβουν το link

const pack = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unpack = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function pipe(bytes, transform) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader(), parts = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    if ((size += value.length) > MAX) { reader.cancel(); throw new Error('πολύ μεγάλο'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function makeLink(code, name) {
  const bytes = new TextEncoder().encode(JSON.stringify(name ? {code, name} : {code}));
  const body = window.CompressionStream ? 'p=' + pack(await pipe(bytes, new CompressionStream('deflate-raw'))) : 't=' + pack(bytes);
  return new URL('./', location.href).href + '#' + body + 'e';
}
export const isLink = hash => /^#[pt]=/.test(hash);
/** {code, name}· σφάλμα αν το link είναι κομμένο ή χαλασμένο. */
export async function readLink(hash) {
  const text = decodeURIComponent(hash.slice(3)).trim();
  if (!text.endsWith('e')) throw new Error('κομμένο');
  let bytes = unpack(text.slice(0, -1));
  if (hash[1] === 'p') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  const {code, name} = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  if (typeof code !== 'string' || code.length > MAX) throw new Error('χωρίς κώδικα');
  const clean = typeof name === 'string' ? name.replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 80) : '';
  return {code: code.replace(/\r\n?/g, '\n'), name: /[^. ].*\.(glo|gls|alg|txt)$/i.test(clean) ? clean : null};
}

// ================= «Τα προγράμματά μου»: όσα έφυγαν από τον επεξεργαστή (νέο, παράδειγμα, αρχείο, link) =================
/** Νεότερα πρώτα: [{code, name, title, time}] */
export const kept = store => store.get('kept') ?? [];
export function keep(store, item) {
  store.set('kept', [{...item, time: Date.now()}, ...kept(store).filter(k => k.code !== item.code)].slice(0, KEEP));
  return kept(store)[0]?.code === item.code;         // false αν η αποθήκη του browser είναι γεμάτη ή κλειστή
}
export const unforget = (store, item) => store.set('kept', [item, ...kept(store)].sort((a, b) => b.time - a.time).slice(0, KEEP));
export const forget = (store, code) => store.set('kept', kept(store).filter(k => k.code !== code));
