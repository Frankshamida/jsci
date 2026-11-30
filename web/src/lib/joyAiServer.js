// Joy AI on the server. SERVER ONLY: it reads with the service-role client.
//
//   readJoySettings / saveJoySettings   Dashboard > Joy AI's settings
//   joyAsker(actorId)                   the signed-in account asking, or null
//   askJoy({...})                       one answer: the church's documents the
//                                       asker may read, who they are, the
//                                       Super Admin's settings, then the AI -
//                                       and the question counted (no words, no
//                                       names) or, when Joy was unsure, kept
//                                       for an Admin to answer
//   joyTablesMissing(error)             supabase/migrations/joy_ai.sql not run

import { supabaseAdmin } from '@/lib/supabase';
import { cached, cacheInvalidate } from '@/lib/serverCache';
import { getUserRoles } from '@/lib/permissions';
import { describeRoleDetails, lineupParts } from '@/lib/userRoles';
import { churchDate } from '@/lib/ministryApp';
import { groqChat } from '@/lib/groq';
import { knowledgeLinks, knowledgePrompt, searchKnowledge } from '@/lib/joyKnowledge';
import {
  JOY_SETTINGS_KEY, TONES, UNSURE_MARK, audiencesFor, normalizeJoySettings, questionKey, stripUnsure,
} from '@/lib/joyAi';

export const JOY_MIGRATION_NOTE = 'Joy AI needs its database tables: run supabase/migrations/joy_ai.sql in the Supabase SQL editor (it is safe to run twice), then try again.';
export const joyTablesMissing = (error) => {
  const msg = String(error?.message || '');
  return /joy_(unanswered|questions|memories)|audience/.test(msg) && /(does not exist|schema cache|not find|column)/i.test(msg);
};

// ---- Settings ----
const SETTINGS_CACHE = 'joy:settings';
export async function readJoySettings() {
  try {
    return await cached(SETTINGS_CACHE, 30 * 1000, async () => {
      const { data, error } = await supabaseAdmin
        .from('system_settings').select('value').eq('key', JOY_SETTINGS_KEY).maybeSingle();
      return normalizeJoySettings(error ? null : data?.value);
    });
  } catch {
    return normalizeJoySettings(null);
  }
}

export async function saveJoySettings(value, actorId) {
  const settings = normalizeJoySettings(value);
  const { error } = await supabaseAdmin.from('system_settings').upsert({
    key: JOY_SETTINGS_KEY,
    value: settings,
    description: 'Joy AI: what the Super Admin set in Dashboard > Joy AI',
    updated_by: actorId || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'key' });
  if (error) throw error;
  cacheInvalidate(SETTINGS_CACHE);
  return settings;
}

// ---- Who is asking ----
export async function joyAsker(actorId) {
  if (!actorId || !/^[0-9a-f-]{36}$/i.test(String(actorId))) return null;
  const { data } = await supabaseAdmin
    .from('users')
    .select('id, firstname, lastname, role, additional_roles, ministry, sub_role, is_active')
    .eq('id', String(actorId))
    .maybeSingle();
  return data && data.is_active !== false ? data : null;
}

const longDate = (d) => {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(d || '');
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
};
const quiet = async (fn, fallback) => { try { return await fn(); } catch { return fallback; } };

// The notes a person asked Joy to keep, newest first; ones older than the
// Super Admin's limit are forgotten on the way.
export async function memoriesOf(userId, keepDays) {
  const since = new Date(Date.now() - keepDays * 86400000).toISOString();
  await supabaseAdmin.from('joy_memories').delete().eq('user_id', userId).lt('created_at', since);
  const { data, error } = await supabaseAdmin
    .from('joy_memories').select('id, note, created_at').eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return data || [];
}

// What Joy is told about the person asking: their role and where they serve,
// their next Sundays on a lineup, the events they registered for, the church's
// next events, and (when switched on) the notes they asked her to keep.
export async function accountContext(user, settings, { notes = true } = {}) {
  const today = churchDate();
  const name = `${user.firstname || ''} ${user.lastname || ''}`.trim();
  const key = name.toLowerCase();
  const serving = describeRoleDetails(user)
    .map((g) => (g.chips?.length ? `${g.label} (${g.chips.join(', ')})` : g.label))
    .filter(Boolean);

  const [lineups, mine, upcoming, kept] = await Promise.all([
    quiet(async () => {
      const { data } = await supabaseAdmin.from('schedules')
        .select('schedule_date, song_leader, backup_singers, musicians, dancers')
        .gte('schedule_date', today).order('schedule_date', { ascending: true }).limit(10);
      return (data || []).map((s) => {
        const parts = lineupParts({ songLeader: s.song_leader, backupSingers: s.backup_singers, musicians: s.musicians, dancers: s.dancers });
        return parts[key] ? `${longDate(s.schedule_date)} (${parts[key].parts.join(', ')})` : null;
      }).filter(Boolean).slice(0, 3);
    }, []),
    quiet(async () => {
      const { data: regs } = await supabaseAdmin.from('event_registrations')
        .select('event_id, status').eq('user_id', user.id).limit(50);
      const ids = [...new Set((regs || []).filter((r) => !/cancel/i.test(r.status || '')).map((r) => r.event_id))];
      if (!ids.length) return [];
      const { data: evs } = await supabaseAdmin.from('events')
        .select('title, event_date').in('id', ids).gte('event_date', today).order('event_date', { ascending: true }).limit(3);
      return (evs || []).map((e) => `${e.title} (${longDate(e.event_date)})`);
    }, []),
    quiet(async () => {
      const { data } = await supabaseAdmin.from('events')
        .select('title, event_date, location').eq('is_active', true).eq('is_published', true)
        .gte('event_date', today).order('event_date', { ascending: true }).limit(4);
      return (data || []).map((e) => `${e.title}, ${longDate(e.event_date)}${e.location ? `, ${e.location}` : ''}`);
    }, []),
    notes && settings.memNotes ? quiet(() => memoriesOf(user.id, settings.keepDays), []) : [],
  ]);

  const lines = [
    `Name: ${name || 'a member'}`,
    `Role: ${getUserRoles(user).join(', ') || 'Member'}`,
    serving.length ? `Serves in: ${serving.join('; ')}` : null,
    lineups.length ? `Next on a Sunday lineup: ${lineups.join('; ')}` : (serving.length ? 'Next on a Sunday lineup: not on one in the coming weeks' : null),
    mine.length ? `Registered for: ${mine.join('; ')}` : null,
    upcoming.length ? `The church's next events: ${upcoming.join('; ')}` : null,
    kept.length ? `They asked you to remember: ${kept.map((m) => m.note).join('; ')}` : null,
    `Today is ${longDate(today)}.`,
  ].filter(Boolean);
  return lines.join('\n');
}

