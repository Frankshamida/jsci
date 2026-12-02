import { NextResponse } from 'next/server';
import { requireRole, STAFF_ROLES } from '@/lib/actor';
import { groqChat, groqConfigured, GROQ_FAST_MODEL } from '@/lib/groq';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { HERE, STATUSES, fmtMin, isYmd, listNames, longDate, manilaDate, manilaMinutes } from '@/lib/attendanceDesk';
import { loadDesk } from '@/lib/attendanceDeskServer';

// ============================================================
// Joy at the Attendance desk (components/attendance/JoyPanel).
// POST { actorId, date, service, message, history: [{ from: 'me'|'joy', text }] }
//   -> { reply, action: null | { status, people: [{ id, name }] }, by }
//
// Joy reads the day's marks and answers about them. She never marks anybody
// herself: a request to mark comes back as a proposed action, and the Pastor
// taps Confirm (the page then saves it through /api/attendance/desk).
// Groq answers when it is set up; otherwise, or when it fails, the plain rules
// below answer the common questions, so the desk keeps working.
// ============================================================

export const dynamic = 'force-dynamic';

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const ACTION_STATUSES = [...STATUSES, 'Clear'];
const GENERIC = new Set(['ministry', 'ministries', 'team', 'group', 'and', 'the', 'church']);

// Everything both answerers need, worked out once from the day.
function factsOf(desk) {
  const { people, records, lineup, insights, service } = desk;
  const byId = new Map(people.map((p) => [p.id, p]));
  const statusOf = (id) => records[id]?.status || null;
  const counts = { Present: 0, Late: 0, Absent: 0, Excused: 0, none: 0 };
  people.forEach((p) => { const s = statusOf(p.id); if (s && counts[s] != null) counts[s] += 1; else counts.none += 1; });
  const team = lineup ? lineup.groups.flatMap((g) => g.people).filter((p) => p.userId && byId.has(p.userId)) : [];
  const gaps = team.filter((p) => !statusOf(p.userId) && !lineup.excused.includes(p.userId));
  const covers = gaps.map((g) => {
    const c = (insights.coverPool[g.part] || []).find((x) => HERE.includes(statusOf(x.userId)));
    return { for: g, cover: c ? { ...byId.get(c.userId), lastDate: c.lastDate } : null };
  });
  const atRisk = insights.atRisk.filter((r) => byId.has(r.id) && !HERE.includes(statusOf(r.id)) && statusOf(r.id) !== 'Excused').map((r) => byId.get(r.id));
  const ministries = [...new Set(people.map((p) => p.ministry).filter(Boolean))];
  return { ...desk, byId, statusOf, counts, team, gaps, covers, atRisk, ministries, here: counts.Present + counts.Late, serviceName: service?.name || 'this day' };
}

function summaryText(f) {
  const lines = [];
  const asOf = f.live ? ` (as of ${fmtMin(manilaMinutes())})` : '';
  lines.push(`${f.serviceName}, ${longDate(f.date)}${asOf}: ${f.here} of ${f.people.length} here, ${f.counts.Present} on time and ${f.counts.Late} late. ${f.counts.Excused} excused, ${f.counts.Absent} absent${f.counts.none ? `, ${f.counts.none} not marked yet` : ''}.`);
  if (f.lineup) {
    const teamHere = f.team.filter((p) => HERE.includes(f.statusOf(p.userId))).length;
    lines.push(`Serving team: ${teamHere} of ${f.team.length} here.${f.gaps.length ? ` Not here: ${f.gaps.map((g) => `${g.name} (${g.part})`).join(', ')}.` : ''}`);
  }
  if (f.atRisk.length && f.live) lines.push(`To follow up: ${listNames(f.atRisk.map((p) => p.name))} missed the last ${f.insights.followStreak - 1} Sundays and ${f.atRisk.length === 1 ? 'is' : 'are'} not here yet.`);
  return lines.join('\n');
}

