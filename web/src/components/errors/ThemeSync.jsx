'use client';

// The visitor's dark mode, applied by React.
//
// app/layout.js sets it with an inline script before the first paint, but a
// script React renders does not run - and the 404 that an unknown /<slug>
// turns into (notFound() inside src/app/[eventSlug]) arrives that way, as
// does global-error.js. This puts the class on before the screen is painted
// from React's side, from the same key the toggles write.

import { useLayoutEffect } from 'react';

export default function ThemeSync() {
  useLayoutEffect(() => {
    try {
      const dark = localStorage.getItem('darkModeEnabled') === 'true';
      document.body.classList.toggle('dark-mode', dark);
      document.documentElement.classList.toggle('dark-mode', dark);
    } catch { /* site data blocked: light, as before */ }
  }, []);
  return null;
}
