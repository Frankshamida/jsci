import SitePage from '@/components/errors/SitePage';
import SignInScreen from '@/components/errors/SignInScreen';
import { safeNext } from '@/lib/sitePages';

// Where the dashboard sends somebody who opened one of its pages without
// being signed in: /please-sign-in?next=/messages.
export const metadata = {
  title: 'Please sign in',
  robots: { index: false },
};

export default function PleaseSignInPage({ searchParams }) {
  const next = safeNext(searchParams?.next) || '/dashboard';
  return (
    <SitePage loginHref={`/login?next=${encodeURIComponent(next)}`}>
      <SignInScreen next={next} />
    </SitePage>
  );
}
