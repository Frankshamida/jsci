import { saveLineup, deleteLineup } from '@/lib/pawServer';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

export const dynamic = 'force-dynamic';
// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// The Lineup Planner (plotters and admins). People only; songs never change here.
// POST   { actorId, date, practiceDate, practiceTime, callTime, songLeader, backupSingers, musicians, dancers, media }
// PUT    the same with scheduleId
// DELETE ?scheduleId=&actorId=
async function save(request, where) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    return answer(await saveLineup(gate.actor, body));
  } catch (error) {
    return failed(where, error);
  }
}
export const POST = (request) => save(request, 'POST /api/paw/lineup');
export const PUT = (request) => save(request, 'PUT /api/paw/lineup');

export async function DELETE(request) {
  const gate = await pawActor(request);
  if (gate.response) return gate.response;
  try {
    return answer(await deleteLineup(gate.actor, new URL(request.url).searchParams.get('scheduleId')));
  } catch (error) {
    return failed('DELETE /api/paw/lineup', error);
  }
}
