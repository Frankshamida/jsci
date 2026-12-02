// ============================================================
// The event ID template: the "Miracle Working God" ID, drawn by code, in any
// colour palette and with any event's words.
//
// The original (public/id_template/Front_ID_Template.png) is one picture with
// its words baked in. This draws the same card - same size, same white panel,
// same metallic ribbon, the names where the original prints them - so a
// service or an event gets an ID of its own:
//
//   top     the small spaced line above the panel   CHRISTIAN HEALING CONFERENCE 2026
//   role    the big word on the ribbon              DELEGATE
//   title   the event, under the panel              Miracle Working God
//   verse   up to three spaced lines                ...And the power of the Lord was present to heal them.
//   ref     the verse's reference                   LUKE 5:17
//   palette one of ID_PALETTES                      crimson
//
// Used by the attendance name screen (/event-attendance-display). Card units
// are 250 x 353 (lib/idCard.js); `scale` only multiplies the resolution.
// ============================================================

import { ID_W, ID_H, loadIdFonts, drawIdNames } from '@/lib/idCard';

// ---- The palettes ----
// Each is the original's recipe in other colours:
//   night  the darkest corners        deep   the shadowed bands
//   base   the card's main colour     glow   the light falling from the top left
//   metal  ribbon and bottom strip: dark, mid, light (the shine)
//   ink    the names                  accent the screen's highlight (titles, icons)
export const ID_PALETTES = [
  {
    key: 'crimson', name: 'Crimson', hint: 'Miracle Working God',
    night: '#3d0000', deep: '#7a0604', base: '#a80d05', glow: '#d0260f',
    metal: ['#8f0d0d', '#c0393b', '#f6a0a0'], ink: '#000000', accent: '#ff9b8a', accent2: '#d0260f',
  },
  {
    key: 'gold', name: 'Church Gold', hint: 'Joyful Sound',
    night: '#1f1402', deep: '#5a3f07', base: '#8f6912', glow: '#c9971f',
    metal: ['#6f520c', '#b48a24', '#f8e3a0'], ink: '#1f1402', accent: '#f5c542', accent2: '#c8960f',
  },
  {
    key: 'royal', name: 'Royal Blue', hint: 'Bible Study',
    night: '#020a26', deep: '#0a1f66', base: '#1237a8', glow: '#2f63e3',
    metal: ['#0f2a72', '#3a63c4', '#b3cbfb'], ink: '#050d26', accent: '#9fbfff', accent2: '#3b6fe6',
  },
  {
    key: 'violet', name: 'Royal Violet', hint: 'Youth',
    night: '#14032b', deep: '#3a0c70', base: '#5c1ca6', glow: '#8a46dc',
    metal: ['#43137f', '#7a3fc4', '#dcc2fc'], ink: '#12042a', accent: '#d2b4ff', accent2: '#9452e8',
  },
  {
    key: 'emerald', name: 'Emerald', hint: 'Outreach',
    night: '#011a10', deep: '#04452b', base: '#077448', glow: '#16a467',
    metal: ['#075233', '#1d8a5a', '#aaf0cb'], ink: '#021a10', accent: '#8cebbd', accent2: '#19b273',
  },
  {
    key: 'sunrise', name: 'Sunrise', hint: 'Thanksgiving',
    night: '#2b0b00', deep: '#7f2800', base: '#c24c08', glow: '#f2861c',
    metal: ['#9c3a08', '#dd6a1a', '#ffd3a6'], ink: '#2b0b00', accent: '#ffbf80', accent2: '#f07a1c',
  },
  {
    key: 'rose', name: 'Rose', hint: 'Women’s ministry',
    night: '#2e0016', deep: '#6f0b3e', base: '#a9155a', glow: '#e04689',
    metal: ['#8a1047', '#c7377a', '#ffc2dd'], ink: '#2a0014', accent: '#ffadd2', accent2: '#e04689',
  },
  {
    key: 'midnight', name: 'Midnight', hint: 'Formal',
    night: '#050608', deep: '#15181f', base: '#272c37', glow: '#465066',
    metal: ['#2f343f', '#6b7383', '#eef1f6'], ink: '#0b0d12', accent: '#d9dee8', accent2: '#8d97ab',
  },
];

export const paletteOf = (key) => ID_PALETTES.find((p) => p.key === key) || ID_PALETTES[0];

// The Miracle Working God card, word for word - what the template is copied from.
export const MIRACLE_WORKING_GOD = {
  palette: 'crimson',
  top: 'CHRISTIAN HEALING CONFERENCE 2026',
  role: 'DELEGATE',
  title: 'Miracle Working God',
  verse: '...And the power of the Lord was present to heal them.',
  ref: 'LUKE 5:17',
};

