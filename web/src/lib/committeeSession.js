// The Event Committee portal's sign-in, kept beside the main site's.
//
// The portal keeps its account in 'committeeUser' and the main site in
// 'userData', each in both sessionStorage and localStorage. They are the same
// person: the dashboard switcher hands the main account over to the portal
// (openCommitteeDashboard in app/dashboard/page.js), and the committee routes
// act as whoever that id names.
//
// So a committee session must never outlive its account. Without this, an
// Admin who opened the committee dashboard and then signed out left their
// committee session behind, and the next person to sign in on that browser -
// a Church Member - opened the portal as the Admin: every event, every
// payment, "You manage every event".

const COMMITTEE_KEY = 'committeeUser';

const read = (key) => {
  try { return JSON.parse(sessionStorage.getItem(key) || localStorage.getItem(key) || 'null'); } catch { return null; }
};

export const readCommitteeSession = () => read(COMMITTEE_KEY);
export const readMainSession = () => read('userData');

export function dropCommitteeSession() {
  try { sessionStorage.removeItem(COMMITTEE_KEY); localStorage.removeItem(COMMITTEE_KEY); } catch { /* storage blocked */ }
}

// The main site's sign-in, ended because a different person signed in to the
// portal on this browser.
export function dropMainSession() {
  try { sessionStorage.removeItem('userData'); localStorage.removeItem('userData'); } catch { /* storage blocked */ }
}

/**
 * A committee session that belongs to someone other than the account signed
 * in on the main site: left behind by an earlier account on this browser.
 * With nobody signed in on the main site, a committee session is the portal's
 * own (signed in at /event-committee/login) and stays.
 */
export function isStaleCommitteeSession(committee = readCommitteeSession(), main = readMainSession()) {
  return !!(committee?.id && main?.id && String(committee.id) !== String(main.id));
}
