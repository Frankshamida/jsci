'use client';

// The role and ministry-position emblems drawn for User Management
// (canvas 3m8hDHNker2kAJCeYp2nXg, boards 8 and 9). Each role has its own
// shape, colour and symbol, so the emblems still read in black and white;
// every Ministry Member position shares the hexagon, with the colour for the
// team and the symbol for the job. No words on the emblem: the name is the
// tooltip and the screen-reader label.
//
// All geometry is worked out once, when this file loads, so drawing a row of
// emblems costs nothing but the SVG itself.

import { memo } from 'react';

const f = (n) => Math.round(n * 100) / 100;
const circ = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${r} ${r} 0 1 0 ${f(2 * r)} 0a${r} ${r} 0 1 0 ${f(-2 * r)} 0Z`;
const rrect = (x, y, w, h, r) => `M${f(x + r)} ${y}H${f(x + w - r)}A${r} ${r} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${r} ${r} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${r} ${r} 0 0 1 ${x} ${f(y + h - r)}V${f(y + r)}A${r} ${r} 0 0 1 ${f(x + r)} ${y}Z`;
const pts = (list) => `${list.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('')}Z`;
const ngon = (cx, cy, r, n, rot) => pts(Array.from({ length: n }, (_, i) => {
  const a = ((rot + (i * 360) / n) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}));
const star = (cx, cy, r1, r2, n) => pts(Array.from({ length: n * 2 }, (_, i) => {
  const r = i % 2 ? r2 : r1;
  const a = ((-90 + (i * 180) / n) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}));
const gear = (cx, cy, ro, ri, n) => {
  const out = [];
  const step = 360 / n;
  for (let i = 0; i < n; i += 1) {
    const a = -90 + i * step;
    [[a - step * 0.3, ri], [a - step * 0.17, ro], [a + step * 0.17, ro], [a + step * 0.3, ri]].forEach(([deg, r]) => {
      const rad = (deg * Math.PI) / 180;
      out.push([cx + r * Math.cos(rad), cy + r * Math.sin(rad)]);
    });
  }
  return pts(out);
};
// A rounded rectangle centred on (cx, cy), turned by deg.
const turnedRect = (cx, cy, L, W, r, deg) => {
  const a = (deg * Math.PI) / 180;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const hx = L / 2;
  const hy = W / 2;
  const out = [];
  [[hx - r, -hy + r, -90], [hx - r, hy - r, 0], [-hx + r, hy - r, 90], [-hx + r, -hy + r, 180]].forEach(([kx, ky, start]) => {
    for (let i = 0; i <= 4; i += 1) {
      const t = ((start + i * 22.5) * Math.PI) / 180;
      const x = kx + r * Math.cos(t);
      const y = ky + r * Math.sin(t);
      out.push([cx + x * ca - y * sa, cy + x * sa + y * ca]);
    }
  });
  return pts(out);
};
const NONE = 'M0 0';

/* ============================== Roles ============================== */

export const ROLE_KEYS = {
  Guest: 'guest', 'Church Member': 'church', 'Ministry Member': 'ministry', Pastor: 'pastor', Admin: 'admin', 'Super Admin': 'super',
};

const ROLE_SHAPES = {
  guest: { outer: circ(32, 30, 26), inner: circ(32, 30, 21.5), inset: circ(32, 30, 18), shine: 'M14.5 24.5A18 18 0 0 1 32 12.4A18 18 0 0 1 36 12.9A20 20 0 0 0 16.6 27Z' },
  church: { outer: rrect(6, 4, 52, 52, 15), inner: rrect(10.5, 8.5, 43, 43, 11), inset: rrect(14, 12, 36, 36, 8.5), shine: 'M14.5 22V20.5A8.5 8.5 0 0 1 23 12H34.5A28 28 0 0 0 16.5 23.5Z' },
  ministry: { outer: ngon(32, 30, 28, 6, -90), inner: ngon(32, 30, 23, 6, -90), inset: ngon(32, 30, 19, 6, -90), shine: 'M16.5 21.5L32 12.5L35.5 14.5A30 30 0 0 0 16.5 25Z' },
  pastor: { outer: 'M7 56V29A25 25 0 0 1 57 29V56Z', inner: 'M11.5 51.5V29A20.5 20.5 0 0 1 52.5 29V51.5Z', inset: 'M15 48V29.5A17 17 0 0 1 49 29.5V48Z', shine: 'M15.5 28A16.5 16.5 0 0 1 32 13A17 17 0 0 1 35.5 13.4A22 22 0 0 0 17.5 31Z' },
  admin: { outer: 'M32 4L56 11.5V29C56 43 46 52 32 58C18 52 8 43 8 29V11.5Z', inner: 'M32 8.8L51.5 14.8V29C51.5 40.5 43.3 48 32 53.2C20.7 48 12.5 40.5 12.5 29V14.8Z', inset: 'M32 12.6L48 17.6V29C48 38.6 41.4 44.9 32 49.4C22.6 44.9 16 38.6 16 29V17.6Z', shine: 'M16.5 18.3L32 13.4L35.4 14.5A30 30 0 0 0 16.5 24Z' },
  super: { outer: star(32, 30, 28.5, 24.8, 18), inner: circ(32, 30, 20.5), inset: circ(32, 30, 17.3), shine: 'M16.4 26A16 16 0 0 1 32 14A16 16 0 0 1 35 14.3A19 19 0 0 0 18.2 28.5Z' },
};

const ROLE_GLYPHS = {
  guest: { tf: 'translate(0 0)', fill: 'M32 36C32 29.5 27.5 25.5 20 25.5C20 32 24.5 36 32 36Z M32 31C32 23.5 36.5 19 45 19C45 26.5 40.5 31 32 31Z', stroke: 'M32 42V29M24.5 42H39.5', sw: 3.4, cut: NONE },
  church: { tf: 'translate(0 1.5)', fill: 'M21 43V30.5L32 22.5L43 30.5V43Z', stroke: 'M32 12.5V19.5M28.8 15.6H35.2', sw: 3.2, cut: `M28.5 43V37.5A3.5 3.5 0 0 1 35.5 37.5V43Z ${circ(32, 30.6, 2.1)}` },
  ministry: { tf: 'translate(0 0)', fill: 'M32 35C25 30 21.5 27 21.5 23C21.5 19.9 24 17.5 27 17.5C29.3 17.5 31 18.7 32 20.5C33 18.7 34.7 17.5 37 17.5C40 17.5 42.5 19.9 42.5 23C42.5 27 39 30 32 35Z', stroke: 'M17.5 33.5C20.5 39.5 25.5 42.5 32 42.5C38.5 42.5 43.5 39.5 46.5 33.5M17.5 33.5L15.6 29.8M46.5 33.5L48.4 29.8', sw: 3.4, cut: NONE },
  pastor: { tf: 'translate(2.6 2.2)', fill: NONE, stroke: 'M35 47V25C35 19.2 30.6 15.6 26 17C22.6 18 21.6 21.8 23.6 24.6', sw: 4.4, cut: NONE },
  admin: { tf: 'translate(0 0.5)', fill: gear(32, 30, 12.8, 9.6, 8), stroke: NONE, sw: 3, cut: circ(32, 30, 4.3) },
  super: { tf: 'translate(0 0)', fill: `M20.5 38.5L18.5 24L25.5 29.5L32 19.5L38.5 29.5L45.5 24L43.5 38.5Z ${rrect(20.5, 40.5, 23, 4, 1.6)} ${circ(18.5, 23.4, 2.3)} ${circ(32, 19, 2.3)} ${circ(45.5, 23.4, 2.3)}`, stroke: NONE, sw: 3, cut: circ(32, 33.6, 1.9) },
};

const WL = 'rgba(255, 255, 255, .45)';
const ROLE_COLORS = {
  guest: { rim: '#4A4D5E', rimStroke: '#4A4D5E', face: '#6B6F84', depth: '#2F3140', line: WL, glyph: '#FFFFFF' },
  church: { rim: '#0B5E57', rimStroke: '#0B5E57', face: '#0F8A7E', depth: '#073F3A', line: WL, glyph: '#FFFFFF' },
  ministry: { rim: '#1F4E9C', rimStroke: '#1F4E9C', face: '#2F67C8', depth: '#153670', line: WL, glyph: '#FFFFFF' },
  pastor: { rim: '#6B2E86', rimStroke: '#6B2E86', face: '#8A43A8', depth: '#4A1F5E', line: WL, glyph: '#FFFFFF' },
  admin: { rim: '#9A2449', rimStroke: '#9A2449', face: '#C2335F', depth: '#6B1832', line: WL, glyph: '#FFFFFF' },
  super: { rim: '#D9A514', rimStroke: '#A87B0E', face: '#1A1A2E', depth: '#7A5A10', line: 'rgba(255, 195, 0, .8)', glyph: '#FFC300' },
};

/**
 * A role's emblem. `role` is a role name ("Pastor"); a retired role draws as
 * a Guest's circle but keeps its own name in the tooltip.
 */
export const RoleEmblem = memo(function RoleEmblem({ role, size = 24, dark = false, title }) {
  const key = ROLE_KEYS[role] || 'guest';
  const px = Math.max(16, Math.min(320, Number(size) || 24));
  const detail = px >= 36;
  const s = ROLE_SHAPES[key];
  const g = ROLE_GLYPHS[key];
  const c = ROLE_COLORS[key];
  const label = title || role || 'Guest';
  return (
    <svg className="umx-emblem" width={px} height={px} viewBox="0 0 64 64" role="img" aria-label={label} focusable="false">
      <title>{label}</title>
      {detail && <path d={s.outer} transform="translate(0 2)" fill={dark ? 'rgba(0, 0, 0, .55)' : c.depth} stroke={dark ? 'rgba(0, 0, 0, .55)' : c.depth} strokeWidth="3" strokeLinejoin="round" />}
      <path d={s.outer} fill={c.rim} stroke={c.rimStroke} strokeWidth="3" strokeLinejoin="round" />
      <path d={s.inner} fill={c.face} stroke={c.face} strokeWidth="1.5" strokeLinejoin="round" />
      {detail && <path d={s.inset} fill="none" stroke={c.line} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={key === 'super' ? '0.1 2.6' : undefined} />}
      {detail && <path d={s.shine} fill="#FFFFFF" opacity={key === 'super' ? 0.08 : 0.14} />}
      <g transform={g.tf}>
        {g.fill !== NONE && <path d={g.fill} fill={c.glyph} />}
        {g.stroke !== NONE && <path d={g.stroke} fill="none" stroke={c.glyph} strokeWidth={px < 36 ? f(g.sw * 1.18) : g.sw} strokeLinecap="round" strokeLinejoin="round" />}
        {g.cut !== NONE && <path d={g.cut} fill={c.face} />}
      </g>
    </svg>
  );
});

/* ============================ Positions ============================ */

// position name -> [team, leads the team, symbol]
export const POSITIONS = {
  'Song Leader': ['singer', true, 'mic'],
  'Backup Singer': ['singer', false, 'notes'],
  'Music Director': ['musician', true, 'baton'],
  Keyboard: ['musician', false, 'keys'],
  Bass: ['musician', false, 'bass'],
  Drummer: ['musician', false, 'drum'],
  Guitarist: ['musician', false, 'guitar'],
  'Head Dancer': ['dancer', true, 'tambourine'],
  Dancer: ['dancer', false, 'tambourine'],
  'Media Head': ['media', true, 'screen'],
  Lyrics: ['media', false, 'lyrics'],
  'Media Live': ['media', false, 'live'],
  Graphics: ['media', false, 'pen'],
  Technical: ['media', false, 'mixer'],
  'Social Media': ['media', false, 'chat'],
  'Head Usher': ['usher', true, 'handshake'],
  Usher: ['usher', false, 'handshake'],
  'Schedule Plotter': ['duty', false, 'calendar'],
};

export const TEAM_LABELS = {
  singer: 'Singers', musician: 'Musicians', dancer: 'Dancers', media: 'Media', usher: 'Ushers', duty: 'Duty',
};

const TEAM_COLORS = {
  singer: { rim: '#A54A0F', face: '#E06A1F', depth: '#6E300A' },
  musician: { rim: '#3F3290', face: '#5B4BC4', depth: '#2A2163' },
  dancer: { rim: '#8E2370', face: '#C23B98', depth: '#5E1749' },
  media: { rim: '#0C6A85', face: '#1592B5', depth: '#08475A' },
  usher: { rim: '#1F6636', face: '#2F8F4E', depth: '#144424' },
  duty: { rim: '#2E3A4B', face: '#4A5A70', depth: '#1E2632' },
};

const HEX = { outer: ngon(32, 30, 28, 6, -90), inner: ngon(32, 30, 23, 6, -90), inset: ngon(32, 30, 19, 6, -90), shine: 'M16.5 21.5L32 12.5L35.5 14.5A30 30 0 0 0 16.5 25Z' };
const LEAD_STAR = star(32, 5.8, 7.4, 3.3, 5);
const HEART = 'M32 34.5C27.5 31.3 25.5 29.2 25.5 26.6C25.5 24.6 27 23.1 29 23.1C30.3 23.1 31.4 23.8 32 24.9C32.6 23.8 33.7 23.1 35 23.1C37 23.1 38.5 24.6 38.5 26.6C38.5 29.2 36.5 31.3 32 34.5Z';

const tambourine = (() => {
  const cx = 29.5;
  const cy = 26.5;
  const R = 10.5;
  const at = (deg) => { const a = (deg * Math.PI) / 180; return [f(cx + R * Math.cos(a)), f(cy + R * Math.sin(a))]; };
  const jingles = [24, 96, 168, 240, 312].map(at);
  return {
    tf: 'translate(1 0)',
    soft: circ(cx, cy, 9),
    fill: jingles.map(([x, y]) => circ(x, y, 3.4)).join(' '),
    stroke: `${circ(cx, cy, R)} M34.75 35.6C37 39.5 41.5 37.5 44 41M34.75 35.6C35 40 39 41 38.5 45.5`,
    cut: jingles.map(([x, y]) => circ(x, y, 1.3)).join(' '),
    sw: 3,
  };
})();

const handshake = (() => {
  const deg = -32;
  const a = (deg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const L0 = [19.5, 36];
  const R0 = [44.5, 36];
  const onL = (d, o) => [L0[0] + ux * d - uy * o, L0[1] + uy * d + ux * o];
  const onR = (d, o) => [R0[0] - ux * d - uy * o, R0[1] + uy * d - ux * o];
  const hA = onL(9.6, 0);
  const hB = onR(12.6, 0);
  const handB = turnedRect(hB[0], hB[1], 18.6, 9.5, 3.2, 180 - deg);
  const at = (P) => `${f(P[0])} ${f(P[1])}`;
  const fingers = [-2.4, 0, 2.4].map((o) => `M${at(onR(14.5, o))}L${at(onR(21.2, o))}`).join('');
  const thumb = `M${at(onR(15, 4.75))}C${at(onR(13.2, 1.6))} ${at(onR(11, 1.4))} ${at(onR(9.6, 1.6))}Q${at(onR(7, 1.4))} ${at(onR(6.8, 3.6))}`;
  return {
    tf: 'translate(0 -1)',
    fill: `${turnedRect(L0[0], L0[1], 5, 11.5, 1.2, deg)} ${turnedRect(R0[0], R0[1], 5, 11.5, 1.2, 180 - deg)} ${turnedRect(hA[0], hA[1], 12.2, 9.5, 3.2, deg)}`,
    ring: handB,
    top: handB,
    line: fingers + thumb,
    sw: 3,
  };
})();

const POSITION_GLYPHS = {
  mic: { tf: 'translate(0 1.5)', fill: rrect(27.5, 13.5, 9, 16, 4.5), stroke: 'M22.5 25.5C22.5 31.5 26.7 35.5 32 35.5C37.3 35.5 41.5 31.5 41.5 25.5M32 35.5V42M27 42.5H37', sw: 3.2 },
  notes: { tf: 'translate(0 0)', fill: `${circ(24, 39, 3.8)} ${circ(38.5, 35.5, 3.8)} M27.6 19.5L42.1 16V21L27.6 24.5Z`, stroke: 'M27.6 38.5V19.5M42.1 35V16', sw: 3 },
  baton: { tf: 'translate(0 1)', fill: circ(20.5, 41.5, 3.6), stroke: 'M22.5 39.5L41.5 20.5M44.5 27.5Q46.6 25 46.8 21.5M36.5 13.5Q33 13.8 30.5 15.8', sw: 3 },
  keys: { tf: 'translate(0 -0.5)', fill: rrect(16, 19, 32, 23, 3.2), cut: `${rrect(22.4, 19, 4.2, 12.5, 1)} ${rrect(29.9, 19, 4.2, 12.5, 1)} ${rrect(37.4, 19, 4.2, 12.5, 1)} M23.9 31.5H25.1V42H23.9Z M31.4 31.5H32.6V42H31.4Z M38.9 31.5H40.1V42H38.9Z`, sw: 3 },
  bass: { tf: 'translate(-1.5 0.5)', fill: `${circ(23.5, 23.5, 3.6)} ${circ(44.5, 21, 2.2)} ${circ(44.5, 29.5, 2.2)}`, stroke: 'M22.5 23.5C22.5 18.5 26.5 16 30.5 16C36.5 16 39.5 20.5 39.5 25.5C39.5 33 33.5 39 23 43.5', sw: 3.4 },
  drum: { tf: 'translate(0 3)', fill: `${circ(21, 13.8, 2.3)} ${circ(43, 13.8, 2.3)}`, stroke: 'M19 27.5A13 4.8 0 1 0 45 27.5A13 4.8 0 1 0 19 27.5ZM19 27.5V37M45 27.5V37M19 37A13 4.8 0 0 0 45 37M28 22.6L21.5 14.5M36 22.6L42.5 14.5', sw: 3 },
  guitar: { tf: 'translate(-2 -0.5)', fill: `${circ(26.5, 38, 7.6)} ${circ(33, 31.5, 5.6)} ${circ(46.6, 17.9, 2.8)}`, stroke: 'M35 29.5L45.2 19.3', cut: circ(28.5, 36, 2.4), sw: 3.4 },
  tambourine,
  screen: { tf: 'translate(0 -0.5)', fill: 'M29 22.5L37.5 27.5L29 32.5Z', stroke: `${rrect(16, 16.5, 32, 22, 3.5)} M28 44H36M32 38.5V44`, sw: 3 },
  lyrics: { tf: 'translate(-0.5 -1)', fill: circ(41.6, 40.4, 3.3), stroke: 'M17 21H39M17 28.5H35M17 36H31M44.6 40V27L48.5 28.8', sw: 3.2 },
  live: { tf: 'translate(0 0)', fill: `${rrect(14.5, 21, 24, 18, 3.5)} M40 27L49.5 21.5V38.5L40 33Z`, cut: circ(21, 27, 2.3), sw: 3 },
  pen: { tf: 'translate(0 0)', fill: `M32 12.5L42.5 25L36.5 41.5H27.5L21.5 25Z ${rrect(26.5, 43.5, 11, 3.5, 1.2)}`, cut: `${circ(32, 28, 2.8)} M31.3 13.5H32.7V27H31.3Z`, sw: 3 },
  mixer: { tf: 'translate(0 0)', stroke: 'M23 15.5V44.5M32 15.5V44.5M41 15.5V44.5', top: `${rrect(18.5, 22, 9, 5.5, 1.8)} ${rrect(27.5, 33, 9, 5.5, 1.8)} ${rrect(36.5, 19, 9, 5.5, 1.8)}`, sw: 2.6 },
  chat: { tf: 'translate(0 -1)', fill: 'M19 17.5H45A4 4 0 0 1 49 21.5V35A4 4 0 0 1 45 39H30L22.5 45V39H19A4 4 0 0 1 15 35V21.5A4 4 0 0 1 19 17.5Z', cut: HEART, sw: 3 },
  handshake,
  calendar: { tf: 'translate(0 0)', stroke: `${rrect(16, 18, 32, 26, 4)} M16 26H48M24.5 14V21M39.5 14V21M25.5 35L30 39.5L39 30.5`, sw: 3 },
};

/** "Song Leader · leads the team" */
export const positionTitle = (position) => `${position}${POSITIONS[position]?.[1] ? ' · leads the team' : ''}`;

/** A Ministry Member position's emblem: the hexagon in the team's colour. */
export const PositionEmblem = memo(function PositionEmblem({ position, size = 24, dark = false }) {
  const [team, lead, glyph] = POSITIONS[position] || POSITIONS['Backup Singer'];
  const px = Math.max(16, Math.min(320, Number(size) || 24));
  const detail = px >= 36;
  const c = TEAM_COLORS[team];
  const g = POSITION_GLYPHS[glyph];
  const label = positionTitle(position);
  const line = lead ? 'rgba(255, 195, 0, .95)' : 'rgba(255, 255, 255, .45)';
  return (
    <svg className="umx-emblem" width={px} height={px} viewBox="0 0 64 64" role="img" aria-label={label} focusable="false">
      <title>{label}</title>
      {detail && <path d={HEX.outer} transform="translate(0 2)" fill={dark ? 'rgba(0, 0, 0, .55)' : c.depth} stroke={dark ? 'rgba(0, 0, 0, .55)' : c.depth} strokeWidth="3" strokeLinejoin="round" />}
      <path d={HEX.outer} fill={c.rim} stroke={c.rim} strokeWidth="3" strokeLinejoin="round" />
      <path d={HEX.inner} fill={c.face} stroke={c.face} strokeWidth="1.5" strokeLinejoin="round" />
      {(detail || lead) && <path d={HEX.inset} fill="none" stroke={line} strokeWidth={lead ? (detail ? 1.8 : 2.6) : 1.3} strokeLinejoin="round" />}
      {detail && <path d={HEX.shine} fill="#FFFFFF" opacity="0.14" />}
      <g transform={g.tf}>
        {g.soft && <path d={g.soft} fill="#FFFFFF" opacity="0.3" />}
        {g.fill && <path d={g.fill} fill="#FFFFFF" />}
        {g.stroke && <path d={g.stroke} fill="none" stroke="#FFFFFF" strokeWidth={px < 36 ? f(g.sw * 1.18) : g.sw} strokeLinecap="round" strokeLinejoin="round" />}
        {g.ring && <path d={g.ring} fill="none" stroke={c.face} strokeWidth="2.4" strokeLinejoin="round" />}
        {g.top && <path d={g.top} fill="#FFFFFF" />}
        {g.cut && <path d={g.cut} fill={c.face} />}
        {g.line && <path d={g.line} fill="none" stroke={c.face} strokeWidth={px < 36 ? 1.6 : 1.2} strokeLinecap="round" strokeLinejoin="round" />}
      </g>
      {lead && <path d={LEAD_STAR} fill="#FFC300" stroke="#8A6410" strokeWidth="1.3" strokeLinejoin="round" />}
    </svg>
  );
});
