// ============================================================
// Joy on Reports & Logs, the plain-rules half.
//
// Every summary, answer and draft here is written straight from the counts,
// so it is always right. The AI (api/reports/joy) may re-word a summary or
// answer a question in her own words, but a reply whose numbers are not in
// the facts is thrown away and the version from here is shown instead.
//
// No database and no secrets: the browser may import this too.
// ============================================================

import { fmtBytes, fmtCredits, longDay, peso, shortDay } from '@/lib/reportsLogs';

const s = (n, one, many = `${one}s`) => `${Number(n).toLocaleString('en-US')} ${Number(n) === 1 ? one : many}`;
const has = (re, text) => re.test(String(text || '').toLowerCase());

// "up from 4 in October" / "down from 9" / "the same as".
function versus(now, before, label) {
  if (before === null || before === undefined) return '';
  if (now === before) return `, the same as ${label}`;
  return `, ${now > before ? 'up' : 'down'} from ${before.toLocaleString('en-US')} in ${label}`;
}

// ============================================================
// Reports
// ============================================================

/** A number that moved a lot since the period before: { tone: 'up'|'down', text }. */
export function reportChanges(f) {
  const out = [];
  const p = f.period;
  const move = (now, before, what, min = 4) => {
    if (before === null || before === undefined || Math.max(now, before) < min) return;
    if (before > 0 && now >= before * 2) out.push({ tone: 'up', text: `${what} more than doubled: ${now} ${p.short}, ${before} in ${p.prevShort}.` });
    else if (now > 0 && now * 2 <= before) out.push({ tone: 'down', text: `${what} fell by half or more: ${now} ${p.short}, ${before} in ${p.prevShort}.` });
    else if (before === 0 && now >= min) out.push({ tone: 'up', text: `${what}: ${now} ${p.short}, none in ${p.prevShort}.` });
  };
  move(f.people.newInPeriod, f.people.newBefore, 'New accounts');
  const a = f.attendance;
  if (a && a.prevAvgPerService !== null && a.prevServices && a.services) {
    const d = a.avgPerService - a.prevAvgPerService;
    if (a.prevAvgPerService > 0 && Math.abs(d) / a.prevAvgPerService >= 0.2 && Math.abs(d) >= 3) {
      out.push({ tone: d > 0 ? 'up' : 'down', text: `Attendance per service ${d > 0 ? 'rose' : 'fell'} to ${a.avgPerService} from ${a.prevAvgPerService} in ${p.prevShort}.` });
    }
  }
  const g = f.giving;
  if (g && g.prevTotal) {
    const d = g.confirmedTotal - g.prevTotal;
    if (Math.abs(d) / g.prevTotal >= 0.25) out.push({ tone: d > 0 ? 'up' : 'down', text: `Confirmed giving is ${d > 0 ? 'up' : 'down'}: ${peso(g.confirmedTotal)} ${p.short}, ${peso(g.prevTotal)} in ${p.prevShort}.` });
  }
  return out.slice(0, 3);
}

/** Joy's three or four sentences at the top of Reports. */
export function reportBrief(f) {
  const p = f.period;
  const out = [];
  out.push(`${s(f.people.newInPeriod, 'new account')} ${p.short}${versus(f.people.newInPeriod, f.people.newBefore, p.prevShort)}; ${f.people.verified.toLocaleString('en-US')} of ${s(f.people.total, 'account')} are verified (${f.people.verifiedPct}%).`);
  const a = f.attendance;
  if (a && a.services) {
    out.push(`Attendance averaged ${a.avgPerService} a service over ${s(a.services, 'service')}${a.prevAvgPerService !== null && a.prevServices ? `, compared with ${a.prevAvgPerService} in ${p.prevShort}` : ''}.`);
  } else if (a) {
    out.push(`No attendance has been marked ${p.short}.`);
  }
  if (f.giving) out.push(`Confirmed giving ${p.short} is ${peso(f.giving.confirmedTotal)} from ${s(f.giving.gifts, 'gift')}${f.giving.pending ? `, with ${f.giving.pending} still to confirm` : ''}.`);
  const needs = [];
  if (f.people.waiting) {
    const oldest = f.waitingOldest[0];
    needs.push(`${s(f.people.waiting, 'account')} ${f.people.waiting === 1 ? 'waits' : 'wait'} to be verified${oldest?.days ? `, the oldest for ${s(oldest.days, 'day')}` : ''}`);
  }
  if (f.events.next) needs.push(`the next event is ${f.events.next.title} on ${shortDay(f.events.next.date)} with ${s(f.events.next.registered, 'registration')}`);
  if (needs.length) out.push(`${needs.join('; ')[0].toUpperCase()}${needs.join('; ').slice(1)}.`);
  return out.join(' ');
}

