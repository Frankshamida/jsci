import { loadMonth } from '@/lib/pawServer';
import { pawActor, answer, failed } from '@/lib/pawRoute';

export const dynamic = 'force-dynamic';
// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// GET /api/paw/month?month=YYYY-MM&actorId=
// Everything Sundays, My Schedule and the Lineup Planner show for a month.
export async function GET(request) {
  const gate = await pawActor(request);
  if (gate.response) return gate.response;
  try {
    const month = new URL(request.url).searchParams.get('month');
    return answer(await loadMonth(gate.actor, month));
  } catch (error) {
    return failed('GET /api/paw/month', error);
  }
}
