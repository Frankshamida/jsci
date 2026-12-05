import { NextResponse } from 'next/server';
import { ADMIN_ROLES, STAFF_ROLES, requireRole } from '@/lib/actor';
import { getUserRoles } from '@/lib/permissions';
import { groqChat, groqConfigured, GROQ_FAST_MODEL } from '@/lib/groq';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { cached } from '@/lib/serverCache';
import {
  AREAS, auditFacts, cleanReply, fmtBytes, fmtCredits, formatAuditEntry, isPeriod, numbersCheck, readJsonReply,
} from '@/lib/reportsLogs';
import { auditRows, cachedReportFacts } from '@/lib/reportsServer';
import { filesCached, forecast, readFiles, readHistory, readUsage } from '@/lib/cloudUsageServer';
import {
  answerCloud, answerReports, auditAnswer, auditBrief, auditFilterFrom, cloudBrief, cloudTips, draftReport, reportBrief, reportChanges,
} from '@/lib/reportsJoy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// Joy on Reports & Logs.
// POST { actorId, scope: 'reports'|'audit'|'cloud', mode: 'brief'|'ask'|'report'|'tips',
//        period?, days?, message?, history?: [{ from: 'me'|'joy', text }] }
//
//   reports · brief    three or four sentences, and the numbers that moved a lot
//   reports · ask      an answer from the report's counts (+ a list of people
//                      when the question is about accounts waiting)
//   reports · report   a draft of the church report, to edit and download
//   audit   · brief    a look at the last days of the log
//   audit   · ask      "What did Test Pastor do last week?" -> filters + answer
//   cloud   · brief    where the credits stand and where they are heading
//   cloud   · ask      an answer about the usage
//   cloud   · tips     ways to save, each with what it frees (rules only)
//
// Joy only reads. The AI words the answer when Groq is set up; every number
// in it must be in the facts she was given, or the plain-rules answer from
// lib/reportsJoy is shown instead. Reports is for staff; the log and the
// Cloudinary usage are for the Super Admin only.
// ============================================================

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const ok = (data) => NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } });
const BRIEF_TTL = 10 * 60 * 1000;
const DAY_CHOICES = [1, 7, 30, 90, 365];

const SYSTEM = `You are Joy, the friendly helper inside SanctuaryHub, the website and app of Joyful Sound Church International. You are talking to a pastor or the church's admin about the numbers on their Reports & Logs pages.
Rules:
- Use ONLY the facts you are given. Never invent a number, a name, a date or a percentage. Do not add numbers up or work out new ones; if a number is not in the facts, do not write it.
- Plain, warm, short English (or the language the person wrote in). No markdown, no bullet symbols, no headings.
- Money is in Philippine pesos: write ₱, never $ or dollars.
- Say what matters first. Do not repeat the question.
- You can only read. If asked to change, delete or send something, say where in the dashboard they can do it.
Answer with JSON only.`;

// A model that still writes dollars: the church counts in pesos.
const pesos = (t) => String(t || '').replace(/\$\s?(?=\d)/g, '₱').replace(/\b(US )?dollars?\b/gi, 'pesos');

const historyOf = (body) => (Array.isArray(body.history) ? body.history : []).slice(-6)
  .map((h) => ({ role: h.from === 'me' ? 'user' : 'assistant', content: String(h.text || '').slice(0, 600) }))
  .filter((h) => h.content);

/** The AI's JSON, or null when it is off, fails or answers in the wrong shape. */
async function ai(task, input, body, { maxTokens = 500, fast = true } = {}) {
  if (!groqConfigured()) return null;
  try {
    const { text } = await groqChat({
      messages: [
        { role: 'system', content: `${SYSTEM}\n\n${task}` },
        ...(body ? historyOf(body) : []),
        { role: 'user', content: JSON.stringify(input) },
      ],
      temperature: 0.25,
      maxTokens,
      // The fast model for short answers; the main one writes the report.
      model: fast ? GROQ_FAST_MODEL : undefined,
      responseFormat: { type: 'json_object' },
    });
    return readJsonReply(text);
  } catch (err) {
    console.error('Reports & Logs Joy: AI failed, using the rules:', err?.message || err);
    return null;
  }
}

// What the AI sees of the report: the counts, without the names of the
// people waiting (the list shown on the page comes from the rules).
function reportInput(f) {
  const { waitingOldest, ...rest } = f;
  return { ...rest, oldestWaitingDays: waitingOldest[0]?.days ?? null };
}