const WAITING_RE = /wait|verif|approv|pending account|not yet verified|sign.?up|bago|naghihintay/;

/** An answer from the counts, for Ask Joy when the AI is off or wrong. */
export function answerReports(message, f) {
  const q = String(message || '').toLowerCase();
  const p = f.period;
  if (has(WAITING_RE, q)) {
    if (!f.people.waiting) return { reply: 'Nobody is waiting to be verified right now.', list: null };
    return {
      reply: `${s(f.people.waiting, 'account')} ${f.people.waiting === 1 ? 'is' : 'are'} waiting to be verified. Here ${f.people.waiting === 1 ? 'it is' : 'are the oldest'}; open User Management to verify them.`,
      list: {
        title: 'Waiting to be verified',
        people: f.waitingOldest.slice(0, 15).map((w) => ({ name: w.name, note: `${w.role ? `${w.role} · ` : ''}signed up ${w.signedUp ? shortDay(w.signedUp) : ''}${w.days !== null ? ` (${s(w.days, 'day')} ago)` : ''}` })),
      },
      section: 'user-management',
    };
  }
  if (has(/giv|tithe|offering|donat|money|peso|ikapu/, q)) {
    if (!f.giving) return { reply: 'Giving is only in the report for Admins. Your report leaves the money out.', list: null };
    const funds = f.giving.funds.map((x) => `${x.fund} ${peso(x.amount)}`).join(', ');
    return { reply: `Confirmed giving ${p.short}: ${peso(f.giving.confirmedTotal)} from ${s(f.giving.gifts, 'gift')}${funds ? ` (${funds})` : ''}${f.giving.prevTotal !== null ? `. In ${p.prevShort} it was ${peso(f.giving.prevTotal)}` : ''}${f.giving.pending ? `. ${s(f.giving.pending, 'gift')} still ${f.giving.pending === 1 ? 'waits' : 'wait'} to be confirmed` : ''}.`, list: null };
  }
  if (has(/attend|present|absent|late|service|sunday|dumalo/, q)) {
    const a = f.attendance;
    if (!a || !a.services) return { reply: `No attendance has been marked ${p.short}.`, list: null };
    return { reply: `${s(a.services, 'service')} with attendance ${p.short}: ${a.present} present, ${a.late} late, ${a.absent} absent and ${a.excused} excused. That is about ${a.avgPerService} people a service${a.prevAvgPerService !== null && a.prevServices ? `, against ${a.prevAvgPerService} in ${p.prevShort}` : ''}.`, list: null };
  }
  if (has(/event|registr|camp|conference/, q)) {
    const e = f.events;
    const next = e.next ? ` The next one is ${e.next.title} on ${longDay(e.next.date)}${e.next.location ? ` at ${e.next.location}` : ''}: ${s(e.next.registered, 'registration')}, ${e.next.verified} verified.` : ' There is no upcoming event.';
    return { reply: `${s(e.upcoming, 'upcoming event')} out of ${e.active} active.${e.registrationsInPeriod !== null ? ` ${s(e.registrationsInPeriod, 'registration')} came in ${p.short}.` : ''}${next}`, list: null };
  }
  if (has(/role|pastor|admin|member|ministry|who are/, q)) {
    const roles = f.roles.slice(0, 6).map((r) => `${r.name} ${r.count}`).join(', ');
    const mins = f.ministries.slice(0, 5).map((m) => `${m.name} ${m.count}`).join(', ');
    return { reply: `By role: ${roles}.${mins ? ` Largest ministries: ${mins}.` : ''}`, list: null };
  }
  if (has(/new|grow|join|account|member/, q)) {
    const m = f.months.map((x) => `${x.label} ${x.count}`).join(', ');
    return { reply: `${s(f.people.newInPeriod, 'new account')} ${p.short}${versus(f.people.newInPeriod, f.people.newBefore, p.prevShort)}. By month: ${m}.`, list: null };
  }
  if (has(/post|community|hub|announce/, q)) {
    return { reply: `${s(f.community.postsInPeriod, 'community post')} ${p.short} (${f.community.posts} live in all), and ${s(f.announcements.live, 'live announcement')}.`, list: null };
  }
  if (has(/visit|guest|bisita/, q) && f.visitors) {
    return { reply: `${s(f.visitors.inPeriod, 'visit request')} ${p.short}.`, list: null };
  }
  return { reply: `${reportBrief(f)} You can ask me about accounts waiting, attendance, events, roles${f.giving ? ', giving' : ''} or new sign-ups.`, list: null };
}

