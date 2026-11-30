// The seat scene under the "Plan Your First Visit" invitation (design C):
// a row of chairs; six people walk in and sit, three on each side, and the
// middle seat (one per guest, up to 5, or 3 on a phone) waits for the visitor.
// Changing "How many?" sends an usher in to carry a chair in or take one away.
// Saving the seat makes the row cheer (bubbles, hearts), then everyone walks
// out and comes back in. Asking a question swaps the row for the church
// office: a helper at her desk (who listens, says what a field needs, and
// waves now and then) under a window whose sky follows the visitor's clock;
// a sent question glides to her desk as a note.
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
  root.innerHTML = '<div class="ss-stage"><div class="ss-floor"></div><div class="ss-tag"><span class="ss-tag-title"></span><span class="ss-tag-name"></span></div></div><div class="ss-ask"></div>';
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
  function heart(x, y, into = stage) {
    const h = document.createElement('div');
    h.className = 'ss-heart';
    h.innerHTML = HEART(Math.random() < 0.55 ? '#ff6b8a' : '#ffc300');
    const s = 11 + Math.random() * 10;
    h.style.width = `${s}px`;
    h.style.height = `${s}px`;
    h.style.left = `${x - s / 2}px`;
    h.style.top = `${y}px`;
    into.appendChild(h);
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

  // ---- Ask a question: the church office. The helper waits at her desk under a
  // window whose sky follows the visitor's own clock; she listens while they
  // type, says what a field needs, and the note glides to her desk when sent.
  const askStage = root.querySelector('.ss-ask');
  const uid = Math.random().toString(36).slice(2, 8);
  const STAFF = { shirt: '#6f93c4', pants: '#3e4660', skin: '#e0b48c', hair: 'bun', hairColor: '#2b2118', shoes: '#2a2420', sleeve: 'long', badge: true };
  askStage.innerHTML = `
    <div class="ss-bubble ss-say"></div>
    <div class="ss-office">
    <div class="ss-desk-top"><svg viewBox="0 0 300 44" aria-hidden="true">
      <path d="M40 30 C 30 22 28 12 34 6 C 38 14 40 22 40 30Z" fill="#6f8f68"/><path d="M40 30 C 48 20 54 16 58 16 C 54 24 48 28 40 30Z" fill="#7fa577"/><path d="M40 30 C 34 24 24 22 20 24 C 26 30 34 31 40 30Z" fill="#5f7f58"/>
      <path d="M29 44 L31.5 30 H48.5 L51 44Z" fill="#a8573f"/>
      <path class="ss-steam" d="M75 25 q-3 -4 0 -8 q3 -4 0 -8" fill="none" stroke="#d9d2c2" stroke-width="1.6" stroke-linecap="round"/>
      <path class="ss-steam ss-s2" d="M81 25 q-3 -4 0 -8 q3 -4 0 -8" fill="none" stroke="#d9d2c2" stroke-width="1.6" stroke-linecap="round"/>
      <rect x="70" y="29" width="15" height="15" rx="3" fill="#f1ead9"/><path d="M85 32.5 a4.2 4.2 0 0 1 0 8.4" fill="none" stroke="#f1ead9" stroke-width="2.2"/>
      <rect x="226" y="25" width="54" height="7" rx="1.5" fill="#fffdf7" transform="rotate(-3 253 28)"/><rect x="224" y="29" width="56" height="5" rx="1.5" fill="#efe4c8"/>
      <path d="M214 44 L219 31 H285 L290 44Z" fill="#8a6a3c"/><path d="M219 31 H285" stroke="#a8834d" stroke-width="2"/>
    </svg></div>
    <div class="ss-desk"><svg viewBox="0 0 300 92" aria-hidden="true">
      <ellipse cx="150" cy="90" rx="146" ry="4" class="ss-shadow"/>
      <rect x="10" y="10" width="280" height="78" rx="4" fill="#6b4f2c"/>
      <rect x="22" y="22" width="256" height="56" rx="4" fill="none" stroke="#83633a" stroke-width="2"/>
      <rect x="0" y="0" width="300" height="12" rx="4" fill="#9a7744"/><rect x="0" y="0" width="300" height="4" rx="2" fill="#fff" opacity=".1"/>
      <rect x="100" y="37" width="100" height="22" rx="4" fill="#c9980b"/>
      <text x="150" y="52" text-anchor="middle" font-family="Outfit, sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.4" fill="#1a1a2e">CHURCH OFFICE</text>
    </svg></div>
    <div class="ss-env"><svg viewBox="0 0 40 30" aria-hidden="true">
      <rect x="1" y="6" width="38" height="23" rx="3" fill="#ecd9ad"/>
      <g class="ss-letter"><rect x="6" y="4" width="28" height="20" rx="1.5" fill="#fff"/><path d="M10 9.5 H29 M10 13.5 H27 M10 17.5 H22" stroke="#cfc6b2" stroke-width="1.4" stroke-linecap="round"/></g>
      <path d="M1 12 L20 22 L39 12 V26 a3 3 0 0 1 -3 3 H4 a3 3 0 0 1 -3 -3Z" fill="#f7ebcd"/>
      <path class="ss-flap" d="M1 9 a3 3 0 0 1 3 -3 H36 a3 3 0 0 1 3 3 L20 20Z" fill="#e6d09c"/>
      <g class="ss-ok"><circle cx="34" cy="7" r="6.5" fill="#00b894" stroke="#fff" stroke-width="1.5"/><path d="M31 7.2 l2.1 2.1 4 -4.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>
    </svg></div></div>`;
  const officeChair = document.createElement('div');
  officeChair.className = 'ss-chair';
  officeChair.innerHTML = CHAIR;
  const staff = figure(STAFF, 'ss-person is-on is-facing is-seated');
  const office = askStage.querySelector('.ss-office');
  office.prepend(officeChair);
  officeChair.after(staff);

  // The office window: dawn, sunrise, day, sunset, dusk and night follow the visitor's clock.
  const STARS = Array.from({ length: 34 }, (_, i) => {
    const x = ((i * 83.7) % 276) + 12;
    const y = ((i * 47.3) % 92) + 14;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i % 5 === 0 ? 1.1 : 0.7}" style="animation-delay:-${(i % 7) * 0.6}s"/>`;
  }).join('');
  const CITY = [[104, 12, 18], [117, 10, 30], [128, 14, 24], [143, 12, 16], [156, 10, 28], [167, 14, 20], [182, 12, 14]].map(([x, w, h]) => {
    let lights = '';
    for (let yy = 124 - h + 4; yy < 120; yy += 6) for (let xx = x + 2; xx < x + w - 2; xx += 4) if ((xx * 7 + yy * 3) % 5 < 2) lights += `<rect x="${xx}" y="${yy}" width="1.6" height="2"/>`;
    return `<rect x="${x}" y="${124 - h}" width="${w}" height="${h + 20}"/><g class="ss-lights">${lights}</g>`;
  }).join('');
  const winEl = document.createElement('div');
  winEl.className = 'ss-win2';
  winEl.innerHTML = `<div class="ss-win2-glow"></div><svg viewBox="0 0 300 172" aria-hidden="true">
    <defs>
      <linearGradient id="ss-sky-${uid}" x1="0" y1="0" x2="0" y2="1"><stop class="ss-s0" offset="0"/><stop class="ss-s1" offset=".58"/><stop class="ss-s2" offset="1"/></linearGradient>
      <radialGradient id="ss-sunglow-${uid}"><stop class="ss-g0" offset="0" stop-opacity=".85"/><stop class="ss-g1" offset=".45" stop-opacity=".25"/><stop class="ss-g2" offset="1" stop-opacity="0"/></radialGradient>
      <linearGradient id="ss-glass-${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".07"/><stop offset=".68" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <linearGradient id="ss-sheer-${uid}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".3" stop-color="#fff" stop-opacity=".22"/><stop offset=".55" stop-color="#fff" stop-opacity=".42"/><stop offset=".8" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <linearGradient id="ss-haze-${uid}" x1="0" y1="0" x2="0" y2="1"><stop class="ss-h0" offset="0" stop-opacity="0"/><stop class="ss-h1" offset="1" stop-opacity=".55"/></linearGradient>
      <clipPath id="ss-pane-${uid}"><rect x="12" y="12" width="276" height="142"/></clipPath>
    </defs>
    <g clip-path="url(#ss-pane-${uid})">
      <rect width="300" height="172" fill="url(#ss-sky-${uid})"/>
      <g class="ss-stars" fill="#fff">${STARS}</g>
      <circle class="ss-sunglow" r="46" fill="url(#ss-sunglow-${uid})"/>
      <circle class="ss-sun" r="8.5"/>
      <g class="ss-moon"><circle r="6.5" fill="#efece0"/><circle cx="-2" cy="-1.5" r="1.4" fill="#d9d5c6"/><circle cx="2.2" cy="1.8" r="1" fill="#d9d5c6"/><circle r="14" fill="#efece0" opacity=".08"/></g>
      <g class="ss-clouds"><g class="ss-cl"><ellipse cx="60" cy="40" rx="30" ry="6"/><ellipse cx="76" cy="35" rx="18" ry="6.5"/><ellipse cx="48" cy="37" rx="13" ry="5"/></g><g class="ss-cl"><ellipse cx="200" cy="30" rx="34" ry="5.5"/><ellipse cx="216" cy="26" rx="16" ry="5.5"/></g><g class="ss-cl"><ellipse cx="252" cy="62" rx="22" ry="4"/></g><g class="ss-cl"><ellipse cx="120" cy="70" rx="26" ry="3.6"/></g></g>
      <g transform="translate(0 -24)">
        <rect y="80" width="300" height="60" fill="url(#ss-haze-${uid})"/>
        <path class="ss-hill-far" d="M0 130 Q30 124 60 126 Q92 113 126 117 Q160 109 190 117 Q228 112 258 124 Q282 128 300 130 V172 H0Z"/>
        <g class="ss-city">${CITY}</g>
        <path class="ss-hill-near" d="M0 140 Q60 128 120 136 Q190 126 250 135 Q280 131 300 134 V172 H0Z"/>
      </g>
    </g>
    <rect x="12" y="12" width="276" height="142" fill="url(#ss-glass-${uid})"/>
    <path d="M12 12 H288 M12 12 V154" stroke="rgba(0,0,0,.28)" stroke-width="3"/>
    <rect class="ss-wframe" x="6" y="6" width="288" height="154" rx="3" fill="none" stroke-width="12"/>
    <rect class="ss-wframe-fill" x="147.5" y="12" width="5" height="142"/>
    <rect class="ss-wframe-fill" x="12" y="58" width="276" height="3.5"/>
    <rect class="ss-wframe-fill" x="-6" y="156" width="312" height="9" rx="2"/>
    <rect x="-6" y="165" width="312" height="4" fill="#000" opacity=".22"/>
    <rect x="-14" y="-4" width="328" height="3.5" rx="1.75" fill="#7d776c"/>
    <path d="M-8 0 H44 V162 Q22 166 -8 162Z" fill="url(#ss-sheer-${uid})" opacity=".5"/>
    <path d="M-8 0 H44 V162 Q22 166 -8 162Z" fill="url(#ss-sheer-${uid})" opacity=".5" transform="matrix(-1 0 0 1 300 0)"/>
  </svg>`;
  askStage.prepend(winEl);

  // The sky's colours through the day (local hour -> palette), blended in between.
  const SKY = [
    [0, '#0a0f25', '#141a3a', '#1e2750', '#252c52', '#1a2040', '#11162e', 1, 1, 0.10],
    [4.6, '#0d1430', '#1a2148', '#2a2f5c', '#2a3158', '#1d2444', '#131a32', 1, 1, 0.10],
    [5.5, '#1f2b5e', '#6b5a8e', '#e79b7c', '#8a7aa0', '#3a3a66', '#272a4c', 0.4, 0.7, 0.20],
    [6.3, '#3a63a6', '#f0a77a', '#ffd69c', '#ffd3b4', '#5d5f82', '#41466a', 0, 0.2, 0.35],
    [8, '#4d8ed5', '#8fc1ec', '#d8edf8', '#ffffff', '#8ca2ba', '#6b8499', 0, 0, 0.45],
    [12, '#3d84d6', '#78b5ee', '#cfe6f8', '#ffffff', '#93a9c0', '#6f889e', 0, 0, 0.50],
    [15.5, '#4a85cc', '#8dbbe5', '#efe1c2', '#fff6e8', '#8d9cb2', '#6a7c93', 0, 0, 0.45],
    [17.5, '#2f4a8a', '#de7a5f', '#ffc172', '#ffb48c', '#5c4c70', '#3f3657', 0, 0.3, 0.35],
    [18.4, '#1b2350', '#6b4a7a', '#df8a6b', '#9a6a8a', '#2f2b4f', '#221f3c', 0.4, 0.8, 0.20],
    [19.4, '#0c1229', '#17204a', '#262f5c', '#2a3157', '#1b2142', '#12172f', 1, 1, 0.10],
    [24, '#0a0f25', '#141a3a', '#1e2750', '#252c52', '#1a2040', '#11162e', 1, 1, 0.10],
  ];
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = hex(a); const B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
  const smooth = (t) => t * t * (3 - 2 * t);
  const wq = (sel) => winEl.querySelector(sel);
  function paintSky(hour) {
    const h = ((hour % 24) + 24) % 24;
    let k = 0;
    while (SKY[k + 1][0] <= h) k++;
    const A = SKY[k];
    const B = SKY[k + 1];
    const t = smooth((h - A[0]) / (B[0] - A[0]));
    const c = (i) => mix(A[i], B[i], t);
    const n = (i) => A[i] + (B[i] - A[i]) * t;
    wq('.ss-s0').setAttribute('stop-color', c(1));
    wq('.ss-s1').setAttribute('stop-color', c(2));
    wq('.ss-s2').setAttribute('stop-color', c(3));
    wq('.ss-h0').setAttribute('stop-color', c(3));
    wq('.ss-h1').setAttribute('stop-color', c(3));
    wq('.ss-clouds').setAttribute('fill', c(4));
    wq('.ss-clouds').setAttribute('opacity', (0.55 + 0.3 * (1 - n(7))).toFixed(2));
    wq('.ss-hill-far').setAttribute('fill', c(5));
    wq('.ss-hill-near').setAttribute('fill', c(6));
    wq('.ss-city').setAttribute('fill', c(6));
    wq('.ss-stars').setAttribute('opacity', n(7).toFixed(2));
    winEl.querySelectorAll('.ss-lights').forEach((g) => { g.setAttribute('fill', '#ffd98a'); g.setAttribute('opacity', n(8).toFixed(2)); });
    // The sun rises about 6:00 and sets about 18:15, arcing across the pane.
    const p = (h - 6) / 12.25;
    const e = Math.max(0, Math.sin(Math.PI * Math.min(Math.max(p, 0), 1)));
    const sx = 58 + p * 184;
    const sy = 112 - e * 92;
    const sunOn = p > -0.06 && p < 1.06;
    ['.ss-sun', '.ss-sunglow'].forEach((s) => { wq(s).setAttribute('cx', sx.toFixed(1)); wq(s).setAttribute('cy', sy.toFixed(1)); wq(s).style.display = sunOn ? '' : 'none'; });
    wq('.ss-sun').setAttribute('fill', mix('#ff6a1f', '#fff8e0', Math.min(1, e * 1.4)));
    ['.ss-g0', '.ss-g1', '.ss-g2'].forEach((s) => wq(s).setAttribute('stop-color', mix('#ff8a3a', '#fff2c8', Math.min(1, e * 1.4))));
    // The moon is up from about 18:30 to 5:45.
    const mp = ((h - 18.5 + 24) % 24) / 11.25;
    const me = Math.max(0, Math.sin(Math.PI * Math.min(Math.max(mp, 0), 1)));
    wq('.ss-moon').setAttribute('transform', `translate(${(274 - mp * 248).toFixed(1)} ${(110 - me * 84).toFixed(1)})`);
    wq('.ss-moon').style.display = mp >= 0 && mp <= 1 ? '' : 'none';
    // The frame and the light it lets into the room follow the brightness outside.
    const bright = n(9) / 0.5;
    winEl.style.setProperty('--wframe', mix('#8f8a80', '#efe9dd', Math.min(1, bright)));
    winEl.style.setProperty('--glow', c(3));
    winEl.style.setProperty('--glow-a', (0.12 + 0.3 * bright).toFixed(2));
  }
  const clockHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  paintSky(clockHour());
  const skyTimer = setInterval(() => { if (!document.hidden) paintSky(clockHour()); }, 60000);

  const deskTop = askStage.querySelector('.ss-desk-top');
  const desk = askStage.querySelector('.ss-desk');
  const env = askStage.querySelector('.ss-env');
  const sayEl = askStage.querySelector('.ss-say');
  function layoutAsk() {
    const cx = W / 2;
    winEl.style.left = `${cx - 150}px`;
    officeChair.style.transform = `translate(${cx - 32}px, ${ROW - 74}px)`;
    staff.style.transform = `translate(${cx - 30}px, ${ROW - 140}px)`;
    deskTop.style.left = `${cx - 150}px`;
    desk.style.left = `${cx - 150}px`;
    sayEl.style.left = `${cx}px`;
    office.style.transformOrigin = `${cx}px ${H}px`;
  }

  let askRun = 0;
  let sending = false;
  let sayKey = '';
  let sayTimer = null;
  let lastMode = read().asking ? 'ask' : 'seat';
  function say(text, key, dots = false) {
    if (key === sayKey) return;
    sayKey = key;
    sayEl.classList.remove('is-show');
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => {
      if (dots) sayEl.innerHTML = '<span class="ss-dots" aria-label="Listening"><i></i><i></i><i></i></span>';
      else sayEl.textContent = text;
      sayEl.classList.add('is-show');
    }, 160);
  }
  // What the helper says between notes: listening dots while typing, what a field needs, or a welcome.
  function askIdle() {
    if (sending || dead) return;
    const r = read();
    const first = firstName(r.name);
    staff.classList.toggle('is-listen', !!r.typing);
    if (r.askDone) { say(`Thank you${first ? `, ${first}` : ''}. We’ll reply soon.`, 'thanks'); return; }
    if (r.typing) { say('', 'dots', true); return; }
    const sayMap = r.say || {};
    const issue = sayMap[r.lastF] ? r.lastF : ['name', 'contact', 'question'].find((f) => sayMap[f]);
    if (issue) { say(sayMap[issue], `err:${issue}:${sayMap[issue]}`); return; }
    if (r.okF === 'name' && first) { say(`Nice to meet you, ${first}.`, `ok:name:${first}`); return; }
    if (r.okF === 'contact') { say(/@/.test(r.contact || '') ? 'Thanks, I can email you there.' : 'Thanks, I can text you there.', `ok:contact:${r.contact}`); return; }
    if (String(r.question || '').trim()) { say('Good question. Send it when you’re ready.', 'ready'); return; }
    say(first ? `Hi ${first}, ask us anything.` : 'Hi there, ask us anything.', `hi${first}`);
  }
  // A gentle one-handed hello now and then.
  function wave() {
    const r = read();
    if (dead || sending || r.typing || !r.asking) return;
    staff.classList.add('is-wave');
    setTimeout(() => staff.classList.remove('is-wave'), 3200);
  }
  const waveTimer = setInterval(() => { if (!document.hidden) wave(); }, 12000);

  // Sent: the note glides to the desk, she reads it, a check, and it goes in the tray.
  async function askSend() {
    const id = ++askRun;
    sending = true;
    sayKey = '';
    clearTimeout(sayTimer);
    sayEl.classList.remove('is-show');
    staff.classList.remove('is-wave', 'is-read', 'is-nod', 'is-listen');
    env.className = 'ss-env';
    const first = firstName(read().name) || 'friend';
    const cx = W / 2;
    const ex = cx - 22;
    const ey = 163;
    place(env, ex, ey);
    env.classList.add('is-on');
    if (!reduce) {
      const glide = env.animate([
        { transform: 'translate(-70px, 70px) rotate(-10deg) scale(.85)', opacity: 0 },
        { transform: `translate(${W * 0.22}px, 78px) rotate(-5deg) scale(.95)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${ex}px, ${ey}px) rotate(0deg) scale(1)`, opacity: 1 },
      ], { duration: 2000, easing: 'cubic-bezier(.33,0,.2,1)' });
      await glide.finished.catch(() => {});
      if (id !== askRun || dead) return;
    }
    staff.classList.add('is-nod');
    await wait(600);
    staff.classList.remove('is-nod');
    staff.classList.add('is-read');
    env.classList.add('is-open');
    await wait(3000);
    if (id !== askRun || dead) return;
    staff.classList.remove('is-read');
    env.classList.add('is-ok');
    await wait(400);
    say(`Got it, ${first}. We’ll reply soon.`, 'got');
    staff.classList.add('is-nod');
    await wait(2200);
    if (id !== askRun || dead) return;
    if (!reduce) {
      const tray = env.animate([
        { transform: `translate(${ex}px,${ey}px) scale(1)`, opacity: 1 },
        { transform: `translate(${cx + 70}px,${ey - 18}px) scale(.8)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${cx + 90}px,${ey + 6}px) scale(.6)`, opacity: 0 },
      ], { duration: 1200, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      await tray.finished.catch(() => {});
      tray.cancel();
    }
    env.className = 'ss-env';
    await wait(1400);
    if (id !== askRun || dead) return;
    staff.classList.remove('is-nod');
    sending = false;
    sayKey = 'got';
    askIdle();
  }
  layoutAsk();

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
      askStage.style.width = `${W}px`;
      layoutAsk();
      build(started ? 'instant' : 'empty');
    }
    const k = cw / W;
    root.style.setProperty('--k', k);
    stage.style.transform = `scale(${k})`;
    askStage.style.transform = `scale(${k})`;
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
      const asking = !!read().asking;
      // Asking a question: the row of seats gives way to the church office.
      root.classList.toggle('is-asking', asking);
      root.setAttribute('aria-label', asking
        ? 'A friendly church office helper at her desk, waiting for your question. When you send it, it glides to her desk.'
        : 'People walk in and take their seats, leaving the middle seats saved for you.');
      if (asking) {
        if (lastMode !== 'ask') setTimeout(wave, 450);
        askIdle();
      }
      lastMode = asking ? 'ask' : 'seat';
      if (!partying) labels(false);
      if (!started) { if (planned !== want()) build('empty'); return; }
      while (planned < want()) { planned++; enqueue(addGuest); }
      while (planned > want()) { planned--; enqueue(removeGuest); }
    },
    celebrate() { if (!dead && started) enqueue(party); },
    // A question was sent: the note glides to the office desk.
    sendNote() { if (!dead) askSend(); },
    destroy() {
      dead = true;
      runId++;
      askRun++;
      clearInterval(skyTimer);
      clearInterval(waveTimer);
      clearTimeout(sayTimer);
      partying = false;
      ro?.disconnect();
      io?.disconnect();
      root.remove();
    },
  };
}
