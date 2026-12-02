'use client';

// /maintenance - the site's status, said plainly.
//
// Every page is sent here while MAINTENANCE_MODE is on (next.config.mjs), and
// it says so: "We're fixing something". Any other time it is a status page -
// open it during an outage like Supabase's sign-in trouble and it shows which
// parts work and which do not, checked live through /api/health.

import { useCallback, useEffect, useState } from 'react';
import { useBranding } from '@/components/BrandingProvider';
import { Actions, ErrorScreen } from './ErrorScreen';
import { BackSoon } from './ErrorArt';

const YOUTUBE_URL = 'https://www.youtube.com/@JoyfulSoundChurchCebuCity';
const timeOf = (d) => new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' }).format(d);

const STATUS = {
  ok: { cls: 'ep-ok', text: 'Working' },
  down: { cls: 'ep-bad', text: 'Down' },
  wait: { cls: 'ep-wait', text: 'Checking' },
};

export default function MaintenanceView({ planned = false }) {
  const brand = useBranding();
  const name = brand?.name || 'The site';
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(true);
  const [checkedAt, setCheckedAt] = useState(null);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const json = await res.json();
      setHealth(json?.data || { db: 'down', auth: 'down' });
    } catch {
      setHealth({ db: 'down', auth: 'down' });
    } finally {
      setChecking(false);
      setCheckedAt(new Date());
    }
  }, []);
  useEffect(() => { check(); }, [check]);

  const of = (key) => (checking && !health ? 'wait' : (health?.[key] === 'ok' ? 'ok' : 'down'));
  const rows = [
    ['Website and records', of('db')],
    ['Sign in with email', of('db')],
    ['Continue with Google', of('auth')],
  ];
  const allOk = !!health && health.db === 'ok' && health.auth === 'ok';

  let chip = 'Status';
  let title = `Checking ${name}…`;
  let lead = 'One moment while we check every part of the site.';
  if (planned) {
    chip = 'Error 503';
    title = "We're fixing something";
    lead = `${name} is down for a little while for some planned work. Your account and records are safe. Please check back soon.`;
  } else if (health && allOk) {
    chip = 'All good';
    title = 'Everything is working';
    lead = `${name} is up and running. If a page still won't open, try reloading it.`;
  } else if (health) {
    title = `Part of ${name} is down`;
    lead = `Some of ${name} isn't working right now. Your account and records are safe, and it should be back soon.`;
  }

  return (
    <ErrorScreen
      chip={chip}
      chipIcon={allOk && !planned ? 'fa-circle-check' : 'fa-screwdriver-wrench'}
      title={title}
      art={<BackSoon sign={allOk && !planned ? 'All good' : 'Back soon'} />}
    >
      <p className="ep-lead">{lead}</p>
      <div className="ep-list" style={{ marginTop: 22 }}>
        {rows.map(([label, s]) => (
          <div className="ep-row" key={label}>
            <span className="ep-row-name">{label}</span>
            <span className={`ep-status ${STATUS[s].cls}`}>{STATUS[s].text}</span>
          </div>
        ))}
      </div>
      <Actions>
        <button type="button" className="ep-btn" onClick={check} disabled={checking}>
          <i className={`fas fa-rotate-right${checking ? ' fa-spin' : ''}`} aria-hidden="true"></i>Check again
        </button>
        {allOk && !planned
          ? <a className="ep-btn ep-soft" href="/"><i className="fas fa-house" aria-hidden="true"></i>Go to the home page</a>
          : <a className="ep-btn ep-soft" href={YOUTUBE_URL} target="_blank" rel="noopener noreferrer"><i className="fab fa-youtube" aria-hidden="true"></i>Watch on YouTube</a>}
      </Actions>
      <p className="ep-note" aria-live="polite">{checkedAt && !checking ? `Checked at ${timeOf(checkedAt)}.` : ''}</p>
    </ErrorScreen>
  );
}
