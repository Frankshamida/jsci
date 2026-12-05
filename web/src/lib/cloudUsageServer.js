// ============================================================
// Cloudinary Usage, server side (Dashboard > Reports & Logs > Cloudinary Usage).
// SERVER ONLY: reads the Cloudinary keys and writes with the service-role client.
//
//   readUsage({ fresh })   this month's credits, storage, bandwidth and
//                          transformations; one shared read per 5 minutes, and
//                          each read saves the day's figures (readHistory)
//   readHistory(days)      one saved reading per day, oldest first
//   forecast(history, u)   where the credits are heading, from those readings
//   readFiles()            the largest files, and what folders they are in
//   readAlerts / saveAlerts / checkAlerts   the 75% and 90% warnings
//
// Cloudinary's Admin API allows about 500 calls an hour on the free plan, so
// everything here is cached and nothing is asked for twice in a few minutes.
// ============================================================

import { getCloudinaryConfig } from '@/lib/cloudinary';
import { cached, cacheGet, cacheInvalidate } from '@/lib/serverCache';
import { supabaseAdmin } from '@/lib/supabase';
import { getUserRoles } from '@/lib/permissions';
import { emailReady, sendEmail } from '@/lib/mailer';
import { addDaysKey, fmtBytes, fmtCredits, manilaDay, monthKey } from '@/lib/reportsLogs';

export const FREE_CREDITS = 25;
const USAGE_KEY = 'cloudinary:usage';
const FILES_KEY = 'cloudinary:files';
const USAGE_TTL_MS = 5 * 60 * 1000;
const FILES_TTL_MS = 30 * 60 * 1000;
const SNAPSHOTS = 'cloudinary_usage_daily';
const ALERTS_KEY = 'cloudinary_alerts';
export const BIG_PHOTO_BYTES = 2 * 1000 * 1000;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const missingTable = (e) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message || ''));

function apiAuth() {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  return { cloudName, header: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` };
}

async function fetchUsage() {
  const { cloudName, header } = apiAuth();
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/usage`, { headers: { Authorization: header }, cache: 'no-store' });
  if (!res.ok) {
    const err = new Error(`Cloudinary did not answer (${res.status}). Please try again in a few minutes.`);
    err.status = res.status;
    throw err;
  }
  const u = await res.json();
  // On the free plan every metric draws from ONE monthly credit allowance
  // (1 credit ~ 1 GB stored, 1 GB delivered, or 1,000 transformations).
  const usage = {
    plan: u?.plan || null,
    lastUpdated: u?.last_updated || null,
    credits: {
      usage: num(u?.credits?.usage),
      limit: num(u?.credits?.limit) || FREE_CREDITS,
      usedPercent: num(u?.credits?.used_percent),
    },
    storageBytes: num(u?.storage?.usage || u?.storage_usage || u?.storage?.usage_bytes),
    storageCredits: num(u?.storage?.credits_usage),
    bandwidthBytes: num(u?.bandwidth?.usage || u?.bandwidth_usage || u?.bandwidth?.usage_bytes),
    bandwidthCredits: num(u?.bandwidth?.credits_usage),
    // A COUNT of transformations, not credits.
    transformations: num(u?.transformations?.usage || u?.transformations_usage),
    transformationCredits: num(u?.transformations?.credits_usage),
    assets: num(u?.resources),
    imageMaxBytes: num(u?.media_limits?.image_max_size_bytes),
    videoMaxBytes: num(u?.media_limits?.video_max_size_bytes),
    readAt: new Date().toISOString(),
  };
  await saveSnapshot(usage);
  return usage;
}

/** This month's usage. fresh: skip the 5-minute copy (the page's "Check again"). */
export async function readUsage({ fresh = false } = {}) {
  if (fresh) cacheInvalidate(USAGE_KEY);
  return cached(USAGE_KEY, USAGE_TTL_MS, fetchUsage);
}

// One row per Manila day, overwritten through the day so it ends on the
// day's last reading. Before supabase/migrations/reports_logs.sql is run the
// table is missing, and the page simply has no history yet.
async function saveSnapshot(u) {
  try {
    await supabaseAdmin.from(SNAPSHOTS).upsert({
      day: manilaDay(),
      credits_used: u.credits.usage,
      credits_limit: u.credits.limit,
      storage_bytes: Math.round(u.storageBytes),
      bandwidth_bytes: Math.round(u.bandwidthBytes),
      transformations: Math.round(u.transformations),
      storage_credits: u.storageCredits,
      bandwidth_credits: u.bandwidthCredits,
      transformation_credits: u.transformationCredits,
      assets: Math.round(u.assets),
      saved_at: new Date().toISOString(),
    }, { onConflict: 'day' });
  } catch { /* history is a nice-to-have; the page still shows today */ }
}