async function reports(body, actor, mode) {
  const withGiving = getUserRoles(actor).some((r) => ADMIN_ROLES.includes(r));
  const period = isPeriod(body.period) ? body.period : 'month';
  const facts = await cachedReportFacts(period, { withGiving });
  const input = reportInput(facts);

  if (mode === 'brief') {
    return cached(`reports-joy:brief:${period}:${withGiving ? 'g' : 'n'}`, BRIEF_TTL, async () => {
      const rules = reportBrief(facts);
      const out = await ai('Write "summary": 3 or 4 sentences for the top of the Reports page: what changed in this period and what needs the reader. Return {"summary": "..."}.', input);
      const text = pesos(cleanReply(out?.summary, 900));
      const good = text && numbersCheck(text, input);
      return { summary: good ? text : rules, changes: reportChanges(facts), by: good ? 'ai' : 'rules', period: facts.period };
    });
  }
  if (mode === 'report') {
    const rules = draftReport(facts);
    const out = await ai(
      `Draft the church report for this period, for the pastors. Use these headings in this order: ${rules.sections.map((x) => `"${x.heading}"`).join(', ')}. Two to four sentences each, warm and factual. Return {"sections": [{"heading": "...", "text": "..."}]}.`,
      input, null, { maxTokens: 1400, fast: false },
    );
    const sections = Array.isArray(out?.sections) ? out.sections.slice(0, 8)
      .map((x) => ({ heading: cleanReply(x?.heading, 60), text: pesos(cleanReply(x?.text, 900)) }))
      .filter((x) => x.heading && x.text) : [];
    const good = sections.length >= 3 && numbersCheck(sections.map((x) => x.text).join(' '), input);
    return { title: rules.title, sections: good ? sections : rules.sections, by: good ? 'ai' : 'rules', period: facts.period };
  }
  // ask
  const message = String(body.message || '').trim().slice(0, 500);
  if (!message) throw Object.assign(new Error('Ask Joy something first.'), { status: 400 });
  const rules = answerReports(message, facts);
  const out = await ai('Answer the question from the facts. Return {"reply": "..."} in 1 to 4 sentences.', { question: message, facts: input }, body);
  const text = pesos(cleanReply(out?.reply, 900));
  const good = text && numbersCheck(text, input);
  return { reply: good ? text : rules.reply, list: rules.list || null, section: rules.section || null, by: good ? 'ai' : 'rules' };
}

async function auditData(days) {
  const { rows, more } = await auditRows({ days, limit: 2000 });
  const entries = rows.map(formatAuditEntry);
  return { entries, more, facts: auditFacts(entries, { days }) };
}

async function audit(body, mode) {
  const days = DAY_CHOICES.includes(Number(body.days)) ? Number(body.days) : 7;
  if (mode === 'brief') {
    return cached(`audit-joy:brief:${days}`, BRIEF_TTL, async () => {
      const { facts } = await auditData(days);
      const rules = auditBrief(facts);
      if (!facts.changes) return { summary: rules, by: 'rules', days };
      const out = await ai('Write "summary": 3 or 4 sentences on what happened in this stretch of the audit log: who did the most, in which areas, which repeated runs or test data can be ignored, and anything in needALook. Return {"summary": "..."}.', facts);
      const text = cleanReply(out?.summary, 900);
      const good = text && numbersCheck(text, facts);
      return { summary: good ? text : rules, by: good ? 'ai' : 'rules', days };
    });
  }
  const message = String(body.message || '').trim().slice(0, 500);
  if (!message) throw Object.assign(new Error('Ask Joy something first.'), { status: 400 });
  let data = await auditData(days);
  const people = [...new Set(data.entries.map((e) => e.who))];
  // The question becomes filters for the page. The AI may read the question;
  // only filters with values the page knows are kept.
  let filter = auditFilterFrom(message, people);
  let by = 'rules';
  const parsed = await ai(
    `Turn the question into filters for the audit log list. Return {"filter": {"who": one of PEOPLE or null, "area": one of ${AREAS.map((a) => `"${a.key}"`).join(', ')} or null, "days": one of 1, 7, 30, 90, 365 or null, "deletes": true|false, "flagged": true|false}}.`,
    { question: message, PEOPLE: people.slice(0, 80), today: data.facts.today }, body, { maxTokens: 200 },
  );
  if (parsed?.filter && typeof parsed.filter === 'object') {
    const f = parsed.filter;
    filter = {
      ...(people.includes(f.who) ? { who: f.who } : {}),
      ...(AREAS.some((a) => a.key === f.area) ? { area: f.area } : {}),
      ...(DAY_CHOICES.includes(Number(f.days)) ? { days: Number(f.days) } : {}),
      ...(f.deletes === true ? { deletes: true } : {}),
      ...(f.flagged === true ? { flagged: true } : {}),
    };
    by = 'ai';
  }
  if (filter.days && filter.days !== days) data = await auditData(filter.days);
  // The answer itself counts from the rows, so its numbers are exact.
  return { reply: auditAnswer(message, data.facts, data.entries, filter), filter, by };
}