// A starting card for each of the church's gatherings (lib/serviceTimes.js
// names). Changed on the screen itself; these are only the first look.
const CHURCH = 'JOYFUL SOUND CHURCH INTERNATIONAL';
const STARTERS = {
  'Worship Service': { palette: 'gold', top: CHURCH, role: 'MEMBER', title: 'Worship Service', verse: '...Let us go into the house of the LORD.', ref: 'PSALM 122:1' },
  'Bible Study': { palette: 'royal', top: CHURCH, role: 'MEMBER', title: 'Bible Study', verse: 'Thy word is a lamp unto my feet, and a light unto my path.', ref: 'PSALM 119:105' },
  'Youth Fellowship': { palette: 'violet', top: CHURCH, role: 'YOUTH', title: 'Youth Fellowship', verse: '...Be thou an example of the believers.', ref: '1 TIMOTHY 4:12' },
};
const SPECIAL_STARTER = { palette: 'crimson', top: CHURCH, role: 'MEMBER', title: 'Special Gathering', verse: '...There am I in the midst of them.', ref: 'MATTHEW 18:20' };
// The Attendance desk's name for a gathering outside the regular week.
STARTERS['Special gathering'] = SPECIAL_STARTER;

/** The first look of a gathering's ID, by its name ("Worship Service"). */
export const starterTemplate = (serviceName) => ({ ...(STARTERS[serviceName] || { ...SPECIAL_STARTER, title: serviceName || SPECIAL_STARTER.title }) });

export const TEMPLATE_FIELDS = ['palette', 'top', 'role', 'title', 'verse', 'ref'];
/** A template with every field a string, cut to a length the card can hold. */
export function cleanTemplate(t, fallback = MIRACLE_WORKING_GOD) {
  const limits = { palette: 20, top: 48, role: 14, title: 40, verse: 140, ref: 24 };
  const out = {};
  TEMPLATE_FIELDS.forEach((k) => {
    const v = t && typeof t[k] === 'string' ? t[k] : fallback[k];
    out[k] = String(v ?? '').slice(0, limits[k]);
  });
  if (!ID_PALETTES.some((p) => p.key === out.palette)) out.palette = fallback.palette;
  return out;
}

// ---- Fonts ----
// The original's words are Poppins; the ribbon word is Montserrat Black; the
// names stay Montserrat 700 / 400 (lib/idCard.js loads those).
const SERIF_FREE = 'Poppins';
const RIBBON_FONT = 'Montserrat';
let fontsReady = null;
function loadTemplateFonts() {
  if (typeof document === 'undefined') return Promise.resolve();
  if (fontsReady) return fontsReady;
  const sheet = new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@900&family=Poppins:wght@300;400;700&display=block';
    link.onload = resolve;
    link.onerror = resolve;
    document.head.appendChild(link);
  });
  fontsReady = Promise.all([loadIdFonts(), sheet])
    .then(() => Promise.all([
      document.fonts.load(`900 20px ${RIBBON_FONT}`),
      document.fonts.load(`300 10px ${SERIF_FREE}`),
      document.fonts.load(`400 10px ${SERIF_FREE}`),
      document.fonts.load(`700 10px ${SERIF_FREE}`),
    ]))
    .catch(() => undefined);
  return fontsReady;
}

