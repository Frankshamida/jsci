'use client';

// The Community Hub's "Today" column (beside the feed on a laptop, under it
// on a phone), and the church news shown between posts like a quiet
// advertisement: ISOM while enrolling, the giving drive, a News story.

import { useEffect, useState } from 'react';
import GivingCard from '@/components/giving/GivingCard';
import { articlePath, newsImage } from '@/lib/news';
import { insideStory } from '@/lib/insidePaths';
import { ago, triviaNow, verseOfTheHour } from '@/lib/hub';
import { Avatar } from './HubParts';

const monthDay = (iso) => {
  const d = new Date(iso);
  return {
    mo: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'Asia/Manila' }).toUpperCase(),
    day: d.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'Asia/Manila' }),
    when: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' }),
  };
};

const REASONS = {
  phone: 'a phone number in a public post. They saw the kindness check and posted anyway.',
  harsh: 'words that may hurt someone. They saw the kindness check and posted anyway.',
  care: 'words about wanting to die. Someone may need a pastor to reach out today.',
};

// ---- For the admins: posts to look at ----
function ReportsCard({ viewer, count, onMessage, onChanged, askConfirm, showToast }) {
  const [items, setItems] = useState(null);
  const load = () => fetch(`/api/community/reports?actorId=${viewer.id}`, { cache: 'no-store' })
    .then((r) => r.json()).then((d) => setItems(d.success ? d.data : [])).catch(() => setItems([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [count]);
  if (!items?.length) return null;
  const r = items[0];
  const settle = async (status) => {
    try {
      const res = await fetch('/api/community/reports', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, actorId: viewer.id, status }) });
      const d = await res.json();
      if (!d.success) { showToast(d.message || 'Could not save that', 'error'); return; }
      showToast({ kept: 'Left up. It will not be flagged again.', asked: 'Opening Messages so you can ask them kindly.', removed: 'Post taken down.' }[status], 'success');
      load();
      onChanged();
      if (status === 'asked' && r.post?.author_id) onMessage({ id: r.post.id, author_id: r.post.author_id, author_name: r.post.author_name, content: r.post.content });
    } catch { showToast('Could not save that', 'error'); }
  };
  const why = r.source === 'joy' ? `${REASONS[r.reason] || 'flagged by the kindness check.'}` : `reported by ${r.reporter_name || 'a member'}${r.reason ? `: “${r.reason}”` : '.'}`;
  return (
    <div className="hb-card hb-pad hb-flagcard">
      <h3 className="hb-rt">For the admins <span className="hb-tp is-announce">{items.length} to look at</span></h3>
      <div className="hb-flagbody">
        <div className="hb-me"><Avatar name={r.post?.author_name} size="sm" /><div><b>{r.post?.author_name}</b><small>{r.source === 'joy' ? 'posted anyway' : 'reported'} · {ago(r.created_at)}</small></div></div>
        <div className="hb-bub">{String(r.post?.content || '').slice(0, 280) || '(photos only)'}</div>
        <div className="hb-jsum"><i className={`fas ${r.source === 'joy' ? 'fa-wand-magic-sparkles' : 'fa-flag'}`} aria-hidden="true" /><span><b>{r.source === 'joy' ? 'Joy:' : 'Report:'}</b> {why}</span></div>
        <div className="hb-row">
          <button type="button" className="hb-btn is-sm is-primary" onClick={() => settle('kept')}>Leave it up</button>
          {r.post?.author_id && <button type="button" className="hb-btn is-sm" onClick={() => settle('asked')}>Ask them to edit</button>}
          <button type="button" className="hb-btn is-sm is-danger" onClick={() => askConfirm('Take this post down for everyone?', () => settle('removed'))}>Take down</button>
        </div>
      </div>
    </div>
  );
}

