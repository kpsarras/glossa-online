// PDF από έτοιμες εικόνες: μία σελίδα Α4 για κάθε JPEG, που πιάνει όλο το φύλλο. Δεν χρειάζεται βιβλιοθήκη.
export const A4 = {short: 595.28, long: 841.89};

/** sheets: [{jpeg: Blob, w, h}]· w, h σε pixel. */
export async function pdf(sheets) {
  const parts = [], offsets = [];
  let size = 0;
  const add = x => { parts.push(x); size += x.length; };
  const object = (n, ...body) => { offsets[n] = size; add(`${n} 0 obj\n`); body.forEach(add); add('\nendobj\n'); };
  add('%PDF-1.4\n');
  object(1, '<</Type/Catalog/Pages 2 0 R>>');
  object(2, `<</Type/Pages/Count ${sheets.length}/Kids[${sheets.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  for (const [i, {jpeg, w, h}] of sheets.entries()) {
    const n = 3 + i * 3, [W, H] = w > h ? [A4.long, A4.short] : [A4.short, A4.long];
    const data = new Uint8Array(await jpeg.arrayBuffer()), show = `q ${W} 0 0 ${H} 0 0 cm /Im Do Q`;
    object(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</Im ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`);
    object(n + 1, `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${data.length}>>\nstream\n`, data, '\nendstream');
    object(n + 2, `<</Length ${show.length}>>\nstream\n${show}\nendstream`);
  }
  const start = size, count = offsets.length;
  add(`xref\n0 ${count}\n0000000000 65535 f \n` + offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
  add(`trailer\n<</Size ${count}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, {type: 'application/pdf'});
}
