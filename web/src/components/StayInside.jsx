'use client';

// On a public church page (the Sunday Service, Donate, My giving, News...):
// somebody signed in is taken to the same page inside their dashboard, with
// the sidebar (lib/insidePaths.js). Visitors, and a staff member's preview
// (?as=visitor), stay here.

import { useEffect, useState } from 'react';
import { useViewer } from '@/lib/viewer';
import { insideHref } from '@/lib/insidePaths';

export default function StayInside() {
  const { viewer } = useViewer();
  const [going, setGoing] = useState(false);

  useEffect(() => {
    if (!viewer) return;
    const to = insideHref(`${window.location.pathname}${window.location.search}${window.location.hash}`);
    if (!to) return;
    setGoing(true);
    window.location.replace(to);
  }, [viewer]);

  if (!going) return null;
  return (
    <div className="stay-inside" role="status" aria-live="polite">
      <span className="stay-inside-spin" aria-hidden="true"></span>
      Opening it in your dashboard…
      <style>{`
        .stay-inside{position:fixed;inset:0;z-index:99999;display:grid;place-content:center;justify-items:center;gap:14px;
          background:#fff;color:#2b2414;font:500 16px Poppins,system-ui,sans-serif}
        .stay-inside-spin{width:34px;height:34px;border-radius:50%;border:3px solid #eadcb8;border-top-color:#926C15;animation:stay-inside-spin .8s linear infinite}
        @keyframes stay-inside-spin{to{transform:rotate(360deg)}}
        @media (prefers-reduced-motion:reduce){.stay-inside-spin{animation:none}}
        body.dark-mode .stay-inside{background:#14110b;color:#f3eee4}
      `}</style>
    </div>
  );
}
