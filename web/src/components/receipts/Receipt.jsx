// One receipt, the way every receipt in the app is drawn (design canvas
// HP1cWEPuq2RdiL3jeqrDq5, board "Receipt"):
//
//   header      the logo and the name the site wears (lib/receiptKit receiptBrand)
//   kind + no   "GIVING RECEIPT ........ No. G-261204-7KQ4"
//   amount      the figures; the words under them on cash receipts; what for;
//               one status pill
//   band        an optional note (a gift still waiting)
//   rows        the details, a few lines at most
//   items       optional: who or what was paid for, then the totals
//   big QR      optional: an event receipt carries its Event Pass QR, big
//               enough to be read back from a screenshot
//   footer      the one closing line, and a proof corner: a QR or a signature
//
// White paper always - in dark mode and on the printer too. No hooks, so a
// server page and a client window can both draw it.
//
// `r` (the receipt):
//   kind, no, noun, amount, words?, purpose, status, tone (ok|wait|part|fail|gone)
//   band?: { title, text }
//   rows: [{ label, value, mark?: 'visa'|'card'|'qr'|'cash'|'bank', mono? }]
//   itemsTitle?, items?: [{ name, sub?, amount }], totals?: [{ label, value, strong? }]
//   notes?: [string]
//   qrBig?: true, qrSrc?, qrCode?, qrLabel?          (the big QR)
//   seal?: 'qr' | 'sign' | 'none', qrSrc?, sealLabel? (the corner)
//   signer?, signerRole?, signatureSrc?

import './receipt.css';
import { receiptBrand, receiptClosing } from '@/lib/receiptKit';

const LOGO = '/assets/LOGO.png';

