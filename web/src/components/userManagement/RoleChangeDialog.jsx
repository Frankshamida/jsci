'use client';

// User Management > a role change in three steps (canvas board 4):
// Choose role -> Set up (ministry roles or pastor titles) -> Review -> Saved.
// Nothing is saved until the last step, which lists what changes and what is
// deleted from the account. The rules are lib/userRoles.js, the same ones
// /api/admin/users checks again on the server.
//
// mode 'change' changes the main role, 'add' adds a role on top, and
// 'details' only edits the ministry roles / pastor titles of roles held now.

import { useEffect, useMemo, useRef, useState } from 'react';
import { GIVABLE_ROLES, ROLES, splitSubRole } from '@/lib/permissions';
import {
  MINISTRY_ROLES, PASTOR_TITLES, ROLE_DESCRIPTIONS, arrangeRoles, buildMinistryCards, getAddableRoles,
  getMinistryRole, getRoleChangeEffects, ministryCardsError, parseMinistryCards, rolesNeedingSetup,
} from '@/lib/userRoles';
import { PositionEmblem, RoleEmblem } from './emblems';
import { aOrAn, requestSummary } from './umModel';
import { Icon } from './icons';

const STAFF_ONLY = [ROLES.PASTOR, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const MEMBERSHIP = [ROLES.CHURCH_MEMBER, ROLES.MINISTRY_MEMBER];

const sameCards = (a, b) => {
  const x = buildMinistryCards(a.cards, { plotter: a.plotter });
  const y = buildMinistryCards(b.cards, { plotter: b.plotter });
  return x.ministry === y.ministry && x.sub_role === y.sub_role;
};

/**
 * The ministry / sub_role to send for an account holding `roles`, or { error }.
 * A Ministry Member's cards and a Pastor's titles share sub_role, so both go
 * together. Cards left as they were go back exactly as saved, so a save never
 * wipes older ministry data the form has no place for. `required` are roles
 * being given now: their details must be filled in.
 */
export function roleDetails(roles, user, required, form) {
  const mm = roles.includes(ROLES.MINISTRY_MEMBER);
  const pastor = roles.includes(ROLES.PASTOR);
  if (!mm && !pastor) return {};
  const saved = parseMinistryCards(user?.ministry, user?.sub_role);
  const savedTitles = PASTOR_TITLES.filter((t) => splitSubRole(user?.sub_role).includes(t));
  const titlesChanged = pastor && PASTOR_TITLES.some((t) => form.titles.includes(t) !== savedTitles.includes(t));
  if (pastor && (required.includes(ROLES.PASTOR) || titlesChanged) && form.titles.length === 0) return { error: 'Pick at least one pastor title.' };
  let ministry = null;
  let tokens = [];
  if (mm) {
    const changed = !sameCards(form, { cards: saved.cards, plotter: saved.plotter });
    if (required.includes(ROLES.MINISTRY_MEMBER) || changed) {
      if (form.cards.length === 0) return { error: 'Tick at least one ministry role.' };
      const err = ministryCardsError(form.cards);
      if (err) return { error: err };
      const built = buildMinistryCards(form.cards, { plotter: form.plotter });
      ministry = built.ministry;
      tokens = splitSubRole(built.sub_role);
    } else {
      ministry = user?.ministry || null;
      tokens = splitSubRole(user?.sub_role).filter((t) => !PASTOR_TITLES.includes(t));
    }
  }
  const titles = pastor ? PASTOR_TITLES.filter((t) => form.titles.includes(t)) : [];
  return { ministry, sub_role: [...tokens, ...titles].join(', ') || null };
}

const cardSummary = (card) => {
  const mr = getMinistryRole(card.key);
  if (!mr) return '';
  if (mr.kind === 'toggle') return card.head ? mr.headToken : mr.memberLabel;
  return mr.positions.filter((p) => card.positions.includes(p.token)).map((p) => p.label).join(', ') || 'no position yet';
};
// The emblem a ministry position draws.
const emblemFor = (mr, token) => (mr.key === 'singer' && token === 'Song Leaders' ? 'Song Leader' : token);

export default function RoleChangeDialog({ person, mode: startMode = 'change', preset = null, isSuper, people = [], dark = false, onClose, onSave }) {
  const p = person;
  const details = startMode === 'details';
  const [mode, setMode] = useState(startMode === 'add' ? 'add' : 'change');
  const [step, setStep] = useState(details ? 2 : 1);
  const [pick, setPick] = useState(preset);
  const [form, setForm] = useState(() => ({ cards: p.cards.map((c) => ({ ...c, positions: [...c.positions] })), plotter: p.plotter, titles: [...p.titles] }));
  const [ack, setAck] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const boxRef = useRef(null);

  const held = p.roles;
  const main = p.main;
  const guest = main === ROLES.GUEST;
  const addable = useMemo(() => getAddableRoles(p.u), [p.u]);

  const whyOff = (r) => {
    if (mode === 'change') {
      if (r === main) return 'Their main role now.';
      if (!isSuper && (STAFF_ONLY.includes(r) || STAFF_ONLY.includes(main))) return 'Only the Super Admin can give or take this role.';
      return '';
    }
    if (r === ROLES.GUEST) return 'Guest is never added on top of another role.';
    if (held.includes(r)) return 'They have it already.';
    if (MEMBERSHIP.includes(r) && held.some((h) => MEMBERSHIP.includes(h))) return 'An account is a Church Member or a Ministry Member, not both.';
    if (!isSuper && STAFF_ONLY.includes(r)) return 'Only the Super Admin can give this role.';
    if (!addable.includes(r)) return "Can't be added to this account.";
    return '';
  };
  const pickOk = details || (!!pick && !whyOff(pick));

  // Every role held after the change, highest first, and what it deletes.
  const { after, removed } = useMemo(() => {
    if (details || !pickOk) return { after: held, removed: [] };
    if (mode === 'change') {
      const fx = getRoleChangeEffects(p.u, pick);
      return { after: fx.roles, removed: fx.removed };
    }
    const next = arrangeRoles([...held, pick]);
    return { after: [next.role, ...next.additional_roles], removed: [] };
  }, [details, pickOk, mode, pick, held, p.u]);

  const needs = details
    ? [...(p.isMM ? [ROLES.MINISTRY_MEMBER] : []), ...(p.isPastor ? [ROLES.PASTOR] : [])]
    : rolesNeedingSetup(p.u, after);
  const required = details
    ? [...(p.needsMinistry ? [ROLES.MINISTRY_MEMBER] : []), ...(p.needsTitle ? [ROLES.PASTOR] : [])]
    : needs;
  const result = roleDetails(after, p.u, required, form);
  const detailsChanged = details && (!sameCards(form, { cards: p.cards, plotter: p.plotter })
    || PASTOR_TITLES.some((t) => form.titles.includes(t) !== p.titles.includes(t)));

  // Joy's notes: a suggestion for a member request, and what the change
  // leaves empty elsewhere.
  const joySuggest = guest && p.requested ? requestSummary(p).suggest : null;
  const warnings = [];
  if (!details && pickOk) {
    removed.forEach((r) => { if (r.note) warnings.push(`${r.label}: ${r.note}`); });
    if (held.includes(ROLES.ADMIN) && !after.includes(ROLES.ADMIN)) {
      const others = people.filter((x) => x.id !== p.id && x.roles.includes(ROLES.ADMIN) && x.status !== 'Deactivated').length;
      warnings.push(others === 0 ? `${p.first} is the only active Admin. After this, only the Super Admin can manage accounts.` : `${plural2(others)} will still be Admin.`);
    }
    if (held.includes(ROLES.MINISTRY_MEMBER) && !after.includes(ROLES.MINISTRY_MEMBER) && p.positions.includes('Song Leader')) {
      warnings.push(`${p.first} is a Song Leader. Check the Monthly Planner for Sundays they lead before you save.`);
    }
  }
  if (!details && p.status === 'Unverified' && pickOk && pick !== ROLES.GUEST) warnings.push(`${p.first} is not verified yet. Saving verifies the account first.`);

  // Why Next / Save is off.
  let reason = '';
  if (step === 1 && !pickOk) reason = pick ? whyOff(pick) : 'Pick a role to go on.';
  if (step === 1 && pickOk && p.status === 'Deactivated') reason = 'Activate the account before changing its roles.';
  if (step === 2 && needs.length && result.error) reason = result.error;
  if (step === 2 && details && !result.error && !detailsChanged) reason = 'Nothing changed yet.';
  if (step === 3 && removed.length && !ack) reason = 'Tick the box to confirm what will be removed.';
  const blocked = !!reason || saving;
  const dirty = !done && (details ? detailsChanged : (!!pick && pick !== preset) || mode !== (startMode === 'add' ? 'add' : 'change'));

  const askClose = () => { if (dirty && !saving) setConfirmCancel(true); else onClose(); };
  const askCloseRef = useRef(askClose);
  askCloseRef.current = askClose;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); askCloseRef.current(); } };
    window.addEventListener('keydown', onKey, true);
    const t = setTimeout(() => boxRef.current?.querySelector('[data-autofocus], input:not([disabled]), button:not([disabled])')?.focus(), 30);
    return () => { window.removeEventListener('keydown', onKey, true); clearTimeout(t); };
  }, []);

  const save = async () => {
    if (blocked) return;
    setSaving(true);
    setError('');
    try {
      const payload = { ...(needs.length || details ? (({ error: _e, ...rest }) => rest)(result) : {}) };
      const message = await onSave({
        action: details ? 'details' : mode === 'change' ? 'assign-role' : 'add-role',
        role: details ? undefined : pick,
        verifyFirst: !details && p.status === 'Unverified' && pick !== ROLES.GUEST,
        payload,
      });
      setDone(message || 'Saved.');
      setStep(4);
    } catch (e) {
      setError(e.message || 'Could not save. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  };

  const next = () => {
    if (blocked) return;
    if (step === 3) { save(); return; }
    setStep(step + 1);
  };

  const stepNames = details ? [['Set up', 2], ['Review', 3]] : [['Choose role', 1], ['Set up', 2], ['Review', 3]];
  const heading = details
    ? `${p.first}'s ${p.isMM && p.isPastor ? 'ministry and titles' : p.isMM ? 'ministry roles' : 'pastor titles'}`
    : guest && p.requested ? `Approve ${p.first}'s request`
      : mode === 'add' ? `Add a role for ${p.first}` : `Change ${p.first}'s role`;

  const setCard = (key, change) => setForm((f) => ({ ...f, cards: f.cards.map((c) => (c.key === key ? { ...c, ...change(c) } : c)) }));
  const flipCard = (mr) => setForm((f) => {
    if (f.cards.some((c) => c.key === mr.key)) return { ...f, cards: f.cards.filter((c) => c.key !== mr.key) };
    const before = p.cards.find((c) => c.key === mr.key);
    return { ...f, cards: [...f.cards, before ? { ...before, positions: [...before.positions] } : { key: mr.key, positions: [], head: false }] };
  });
  const toggleIn = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const changes = [];
  if (!details && pickOk) {
    if (after[0] !== main) changes.push(['Main role', `${main} → ${after[0]}`]);
    after.filter((r) => !held.includes(r) && r !== after[0] && r !== ROLES.GUEST).forEach((r) => changes.push(['Added role', r]));
    if (p.requested && after[0] !== ROLES.GUEST) changes.push(['Member request', `Approved. ${p.first} gets a notification.`]);
  }
  if (needs.includes(ROLES.MINISTRY_MEMBER) && !result.error && (required.includes(ROLES.MINISTRY_MEMBER) || detailsChanged || !details)) {
    if (form.cards.length) changes.push(['Ministry roles', form.cards.map((c) => `${getMinistryRole(c.key).title}: ${cardSummary(c)}`).join(' · ')]);
    if (form.plotter !== p.plotter) changes.push(['Schedule Plotter', form.plotter ? 'Turned on' : 'Turned off']);
  }
  if (needs.includes(ROLES.PASTOR) && form.titles.length && PASTOR_TITLES.some((t) => form.titles.includes(t) !== p.titles.includes(t))) changes.push(['Pastor title', form.titles.join(', ')]);

  const leftover = p.leftover.length ? p.leftover.join(', ') : '';

  return (
    <div className="umx-layer">
      <div className="umx-scrim show" onClick={askClose} aria-hidden="true" />
      <section className="umx-dialog" role="dialog" aria-modal="true" aria-labelledby="umx-rc-title" ref={boxRef}>
        {confirmCancel && (
          <div className="umx-guard">
            <strong>Drop this change? Nothing has been saved yet.</strong>
            <button type="button" className="umx-btn" onClick={() => setConfirmCancel(false)} data-autofocus>Keep going</button>
            <button type="button" className="umx-btn danger" onClick={onClose}>Drop it</button>
          </div>
        )}
        <header className="umx-dialog-head">
          <span className="umx-avatar lg" aria-hidden="true">{p.photo ? <img src={p.photo} alt="" /> : p.initials}</span>
          <div className="umx-grow">
            <h2 id="umx-rc-title">{heading}</h2>
            <span className="umx-muted">{p.mid} · {held.join(' · ')}{p.requested ? ` · asked to become a member${p.requestedAt ? ` on ${p.requestedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}` : ''}` : ''}</span>
          </div>
          <button type="button" className="umx-icon-btn" onClick={askClose} aria-label="Close"><Icon name="x" /></button>
        </header>

        {step < 4 && (
          <ol className="umx-steps" aria-label="Steps">
            {stepNames.map(([label, n], i) => {
              const isDone = step > n;
              const now = step === n;
              return (
                <li key={label} aria-current={now ? 'step' : undefined} className={`${isDone ? 'done' : ''} ${now ? 'now' : ''}`}>
                  <button type="button" disabled={!isDone} onClick={() => { setStep(n); setConfirmCancel(false); }}>
                    <span className="umx-step-dot">{isDone ? <Icon name="check" size={14} /> : i + 1}</span>
                    {label}
                  </button>
                  {i < stepNames.length - 1 && <span className="umx-step-line" aria-hidden="true" />}
                </li>
              );
            })}
          </ol>
        )}

        <div className="umx-dialog-body">
          {step === 1 && (
            <>
              <div className="umx-seg" role="group" aria-label="What to do">
                <span className="umx-muted">I want to</span>
                <button type="button" aria-pressed={mode === 'change'} onClick={() => { setMode('change'); setPick(null); setAck(false); }}>Change the main role</button>
                <button type="button" aria-pressed={mode === 'add'} disabled={guest} onClick={() => { setMode('add'); setPick(null); setAck(false); }}>Add a role on top</button>
                {guest && <span className="umx-muted small">A Guest gets a main role first.</span>}
              </div>
              <fieldset className="umx-role-pick">
                <legend>Pick a role</legend>
                {GIVABLE_ROLES.map((r) => {
                  const why = whyOff(r);
                  return (
                    <label key={r} className={`umx-role-option ${pick === r && !why ? 'on' : ''} ${why ? 'off' : ''}`}>
                      <input type="radio" name="umx-pick" checked={pick === r && !why} disabled={!!why} onChange={() => { setPick(r); setAck(false); }} />
                      <RoleEmblem role={r} size={36} dark={dark} />
                      <span className="umx-grow">
                        <span className="umx-role-option-name"><strong>{r}</strong>{joySuggest === r && <span className="umx-tag joy">Joy&apos;s pick</span>}</span>
                        <span className="umx-muted small">{ROLE_DESCRIPTIONS[r]}</span>
                        {why && <span className="umx-why">{why}</span>}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
              {joySuggest && (
                <div className="umx-joy-note">
                  <span className="umx-joy-dot" aria-hidden="true"><Icon name="spark" size={14} /></span>
                  <div className="umx-grow">
                    <strong>Joy suggests {joySuggest}</strong>
                    <ul>{requestSummary(p).lines.map((l) => <li key={l}>{l}</li>)}</ul>
                  </div>
                  {pick !== joySuggest && <button type="button" className="umx-btn" onClick={() => { setMode('change'); setPick(joySuggest); setAck(false); }}>Use {joySuggest}</button>}
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <>
              {needs.includes(ROLES.MINISTRY_MEMBER) && (
                <div className="umx-block">
                  <div className="umx-block-head"><h3>Where does {p.first} serve?</h3><span className="umx-muted small">Tick each ministry role, then pick at least one position in it.</span></div>
                  <div className="umx-mcards">
                    {MINISTRY_ROLES.map((mr) => {
                      const card = form.cards.find((c) => c.key === mr.key);
                      const on = !!card;
                      const unfinished = on && mr.kind === 'multi' && card.positions.length === 0;
                      return (
                        <div key={mr.key} className={`umx-mcard ${on ? 'on' : ''} ${unfinished ? 'bad' : ''}`}>
                          <label className="umx-mcard-head">
                            <input type="checkbox" checked={on} onChange={() => flipCard(mr)} />
                            <strong>{mr.title}</strong>
                            <span className="umx-muted small">{mr.group}</span>
                          </label>
                          {on && (
                            <div className="umx-chips">
                              {mr.kind === 'multi' ? mr.positions.map((pos) => {
                                const sel = card.positions.includes(pos.token);
                                return (
                                  <button key={pos.token} type="button" className="umx-chip" aria-pressed={sel}
                                    onClick={() => setCard(mr.key, (c) => ({ positions: toggleIn(c.positions, pos.token) }))}>
                                    <PositionEmblem position={emblemFor(mr, pos.token)} size={20} dark={dark} />{pos.label}
                                  </button>
                                );
                              }) : [[false, mr.memberLabel, mr.memberToken], [true, mr.headToken, mr.headToken]].map(([head, label, emblem]) => (
                                <button key={label} type="button" className="umx-chip" aria-pressed={!!card.head === head}
                                  onClick={() => setCard(mr.key, () => ({ head }))}>
                                  <PositionEmblem position={emblem} size={20} dark={dark} />{label}
                                </button>
                              ))}
                            </div>
                          )}
                          {unfinished && <span className="umx-field-error">Pick at least one position.</span>}
                        </div>
                      );
                    })}
                  </div>
                  <button type="button" role="switch" aria-checked={form.plotter} className={`umx-switch-row ${form.plotter ? 'on' : ''}`} onClick={() => setForm((f) => ({ ...f, plotter: !f.plotter }))}>
                    <PositionEmblem position="Schedule Plotter" size={32} dark={dark} />
                    <span className="umx-grow"><strong>Schedule Plotter</strong><span className="umx-muted small">{form.plotter ? 'Plans the monthly lineup: who leads and who sings backup each Sunday.' : 'Off: cannot plan the lineup.'}</span></span>
                    <span className="umx-switch" aria-hidden="true"><span /></span>
                  </button>
                  {leftover && (
                    <div className="umx-note warn"><Icon name="alert" size={16} /><span>&quot;{leftover}&quot; is not in the new list.{sameCards(form, { cards: p.cards, plotter: p.plotter }) ? ' It stays unless you change the ministry roles.' : ' It will be removed when you save.'}</span></div>
                  )}
                </div>
              )}
              {needs.includes(ROLES.PASTOR) && (
                <div className="umx-block">
                  <div className="umx-block-head"><h3>Which pastor title?</h3><span className="umx-muted small">Pick at least one. It shows on Our Pastors and in schedules.</span></div>
                  <div className="umx-check-grid">
                    {PASTOR_TITLES.map((t) => (
                      <label key={t} className={`umx-check ${form.titles.includes(t) ? 'on' : ''}`}>
                        <input type="checkbox" checked={form.titles.includes(t)} onChange={() => setForm((f) => ({ ...f, titles: toggleIn(f.titles, t) }))} />{t}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {!needs.length && (
                <div className="umx-note ok"><Icon name="checkCircle" size={18} /><span><strong>Nothing to set up for {pick}.</strong> Go on to review what changes.</span></div>
              )}
            </>
          )}

          {step === 3 && (
            <>
              {!details && (
                <div className="umx-flow">
                  <span className="umx-emblem-row">{held.map((r) => <span key={r} className="umx-pill-role"><RoleEmblem role={r} size={24} dark={dark} />{r}</span>)}</span>
                  <Icon name="arrowRight" />
                  <span className="umx-emblem-row">{after.map((r) => <span key={r} className="umx-pill-role new"><RoleEmblem role={r} size={24} dark={dark} />{r}</span>)}</span>
                </div>
              )}
              <div className="umx-review">
                <div className="umx-review-box">
                  <h3>What changes</h3>
                  {(changes.length ? changes : [['Nothing', 'No change']]).map(([k, v]) => (
                    <div key={k + v} className="umx-kv"><span>{k}</span><span>{v}</span></div>
                  ))}
                </div>
                {removed.length > 0 && (
                  <div className="umx-review-box loss">
                    <h3>This will be deleted from their account</h3>
                    {removed.map((r) => (
                      <div key={r.label} className="umx-kv"><span>{r.label}</span><span>{r.value}{r.note && <small>{r.note}</small>}</span></div>
                    ))}
                    <label className="umx-ack"><input type="checkbox" checked={ack} onChange={() => setAck(!ack)} />I understand these will be removed.</label>
                  </div>
                )}
              </div>
              {warnings.length > 0 && (
                <div className="umx-joy-note">
                  <span className="umx-joy-dot" aria-hidden="true"><Icon name="spark" size={14} /></span>
                  <div className="umx-grow"><strong>Joy checked before you save</strong><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>
                </div>
              )}
              {error && <div className="umx-note bad" role="alert"><Icon name="alert" size={16} /><span>{error}</span></div>}
            </>
          )}

          {step === 4 && (
            <div className="umx-done">
              <span className="umx-done-icon"><Icon name="checkCircle" size={28} /></span>
              <h3>Saved</h3>
              <p>{done}</p>
              <button type="button" className="umx-btn primary" onClick={onClose} data-autofocus>Back to the list</button>
            </div>
          )}
        </div>

        {step < 4 && (
          <footer className="umx-dialog-foot">
            {step > (details ? 2 : 1) && <button type="button" className="umx-btn ghost" onClick={() => { setStep(step - 1); setError(''); }}>Back</button>}
            <span className="umx-grow umx-reason" role="status">{reason || (step === 3 ? 'Nothing is saved until you press Save.' : '')}</span>
            <button type="button" className="umx-btn ghost" onClick={askClose}>Cancel</button>
            <button type="button" className="umx-btn primary" onClick={next} disabled={blocked} aria-disabled={blocked}>
              {saving ? <><span className="umx-spin" aria-hidden="true" />Saving…</> : step === 3 ? 'Save changes' : 'Next'}
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}

function plural2(n) { return n === 1 ? '1 other person' : `${n} other people`; }

/** "Mark Dela Cruz is now a Church Member and Pastor." */
export function nowText(name, roles) {
  return `${name} is now ${aOrAn(roles[0])}${roles.length > 1 ? ` and ${roles.slice(1).join(' and ')}` : ''}.`;
}
