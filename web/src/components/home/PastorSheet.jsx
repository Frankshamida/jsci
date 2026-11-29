'use client';

// A pastor's card, opened from Our Pastors on the homepage: the photo large,
// the name and title, and the two ways to meet them (plan a visit, or message
// the church office). The Senior Pastors open together. Nothing is written
// about a pastor here beyond their name and title.
// A small dialog: Esc and a click outside close it, focus starts on Close and
// goes back to the card that opened it.

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * @param {Array<{name,title,photo}>} people   one pastor, or the Senior Pastors together
 * @param {string}   heading     the names as one line ("Dr. Weldon & Dr. Dorothy Pior")
 * @param {string}   title       "Senior Pastor", or "Our Senior Pastors"
 * @param {string}   service     "Sunday at 9:00 AM"
 * @param {Function} onVisit     Plan your visit (null when that section is hidden)
 * @param {string}   messengerUrl
 * @param {Function} onClose
 */
export default function PastorSheet({ people, heading, title, service, onVisit, messengerUrl, onClose }) {
  const closeRef = useRef(null);
  const live = useRef({ onClose });
  live.current.onClose = onClose;

  useEffect(() => {
    const back = document.activeElement;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); live.current.onClose(); }
      if (e.key === 'Tab') {
        const box = closeRef.current?.closest('[role="dialog"]');
        const items = box ? [...box.querySelectorAll('a[href], button')] : [];
        if (!items.length) return;
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      try { back?.focus?.({ preventScroll: true }); } catch { /* gone */ }
    };
  }, []);

  const firstName = people.length === 1 ? people[0].name.split(' ').slice(0, 2).join(' ') : null;
  return createPortal(
    <div className="hp-ps" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="hp-ps-card" role="dialog" aria-modal="true" aria-labelledby="hp-ps-name">
        <button type="button" className="hp-ps-x" onClick={onClose} aria-label="Close" ref={closeRef}>
          <i className="fas fa-xmark" aria-hidden="true"></i>
        </button>
        <span className={`hp-ps-photos${people.length > 1 ? ' is-pair' : ''}`}>
          {people.map((p) => (
            <span className="hp-wh-ring" key={p.name}>
              <img src={p.photo || '/assets/LOGO.png'} alt={p.name} width={320} height={320} />
            </span>
          ))}
        </span>
        <h3 id="hp-ps-name">{heading}</h3>
        <span className="hp-ps-title">{title}</span>
        <p>Come and meet {firstName || 'them'} on {service}.</p>
        <div className="hp-ps-btns">
          {onVisit && (
            <button type="button" className="hp-wh-btn" onClick={() => { onClose(); onVisit(); }}>
              Plan your visit <i className="fas fa-arrow-right" aria-hidden="true"></i>
            </button>
          )}
          <a className="hp-wh-btn is-ghost" href={messengerUrl} target="_blank" rel="noopener noreferrer">
            <i className="fab fa-facebook-messenger" aria-hidden="true"></i> Message us
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}
