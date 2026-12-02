'use client';

// The tap pad: what a tap does (the mode switch), who was just tapped, the
// big "tap a card" target, and one box to type a card number into.
//
// The box is uncontrolled on purpose. A USB reader types ten digits in a few
// milliseconds, and a controlled input would redraw the whole dashboard for
// every one of them. It is also the USB reader's landing spot: the page puts
// the caret back in it after each tap (inputRef), except on a phone, where a
// focused box only pulls up the keyboard over the card being tapped.

import { memo, useState } from 'react';
import { isPlausibleUid, formatUid } from '@/lib/rfid';
import { DoorName } from './parts';

function RfidTapPad({
  modes, mode, onMode, modesDisabled = false,
  busy = false, armed = null, result = null,
  title, hint, readerAction = null, liveUid = '',
  inputRef = null, placeholder = 'Or type a card number', submitLabel = 'Look up',
  onSubmit, onInputFocus, onInputBlur, extra = null, topRight = null,
}) {
  const [err, setErr] = useState('');

  const send = (input, source) => {
    const v = String(input?.value || '').trim();
    if (!v) return;
    if (!isPlausibleUid(v)) { setErr('That does not look like a card number.'); return; }
    setErr('');
    input.value = '';
    onSubmit(v, source);
  };

  const listening = !busy && !armed;
  return (
    <section className="rp-card rp-pad" aria-label="Tap pad">
      {(modes?.length > 1 || topRight) && (
        <div className="rp-pad-top">
          {modes?.length > 1 ? (
            <div className="rp-seg" role="group" aria-label="What a tap does">
              {modes.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className={mode === m.key ? 'on' : ''}
                  aria-pressed={mode === m.key}
                  disabled={modesDisabled && mode !== m.key}
                  onClick={() => onMode(m.key)}
                >
                  <i className={`fas ${m.icon}`}></i>{m.label}
                </button>
              ))}
            </div>
          ) : <span />}
          {topRight}
        </div>
      )}

      {result && (
        <div className={`rp-result ${result.tone || ''}`} role="status" aria-live="polite" key={result.key}>
          <div className="rp-result-av" aria-hidden="true">
            {result.initials || <i className={`fas ${result.icon || 'fa-id-card'}`}></i>}
          </div>
          <div className="rp-result-text">
            <span className="rp-result-kicker">{result.kicker}</span>
            <span className="rp-result-name">{result.person ? <DoorName name={result.name} /> : result.name}</span>
            {(result.sub || result.uid) && (
              <span className="rp-result-sub">
                {result.sub}{result.sub && result.uid ? ' · ' : ''}
                {result.uid && <>Card <span className="rp-mono">{formatUid(result.uid)}</span></>}
              </span>
            )}
          </div>
          {result.action}
        </div>
      )}

      <div
        className={`rp-ring ${busy ? 'busy' : ''} ${armed ? 'armed' : ''} ${listening ? 'listening' : ''}`}
        onClick={(e) => { if (e.target.closest('button')) return; inputRef?.current?.focus(); }}
      >
        <span className="rp-ring-icon" aria-hidden="true">
          <i className={`fas ${busy ? 'fa-spinner fa-spin' : armed ? 'fa-hand-holding' : 'fa-wifi'}`}></i>
        </span>
        <h4>{busy ? 'Reading…' : armed ? `Tap the card for ${armed.name}` : title}</h4>
        <p>{armed ? (armed.hint || 'The next card tapped becomes theirs.') : hint}</p>
        {liveUid && !busy && (
          <span className="rp-live-uid">Last card read <code>{formatUid(liveUid)}</code></span>
        )}
        {armed && (
          <button type="button" className="rp-btn rp-sm" onClick={armed.onCancel}>Cancel</button>
        )}
        {!armed && readerAction && (
          <button type="button" className="rp-btn rp-sm line" onClick={readerAction.onClick} disabled={readerAction.disabled}>
            <i className={`fas ${readerAction.icon}`}></i>{readerAction.label}
          </button>
        )}
      </div>

      <form
        className="rp-entry"
        onSubmit={(e) => { e.preventDefault(); send(e.currentTarget.elements.uid, 'manual'); }}
        aria-label="Type a card number"
      >
        <label className="rp-search">
          <i className="fas fa-keyboard" aria-hidden="true"></i>
          <input
            ref={inputRef}
            name="uid"
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck="false"
            data-lpignore="true"
            data-form-type="other"
            placeholder={placeholder}
            aria-label="Card number"
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            onChange={() => { if (err) setErr(''); }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              // A USB reader ends its number with Enter.
              send(e.currentTarget, 'keyboard');
            }}
          />
        </label>
        <button type="submit" className="rp-btn line" disabled={busy}>{submitLabel}</button>
      </form>
      {err && <p className="rp-entry-err" role="alert">{err}</p>}
      {extra}
    </section>
  );
}

export default memo(RfidTapPad);