const statusWord = (t) => (/absent|wala|liban/.test(t) ? 'Absent' : /excus/.test(t) ? 'Excused' : /late|na-late|ulahi/.test(t) ? 'Late' : /clear|remove|unmark|undo/.test(t) ? 'Clear' : /present|here|arrived|dumating|\bin\b/.test(t) ? 'Present' : null);

// Who a message names: a ministry, the serving team, or people.
function targetsOf(t, f) {
  if (/lineup|serving team|singers|musicians|worship team/.test(t) && f.team.length) return { label: 'the serving team', people: f.team.map((p) => f.byId.get(p.userId)) };
  const ministry = f.ministries.find((m) => m.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4 && !GENERIC.has(w)).some((w) => t.includes(w.slice(0, 5))));
  if (ministry) return { label: ministry, people: f.people.filter((p) => p.ministry === ministry) };
  const full = f.people.filter((p) => t.includes(p.name.toLowerCase()));
  if (full.length) return { label: null, people: full };
  const first = f.people.filter((p) => p.first && new RegExp(`\\b${p.first.toLowerCase().replace(/[^a-z0-9 ]/g, '')}\\b`).test(t));
  return { label: null, people: first };
}

// The rules: what Joy says when the AI is not there.
function ruleAnswer(message, f) {
  const t = String(message || '').toLowerCase().replace(/^\s*(hey |hi )?joy[,:!]?\s*/, '');
  if (!f.service) return { reply: 'There is no service on this day, so there is nobody to mark yet. Pick a day with a service, or start a special gathering.' };
  if (/summar|report|pastor|buod/.test(t)) return { reply: `Here is a summary you can send:\n\n${summaryText(f)}` };
  if (/cover|sub\b|substitute|replace|pumalit/.test(t)) {
    if (!f.lineup) return { reply: 'Only Sunday services have a lineup.' };
    if (!f.gaps.length) return { reply: 'Nobody needs covering. The whole serving team is marked.' };
    return { reply: f.covers.map((c) => `- ${c.for.part} (${c.for.name}): ${c.cover ? `${c.cover.name} is here and served as ${c.for.part} on ${longDate(c.cover.lastDate)}.` : 'nobody who has played this part lately is here yet.'}`).join('\n') };
  }
  if (/(rest|everyone left|remaining|natitira)/.test(t) && /absent|wala/.test(t)) {
    const left = f.people.filter((p) => !f.statusOf(p.id));
    if (!left.length) return { reply: 'Everyone is already marked.' };
    return { reply: `That marks ${left.length} ${left.length === 1 ? 'person' : 'people'} as Absent. Tap Confirm to do it.`, action: { status: 'Absent', people: left } };
  }
  if (/missing|not here|who.*(isn|hasn|didn|did not)|sino.*wala/.test(t) && !/^(mark|set|put)/.test(t)) {
    const notYet = f.people.filter((p) => !f.statusOf(p.id));
    const team = f.lineup ? (f.gaps.length ? `From the lineup: ${f.gaps.map((g) => `${g.name} (${g.part})`).join(', ')}. ` : 'The whole lineup is marked. ') : '';
    return { reply: `${team}${notYet.length ? `${notYet.length} not marked yet${notYet.length <= 15 ? `: ${listNames(notYet.map((p) => p.name))}` : ''}.` : 'Everyone is marked.'}` };
  }
  if (/late/.test(t) && /who|sino|\?/.test(t) && !/^(mark|set|put)/.test(t)) {
    const late = f.people.filter((p) => f.statusOf(p.id) === 'Late');
    return { reply: late.length ? `${late.length} came late:\n${late.map((p) => `- ${p.name}`).join('\n')}` : 'Nobody came late.' };
  }
  if (/follow|care|streak|missed/.test(t)) {
    return { reply: f.atRisk.length ? `${listNames(f.atRisk.map((p) => p.name))} missed the last ${f.insights.followStreak - 1} Sundays and ${f.atRisk.length === 1 ? 'is' : 'are'} not here yet. One more and Joyful Cares lists them for a follow-up.` : 'Nobody is one Sunday away from a follow-up today.' };
  }
  if (/mark|set|put|i-mark/.test(t)) {
    const status = statusWord(t.replace(/^(mark|set|put)/, ''));
    if (!status) return { reply: 'Which status? Present, Late, Absent or Excused.' };
    const { label, people } = targetsOf(t, f);
    if (!people.length) return { reply: 'I could not find that name or team. Try "mark Kevin present" or "mark the ushers present".' };
    if (!label && people.length > 1) return { reply: `I found ${people.length} people: ${listNames(people.map((p) => p.name))}. Which one?` };
    const todo = label && status !== 'Clear' ? people.filter((p) => !f.statusOf(p.id)) : people.filter((p) => f.statusOf(p.id) !== status);
    if (!todo.length) return { reply: label ? `Everyone in ${label} is already marked.` : `${people[0].name} is already marked ${status}.` };
    const verb = status === 'Clear' ? 'clear the mark of' : `mark ${status}:`;
    return { reply: `Tap Confirm to ${verb} ${listNames(todo.map((p) => p.name))}.${label && todo.length < people.length ? ` The other ${people.length - todo.length} in ${label} are already marked, so I left them alone.` : ''}`, action: { status, people: todo } };
  }
  return { reply: 'I can mark people or whole teams, tell you who is missing or late, find covers for the lineup, show who needs a follow-up, and write a summary.' };
}

