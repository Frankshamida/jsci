import { NextResponse } from 'next/server';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { groqChat, groqConfigured } from '@/lib/groq';
import { cached } from '@/lib/serverCache';
import { BIBLE_BOOKS, chapterLabel, parseReference, versionOf } from '@/lib/bible';
import { STUDY_EDITION, exactChapter, exactPassage, readJson, requireReader } from '@/lib/bibleServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/bible/study - Joy, beside the Bible Reader
//   POST { actorId, kind, book, chapter, version, lang: 'en'|'tl'|'ceb', ... }
//   kind 'explain' + level 'simple'|'standard'|'deep'
//        -> { summary, points: [{ text, from, to }], facts: [{ label, value }],
//             words: [{ word, original, meaning, verse }], xrefs: [{ ref, why, text }] }
//   kind 'verse'   + verses: [16]           -> { explanation }
//   kind 'reflect'                          -> { think, live, pray, group: [..], memo: { ref, text } }
//   kind 'ask'     + question, history      -> { answer, verses: [..] }
//   kind 'topic'   + topic: 'worry'         -> { title, refs: [{ ref, why, text }] }
//
// Joy always reads the chapter from an EXACT edition (the member's own when it
// is one, otherwise the Berean Standard Bible), so she explains the real text.
// Every verse she points to elsewhere is fetched exactly too, never written by
// her. Explanations are kept a week per chapter, level and language.
// ============================================================

const WEEK = 7 * 24 * 60 * 60 * 1000;
const LANGS = { en: 'English', tl: 'Tagalog (Filipino)', ceb: 'Cebuano (Bisaya)' };
const LEVELS = {
  simple: 'for a new believer or a child of about ten: short sentences and everyday words',
  standard: 'for an adult church member: clear, warm and practical',
  deep: 'for a Bible study leader: include historical, literary and original-language detail',
};
const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (v) => (Number.isInteger(Number(v)) ? Number(v) : null);

const system = (lang) => ({
  role: 'system',
  content: [
    'You are Joy, the Bible study helper in a church\'s SanctuaryHub app. You help church members understand and live out the Bible.',
    '- Explain the Bible faithfully, warmly and simply, from a mainstream evangelical Christian view. Do not take sides between denominations.',
    '- Base what you say on the chapter text you are given and refer to verses by number. Never invent verses and never quote long passages.',
    '- If you are not sure about something, say so plainly.',
    '- If someone mentions a crisis (self-harm, abuse, deep grief), gently encourage them to talk to a pastor today.',
    `- Write every text value in ${LANGS[lang]}. Keep Bible book names in English.`,
    '- Reply with JSON only, in exactly the shape asked for.',
  ].join('\n'),
});

async function askModel(messages, maxTokens) {
  const { text } = await groqChat({ messages, temperature: 0.4, maxTokens, responseFormat: { type: 'json_object' } });
  const json = readJson(text);
  if (!json || typeof json !== 'object') throw new Error('Joy could not answer just now. Please try again.');
  return json;
}

// Real verses only: a reference that parses, with text that could be fetched.
async function withText(refs, edition, max) {
  const picked = (Array.isArray(refs) ? refs : [])
    .map((r) => ({ ref: str(r?.ref, 40), why: str(r?.why, 200) }))
    .filter((r) => parseReference(r.ref)?.verse)
    .slice(0, max);
  const texts = await Promise.all(picked.map((r) => exactPassage(r.ref, edition)));
  return picked.map((r, i) => ({ ...r, text: texts[i] })).filter((r) => r.text);
}