/** { ready, rows } - rows oldest first; ready false before the migration. */
export async function readHistory(days = 120) {
  const { data, error } = await supabaseAdmin.from(SNAPSHOTS).select('*')
    .gte('day', addDaysKey(manilaDay(), -days)).order('day', { ascending: true });
  if (error) return { ready: !missingTable(error), rows: [] };
  return {
    ready: true,
    rows: (data || []).map((r) => ({
      day: r.day,
      credits: num(r.credits_used),
      limit: num(r.credits_limit) || FREE_CREDITS,
      storageBytes: num(r.storage_bytes),
      bandwidthBytes: num(r.bandwidth_bytes),
      transformations: num(r.transformations),
      assets: num(r.assets),
    })),
  };
}

/**
 * Where the credits are heading, from the last two weeks of daily readings:
 * the change per day, the credits a month from now at that pace, and how many
 * days are left before the limit (null when the use is flat or falling).
 * Needs readings on at least 3 days, two or more days apart.
 */
export function forecast(rows, usage) {
  const recent = rows.filter((r) => r.day >= addDaysKey(manilaDay(), -14));
  if (recent.length < 3) return { ready: false, readings: recent.length };
  const first = recent[0];
  const last = recent[recent.length - 1];
  const span = Math.round((Date.parse(`${last.day}T00:00:00Z`) - Date.parse(`${first.day}T00:00:00Z`)) / 86400000);
  if (span < 2) return { ready: false, readings: recent.length };
  const now = usage?.credits?.usage ?? last.credits;
  const limit = usage?.credits?.limit || last.limit || FREE_CREDITS;
  const perDay = (last.credits - first.credits) / span;
  const inMonth = Math.max(0, now + perDay * 30);
  return {
    ready: true,
    readings: recent.length,
    perDay: Number(perDay.toFixed(3)),
    inMonth: Number(inMonth.toFixed(2)),
    inMonthPct: Math.round((inMonth / limit) * 100),
    daysToLimit: perDay > 0.0005 ? Math.max(0, Math.floor((limit - now) / perDay)) : null,
    storagePerDay: Math.round((last.storageBytes - first.storageBytes) / span),
  };
}

// ---- The largest files ----
// Cloudinary's search, largest first, two pages of 500: enough to show where
// nearly all the space goes without walking the whole library.
async function searchPage(cursor) {
  const { cloudName, header } = apiAuth();
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/resources/search`, {
    method: 'POST',
    headers: { Authorization: header, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expression: '', sort_by: [{ bytes: 'desc' }], max_results: 500, ...(cursor ? { next_cursor: cursor } : {}) }),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error?.message || `Cloudinary's file search did not answer (${res.status}).`);
    err.status = res.status;
    throw err;
  }
  return json;
}

const folderOf = (r) => {
  const f = r.asset_folder ?? r.folder;
  if (typeof f === 'string') return f;
  const id = String(r.public_id || '');
  return id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '';
};

async function fetchFiles() {
  const list = [];
  let cursor = null;
  let total = null;
  for (let i = 0; i < 2; i += 1) {
    const page = await searchPage(cursor);
    total = num(page.total_count) || total;
    list.push(...(page.resources || []));
    cursor = page.next_cursor;
    if (!cursor) break;
  }
  const files = list.map((r) => ({
    id: String(r.public_id || ''),
    name: String(r.display_name || r.public_id || '').split('/').pop(),
    folder: folderOf(r),
    type: r.resource_type || 'image',
    format: r.format || '',
    bytes: num(r.bytes),
    width: num(r.width) || null,
    height: num(r.height) || null,
    seconds: num(r.duration) || null,
    created: r.created_at || r.uploaded_at || null,
    url: r.secure_url || r.url || '',
  }));
  const top = new Map();
  files.forEach((f) => {
    const key = f.folder ? f.folder.split('/')[0] : '(no folder)';
    const t = top.get(key) || { name: key, bytes: 0, files: 0 };
    t.bytes += f.bytes;
    t.files += 1;
    top.set(key, t);
  });
  const sum = (xs) => xs.reduce((t, f) => t + f.bytes, 0);
  const videos = files.filter((f) => f.type === 'video');
  const bigPhotos = files.filter((f) => f.type === 'image' && f.bytes > BIG_PHOTO_BYTES);
  return {
    readAt: new Date().toISOString(),
    totalFiles: total ?? files.length,
    scanned: files.length,
    scannedBytes: sum(files),
    folders: [...top.values()].sort((a, b) => b.bytes - a.bytes),
    videos: { count: videos.length, bytes: sum(videos) },
    bigPhotos: { count: bigPhotos.length, bytes: sum(bigPhotos) },
    files,
  };
}

