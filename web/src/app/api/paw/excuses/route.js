import { fileExcuse, takeBackExcuse, decideExcuse } from '@/lib/pawServer';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

export const dynamic = 'force-dynamic';
// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// POST   { actorId, date, reason, roleType? }      file an excuse (your own)
// PUT    { actorId, id, decision: 'approve'|'reject', note? }   plotters and admins
// DELETE ?id=&actorId=                              take back your own, while waiting
export async function POST(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    return answer(await fileExcuse(gate.actor, body));
  } catch (error) {
    return failed('POST /api/paw/excuses', error);
  }
}

export async function PUT(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  if (body.decision !== 'approve' && body.decision !== 'reject') return answer({ ok: false, status: 400, message: 'Approve or not?' });
  try {
    return answer(await decideExcuse(gate.actor, body.id, body.decision === 'approve', body.note));
  } catch (error) {
    return failed('PUT /api/paw/excuses', error);
  }
}

export async function DELETE(request) {
  const gate = await pawActor(request);
  if (gate.response) return gate.response;
  try {
    return answer(await takeBackExcuse(gate.actor, new URL(request.url).searchParams.get('id')));
  } catch (error) {
    return failed('DELETE /api/paw/excuses', error);
  }
}