export function IsomCard({ isom, compact = false }) {
  if (!isom) return null;
  const pic = isom.slides?.[0]?.url;
  if (compact) {
    return (
      <div className="hb-card hb-isomc" id="hb-rail-isom">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {pic && <div className="hb-pmedia is-wide"><img src={pic} alt="" loading="lazy" /></div>}
        <div className="hb-pbody">
          <span className="hb-enr"><i />NOW ENROLLING</span>
          <h3>International School of Ministries</h3>
          {isom.class_start_date && <span className="hb-small hb-mut">Classes begin {isom.class_start_date}</span>}
          <div className="hb-row">
            <a className="hb-btn is-sm is-primary" href="/isom" target="_blank" rel="noopener"><i className="fas fa-graduation-cap" aria-hidden="true" /> Enroll now</a>
            <a className="hb-btn is-sm" href="/isom" target="_blank" rel="noopener">Learn more</a>
          </div>
        </div>
      </div>
    );
  }
  return null;
}

// ---- Church news between posts ----
function PromoHead({ label, icon, onHide }) {
  return (
    <div className="hb-prh">
      <span className="hb-prl"><i className={`fas ${icon}`} aria-hidden="true" />{label}</span>
      <span className="hb-sp" />
      <button type="button" className="hb-x" onClick={onHide} aria-label="Hide this for a week"><i className="fas fa-xmark" /></button>
    </div>
  );
}

// onOpenNews: inside the dashboard, "Read the story" opens it in Church News.
export function Promo({ kind, isom, news, campaign, onHide, onOpenNews = null }) {
  if (kind === 'isom' && isom) {
    const pic = isom.slides?.[0]?.url;
    return (
      <article className="hb-card hb-promo" id="hb-post-isom">
        <PromoHead label="Church news · Now enrolling" icon="fa-graduation-cap" onHide={onHide} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {pic && <div className="hb-pmedia"><img src={pic} alt="" loading="lazy" /></div>}
        <div className="hb-pbody">
          <span className="hb-tp is-isom"><i className="fas fa-graduation-cap" aria-hidden="true" />ISOM</span>
          <h3>Be equipped, empowered, and sent</h3>
          <p>{isom.subtitle}</p>
          {(isom.bullets || []).length > 0 && (
            <ul className="hb-pts">{isom.bullets.slice(0, 3).map((b) => <li key={b}><i className="fas fa-check" aria-hidden="true" />{b}</li>)}</ul>
          )}
          <div className="hb-row">
            {isom.class_start_date && <span className="hb-pdate"><i className="far fa-calendar" aria-hidden="true" /> Classes begin {isom.class_start_date}</span>}
            <span className="hb-sp" />
            <a className="hb-btn is-primary" href="/isom" target="_blank" rel="noopener"><i className="fas fa-graduation-cap" aria-hidden="true" /> Enroll now</a>
          </div>
        </div>
      </article>
    );
  }
  if (kind === 'give' && campaign) {
    return (
      <div className="hb-promo-g" id="hb-post-give">
        <PromoHead label="Church news · Giving" icon="fa-gift" onHide={onHide} />
        <GivingCard campaign={campaign} variant="inline" inside />
      </div>
    );
  }
  if (kind === 'news' && news) {
    const pic = newsImage(news.featured_image_url, 900);
    return (
      <article className="hb-card hb-promo" id="hb-post-news">
        <PromoHead label="From Church News" icon="fa-newspaper" onHide={onHide} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {pic && <div className="hb-pmedia"><img src={pic} alt="" loading="lazy" /></div>}
        <div className="hb-pbody">
          {news.category && <span className="hb-tp is-announce"><i className="fas fa-newspaper" aria-hidden="true" />{news.category}</span>}
          <h3>{news.title}</h3>
          {news.summary && <p>{news.summary}</p>}
          <div className="hb-row">
            {news.published_at && <span className="hb-small hb-mut">{ago(news.published_at)}</span>}
            <span className="hb-sp" />
            {onOpenNews ? (
              <a className="hb-btn" href={insideStory(news.slug)} onClick={(e) => { e.preventDefault(); onOpenNews(news.slug); }}>Read the story <i className="fas fa-chevron-right" aria-hidden="true" /></a>
            ) : (
              <a className="hb-btn" href={articlePath(news.slug)} target="_blank" rel="noopener">Read the story <i className="fas fa-chevron-right" aria-hidden="true" /></a>
            )}
          </div>
        </div>
      </article>
    );
  }
  return null;
}

