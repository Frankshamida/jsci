'use client';

// User Management > Create a user, in the side panel. Every field is checked
// while typing and says what is wrong under itself; Create stays off until
// nothing is. A taken email points to the account that has it.

import { useEffect, useState } from 'react';
import { GIVABLE_ROLES, ROLES } from '@/lib/permissions';
import { ROLE_DESCRIPTIONS } from '@/lib/userRoles';
import { RoleEmblem } from './emblems';
import { Icon } from './icons';
import { plural } from './umModel';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAFF_ONLY = [ROLES.PASTOR, ROLES.ADMIN];

export default function CreatePanel({ people, isSuper, confirming, onKeep, onDrop, onDirty, onClose, onCreate, onOpenPerson }) {
  const [f, setF] = useState({ first: '', last: '', email: '', pw: '', role: ROLES.CHURCH_MEMBER });
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const roles = GIVABLE_ROLES.filter((r) => isSuper || !STAFF_ONLY.includes(r));
  const dirty = !!(f.first || f.last || f.email || f.pw);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  const em = f.email.trim().toLowerCase();
  const emailBad = !!em && !EMAIL.test(em);
  const dup = !emailBad && em ? people.find((x) => x.email.toLowerCase() === em) : null;
  const nameKey = `${f.first} ${f.last}`.trim().toLowerCase().replace(/\s+/g, ' ');
  const twin = f.first.trim() && f.last.trim() ? people.find((x) => x.name.toLowerCase().replace(/\s+/g, ' ') === nameKey) : null;
  const pwShort = f.pw.length > 0 && f.pw.length < 8;
  const missing = ['first', 'last', 'email', 'pw'].filter((k) => !String(f[k]).trim()).length;
  const ok = !missing && !emailBad && !dup && !pwShort && !twin;
  const up = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErr(''); };

  const submit = async (e) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setErr('');
    try {
      await onCreate({ firstname: f.first.trim(), lastname: f.last.trim(), email: em, password: f.pw, role: f.role });
    } catch (ex) {
      setErr(ex.message || 'Could not create the account. Try again.');
      setBusy(false);
    }
  };

  return (
    <aside className="umx-aside" aria-label="Create a user">
      {confirming && (
        <div className="umx-guard">
          <strong>Drop what you typed?</strong>
          <button type="button" className="umx-btn" onClick={onKeep}>Keep editing</button>
          <button type="button" className="umx-btn danger" onClick={onDrop}>Drop it</button>
        </div>
      )}
      <div className="umx-aside-head bordered">
        <h2 className="umx-grow">Create a user</h2>
        <button type="button" className="umx-icon-btn" onClick={onClose} aria-label="Close panel"><Icon name="x" /></button>
      </div>
      <form className="umx-aside-form" onSubmit={submit} noValidate>
        <div className="umx-aside-body">
          <div className="umx-grid2">
            <label className="umx-field">First name<input value={f.first} onChange={up('first')} autoComplete="off" autoFocus /></label>
            <label className="umx-field">Last name<input value={f.last} onChange={up('last')} autoComplete="off" /></label>
          </div>
          {twin && (
            <div className="umx-inline-error">
              <span className="umx-field-error">{twin.name} already has an account{twin.mid ? ` (${twin.mid})` : ''}. Two accounts can&apos;t share a name.</span>
              <button type="button" className="umx-btn small" onClick={() => onOpenPerson(twin.id, true)}>Open their account</button>
            </div>
          )}
          <label className="umx-field">Email<input type="email" value={f.email} onChange={up('email')} autoComplete="off" placeholder="name@example.com" aria-invalid={emailBad || !!dup} /></label>
          {emailBad && <span className="umx-field-error">That doesn&apos;t look like an email address yet.</span>}
          {dup && (
            <div className="umx-inline-error">
              <span className="umx-field-error">Already used by {dup.name}{dup.mid ? ` (${dup.mid})` : ''}.</span>
              <button type="button" className="umx-btn small" onClick={() => onOpenPerson(dup.id, true)}>Open their account</button>
            </div>
          )}
          <label className="umx-field">Password
            <span className="umx-pw">
              <input type={showPw ? 'text' : 'password'} value={f.pw} onChange={up('pw')} autoComplete="new-password" aria-invalid={pwShort} />
              <button type="button" className="umx-btn" onClick={() => setShowPw(!showPw)}>{showPw ? 'Hide' : 'Show'}</button>
            </span>
          </label>
          {pwShort ? <span className="umx-field-error">Use at least 8 characters ({f.pw.length} so far).</span>
            : <span className="umx-muted small">At least 8 characters. They can change it after they sign in.</span>}
          <fieldset className="umx-role-mini">
            <legend>Role</legend>
            {roles.map((r) => (
              <label key={r} className={`umx-role-mini-opt ${f.role === r ? 'on' : ''}`}>
                <input type="radio" name="umx-new-role" checked={f.role === r} onChange={() => setF({ ...f, role: r })} />
                <RoleEmblem role={r} size={28} />
                <span>{r}</span>
              </label>
            ))}
          </fieldset>
          <span className="umx-muted small">{ROLE_DESCRIPTIONS[f.role]} Super Admin isn&apos;t offered: there is only one.{!isSuper && ' Only the Super Admin can add a Pastor or Admin.'}</span>
          {(f.role === ROLES.MINISTRY_MEMBER || f.role === ROLES.PASTOR) && (
            <div className="umx-note info"><Icon name="spark" size={16} /><span>{f.role === ROLES.PASTOR ? 'One more step after you create it: their pastor title.' : 'One more step after you create it: where they serve and at least one position.'}</span></div>
          )}
          {err && <div className="umx-note bad" role="alert"><Icon name="alert" size={16} /><span>{err}</span></div>}
        </div>
        <div className="umx-aside-foot">
          <span className="umx-grow umx-muted small">{missing ? `${plural(missing, 'field')} still empty` : ok ? 'Ready to create' : 'Fix the note under the field'}</span>
          <button type="button" className="umx-btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="umx-btn primary" disabled={!ok || busy}>{busy ? 'Creating…' : 'Create account'}</button>
        </div>
      </form>
    </aside>
  );
}
