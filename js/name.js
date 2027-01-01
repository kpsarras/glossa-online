// Το όνομα «Glossa++» στην κορυφή, με την κίνηση του algoclass.gr: ξεκινά ως «lGosas», τα γράμματα μπαίνουν στη σειρά με
// αντιμεταθέσεις και πέφτουν τα δύο «+». Με πάτημα ξαναπαίζει. Φορτώνεται αμέσως μετά το όνομα (όχι module), ώστε να μη
// φαίνεται πρώτα το τελικό όνομα.
(() => {
  const name = document.getElementById('name');
  if (!name || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const letters = [...name.textContent].map(c => {
    const s = document.createElement('span');
    s.textContent = c;
    if (c === '+') s.className = 'plus';
    return s;
  });
  name.setAttribute('role', 'img');
  name.setAttribute('aria-label', name.textContent);
  name.title = 'Πάτησε για να ξαναπαίξει';
  name.replaceChildren(...letters);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let busy = false;

  // order: οι θέσεις των ορατών γραμμάτων μέσα στο «Glossa++», με τη σειρά που φαίνονται· drop: αυτό που έρχεται από πάνω
  const place = (order, drop) => {
    const width = letters.map(e => e.getBoundingClientRect().width);
    const home = width.map((_, i) => width.slice(0, i).reduce((a, b) => a + b, 0));
    let x = 0;
    for (const k of order) {
      const d = x - home[k];
      letters[k].style.transform = Math.abs(d) > .01 || k === drop ? `translate(${d}px,${k === drop ? '-.55em' : '0'})` : '';
      x += width[k];
    }
  };
  const jump = (els, change) => {
    for (const e of els) e.style.transition = 'none';
    change();
    name.getBoundingClientRect();
    for (const e of els) e.style.transition = '';
  };

  async function play() {
    if (busy || !name.offsetWidth) return;   // στις στενές οθόνες ο διερμηνευτής δείχνει μόνο το εικονίδιο
    busy = true;
    const order = [1, 0, 2, 3, 5, 4];
    jump(letters, () => { letters.forEach((e, k) => e.classList.toggle('off', !order.includes(k))); place(order); });
    const swap = async i => {
      const pair = [letters[order[i]], letters[order[i + 1]]];
      for (const e of pair) e.classList.add('moving');
      await wait(180);
      [order[i], order[i + 1]] = [order[i + 1], order[i]];
      place(order);
      await wait(400);
      for (const e of pair) e.classList.remove('moving');
    };
    await wait(1300);
    await swap(0); await swap(4);
    for (const k of [6, 7]) {
      order.push(k);
      jump([letters[k]], () => place(order, k));
      letters[k].classList.remove('off');
      place(order);
      await wait(480);
    }
    busy = false;
  }
  name.addEventListener('click', play);
  play();
})();
