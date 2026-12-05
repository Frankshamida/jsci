#!/usr/bin/env node
// Give the Super Admin or an Admin account a fresh start for a new person,
// WITHOUT losing anything the account has done.
//
//   node scripts/reset-staff-account.mjs <details.json>           a dry run: shows what would change
//   node scripts/reset-staff-account.mjs <details.json> --apply   does it
//
// The account is NOT deleted or replaced: it keeps its id and member number,
// so every record that points at it (payments recorded, check-ins, rooms,
// verifications, posts, the audit log ... about 150 columns in 80 tables)
// now belongs to the new person. What changes:
//
//   new      first and last name, email, password
//   cleared  birthday, life verse, profile photo, signature, emergency
//            contact, member ID card, Permissions Control access password,
//            Google sign-in link, security answer, chat presence, start page
//   off      RFID cards held by the account (switched off, not deleted:
//            the old holder's card stops working, its history stays)
//   renamed  names saved beside the work ("recorded by Super Admin", the
//            audit log, "added by") now read the new name, wherever they
//            equal the old name exactly. Records about the person themselves
//            (gifts they gave, events they attended) keep the old name.
//   kept     role, ministry, positions, event permissions, Event Committee
//
// Browsers still signed in to the account are signed out on their next check
// (the dashboard compares the email it signed in with: api/profile/me).
//
// details.json (keep it OUTSIDE the repository, delete it when done):
//   {
//     "accounts": [
//       { "account": "jsci@superadmin.com",
//         "firstname": "Juan", "lastname": "Dela Cruz",
//         "email": "juan@example.com",
//         "password": "" }
//     ]
//   }
// "account" is the account as it is now: its email, member number (JSCI-00004)
// or id. Leave "password" empty and a strong one is made and written back into
// details.json as "new_password". Nothing is ever printed.
//
// Before anything is written, everything it changes is saved to
// <D:\JSCI\supabase-backups>\staff-reset_<date>_<time>\backup.json (it holds
// the old password hash: keep it private). Only Admin and Super Admin
// accounts can be reset here.
//
//   node scripts/reset-staff-account.mjs --undo <backup.json>
// puts the accounts, their cards and the saved names back as they were.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..');

function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

const env = { ...readEnvFile(path.join(webRoot, '.env.local')), ...process.env };
const BASE = String(env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!BASE || !KEY) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in web/.env.local.');
  process.exit(1);
}

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const UNDO = args.includes('--undo');
const detailsFile = args.find((a) => !a.startsWith('--'));
if (!detailsFile) {
  console.error('Usage: node scripts/reset-staff-account.mjs <details.json> [--apply]\n       node scripts/reset-staff-account.mjs --undo <backup.json>');
  process.exit(1);
}

