// Bible Reader, server side: the text of a chapter, and who may ask.
// SERVER ONLY (uses the service-role client and the Groq key).
//
// Two kinds of text, never confused:
//   exact - the public-domain editions (KJV, BSB, WEB, Tagalog), fetched from
//           bible-api.com. Scripture never changes, so each chapter is kept
//           for a month by Next's fetch cache and by this process.
//   ai    - NIV, NKJV, AMP, CEV, Cebuano, written out by the AI because there is
//           no licensed source for them yet. The reader labels these as
//           possibly not word-for-word.

import { supabaseAdmin } from '@/lib/supabase';
import { groqChat } from '@/lib/groq';
import { cached } from '@/lib/serverCache';
import { chapterLabel, parseReference, usfmOf, versionOf } from '@/lib/bible';

const MONTH = 30 * 24 * 60 * 60 * 1000;
const WEEK = 7 * 24 * 60 * 60 * 1000;
const API = 'https://bible-api.com';
// The edition Joy reads when the member's own version is not an exact one.
export const STUDY_EDITION = 'bsb';

const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();

// The Manila calendar day, which is the church's day.
export const manilaToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

// Any signed-in, active account may read and keep marks. { user } or { error, status }
export async function requireReader(actorId) {
  if (!actorId) return { error: 'Please sign in first.', status: 401 };
  const { data: user, error } = await supabaseAdmin
    .from('users')
    .select('id, firstname, lastname, is_active')
    .eq('id', String(actorId))
    .maybeSingle();
  if (error || !user || user.is_active === false) return { error: 'Please sign in again.', status: 401 };
  return { user };
}

async function fetchJson(path) {
  const res = await fetch(`${API}/${path}`, { next: { revalidate: MONTH / 1000 } });
  if (res.status === 404) return null;
  if (res.status === 429) throw new Error('The Bible text service is busy. Please try again in a moment.');
  if (!res.ok) throw new Error('The Bible text could not be loaded. Please try again.');
  return res.json();
}

// One chapter, exactly as printed: [{ v, t }]
export function exactChapter(book, chapter, apiId) {
  return cached(`bible:exact:${apiId}:${book}:${chapter}`, MONTH, async () => {
    const code = usfmOf(book);
    if (!code) throw new Error('That book was not found.');
    const data = await fetchJson(`${encodeURIComponent(`${code} ${chapter}`)}?translation=${apiId}`);
    const verses = (data?.verses || [])
      .map((x) => ({ v: Number(x.verse), t: tidy(x.text) }))
      .filter((x) => x.v > 0 && x.t);
    if (!verses.length) throw new Error('That chapter was not found.');
    return verses;
  });
}

// A short passage ("Romans 5:8", "Numbers 21:8-9") as one string, or '' when
// the reference is not a real one.
export async function exactPassage(ref, apiId) {
  const r = parseReference(ref);
  if (!r || !r.verse) return '';
  const span = r.to && r.to > r.verse ? `${r.verse}-${Math.min(r.to, r.verse + 5)}` : `${r.verse}`;
  try {
    return await cached(`bible:passage:${apiId}:${r.book}:${r.chapter}:${span}`, MONTH, async () => {
      const data = await fetchJson(`${encodeURIComponent(`${usfmOf(r.book)} ${r.chapter}:${span}`)}?translation=${apiId}`);
      return tidy((data?.verses || []).map((x) => x.text).join(' '));
    });
  } catch {
    return '';
  }
}

// Pull a JSON object out of a model's reply, even one wrapped in a code fence.
export function readJson(text) {
  const raw = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(raw); } catch { /* try the braces */ }
  const a = raw.indexOf('{');
  const b = raw.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(raw.slice(a, b + 1)); } catch { /* give up */ }
  }
  return null;
}

// A chapter written out by the AI, for the versions with no exact source.
export function aiChapter(book, chapter, versionId) {
  const v = versionOf(versionId);
  const label = chapterLabel(book, chapter);
  return cached(`bible:ai:${v.id}:${book}:${chapter}`, WEEK, async () => {
    const { text } = await groqChat({
      messages: [
        {
          role: 'system',
          content: `You provide the text of the Bible. Give ${label} in the ${v.name} (${v.label}). `
            + 'Reply with JSON only, shaped {"verses":[{"v":1,"t":"verse text"}]}. Include every verse of the chapter in order. '
            + 'Give the verse text only: no headings, footnotes, notes or commentary.',
        },
        { role: 'user', content: label },
      ],
      temperature: 0.1,
      maxTokens: 4000,
      responseFormat: { type: 'json_object' },
    });
    const verses = (readJson(text)?.verses || [])
      .map((x) => ({ v: Number(x.v), t: tidy(x.t) }))
      .filter((x) => x.v > 0 && x.t)
      .sort((a, b) => a.v - b.v);
    if (!verses.length) throw new Error('The chapter could not be written out. Please try again.');
    return verses;
  });
}