function Mark({ kind }) {
  if (kind === 'visa') {
    return (
      <svg className="rcp-mark" width="30" height="20" viewBox="0 0 40 26" aria-hidden="true">
        <rect x="0.5" y="0.5" width="39" height="25" rx="4" fill="#FFFFFF" stroke="#D6D8E1" />
        <text x="20" y="17.4" fill="#1A1F71" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="11.5" fontWeight="900" fontStyle="italic" letterSpacing="0.3">VISA</text>
      </svg>
    );
  }
  const common = { className: 'rcp-mark', fill: 'none', stroke: '#6B6B7B', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  if (kind === 'card') {
    return <svg width="19" height="17" viewBox="0 0 24 24" {...common}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></svg>;
  }
  if (kind === 'qr') {
    return <svg width="17" height="17" viewBox="0 0 24 24" {...common}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" /></svg>;
  }
  if (kind === 'cash') {
    return <svg width="19" height="17" viewBox="0 0 24 24" {...common}><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 10v.01M18 14v.01" /></svg>;
  }
  if (kind === 'bank') {
    return <svg width="18" height="17" viewBox="0 0 24 24" {...common}><path d="M3 10h18L12 4 3 10zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" /></svg>;
  }
  return null;
}

export default function Receipt({ r, brand, watermark = true, className = '', id }) {
  if (!r) return null;
  const b = brand && brand.name ? brand : receiptBrand(brand);
  const seal = r.qrBig ? 'none' : (r.seal || 'none');
  const wide = seal === 'none';
  const items = Array.isArray(r.items) ? r.items : [];
  const totals = Array.isArray(r.totals) ? r.totals : [];
  const rows = (Array.isArray(r.rows) ? r.rows : []).filter((row) => row && row.value != null && row.value !== '');
  const notes = (Array.isArray(r.notes) ? r.notes : []).filter(Boolean);

  return (
    <article id={id} className={`rcp ${className}`} aria-label={`${r.kind || 'Receipt'}${r.no ? ` ${r.no}` : ''}`}>
      {watermark && <img className="rcp-wm" src={LOGO} alt="" aria-hidden="true" />}
      <div className="rcp-in">
        <header className="rcp-head">
          <img className="rcp-logo" src={LOGO} alt={b.logoAlt} width="56" height="56" />
          <div className="rcp-lockup">
            <div className={`rcp-name is-${b.mode}`}>{b.name}</div>
            <div className="rcp-sub">
              <span className="rcp-vh">{b.sub}</span>
              {String(b.sub).toUpperCase().split('').map((ch, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <span key={i} aria-hidden="true">{ch === ' ' ? ' ' : ch}</span>
              ))}
            </div>
          </div>
          <div className="rcp-line">{b.line}</div>
        </header>

        <div className="rcp-orn" aria-hidden="true"><i /><b /><i /></div>

        <div className="rcp-kind">
          <span>{r.kind}</span>
          {r.no && <span className="rcp-no">No. {r.no}</span>}
        </div>

        <div className="rcp-amount">
          <div className="rcp-fig">{r.amount}</div>
          {r.words && <div className="rcp-words">{r.words}</div>}
          {r.purpose && <div className="rcp-for">{r.purpose}</div>}
          {r.status && (
            <div className={`rcp-pill is-${r.tone || 'ok'}`}><i aria-hidden="true" /><span>{r.status}</span></div>
          )}
        </div>

        {r.band && (
          <div className="rcp-band" role="note">
            {r.band.title && <b>{r.band.title}</b>}
            {r.band.text && <span>{r.band.text}</span>}
          </div>
        )}

        {rows.length > 0 && (
          <dl className="rcp-rows">
            {rows.map((row) => (
              <div key={row.label} className="rcp-row">
                <dt>{row.label}</dt>
                <dd className={row.mono ? 'is-mono' : ''}>
                  {row.mark && <Mark kind={row.mark} />}
                  <span>{row.value}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}

        {items.length > 0 && (
          <div className="rcp-items">
            <div className="rcp-items-title">{r.itemsTitle || 'Paid for'}</div>
            {items.map((it, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <div key={`${it.name}-${i}`} className="rcp-item">
                <div>
                  <div className="rcp-item-name">{it.name}</div>
                  {it.sub && <div className="rcp-item-sub">{it.sub}</div>}
                </div>
                <div className="rcp-item-amt">{it.amount}</div>
              </div>
            ))}
          </div>
        )}

        {totals.length > 0 && (
          <div className="rcp-totals">
            {totals.map((t) => (
              <div key={t.label} className={`rcp-total ${t.strong ? 'is-strong' : ''}`}>
                <span>{t.label}</span>
                <span className="rcp-num">{t.value}</span>
              </div>
            ))}
          </div>
        )}

        {notes.length > 0 && (
          <div className="rcp-notes">
            {notes.map((n) => <p key={n}>{n}</p>)}
          </div>
        )}

        {r.qrBig && (
          <div className="rcp-bigqr">
            {r.qrSrc
              ? <img src={r.qrSrc} alt={r.qrAlt || 'QR code for this receipt'} width="232" height="232" />
              : <span className="rcp-qr-wait" aria-hidden="true" />}
            {r.qrCode && <div className="rcp-bigqr-code">{r.qrCode}</div>}
            {r.qrLabel && <div className="rcp-bigqr-label">{r.qrLabel}</div>}
          </div>
        )}

        <footer className="rcp-foot">
          <p className={`rcp-close ${wide ? 'is-wide' : ''}`}>{r.closing || receiptClosing({ noun: r.noun, no: r.no, via: b.via })}</p>
          {seal === 'qr' && (
            <div className="rcp-seal">
              {r.qrSrc
                ? <img src={r.qrSrc} alt={r.qrAlt || 'QR code that opens this receipt online'} width="136" height="136" />
                : <span className="rcp-qr-wait is-small" aria-hidden="true" />}
              {r.sealLabel && <span>{r.sealLabel}</span>}
            </div>
          )}
          {seal === 'sign' && (
            <div className="rcp-sign">
              <div className="rcp-sign-ink">
                {r.signatureSrc ? <img src={r.signatureSrc} alt={`Signature of ${r.signer || 'the receiver'}`} /> : null}
              </div>
              <div className="rcp-sign-line" />
              <b>{r.signer || ' '}</b>
              {r.signerRole && <small>{r.signerRole}</small>}
            </div>
          )}
        </footer>
      </div>
    </article>
  );
}
