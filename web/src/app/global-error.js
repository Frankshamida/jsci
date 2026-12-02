'use client';

// When the root layout itself fails, error.js cannot help: it lives inside
// that layout. This replaces the whole document, so it brings its own <html>
// and asks nothing of the providers the layout would have set up - just the
// logo, the same 500 screen, and the visitor's dark mode.

import '@/components/errors/errorPages.css';
import ServerErrorScreen from '@/components/errors/ServerErrorScreen';
import ThemeSync from '@/components/errors/ThemeSync';

export default function GlobalError({ error, reset }) {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong</title>
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
        />
      </head>
      <body style={{ margin: 0 }}>
        <ThemeSync />
        <div className="ep-page ep-bare">
          <header className="ep-bare-head">
            <a href="/" aria-label="Home"><img src="/assets/LOGO.png" alt="" width="40" height="40" /></a>
          </header>
          <main className="ep-main">
            <div className="ep-wrap">
              <ServerErrorScreen digest={error?.digest} onRetry={reset} />
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}
