// The seat scene under the "Plan Your First Visit" invitation (design C):
// a row of chairs; six people walk in and sit, three on each side, and the
// middle seat (one per guest, up to 5, or 3 on a phone) waits for the visitor.
// Changing "How many?" sends an usher in to carry a chair in or take one away.
// Saving the seat makes the row cheer (bubbles, hearts), then everyone walks
// out and comes back in.
//
// It moves people around by hand (the Web Animations API), so it lives
// outside React: SeatScene.jsx makes one and tells it when the form changes.
// Its classes are all ss-* (or is-* under .ss) so the site's CSS cannot reach in.

const ROW = 232; // where a seated person's feet are
const WALK = 268; // where a walking person's feet are
const SPEED = 135; // px a second
const H = 290; // the stage's height (it is 720 wide, or 440 on a phone)

const firstName = (n) => String(n || '').trim().split(/\s+/)[0];

const CHAIR = `<svg viewBox="0 0 64 74" aria-hidden="true">
  <ellipse cx="32" cy="73" rx="28" ry="2.6" class="ss-shadow"/>
  <rect class="ss-frame" x="10" y="42" width="4" height="31" rx="1.5"/><rect class="ss-frame" x="50" y="42" width="4" height="31" rx="1.5"/>
  <rect class="ss-frame" x="8" y="2" width="48" height="37" rx="7"/><rect class="ss-fabric" x="11" y="5" width="42" height="31" rx="5"/>
  <rect x="11" y="5" width="42" height="9" rx="5" fill="#fff" opacity=".07"/>
  <rect class="ss-frame" x="4" y="38" width="56" height="8" rx="3"/><rect class="ss-fabric" x="6" y="34" width="52" height="7" rx="3.5"/></svg>`;

