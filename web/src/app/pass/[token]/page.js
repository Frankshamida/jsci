import SitePage from '@/components/errors/SitePage';
import PassPageView from '@/components/events/PassPageView';
import { passByToken } from '@/lib/eventPassServer';

// What an Event Pass QR opens (lib/eventPass.js). Read fresh every time - a
// payment verified a minute ago shows as verified - and never indexed: the
// address is the pass itself.
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Event pass',
  robots: { index: false, follow: false },
};

export default async function PassPage({ params }) {
  let pass = null;
  try { pass = await passByToken(String(params?.token || '').toUpperCase()); } catch { pass = null; }
  return (
    <SitePage>
      <PassPageView pass={pass} />
    </SitePage>
  );
}
