import { setLearn } from '@/lib/pawServer';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

export const dynamic = 'force-dynamic';
// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// PUT { actorId, parts: [...] }  the parts you would like to learn (My Schedule).
export async function PUT(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    return answer(await setLearn(gate.actor, body.parts));
  } catch (error) {
    return failed('PUT /api/paw/learn', error);
  }
}
