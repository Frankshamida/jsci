import { requestSub, decideSub, acceptSub, cancelSub, thankSub } from '@/lib/pawServer';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

export const dynamic = 'force-dynamic';
// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// POST   { actorId, scheduleId|date, roleType?, reason }   ask for a sub for your part
// PUT    { actorId, id, action: 'approve'|'reject'|'accept'|'thank', note?, message? }
// DELETE ?id=&actorId=                                     cancel your own request
export async function POST(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    return answer(await requestSub(gate.actor, body));
  } catch (error) {
    return failed('POST /api/paw/subs', error);
  }
}

export async function PUT(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    const { action, id } = body;
    if (action === 'approve' || action === 'reject') return answer(await decideSub(gate.actor, id, action === 'approve', body.note));
    if (action === 'accept') return answer(await acceptSub(gate.actor, id));
    if (action === 'thank') return answer(await thankSub(gate.actor, id, body.message));
    return answer({ ok: false, status: 400, message: 'Unknown action.' });
  } catch (error) {
    return failed('PUT /api/paw/subs', error);
  }
}

export async function DELETE(request) {
  const gate = await pawActor(request);
  if (gate.response) return gate.response;
  try {
    return answer(await cancelSub(gate.actor, new URL(request.url).searchParams.get('id')));
  } catch (error) {
    return failed('DELETE /api/paw/subs', error);
  }
}
