'use client';

// /church-services - every church service people can book, for anyone to look
// at (no account needed). 1:1 with "UI-Services" in the booking screens design.
//   hero        what this is, a search box, and "How booking works"
//   Choose      the groups as tabs; the picked group's services as cards with
//               the suggested price, who may book and what is needed first
//   More        the other groups, a row per service with its price
//   Help        Ask Joy, or message the church office

import { useMemo, useState } from 'react';
import { ACCESS_LABELS, CATEGORIES, PRICE_TYPES, bookingBlocked, priceBlock, priceShort } from '@/lib/bookings';
import { useViewer } from '@/lib/viewer';
import { Icon } from '@/components/bookings/BookingBits';

const STEPS = [
  { n: '1', title: 'Choose a service', text: 'See what is included and the suggested price.' },
  { n: '2', title: 'Pick a date and a time', text: 'Sign in or create a free account, fill in the short form, and send. No need to pick a pastor.' },
  { n: '3', title: 'The first pastor to accept takes it', text: 'It goes to every pastor free then. They confirm it and tell you what to give: an amount, a love offering, a donation, or free.' },
  { n: '4', title: 'Get reminders', text: 'By bell and email, 1 day and 2 hours before. The pastor sees it on their calendar.' },
];
// What a card says is needed first.
const NEEDS = {
  'wedding-ceremony': 'Pre-marital counseling first',
  'pre-marital-counseling': 'For engaged couples',
  'water-baptism': 'Baptism class first',
  'spiritual-dedication': 'For church members',
};
const needOf = (s) => NEEDS[s.slug] || (s.access === 'staff' ? 'Booked by staff' : s.accessNote === 'Family members' ? 'For the family' : '');
const TILE_NOTES = {
  spiritual: 'Spiritual Dedication is for church members.',
  memorial: 'For the church and pastoral arrangements only. You can ask for a fee waiver in the form.',
  ministry: 'Booked by church staff from their dashboard, so they are listed here only to show what the church offers.',
};
const MESSENGER_URL = 'https://m.me/CebuCityJoyfulSound';
const servicePath = (s) => `/church-services/${s.slug}`;
const rowClass = (s) => (s.access === 'staff' ? 'staff' : s.access === 'members' ? 'members' : s.price);

function ServiceCard({ s, viewer }) {
  const p = priceBlock(s);
  const need = needOf(s);
  const staffOnly = s.access === 'staff' && bookingBlocked(s, viewer) !== null;
  return (
    <article className="bk-card">
      <div className="bk-card-top"><h3>{s.name}</h3><span className={`bk-chip ${s.price}`}>{PRICE_TYPES[s.price].label}</span></div>
      <p>{s.desc}</p>
      <div className="bk-price"><small>{p.label}</small><b>{p.main}</b>{p.sub && <span>{p.sub}</span>}</div>
      <div className="bk-tags">
        <span className="bk-tag who"><Icon.people />{ACCESS_LABELS[s.access]}</span>
        {need && <span className="bk-tag">{need}</span>}
      </div>
      <div className="bk-card-btns">
        <a className="bk-btn" href={servicePath(s)}>See details</a>
        {staffOnly
          ? <a className="bk-btn" href={servicePath(s)} aria-label={`${s.name}: booked by church staff`}>Booked by staff</a>
          : <a className="bk-btn gold" href={`${servicePath(s)}#book`}>Book this service<Icon.arrow /></a>}
      </div>
    </article>
  );
}

