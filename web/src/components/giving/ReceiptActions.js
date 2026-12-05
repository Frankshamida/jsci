'use client';

// The giving receipt's buttons: Print (or save as PDF) - only the receipt,
// with no pop-up - and Save Gift QR, a phone-sized picture with the gift's QR
// big enough to be uploaded again ("Add a gift from its receipt").

import { useState } from 'react';
import { printReceipt } from '@/lib/printReceipt';

export function PrintButton({ target = 'gift-receipt', title = 'Giving receipt', className = 'gv-btn is-primary' }) {
  const print = () => {
    const el = document.getElementById(target);
    if (el) printReceipt(el, { title });
    else window.print();
  };
  return (
    <button type="button" className={className} onClick={print}>
      <i className="fas fa-print" aria-hidden="true"></i> Print or save as PDF
    </button>
  );
}

export function SaveGiftQrButton({ card, brand, className = 'gv-btn' }) {
  const [state, setState] = useState(''); // '' | busy | done | error
  const save = async () => {
    setState('busy');
    try {
      const { saveGiftQrCard } = await import('@/lib/receiptImage');
      const how = await saveGiftQrCard(card, brand);
      setState(how === 'cancelled' ? '' : 'done');
    } catch {
      setState('error');
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={save} disabled={state === 'busy'}>
        <i className={`fas ${state === 'busy' ? 'fa-spinner fa-spin' : 'fa-qrcode'}`} aria-hidden="true"></i> Save Gift QR
      </button>
      {state === 'done' && <span className="gv-rcp-note" role="status">Saved. Upload it any time to check this gift.</span>}
      {state === 'error' && <span className="gv-rcp-note is-bad" role="alert">The picture could not be made here. Take a screenshot of the receipt instead.</span>}
    </>
  );
}
