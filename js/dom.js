// Μικρά βοηθήματα για τη σελίδα, κοινά σε όλα τα αρχεία. Το κείμενο μπαίνει πάντα ως κείμενο, ποτέ ως HTML.
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
/** Κείμενο με **έντονα** και `κώδικα`. */
export function inline(parent, text) {
  text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).forEach((t, i) => {
    if (i % 2) parent.append(t[0] === '`' ? el('code', '', t.slice(1, -1)) : el('b', '', t.slice(2, -2)));
    else if (t) parent.append(t);
  });
  return parent;
}