export async function POST(request) {
  try {
    if (!groqConfigured()) return bad('Joy is not set up on this server yet (GROQ_API_KEY is missing).', 503);
    const body = await request.json().catch(() => null);
    const who = await requireReader(body?.actorId);
    if (who.error) return bad(who.error, who.status);

    const kind = String(body?.kind || '');
    if (!['explain', 'verse', 'reflect', 'ask', 'topic'].includes(kind)) return bad('Unknown request.');
    const lang = LANGS[body?.lang] ? body.lang : 'en';
    const version = versionOf(body?.version);
    const edition = version.source === 'api' ? version.api : STUDY_EDITION;

    const mine = await limit(`bible:study:${who.user.id}`, 20, 60 * 1000);
    if (!mine.allowed) return tooManyRequests(mine.retryAfterSec, 'Joy needs a short breather. Please try again in a moment.');
    const all = await limit('ai:chat:global', Number(process.env.AI_CHAT_GLOBAL_PER_MIN) || 30, 60 * 1000, { shared: true });
    if (!all.allowed) return tooManyRequests(all.retryAfterSec, 'Joy is helping a lot of people right now. Please try again in a minute.');

    // Verses about a topic or a feeling: the whole Bible, no chapter needed.
    if (kind === 'topic') {
      const topic = str(body.topic, 80);
      if (!topic) return bad('What would you like verses about?');
      const ai = await cached(`bible:study:topic:${lang}:${topic.toLowerCase()}`, WEEK, () => askModel([
        system(lang),
        { role: 'user', content: `Find Bible verses for someone looking for: "${topic}".\nJSON shape: {"title":"a short heading such as Verses about God's love","refs":[{"ref":"Book chapter:verse","why":"one short line on why it helps"}]}\nGive 4 or 5 well-known verses that really exist. Use English book names.` },
      ], 700));
      const refs = await withText(ai.refs, edition, 5);
      return NextResponse.json({ success: true, title: str(ai.title, 120) || topic, refs, edition: version.source === 'api' ? version.label : 'BSB' });
    }

    const hit = BIBLE_BOOKS.find(([b]) => b === body?.book);
    const chapter = int(body?.chapter);
    if (!hit || !chapter || chapter < 1 || chapter > hit[1]) return bad('That chapter does not exist.');
    const book = hit[0];
    const label = chapterLabel(book, chapter);
    const verses = await exactChapter(book, chapter, edition);
    const count = verses[verses.length - 1].v;
    const byNum = new Map(verses.map((x) => [x.v, x.t]));
    const context = { role: 'user', content: `${label} (${version.source === 'api' ? version.name : 'Berean Standard Bible'}):\n${verses.map((x) => `${x.v} ${x.t}`).join('\n').slice(0, 14000)}` };
    const inChapter = (n) => (Number.isInteger(n) && n >= 1 && n <= count ? n : null);

    if (kind === 'explain') {
      const level = LEVELS[body.level] ? body.level : 'standard';
      const ai = await cached(`bible:study:explain:${book}:${chapter}:${level}:${lang}`, WEEK, () => askModel([
        system(lang),
        context,
        { role: 'user', content: `Explain ${label} ${LEVELS[level]}.\nJSON shape: {"summary":"one paragraph of 3 to 5 sentences","points":[{"text":"a key point in one short sentence","from":3,"to":8}],"facts":[{"label":"Written by","value":"..."},{"label":"When","value":"..."},{"label":"Setting","value":"..."},{"label":"Key people","value":"..."}],"words":[{"word":"a word or phrase from the chapter","original":"the Hebrew or Greek word, with the language","meaning":"what it means, in one sentence","verse":3}],"xrefs":[{"ref":"Book chapter:verse","why":"how it connects, in one short sentence"}]}\nGive 3 to 5 points, exactly 4 facts, 2 or 3 words and 3 or 4 cross-references from elsewhere in the Bible.` },
      ], 1800));
      const points = (Array.isArray(ai.points) ? ai.points : []).slice(0, 5).map((p) => {
        const from = inChapter(int(p?.from)) || 1;
        return { text: str(p?.text, 240), from, to: Math.max(from, inChapter(int(p?.to)) || from) };
      }).filter((p) => p.text);
      const facts = (Array.isArray(ai.facts) ? ai.facts : []).slice(0, 4)
        .map((f) => ({ label: str(f?.label, 40), value: str(f?.value, 140) })).filter((f) => f.label && f.value);
      const words = (Array.isArray(ai.words) ? ai.words : []).slice(0, 3)
        .map((w) => ({ word: str(w?.word, 60), original: str(w?.original, 80), meaning: str(w?.meaning, 240), verse: inChapter(int(w?.verse)) }))
        .filter((w) => w.word && w.meaning);
      const xrefs = await withText((ai.xrefs || []).filter((r) => {
        const p = parseReference(r?.ref);
        return p && !(p.book === book && p.chapter === chapter);
      }), edition, 4);
      return NextResponse.json({ success: true, summary: str(ai.summary, 1600), points, facts, words, xrefs });
    }

    if (kind === 'verse') {
      const nums = [...new Set((Array.isArray(body.verses) ? body.verses : []).map(int).map(inChapter).filter(Boolean))].sort((a, b) => a - b).slice(0, 12);
      if (!nums.length) return bad('Choose a verse first.');
      const picked = nums.map((n) => `${n} ${byNum.get(n) || ''}`).join('\n');
      const ai = await cached(`bible:study:verse:${book}:${chapter}:${nums.join(',')}:${lang}`, WEEK, () => askModel([
        system(lang),
        context,
        { role: 'user', content: `The reader chose these verses of ${label}:\n${picked}\nExplain them in 2 to 4 sentences: what they mean in this chapter and why they matter.\nJSON shape: {"explanation":"..."}` },
      ], 600));
      return NextResponse.json({ success: true, explanation: str(ai.explanation, 1200) });
    }

    if (kind === 'reflect') {
      const ai = await cached(`bible:study:reflect:${book}:${chapter}:${lang}`, WEEK, () => askModel([
        system(lang),
        context,
        { role: 'user', content: `Help a church member reflect on ${label}.\nJSON shape: {"think":"a reflection question tied to one verse, 1 or 2 sentences","live":"one practical step for this week, 1 or 2 sentences","pray":"a short prayer of 2 or 3 sentences","group":["three questions for a small group"],"memoryVerse":16}\nmemoryVerse is the number of the verse in this chapter most worth memorising.` },
      ], 900));
      const mv = inChapter(int(ai.memoryVerse)) || 1;
      return NextResponse.json({
        success: true,
        think: str(ai.think, 400),
        live: str(ai.live, 400),
        pray: str(ai.pray, 600),
        group: (Array.isArray(ai.group) ? ai.group : []).slice(0, 3).map((g) => str(g, 240)).filter(Boolean),
        memo: { ref: `${label}:${mv}`, verse: mv, text: byNum.get(mv) || '', edition: version.source === 'api' ? version.label : 'BSB' },
      });
    }

    // kind === 'ask'
    const question = str(body.question, 500);
    if (!question) return bad('What would you like to ask?');
    const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
      .map((m) => ({ role: m.role, content: str(m.content, 1000) }))
      .filter((m) => m.content);
    const ai = await askModel([
      system(lang),
      context,
      { role: 'assistant', content: '{"answer":"I have read the chapter. What would you like to know?","verses":[]}' },
      ...history,
      { role: 'user', content: `${question}\nAnswer in 2 to 5 sentences.\nJSON shape: {"answer":"...","verses":[the numbers of the verses in ${label} you relied on]}` },
    ], 700);
    const used = [...new Set((Array.isArray(ai.verses) ? ai.verses : []).map(int).map(inChapter).filter(Boolean))].slice(0, 6);
    return NextResponse.json({ success: true, answer: str(ai.answer, 1600), verses: used });
  } catch (error) {
    return bad(error.message || 'Joy could not answer just now.', 502);
  }
}
