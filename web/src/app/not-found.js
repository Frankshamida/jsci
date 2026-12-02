import NotFoundView from '@/components/errors/NotFoundView';

// Every address that is not a page - /children-minitsry - and every event link
// whose event has closed (src/app/[eventSlug]/page.js sends those here). Answers
// with a real 404, so search engines drop dead links instead of indexing them
// as copies of the home page.
export const metadata = {
  title: 'Page not found',
  robots: { index: false },
};

export default function NotFound() {
  return <NotFoundView />;
}