/** The monthly report Joy drafts: { title, sections: [{ heading, text }] }. Edited before it downloads. */
export function draftReport(f) {
  const p = f.period;
  const sections = [];
  sections.push({
    heading: 'Our people',
    text: `We have ${s(f.people.total, 'account')}, ${f.people.verified} of them verified (${f.people.verifiedPct}%). ${s(f.people.newInPeriod, 'new account')} joined ${p.short}${versus(f.people.newInPeriod, f.people.newBefore, p.prevShort)}.${f.ministries.length ? ` The largest ministries are ${f.ministries.slice(0, 3).map((m) => `${m.name} (${m.count})`).join(', ')}.` : ''}`,
  });
  const a = f.attendance;
  if (a) {
    sections.push({
      heading: 'Worship and attendance',
      text: a.services
        ? `Attendance was marked at ${s(a.services, 'service')}: ${a.present} present, ${a.late} late, ${a.absent} absent and ${a.excused} excused, about ${a.avgPerService} people a service${a.prevAvgPerService !== null && a.prevServices ? ` (${a.prevAvgPerService} in ${p.prevShort})` : ''}. ${s(f.worship.inPeriod, 'worship schedule')} ${f.worship.inPeriod === 1 ? 'was' : 'were'} served and ${f.worship.upcoming} ${f.worship.upcoming === 1 ? 'is' : 'are'} planned ahead.`
        : `No attendance was marked ${p.short}. ${s(f.worship.upcoming, 'worship schedule')} ${f.worship.upcoming === 1 ? 'is' : 'are'} planned ahead.`,
    });
  }
  const e = f.events;
  sections.push({
    heading: 'Events',
    text: `${s(e.upcoming, 'event')} ${e.upcoming === 1 ? 'is' : 'are'} coming up${e.registrationsInPeriod !== null ? ` and ${s(e.registrationsInPeriod, 'registration')} came in ${p.short}` : ''}.${e.next ? ` Next: ${e.next.title} on ${longDay(e.next.date)}${e.next.location ? ` at ${e.next.location}` : ''}, with ${s(e.next.registered, 'registration')} (${e.next.verified} verified).` : ''}`,
  });
  sections.push({
    heading: 'Community',
    text: `${s(f.community.postsInPeriod, 'post')} on the Community Hub ${p.short}, and ${s(f.announcements.live, 'announcement')} live on the website.${f.visitors ? ` ${s(f.visitors.inPeriod, 'visit request')} came in.` : ''}`,
  });
  if (f.giving) {
    const funds = f.giving.funds.map((x) => `${x.fund} ${peso(x.amount)}`).join(', ');
    sections.push({
      heading: 'Giving',
      text: `Confirmed giving was ${peso(f.giving.confirmedTotal)} from ${s(f.giving.gifts, 'gift')}${funds ? ` (${funds})` : ''}${f.giving.prevTotal !== null ? `, against ${peso(f.giving.prevTotal)} in ${p.prevShort}` : ''}.${f.giving.pending ? ` ${s(f.giving.pending, 'gift')} still ${f.giving.pending === 1 ? 'waits' : 'wait'} to be confirmed.` : ''}`,
    });
  }
  const needs = [];
  if (f.people.waiting) needs.push(`${s(f.people.waiting, 'account')} to verify`);
  if (f.giving?.pending) needs.push(`${s(f.giving.pending, 'gift')} to confirm`);
  sections.push({
    heading: 'Needs attention',
    text: needs.length ? `${needs.join(' and ')[0].toUpperCase()}${needs.join(' and ').slice(1)}.` : 'Nothing is waiting on us right now.',
  });
  return { title: `Church Report: ${p.label}`, sections };
}

// ============================================================
// Audit Logs
// ============================================================

/** Joy's look at a stretch of the log, from auditFacts(). */
export function auditBrief(f) {
  if (!f.changes) return `Nothing was changed in the last ${s(f.days, 'day')}.`;
  const out = [];
  const people = f.byPerson.filter((x) => x.name !== 'System');
  out.push(`${s(f.changes, 'change')} in the last ${s(f.days, 'day')}${f.changesToday ? `, ${f.changesToday} of them today` : ''}${people[0] ? `; ${people[0].name} made the most (${people[0].changes})` : ''}.`);
  if (f.byArea.length) out.push(`Most were in ${f.byArea.slice(0, 2).map((a) => `${a.name} (${a.changes})`).join(' and ')}.`);
  if (f.testChanges) out.push(`${s(f.testChanges, 'change')} ${f.testChanges === 1 ? 'was' : 'were'} test data.`);
  if (f.needALook.length) out.push(`${s(f.needALook.reduce((t, x) => t + x.entries, 0), 'entry', 'entries')} need a look: ${f.needALook.map((x) => x.why.toLowerCase()).join('; ')}.`);
  else out.push('Nothing stands out as unusual.');
  return out.join(' ');
}

