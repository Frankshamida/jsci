import { NextResponse } from 'next/server';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { groqChat, groqConfigured } from '@/lib/groq';
import { askJoy, joyAsker, readJoySettings } from '@/lib/joyAiServer';

export const dynamic = 'force-dynamic';

// The browser's way to the AI.
//
// WHY IT EXISTS: the chatbot, the daily verse and the Bible reader used to call
// Groq straight from the page, with the key in an Authorization header built in
// the browser. That key was in the public site's own JavaScript, readable by
// anyone who opened the dev tools, and spendable by anyone who copied it. The
// key now stays on the server and the page asks this route instead.
//
// The response keeps Groq's own shape - { choices: [{ message: { content } }] }
// - so the pages that already read `data.choices[0].message.content` did not
// have to learn a new one.

// A reply is a few paragraphs, not a book. Capped here as well as at each call
// site, because the cap at the call site is now something a browser can edit.
const MAX_TOKENS_CEILING = 4000;
const MAX_MESSAGES = 24;
const MAX_CHARS = 24000;

// Groq's free tier allows roughly 30 requests a minute per model.
const AI_CHAT_GLOBAL_PER_MIN = Number(process.env.AI_CHAT_GLOBAL_PER_MIN) || 30;

const ROLES = new Set(['system', 'user', 'assistant']);

export async function POST(request) {
  try {
    if (!groqConfigured()) {
      return NextResponse.json({
        success: false,
        message: 'The AI assistant is not set up on this server yet. Please add GROQ_API_KEY to the environment.',
      }, { status: 503 });
    }

    // Whole-site ceiling, whoever is asking. The home page chat needs no login,
    // so without this a single script could spend the day's Groq quota.
    const global = await limit('ai:chat:global', AI_CHAT_GLOBAL_PER_MIN, 60 * 1000, { shared: true });
    if (!global.allowed) {
      return tooManyRequests(global.retryAfterSec, 'The assistant is very busy right now. Please try again in a minute.');
    }

    const body = await request.json().catch(() => null);
    const raw = Array.isArray(body?.messages) ? body.messages : [];

    // Only the last few turns, and only the three roles the API knows. Anything
    // else arriving from a browser is dropped rather than forwarded.
    const messages = raw
      .filter((m) => m && ROLES.has(m.role) && typeof m.content === 'string' && m.content.trim())
      .slice(-MAX_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));

    if (messages.length === 0) {
      return NextResponse.json({ success: false, message: 'Nothing to ask.' }, { status: 400 });
    }

    const temperature = Math.min(2, Math.max(0, Number(body?.temperature ?? 0.7) || 0));
    const maxTokens = Math.min(MAX_TOKENS_CEILING, Math.max(1, Number(body?.max_tokens ?? body?.maxTokens ?? 800) || 800));

    // Joy (the homepage and the dashboard) asks for the church's own
    // documents: lib/joyAiServer finds the sections the asker may read, tells
    // her who is asking (in the dashboard), applies Dashboard > Joy AI's
    // settings, and counts the question - or keeps it, without a name, when
    // she was unsure. The documents themselves never reach the browser.
    if (body?.knowledge === true) {
      const place = body.place === 'dashboard' ? 'dashboard' : 'home';
      const settings = await readJoySettings();
      if (place === 'home' ? !settings.home : !settings.dash) {
        return NextResponse.json({ success: false, off: true, message: 'Joy is resting for now. Please contact the church office.' }, { status: 403 });
      }
      const user = place === 'dashboard' ? await joyAsker(body.actorId) : null;
      if (place === 'dashboard' && !user) {
        return NextResponse.json({ success: false, message: 'Please sign in again.' }, { status: 401 });
      }
      // A person's day: by account in the dashboard, by address on the homepage.
      const who = user ? `u:${user.id}` : `ip:${clientIp(request)}`;
      const day = await limit(`joy:day:${who}`, user ? settings.perDay : settings.perDay * 3, 24 * 60 * 60 * 1000, { shared: true });
      if (!day.allowed) {
        return tooManyRequests(day.retryAfterSec, 'That’s all the questions I can take from you today. Please come back tomorrow, or ask the church office.');
      }
      const out = await askJoy({
        messages, place, user, page: String(body.page || '').slice(0, 40), useNotes: body.useNotes !== false, temperature, maxTokens,
      });
      return NextResponse.json({
        success: true,
        model: out.model,
        unsure: out.unsure,
        choices: [{ message: { role: 'assistant', content: out.text } }],
      });
    }

    const { text, model } = await groqChat({ messages, temperature, maxTokens });

    return NextResponse.json({
      success: true,
      model,
      // Groq's shape, kept on purpose - see the note above.
      choices: [{ message: { role: 'assistant', content: text } }],
    });
  } catch (error) {
    // Said out loud rather than returned as an empty answer. A model that has
    // been retired looks exactly like an assistant that cannot understand you,
    // and that is how this went unnoticed for as long as it did.
    console.error('[AI chat]', error.message);
    return NextResponse.json({ success: false, message: error.message }, { status: 502 });
  }
}
