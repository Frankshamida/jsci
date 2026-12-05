// SanctuaryHub Demo Cards - the side panel: Stripe test cards drawn as cards,
// one click to fill Stripe's card field in the tab you are on, and copy
// buttons for typing them by hand.
(() => {
  const { HOLDER, CARDS, shown, masked, mark } = self.SHCards;
  const $ = (s) => document.querySelector(s);
  const state = { reveal: false, show: 'brand', email: '' };

  const save = () => chrome.storage.local.set({ demoCards: { reveal: state.reveal, show: state.show, email: state.email } });

  function say(text, tone = '') {
    const el = $('#status');
    el.textContent = text;
    el.className = `status ${tone ? `is-${tone}` : ''}`;
    el.hidden = !text;
  }

  // ---- Drawing ----
  const WAVE = '<svg class="cc-wave" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8.5 8.5a5 5 0 0 1 0 7"/><path d="M12 6a8.5 8.5 0 0 1 0 12"/><path d="M15.5 3.5a12 12 0 0 1 0 17"/></svg>';

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function cardFace(card) {
    const face = el('div', 'cc');
    face.style.setProperty('--f1', card.face[0]);
    face.style.setProperty('--f2', card.face[1]);
    face.setAttribute('role', 'img');
    face.setAttribute('aria-label', `${card.name} ${card.type} test card ending ${card.number.slice(-4)}, ${HOLDER}, expires ${card.exp}`);

    const top = el('div', 'cc-top');
    top.append(el('span', 'cc-issuer', 'SanctuaryHub · Demo'));
    top.append(el('span', 'cc-tag', card.tag || 'Test'));

    const mid = el('div', 'cc-mid');
    mid.append(el('span', 'cc-chip'));
    mid.insertAdjacentHTML('beforeend', WAVE);

    const num = el('div', 'cc-num', state.reveal ? shown(card) : masked(card));

    const foot = el('div', 'cc-foot');
    const holder = el('div', 'cc-field cc-holder');
    holder.append(el('small', '', 'CARDHOLDER'), el('span', '', HOLDER));
    const thru = el('div', 'cc-field');
    thru.append(el('small', '', 'VALID THRU'), el('span', '', card.exp));
    foot.append(holder, thru);
    foot.insertAdjacentHTML('beforeend', mark(card.brand, 46, card.name));

    face.append(top, mid, num, foot);
    return face;
  }

  function copyBtn(label, value, sub) {
    const b = el('button', 'btn');
    b.type = 'button';
    b.append(document.createTextNode(label));
    b.append(el('small', '', sub));
    b.setAttribute('aria-label', `Copy the ${label.toLowerCase()}`);
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(value);
        flash(b, 'Copied');
      } catch {
        say(`Could not copy. ${label}: ${value}`, 'bad');
      }
    });
    return b;
  }

  function flash(b, text) {
    const first = b.firstChild;
    const was = first.textContent;
    first.textContent = text;
    b.classList.add('done');
    setTimeout(() => { first.textContent = was; b.classList.remove('done'); }, 1400);
  }

  function render() {
    const box = $('#cards');
    box.replaceChildren();
    CARDS.filter((c) => c.kind === state.show).forEach((card) => {
      const item = el('article', 'item');
      item.setAttribute('aria-label', `${card.name} ${card.type}`);
      item.append(cardFace(card));

      const meta = el('div', 'meta');
      meta.append(el('b', '', `${card.name} · ${card.type}`), el('span', '', `CVC ${state.reveal ? card.cvc : '•'.repeat(card.cvc.length)}`));
      item.append(meta);
      if (card.note) item.append(el('p', 'note', card.note));

      const acts = el('div', 'acts');
      const fillBtn = el('button', 'btn fill', 'Fill');
      fillBtn.type = 'button';
      fillBtn.setAttribute('aria-label', `Fill the ${card.name} ${card.type} test card into the card form`);
      fillBtn.addEventListener('click', () => fill(card, fillBtn));
      acts.append(
        fillBtn,
        copyBtn('Number', card.number, `•••• ${card.number.slice(-4)}`),
        copyBtn('Expiry', card.exp, card.exp),
        copyBtn('CVC', card.cvc, state.reveal ? card.cvc : '•'.repeat(card.cvc.length)),
      );
      item.append(acts);
      box.append(item);
    });
  }

  // ---- Filling ----
  // Runs inside every frame of the tab: the SanctuaryHub page, Stripe's card
  // field (an iframe from js.stripe.com) and Stripe's own Checkout page.
  // Types each value the way a person would, so Stripe sees real input.
  function fillCardInFrame(p) {
    const out = { host: location.hostname, stripe: false, fields: [] };
    const onStripe = /(^|\.)stripe\.com$/.test(location.hostname);
    out.stripe = onStripe;
    const usable = (n) => !!n && !n.disabled && !n.readOnly && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
    const find = (sels) => {
      for (const s of sels) {
        for (const n of document.querySelectorAll(s)) if (usable(n)) return n;
      }
      return null;
    };
    const digits = (s) => String(s || '').replace(/\D/g, '');
    const put = (n, value) => {
      n.focus();
      try { n.select(); } catch { /* not a text box */ }
      let typed = false;
      try { typed = document.execCommand('insertText', false, value); } catch { typed = false; }
      const ok = digits(value) ? digits(n.value) === digits(value) : n.value === value;
      if (!typed || !ok) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(n, value);
        n.dispatchEvent(new Event('input', { bubbles: true }));
      }
      n.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const fillOne = (key, sels, value, onlyEmpty = false) => {
      const n = find(sels);
      if (!n || (onlyEmpty && n.value)) return;
      put(n, value);
      out.fields.push(key);
    };

    if (onStripe) {
      fillOne('number', ['input[autocomplete="cc-number"]', 'input[name="number"]', 'input[name="cardnumber"]', '#cardNumber'], p.number);
      fillOne('expiry', ['input[autocomplete="cc-exp"]', 'input[name="expiry"]', 'input[name="exp-date"]', '#cardExpiry'], p.exp);
      fillOne('cvc', ['input[autocomplete="cc-csc"]', 'input[name="cvc"]', '#cardCvc'], p.cvc);
      fillOne('name', ['input[autocomplete="cc-name"]', '#billingName'], p.holder);
      fillOne('postal', ['input[autocomplete="billing postal-code"]', 'input[autocomplete="postal-code"]', 'input[name="postalCode"]', 'input[name="postal"]', '#billingPostalCode'], p.postal, true);
      if (p.email) fillOne('email', ['#email', 'input[type="email"][autocomplete="email"]'], p.email, true);
    } else {
      // The Give window's own boxes: the giver's name, and a guest's email.
      fillOne('name', ['#gv-card-name', '#gv-cw-name'], p.holder);
      if (p.email) fillOne('email', ['#gv-card-email', '#gv-cw-email'], p.email, true);
    }
    // Stripe's field moves on by itself; leave the focus on the last box.
    return out;
  }

  async function fill(card, btn) {
    say('');
    let tab;
    try {
      [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    } catch { /* none */ }
    if (!tab?.id) { say('Click the SanctuaryHub tab first, then press Fill.', 'bad'); return; }
    const payload = {
      number: card.number,
      exp: card.exp.replace('/', ' / '),
      cvc: card.cvc,
      holder: HOLDER,
      postal: '10001',
      email: state.email.trim(),
    };
    let results = [];
    try {
      results = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: fillCardInFrame, args: [payload] });
    } catch (err) {
      say(`This tab can't be filled (${String(err.message || err).replace(/\.$/, '')}). Open SanctuaryHub on the live site or on localhost.`, 'bad');
      return;
    }
    const all = results.map((r) => r.result).filter(Boolean);
    const cardFields = new Set(all.filter((r) => r.stripe).flatMap((r) => r.fields));
    const appFields = new Set(all.filter((r) => !r.stripe).flatMap((r) => r.fields));
    const label = `${card.name} •••• ${card.number.slice(-4)}`;
    if (cardFields.has('number')) {
      const parts = ['number', 'expiry', 'cvc'].filter((k) => cardFields.has(k)).map((k) => (k === 'cvc' ? 'CVC' : k));
      const extra = cardFields.has('name') || appFields.has('name') ? ` and the name ${HOLDER}` : '';
      say(`Filled ${label}: ${parts.join(', ')}${extra}. Now press Pay in the Give window.`, 'ok');
      flash(btn, 'Filled');
    } else if (appFields.size) {
      say(`Filled the name ${HOLDER}. Stripe's card field is not showing yet: choose Card, wait for the card boxes, then press Fill again.`, 'bad');
    } else {
      say('No card form on this tab. Open the Give window, choose Card, and wait for the card boxes before pressing Fill.', 'bad');
    }
  }

  // ---- Start ----
  async function start() {
    $('#holder').textContent = HOLDER;
    const { demoCards } = await chrome.storage.local.get('demoCards');
    Object.assign(state, demoCards || {});
    $('#reveal').checked = !!state.reveal;
    $('#email').value = state.email || '';
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.show === state.show)));
    render();

    $('#reveal').addEventListener('change', (e) => { state.reveal = e.target.checked; save(); render(); });
    $('#email').addEventListener('change', (e) => { state.email = e.target.value.trim(); save(); });
    document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
      state.show = b.dataset.show;
      document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      save();
      render();
    }));
  }
  start();
})();
