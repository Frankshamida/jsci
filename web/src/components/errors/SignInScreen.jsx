// /please-sign-in - a page that needs an account, opened without one (a
// shared /messages link, a bookmark, a tab left open after signing out).
// Says which page it was and brings them back to it after signing in: the
// login and signup pages both honour ?next=.

import { Actions, ErrorScreen } from './ErrorScreen';
import { Hourglass } from './ErrorArt';
import { sectionAt, sectionLabel } from './access';

export default function SignInScreen({ next }) {
  const section = sectionAt(next);
  const place = section ? sectionLabel(section) : (next === '/dashboard' ? 'your dashboard' : next);
  const q = `?next=${encodeURIComponent(next)}`;
  return (
    <ErrorScreen chip="Signed out" chipIcon="fa-user-lock" title="Please sign in to continue" art={<Hourglass />}>
      <p className="ep-lead">
        You need to be signed in to open <b>{place}</b>. Sign in and we&apos;ll bring you right back here.
      </p>
      <Actions>
        <a className="ep-btn" href={`/login${q}`}><i className="fas fa-right-to-bracket" aria-hidden="true"></i>Sign in</a>
        <a className="ep-btn ep-soft" href={`/signup${q}`}><i className="fas fa-user-plus" aria-hidden="true"></i>Create an account</a>
      </Actions>
      <p className="ep-note">You can also continue with Google on the sign-in page.</p>
    </ErrorScreen>
  );
}