export default function ServicesPublic({ startGroup = null }) {
  const { viewer } = useViewer();
  const [group, setGroup] = useState(CATEGORIES.some((c) => c.key === startGroup) ? startGroup : CATEGORIES[0].key);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const found = useMemo(() => (q
    ? CATEGORIES.flatMap((c) => c.services.map((s) => ({ ...s, category: c.key })))
      .filter((s) => `${s.name} ${s.desc} ${s.where}`.toLowerCase().includes(q))
    : null), [q]);
  const current = CATEGORIES.find((c) => c.key === group);

  return (
    <div className="bk-wrap">
      <section className="bk-hero">
        <div className="bk-hero-main">
          <span className="bk-eyebrow">CHURCH SERVICES · JOYFUL SOUND CHURCH INTERNATIONAL</span>
          <h1>Book a pastor for the moments that matter</h1>
          <p className="bk-hero-lead">Weddings, baby dedications, house blessings, water baptism, counseling, funeral services and more. Look around freely. You only sign in when you are ready to book.</p>
          <form className="bk-search" role="search" onSubmit={(e) => { e.preventDefault(); document.getElementById('bk-choose')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
            <label>
              <Icon.search />
              <span className="bk-sr">Search services</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Try “wedding” or “house blessing”" maxLength={60} />
            </label>
            <button type="submit">Search</button>
          </form>
          <div className="bk-checks">
            <span><Icon.check stroke="#926C15" />Free to look, no account needed</span>
            <span><Icon.check stroke="#926C15" />Guests and members can book</span>
            <span><Icon.check stroke="#926C15" />Nothing to pay until the pastor answers</span>
          </div>
        </div>
        <aside className="bk-how" aria-label="How booking works">
          <h2>How booking works</h2>
          {STEPS.map((s) => (
            <div className="bk-how-step" key={s.n}>
              <span className="bk-how-n">{s.n}</span>
              <span><b>{s.title}</b><span>{s.text}</span></span>
            </div>
          ))}
        </aside>
      </section>

      <section className="bk-choose" id="bk-choose" aria-labelledby="bk-choose-title" style={{ scrollMarginTop: 96 }}>
        <div className="bk-choose-head">
          <div>
            <h2 id="bk-choose-title">{found ? `${found.length} ${found.length === 1 ? 'service matches' : 'services match'} “${query.trim()}”` : 'Choose a service'}</h2>
            <p>The prices are a guide. Your pastor confirms the final amount, or tells you it is a love offering, a donation to the church, or free.</p>
          </div>
          <div className="bk-legend">
            <span className="range">Price range</span>
            <span className="love">Love offering</span>
            <span className="free">Free</span>
          </div>
        </div>

        {found ? (
          <>
            <div><button type="button" className="bk-btn small" onClick={() => setQuery('')}>Show all groups</button></div>
            {found.length
              ? <div className="bk-grid">{found.map((s) => <ServiceCard key={s.slug} s={s} viewer={viewer} />)}</div>
              : <div className="bk-noresult">Nothing matches that. Try another word, or ask Joy below which service you need.</div>}
          </>
        ) : (
          <>
            <div className="bk-tabs" role="group" aria-label="Service groups">
              {CATEGORIES.map((c) => (
                <button key={c.key} type="button" className="bk-tab" aria-pressed={c.key === group} onClick={() => setGroup(c.key)}>
                  {c.name}<span className="bk-tab-n">{c.services.length}</span>
                </button>
              ))}
            </div>
            <div className="bk-grid">{current.services.map((s) => <ServiceCard key={s.slug} s={{ ...s, category: current.key }} viewer={viewer} />)}</div>
          </>
        )}
      </section>

      {!found && (
        <section className="bk-more" aria-labelledby="bk-more-title">
          <h2 id="bk-more-title">More services</h2>
          <div className="bk-tiles">
            {CATEGORIES.filter((c) => c.key !== group).map((c) => (
              <div className="bk-tile" key={c.key}>
                <div className="bk-tile-head"><h3>{c.name}</h3><span>{c.services.length} services</span></div>
                {TILE_NOTES[c.key] && <span className="bk-tile-note">{TILE_NOTES[c.key]}</span>}
                <div>
                  {c.services.map((s) => (
                    <a key={s.slug} className="bk-row" href={servicePath(s)}>
                      <span>{s.name}</span><span className={`bk-row-p ${rowClass(s)}`}>{priceShort(s)}</span>
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="bk-help">
        <div style={{ maxWidth: 720 }}>
          <b>Not sure which service you need?</b>
          <span>Ask Joy, our church assistant, or send the church office a message. Someone will help you choose the right service and pastor.</span>
        </div>
        <div className="bk-help-btns">
          <a className="bk-btn yellow" href={`/?joy=open&q=${encodeURIComponent('Which church service should I book?')}`}>Ask Joy</a>
          <a className="bk-btn line" href={MESSENGER_URL} target="_blank" rel="noopener noreferrer">Message the office</a>
        </div>
      </section>
    </div>
  );
}
