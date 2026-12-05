// The worship-song check for song lists (Songs & Lyrics > Song list, and the
// Ministry app). SERVER ONLY: it reads the Groq and Spotify keys.
//
// A song is one of:
//   ok      a worship song: Submit may go ahead
//   no      not for worship (secular, a love song, explicit): Submit stays off
//           until the song is changed
//   unsure  the check could not tell, or could not run: Submit stays off
//           until a Schedule Plotter or an admin OKs it (okSong), or the song
//           is changed. Never passed silently.
//
// In order: the answer remembered for that video / track (paw_song_checks),
// the church's own Song Library, a known worship artist or channel (no wait),
// then a short AI judgement. Answers are remembered, so a song is checked once.

import { supabaseAdmin } from '@/lib/supabase';
import { groqChat, groqConfigured, GROQ_FAST_MODEL } from '@/lib/groq';
import { getTrack, spotifyConfigured, soundsLikeWorship } from '@/lib/spotify';

const YT = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/|music\.youtube\.com\/watch\?(?:[^#]*&)?v=)([A-Za-z0-9_-]{11})/i;
const SP = /(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/|spotify:track:)([A-Za-z0-9]{22})/i;

/** A pasted link -> { kind: 'yt'|'sp', id, url } or null. */
export function parseSongLink(link) {
  const s = String(link || '').trim();
  if (!s) return null;
  const yt = s.match(YT);
  if (yt) return { kind: 'yt', id: yt[1], url: `https://www.youtube.com/watch?v=${yt[1]}` };
  const sp = s.match(SP);
  if (sp) return { kind: 'sp', id: sp[1], url: `https://open.spotify.com/track/${sp[1]}` };
  return null;
}

const norm = (s) => String(s || '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const keyFor = (parsed, title) => (parsed ? `${parsed.kind}:${parsed.id}` : `t:${norm(title).slice(0, 120)}`);

const missingTable = (err) => /paw_song_checks/i.test(err?.message || '') || err?.code === '42P01' || err?.code === 'PGRST205';

async function remembered(key) {
  try {
    const { data, error } = await supabaseAdmin.from('paw_song_checks').select('*').eq('key', key).maybeSingle();
    if (error) return null;
    return data || null;
  } catch { return null; }
}

async function remember(row) {
  try {
    const { error } = await supabaseAdmin.from('paw_song_checks').upsert({ ...row, checked_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error && !missingTable(error)) console.error('paw_song_checks save:', error.message);
  } catch { /* the answer still goes back; it is just not remembered */ }
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'SanctuaryHub song check' } });
  if (res.status === 401 || res.status === 403 || res.status === 404) return { missing: true };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Title and artist (or channel) behind a link.
async function describe(parsed) {
  if (parsed.kind === 'yt') {
    const j = await getJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(parsed.url)}`);
    if (j.missing) return { missing: true };
    return { title: String(j.title || ''), artist: String(j.author_name || '') };
  }
  if (spotifyConfigured()) {
    try {
      const t = await getTrack(parsed.id);
      return { title: t.title, artist: t.artists, album: t.album || '', explicit: !!t.explicit };
    } catch { /* fall back to the public oEmbed below */ }
  }
  const j = await getJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.url)}`);
  if (j.missing) return { missing: true };
  return { title: String(j.title || ''), artist: '' };
}

// The Song Library: Spotify songs an admin saved, and the church's own uploads.
async function inLibrary(parsed, title, artist) {
  try {
    if (parsed?.kind === 'sp') {
      const { data } = await supabaseAdmin.from('spotify_songs').select('id').eq('spotify_id', parsed.id).limit(1);
      if (data?.length) return true;
    }
    const t = norm(title);
    if (!t) return false;
    const [own, sp] = await Promise.all([
      supabaseAdmin.from('song_playlist').select('title, artist').ilike('title', `%${t.split(' ').slice(0, 4).join('%')}%`).limit(10),
      supabaseAdmin.from('spotify_songs').select('title, artists').ilike('title', `%${t.split(' ').slice(0, 4).join('%')}%`).limit(10),
    ]);
    const a = norm(artist);
    const match = (rowTitle, rowArtist) => norm(rowTitle) === t && (!a || !rowArtist || norm(rowArtist).includes(a) || a.includes(norm(rowArtist)));
    return (own.data || []).some((r) => match(r.title, r.artist)) || (sp.data || []).some((r) => match(r.title, r.artists));
  } catch { return false; }
}

async function askAi(title, artist) {
  const { text } = await groqChat({
    model: GROQ_FAST_MODEL,
    temperature: 0,
    maxTokens: 160,
    responseFormat: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: 'You check songs for a Christian church\'s Sunday worship lineup. Answer only with JSON: '
          + '{"verdict":"worship"|"secular"|"unsure","reason":"one short sentence"}. '
          + '"worship" = written for Christian worship or praise (hymns, gospel, CCM, praise and worship, including Tagalog and Bisaya). '
          + '"secular" = a mainstream pop, rock, rap, R&B or love song not written for worship, anything explicit, or a cover of one. '
          + '"unsure" = you do not know the song well enough. Judge the song, not the uploader. Do not guess.',
      },
      { role: 'user', content: `Title: ${title || '(none)'}\nArtist or channel: ${artist || '(unknown)'}` },
    ],
  });
  const m = text.match(/\{[\s\S]*\}/);
  const j = JSON.parse(m ? m[0] : text);
  const verdict = j.verdict === 'worship' ? 'ok' : j.verdict === 'secular' ? 'no' : 'unsure';
  return { verdict, reason: String(j.reason || '').slice(0, 240) };
}