const AREA_WORDS = [
  ['giving', /giv|tithe|offering|donat|payment/],
  ['events', /event|registr|committee|apparel/],
  ['people', /role|account|user|people|member|permission|verify/],
  ['publishing', /news|sermon|video|live|announce|publish/],
  ['joy', /joy|knowledge/],
  ['settings', /setting|rfid|card|brand/],
  ['downloads', /download|export/],
];

/**
 * Ask the log: "What did Test Pastor do last week?" becomes the filters
 * the page applies: { who, area, days, text, flagged, deletes }.
 */
export function auditFilterFrom(message, people) {
  const q = String(message || '').toLowerCase();
  const filter = {};
  const named = people
    .filter((n) => n && n !== 'System')
    .map((n) => {
      const parts = n.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      return { n, hits: parts.filter((w) => q.includes(w)).length, full: q.includes(n.toLowerCase()) };
    })
    .filter((x) => x.full || x.hits)
    .sort((a, b) => (b.full - a.full) || (b.hits - a.hits));
  if (named[0]) filter.who = named[0].n;
  const area = AREA_WORDS.find(([, re]) => re.test(q));
  if (area) filter.area = area[0];
  if (/today|ngayon/.test(q)) filter.days = 1;
  else if (/yesterday|kahapon|this week|last week|7 days|week/.test(q)) filter.days = 7;
  else if (/month|30 days/.test(q)) filter.days = 30;
  else if (/year/.test(q)) filter.days = 365;
  if (/delet|remov|bura/.test(q)) filter.deletes = true;
  if (/unusual|suspicious|look|flag|odd|strange|kakaiba/.test(q)) filter.flagged = true;
  return filter;
}

export function auditAnswer(message, f, entries, filter) {
  const pick = entries.filter((e) => (!filter.who || e.who === filter.who)
    && (!filter.area || e.area === filter.area)
    && (!filter.deletes || e.tone === 'bad'));
  const what = [filter.who, filter.area ? `in ${filter.area}` : '', filter.deletes ? 'deletes' : ''].filter(Boolean).join(', ');
  if (filter.flagged) {
    return f.needALook.length
      ? `These need a look: ${f.needALook.map((x) => `${x.why} (${s(x.entries, 'entry', 'entries')})`).join('; ')}. I have shown only those.`
      : `Nothing in the last ${s(f.days, 'day')} needs a look.`;
  }
  if (!what) return `${auditBrief(f)} Ask me about a person, an area such as giving or events, or deletes, and I will filter the list for you.`;
  if (!pick.length) return `I found nothing for ${what} in the last ${s(f.days, 'day')}.`;
  const last = pick[0];
  return `${s(pick.length, 'change')} for ${what} in the last ${s(f.days, 'day')}. The latest: ${last.who} · ${last.text} (${shortDay(last.day)} ${last.time}). I have filtered the list to show them.`;
}

// ============================================================
// Cloudinary Usage
// ============================================================

/** Joy's two or three sentences about the month's credits. */
export function cloudBrief(u, fc, files) {
  const limit = u.credits.limit || 25;
  const used = u.credits.usage;
  const share = Math.round((used / limit) * 100);
  const out = [`${fmtCredits(used)} of ${limit} credits are used this month (${share}%).`];
  const parts = [['storage', u.storageCredits], ['delivery', u.bandwidthCredits], ['transformations', u.transformationCredits]]
    .filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  if (parts[0] && used > 0) out.push(`Most of it is ${parts[0][0]} (${Math.round((parts[0][1] / used) * 100)}%).`);
  if (fc?.ready) {
    out.push(fc.daysToLimit !== null && fc.daysToLimit < 45
      ? `At this pace the credits run out in about ${s(fc.daysToLimit, 'day')}.`
      : `At this pace you would use about ${fmtCredits(fc.inMonth)} credits a month from now, ${fc.inMonthPct}% of the limit.`);
  } else {
    out.push('The forecast starts once a few days of readings are saved.');
  }
  if (files?.folders?.[0]) out.push(`The biggest folder is ${files.folders[0].name} at ${fmtBytes(files.folders[0].bytes)}.`);
  return out.join(' ');
}