export const readFiles = () => cached(FILES_KEY, FILES_TTL_MS, fetchFiles);
export const filesCached = () => cacheGet(FILES_KEY) || null;

// ---- Warnings at 75% and 90% ----

const DEFAULT_ALERTS = { at75: true, at90: true, sent: {} };

export async function readAlerts() {
  try {
    const { data, error } = await supabaseAdmin.from('system_settings').select('value').eq('key', ALERTS_KEY).maybeSingle();
    if (error || !data?.value || typeof data.value !== 'object') return { ...DEFAULT_ALERTS };
    return { ...DEFAULT_ALERTS, ...data.value, sent: data.value.sent && typeof data.value.sent === 'object' ? data.value.sent : {} };
  } catch {
    return { ...DEFAULT_ALERTS };
  }
}

async function writeAlerts(value, actorId = null) {
  const { error } = await supabaseAdmin.from('system_settings').upsert({
    key: ALERTS_KEY,
    value,
    description: 'Cloudinary Usage: warn the Super Admin at 75% and 90% of the monthly credits',
    updated_by: actorId,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'key' });
  if (error) throw error;
}

export async function saveAlerts({ at75, at90 }, actorId) {
  const now = await readAlerts();
  const next = { ...now, at75: !!at75, at90: !!at90 };
  await writeAlerts(next, actorId);
  return { at75: next.at75, at90: next.at90 };
}

/**
 * Once a month per threshold: a bell notice to every active Super Admin, and
 * an email when email is set up. Marked as sent BEFORE sending, so two pages
 * reading at the same moment cannot both send it.
 */
export async function checkAlerts(usage) {
  const limit = usage?.credits?.limit || FREE_CREDITS;
  const used = usage?.credits?.usage || 0;
  const share = (used / limit) * 100;
  if (share < 75) return null;
  const s = await readAlerts();
  const cycle = monthKey(manilaDay());
  const sent = Array.isArray(s.sent[cycle]) ? s.sent[cycle] : [];
  const due = [90, 75].find((t) => share >= t && s[`at${t}`] && !sent.includes(t));
  if (!due) return null;
  // Older months are dropped; 90% also counts as the 75% warning.
  await writeAlerts({ ...s, sent: { [cycle]: [...new Set([...sent, due, ...(due === 90 ? [75] : [])])] } });

  const { data: users } = await supabaseAdmin.from('users').select('id, email, firstname, role, additional_roles, is_active');
  const supers = (users || []).filter((u) => u.is_active !== false && getUserRoles(u).includes('Super Admin'));
  const title = `Cloudinary is at ${Math.floor(share)}% of its monthly credits`;
  const message = `${fmtCredits(used)} of ${limit} credits used (storage ${fmtBytes(usage.storageBytes)}). Open Reports & Logs > Cloudinary Usage to see what takes the space.`;
  if (supers.length) {
    await supabaseAdmin.from('notifications')
      .insert(supers.map((u) => ({ user_id: u.id, title, message, type: 'warning', link: 'cloudinary-usage' })))
      .then(() => null, () => null);
  }
  if (emailReady()) {
    await Promise.all(supers.filter((u) => u.email).map((u) => sendEmail({
      to: u.email,
      subject: title,
      text: `Hi ${u.firstname || 'there'},\n\n${message}\n\nIf new uploads start failing, the credits have run out for the month.`,
      html: `<p>Hi ${u.firstname || 'there'},</p><p>${message}</p><p>If new uploads start failing, the credits have run out for the month.</p>`,
    }).catch(() => null)));
  }
  return due;
}
