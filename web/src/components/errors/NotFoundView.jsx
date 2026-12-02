'use client';

// The 404 (app/not-found.js). Two kinds of wrong address:
//
//   /children-minitsry               a page that is not there. The closest
//                                    real pages are offered (lib/sitePages),
//                                    and Joy takes a question in words.
//   /miracle-working-god-cebu-event  an event link (every one we hand out ends
//                                    in -event) whose event has closed. What
//                                    is coming up is offered instead.

import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useHomeSections } from '@/components/HomeSectionsProvider';
import { closestPages, withPopular } from '@/lib/sitePages';
import { eventSlugFor, slugFromPath } from '@/lib/eventSlug';
import SitePage from './SitePage';
import { Actions, ErrorScreen, PageRows } from './ErrorScreen';
import { Signpost, TornTicket } from './ErrorArt';

const JOY_IMG = '/assets/Joy_Mascot_still.webp';

const readable = (path) => {
  try { return decodeURIComponent(path); } catch { return path; }
};

// Only offer Go back when the last page was ours: from a link in a chat app,
// "back" would leave the site.
function useCameFromHere() {
  const [here, setHere] = useState(false);
  useEffect(() => {
    try {
      setHere(window.history.length > 1 && !!document.referrer && new URL(document.referrer).origin === window.location.origin);
    } catch { setHere(false); }
  }, []);
  return here;
}

function AskJoy({ shown }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);

  const ask = (e) => {
    e.preventDefault();
    const text = question.trim();
    if (!text) return;
    setAnswer({ text, pages: closestPages(text, shown).slice(0, 2) });
  };

  return (
    <div className="ep-joy">
      <img className="ep-joy-face" src={JOY_IMG} alt="" width="48" height="48" />
      <div className="ep-joy-body">
        <p className="ep-joy-say"><b>Joy:</b> Tell me what you&apos;re looking for and I&apos;ll point the way.</p>
        <form className="ep-joy-form" onSubmit={ask} role="search">
          <label className="ep-sr" htmlFor="ep-joy-q">Ask Joy what you are looking for</label>
          <input
            id="ep-joy-q"
            className="ep-input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. kids ministry"
            maxLength={120}
            autoComplete="off"
          />
          <button type="submit" className="ep-btn">Ask</button>
        </form>
        <p className="ep-joy-reply" aria-live="polite">
          {answer && (answer.pages.length
            ? (
              <>
                Try <a className="ep-link" href={answer.pages[0].path}>{answer.pages[0].name}</a>
                {answer.pages[1] && <> or <a className="ep-link" href={answer.pages[1].path}>{answer.pages[1].name}</a></>}.
              </>
            )
            : <>I don&apos;t have a page for &ldquo;{answer.text}&rdquo; yet. Ask me on the <a className="ep-link" href={`/?joy=open&q=${encodeURIComponent(answer.text)}`}>home page</a> and I&apos;ll help you there.</>)}
        </p>
      </div>
    </div>
  );
}

function PageNotFound({ path }) {
  const { linkShown } = useHomeSections();
  const guesses = useMemo(() => closestPages(path, linkShown).slice(0, 3), [path, linkShown]);
  const rows = guesses.length ? guesses : withPopular([], 3, linkShown);
  const cameFromHere = useCameFromHere();

  return (
    <ErrorScreen
      chip="Error 404"
      chipIcon="fa-signs-post"
      title="We can't find that page"
      art={<Signpost pages={withPopular(guesses, 3, linkShown)} />}
    >
      <p className="ep-lead">
        There&apos;s no page at <span className="ep-path">{readable(path)}</span>. It may be a typo, or the page hasn&apos;t been made yet.
      </p>
      <p className="ep-label">{guesses.length ? 'Were you looking for' : 'Popular pages'}</p>
      <PageRows pages={rows} />
      <Actions>
        <a className="ep-btn" href="/"><i className="fas fa-house" aria-hidden="true"></i>Go to the home page</a>
        {cameFromHere && (
          <button type="button" className="ep-btn ep-soft" onClick={() => window.history.back()}>
            <i className="fas fa-arrow-left" aria-hidden="true"></i>Go back
          </button>
        )}
      </Actions>
      <AskJoy shown={linkShown} />
    </ErrorScreen>
  );
}

const MANILA = 'Asia/Manila';
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: MANILA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const part = (d, opts) => new Intl.DateTimeFormat('en-PH', { timeZone: MANILA, ...opts }).format(d);

function EventClosed({ path }) {
  const [state, setState] = useState({ loading: true, events: [] });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/events?limit=6&upcoming=true&published=true');
        const json = await res.json();
        const list = Array.isArray(json?.data) ? json.data : [];
        const today = ymd(new Date());
        const events = list
          .map((e) => ({ e, at: new Date(e.event_date) }))
          .filter(({ at }) => !Number.isNaN(at.getTime()) && ymd(at) >= today)
          .map(({ e, at }) => ({
            id: e.id,
            title: e.title,
            at,
            place: e.loc_city || e.location || '',
            slug: eventSlugFor(e, list),
          }))
          .filter((e) => e.slug)
          .slice(0, 3);
        if (!cancelled) setState({ loading: false, events });
      } catch {
        if (!cancelled) setState({ loading: false, events: [] });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <ErrorScreen
      chip="Event closed"
      chipIcon="fa-ticket"
      title="This event isn't taking registrations"
      art={<TornTicket />}
    >
      <p className="ep-lead">
        The link <span className="ep-path">{readable(path)}</span> no longer opens a registration. The event may have ended, been renamed or been taken down.
      </p>
      <p className="ep-label">Coming up instead</p>
      {state.loading && (
        <div className="ep-list" aria-label="Loading events">
          {[0, 1].map((i) => (
            <div className="ep-row" key={i}>
              <span className="ep-date" aria-hidden="true"><small>&nbsp;</small><b>&nbsp;</b></span>
              <span className="ep-ev"><span className="ep-skel" style={{ width: '62%' }}></span><span className="ep-skel" style={{ width: '38%', marginTop: 8 }}></span></span>
            </div>
          ))}
        </div>
      )}
      {!state.loading && state.events.length > 0 && (
        <div className="ep-list">
          {state.events.map((e) => (
            <a key={e.id} className="ep-row" href={`/${e.slug}`}>
              <span className="ep-date"><small>{part(e.at, { weekday: 'short' })}</small><b>{part(e.at, { day: 'numeric' })}</b></span>
              <span className="ep-ev">
                <b>{e.title}</b>
                <span>{part(e.at, { month: 'short', day: 'numeric', year: 'numeric' })}{e.place ? ` · ${e.place}` : ''}</span>
              </span>
              <span className="ep-row-cta">Register</span>
            </a>
          ))}
        </div>
      )}
      {!state.loading && state.events.length === 0 && (
        <p className="ep-note">Nothing is open for registration right now. New events show on the home page as soon as they are posted.</p>
      )}
      <Actions>
        <a className="ep-btn" href="/#news"><i className="fas fa-calendar-days" aria-hidden="true"></i>See all events</a>
        <a className="ep-btn ep-soft" href="/"><i className="fas fa-house" aria-hidden="true"></i>Home</a>
      </Actions>
    </ErrorScreen>
  );
}

export default function NotFoundView() {
  const path = usePathname() || '/';
  const isEventLink = /-event(?:-\d{4})?$/.test(slugFromPath(path));
  return (
    <SitePage>
      {isEventLink ? <EventClosed path={path} /> : <PageNotFound path={path} />}
    </SitePage>
  );
}