// ---- Drawing helpers ----
const rgba = (hex, a) => {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// Letter-spaced text, drawn a character at a time (canvas letterSpacing is
// not in every browser yet). Returns the width it takes.
function spacedWidth(ctx, text, spacing) {
  const chars = [...String(text)];
  if (!chars.length) return 0;
  return chars.reduce((w, c) => w + ctx.measureText(c).width, 0) + spacing * (chars.length - 1);
}
function drawSpaced(ctx, text, cx, y, spacing) {
  const chars = [...String(text)];
  let x = cx - spacedWidth(ctx, text, spacing) / 2;
  ctx.textAlign = 'left';
  chars.forEach((c) => { ctx.fillText(c, x, y); x += ctx.measureText(c).width + spacing; });
}

// The biggest size (down to `min`) at which one line fits `maxW`.
function fitOne(ctx, text, font, max, min, maxW, em = 0) {
  for (let s = max; s >= min; s -= 0.25) {
    ctx.font = font(s);
    if (spacedWidth(ctx, text, em * s) <= maxW) return s;
  }
  ctx.font = font(min);
  return min;
}

// Words into at most `maxLines` spaced lines, shrinking only as needed.
function fitLines(ctx, text, font, max, min, maxW, em, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { size: max, lines: [] };
  const wrapAt = (s, width) => {
    const lines = [];
    let line = '';
    for (const w of words) {
      if (spacedWidth(ctx, w, em * s) > width) return null;
      const next = line ? `${line} ${w}` : w;
      if (spacedWidth(ctx, next, em * s) <= width) line = next;
      else { lines.push(line); line = w; }
    }
    if (line) lines.push(line);
    return lines;
  };
  for (let s = max; s >= min; s -= 0.25) {
    ctx.font = font(s);
    const lines = wrapAt(s, maxW);
    if (!lines || lines.length > maxLines) continue;
    // Balanced: the narrowest width that still takes as many lines, so the
    // last line is never one word left on its own ("...midst of / them.").
    let best = lines;
    for (let w = maxW - 2; lines.length > 1 && w >= maxW * 0.55; w -= 2) {
      const tryLines = wrapAt(s, w);
      if (!tryLines || tryLines.length !== lines.length) break;
      best = tryLines;
    }
    return { size: s, lines: best };
  }
  ctx.font = font(min);
  return { size: min, lines: [words.join(' ')] };
}

// ---- The card ----
// Positions are the original's, measured off the 1416 x 2000 template and
// brought down to 250 x 353.
const PANEL = { x: 34.1, y: 88.3, w: 181.6, h: 176.3, r: 28 };
const RIBBON = { x: 19.8, y: 114.2, w: 210.4, h: 37.3 };
const STRIP = { y: 344, h: 9 };
const TEXT_W = 178;
// The columns the original's background is made of.
const COLUMNS = [0, 30.4, 77.7, 125, 172.3, 219.8, 250];

function drawBackground(ctx, p) {
  // Dark top and bottom, the colour in the middle.
  let g = ctx.createLinearGradient(0, 0, 0, ID_H);
  g.addColorStop(0, p.night);
  g.addColorStop(0.16, p.deep);
  g.addColorStop(0.42, p.base);
  g.addColorStop(0.84, p.base);
  g.addColorStop(1, p.deep);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ID_W, ID_H);

  // Light from the top left, shadow towards the top right.
  g = ctx.createRadialGradient(ID_W * 0.2, ID_H * 0.3, 4, ID_W * 0.2, ID_H * 0.3, ID_W * 0.95);
  g.addColorStop(0, rgba(p.glow, 0.55));
  g.addColorStop(1, rgba(p.glow, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ID_W, ID_H);
  g = ctx.createLinearGradient(0, ID_H, ID_W, 0);
  g.addColorStop(0.45, rgba(p.night, 0));
  g.addColorStop(1, rgba(p.night, 0.55));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ID_W, ID_H);

  // The tall rounded columns, each a shade apart, set at different heights.
  const tops = [-30, 16, -14, 22, -6, 34];
  const shades = [0.1, -0.11, 0.07, -0.13, 0.06, -0.09];
  for (let i = 0; i < COLUMNS.length - 1; i += 1) {
    const x = COLUMNS[i], w = COLUMNS[i + 1] - x;
    for (const [dy, h] of [[tops[i], 150], [tops[i] + 170, 200]]) {
      const s = shades[i] * (dy > 60 ? -1 : 1);
      const col = s > 0 ? p.glow : p.night;
      g = ctx.createLinearGradient(0, dy, 0, dy + h);
      g.addColorStop(0, rgba(col, Math.abs(s) * 1.6));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      roundRect(ctx, x + 0.4, dy, w - 0.8, h, 13);
      ctx.fill();
    }
  }

  // The slanted facets running down to the right.
  ctx.save();
  for (const [x, y, w, a] of [[0, 118, 30.4, 0.16], [0, 216, 30.4, 0.12], [219.8, 106, 30.2, 0.14], [219.8, 228, 30.2, 0.1], [30.4, 292, 47.3, 0.1], [172.3, 300, 47.5, 0.1]]) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + w * 0.5);
    ctx.lineTo(x + w, y + w * 0.5 + 46);
    ctx.lineTo(x, y + 46);
    ctx.closePath();
    g = ctx.createLinearGradient(x, y, x, y + 46);
    g.addColorStop(0, rgba(p.glow, a));
    g.addColorStop(1, rgba(p.glow, 0));
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();

  // Darker under the words at the bottom, so they read.
  g = ctx.createLinearGradient(0, 270, 0, STRIP.y);
  g.addColorStop(0, rgba(p.night, 0));
  g.addColorStop(1, rgba(p.night, 0.18));
  ctx.fillStyle = g;
  ctx.fillRect(0, 270, ID_W, STRIP.y - 270);
}

