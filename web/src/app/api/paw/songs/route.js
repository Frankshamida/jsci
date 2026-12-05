import { saveSongs, notify, loadAccounts, nk } from '@/lib/pawServer';
import { checkSong, askAboutSong, decideSong } from '@/lib/songCheck';
import { rateLimit } from '@/lib/serverCache';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

export const dynamic = 'force-dynamic';
// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// Songs & Lyrics > Song list.
// POST  { actorId, action: 'check', link, title }  the worship check for one pasted song
// POST  { actorId, action: 'ask', link, title }    ask a plotter / admin to OK an "unsure" song
// PUT   { actorId, scheduleId, slowSongs, fastSongs }  save the list (every song is checked again here)
// PATCH { actorId, key, verdict: 'ok'|'no' }       a plotter / admin decides an "unsure" song
export async function POST(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  const { actor } = gate;
  if (!rateLimit(`paw-song:${actor.id}`, 40, 60000).allowed) return answer({ ok: false, status: 429, message: 'Too many checks at once. Wait a minute.' });
  try {
    const result = await checkSong({ link: body.link, title: body.title });
    if (body.action !== 'ask') return answer({ ok: true, status: 200, message: 'Checked.', data: result });
    if (result.verdict !== 'unsure' || !result.key) return answer({ ok: true, status: 200, message: 'No OK needed.', data: result });
    await askAboutSong(result, actor.name);
    const accts = await loadAccounts();
    await notify(accts.filter((a) => a.canPlot && a.id !== actor.id).map((a) => ({
      user_id: a.id,
      title: `${actor.first} asks you to OK a song`,
      message: `"${result.title || body.title || 'A song'}"${result.artist ? ` by ${result.artist}` : ''}. The check could not tell if it is a worship song.`,
      type: 'warning',
      link: 'song-playlist?tab=list',
    })));
    return answer({ ok: true, status: 200, message: 'Asked. The Schedule Plotter and admins were told.', data: { ...result, asked: true } });
  } catch (error) {
    return failed('POST /api/paw/songs', error);
  }
}

export async function PUT(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    return answer(await saveSongs(gate.actor, body));
  } catch (error) {
    return failed('PUT /api/paw/songs', error);
  }
}

export async function PATCH(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  const { actor } = gate;
  if (!actor.canPlot) return answer({ ok: false, status: 403, message: 'Only the Schedule Plotter or an admin can OK a song.' });
  if (body.verdict !== 'ok' && body.verdict !== 'no') return answer({ ok: false, status: 400, message: 'OK it or not?' });
  try {
    const res = await decideSong(String(body.key || ''), body.verdict, actor.name);
    if (res.error) return answer({ ok: false, status: 400, message: res.error });
    const accts = await loadAccounts();
    const asker = accts.find((a) => nk(a.name) === nk(res.data.asked_by));
    if (asker && asker.id !== actor.id) {
      await notify([{
        user_id: asker.id,
        title: body.verdict === 'ok' ? `"${res.data.title || 'Your song'}" is OK'd` : `"${res.data.title || 'Your song'}" was not OK'd`,
        message: body.verdict === 'ok' ? `By ${actor.name}. You can submit your song list now.` : `By ${actor.name}. Change it to submit your song list.`,
        type: body.verdict === 'ok' ? 'success' : 'danger',
        link: 'song-playlist?tab=list',
      }]);
    }
    return answer({ ok: true, status: 200, message: body.verdict === 'ok' ? 'Song OK\'d. The Song Leader was told.' : 'Song not OK\'d. The Song Leader was told.', data: res.data });
  } catch (error) {
    return failed('PATCH /api/paw/songs', error);
  }
}