const SHORT_F = 'M21.3 21 Q20.5 9 30 9 Q39.5 9 38.7 21 Q37 14.5 30 14 Q23 14.5 21.3 21Z';
const SHORT_S = 'M21.8 23 Q20 9.5 30.5 9.5 Q39.8 9.7 39.5 17 Q34 14 29.5 16.5 Q27.5 23.5 25.2 27.5 Q22.4 26.5 21.8 23Z';
function hairFront(d) {
  const c = `fill="${d.hairColor}"`;
  switch (d.hair) {
    case 'long': return `<path ${c} d="M21.3 19.5 Q22 10 30 10 Q38 10 38.7 19.5 Q34 13.5 30 15 Q25.5 13.5 21.3 19.5Z"/>`;
    case 'bun': return `<circle ${c} cx="30" cy="8" r="4.6"/><path ${c} d="${SHORT_F}"/>`;
    case 'curly': return `<g ${c}><circle cx="22.5" cy="15" r="4.3"/><circle cx="26" cy="11" r="4.3"/><circle cx="30" cy="9.8" r="4.3"/><circle cx="34" cy="11" r="4.3"/><circle cx="37.5" cy="15" r="4.3"/><circle cx="21.4" cy="19.5" r="3"/><circle cx="38.6" cy="19.5" r="3"/></g>`;
    case 'bald': return `<path ${c} d="M21.5 22 Q21 17 23 15 Q22.5 21 22.3 24Z M38.5 22 Q39 17 37 15 Q37.5 21 37.7 24Z"/>`;
    default: return `<path ${c} d="${SHORT_F}"/>`;
  }
}
function hairSide(d) {
  const c = `fill="${d.hairColor}"`;
  switch (d.hair) {
    case 'long': return `<path ${c} d="M21 18 Q20.5 9.5 30.5 9.5 Q39.7 9.8 39.4 17 Q33.5 14.5 29.5 17 L30.5 45 Q22.5 46 20.3 40Z"/>`;
    case 'bun': return `<circle ${c} cx="21.5" cy="13" r="4.6"/><path ${c} d="${SHORT_S}"/>`;
    case 'curly': return `<g ${c}><circle cx="23" cy="18" r="4.4"/><circle cx="27" cy="12" r="4.4"/><circle cx="31.5" cy="10" r="4.4"/><circle cx="35.5" cy="11.5" r="4"/><circle cx="22.5" cy="24" r="3.6"/></g>`;
    case 'bald': return `<path ${c} d="M22 24 Q21.5 18 23.5 16 Q24 22 25.5 27 Q23 27 22 24Z"/>`;
    default: return `<path ${c} d="${SHORT_S}"/>`;
  }
}
// Facing us: standing, or (with is-seated) sitting with hands in the lap; or both arms up to cheer.
function frontSVG(d) {
  const legFill = d.skirt ? d.skin : d.pants;
  const fore = d.sleeve === 'long' ? d.shirt : d.skin;
  const backHair = d.hair === 'long' ? `<path fill="${d.hairColor}" d="M20.5 20 Q20 8.5 30 8.5 Q40 8.5 39.5 20 L41 45 Q30 48 19 45Z"/>` : '';
  const arm = (x) => `<rect x="${x}" y="38" width="6" height="20" rx="3" fill="${d.shirt}"/>`;
  return `<svg viewBox="0 0 60 140" aria-hidden="true">
    <ellipse cx="30" cy="136" rx="16" ry="3" class="ss-shadow"/>
    <g class="ss-f-legs"><rect x="21" y="74" width="8" height="60" rx="3.5" fill="${legFill}"/><rect x="31" y="74" width="8" height="60" rx="3.5" fill="${legFill}"/></g>
    <g fill="${d.shoes}"><ellipse cx="24.5" cy="134.5" rx="5.6" ry="3"/><ellipse cx="35.5" cy="134.5" rx="5.6" ry="3"/></g>
    <g class="ss-f-lap"><rect x="19" y="99" width="22" height="13" rx="5.5" fill="${d.skirt || d.pants}"/><rect x="19" y="99" width="22" height="4" rx="2" fill="#fff" opacity=".08"/><path d="M30 101 V111" stroke="rgba(0,0,0,.2)" stroke-width="1"/></g>
    <g class="ss-f-upper">
      ${backHair}
      <rect x="26.5" y="28" width="7" height="10" fill="${d.skin}"/>
      <path d="M19 43 Q19 37 25 36 H35 Q41 37 41 43 L40 77 Q30 80 20 77Z" fill="${d.shirt}"/>
      <path d="M20 66 Q30 69 40 66 L40 77 Q30 80 20 77Z" fill="#000" opacity=".08"/>
      <path d="M26 36 L30 41.5 L34 36" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1.2"/>
      ${d.skirt ? `<path d="M20 74 H40 L44 99 Q30 102 16 99Z" fill="${d.skirt}"/>` : ''}
      ${d.badge ? '<rect x="33.5" y="45" width="4.5" height="6" rx="1" fill="#ffc300"/>' : ''}
      <g class="ss-a-stand">${arm(14.5)}<rect x="15" y="55" width="5" height="17" rx="2.5" fill="${fore}"/><circle cx="17.5" cy="73.5" r="2.9" fill="${d.skin}"/>${arm(39.5)}<rect x="40" y="55" width="5" height="17" rx="2.5" fill="${fore}"/><circle cx="42.5" cy="73.5" r="2.9" fill="${d.skin}"/></g>
      <g class="ss-a-sit">${arm(14.5)}${arm(39.5)}
        <path d="M17.5 57 L24.5 68" stroke="${fore}" stroke-width="5" stroke-linecap="round"/><path d="M42.5 57 L35.5 68" stroke="${fore}" stroke-width="5" stroke-linecap="round"/>
        <circle cx="25.5" cy="70" r="3" fill="${d.skin}"/><circle cx="34.5" cy="70" r="3" fill="${d.skin}"/></g>
      <g class="ss-a-up" stroke-linecap="round">
        <path d="M17.5 41 L12.5 29" stroke="${d.shirt}" stroke-width="6"/><path d="M12.5 29 L14 18" stroke="${fore}" stroke-width="5"/><circle cx="14" cy="16" r="3" fill="${d.skin}"/>
        <path d="M42.5 41 L47.5 29" stroke="${d.shirt}" stroke-width="6"/><path d="M47.5 29 L46 18" stroke="${fore}" stroke-width="5"/><circle cx="46" cy="16" r="3" fill="${d.skin}"/></g>
      <ellipse cx="21.6" cy="22" rx="1.7" ry="2.7" fill="${d.skin}"/><ellipse cx="38.4" cy="22" rx="1.7" ry="2.7" fill="${d.skin}"/>
      <ellipse cx="30" cy="21" rx="8.5" ry="10.5" fill="${d.skin}"/>
      ${hairFront(d)}
      <circle cx="26.6" cy="22.5" r=".95" fill="#2a1d16"/><circle cx="33.4" cy="22.5" r=".95" fill="#2a1d16"/>
      <path d="M27.8 27.6 Q30 29 32.2 27.6" fill="none" stroke="#8a4a3a" stroke-width=".9" stroke-linecap="round"/>
    </g></svg>`;
}
// In profile, walking (legs and arms swing); an usher may carry a chair.
function sideSVG(d, carry) {
  const legFill = d.skirt ? d.skin : d.pants;
  const fore = d.sleeve === 'long' ? d.shirt : d.skin;
  const leg = (cls) => `<g class="ss-leg ${cls}"><rect x="26" y="72" width="8" height="60" rx="3.5" fill="${legFill}"/><ellipse cx="32.5" cy="134" rx="7" ry="3.2" fill="${d.shoes}"/></g>`;
  const arm = (cls) => `<g class="ss-arm ${cls}"><rect x="27" y="38" width="6" height="20" rx="3" fill="${d.shirt}"/><rect x="27.5" y="55" width="5" height="17" rx="2.5" fill="${fore}"/><circle cx="30" cy="73.5" r="2.8" fill="${d.skin}"/></g>`;
  const chair = carry ? '<g class="ss-carried"><rect x="34" y="62" width="27" height="6" rx="2" fill="#5a2e3c"/><rect x="55.5" y="30" width="6" height="34" rx="2.5" fill="#5a2e3c"/><rect x="35.5" y="67" width="3" height="26" rx="1" fill="#8a6a3c"/><rect x="56.5" y="63" width="3" height="30" rx="1" fill="#8a6a3c"/></g>' : '';
  return `<svg viewBox="0 0 60 140" aria-hidden="true">
    <ellipse cx="30" cy="136" rx="13" ry="2.6" class="ss-shadow"/>
    <g class="ss-bob">
      <g class="ss-back">${leg('ss-leg-b')}${arm('ss-arm-b')}</g>
      ${leg('ss-leg-a')}
      <rect x="27" y="28" width="6.5" height="10" fill="${d.skin}"/>
      <path d="M23 43 Q23 36 30 36 Q38 36 38 43 L37.5 77 Q30 79 23.5 77Z" fill="${d.shirt}"/>
      ${d.skirt ? `<path d="M23.5 74 H37.5 L41 99 Q30 101 19 99Z" fill="${d.skirt}"/>` : ''}
      ${d.badge ? '<rect x="33.5" y="45" width="4" height="6" rx="1" fill="#ffc300"/>' : ''}
      ${chair}${arm('ss-arm-a')}
      <ellipse cx="30.5" cy="21" rx="8.8" ry="10.5" fill="${d.skin}"/>
      <path d="M38.8 19.5 Q41.6 23.5 38.6 25Z" fill="${d.skin}"/>
      <ellipse cx="27.5" cy="22" rx="1.8" ry="2.8" fill="${d.skin}" class="ss-back"/>
      ${hairSide(d)}
      <circle cx="35.4" cy="21.5" r=".95" fill="#2a1d16"/>
      <path d="M35.5 27.6 Q37 28.4 38.2 27.6" fill="none" stroke="#8a4a3a" stroke-width=".9" stroke-linecap="round"/>
    </g></svg>`;
}