// A metallic band: dark, a shine, dark again, a second shine - slanted.
function metalGradient(ctx, x, y, w, h, [dark, mid, light]) {
  const g = ctx.createLinearGradient(x, y + h, x + w, y + w * 0.18);
  g.addColorStop(0, dark);
  g.addColorStop(0.14, light);
  g.addColorStop(0.27, mid);
  g.addColorStop(0.44, dark);
  g.addColorStop(0.62, light);
  g.addColorStop(0.76, mid);
  g.addColorStop(0.9, light);
  g.addColorStop(1, dark);
  return g;
}

/**
 * Draws a themed ID front onto `canvas`: the template's colours and words,
 * the attendee's names in the panel. Resolves with the names' layout.
 */
export async function drawTemplateFront(canvas, template, { lastName = '', firstName = '' } = {}, scale = 1) {
  await loadTemplateFonts();
  const t = cleanTemplate(template);
  const p = paletteOf(t.palette);
  canvas.width = Math.round(ID_W * scale);
  canvas.height = Math.round(ID_H * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.textBaseline = 'alphabetic';

  drawBackground(ctx, p);

  // The top line.
  if (t.top.trim()) {
    const top = t.top.trim().toUpperCase();
    const s = fitOne(ctx, top, (n) => `300 ${n}px ${SERIF_FREE}`, 7.2, 4.5, TEXT_W, 0.165);
    ctx.fillStyle = '#ffffff';
    drawSpaced(ctx, top, ID_W / 2, 66, 0.165 * s);
  }

  // The white panel, with a soft shadow.
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, PANEL.r);
  ctx.fill();
  ctx.restore();

  // The ribbon across it, and its word.
  if (t.role.trim()) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1.5;
    ctx.fillStyle = metalGradient(ctx, RIBBON.x, RIBBON.y, RIBBON.w, RIBBON.h, p.metal);
    ctx.fillRect(RIBBON.x, RIBBON.y, RIBBON.w, RIBBON.h);
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(RIBBON.x, RIBBON.y, RIBBON.w, 0.6);

    const role = t.role.trim().toUpperCase();
    const s = fitOne(ctx, role, (n) => `900 ${n}px ${RIBBON_FONT}`, 28.5, 12, 150, -0.03);
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 1.6;
    ctx.shadowOffsetX = 0.5;
    ctx.shadowOffsetY = 0.8;
    ctx.fillStyle = '#ffffff';
    // Capitals only: centred on the ribbon by their cap height.
    drawSpaced(ctx, role, ID_W / 2, RIBBON.y + RIBBON.h / 2 + s * 0.36, -0.03 * s);
    ctx.restore();
  }

  // The words under the panel, from the bottom up: reference, verse, title.
  // As narrow as the original's two lines, so a verse breaks the way it does.
  const verse = fitLines(ctx, t.verse, (n) => `400 ${n}px ${SERIF_FREE}`, 7.4, 5, 152, 0.2, 3);
  const verseLh = 10 * (verse.size / 7.4);
  let y = 322.5;
  ctx.fillStyle = '#ffffff';
  if (t.ref.trim()) {
    const ref = t.ref.trim().toUpperCase();
    const s = fitOne(ctx, ref, (n) => `700 ${n}px ${SERIF_FREE}`, 7.2, 5, TEXT_W, 0.25);
    drawSpaced(ctx, ref, ID_W / 2, y, 0.25 * s);
    y -= verseLh * 0.9;
  }
  if (verse.lines.length) {
    ctx.font = `400 ${verse.size}px ${SERIF_FREE}`;
    for (let i = verse.lines.length - 1; i >= 0; i -= 1) {
      drawSpaced(ctx, verse.lines[i], ID_W / 2, y, 0.2 * verse.size);
      y -= verseLh;
    }
    y += 0.2;
  }
  if (t.title.trim()) {
    const title = t.title.trim();
    // Room above for a three-line verse: the title never runs into the panel.
    const room = y - (PANEL.y + PANEL.h) - 4;
    const s = Math.min(fitOne(ctx, title, (n) => `700 ${n}px ${SERIF_FREE}`, 14.6, 8, TEXT_W, -0.01), Math.max(8, room / 0.78));
    ctx.font = `700 ${s}px ${SERIF_FREE}`;
    drawSpaced(ctx, title, ID_W / 2, y, -0.01 * s);
  }

  // The shining strip along the bottom.
  const g = ctx.createLinearGradient(0, 0, ID_W, 0);
  g.addColorStop(0, p.metal[0]);
  g.addColorStop(0.3, p.metal[2]);
  g.addColorStop(0.5, '#ffffff');
  g.addColorStop(0.7, p.metal[2]);
  g.addColorStop(1, p.metal[0]);
  ctx.fillStyle = g;
  ctx.fillRect(0, STRIP.y, ID_W, STRIP.h);

  // The names, where the original prints them.
  return drawIdNames(ctx, { lastName, firstName }, p.ink);
}
