'use client';

// The Event Pass as a ticket: the QR (it holds the link to the pass, never the
// person's details), who, when, where, the ticket, the code to type when the
// pass is lost, and where the payment stands. "Save to my phone" turns the
// ticket into a picture - shared to Photos on a phone, downloaded elsewhere.

import { useEffect, useState } from 'react';
import './eventPass.css';
import { pillOf } from '@/lib/eventPass';

// One QR per link, drawn once. qrcode is loaded on first use, not with the page.
const qrCache = new Map();
export function passQr(path) {
  const url = `${window.location.origin}${path}`;
  if (!qrCache.has(url)) {
    qrCache.set(url, import('qrcode')
      .then((m) => (m.default || m).toDataURL(url, { width: 360, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1a1a2e', light: '#ffffff' } }))
      .catch((e) => { qrCache.delete(url); throw e; }));
  }
  return qrCache.get(url);
}

export function usePassQr(path) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    if (!path) return undefined;
    passQr(path).then((d) => { if (live) setSrc(d); }, () => {});
    return () => { live = false; };
  }, [path]);
  return src;
}

export function PassTicket({ pass, qr }) {
  const pill = pillOf(pass.status, pass.payment === 'Free');
  const rows = [['NAME', pass.name], ['WHEN', pass.event.when], ['WHERE', pass.event.where], ['TICKET', pass.ticket]].filter(([, v]) => v);
  return (
    <div className="epx-pass">
      <div className="epx-pass-top">
        <img src="/assets/LOGO.png" alt="" width="30" height="30" />
        <div><small>EVENT PASS</small><b>{pass.event.title}</b></div>
      </div>
      <div className="epx-pass-mid">
        <div className="epx-qr">
          {qr ? <img src={qr} alt={`QR code for ${pass.name}'s event pass`} width="124" height="124" /> : <span className="epx-skel" aria-hidden="true"></span>}
        </div>
        <div className="epx-pd">
          {rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
        </div>
      </div>
      <div className="epx-cut" aria-hidden="true"></div>
      <div className="epx-pass-bot">
        <code>{pass.code}</code>
        <span className={`epx-pill ${pill.tone}`}>{pill.text}</span>
      </div>
    </div>
  );
}

// ---- The picture ----
const loadImg = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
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

// Text in at most `lines` lines of `width`, the last one shortened with "…".
function wrap(g, text, x, y, width, lineHeight, lines) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let drawn = 0;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (g.measureText(test).width > width && line) {
      if (drawn === lines - 1) {
        let cut = line;
        while (cut && g.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
        g.fillText(`${cut}…`, x, y);
        return y + lineHeight;
      }
      g.fillText(line, x, y);
      drawn += 1;
      y += lineHeight;
      line = words[i];
    } else {
      line = test;
    }
  }
  if (line) { g.fillText(line, x, y); y += lineHeight; }
  return y;
}

const slug = (v) => String(v || '').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40) || 'pass';