// ---- The Today column ----
export default function HubRail({ today, viewer, isom, campaign, onWish, onMessage, onChanged, askConfirm, showToast, onOpenEvent = null }) {
  const [reveal, setReveal] = useState(false);
  const verse = verseOfTheHour();
  const trivia = triviaNow();
  const cs = today?.celebrants || [];
  const week = today?.week || [];
  const coming = today?.coming || [];
  return (
    <>
      {today?.viewer?.isAdmin && today.reports > 0 && (
        <ReportsCard viewer={viewer} count={today.reports} onMessage={onMessage} onChanged={onChanged} askConfirm={askConfirm} showToast={showToast} />
      )}
      {(cs.length > 0 || week.length > 0) && (
        <div className="hb-card hb-pad">
          {cs.length > 0 && (
            <>
              <h3 className="hb-rt">Celebrating today</h3>
              {cs.map((c, i) => (
                <div key={c.id} className="hb-celrow">
                  <Avatar name={c.name} picture={c.picture} />
                  <div><b>{c.name}</b><small>{c.ministry}</small></div>
                  {c.isMe ? <span className="hb-tp is-announce">You!</span> : <button type="button" className="hb-btn is-sm" onClick={() => onWish(i)}><i className="fas fa-cake-candles" aria-hidden="true" /> Wish</button>}
                </div>
              ))}
            </>
          )}
          {week.length > 0 && (
            <>
              <h3 className="hb-rt is-sub">This week</h3>
              {week.map((w) => <div key={`${w.id}-${w.day}`} className="hb-up"><span>{w.name}</span><span className="hb-mut">{w.label}</span></div>)}
            </>
          )}
        </div>
      )}
      <IsomCard isom={isom} compact />
      {campaign && <GivingCard campaign={campaign} variant="hub" inside />}
      {coming.length > 0 && (
        <div className="hb-card hb-pad">
          <h3 className="hb-rt">Coming up</h3>
          {coming.map((e) => {
            const d = monthDay(e.date);
            const inner = (
              <>
                <span className="hb-cal"><span><small>{d.mo}</small>{d.day}</span></span>
                <div><b>{e.title}</b><small>{d.when}{e.open ? (e.slotsLeft != null ? ` · ${e.slotsLeft} seats left` : ' · registration open') : ' · registration closed'}</small></div>
              </>
            );
            // Inside the dashboard it opens in Events; elsewhere its public page.
            if (onOpenEvent && e.id) return <button key={e.id} type="button" className="hb-coming is-btn" onClick={() => onOpenEvent(e)}>{inner}</button>;
            if (e.slug) return <a key={e.id} className="hb-coming" href={`/events/${e.slug}`} target="_blank" rel="noopener">{inner}</a>;
            return <div key={e.id} className="hb-coming">{inner}</div>;
          })}
        </div>
      )}
      <div className="hb-card hb-pad">
        <h3 className="hb-rt">Verse of the Hour</h3>
        <p className="hb-vh">“{verse.text}”<cite>{verse.ref}</cite></p>
      </div>
      <div className="hb-card hb-pad">
        <h3 className="hb-rt">Bible trivia <i className="far fa-lightbulb" aria-hidden="true" /></h3>
        <p className="hb-tq">{trivia.q}</p>
        {reveal
          ? <div className="hb-tans"><b>{trivia.a}</b><br />Fun fact: {trivia.fact}</div>
          : <button type="button" className="hb-btn is-sm" onClick={() => setReveal(true)}>Reveal the answer</button>}
      </div>
    </>
  );
}
