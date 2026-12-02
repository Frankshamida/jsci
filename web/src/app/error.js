'use client';

// A page that crashed, inside the site's own navbar and footer, instead of
// Next's bare "Application error" screen. Try again re-fetches the page from
// the server and renders it afresh.

import { startTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import SitePage from '@/components/errors/SitePage';
import ServerErrorScreen from '@/components/errors/ServerErrorScreen';

export default function RouteError({ error, reset }) {
  const router = useRouter();
  useEffect(() => { console.error(error); }, [error]);

  const retry = () => startTransition(() => {
    router.refresh();
    reset();
  });

  return (
    <SitePage>
      <ServerErrorScreen digest={error?.digest} onRetry={retry} />
    </SitePage>
  );
}
