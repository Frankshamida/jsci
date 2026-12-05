// A receipt as a picture (PNG): "Save receipt" in Check my registration, and
// the Gift QR card on a giving receipt. Drawn on a canvas from the same data
// the Receipt component draws (components/receipts/Receipt.jsx), so the QR in
// it is sharp and big enough to be read back when the picture is uploaded.
//
// On a phone the share sheet opens (its "Save Image" puts it in Photos);
// elsewhere the picture downloads. Browser only.

import { receiptBrand, receiptClosing } from '@/lib/receiptKit';

const INK = '#1a1a2e';
const GOLD = '#926C15';
const MUTED = '#6B6B7B';
const RULE = '#F0E9DA';
const MONO = "ui-monospace, 'SFMono-Regular', Consolas, Menlo, monospace";
const TONES = {
  ok: ['#E7F4EC', '#1E6A3A', '#2E8B57', '#9CCFAE'],
  wait: ['#FFF3D1', '#7A5200', '#D49A00', '#EFD27A'],
  part: ['#F6EEDB', '#6B500F', GOLD, '#E2CF9F'],
  fail: ['#FCE8E6', '#9B2C1F', '#C8412F', '#F0B4AC'],
  gone: ['#EEEEF2', '#4A4A58', '#8A8A99', '#D3D3DC'],
};

