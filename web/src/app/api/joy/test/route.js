import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/actor';
import { groqConfigured } from '@/lib/groq';
import { searchKnowledge } from '@/lib/joyKnowledge';
import { askJoy } from '@/lib/joyAiServer';

export const dynamic = 'force-dynamic';

// POST { actorId, question, as } - Dashboard > Joy AI > Overview > Test Joy,
// for an Admin or the Super Admin. Joy answers the way she would for `as`
// ('visitor' | 'member' | 'leader'), from only the documents that person may
// read, and says which sections she read - and which ones matched but were
// held back because they are not for that person. Nothing is counted.
const AS = {
  visitor: { audiences: ['everyone'], who: 'a visitor on the church website (not signed in)' },
  member: { audiences: ['everyone', 'members'], who: 'a signed-in church member' },
  leader: { audiences: ['everyone', 'members', 'leaders'], who: 'a signed-in Ministry Member or leader' },
};

export async function POST(request) {
  const body = (await request.json().catch(() => null)) || {};
  const who = await requireRole(body.actorId, ['Admin']);
  if (who.error) return NextResponse.json({ success: false, message: who.error }, { status: who.status });
  const question = String(body.question || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  if (question.length < 3) return NextResponse.json({ success: false, message: 'Type a question to test.' }, { status: 400 });
  if (!groqConfigured()) return NextResponse.json({ success: false, message: 'The AI is not set up on this server yet (GROQ_API_KEY).' }, { status: 503 });
  const as = AS[body.as] ? body.as : 'leader';
  try {
    const { audiences } = AS[as];
    const out = await askJoy({
      messages: [
        { role: 'system', content: `You are Joy, the warm, brief assistant of the church on SanctuaryHub. You are answering ${AS[as].who}. Answer in 2 to 4 short sentences. Never ask for passwords or payment details.` },
        { role: 'user', content: question },
      ],
      place: 'test',
      audiences,
      maxTokens: 500,
      log: false,
    });
    // What matched for anyone, but is not for this person.
    const all = await searchKnowledge(question, {}).catch(() => []);
    const seen = new Set(out.used.map((u) => u.docId));
    const held = [...new Map(all.filter((s) => !audiences.includes(s.audience || 'everyone') && !seen.has(s.docId))
      .map((s) => [s.docId, { title: s.title, audience: s.audience }])).values()];
    return NextResponse.json({ success: true, data: { answer: out.text, unsure: out.unsure, used: out.used, held } });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 502 });
  }
}