/** The pass as a PNG: shared to the phone's photos when it can be, downloaded otherwise. */
export async function savePassImage(pass, qr) {
  const W = 720;
  const H = 600;
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  try { await document.fonts?.ready; } catch { /* the fallback font is fine */ }
  const F = (getComputedStyle(document.body).fontFamily || 'sans-serif');
  const [logo, code] = await Promise.all([loadImg('/assets/LOGO.png').catch(() => null), loadImg(qr || await passQr(pass.path))]);

  g.fillStyle = '#f1efe9';
  g.fillRect(0, 0, W, H);
  roundRect(g, 20, 20, W - 40, H - 40, 26);
  g.fillStyle = '#ffffff';
  g.fill();
  g.save();
  roundRect(g, 20, 20, W - 40, H - 40, 26);
  g.clip();
  const band = g.createLinearGradient(20, 20, W - 20, 130);
  band.addColorStop(0, '#3a2b0f');
  band.addColorStop(1, '#926c15');
  g.fillStyle = band;
  g.fillRect(20, 20, W - 40, 112);
  g.restore();
  if (logo) g.drawImage(logo, 44, 44, 60, 60);
  g.fillStyle = '#f3e2b0';
  g.font = `700 14px ${F}`;
  g.fillText('EVENT PASS', 122, 66);
  g.fillStyle = '#ffffff';
  g.font = `800 26px ${F}`;
  wrap(g, pass.event.title, 122, 100, W - 170, 30, 1);

  g.imageSmoothingEnabled = false;
  g.drawImage(code, 44, 160, 240, 240);
  g.imageSmoothingEnabled = true;

  let y = 178;
  [['NAME', pass.name], ['WHEN', pass.event.when], ['WHERE', pass.event.where], ['TICKET', pass.ticket]]
    .filter(([, v]) => v)
    .forEach(([k, v]) => {
      g.fillStyle = '#8a8796';
      g.font = `700 12px ${F}`;
      g.fillText(k, 310, y);
      g.fillStyle = '#1a1a2e';
      g.font = `700 18px ${F}`;
      y = wrap(g, v, 310, y + 23, W - 360, 23, 2) + 12;
    });

  const cutY = Math.max(436, y + 6);
  g.setLineDash([8, 6]);
  g.strokeStyle = '#e0d8c4';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(48, cutY);
  g.lineTo(W - 48, cutY);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#f1efe9';
  [20, W - 20].forEach((cx) => { g.beginPath(); g.arc(cx, cutY, 14, 0, Math.PI * 2); g.fill(); });

  g.fillStyle = '#1a1a2e';
  g.font = '700 26px ui-monospace, Consolas, monospace';
  g.fillText(pass.code, 44, cutY + 50);
  const pill = pillOf(pass.status, pass.payment === 'Free');
  const colors = { ok: ['#dcfce7', '#15803d'], wait: ['#fff4d6', '#8a5a00'], due: ['#ffedd5', '#9a3412'] }[pill.tone];
  g.font = `700 15px ${F}`;
  const pw = g.measureText(pill.text).width + 28;
  roundRect(g, W - 44 - pw, cutY + 28, pw, 32, 16);
  g.fillStyle = colors[0];
  g.fill();
  g.fillStyle = colors[1];
  g.fillText(pill.text, W - 44 - pw + 14, cutY + 49);
  g.fillStyle = '#8a8796';
  g.font = `500 14px ${F}`;
  g.fillText('Show this QR at the registration desk. Lost it? Type the code with your last name.', 44, cutY + 88);

  const blob = await new Promise((resolve) => { c.toBlob(resolve, 'image/png'); });
  if (!blob) throw new Error('no picture');
  const name = `event-pass-${slug(pass.name)}.png`;
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  // A phone: the share sheet has "Save Image", which puts it in Photos.
  if (file && navigator.canShare?.({ files: [file] }) && window.matchMedia?.('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file], title: `Event pass: ${pass.event.title}` });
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

// Save to my phone, Copy link, Email it to me: the pass card's buttons, and the
// pass page's (PassPageView). busy: '' | 'save' | 'email'; msg: what to say.
export function usePassActions(pass, qr) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ text: '', ok: false });

  const save = async () => {
    setBusy('save');
    setMsg({ text: '', ok: false });
    try {
      const how = await savePassImage(pass, qr);
      if (how === 'downloaded') setMsg({ text: 'Saved. Look for it in your downloads or photos.', ok: true });
      if (how === 'shared') setMsg({ text: 'Done. Keep it somewhere you can find it on the day.', ok: true });
    } catch {
      setMsg({ text: 'The picture could not be made here. Take a screenshot of the pass instead.', ok: false });
    } finally {
      setBusy('');
    }
  };

  const copy = async () => {
    const url = `${window.location.origin}${pass.path}`;
    try {
      await navigator.clipboard.writeText(url);
      setMsg({ text: 'Link copied. Anyone with it can see this registration, so keep it like a ticket.', ok: true });
    } catch {
      setMsg({ text: url, ok: false });
    }
  };

  const email = async () => {
    setBusy('email');
    setMsg({ text: '', ok: false });
    try {
      const res = await fetch('/api/events/pass', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'email', token: pass.token }) });
      const j = await res.json().catch(() => ({}));
      setMsg({ text: j.message || (j.success ? 'Sent.' : 'The email could not be sent.'), ok: !!j.success });
    } catch {
      setMsg({ text: 'No connection. Try again in a moment.', ok: false });
    } finally {
      setBusy('');
    }
  };

  return { busy, msg, setMsg, save, copy, email };
}

export default function PassCard({ pass, showEmail = true }) {
  const qr = usePassQr(pass.path);
  const { busy, msg, save, copy, email } = usePassActions(pass, qr);

  return (
    <div className="epx-passbox">
      <PassTicket pass={pass} qr={qr} />
      <div className="epx-actions">
        <button type="button" className="epx-btn" onClick={save} disabled={!!busy}>
          <i className={`fas ${busy === 'save' ? 'fa-spinner fa-spin' : 'fa-download'}`} aria-hidden="true"></i>Save to my phone
        </button>
        <button type="button" className="epx-btn epx-soft" onClick={copy}>
          <i className="fas fa-link" aria-hidden="true"></i>Copy link
        </button>
        {showEmail && pass.hasEmail && (
          <button type="button" className="epx-btn epx-soft" onClick={email} disabled={!!busy}>
            <i className={`fas ${busy === 'email' ? 'fa-spinner fa-spin' : 'fa-envelope'}`} aria-hidden="true"></i>Email it to me
          </button>
        )}
      </div>
      <p className={`epx-note ${msg.ok ? 'ok' : ''}`} aria-live="polite" style={{ minHeight: '1.2em' }}>{msg.text}</p>
    </div>
  );
}