function behaviourPrompt(settings, place) {
  const tone = TONES.find((t) => t.key === settings.tone) || TONES[0];
  const langs = settings.langs.join(', ');
  return `\n\nHOW TO ANSWER (set by the church): ${tone.prompt} Answer in the language the person writes in when it is one of ${langs}; otherwise in English.${place === 'dashboard' ? ` Keep answers to ${settings.len} sentences or fewer, unless a short list is clearer.` : ''}`;
}

// ---- One answer ----
// messages: the conversation as the AI sees it, system message first.
// place: 'home' | 'dashboard' | 'test'. user: the account asking, or null.
// audiences: override who Joy reads for (the admins' test); else from user.
export async function askJoy({ messages, place = 'home', user = null, page = '', audiences = null, useNotes = true, temperature = 0.6, maxTokens = 700, log = true }) {
  const settings = await readJoySettings();
  const reads = audiences || audiencesFor(user);
  const asked = messages.filter((m) => m.role === 'user');
  const question = asked[asked.length - 1]?.content || '';
  const context = asked[asked.length - 2]?.content || '';

  let sections = [];
  let links = [];
  try {
    sections = await searchKnowledge(question, { context, audiences: reads });
    links = await knowledgeLinks(reads);
  } catch (err) {
    console.warn('[Joy] knowledge lookup skipped:', err.message);
  }
  let extra = knowledgePrompt(sections, links) + behaviourPrompt(settings, place);
  if (user && place === 'dashboard' && settings.memAccount) {
    const about = await quiet(() => accountContext(user, settings, { notes: useNotes }), '');
    if (about) extra += `\n\nTHE PERSON ASKING (from their own account, so you can answer about them; never share it with anyone else):\n${about}`;
  }
  extra += `\n\nWHEN YOU DO NOT KNOW: if neither what you were given here nor what you know about this church answers the question, say so kindly in one sentence and suggest asking the church office, then end your reply with ${UNSURE_MARK}. Never add ${UNSURE_MARK} to a greeting or to an answer you could give.`;

  const sys = messages.findIndex((m) => m.role === 'system');
  const sent = messages.map((m, i) => (i === sys ? { ...m, content: m.content + extra } : m));
  if (sys < 0) sent.unshift({ role: 'system', content: extra.trim() });

  const { text: raw, model } = await groqChat({ messages: sent, temperature, maxTokens });
  const { text, unsure } = stripUnsure(raw);
  const used = sections.map((s) => ({ docId: s.docId, title: s.title, idx: s.idx, audience: s.audience }));
  if (log && place !== 'test') await logQuestion({ place, question, used, unsure, page });
  return { text, model, unsure, used };
}

// Counted with no words and no names; kept, without a name, when Joy was unsure.
async function logQuestion({ place, question, used, unsure, page }) {
  try {
    await supabaseAdmin.from('joy_questions').insert({
      place: place === 'dashboard' ? 'dashboard' : 'home',
      doc_ids: [...new Set(used.map((u) => u.docId))],
      unsure,
    });
    const q = String(question || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const key = questionKey(q);
    if (!unsure || key.length < 4) return;
    const where = place === 'dashboard' ? String(page || 'Dashboard').slice(0, 40) : 'Homepage';
    const { data: had } = await supabaseAdmin.from('joy_unanswered').select('id, asked_count, status').eq('question_key', key).maybeSingle();
    if (had) {
      await supabaseAdmin.from('joy_unanswered').update({
        asked_count: (had.asked_count || 0) + 1,
        last_asked_at: new Date().toISOString(),
        place: where,
        // An answer that did not help: back on the list. Ignored stays ignored.
        ...(had.status === 'answered' ? { status: 'open' } : {}),
      }).eq('id', had.id);
    } else {
      await supabaseAdmin.from('joy_unanswered').insert({ question: q, question_key: key, place: where });
    }
  } catch { /* before joy_ai.sql: nothing is counted, Joy still answers */ }
}