const SYSTEM = `You are Joy, the attendance helper in SanctuaryHub, the church system of Joyful Sound Church - International in Cebu City. A Pastor or an Admin is taking attendance for a service and talks to you.

You get the day's attendance as JSON. Answer the message using ONLY that data: never invent people, numbers, times or reasons. "cameSoFar" is how many came; "peopleOnTheList" is everyone on the list, not attendance. Keep the reply short (at most 90 words), in plain sentences, no markdown, no emojis. Lines starting with "- " are fine for short lists. Never show the "ref" numbers in the reply: they are only for "action". Answer in the language the person used (English, Tagalog or Cebuano).

If they ask to mark, change or clear attendance, do not say it is done. Put it in "action" and say in the reply what will happen when they tap Confirm. Statuses: Present, Late, Absent, Excused, or Clear (removes a mark). Name people in "action" only by their "ref" numbers from the data. For a whole ministry or team, include only the people not marked yet unless they clearly ask to change everyone. If a name could be more than one person, ask which one and give no action.

Answer with ONLY a JSON object:
{"reply": "...", "action": null}
or
{"reply": "...", "action": {"status": "Present", "refs": [3, 7]}}`;

function aiInput(f, message) {
  const time = (r) => (r?.at ? new Date(r.at).toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }) : null);
  const partOf = new Map(f.team.map((p) => [p.userId, p.part]));
  return {
    service: f.service ? { name: f.service.name, date: longDate(f.date), starts: f.service.time || null, live: f.live, now: f.live ? fmtMin(manilaMinutes()) : null, graceMinutes: f.graceMin } : null,
    // Named so they cannot be misread: "here" is who came, "peopleOnTheList" is everyone.
    counts: { peopleOnTheList: f.people.length, cameSoFar: f.here, onTime: f.counts.Present, late: f.counts.Late, absent: f.counts.Absent, excused: f.counts.Excused, notMarkedYet: f.counts.none },
    lineup: f.lineup ? {
      callTime: fmtMin(f.lineup.callMin),
      notHere: f.gaps.map((g) => ({ name: g.name, part: g.part })),
      possibleCovers: f.covers.filter((c) => c.cover).map((c) => ({ part: c.for.part, for: c.for.name, cover: c.cover.name, servedThatPart: c.cover.lastDate })),
      excused: f.lineup.excused.map((id) => f.byId.get(id)?.name).filter(Boolean),
    } : null,
    oneSundayFromFollowUp: f.live ? f.atRisk.map((p) => p.name) : [],
    averageHereLastServices: f.insights.avg,
    people: f.people.map((p, i) => {
      const r = f.records[p.id];
      return { ref: i + 1, name: p.name, ministry: p.ministry, status: r?.status || 'not marked', at: time(r), ...(partOf.has(p.id) ? { servingAs: partOf.get(p.id) } : {}) };
    }),
    message,
  };
}

