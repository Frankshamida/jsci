'use client';

// "Who gets this card?" - shown in the tap pad when a card is tapped in Give
// cards mode before anybody was picked. The people still without a card come
// first; a name search finds anyone on the door list (a card given to
// somebody who has one replaces theirs).

import { memo, useMemo, useState } from 'react';
import { formatUid, sameCard } from '@/lib/rfid';
import { initials } from './parts';

function RfidGivePicker({ uid, regs, busyId, onPick, onCancel }) {
  const [q, setQ] = useState('');
  const hits = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const pool = words.length
      ? regs.filter((r) => words.every((w) => `${r.attendee_name || ''} ${r.church_name || ''} ${r.attendee_mobile || ''}`.toLowerCase().includes(w)))
      : regs.filter((r) => !r.card);
    return pool.slice(0, 6);
  }, [q, regs]);
  const without = regs.filter((r) => !r.card).length;

  return (
    <div className="rp-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, boxShadow: 'none', background: 'var(--rp-subtle)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <b style={{ flex: 1, fontSize: 15 }}>Who gets card <span className="rp-mono">{formatUid(uid)}</span>?</b>
        <button type="button" className="rp-btn rp-sm" onClick={onCancel}>Cancel</button>
      </div>
      <label className="rp-search">
        <i className="fas fa-magnifying-glass" aria-hidden="true"></i>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={without ? `Search, or pick one of the ${without} without a card` : 'Search a name or church'}
          aria-label="Search who gets this card"
          autoComplete="off"
          data-lpignore="true"
          data-form-type="other"
        />
      </label>
      {hits.length === 0 ? (
        <span style={{ fontSize: 13.5, color: 'var(--rp-soft)' }}>
          {q.trim() ? 'Nobody on the door list matches.' : 'Everyone on the list has a card. Search a name to replace someone’s card.'}
        </span>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {hits.map((r) => {
            const already = r.card && sameCard(r.card.uid, uid);
            return (
              <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px', borderRadius: 12, background: 'var(--rp-card)', border: '1px solid var(--rp-line2)' }}>
                <span className="rp-av" style={{ width: 32, height: 32, fontSize: 12 }} aria-hidden="true">{initials(r.attendee_name)}</span>
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <b style={{ fontSize: 14.5, fontWeight: 600 }}>{r.attendee_name}</b>
                  <small style={{ fontSize: 12.5, color: 'var(--rp-soft)' }}>
                    {r.card ? `Has ${formatUid(r.card.uid)}${already ? '' : ' · this replaces it'}` : (r.church_name || 'No card yet')}
                  </small>
                </span>
                <button type="button" className="rp-btn gold rp-sm" onClick={() => onPick(r)} disabled={!!busyId || already}>
                  {busyId === r.id ? <span className="rp-spin"></span> : <i className="fas fa-link"></i>}
                  {already ? 'Already theirs' : r.card ? 'Replace' : 'Give'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default memo(RfidGivePicker);