async function cloud(body, mode) {
  const usage = await readUsage();
  if (mode === 'tips') {
    const files = await readFiles();
    return { tips: cloudTips(files), by: 'rules' };
  }
  const history = await readHistory(30);
  const fc = forecast(history.rows, usage);
  const files = filesCached();
  const input = {
    creditsUsed: fmtCredits(usage.credits.usage),
    creditLimit: usage.credits.limit,
    usedPercent: Math.round((usage.credits.usage / (usage.credits.limit || 25)) * 100),
    storage: { size: fmtBytes(usage.storageBytes), credits: fmtCredits(usage.storageCredits) },
    delivery: { size: fmtBytes(usage.bandwidthBytes), credits: fmtCredits(usage.bandwidthCredits) },
    transformations: { count: usage.transformations, credits: fmtCredits(usage.transformationCredits) },
    files: usage.assets,
    forecast: fc.ready ? { perDay: fc.perDay, inAMonth: fmtCredits(fc.inMonth), inAMonthPercent: fc.inMonthPct, daysToLimit: fc.daysToLimit } : 'not enough readings yet',
    biggestFolders: files ? files.folders.slice(0, 5).map((x) => ({ name: x.name, size: fmtBytes(x.bytes), files: x.files })) : 'not read yet',
  };
  if (mode === 'brief') {
    return cached('cloud-joy:brief', BRIEF_TTL, async () => {
      const rules = cloudBrief(usage, fc, files);
      const out = await ai(`Write "summary": 2 or 3 sentences on where the Cloudinary credits stand this month and what uses most of them${fc.ready ? ', and where they are heading' : '. There is no forecast yet: say nothing about the pace, the month ahead or being on track'}. Return {"summary": "..."}.`, input);
      const text = cleanReply(out?.summary, 700);
      const good = text && numbersCheck(text, input);
      return { summary: good ? text : rules, by: good ? 'ai' : 'rules' };
    });
  }
  const message = String(body.message || '').trim().slice(0, 500);
  if (!message) throw Object.assign(new Error('Ask Joy something first.'), { status: 400 });
  const rules = answerCloud(message, usage, fc, files);
  const out = await ai('Answer the question about the Cloudinary usage from the facts. 1 credit is about 1 GB stored, 1 GB delivered, or 1,000 transformations. Return {"reply": "..."} in 1 to 4 sentences.', { question: message, facts: input }, body);
  const text = cleanReply(out?.reply, 900);
  const good = text && numbersCheck(text, input);
  return { reply: good ? text : rules, by: good ? 'ai' : 'rules' };
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const scope = ['reports', 'audit', 'cloud'].includes(body.scope) ? body.scope : 'reports';
  const mode = ['brief', 'ask', 'report', 'tips'].includes(body.mode) ? body.mode : 'ask';
  const gate = await requireRole(body.actorId, scope === 'reports' ? STAFF_ROLES : ['Super Admin']);
  if (gate.error) return bad(gate.error, gate.status);
  try {
    // A summary is read from a 10-minute copy; questions and drafts count.
    if (mode !== 'brief') {
      const rate = await limit(`reports-joy:${gate.user.id}`, 60, 60 * 60 * 1000);
      if (!rate.allowed) return tooManyRequests(rate.retryAfterSec, 'That is a lot of questions for one hour. Please wait a little and try again.');
    }
    if (scope === 'reports') return ok(await reports(body, gate.user, mode));
    if (scope === 'audit') return ok(await audit(body, mode));
    return ok(await cloud(body, mode));
  } catch (error) {
    if (error.status && error.status < 500) return bad(error.message, error.status);
    console.error('Reports & Logs Joy:', error?.message || error);
    return bad('Joy could not read the numbers just now. Please try again.', 500);
  }
}
