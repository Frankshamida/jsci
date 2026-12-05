'use client';

// User Management > the person panel: one account in four tabs (canvas
// board 2). Every action for a person lives here; the common ones sit on the
// first tab. Anything typed stays until it is saved or dropped on purpose:
// closing or moving to another person asks first (onDirty / confirming).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROLES } from '@/lib/permissions';
import { ROLE_DESCRIPTIONS, canHoldEventPermissions, getRoleRemovalEffects } from '@/lib/userRoles';
import { PositionEmblem, RoleEmblem, positionTitle } from './emblems';
import { Icon } from './icons';
import { aOrAn, groupPositions, ministryLabel, requestSummary, shortDate } from './umModel';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TABS = [['overview', 'Overview'], ['roles', 'Roles'], ['access', 'Access'], ['security', 'Security']];

export function StatusPill({ status }) {
  const tone = status === 'Verified' ? 'ok' : status === 'Unverified' ? 'warn' : 'bad';
  return <span className={`umx-status ${tone}`}><span aria-hidden="true" />{status}</span>;
}

function Fact({ k, children }) {
  return <div className="umx-fact"><dt>{k}</dt><dd>{children}</dd></div>;
}

export default function PersonPanel({
  p, people, tab, setTab, dark, me, can, eventTypes, confirming, onKeep, onDrop, onDirty,
  onClose, onPrev, onNext, prevOff, nextOff, onOpenPerson,
  onVerify, onToggleActive, onOpenRole, onRemoveRole, onSavePerms, onResetPassword, onDelete, onSaveDetails, loadHistory,
}) {
  const [permDraft, setPermDraft] = useState(null);
  const [permBusy, setPermBusy] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState('');
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState('');
  const [editing, setEditing] = useState(false);
  const [ef, setEf] = useState({ first: p.first, last: p.last, email: p.email });
  const [efBusy, setEfBusy] = useState(false);
  const [efErr, setEfErr] = useState('');
  const [removing, setRemoving] = useState(null);
  const [history, setHistory] = useState({ state: 'idle', rows: [] });

  const isSuperTarget = p.roles.includes(ROLES.SUPER_ADMIN);
  const locked = isSuperTarget && !me.isSuper;
  const canEvents = canHoldEventPermissions(p.roles);
  const verified = p.status === 'Verified';
  const canAssign = can.assignRoles && !p.you && !locked;
  const savedTypes = p.events;
  const draft = permDraft || savedTypes;
  const permDirty = permDraft !== null && [...permDraft].sort().join('|') !== [...savedTypes].sort().join('|');
  const efChanged = editing && (ef.first.trim() !== p.first || ef.last.trim() !== p.last || ef.email.trim().toLowerCase() !== p.email.toLowerCase());
  const dirty = permDirty || !!pw || !!pw2 || !!delText || efChanged || !!removing;

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  // The account's history loads when the Security tab is opened. The request
  // is not tied to the effect: setting "loading" re-runs it, and a cleanup
  // there would drop the answer. The panel is keyed by person, so a reply can
  // only land on the person it was asked for.
  const aliveRef = useRef(true);
  useEffect(() => () => { aliveRef.current = false; }, []);
  const fetchHistory = useCallback(() => {
    setHistory({ state: 'loading', rows: [] });
    loadHistory(p.id).then((rows) => { if (aliveRef.current) setHistory({ state: 'ok', rows }); })
      .catch((e) => { if (aliveRef.current) setHistory({ state: 'error', rows: [], error: e.message }); });
  }, [loadHistory, p.id]);
  useEffect(() => {
    if (tab === 'security' && me.isSuper && history.state === 'idle') fetchHistory();
  }, [tab, me.isSuper, history.state, fetchHistory]);

  const groups = useMemo(() => groupPositions(p.positions), [p.positions]);
  const joy = p.requested ? requestSummary(p) : null;

  // Edit details: checked while typing, the reason under the field.
  const emailNorm = ef.email.trim().toLowerCase();
  const emailBad = !!emailNorm && !EMAIL.test(emailNorm);
  const emailTaken = !emailBad && emailNorm && emailNorm !== p.email.toLowerCase() ? people.find((x) => x.email.toLowerCase() === emailNorm && x.id !== p.id) : null;
  const efMissing = !ef.first.trim() || !ef.last.trim() || !emailNorm;
  const efOk = efChanged && !efMissing && !emailBad && !emailTaken;

  const pwShort = pw.length > 0 && pw.length < 8;
  const pwMismatch = pw2.length > 0 && pw !== pw2;
  const pwOk = pw.length >= 8 && pw === pw2;
  const delMatch = delText.trim().toLowerCase() === p.name.toLowerCase();

  const run = async (setBusy, setErr, fn, after) => {
    setBusy(true);
    setErr('');
    try { await fn(); after?.(); } catch (e) { setErr(e.message || 'Could not save. Try again.'); } finally { setBusy(false); }
  };

  const removal = removing ? getRoleRemovalEffects(p.u, removing.role) : null;
  const mainAfterRemoval = removal ? removal.roles[0] : null;

  return (
    <aside className="umx-aside" aria-label={`Details for ${p.name}`}>
      {confirming && (
        <div className="umx-guard">
          <strong>Drop your unsaved changes?</strong>
          <button type="button" className="umx-btn" onClick={onKeep}>Keep editing</button>
          <button type="button" className="umx-btn danger" onClick={onDrop}>Drop changes</button>
        </div>
      )}
      <div className="umx-aside-head">
        <span className="umx-avatar lg" aria-hidden="true">{p.photo ? <img src={p.photo} alt="" /> : p.initials}</span>
        <div className="umx-grow">
          <h2>{p.name}</h2>
          <span className="umx-muted">{p.mid || 'No member ID yet'}</span>
        </div>
        <div className="umx-aside-nav">
          <button type="button" className="umx-icon-btn" onClick={onPrev} disabled={prevOff} aria-label="Previous person"><Icon name="chevronLeft" /></button>
          <button type="button" className="umx-icon-btn" onClick={onNext} disabled={nextOff} aria-label="Next person"><Icon name="chevronRight" /></button>
          <button type="button" className="umx-icon-btn" onClick={onClose} aria-label="Close panel"><Icon name="x" /></button>
        </div>
      </div>
      <div className="umx-aside-pills">
        <StatusPill status={p.status} />
        {p.roles.map((r, i) => (
          <span key={r} className="umx-pill-role" title={i === 0 ? 'Main role' : 'Added role'}><RoleEmblem role={r} size={22} dark={dark} />{r}</span>
        ))}
      </div>
      <div className="umx-tabs" role="tablist" aria-label="Sections">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" id={`umx-tab-${key}`} aria-selected={tab === key} aria-controls="umx-tabpanel" onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      <div className="umx-aside-body" role="tabpanel" id="umx-tabpanel" aria-labelledby={`umx-tab-${tab}`}>
        {tab === 'overview' && (
          <>
            {p.you && <div className="umx-note soft"><Icon name="lock" size={16} /><span>This is your account. You can&apos;t deactivate or delete it, or change your own roles.</span></div>}
            {locked && <div className="umx-note soft"><Icon name="lock" size={16} /><span>Only the Super Admin can manage this account.</span></div>}
            {p.requested && (
              <div className="umx-card-note info">
                <strong>Asked to become a member{p.requestedAt ? ` on ${shortDate(p.requestedAt)}` : ''}</strong>
                <ul className="umx-joy-lines">{joy.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                {canAssign ? (
                  <div className="umx-row-btns">
                    <button type="button" className="umx-btn primary" onClick={() => onOpenRole('change', joy.suggest)}>Approve as {joy.suggest}</button>
                    <button type="button" className="umx-btn" onClick={() => onOpenRole('change', null)}>Pick another role</button>
                  </div>
                ) : <span className="umx-muted small">The Super Admin approves member requests by giving a role.</span>}
              </div>
            )}
            {p.status === 'Unverified' && !locked && (
              <div className="umx-card-note warn split">
                <div className="umx-grow"><strong>Not verified yet</strong><span>{p.joinedDays === 0 ? 'Joined today.' : p.joinedDays ? `Joined ${p.joinedDays} day${p.joinedDays === 1 ? '' : 's'} ago.${p.joinedDays > 7 ? ' Joy flags anyone left unverified for over a week.' : ''}` : 'Waiting for an admin to check the account.'}</span></div>
                <button type="button" className="umx-btn primary" onClick={() => onVerify(p)}>Verify now</button>
              </div>
            )}
            {p.status === 'Deactivated' && (
              <div className="umx-card-note bad split">
                <div className="umx-grow"><strong>Deactivated</strong><span>They can&apos;t sign in.</span></div>
                {can.deactivate && !locked && <button type="button" className="umx-btn" onClick={() => onToggleActive(p)}>Activate</button>}
              </div>
            )}
            {(p.needsMinistry || p.unfinished.length > 0 || p.needsTitle) && !locked && (
              <div className="umx-card-note warn split">
                <span className="umx-grow">
                  {p.needsMinistry ? 'Ministry Member with no ministry yet. Pick where they serve and at least one position.'
                    : p.unfinished.length ? `${p.unfinished.join(' and ')}: no position yet. Pick at least one so they show up in schedules.`
                      : 'Pastor with no title yet. Add their pastor title.'}
                </span>
                {can.edit && <button type="button" className="umx-btn primary" onClick={() => onOpenRole('details')}>Finish setup</button>}
              </div>
            )}
            {p.legacy && <div className="umx-note warn"><Icon name="alert" size={16} /><span>Still has the retired role <strong>{p.legacy}</strong>. Change the main role, or run the user_roles_restructure.sql migration.</span></div>}
            {p.dupes.length > 0 && (
              <div className="umx-joy-note">
                <span className="umx-joy-dot" aria-hidden="true"><Icon name="spark" size={14} /></span>
                <div className="umx-grow">
                  <strong>Same person twice?</strong>
                  {p.dupes.map((d) => (
                    <span key={d.id} className="umx-dupe">
                      {d.name}{d.mid ? ` (${d.mid})` : ''}: {d.why}.
                      <button type="button" className="umx-link" onClick={() => onOpenPerson(d.id)}>Open</button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {editing ? (
              <form className="umx-form" onSubmit={(e) => { e.preventDefault(); if (efOk) run(setEfBusy, setEfErr, () => onSaveDetails(p, { firstname: ef.first.trim(), lastname: ef.last.trim(), email: emailNorm }), () => setEditing(false)); }}>
                <div className="umx-grid2">
                  <label className="umx-field">First name<input value={ef.first} onChange={(e) => setEf({ ...ef, first: e.target.value })} aria-invalid={!ef.first.trim()} autoComplete="off" /></label>
                  <label className="umx-field">Last name<input value={ef.last} onChange={(e) => setEf({ ...ef, last: e.target.value })} aria-invalid={!ef.last.trim()} autoComplete="off" /></label>
                </div>
                <label className="umx-field">Email<input type="email" value={ef.email} onChange={(e) => setEf({ ...ef, email: e.target.value })} aria-invalid={emailBad || !!emailTaken} autoComplete="off" /></label>
                {emailBad && <span className="umx-field-error">That doesn&apos;t look like an email address yet.</span>}
                {emailTaken && <span className="umx-field-error">Already used by {emailTaken.name}{emailTaken.mid ? ` (${emailTaken.mid})` : ''}.</span>}
                {efErr && <div className="umx-note bad" role="alert"><Icon name="alert" size={16} /><span>{efErr}</span></div>}
                <div className="umx-row-btns end">
                  <button type="button" className="umx-btn ghost" onClick={() => { setEditing(false); setEf({ first: p.first, last: p.last, email: p.email }); setEfErr(''); }}>Cancel</button>
                  <button type="submit" className="umx-btn primary" disabled={!efOk || efBusy}>{efBusy ? 'Saving…' : 'Save details'}</button>
                </div>
              </form>
            ) : (
              <dl className="umx-facts">
                <Fact k="Email">{p.email || '—'}</Fact>
                <Fact k="Member ID">{p.mid || '—'}</Fact>
                <Fact k="Main role">{p.main}</Fact>
                <Fact k="Ministry">{p.ministries.length ? p.ministries.map(ministryLabel).join(', ') : 'None'}</Fact>
                {p.titles.length > 0 && <Fact k="Pastor title">{p.titles.join(', ')}</Fact>}
                <Fact k="Joined">{shortDate(p.joined)}</Fact>
                <Fact k="Last active">{p.lastSeen}</Fact>
              </dl>
            )}
            {!editing && !locked && (
              <div className="umx-row-btns">
                {can.edit && <button type="button" className="umx-btn" onClick={() => { setEf({ first: p.first, last: p.last, email: p.email }); setEditing(true); }}><Icon name="edit" size={16} />Edit details</button>}
                {can.resetPassword && <button type="button" className="umx-btn" onClick={() => { setTab('security'); setPwOpen(true); }}><Icon name="key" size={16} />Reset password</button>}
                {canEvents && <button type="button" className="umx-btn" onClick={() => setTab('access')}><Icon name="calendar" size={16} />Event permissions</button>}
              </div>
            )}
          </>
        )}

        {tab === 'roles' && (
          <>
            <div className="umx-block">
              <h3 className="umx-h3">Roles</h3>
              {p.roles.map((r, i) => (
                <div key={r} className="umx-role-row">
                  <RoleEmblem role={r} size={40} dark={dark} />
                  <div className="umx-grow"><strong>{r}</strong><span className="umx-muted small">{ROLE_DESCRIPTIONS[r] || 'A retired role.'}</span></div>
                  {i === 0 && <span className="umx-tag gold">Main</span>}
                  {i > 0 && canAssign && verified && !removing && (
                    <button type="button" className="umx-btn danger-ghost" onClick={() => setRemoving({ role: r, ack: false, busy: false, err: '' })} aria-label={`Remove ${r} from ${p.name}`}>Remove</button>
                  )}
                </div>
              ))}
              {removing && (
                <div className="umx-review-box loss">
                  <h3>Remove {removing.role}?</h3>
                  <span className="umx-muted small">{p.first} stays {aOrAn(mainAfterRemoval)}.</span>
                  {removal.removed.length ? removal.removed.map((r) => (
                    <div key={r.label} className="umx-kv"><span>{r.label}</span><span>{r.value}{r.note && <small>{r.note}</small>}</span></div>
                  )) : <span className="umx-muted small">Nothing else on their account is deleted.</span>}
                  {removal.removed.length > 0 && <label className="umx-ack"><input type="checkbox" checked={removing.ack} onChange={() => setRemoving({ ...removing, ack: !removing.ack })} />I understand these will be removed.</label>}
                  {removing.err && <div className="umx-note bad" role="alert"><Icon name="alert" size={16} /><span>{removing.err}</span></div>}
                  <div className="umx-row-btns end">
                    <button type="button" className="umx-btn ghost" onClick={() => setRemoving(null)}>Cancel</button>
                    <button type="button" className="umx-btn danger" disabled={removing.busy || (removal.removed.length > 0 && !removing.ack)}
                      onClick={async () => {
                        setRemoving({ ...removing, busy: true, err: '' });
                        try { await onRemoveRole(p, removing.role); setRemoving(null); } catch (e) { setRemoving((x) => x && { ...x, busy: false, err: e.message }); }
                      }}>{removing.busy ? 'Removing…' : `Remove ${removing.role}`}</button>
                  </div>
                </div>
              )}
              {canAssign && !removing && (
                <div className="umx-row-btns">
                  {p.status === 'Deactivated' ? <span className="umx-muted small">Activate the account before changing its roles.</span> : (
                    <>
                      <button type="button" className="umx-btn primary" onClick={() => onOpenRole('change')}>{p.main === ROLES.GUEST ? 'Set a role' : 'Change main role'}</button>
                      {p.main !== ROLES.GUEST && <button type="button" className="umx-btn" onClick={() => onOpenRole('add')}>Add a role</button>}
                    </>
                  )}
                </div>
              )}
              {p.you && <span className="umx-muted small">Your own roles can&apos;t be changed here. Ask another Super Admin.</span>}
              {!can.assignRoles && !p.you && <span className="umx-muted small">Only the Super Admin gives and takes roles.</span>}
            </div>

            {(p.isMM || p.positions.length > 0) && (
              <div className="umx-block">
                <div className="umx-block-head row">
                  <h3 className="umx-h3">Ministry and positions</h3>
                  {can.edit && !locked && p.isMM && <button type="button" className="umx-btn small" onClick={() => onOpenRole('details')}><Icon name="edit" size={14} />Edit</button>}
                </div>
                {groups.map((g) => (
                  <div key={g.label} className="umx-team">
                    <span className="umx-team-name">{g.label}</span>
                    <div className="umx-team-items">
                      {g.items.map((pos) => (
                        <span key={pos} className="umx-pos" title={positionTitle(pos)}>
                          <PositionEmblem position={pos} size={40} dark={dark} />
                          <span>{pos}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                {p.noPosition && (
                  <span className="umx-warn-line"><Icon name="alert" size={15} />{p.needsMinistry ? 'No ministry yet.' : `${p.unfinished.join(' and ')}: no position yet.`} Pick at least one so they show up in schedules.</span>
                )}
                {p.leftover.length > 0 && <span className="umx-muted small">Also saved: {p.leftover.join(', ')} (not in the current list).</span>}
              </div>
            )}
            {p.isPastor && (
              <div className="umx-kv soft">
                <span>Pastor title</span>
                <span>{p.titles.length ? p.titles.join(', ') : 'None yet'}{can.edit && !locked && <button type="button" className="umx-link" onClick={() => onOpenRole('details')}>Edit</button>}</span>
              </div>
            )}
          </>
        )}

        {tab === 'access' && (
          canEvents ? (
            <div className="umx-block">
              <div className="umx-block-head row"><h3 className="umx-h3">Events {p.first} can create</h3><span className="umx-muted small">{draft.length} of {eventTypes.length} chosen</span></div>
              <div className="umx-check-grid">
                {eventTypes.map((t) => {
                  const on = draft.includes(t);
                  return (
                    <label key={t} className={`umx-check ${on ? 'on' : ''}`}>
                      <input type="checkbox" checked={on} disabled={locked} onChange={() => setPermDraft(on ? draft.filter((x) => x !== t) : [...draft, t])} />{t}
                    </label>
                  );
                })}
              </div>
              {!locked && (
                <div className="umx-row-btns">
                  <button type="button" className="umx-btn" onClick={() => setPermDraft([...eventTypes])}>Select all</button>
                  <button type="button" className="umx-btn" onClick={() => setPermDraft([])}>Clear</button>
                  <button type="button" className="umx-btn primary push" disabled={!permDirty || permBusy}
                    onClick={() => run(setPermBusy, () => {}, () => onSavePerms(p, draft), () => setPermDraft(null))}>{permBusy ? 'Saving…' : 'Save changes'}</button>
                </div>
              )}
              {permDirty && <span className="umx-muted small">Not saved yet. Closing the panel asks before dropping these.</span>}
              <span className="umx-muted small">When any is ticked, a My Events page appears in their sidebar.</span>
            </div>
          ) : (
            <div className="umx-card-note soft">
              <strong>{p.first} can&apos;t create events</strong>
              <span>Only Ministry Members and Pastors can. {p.first} is {aOrAn(p.main)}.</span>
              {canAssign && p.status !== 'Deactivated' && <button type="button" className="umx-btn" onClick={() => onOpenRole(p.main === ROLES.GUEST ? 'change' : 'add')}>Change their role</button>}
            </div>
          )
        )}

        {tab === 'security' && (
          <>
            <div className="umx-sec-row">
              <div className="umx-grow"><strong>Verification</strong><span className="umx-muted">{p.status === 'Unverified' ? 'Not checked yet.' : p.status === 'Deactivated' ? 'Checked, but the account is switched off.' : 'Checked by an admin.'}</span></div>
              {p.status === 'Unverified' && !locked && <button type="button" className="umx-btn primary" onClick={() => onVerify(p)}>Verify now</button>}
            </div>
            <div className="umx-sec-row">
              <div className="umx-grow"><strong>Sign-in</strong><span className="umx-muted">{p.status === 'Deactivated' ? "Can't sign in." : `Can sign in. Last active: ${p.lastSeen.toLowerCase()}.`}</span></div>
              {can.deactivate && !p.you && !locked && !isSuperTarget && <button type="button" className="umx-btn" onClick={() => onToggleActive(p)}>{p.status === 'Deactivated' ? 'Activate account' : 'Deactivate account'}</button>}
              {(p.you || isSuperTarget) && <span className="umx-lock-note"><Icon name="lock" size={14} />{p.you ? "You can't deactivate yourself" : 'The Super Admin stays on'}</span>}
            </div>
            {can.resetPassword && !locked && (
              <div className="umx-sec-row col">
                <div className="umx-sec-line">
                  <div className="umx-grow"><strong>Password</strong><span className="umx-muted">Set a new one if they&apos;re locked out.</span></div>
                  {!pwOpen && <button type="button" className="umx-btn" onClick={() => setPwOpen(true)}>Reset password</button>}
                </div>
                {pwOpen && (
                  <form className="umx-form soft" onSubmit={(e) => {
                    e.preventDefault();
                    if (pwOk) run(setPwBusy, setPwErr, () => onResetPassword(p, pw), () => { setPwOpen(false); setPw(''); setPw2(''); setShowPw(false); });
                  }}>
                    <input type="text" name="username" autoComplete="username" value={p.email} readOnly hidden />
                    <label className="umx-field">New password
                      <input type={showPw ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" aria-invalid={pwShort} />
                    </label>
                    {pwShort && <span className="umx-field-error">Use at least 8 characters ({pw.length} so far).</span>}
                    <label className="umx-field">Type it again
                      <input type={showPw ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" aria-invalid={pwMismatch} />
                    </label>
                    {pwMismatch && <span className="umx-field-error">The two passwords don&apos;t match.</span>}
                    {pwErr && <div className="umx-note bad" role="alert"><Icon name="alert" size={16} /><span>{pwErr}</span></div>}
                    <div className="umx-row-btns">
                      <button type="button" className="umx-btn" onClick={() => setShowPw(!showPw)}>{showPw ? 'Hide' : 'Show'}</button>
                      <button type="button" className="umx-btn ghost push" onClick={() => { setPwOpen(false); setPw(''); setPw2(''); setShowPw(false); setPwErr(''); }}>Cancel</button>
                      <button type="submit" className="umx-btn primary" disabled={!pwOk || pwBusy}>{pwBusy ? 'Saving…' : 'Save password'}</button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {me.isSuper && (
              <div className="umx-sec-row col">
                <strong className="umx-with-icon"><Icon name="history" size={16} />Recent changes</strong>
                {history.state === 'loading' && <span className="umx-skel-line" aria-label="Loading" />}
                {history.state === 'error' && <span className="umx-muted small">Couldn&apos;t load the history: {history.error} <button type="button" className="umx-link" onClick={() => setHistory({ state: 'idle', rows: [] })}>Try again</button></span>}
                {history.state === 'ok' && (history.rows.length ? (
                  <ul className="umx-history">
                    {history.rows.map((h) => (
                      <li key={h.id}>
                        <span>{typeof h.details === 'string' ? h.details : h.details?.text || h.action.replace(/_/g, ' ')}</span>
                        <span className="umx-muted small">{h.user_name || 'Someone'} · {new Date(h.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}</span>
                      </li>
                    ))}
                  </ul>
                ) : <span className="umx-muted small">No changes logged for this account yet.</span>)}
              </div>
            )}
            {can.deleteUsers && !p.you && !isSuperTarget && (
              <div className="umx-danger-box">
                <div><strong>Delete account</strong><span className="umx-muted">Removes the account and its sign-in. This can&apos;t be undone.</span></div>
                {!delOpen ? (
                  <button type="button" className="umx-btn danger-ghost" onClick={() => setDelOpen(true)}><Icon name="trash" size={16} />Delete {p.first}…</button>
                ) : (
                  <form className="umx-form" onSubmit={(e) => { e.preventDefault(); if (delMatch) run(setDelBusy, setDelErr, () => onDelete(p)); }}>
                    <label className="umx-field normal">Type their full name, <strong>{p.name}</strong>, to confirm
                      <input value={delText} onChange={(e) => setDelText(e.target.value)} autoComplete="off" />
                    </label>
                    {delText && !delMatch && <span className="umx-muted small">Doesn&apos;t match yet.</span>}
                    {delErr && <div className="umx-note bad" role="alert"><Icon name="alert" size={16} /><span>{delErr}</span></div>}
                    <div className="umx-row-btns end">
                      <button type="button" className="umx-btn ghost" onClick={() => { setDelOpen(false); setDelText(''); setDelErr(''); }}>Cancel</button>
                      <button type="submit" className="umx-btn danger" disabled={!delMatch || delBusy}>{delBusy ? 'Deleting…' : `Delete ${p.first}`}</button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {(p.you || isSuperTarget) && <span className="umx-lock-note"><Icon name="lock" size={14} />{p.you ? "You can't delete your own account." : 'The Super Admin account can’t be deleted here.'}</span>}
          </>
        )}
      </div>
    </aside>
  );
}
