import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/actor';
import { groqChat, groqConfigured } from '@/lib/groq';
import { limit } from '@/lib/rateLimiter';
import { EVENT_KINDS, EVENT_GROUPS } from '@/lib/eventJoy';

export const dynamic = 'force-dynamic';

// Joy in Create Event (components/events/EventEditorParts). Admins only.
//
//   POST { actorId, mode: 'draft', text, today, venues }
//        -> { idea: {...}, titles: [], description }   read from one line
//   POST { actorId, mode: 'rewrite', style, text, facts }
//        -> { description }                            write / warmer / shorter / tagalog
//
// The AI only reads and writes words. Everything it returns is checked here
// (dates, numbers, the kind of event) and the form's own rules check it again
// before anything is saved. It never sees or returns payment accounts.

const KINDS = [...EVENT_KINDS.map((k) => k.key), 'fellowship'];
const GROUPS = EVENT_GROUPS.map((g) => g.key);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const fail = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status });

function parseJson(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

const DRAFT_SYSTEM = `You help a church admin in the Philippines fill in an event form. Read their one-line description and answer with JSON only, in exactly this shape:
{"kind":"camp|outreach|worship|conference|couples|prayer|christmas|fellowship","group":"youth|kids|women|youngadults|null","start_date":"YYYY-MM-DD or null","end_date":"YYYY-MM-DD or null","start_time":"HH:MM 24-hour or null","end_time":"HH:MM or null","venue":"string or null","city":"string or null","province":"string or null","capacity":"whole number or null","fee":"whole number in pesos, 0 if free, null if not said","ages":"like 13–19, or null","accommodation_fee":"whole number or null","members_only":true or false,"titles":["three short event names"],"description":"the event description"}
Rules:
- Only use facts the admin gave. Never invent a speaker, a price, a time or a place. Leave unknown fields null.
- A date without a year is the next one on or after today.
- titles: three different names, each under 60 characters, in the style "Youth Camp 2026: Rooted".
- description: 60 to 110 words, warm and plain, in the language the admin wrote in. Say what it is, who it is for, and what to bring when that is obvious (a camp: Bible, water bottle, clothes for games). No emojis, no hashtags, no prices unless given.`;

const STYLE = {
  write: 'Write a warm, plain event description of 60 to 110 words from these facts. Say what it is, who it is for, when and where, and what to bring when that is obvious.',
  warmer: 'Rewrite this event description to sound warmer and more inviting, keeping every fact and about the same length.',
  shorter: 'Rewrite this event description in two or three short sentences, keeping the facts people need most: what, when, where.',
  tagalog: 'Keep this event description as it is and add one natural, warm Tagalog sentence at the end inviting everyone to come.',
};

export async function POST(request) {
  const body = (await request.json().catch(() => null)) || {};
  // Whoever can create events: the Admins and the Pastors (api/events).
  const who = await requireRole(body.actorId, ['Admin', 'Pastor']);
  if (who.error) return fail(who.error, who.status);
  if (!groqConfigured()) return fail('The AI is not set up on this server.', 503, { ai: false });
  const day = await limit(`joy:events:${who.user.id}`, 60, 60 * 60 * 1000, { shared: true });
  if (!day.allowed) return fail('Joy has drafted a lot this hour. Please try again in a little while.', 429);

  try {
    if (body.mode === 'rewrite') {
      const style = STYLE[body.style] ? body.style : 'write';
      const facts = body.facts && typeof body.facts === 'object' ? body.facts : {};
      const factLines = Object.entries(facts).slice(0, 12).map(([k, v]) => `${clip(k, 30)}: ${clip(v, 200)}`).join('\n');
      const { text } = await groqChat({
        messages: [
          { role: 'system', content: 'You write event descriptions for a church in the Philippines. Answer with JSON only: {"description":"..."}. Only use the facts given. No emojis, no hashtags.' },
          { role: 'user', content: `${STYLE[style]}\n\nFacts:\n${factLines || '(none)'}\n\nCurrent description:\n${clip(body.text, 2000) || '(empty)'}` },
        ],
        temperature: 0.6, maxTokens: 500, responseFormat: { type: 'json_object' },
      });
      const out = parseJson(text);
      const description = clip(out?.description, 2000);
      if (description.length < 20) return fail('Joy could not write that just now. Try again.', 502);
      return NextResponse.json({ success: true, data: { description } });
    }

    const line = clip(body.text, 600);
    if (line.length < 8) return fail('Tell Joy a little more: what it is, when and where.');
    const today = DAY.test(body.today || '') ? body.today : new Date().toISOString().slice(0, 10);
    const venues = (Array.isArray(body.venues) ? body.venues : []).slice(0, 6).map((v) => clip(v, 80)).filter(Boolean);
    const { text } = await groqChat({
      messages: [
        { role: 'system', content: DRAFT_SYSTEM },
        { role: 'user', content: `Today is ${today}.${venues.length ? ` Venues this church has used: ${venues.join('; ')}.` : ''}\n\nThe admin wrote: ${line}` },
      ],
      temperature: 0.4, maxTokens: 900, responseFormat: { type: 'json_object' },
    });
    const x = parseJson(text);
    if (!x) return fail('Joy could not read that just now.', 502);
    const sd = DAY.test(x.start_date || '') ? x.start_date : null;
    // An end only counts with a start it comes after.
    const ed = sd && DAY.test(x.end_date || '') && x.end_date >= sd ? x.end_date : null;
    const idea = {
      kind: KINDS.includes(x.kind) ? x.kind : null,
      group: GROUPS.includes(x.group) ? x.group : null,
      startDate: sd, endDate: ed || sd,
      startTime: TIME.test(x.start_time || '') ? x.start_time : null,
      endTime: TIME.test(x.end_time || '') ? x.end_time : null,
      venue: clip(x.venue, 120) || null, city: clip(x.city, 80) || null, province: clip(x.province, 80) || null,
      capacity: int(x.capacity, 1, 10000), fee: int(x.fee, 0, 100000),
      ages: /^\d{1,2}\s*[–-]\s*\d{1,2}$/.test(String(x.ages || '').trim()) ? String(x.ages).replace(/\s*-\s*/, '–').trim() : null,
      accommodationFee: int(x.accommodation_fee, 1, 100000), membersOnly: x.members_only === true,
    };
    const titles = (Array.isArray(x.titles) ? x.titles : []).map((t) => clip(t, 80)).filter((t) => t.length >= 5).slice(0, 3);
    const description = clip(x.description, 2000);
    return NextResponse.json({ success: true, data: { idea, titles, description: description.length >= 20 ? description : '' } });
  } catch (error) {
    return fail(error.message || 'Joy could not answer just now.', 502);
  }
}