/**
 * Check one song. `link` is what was pasted (YouTube or Spotify), `title`
 * what was typed (used when there is no link).
 * @returns {Promise<{ key, verdict: 'ok'|'no'|'unsure', reason, title, artist, link, kind, source, okBy }>}
 */
export async function checkSong({ link, title } = {}) {
  const parsed = parseSongLink(link);
  if (link && String(link).trim() && !parsed) {
    return { key: null, verdict: 'unsure', reason: 'That is not a YouTube or Spotify song link. Paste the link from the Share button.', title: title || '', artist: '', link: String(link).trim(), kind: null, source: 'link' };
  }
  if (!parsed && !norm(title)) return { key: null, verdict: 'unsure', reason: 'Paste a YouTube or Spotify link.', title: '', artist: '', link: '', kind: null, source: 'link' };

  const key = keyFor(parsed, title);
  const base = { key, link: parsed?.url || '', kind: parsed?.kind || null };
  const memo = await remembered(key);
  if (memo) return { ...base, verdict: memo.verdict, reason: memo.reason || '', title: memo.title || title || '', artist: memo.artist || '', source: memo.source || 'memory', okBy: memo.ok_by || null, asked: !!memo.asked_by };

  let info = { title: String(title || ''), artist: '' };
  if (parsed) {
    try {
      const d = await describe(parsed);
      if (d.missing) return { ...base, verdict: 'unsure', reason: 'That video or track cannot be found, or it is private. Check the link.', title: title || '', artist: '', source: 'link' };
      info = d;
    } catch {
      // YouTube or Spotify did not answer: judge by the typed title, and do not remember.
      info = { title: String(title || ''), artist: '', offline: true };
    }
  }
  const save = async (verdict, reason, source) => {
    const out = { ...base, verdict, reason, title: info.title || title || '', artist: info.artist || '', source };
    if (!info.offline) await remember({ key, title: out.title.slice(0, 300), artist: out.artist.slice(0, 300), verdict, reason, source });
    return out;
  };

  if (info.explicit || /\bexplicit\b|parental advisory/i.test(info.title)) return save('no', 'Marked explicit.', 'explicit');
  if (await inLibrary(parsed, info.title || title, info.artist)) return save('ok', 'In the church\'s Song Library.', 'library');
  const hint = soundsLikeWorship({ artists: info.artist, title: info.title || title, album: info.album });
  if (hint === 'artist') return save('ok', 'Known worship artist.', 'artist');

  if (!groqConfigured()) {
    return { ...base, verdict: 'unsure', reason: 'The song check is not available right now. A Schedule Plotter or an admin can OK it.', title: info.title || title || '', artist: info.artist || '', source: 'offline' };
  }
  try {
    const ai = await askAi(info.title || title, info.artist);
    // Worship words in the title, and the AI does not know it: lean on the words.
    if (ai.verdict === 'unsure' && hint === 'title') return save('ok', 'Worship words in the title.', 'title');
    return save(ai.verdict, ai.reason || (ai.verdict === 'ok' ? 'A worship song.' : ai.verdict === 'no' ? 'Not written for worship.' : 'The check could not tell.'), 'ai');
  } catch {
    return { ...base, verdict: 'unsure', reason: 'The song check could not run just now. Try again, or ask a Schedule Plotter or an admin to OK it.', title: info.title || title || '', artist: info.artist || '', source: 'offline' };
  }
}

/** Check a list, a few at a time. */
export async function checkSongs(list) {
  const out = new Array(list.length);
  let i = 0;
  const worker = async () => { while (i < list.length) { const n = i++; out[n] = await checkSong(list[n]); } };
  await Promise.all([worker(), worker(), worker()]);
  return out;
}

/** A Schedule Plotter or admin decides an 'unsure' song: 'ok' or 'no'. */
export async function decideSong(key, verdict, byName) {
  const { data, error } = await supabaseAdmin.from('paw_song_checks')
    .update({ verdict, source: 'manual', ok_by: byName, reason: verdict === 'ok' ? `OK'd by ${byName}.` : `Not OK'd by ${byName}.` })
    .eq('key', key).select('*').maybeSingle();
  if (error) {
    if (missingTable(error)) return { error: 'Run supabase/migrations/my_ministry_end_to_end.sql first.' };
    throw error;
  }
  if (!data) return { error: 'That song is not waiting for a check.' };
  return { data };
}

/** A Song Leader asks for an 'unsure' song to be looked at. */
export async function askAboutSong(result, byName) {
  if (!result?.key) return false;
  try {
    const { error } = await supabaseAdmin.from('paw_song_checks').upsert({
      key: result.key, title: (result.title || '').slice(0, 300), artist: (result.artist || '').slice(0, 300),
      verdict: 'unsure', reason: result.reason || 'Waiting for a Schedule Plotter or an admin.', source: result.source || 'ai',
      asked_by: byName, asked_at: new Date().toISOString(),
    }, { onConflict: 'key' });
    return !error;
  } catch { return false; }
}

/** Songs Song Leaders asked about, waiting for an OK. */
export async function songsWaiting() {
  try {
    const { data, error } = await supabaseAdmin.from('paw_song_checks').select('*')
      .eq('verdict', 'unsure').not('asked_by', 'is', null).order('asked_at', { ascending: false }).limit(20);
    return error ? [] : data || [];
  } catch { return []; }
}