const loadImg = (src) => new Promise((resolve) => {
  if (!src) { resolve(null); return; }
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Lines of `text` that fit `width` (at most `max`, the last shortened with "…").
function lines(g, text, width, max = 6) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const out = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (g.measureText(test).width > width && line) {
      out.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) out.push(line);
  if (out.length > max) {
    const kept = out.slice(0, max);
    let last = kept[max - 1];
    while (last && g.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    kept[max - 1] = `${last}…`;
    return kept;
  }
  // One word longer than the width (a long reference): cut it to fit.
  return out.map((l) => {
    if (g.measureText(l).width <= width) return l;
    let cut = l;
    while (cut && g.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
    return `${cut}…`;
  });
}

function fontFamily() {
  try { return getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif'; } catch { return 'system-ui, sans-serif'; }
}

// The header: logo, the name, its letter-spaced line, and the line under.
function drawHeader(g, F, b, logo, cx, y, logoSize = 56) {
  if (logo) g.drawImage(logo, cx - logoSize / 2, y, logoSize, logoSize);
  y += logoSize + 10;
  g.textAlign = 'center';
  g.fillStyle = INK;
  g.font = b.mode === 'platform' ? `800 23px ${F}` : `700 19px ${F}`;
  const nameW = g.measureText(b.name).width;
  g.fillText(b.name, cx, y + 18);
  y += 26;
  // The small line, spread as wide as the name.
  const chars = String(b.sub).toUpperCase().split('');
  g.font = `600 9.5px ${F}`;
  g.fillStyle = GOLD;
  if (chars.length > 1) {
    const widths = chars.map((c) => g.measureText(c).width);
    const gap = Math.max(0, (nameW - widths.reduce((a, w) => a + w, 0)) / (chars.length - 1));
    let x = cx - nameW / 2;
    g.textAlign = 'left';
    chars.forEach((c, i) => { g.fillText(c, x, y + 9); x += widths[i] + gap; });
    g.textAlign = 'center';
  }
  y += 18;
  g.fillStyle = MUTED;
  g.font = `400 12px ${F}`;
  g.fillText(b.line, cx, y + 10);
  return y + 16;
}

function drawOrnament(g, left, right, y) {
  const cx = (left + right) / 2;
  g.fillStyle = '#E6D6AE';
  g.fillRect(left, y, cx - left - 10, 1);
  g.fillRect(cx + 10, y, right - cx - 10, 1);
  g.save();
  g.translate(cx, y + 0.5);
  g.rotate(Math.PI / 4);
  g.fillStyle = GOLD;
  g.fillRect(-3, -3, 6, 6);
  g.restore();
}

function drawPill(g, F, text, tone, cx, y) {
  const [bg, fg, dot, border] = TONES[tone] || TONES.ok;
  g.font = `600 12.5px ${F}`;
  const w = g.measureText(text).width + 39;
  const x = cx - w / 2;
  roundRect(g, x, y, w, 26, 13);
  g.fillStyle = bg;
  g.fill();
  g.strokeStyle = border;
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = dot;
  g.beginPath();
  g.arc(x + 14, y + 13, 3.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = fg;
  g.textAlign = 'left';
  g.fillText(text, x + 25, y + 17.5);
  g.textAlign = 'center';
  return y + 26;
}

function qrBox(g, img, x, y, size, pad, radius) {
  roundRect(g, x, y, size, size, radius);
  g.fillStyle = '#FFFFFF';
  g.fill();
  g.strokeStyle = '#ECE3CF';
  g.lineWidth = 1;
  g.stroke();
  if (img) {
    g.imageSmoothingEnabled = false;
    g.drawImage(img, x + pad, y + pad, size - pad * 2, size - pad * 2);
    g.imageSmoothingEnabled = true;
  }
}

/** Draw a receipt (Receipt.jsx's data) on a canvas. */
export async function drawReceipt(r, brand) {
  const b = brand && brand.name ? brand : receiptBrand(brand);
  try { await document.fonts?.ready; } catch { /* the fallback font is fine */ }
  const F = fontFamily();
  const [logo, qr] = await Promise.all([loadImg('/assets/LOGO.png'), loadImg(r.qrSrc)]);

  const S = 2; // drawn at twice the size, for sharp text and a sharp QR
  const W = 440;
  const P = 36;
  const L = P;
  const R = W - P;
  const CX = W / 2;
  const work = document.createElement('canvas');
  work.width = W * S;
  work.height = 2600 * S;
  const g = work.getContext('2d');
  g.scale(S, S);
  g.textBaseline = 'alphabetic';

  let y = drawHeader(g, F, b, logo, CX, P);
  y += 18;
  drawOrnament(g, L, R, y);
  y += 26;

  // Kind and number.
  g.textAlign = 'left';
  g.fillStyle = GOLD;
  g.font = `600 11px ${F}`;
  const kind = String(r.kind || 'Receipt').toUpperCase();
  let kx = L;
  for (const ch of kind) { g.fillText(ch, kx, y + 10); kx += g.measureText(ch).width + 1.76; }
  if (r.no) {
    g.textAlign = 'right';
    g.fillStyle = INK;
    g.font = `400 12.5px ${MONO}`;
    g.fillText(`No. ${r.no}`, R, y + 10);
  }
  y += 14;

  // Amount, words, what for, status.
  g.textAlign = 'center';
  y += 22;
  g.fillStyle = INK;
  g.font = `500 46px ${F}`;
  g.fillText(String(r.amount || ''), CX, y + 40);
  y += 50;
  if (r.words) {
    g.fillStyle = '#5C5C6C';
    g.font = `italic 400 12.5px ${F}`;
    for (const l of lines(g, r.words, R - L, 2)) { g.fillText(l, CX, y + 14); y += 17; }
    y += 2;
  }
  if (r.purpose) {
    g.fillStyle = '#3A3A4A';
    g.font = `400 15px ${F}`;
    for (const l of lines(g, r.purpose, R - L, 2)) { g.fillText(l, CX, y + 16); y += 20; }
  }
  if (r.status) y = drawPill(g, F, r.status, r.tone, CX, y + 8);
  y += 20;

  if (r.band) {
    g.font = `400 12.5px ${F}`;
    const text = lines(g, r.band.text, R - L - 28, 4);
    const h = 24 + (r.band.title ? 18 : 0) + text.length * 18;
    roundRect(g, L, y, R - L, h, 12);
    g.fillStyle = '#FFF8E3';
    g.fill();
    g.strokeStyle = '#F0DFAA';
    g.stroke();
    g.textAlign = 'left';
    let by = y + 12;
    if (r.band.title) { g.fillStyle = '#6E4E00'; g.font = `600 13px ${F}`; g.fillText(r.band.title, L + 14, by + 12); by += 18; }
    g.fillStyle = '#5A4A1E';
    g.font = `400 12.5px ${F}`;
    for (const l of text) { g.fillText(l, L + 14, by + 13); by += 18; }
    y += h + 14;
  }

  // Details.
  for (const row of (r.rows || []).filter((x) => x && x.value != null && x.value !== '')) {
    g.fillStyle = RULE;
    g.fillRect(L, y, R - L, 1);
    g.textAlign = 'left';
    g.fillStyle = MUTED;
    g.font = `400 12.5px ${F}`;
    const lw = g.measureText(row.label).width;
    g.fillText(row.label, L, y + 26);
    g.textAlign = 'right';
    g.fillStyle = INK;
    g.font = row.mono ? `400 12.5px ${MONO}` : `500 13.5px ${F}`;
    const vals = lines(g, String(row.value), R - L - lw - 16, 2);
    vals.forEach((l, i) => g.fillText(l, R, y + 26 + i * 18));
    y += 38 + (vals.length - 1) * 18;
  }

  // What was paid for, and the totals.
  const items = r.items || [];
  if (items.length) {
    g.fillStyle = RULE;
    g.fillRect(L, y + 4, R - L, 1);
    y += 18;
    g.textAlign = 'left';
    g.fillStyle = MUTED;
    g.font = `600 10.5px ${F}`;
    g.fillText(String(r.itemsTitle || 'Paid for').toUpperCase(), L, y + 10);
    y += 22;
    for (const it of items) {
      g.textAlign = 'left';
      g.fillStyle = INK;
      g.font = `500 13.5px ${F}`;
      g.fillText(lines(g, it.name, R - L - 110, 1)[0] || '', L, y + 13);
      g.textAlign = 'right';
      g.font = `400 13.5px ${F}`;
      g.fillText(String(it.amount || ''), R, y + 13);
      y += 18;
      if (it.sub) {
        g.textAlign = 'left';
        g.fillStyle = MUTED;
        g.font = `400 12px ${F}`;
        g.fillText(lines(g, it.sub, R - L - 110, 1)[0] || '', L, y + 12);
        y += 16;
      }
      y += 10;
    }
  }
  const totals = r.totals || [];
  if (totals.length) {
    y += 4;
    g.fillStyle = INK;
    g.fillRect(L, y, R - L, 1.5);
    y += 10;
    for (const t of totals) {
      g.fillStyle = t.strong ? INK : '#4A4A5A';
      g.font = t.strong ? `600 16px ${F}` : `400 13.5px ${F}`;
      g.textAlign = 'left';
      g.fillText(t.label, L, y + 16);
      g.textAlign = 'right';
      g.fillText(String(t.value), R, y + 16);
      y += t.strong ? 27 : 24;
    }
  }

  // The big QR.
  if (r.qrBig) {
    y += 18;
    g.fillStyle = RULE;
    g.fillRect(L, y, R - L, 1);
    y += 18;
    qrBox(g, qr, CX - 116, y, 232, 20, 16);
    y += 232 + 8;
    g.textAlign = 'center';
    if (r.qrCode) {
      g.fillStyle = INK;
      g.font = `500 18px ${MONO}`;
      g.fillText(r.qrCode, CX, y + 20);
      y += 30;
    }
    if (r.qrLabel) {
      g.fillStyle = '#5C5C6C';
      g.font = `400 12px ${F}`;
      for (const l of lines(g, r.qrLabel, 300, 3)) { g.fillText(l, CX, y + 14); y += 17; }
    }
  }

  // Footer: the closing line, and the corner QR when there is one.
  y += 18;
  g.strokeStyle = '#E2D2A6';
  g.setLineDash([4, 3]);
  g.beginPath();
  g.moveTo(L, y + 0.5);
  g.lineTo(R, y + 0.5);
  g.stroke();
  g.setLineDash([]);
  y += 18;
  const corner = !r.qrBig && r.seal === 'qr' && qr;
  g.textAlign = 'left';
  g.fillStyle = MUTED;
  g.font = `400 11.5px ${F}`;
  const close = lines(g, r.closing || receiptClosing({ noun: r.noun, no: r.no, via: b.via }), corner ? 200 : R - L, 8);
  const closeH = close.length * 17;
  const footH = corner ? Math.max(closeH, 136 + 22) : closeH;
  close.forEach((l, i) => g.fillText(l, L, y + footH - closeH + 13 + i * 17));
  if (corner) {
    qrBox(g, qr, R - 136, y, 136, 14, 12);
    if (r.sealLabel) {
      g.textAlign = 'center';
      g.fillStyle = '#5C5C6C';
      g.font = `500 11px ${F}`;
      g.fillText(r.sealLabel, R - 68, y + 136 + 16);
    }
  }
  y += footH + 26;

  // The paper, on a light ground, with the drawing on it.
  const M = 20;
  const H = Math.ceil(y);
  const out = document.createElement('canvas');
  out.width = (W + M * 2) * S;
  out.height = (H + M * 2) * S;
  const o = out.getContext('2d');
  o.scale(S, S);
  o.fillStyle = '#F6F1E5';
  o.fillRect(0, 0, W + M * 2, H + M * 2);
  roundRect(o, M, M, W, H, 20);
  o.fillStyle = '#FFFFFF';
  o.fill();
  o.strokeStyle = '#ECE3CF';
  o.lineWidth = 1;
  o.stroke();
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.drawImage(work, 0, 0, W * S, H * S, M * S, M * S, W * S, H * S);
  return out;
}

const slug = (v) => String(v || '').replace(/[^\w-]+/g, '').slice(0, 40) || 'receipt';

/** Share (phone) or download a canvas as a PNG. */
export async function saveCanvas(canvas, name, title = '') {
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  if (!blob) throw new Error('no picture');
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  if (file && navigator.canShare?.({ files: [file] }) && window.matchMedia?.('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

/** The receipt as a picture, shared or downloaded. */
export async function saveReceiptImage(r, brand) {
  const canvas = await drawReceipt(r, brand);
  return saveCanvas(canvas, `receipt-${slug(r.no)}.png`, r.kind || 'Receipt');
}

/**
 * The Gift QR card: a phone-sized picture with the gift's QR big in the
 * middle, made to be uploaded again ("Add a gift from its receipt").
 * card: { title, amount, status, tone, no, who, qrSrc }
 */
export async function saveGiftQrCard(card, brand) {
  const b = brand && brand.name ? brand : receiptBrand(brand);
  try { await document.fonts?.ready; } catch { /* fallback font */ }
  const F = fontFamily();
  const [logo, qr] = await Promise.all([loadImg('/assets/LOGO.png'), loadImg(card.qrSrc)]);
  const S = 2;
  const W = 390;
  const H = 780;
  // Drawn first on a sheet of its own, then set in the middle of the card.
  const work = document.createElement('canvas');
  work.width = W * S;
  work.height = H * S;
  const g = work.getContext('2d');
  g.scale(S, S);
  const CX = W / 2;

  let y = drawHeader(g, F, b, logo, CX, 34, 44);
  y += 16;
  drawOrnament(g, 40, W - 40, y);
  y += 22;
  g.textAlign = 'center';
  g.fillStyle = GOLD;
  g.font = `600 11px ${F}`;
  g.fillText('G I F T   Q R', CX, y + 10);
  y += 22;
  g.fillStyle = INK;
  g.font = `600 19px ${F}`;
  for (const l of lines(g, card.title, W - 64, 2)) { g.fillText(l, CX, y + 18); y += 24; }
  y += 4;
  g.font = `500 30px ${F}`;
  g.fillText(card.amount, CX, y + 28);
  y += 38;
  if (card.status) y = drawPill(g, F, card.status, card.tone, CX, y);
  y += 18;
  const size = 264;
  qrBox(g, qr, CX - size / 2, y, size, 22, 18);
  y += size + 16;
  g.textAlign = 'center';
  g.fillStyle = INK;
  g.font = `500 20px ${MONO}`;
  g.fillText(card.no, CX, y + 20);
  y += 32;
  if (card.who) {
    g.fillStyle = MUTED;
    g.font = `400 13px ${F}`;
    g.fillText(lines(g, card.who, W - 64, 1)[0] || '', CX, y + 14);
    y += 24;
  }
  g.fillStyle = '#5C5C6C';
  g.font = `400 12.5px ${F}`;
  for (const l of lines(g, 'Scan it, or upload this picture, to check the gift.', W - 80, 2)) { g.fillText(l, CX, y + 14); y += 18; }

  const used = Math.min(H, Math.ceil(y + 34));
  const top = Math.max(0, Math.floor((H - used) / 2));
  const c = document.createElement('canvas');
  c.width = W * S;
  c.height = H * S;
  const o = c.getContext('2d');
  o.scale(S, S);
  o.fillStyle = '#FFFFFF';
  o.fillRect(0, 0, W, H);
  o.strokeStyle = '#ECE3CF';
  o.lineWidth = 1;
  roundRect(o, 0.5, 0.5, W - 1, H - 1, 24);
  o.stroke();
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.drawImage(work, 0, 0, W * S, used * S, 0, top * S, W * S, used * S);

  return saveCanvas(c, `gift-qr-${slug(card.no)}.png`, 'Gift QR');
}
