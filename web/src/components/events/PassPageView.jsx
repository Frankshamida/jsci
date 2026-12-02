'use client';

// /pass/<token> - what the Event Pass QR opens: where the registration stands
// (PassStatus) beside the pass itself (PassCard: save it, copy the link, email
// it). A pass that is not found says so kindly, with the way to look it up.

import './eventPass.css';
import PassStatus from './PassStatus';
import PassCard from './PassCard';
import CheckRegistration from './CheckRegistration';

export default function PassPageView({ pass }) {
  if (!pass) {
    return (
      <div className="epx-scope epx-page epx-page-missing">
        <span className="epx-eyebrow"><i className="fas fa-ticket" aria-hidden="true"></i> Event pass</span>
        <h1>We couldn&apos;t find that pass</h1>
        <p>It may have been cancelled, or the link was cut short. Look it up with the code printed on the pass and your last name.</p>
        <div className="epx-page-foot"><CheckRegistration /></div>
      </div>
    );
  }
  return (
    <div className="epx-scope epx-page">
      <div className="epx-page-head">
        <span className="epx-eyebrow"><i className="fas fa-ticket" aria-hidden="true"></i> Event pass</span>
        <h1>{pass.event.title}</h1>
        <p>Registration for <b>{pass.name}</b></p>
      </div>
      <div className="epx-page-grid">
        <section className="epx-page-card" aria-label="Where it stands"><PassStatus pass={pass} /></section>
        <section aria-label="Your pass"><PassCard pass={pass} /></section>
      </div>
      <div className="epx-page-foot">
        <CheckRegistration />
        <a className="epx-link" href="/#news">See all events</a>
      </div>
    </div>
  );
}
