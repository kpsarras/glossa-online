// Η κουκουβάγια του Μέντωρ-ΑΙ: ίδιο σχέδιο και ίδιες στιγμές με τα Windows (app/assistant.py: owl_svg, owl_pose), με
// ομαλό πέρασμα από στάση σε στάση. Κάθε καρέ υπολογίζει πού θέλει να πάει (target) και η φιγούρα πλησιάζει εκεί.
const LINE = 'stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" fill="#fff" fill-opacity=".22"';
const eye = x => `<g transform="translate(${x} 10.4)"><circle r="2.55" fill="#fff"/><g data-p="pupil"><circle r="1.2" fill="#3B1A78"/><circle cx=".45" cy="-.5" r=".42" fill="#fff"/></g>
  <path data-p="lid" d="M-1.5-.2q1.5 1.3 3 0" stroke="#3B1A78" stroke-linecap="round"/></g>`;
const SVG = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><g data-p="body">
  <g data-p="tuftL"><path d="M7.6 6.4 6.3 2.9 9.7 5.2" ${LINE}/></g><g data-p="tuftR"><path d="M16.4 6.4 17.7 2.9 14.3 5.2" ${LINE}/></g>
  <g data-p="wingL"><path d="M6.2 11.4c-1.9.8-2.7 3.3-2 5.9.2.6.7.8 1.2.4 1.4-1.2 2.2-3 2.3-4.8" fill="#fff" fill-opacity=".9"/></g>
  <g data-p="wingR"><path d="M17.8 11.4c1.9.8 2.7 3.3 2 5.9-.2.6-.7.8-1.2.4-1.4-1.2-2.2-3-2.3-4.8" fill="#fff" fill-opacity=".9"/></g>
  <path d="M12 5c-3.9 0-6.6 2.6-6.6 6.6 0 4.9 2.9 8.6 6.6 8.6s6.6-3.7 6.6-8.6C18.6 7.6 15.9 5 12 5Z" ${LINE}/>
  <path d="M9.3 15.8c.7 2 1.6 3.1 2.7 3.1s2-1.1 2.7-3.1c-.8-.6-1.7-.9-2.7-.9s-1.9.3-2.7.9Z" fill="#fff" fill-opacity=".4"/>
  <path d="M10.5 16.6l.5.4.5-.4M12.5 16.6l.5.4.5-.4M11.5 17.8l.5.4.5-.4" stroke="#fff" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M12 8.3c-1-1.5-2.5-2.1-3.9-1.8-1.6.4-2.7 2-2.5 3.8.2 2 1.9 3.5 4 3.6 1 .1 1.8-.3 2.4-.9.6.6 1.4 1 2.4.9 2.1-.1 3.8-1.6 4-3.6.2-1.8-.9-3.4-2.5-3.8-1.4-.3-2.9.3-3.9 1.8Z" fill="#fff" fill-opacity=".28"/>
  <circle cx="7.6" cy="13.3" r=".75" fill="#F9A8D4" fill-opacity=".8"/><circle cx="16.4" cy="13.3" r=".75" fill="#F9A8D4" fill-opacity=".8"/>
  ${eye(9.3)}${eye(14.7)}
  <path d="M11.1 12.8h1.8L12 14.2Z" fill="#FBBF24" stroke="#FBBF24" stroke-width=".8" stroke-linejoin="round"/>
  <path d="M10 20.5h1.6M12.4 20.5H14" stroke="#FBBF24" stroke-width="1.3" stroke-linecap="round"/></g></svg>`;
const REST = {px: 0, py: 0, wingL: 0, wingR: 0, tuft: 0, angle: 0, dy: 0, squash: 0};
const {sin, cos, abs, PI, random, min, max, hypot, exp} = Math;

const still = matchMedia('(prefers-reduced-motion:reduce)');       // όποιος ζητά λιγότερη κίνηση βλέπει ακίνητη φιγούρα
const visible = new Set();
const pointer = {x: 0, y: 0, at: -1e9};
let typedAt = -1e9, frame = 0, last = 0;
addEventListener('pointermove', e => Object.assign(pointer, {x: e.clientX, y: e.clientY, at: performance.now()}), {passive: true});

/** Η στάση που θέλει ο ρυθμός mode, t δευτερόλεπτα αφού άρχισε. */
function target(o, mode, t, now) {
  const p = {...REST};
  if (mode === 'think') {                                          // κοιτάζει ψηλά, κουνιέται και φτερουγίζει
    p.angle = 9 * sin(t * 4.6);
    p.px = .75 * cos(t * 2.3);
    p.py = -.65 + .2 * sin(t * 4.6);
    p.wingL = p.wingR = 18 * abs(sin(t * 9));
    p.dy = -.35 * abs(sin(t * 4.6));
  } else if (mode === 'write') {                                   // τα μάτια ακολουθούν τη γραμμή, το δεξί φτερό «γράφει»
    p.px = -.8 + 1.6 * min(1, t % 1.5 / 1.25);
    p.py = .6;
    p.angle = 2.5 * sin(t * 2.1);
    p.wingR = 10 + 9 * sin(t * 13);
  } else if (mode === 'hop') {                                     // μαζεύεται και πηδά δύο φορές, η δεύτερη πιο χαμηλή
    const jump = (from, length, height) => { const k = (t - from) / length; return k > 0 && k < 1 ? height * sin(PI * k) : 0; };
    const up = jump(.12, .42, 1) + jump(.6, .28, .45);
    p.dy = -4 * up;
    p.wingL = p.wingR = 48 * up;
    p.squash = up ? -.05 * up : jump(0, .12, .1) + jump(.53, .08, .1) + jump(.87, .12, .07);
  } else if (mode === 'sad') {                                     // κουνά το κεφάλι και κατεβάζει τα αυτάκια
    p.angle = t < 1.1 ? 9 * sin(t * 11.4) * (1.1 - t) : 0;
    p.py = .75;
    p.tuft = 34;
    p.wingL = p.wingR = -7;
    p.dy = .4;
  } else {
    const typing = now - typedAt < 1200, box = now - pointer.at < 2500 && o.box.getBoundingClientRect();
    if (typing) { p.px = -.2; p.py = .8; }
    else if (box) {                                                // κοιτάζει προς τον δείκτη
      const x = pointer.x - box.left - box.width / 2, y = pointer.y - box.top - box.height / 2, far = max(60, hypot(x, y));
      p.px = .85 * x / far;
      p.py = .85 * y / far;
    } else {                                                       // ρίχνει ματιές αριστερά και δεξιά
      if (now > o.glanceAt) { o.glance = o.glance ? 0 : random() < .5 ? -.8 : .8; o.glanceAt = now + (o.glance ? 1000 : 2500 + 3000 * random()); }
      p.px = o.glance;
    }
    if (now > o.tuftAt) o.tuftAt = now + 4000 + 4000 * random();
    const twitch = (o.tuftAt - now) / 1000;
    if (twitch < .45) p.tuft = 13 * sin(twitch / .45 * PI * 2);    // τινάζει τα αυτάκια
    if (mode === 'welcome') {
      p.dy = .75 * sin(t * 1.8);                                   // ανεβοκατεβαίνει, γέρνει περίεργα το κεφάλι
      const wave = t % 16;                                         // χαιρετά στην αρχή και κάθε τόσο
      if (wave < 2.3) { p.wingR = (98 + 20 * sin(wave * 13)) * min(1, wave * 4, (2.3 - wave) * 4); p.angle = -4; }
      else p.angle = typing ? 5 : 7 * sin((wave - 2.3) * .92);
    }
  }
  return p;
}

const write = (o, name, value) => { if (o.shown[name] !== value) { o.shown[name] = value; for (const e of o.parts[name]) e.setAttribute('transform', value); } };
function draw(o, p, lid) {
  const n = v => v.toFixed(2);
  write(o, 'body', `translate(0 ${n(p.dy)}) rotate(${n(p.angle)} 12 17) translate(12 21) scale(${n(1 + p.squash)} ${n(1 - p.squash)}) translate(-12 -21)`);
  write(o, 'tuftL', `rotate(${n(-p.tuft)} 7.6 6.2)`);
  write(o, 'tuftR', `rotate(${n(p.tuft)} 16.4 6.2)`);
  write(o, 'wingL', `rotate(${n(p.wingL)} 6.4 11.6)`);
  write(o, 'wingR', `rotate(${n(-p.wingR)} 17.6 11.6)`);
  write(o, 'pupil', `translate(${n(p.px)} ${n(p.py)}) scale(1 ${n(max(.05, 1 - lid))})`);
  const shut = lid > .75;
  if (o.shown.shut !== shut) { o.shown.shut = shut; for (const [k, on] of [['pupil', !shut], ['lid', shut]]) for (const e of o.parts[k]) e.setAttribute('opacity', on ? 1 : 0); }
}
/** Πόσο κλειστά είναι τα μάτια (0 έως 1). Κλείνουν σε ακανόνιστα διαστήματα, μερικές φορές δύο φορές μαζί. */
function lids(o, now) {
  const k = (now - o.blinkAt) / 170;
  if (k > 1) o.blinkAt = now + (random() < .2 ? 90 : 2200 + 3800 * random());
  return k > 0 && k < 1 ? sin(PI * k) : 0;
}
function step(now) {
  const near = 1 - exp(-min(.1, (now - last) / 1000) * 20);
  last = now;
  for (const o of visible) {
    if (o.mode === 'hop' && now - o.since > 1100) begin(o, 'idle', now);
    const to = target(o, o.mode, (now - o.since) / 1000, now);
    for (const k in to) o.pose[k] += (to[k] - o.pose[k]) * near;
    draw(o, o.pose, lids(o, now));
    if (o.until && now > o.until && o.mode === 'idle') { visible.delete(o); watch.unobserve(o.box); draw(o, REST, 0); }
  }
  frame = visible.size && !still.matches ? requestAnimationFrame(step) : 0;
}
function wake() {
  if (still.matches) { for (const o of visible) draw(o, REST, 0); return; }
  if (!frame && visible.size) { last = performance.now(); frame = requestAnimationFrame(step); }
}
function begin(o, mode, now = performance.now()) {
  o.mode = o.box.dataset.owl = mode;
  o.since = now;
}
const owls = new WeakMap();
// Κινείται μόνο ό,τι φαίνεται: με κρυφή καρτέλα ή πιο πάνω στη συζήτηση, δεν ξοδεύει τίποτα.
const watch = new IntersectionObserver(list => {
  for (const {target: box, isIntersecting} of list) {
    const o = owls.get(box);
    if (!isIntersecting) visible.delete(o);
    else if (!visible.has(o)) { if (o.mode === 'welcome') begin(o, 'welcome'); visible.add(o); }
  }
  wake();
});
still.addEventListener('change', wake);

/** Βάζει την κουκουβάγια μέσα στο box. mode: idle, welcome, think, write, hop, sad. */
export function owl(box, mode = 'idle') {
  box.innerHTML = SVG;
  const parts = {}, now = performance.now();
  for (const e of box.querySelectorAll('[data-p]')) (parts[e.dataset.p] ??= []).push(e);
  const o = {box, parts, shown: {}, pose: {...REST}, glance: 0, glanceAt: now + 3000, tuftAt: now + 4000, blinkAt: now + 1500, until: 0};
  owls.set(box, o);
  begin(o, mode);
  draw(o, REST, 0);
  watch.observe(box);
  return {
    mode(name) {
      if (o.mode === name) return;
      begin(o, name);
      // σε παλιό μήνυμα ησυχάζει λίγο μετά· αν ξαναζητηθεί απάντηση, ξυπνά
      o.until = name === 'hop' || name === 'idle' ? o.since + 6000 : 0;
      watch.unobserve(box);
      watch.observe(box);
    },
  };
}
/** Ο χρήστης γράφει: η κουκουβάγια κοιτάζει κάτω, προς το πλαίσιο. */
export const typed = () => { typedAt = performance.now(); };
