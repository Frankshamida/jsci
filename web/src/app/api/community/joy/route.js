import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { groqChat, groqConfigured, GROQ_FAST_MODEL } from '@/lib/groq';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { versionOf } from '@/lib/bible';
import { exactPassage, readJson } from '@/lib/bibleServer';
import { typeInfo } from '@/lib/hub';
import { viewerOf } from '@/lib/hubServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/community/joy - Joy's help in the Community Hub
//   POST { actorId, task, ... } -> { success, ... }
//   write    { mode: draft|warm|short|verse, type, text }  -> { text }
//   wishes   { celebrantId }                                -> { wishes: [3] }
//   thanks   { wishCount }                                  -> { text }
//   pray     { postId }                                     -> { prayer }
//   summary  { postId }                                     -> { summary }
// Joy suggests and summarises. She never posts, comments, reacts or removes
// anything for anyone: every draft goes back to the person to edit. She only
// sees what the person could already see.
// ============================================================

const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const JOY = [
  'You are Joy, the friendly helper in the Community Hub of Joyful Sound Church International, a church in Cebu, Philippines.',
  'The hub is the church family\'s own news feed. You only suggest words; the person edits and posts them themselves.',
  'Write plainly and warmly, like a real church member: never preachy, salesy or over the top. No hashtags.',
  'Use the language the person writes in (English, Tagalog or Cebuano); with nothing to go on, use English.',
  'Never invent names, dates, places or facts that were not given to you.',
].join(' ');

const ask = (system, user, { maxTokens = 300, temperature = 0.7, json = false } = {}) => groqChat({
  model: GROQ_FAST_MODEL,
  messages: [{ role: 'system', content: `${JOY}\n\n${system}` }, { role: 'user', content: user }],
  maxTokens,
  temperature,
  ...(json ? { responseFormat: { type: 'json_object' } } : {}),
}).then((r) => String(r.text || '').trim());

const clean = (t) => String(t || '').trim().replace(/^["“]|["”]$/g, '').trim();

