// Where a registration stands, in plain words: a coloured banner (all set,
// payment being checked, something left to pay, checked in), then the
// details, the room and the days checked in. No hooks: the pass page renders
// it on the server, and Check my registration in the browser.

import './eventPass.css';

const ICON = { ok: 'fa-check', wait: 'fa-hourglass-half', due: 'fa-coins', bad: 'fa-xmark' };

// The banner on its own: Check my registration shows it above its
// Registration | Receipt tabs.
export function PassBanner({ status }) {
  const s = status || {};
  return (
    <div className={`epx-banner ${s.tone || 'wait'}`} role="status">
      <span className="epx-si"><i className={`fas ${ICON[s.tone] || ICON.wait}`} aria-hidden="true"></i></span>
      <div><b>{s.title}</b>{s.line && <span>{s.line}</span>}</div>
    </div>
  );
}

export default function PassStatus({ pass, showBanner = true }) {
  const rows = [
    ['Event', pass.event?.title],
    ['Name', pass.name],
    ['When', pass.event?.when],
    ['Ticket', pass.ticket],
    // A free event's ticket already says Free.
    ['Payment', pass.payment === 'Free' ? '' : pass.payment],
    ['Registered', pass.registered],
    ['Room', pass.room ? [pass.room.room, pass.room.hotel].filter(Boolean).join(' · ') : ''],
  ].filter(([, v]) => v);
  return (
    <div className="epx-status">
      {showBanner && <PassBanner status={pass.status} />}
      <dl className="epx-kv">
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      {pass.days?.length > 0 && (
        <div>
          <span className="epx-days-label">CHECK-IN</span>
          <div className="epx-days">
            {pass.days.map((d) => (
              <span key={d.day} className={d.attendedAt ? 'yes' : ''}>
                {d.attendedAt && <i className="fas fa-check" aria-hidden="true"></i>}
                {d.label}
                <span className="epx-vh">{d.attendedAt ? ', checked in' : ', not yet'}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
