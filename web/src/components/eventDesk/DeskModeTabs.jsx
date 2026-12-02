'use client';

import { useEffect, useRef } from 'react';

/* ============================================================
   The Event Desk's mode tabs.

   One desk for everything a card does at an event - the door, the kit and
   meal counters, giving a card, taking it back, looking one up - with the
   mode on a tab instead of a separate dialog for each. Switching keeps the
   reader connected: the reader belongs to the page, not to the dialog.

   Used by the Admin dashboard and by the Event Committee's desk
   (EventAttendanceTab), so both read the same.

   USAGE
     <DeskModeTabs modes={[{ key, label, icon }]} mode="checkin" onChange={setMode} disabled={saving} />

   disabled holds the desk on its mode while something is being written, so
   a half-saved card or claim is never left behind by a tab click.
   ============================================================ */

export const DESK_MODES = {
  checkin: { key: 'checkin', label: 'Check-in', icon: 'fa-id-card' },
  kit: { key: 'kit', label: 'Kit', icon: 'fa-box-open' },
  meals: { key: 'meals', label: 'Meals', icon: 'fa-utensils' },
  give: { key: 'give', label: 'Give card', icon: 'fa-link' },
  returns: { key: 'returns', label: 'Returns', icon: 'fa-rotate-left' },
  lookup: { key: 'lookup', label: 'Look up', icon: 'fa-magnifying-glass' },
};

export default function DeskModeTabs({ modes, mode, onChange, disabled = false }) {
  // On a phone the tabs scroll sideways, and the one that is on can be out of
  // sight - opened on Look up, the strip still shows Check-in to Give card.
  // Bring it into view: the strip only, never the page or the dialog.
  const rowRef = useRef(null);
  useEffect(() => {
    const row = rowRef.current;
    const on = row?.querySelector('.evt-desk-tab.on');
    if (!row || !on || row.scrollWidth <= row.clientWidth) return;
    const left = Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
    const calm = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    row.scrollTo({ left, behavior: calm ? 'auto' : 'smooth' });
  }, [mode]);

  return (
    <div className="evt-desk-tabs" role="tablist" aria-label="Event Desk mode" ref={rowRef}>
      {modes.map((m) => (
        <button
          key={m.key}
          type="button"
          role="tab"
          aria-selected={mode === m.key}
          className={`evt-desk-tab ${mode === m.key ? 'on' : ''}`}
          disabled={disabled && mode !== m.key}
          onClick={() => { if (mode !== m.key && !disabled) onChange(m.key); }}
        >
          <i className={`fas ${m.icon}`} aria-hidden="true"></i>
          <span>{m.label}</span>
        </button>
      ))}
    </div>
  );
}