/**
 * Ways to save, each with what it frees. 1 credit is about 1 GB stored for
 * the month, so a GB moved away saves about a credit a month. Nothing is ever
 * deleted from here: each tip is a list to look through.
 */
export function cloudTips(files) {
  if (!files) return [];
  const tips = [];
  const gb = (b) => b / 1e9;
  if (files.videos.count) {
    tips.push({
      id: 'videos',
      title: `Move ${s(files.videos.count, 'video')} to YouTube`,
      text: `Videos take ${fmtBytes(files.videos.bytes)}. A sermon or service already on YouTube can be linked instead of kept here.`,
      saves: Number(gb(files.videos.bytes).toFixed(2)),
      files: files.files.filter((x) => x.type === 'video').slice(0, 40),
    });
  }
  if (files.bigPhotos.count) {
    // A 2 MB+ photo shrinks to about a fifth at 1600 px wide.
    const saves = gb(files.bigPhotos.bytes) * 0.8;
    tips.push({
      id: 'photos',
      title: `Shrink ${s(files.bigPhotos.count, 'large photo')}`,
      text: `${s(files.bigPhotos.count, 'photo')} over 2 MB take ${fmtBytes(files.bigPhotos.bytes)}. Saved at 1600 px wide they would take about a fifth of that.`,
      saves: Number(saves.toFixed(2)),
      files: files.files.filter((x) => x.type === 'image' && x.bytes > 2e6).slice(0, 40),
    });
  }
  const top = files.folders[0];
  if (top && files.scannedBytes && top.bytes / files.scannedBytes > 0.4) {
    tips.push({
      id: 'folder',
      title: `Look through ${top.name}`,
      text: `This one folder holds ${Math.round((top.bytes / files.scannedBytes) * 100)}% of the space (${fmtBytes(top.bytes)}, ${s(top.files, 'file')}). Old or repeated uploads there are worth a look.`,
      saves: null,
      files: files.files.filter((x) => (x.folder ? x.folder.split('/')[0] : '(no folder)') === top.name).slice(0, 40),
    });
  }
  return tips.sort((a, b) => (b.saves || 0) - (a.saves || 0));
}

export function answerCloud(message, u, fc, files) {
  const q = String(message || '').toLowerCase();
  const limit = u.credits.limit || 25;
  if (has(/forecast|run out|pace|end of|next month|heading|ubos/, q)) {
    if (!fc?.ready) return 'I need readings on a few different days before I can say where this is heading. Each visit to this page saves one.';
    return `The credits are moving about ${fmtCredits(Math.abs(fc.perDay))} a day ${fc.perDay >= 0 ? 'up' : 'down'}. A month from now that is about ${fmtCredits(fc.inMonth)} of ${limit} (${fc.inMonthPct}%)${fc.daysToLimit !== null ? `, and the limit is about ${s(fc.daysToLimit, 'day')} away` : ''}.`;
  }
  if (has(/save|free|clean|reduce|lower|tipid|bawas/, q)) {
    const tips = cloudTips(files);
    if (!tips.length) return files ? 'I do not see anything large to move or shrink right now.' : 'Open "Ways to save" so I can look at the biggest files first.';
    return `Here is where to start: ${tips.map((t) => `${t.title}${t.saves ? ` (about ${fmtCredits(t.saves)} credits a month)` : ''}`).join('; ')}. Nothing is deleted from here; each one is a list for you to look through.`;
  }
  if (has(/folder|biggest|largest|space|storage|laki/, q)) {
    if (!files?.folders?.length) return `Storage is ${fmtBytes(u.storageBytes)} (${fmtCredits(u.storageCredits)} credits).`;
    return `Storage is ${fmtBytes(u.storageBytes)} (${fmtCredits(u.storageCredits)} credits). Biggest folders: ${files.folders.slice(0, 4).map((f) => `${f.name} ${fmtBytes(f.bytes)}`).join(', ')}.`;
  }
  if (has(/bandwidth|deliver|view|traffic/, q)) {
    return `Delivery this month is ${fmtBytes(u.bandwidthBytes)}, ${fmtCredits(u.bandwidthCredits)} credits. That is every photo and video people open on the site and app.`;
  }
  if (has(/transform|resiz|crop/, q)) {
    return `${u.transformations.toLocaleString('en-US')} transformations this month (${fmtCredits(u.transformationCredits)} credits). Each new size or crop of a picture counts once.`;
  }
  return `${cloudBrief(u, fc, files)} Ask me where the space goes, how to save, or when the credits run out.`;
}