// Who sits where: k counts out from the saved seat; delay is when they walk in.
const CAST = [
  { side: 'L', k: 2, delay: 200, shirt: '#4f7f93', pants: '#3e4660', skin: '#e3b48a', hair: 'short', hairColor: '#2b2118', shoes: '#2a2420' },
  { side: 'L', k: 1, delay: 1050, shirt: '#c98a9c', skirt: '#7d5a8c', skin: '#c68f63', hair: 'bun', hairColor: '#3a2a1e', shoes: '#4a2f2a', child: true },
  { side: 'L', k: 0, delay: 1850, shirt: '#eadfcb', pants: '#5b4a3e', skin: '#8d5a3b', hair: 'bald', hairColor: '#cfcfcf', shoes: '#2a2420', sleeve: 'long' },
  { side: 'R', k: 0, delay: 550, shirt: '#a8573f', skirt: '#3f5a6b', skin: '#e9c19e', hair: 'long', hairColor: '#1c1512', shoes: '#2a2420' },
  { side: 'R', k: 1, delay: 1400, shirt: '#6f8f68', pants: '#40465e', skin: '#c68f63', hair: 'curly', hairColor: '#1c1512', shoes: '#3a2a20', sleeve: 'long' },
  { side: 'R', k: 2, delay: 2200, shirt: '#d6b66a', pants: '#4a5068', skin: '#a8714a', hair: 'long', hairColor: '#5a3a22', shoes: '#2a2420' },
];
const USHER = { shirt: '#f1ead9', pants: '#2f3346', skin: '#c68f63', hair: 'short', hairColor: '#1c1512', shoes: '#1f1a18', badge: true };
const HEART = (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path fill="${c}" d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.6.1.3.5.3.6 0 .7-1.4 2.2-2.6 4.3-2.6 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"/></svg>`;

/**
 * @param {HTMLElement} host  an empty element the scene is drawn into (React does not touch it)
 * @param {Function}    read  () => ({ people, name, asking, day }): the form as it is now
 * @returns {{ sync: Function, celebrate: Function, destroy: Function }}
 */
export function createSeatScene(host, read) {
  let W = 720;
  let compact = false;
  let dead = false;
  const root = document.createElement('div');
  root.className = 'ss';
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'People walk in and take their seats, leaving the middle seats saved for you.');
  root.innerHTML = '<div class="ss-stage"><div class="ss-floor"></div><div class="ss-tag"><span class="ss-tag-title"></span><span class="ss-tag-name"></span></div></div>';
  host.appendChild(root);
  const stage = root.querySelector('.ss-stage');
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function figure(d, cls, carry) {
    const el = document.createElement('div');
    el.className = cls + (d.child ? ' is-child' : '');
    el.innerHTML = `<div class="ss-size"><div class="ss-view ss-side-view">${sideSVG(d, carry)}</div><div class="ss-view ss-front-view">${frontSVG(d)}</div></div>`;
    stage.appendChild(el);
    return el;
  }

  let chairs = [];
  let extras = [];
  let runId = 0;
  let queue = Promise.resolve();
  let planned = 1;
  let started = false;
  let partying = false;
  const want = () => Math.min(Math.max(Number(read().people) || 1, 1), compact ? 3 : 5);
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const place = (el, x, y) => { el.style.transform = `translate(${x}px, ${y}px)`; };
  async function move(el, x0, y0, x1, y1, duration, easing) {
    const an = el.animate([{ transform: `translate(${x0}px,${y0}px)` }, { transform: `translate(${x1}px,${y1}px)` }], { duration, easing, fill: 'forwards' });
    await an.finished.catch(() => {});
    place(el, x1, y1);
    an.cancel();
  }
  // One thing at a time; a rebuild (a new runId) drops whatever was waiting.
  const enqueue = (fn) => {
    const id = runId;
    queue = queue.then(() => (id === runId ? fn(id) : null)).catch(() => {});
  };

  function labels(saved) {
    const { people, name } = read();
    const n = Number(people) || 1;
    const first = firstName(name);
    stage.querySelector('.ss-tag-title').textContent = saved
      ? (n > 1 ? 'Your seats are saved!' : 'Your seat is saved!')
      : (n > 1 ? 'These seats are for you' : 'This seat is for you');
    stage.querySelector('.ss-tag-name').textContent = first ? `Saved for ${first}${n > 1 ? ` +${n - 1}` : ''}` : '';
  }

  function makeChair(c, arriving) {
    const el = document.createElement('div');
    el.className = `ss-chair${c.kind === 'Y' ? ' is-yours' : ''}${arriving ? ' is-arrive' : ''}`;
    el.innerHTML = CHAIR;
    if (c.x != null) el.style.transform = `translate(${c.x - 32}px, ${ROW - 74}px)`;
    stage.appendChild(el);
    c.el = el;
  }
  function layout() {
    const n = chairs.length;
    const sp = compact ? Math.min(60, (W - 64) / (n - 1)) : Math.min(92, 650 / (n - 1));
    chairs.forEach((c, i) => {
      c.x = W / 2 + (i - (n - 1) / 2) * sp;
      if (c.el) c.el.style.transform = `translate(${c.x - 32}px, ${ROW - 74}px)`;
      if (c.person && c.person.seated) place(c.person.el, c.x - 30, ROW - 140);
    });
  }
  function insertExtraSlot() {
    const side = extras.length % 2 === 0 ? 'R' : 'L';
    const ys = chairs.map((c, i) => (c.kind === 'Y' ? i : -1)).filter((i) => i >= 0);
    const slot = { kind: 'Y', side, el: null };
    chairs.splice(side === 'R' ? ys[ys.length - 1] + 1 : ys[0], 0, slot);
    extras.push(slot);
    return slot;
  }

  async function walkIn(p, id) {
    const { el } = p;
    const startX = p.side === 'L' ? -80 : W + 20;
    if (p.side === 'R') el.classList.add('is-left');
    place(el, startX, WALK - 140);
    await wait(p.delay);
    if (id !== runId) return;
    el.classList.add('is-on', 'is-walking');
    const tx = p.chair.x - 30;
    await move(el, startX, WALK - 140, tx, WALK - 140, (Math.abs(tx - startX) / SPEED) * 1000, 'cubic-bezier(.3,.05,.55,.95)');
    if (id !== runId) return;
    el.classList.remove('is-walking');
    el.classList.add('is-facing');
    await wait(260);
    await move(el, tx, WALK - 140, tx, ROW - 140, 420, 'ease-in-out');
    if (id !== runId) return;
    el.classList.add('is-seated');
    p.seated = true;
    await wait(550);
  }

  // 'empty' = just the chairs; 'intro' = people walk in; 'instant' = already seated.
  function build(mode) {
    const id = ++runId;
    queue = Promise.resolve();
    partying = false;
    stage.querySelectorAll('.ss-chair, .ss-person, .ss-usher, .ss-bubble, .ss-heart').forEach((e) => e.remove());
    stage.classList.remove('is-ready', 'is-done', 'is-partying');
    chairs = [];
    extras = [];
    planned = want();
    for (let i = 0; i < 3; i++) chairs.push({ kind: 'L' });
    chairs.push({ kind: 'Y' });
    for (let i = 0; i < 3; i++) chairs.push({ kind: 'R' });
    for (let i = 1; i < planned; i++) insertExtraSlot();
    layout();
    chairs.forEach((c) => makeChair(c));
    labels(false);
    void stage.offsetWidth; // the chairs are placed before their transition is turned on
    stage.classList.add('is-ready');
    if (mode === 'empty') return;
    const Ls = chairs.filter((c) => c.kind === 'L');
    const Rs = chairs.filter((c) => c.kind === 'R');
    const cast = CAST.map((d) => ({ ...d, chair: (d.side === 'L' ? Ls : Rs)[d.k], seated: false }));
    cast.forEach((p) => { p.el = figure(p, 'ss-person'); p.chair.person = p; });
    if (mode === 'instant' || reduce) {
      cast.forEach((p) => { p.seated = true; p.el.classList.add('is-on', 'is-facing', 'is-seated'); });
      layout();
      stage.classList.add('is-done');
      return;
    }
    enqueue(async () => {
      await Promise.all(cast.map((p) => walkIn(p, id)));
      if (id === runId) { await wait(200); stage.classList.add('is-done'); }
    });
  }

  // An usher carries a chair in beside the saved seat, or takes one away.
  async function usherTrip(slot, id, bring) {
    const u = figure(USHER, 'ss-usher', true);
    const fromRight = slot.side === 'R';
    const startX = fromRight ? W + 30 : -90;
    const ux = fromRight ? slot.x - 13 : slot.x - 47;
    if (fromRight) u.classList.add('is-left');
    place(u, startX, WALK - 140);
    u.classList.add('is-on', 'is-walking');
    if (bring) u.classList.add('is-carrying');
    const dur = (Math.abs(ux - startX) / SPEED) * 1000;
    await move(u, startX, WALK - 140, ux, WALK - 140, dur, 'cubic-bezier(.3,.05,.55,.95)');
    if (id !== runId) { u.remove(); return; }
    u.classList.remove('is-walking');
    await wait(150);
    if (bring) {
      u.classList.add('is-setdown');
      makeChair(slot, true);
      await wait(500);
      u.classList.remove('is-carrying', 'is-setdown');
    } else {
      slot.el.classList.add('is-lift');
      u.classList.add('is-carrying');
      await wait(450);
      slot.el.remove();
    }
    u.classList.toggle('is-left');
    await wait(260);
    u.classList.add('is-walking');
    const out = move(u, ux, WALK - 140, startX, WALK - 140, dur * 0.88, 'cubic-bezier(.4,.1,.7,1)');
    if (!bring) { await wait(350); chairs.splice(chairs.indexOf(slot), 1); layout(); }
    await out;
    u.remove();
  }
  async function addGuest(id) {
    const slot = insertExtraSlot();
    layout();
    if (reduce) { makeChair(slot); return; }
    await wait(800);
    if (id === runId) await usherTrip(slot, id, true);
  }
  async function removeGuest(id) {
    const slot = extras.pop();
    if (!slot) return;
    if (reduce) { slot.el.remove(); chairs.splice(chairs.indexOf(slot), 1); layout(); return; }
    await usherTrip(slot, id, false);
  }

  // Saving the seat: the row cheers, then everyone leaves and comes back in.
  function heart(x, y) {
    const h = document.createElement('div');
    h.className = 'ss-heart';
    h.innerHTML = HEART(Math.random() < 0.55 ? '#ff6b8a' : '#ffc300');
    const s = 11 + Math.random() * 10;
    h.style.width = `${s}px`;
    h.style.height = `${s}px`;
    h.style.left = `${x - s / 2}px`;
    h.style.top = `${y}px`;
    stage.appendChild(h);
    const dx = (Math.random() - 0.5) * 44;
    h.animate([
      { transform: 'translate(0,0) scale(.3)', opacity: 0 },
      { transform: `translate(${dx * 0.3}px,-16px) scale(1.1)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${dx}px,-74px) scale(.85)`, opacity: 0 },
    ], { duration: 1500 + Math.random() * 600, easing: 'ease-out' }).finished.then(() => h.remove(), () => h.remove());
  }
  function bubble(p, text, top, delay) {
    const b = document.createElement('div');
    b.className = 'ss-bubble';
    b.textContent = text;
    stage.appendChild(b);
    const w = b.offsetWidth;
    const px = p.chair.x;
    const cx = Math.min(Math.max(px, w / 2 + 6), W - w / 2 - 6);
    b.style.left = `${cx}px`;
    b.style.top = `${top}px`;
    b.style.setProperty('--tail', `${px - (cx - w / 2)}px`);
    setTimeout(() => b.classList.add('is-show'), delay);
    return b;
  }
  async function walkOut(p, id) {
    const { el } = p;
    await wait((p.side === 'L' ? p.k : 2 - p.k) * 420 + (p.side === 'R' ? 150 : 0));
    if (id !== runId) return;
    p.seated = false;
    el.classList.remove('is-seated');
    await wait(450);
    const x = p.chair.x - 30;
    await move(el, x, ROW - 140, x, WALK - 140, 380, 'ease-in-out');
    if (id !== runId) return;
    el.classList.toggle('is-left', p.side === 'L');
    el.classList.remove('is-facing');
    el.classList.add('is-walking');
    const endX = p.side === 'L' ? -90 : W + 30;
    await move(el, x, WALK - 140, endX, WALK - 140, (Math.abs(endX - x) / SPEED) * 1000, 'cubic-bezier(.4,.1,.7,1)');
    el.classList.remove('is-on');
  }
  async function party(id) {
    const seated = chairs.filter((c) => c.person && c.person.seated).map((c) => c.person);
    if (!seated.length) return;
    partying = true;
    const { name, day } = read();
    const first = firstName(name) || 'friend';
    labels(true);
    stage.classList.add('is-done', 'is-partying');
    seated.forEach((p, i) => { p.el.style.setProperty('--d', `${i * 0.08}s`); p.el.classList.add('is-cheer'); });
    const who = (side, k) => seated.find((p) => p.side === side && p.k === k);
    const T = compact ? [4, 84, 4, 84] : [64, 106, 64, 106];
    const bubbles = [
      [who('L', 0), `Can’t wait to see you, ${first}!`, T[0], 250],
      [who('L', 1), 'Yay!', T[1], 550],
      [who('R', 2), `See you on ${day || 'Sunday'}! 💛`, T[2], 850],
      [who('R', 1), `Hi ${first}! 👋`, T[3], 1150],
    ].filter((l) => l[0]).map((l) => bubble(...l));
    (async () => {
      while (partying && id === runId && !reduce) {
        seated.forEach((p) => { if (Math.random() < 0.6) heart(p.chair.x + (Math.random() - 0.5) * 22, p.child ? 142 : 120); });
        await wait(360);
      }
    })();
    await wait(3600);
    partying = false;
    if (id !== runId) return;
    bubbles.forEach((b) => b.classList.remove('is-show'));
    seated.forEach((p) => p.el.classList.remove('is-cheer'));
    await wait(500);
    bubbles.forEach((b) => b.remove());
    stage.classList.remove('is-done', 'is-partying');
    labels(false);
    if (reduce) { build('instant'); return; }
    await Promise.all(seated.map((p) => walkOut(p, id)));
    if (id !== runId) return;
    await wait(450);
    build('intro');
  }

  // Fit the fixed stage to the column. Phones get a 440px-wide stage (chairs
  // closer, like a real pew) instead of 720px, so people stay big.
  function size() {
    if (dead) return;
    const cw = root.clientWidth;
    if (!cw) return;
    const c = cw < 520;
    if (c !== compact) {
      compact = c;
      W = c ? 440 : 720;
      root.classList.toggle('is-compact', c);
      root.style.aspectRatio = `${W} / ${H}`;
      stage.style.width = `${W}px`;
      stage.querySelector('.ss-tag').style.left = `${W / 2}px`;
      build(started ? 'instant' : 'empty');
    }
    const k = cw / W;
    root.style.setProperty('--k', k);
    stage.style.transform = `scale(${k})`;
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : null;
  ro?.observe(root);
  // The people walk in when the scene comes into view.
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((en) => {
      if (en[0].isIntersecting) { started = true; build('intro'); io.disconnect(); }
    }, { threshold: 0.35 })
    : null;
  build('empty');
  size();
  if (io) io.observe(root);
  else { started = true; build('instant'); }

  return {
    // After every change to the form: match the chairs to "How many?", the name and the mode.
    sync() {
      if (dead) return;
      const { asking } = read();
      root.classList.toggle('is-off', !!asking);
      if (asking) root.setAttribute('aria-hidden', 'true');
      else root.removeAttribute('aria-hidden');
      if (!partying) labels(false);
      if (!started) { if (planned !== want()) build('empty'); return; }
      while (planned < want()) { planned++; enqueue(addGuest); }
      while (planned > want()) { planned--; enqueue(removeGuest); }
    },
    celebrate() { if (!dead && started) enqueue(party); },
    destroy() {
      dead = true;
      runId++;
      partying = false;
      ro?.disconnect();
      io?.disconnect();
      root.remove();
    },
  };
}