function parseAi(text, f) {
  const raw = String(text || '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('shape');
  const j = JSON.parse(raw.slice(start, end + 1));
  // The ref numbers are only for "action"; the model sometimes writes them in
  // the reply anyway ("Hannah Lim (ref 5)"), so they are taken out here.
  const reply = String(j.reply || '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s*\((?:refs?|ref\.)\s*#?\s*\d+(?:\s*(?:,|and)\s*#?\s*\d+)*\)/gi, '')
    .replace(/\s*,?\s*\brefs?\.?\s*#?\s*\d+(?:\s*(?:,|and)\s*#?\s*\d+)*\b,?/gi, '')
    .trim()
    .slice(0, 1200);
  if (!reply) throw new Error('empty');
  let action = null;
  if (j.action && ACTION_STATUSES.includes(j.action.status) && Array.isArray(j.action.refs)) {
    const people = [...new Set(j.action.refs.map((n) => Number(n)))].map((n) => f.people[n - 1]).filter(Boolean).slice(0, 1000);
    if (people.length) action = { status: j.action.status, people };
  }
  return { reply, action };
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const who = await requireRole(body.actorId, STAFF_ROLES);
  if (who.error) return bad(who.error, who.status);
  const message = String(body.message || '').trim().slice(0, 500);
  if (!message) return bad('Ask Joy something first.');
  const date = isYmd(body.date) ? body.date : manilaDate();

  try {
    const gate = await limit(`attendance-joy:${who.user.id}`, 60, 60 * 60 * 1000);
    if (!gate.allowed) return tooManyRequests(gate.retryAfterSec, 'That is a lot of questions for one hour. Please wait a little and try again.');

    const f = factsOf(await loadDesk({ date, service: body.service === 'special' ? 'special' : 'regular' }));
    let answer = null;
    let by = 'rules';
    // A summary is sent on to others, so its numbers come straight from the
    // counts, never from the AI's reading of them.
    const wantsSummary = /summar|report|buod/i.test(message);
    if (groqConfigured() && f.service && !wantsSummary) {
      try {
        const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
          .map((h) => ({ role: h.from === 'me' ? 'user' : 'assistant', content: String(h.text || '').slice(0, 600) }))
          .filter((h) => h.content);
        const { text } = await groqChat({
          messages: [{ role: 'system', content: SYSTEM }, ...history, { role: 'user', content: JSON.stringify(aiInput(f, message)) }],
          temperature: 0.2,
          maxTokens: 600,
          model: GROQ_FAST_MODEL,
          responseFormat: { type: 'json_object' },
        });
        answer = parseAi(text, f);
        by = 'ai';
      } catch (err) {
        console.error('Attendance Joy: AI answer failed, using the rules:', err?.message || err);
      }
    }
    if (!answer) answer = ruleAnswer(message, f);
    if (wantsSummary) by = 'summary';
    const action = answer.action
      ? { status: answer.action.status, people: answer.action.people.map((p) => ({ id: p.id, name: p.name })) }
      : null;
    if (action && f.date > f.today) return NextResponse.json({ success: true, data: { reply: 'That day has not come yet, so nobody can be marked.', action: null, by } });
    return NextResponse.json({ success: true, data: { reply: answer.reply, action, by } });
  } catch (error) {
    console.error('POST /api/attendance/joy error:', error);
    return bad('Joy could not answer right now. Please try again.', 500);
  }
}
