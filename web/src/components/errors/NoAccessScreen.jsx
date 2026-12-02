'use client';

// Dashboard: a page this account's roles do not open - a Church Member who
// typed /attendance-management, or followed an old link to it. It used to send
// them Home without a word; now it says whose page it is and who they are
// signed in as, and the address bar keeps what they tried.

import { initialsOf } from '@/lib/viewer';
import { Actions, ErrorScreen } from './ErrorScreen';
import { LockedDoor } from './ErrorArt';
import { sectionLabel, whoCanOpen, withArticle } from './access';

export default function NoAccessScreen({ section, user, role, onHome, onSwitchAccount }) {
  const name = [user?.firstname, user?.lastname].filter(Boolean).join(' ');
  const label = sectionLabel(section);
  const roleName = role || 'Guest';
  const ministry = String(user?.ministry || '').split(',')[0].trim();

  return (
    <div className="ep-panel">
      <ErrorScreen
        heading="h2"
        chip="Error 403"
        chipIcon="fa-lock"
        title={`This page is for ${whoCanOpen(section)}`}
        art={<LockedDoor />}
      >
        <p className="ep-lead">
          You&apos;re signed in as {withArticle(roleName)}, so <b>{label}</b> isn&apos;t open to you.
          If you think you should have it, ask an admin to change your role.
        </p>
        {name && (
          <div className="ep-who">
            <span className="ep-avatar">
              {user?.profile_picture ? <img src={user.profile_picture} alt="" referrerPolicy="no-referrer" /> : initialsOf(user)}
            </span>
            <div className="ep-who-text">
              <b>{name}</b>
              <span>{roleName}{ministry ? ` · ${ministry}` : ''}</span>
            </div>
          </div>
        )}
        <Actions>
          <button type="button" className="ep-btn" onClick={onHome}>
            <i className="fas fa-house" aria-hidden="true"></i>Back to my dashboard
          </button>
          {onSwitchAccount && (
            <button type="button" className="ep-btn ep-soft" onClick={onSwitchAccount}>
              <i className="fas fa-right-left" aria-hidden="true"></i>Use another account
            </button>
          )}
        </Actions>
      </ErrorScreen>
    </div>
  );
}
