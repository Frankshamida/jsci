// Who may open a dashboard page, said the way a person would say it - for the
// screen that turns somebody away ("This page is for Pastors and Admins") and
// for Please sign in ("...to open Messages"). Reads SECTION_ACCESS, so it can
// never disagree with the rule that actually decides.

import { ROLES, SECTION_ACCESS, getSidebarMenu } from '@/lib/permissions';

// Sections whose address is not their own name (see SECTION_PATHS in the dashboard).
const PATH_TO_SECTION = { 'accommodation-desk': 'accommodation', 'live-services': 'live' };

const listOf = (items) => (items.length <= 1
  ? items.join('')
  : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

const MENUS = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PASTOR, ROLES.MINISTRY_MEMBER, ROLES.CHURCH_MEMBER];

/** The name the sidebar gives a section: 'attendance-management' -> 'Attendance'. */
export function sectionLabel(section) {
  for (const role of MENUS) {
    try {
      const item = getSidebarMenu(role).find((i) => i.section === section);
      if (item?.label) return item.label;
    } catch { /* a menu that cannot be built for this role */ }
  }
  const words = String(section || '').replace(/-/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : 'This page';
}

/** The dashboard section an address opens, or '' when it is not one. */
export function sectionAt(path) {
  const slug = String(path || '').split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  if (!slug || slug.includes('/')) return '';
  const section = PATH_TO_SECTION[slug] || slug;
  return SECTION_ACCESS[section] ? section : '';
}

/** "Pastors and Admins", "Admins and the Head Usher", "the Super Admin". */
export function whoCanOpen(section) {
  const rule = SECTION_ACCESS[section];
  if (!rule) return 'other accounts';
  const parts = (rule.roles || []).map((r) => `${r}s`);
  if (rule.ministries?.length) parts.push(`the ${listOf(rule.ministries)} team${rule.ministries.length > 1 ? 's' : ''}`);
  if (rule.modules?.length) parts.push('the lineup team');
  if (rule.eventTypes) parts.push('event organizers');
  if (rule.positions?.length) parts.push(`the ${listOf(rule.positions)}`);
  return parts.length ? listOf(parts) : 'the Super Admin';
}

/** "a Church Member", "an Admin". */
export const withArticle = (word) => `${/^[aeiou]/i.test(String(word || '')) ? 'an' : 'a'} ${word}`;