// ---------------------------------------------------------------- the API --
async function api(pathAndQuery, { method = 'GET', body, prefer } = {}) {
  const res = await fetch(`${BASE}/rest/v1/${pathAndQuery}`, {
    method,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const err = new Error(`${method} ${pathAndQuery.split('?')[0]}: ${res.status} ${data?.message || text}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const q = encodeURIComponent;
// An exact, case-blind match for a name in a PostgREST ilike filter. Its
// wildcards are escaped; PostgREST's own * wildcard cannot be, so a name with
// one is matched exactly as written instead.
const nameFilter = (name) => (name.includes('*')
  ? `eq.${q(name)}`
  : `ilike.${q(name.replace(/[\\%_]/g, (c) => `\\${c}`))}`);

// ----------------------------------------------------------------- undo --
// Everything back from a backup.json this script wrote: the account row as it
// was, its cards on again, each renamed row's old name (by row id).
async function undo() {
  const backup = JSON.parse(fs.readFileSync(detailsFile, 'utf8'));
  for (const a of backup.accounts || []) {
    const { id, ...row } = a.user;
    await api(`users?id=eq.${id}`, { method: 'PATCH', body: row, prefer: 'return=minimal' });
    for (const c of a.cards || []) {
      await api(`rfid_cards?id=eq.${c.id}`, { method: 'PATCH', body: { is_active: true }, prefer: 'return=minimal' });
    }
    let restored = 0;
    let skipped = 0;
    for (const r of a.renames || []) {
      for (const old of r.rows) {
        if (!old.id) { skipped += 1; continue; }
        await api(`${r.table}?id=eq.${old.id}`, { method: 'PATCH', body: { [r.nameCol]: old[r.nameCol] }, prefer: 'return=minimal' });
        restored += 1;
      }
    }
    console.log(`Put back: ${a.user.member_id} ${a.user.firstname} ${a.user.lastname} <${a.user.email}>, ${(a.cards || []).length} card(s) on, ${restored} saved name(s)${skipped ? ` (${skipped} without a row id left as they are)` : ''}.`);
  }
  return 0;
}

// ------------------------------------------------------------ the details --
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAFF = ['Admin', 'Super Admin'];
const cleanName = (s) => String(s || '').trim().replace(/\s+/g, ' ');
const fullName = (u) => [u.firstname, u.lastname].map(cleanName).filter(Boolean).join(' ');
const makePassword = () => crypto.randomBytes(12).toString('base64url'); // 16 characters

// --------------------------------------------------- where names are kept --
// Name columns saved beside a "who did it" id, found from the API's own
// description of the tables so new tables are covered too. A name column
// <x>_name pairs with <x>, <x>_id or <x>_user_id in the same table; a few
// are spelled differently and listed here.
const EXTRA_PAIRS = {
  'announcements.author_name': 'author',
  'care_people.assigned_name': 'assigned_to',
  'registration_verification_logs.verifier_name': 'actor_id',
};
// About the person, not something they did: left as they are.
const PERSONAL = new Set(['birthday_greetings.celebrant_name', 'giving_gifts.donor_name']);
// "Who did it" columns that hold a name and no id at all.
const NAME_ONLY = [
  'event_registrations.added_by', 'registration_id_queue.requested_by', 'registration_id_queue.found_by',
  'lineup_substitutes.reviewed_by', 'lineup_swaps.reviewed_by', 'lineup_excuses.reviewed_by',
  'schedules.submitted_by', 'isom_content.updated_by', 'terms_conditions.updated_by',
  'paw_song_checks.ok_by', 'paw_song_checks.asked_by',
];

async function nameColumns() {
  const spec = await api('', { prefer: undefined });
  const defs = spec?.definitions || {};
  const pairs = [];
  for (const [table, def] of Object.entries(defs)) {
    if (table === 'users' || /_backup$|_view$|_counts$/.test(table)) continue;
    const props = def.properties || {};
    if (!Object.values(props).some((p) => /Primary Key/.test(p.description || ''))) continue; // a view
    for (const [col, p] of Object.entries(props)) {
      if (!col.endsWith('_name') || p.format !== 'text') continue;
      const key = `${table}.${col}`;
      if (PERSONAL.has(key)) continue;
      const base = col.slice(0, -'_name'.length);
      const idCol = EXTRA_PAIRS[key] || [base, `${base}_id`, `${base}_user_id`].find((c) => c in props);
      if (idCol) pairs.push({ table, idCol, nameCol: col });
    }
  }
  const nameOnly = NAME_ONLY
    .map((k) => k.split('.'))
    .filter(([table, col]) => defs[table]?.properties?.[col])
    .map(([table, col]) => ({ table, nameCol: col }));
  return { pairs, nameOnly, hasPk: (t) => 'id' in (defs[t]?.properties || {}) };
}

// ------------------------------------------------------------- the work --
const ACCOUNT_COLUMNS = 'id, member_id, firstname, lastname, email, role, additional_roles, status, is_active';

async function findAccount(ref) {
  const r = String(ref || '').trim();
  const filter = /^[0-9a-f-]{36}$/i.test(r) ? `id=eq.${r}`
    : /^JSCI-\d+$/i.test(r) ? `member_id=eq.${q(r.toUpperCase())}`
      : `email=eq.${q(r.toLowerCase())}`;
  const rows = await api(`users?select=*&${filter}`);
  return rows?.[0] || null;
}

async function planFor(entry, columns) {
  const problems = [];
  const account = await findAccount(entry.account);
  if (!account) return { problems: [`No account matches "${entry.account}".`] };
  const roles = [account.role, ...(account.additional_roles || [])];
  if (!roles.some((r) => STAFF.includes(r))) problems.push(`${account.email} is a ${account.role}: only Admin and Super Admin accounts are reset here.`);

  const next = {
    firstname: cleanName(entry.firstname),
    lastname: cleanName(entry.lastname),
    email: String(entry.email || '').trim().toLowerCase(),
  };
  if (!next.firstname || !next.lastname) problems.push('First and last name are both needed.');
  if (!EMAIL.test(next.email)) problems.push(`"${entry.email || ''}" is not an email address.`);
  const password = String(entry.password || '');
  if (password && password.length < 8) problems.push('The password needs at least 8 characters (or leave it empty to have one made).');

  if (EMAIL.test(next.email) && next.email !== String(account.email).toLowerCase()) {
    const taken = await api(`users?select=id&email=eq.${q(next.email)}&id=neq.${account.id}`);
    if (taken?.length) problems.push(`Another account already uses ${next.email}.`);
  }
  if (next.firstname && next.lastname) {
    const twins = await api(`users?select=id,email&firstname=${nameFilter(next.firstname)}&lastname=${nameFilter(next.lastname)}&id=neq.${account.id}`);
    if (twins?.length) problems.push(`Another account is already named ${next.firstname} ${next.lastname} (${twins[0].email}).`);
  }

  const oldName = fullName(account);
  const newName = `${next.firstname} ${next.lastname}`;
  const renames = [];
  if (oldName && oldName.toLowerCase() !== newName.toLowerCase()) {
    for (const { table, idCol, nameCol } of columns.pairs) {
      const sel = columns.hasPk(table) ? `id,${nameCol}` : nameCol;
      try {
        const rows = await api(`${table}?select=${sel}&${idCol}=eq.${q(account.id)}&${nameCol}=${nameFilter(oldName)}`);
        if (rows?.length) renames.push({ table, nameCol, filter: `${idCol}=eq.${q(account.id)}&${nameCol}=${nameFilter(oldName)}`, rows });
      } catch (e) { if (e.status !== 400 && e.status !== 404) throw e; }
    }
    for (const { table, nameCol } of columns.nameOnly) {
      const sel = columns.hasPk(table) ? `id,${nameCol}` : nameCol;
      try {
        const rows = await api(`${table}?select=${sel}&${nameCol}=${nameFilter(oldName)}`);
        if (rows?.length) renames.push({ table, nameCol, filter: `${nameCol}=${nameFilter(oldName)}`, rows });
      } catch (e) { if (e.status !== 400 && e.status !== 404) throw e; }
    }
  }
  const cards = await api(`rfid_cards?select=id,uid,label,is_active&user_id=eq.${account.id}&is_active=is.true`).catch(() => []);
  return { account, next, password, oldName, newName, renames, cards: cards || [], problems };
}

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
const backupRoot = path.resolve(env.SUPABASE_BACKUP_DIR || path.resolve(webRoot, '..', '..', 'supabase-backups'));

// One run: read the details, show the plan, and with --apply carry it out.
async function reset() {
  const details = JSON.parse(fs.readFileSync(detailsFile, 'utf8'));
  const wanted = Array.isArray(details.accounts) ? details.accounts : [];
  if (!wanted.length) {
    console.error(`${detailsFile} has no "accounts".`);
    return 1;
  }

  const columns = await nameColumns();
  const plans = [];
  for (const entry of wanted) plans.push({ entry, ...(await planFor(entry, columns)) });

  // The same account twice, or two accounts given the same new email or name.
  const seen = new Map();
  for (const p of plans) {
    for (const [what, value] of [['account', p.account?.id], ['email', p.next?.email], ['name', p.newName?.toLowerCase()]]) {
      if (!value) continue;
      const k = `${what}:${value}`;
      if (seen.has(k)) p.problems.push(`Listed twice in ${path.basename(detailsFile)} (same ${what}).`);
      seen.set(k, true);
    }
  }

  console.log(APPLY ? '\nRESETTING' : '\nDRY RUN - nothing is written. Add --apply to do it.');
  for (const p of plans) {
    console.log(`\n== ${p.account ? `${p.account.member_id}  ${p.account.role}  ${p.oldName} <${p.account.email}>` : p.entry.account}`);
    if (p.account) {
      console.log(`   becomes   ${p.newName} <${p.next.email}>, ${p.password ? 'the password in the details file' : 'a new password (written to the details file)'}`);
      console.log('   cleared   birthday, life verse, photo, signature, emergency contact, ID card, access password, Google link, security answer');
      console.log(`   RFID      ${p.cards.length ? p.cards.map((c) => `${c.label || 'card'} ${c.uid}`).join(', ') + ' -> switched off' : 'no active cards'}`);
      const total = p.renames.reduce((n, r) => n + r.rows.length, 0);
      console.log(`   renamed   ${total} saved name${total === 1 ? '' : 's'} "${p.oldName}" -> "${p.newName}"`);
      p.renames.forEach((r) => console.log(`               ${r.table}.${r.nameCol}: ${r.rows.length}`));
    }
    p.problems.forEach((m) => console.log(`   PROBLEM   ${m}`));
  }

  if (plans.some((p) => p.problems.length)) {
    console.log('\nNothing was changed. Fix the problems above in the details file and run it again.');
    return 1;
  }
  if (!APPLY) return 0;

  // ---------------------------------------------------------------- apply --
  const backupDir = path.join(backupRoot, `staff-reset_${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.join(backupDir, 'backup.json');
  fs.writeFileSync(backupFile, JSON.stringify({
    made: now.toISOString(),
    note: 'What scripts/reset-staff-account.mjs changed, as it was before. Holds old password hashes: keep private.',
    accounts: plans.map((p) => ({ user: p.account, cards: p.cards, renames: p.renames.map(({ table, nameCol, rows }) => ({ table, nameCol, rows })) })),
  }, null, 2));
  console.log(`\nBackup saved: ${backupFile}`);

  for (const p of plans) {
    const password = p.password || makePassword();
    const update = {
      ...p.next,
      password: await bcrypt.hash(password, 12),
      security_question: 'Set by admin',
      security_answer: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 12),
      google_id: null,
      birthdate: null,
      life_verse: null,
      profile_picture: null,
      admin_access_password: null,
      signature_url: null,
      signature_path: null,
      signature_name: null,
      signature_updated_at: null,
      emergency_name: null,
      emergency_phone: null,
      id_code: null,
      id_issued_at: null,
      id_valid_until: null,
      id_lost_at: null,
      default_dashboard: null,
      chat_is_online: false,
      chat_last_seen: null,
      hub_last_seen_at: null,
      last_login: null,
      status: 'Verified',
      is_active: true,
      updated_at: new Date().toISOString(),
    };
    await api(`users?id=eq.${p.account.id}`, { method: 'PATCH', body: update, prefer: 'return=minimal' });
    if (!p.password) p.entry.new_password = password;

    for (const c of p.cards) {
      await api(`rfid_cards?id=eq.${c.id}`, { method: 'PATCH', body: { is_active: false }, prefer: 'return=minimal' });
    }
    let renamed = 0;
    for (const r of p.renames) {
      const done = await api(`${r.table}?${r.filter}`, { method: 'PATCH', body: { [r.nameCol]: p.newName }, prefer: 'return=representation' });
      renamed += done?.length || 0;
    }
    console.log(`Done: ${p.account.member_id} is now ${p.newName} <${p.next.email}>. ${p.cards.length} card(s) switched off, ${renamed} saved name(s) updated.`);
  }

  // New passwords go into the details file, never on screen.
  if (plans.some((p) => !p.password)) {
    fs.writeFileSync(detailsFile, JSON.stringify(details, null, 2));
    console.log(`New passwords were written into ${detailsFile} ("new_password"). Sign in, change them in My Profile, then delete that file.`);
  }
  return 0;
}

// The exit code is set, not forced with process.exit(): on Windows, Node can
// crash on a forced exit while a request's connection is still closing.
process.exitCode = await (UNDO ? undo() : reset());