// A verse chosen by Joy, but its words fetched word for word (KJV), so Joy
// can never misquote Scripture.
async function fittingVerse(text) {
  const raw = await ask('Pick ONE Bible verse that fits this post. Reply as JSON: {"ref": "Book chapter:verse"}. A single verse, a well-known one.', text || 'A post to the church family.', { json: true, temperature: 0.4, maxTokens: 60 });
  const ref = readJson(raw)?.ref;
  const words = ref ? await exactPassage(ref, versionOf('KJV').api) : '';
  if (words) return { ref, text: words };
  return { ref: 'Philippians 4:6', text: 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.' };
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const viewer = await viewerOf(body.actorId);
    if (!viewer) return reply({ success: false, message: 'Please sign in again.' }, 401);
    if (!groqConfigured()) return reply({ success: false, message: 'Joy is not set up on this server.' }, 503);
    const mine = await limit(`hub-joy:${viewer.id}`, 40, 60 * 60 * 1000);
    if (!mine.allowed) return tooManyRequests(mine.retryAfterSec, 'Joy needs a short rest. Please try again in a few minutes.');
    const all = await limit('ai:chat:global', Number(process.env.AI_CHAT_GLOBAL_PER_MIN) || 30, 60 * 1000, { shared: true });
    if (!all.allowed) return tooManyRequests(all.retryAfterSec, 'Joy is very busy right now. Please try again in a minute.');

    const { task } = body;

    if (task === 'write') {
      const text = String(body.text || '').slice(0, 2000);
      const label = typeInfo(body.type).label.toLowerCase();
      if (body.mode === 'verse') {
        const v = await fittingVerse(text);
        return reply({ success: true, text: `${text}\n\n“${v.text}” (${v.ref})`.trim() });
      }
      const how = {
        draft: `Write a short ${label} (2 or 3 sentences) for the person to start from, in the first person.${text ? ' Build it from their notes.' : ''}`,
        warm: 'Make this post warmer and kinder. Keep its meaning, its facts and about the same length.',
        short: 'Make this post about half as long, keeping what matters most.',
      }[body.mode];
      if (!how) return reply({ success: false, message: 'Unknown request' }, 400);
      const out = await ask(`${how} Reply with only the post itself.`, text || `(no notes) A ${label}.`, { maxTokens: 260 });
      return reply({ success: true, text: clean(out) });
    }

    if (task === 'wishes') {
      const { data: c } = await supabase.from('users').select('firstname, lastname, ministry').eq('id', String(body.celebrantId || '')).maybeSingle();
      if (!c) return reply({ success: false, message: 'Celebrant not found' }, 404);
      const raw = await ask(
        'Write three short, warm birthday wishes (each under 25 words, each with one emoji) that a church member could send. Vary them; one may be in Tagalog. If their ministry is given, thank them for it in one of them. Reply as JSON: {"wishes": ["...", "...", "..."]}.',
        `Name: ${c.firstname}. Ministry: ${c.ministry || 'not given'}.`,
        { json: true, maxTokens: 300 },
      );
      const wishes = (readJson(raw)?.wishes || []).map(clean).filter(Boolean).slice(0, 3);
      if (!wishes.length) return reply({ success: false, message: 'Joy could not think of a wish just now.' }, 502);
      return reply({ success: true, wishes });
    }

    if (task === 'thanks') {
      const n = Math.max(0, Number(body.wishCount) || 0);
      const out = await ask('Write a short thank-you post (2 or 3 sentences, first person) from a church member to the church family for their birthday wishes today. Reply with only the post.', `They received ${n} wishes.`, { maxTokens: 200 });
      return reply({ success: true, text: clean(out) });
    }

    if (task === 'pray' || task === 'summary') {
      const { data: post } = await supabase.from('community_posts').select('*').eq('id', String(body.postId || '')).maybeSingle();
      if (!post || post.is_active === false) return reply({ success: false, message: 'Post not found' }, 404);

      if (task === 'pray') {
        if ((post.post_type || 'post') !== 'prayer') return reply({ success: false, message: 'Not a prayer request' }, 400);
        const who = post.is_anonymous ? 'a church member (do not name them)' : post.author_name;
        const out = await ask(
          'Write a short prayer (3 or 4 sentences) that a church member can pray for this request. Speak to God, name the need simply, and end with "In Jesus\' name, amen." Reply with only the prayer.',
          `Request from ${who}: ${String(post.content || '').slice(0, 1500)}`,
          { maxTokens: 220 },
        );
        return reply({ success: true, prayer: clean(out) });
      }

      // summary: one line over a long thread, kept until it grows again
      const { data: comments } = await supabase.from('post_comments').select('author_name, content, created_at').eq('post_id', post.id).order('created_at', { ascending: true }).limit(80);
      const n = (comments || []).length;
      if (n < 6) return reply({ success: true, summary: null });
      if (post.joy_summary && post.joy_summary_count === n) return reply({ success: true, summary: post.joy_summary });
      const out = await ask(
        `Summarise these ${n} comments in ONE sentence of at most 30 words: what they are mostly about, and any question that is still unanswered. Start with "${n} comments:". Reply with only that sentence.`,
        `Post: ${String(post.content || '').slice(0, 600)}\n\nComments:\n${comments.map((c) => `- ${c.author_name}: ${String(c.content).slice(0, 300)}`).join('\n')}`,
        { maxTokens: 120, temperature: 0.3 },
      );
      const summary = clean(out);
      try { await supabase.from('community_posts').update({ joy_summary: summary, joy_summary_count: n }).eq('id', post.id); } catch { /* not migrated: not kept */ }
      return reply({ success: true, summary });
    }

    return reply({ success: false, message: 'Unknown request' }, 400);
  } catch (e) {
    console.error('[community/joy]', e?.message);
    return reply({ success: false, message: 'Joy could not help just now. Please try again.' }, 500);
  }
}
