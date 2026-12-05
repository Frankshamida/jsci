// Read the QR code in a picture (a saved Gift QR, an Event Pass, a screenshot
// of a receipt) - in the browser, nothing is uploaded.
//
// The phone's own reader first when it has one (fast, nothing to load), then
// html5-qrcode, loaded only when it is needed. Big photos are shrunk first:
// reading a 12-megapixel picture is slow and no more accurate.
//
// Browser only. Throws when no QR can be read.

const READER_ID = 'rcp-qr-reader';

function readerElement() {
  let el = document.getElementById(READER_ID);
  if (!el) {
    el = document.createElement('div');
    el.id = READER_ID;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;';
    document.body.appendChild(el);
  }
  return el;
}

export async function shrinkImage(file, max = 1600) {
  if (typeof createImageBitmap !== 'function') return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (scale === 1) { bmp.close?.(); return file; }
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((resolve) => { c.toBlob(resolve, 'image/png'); });
  return blob ? new File([blob], 'picture.png', { type: 'image/png' }) : file;
}

async function withDetector(file) {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return '';
  try {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    const bmp = await createImageBitmap(file);
    try {
      const found = await detector.detect(bmp);
      return found?.find((f) => f?.rawValue)?.rawValue || '';
    } finally { bmp.close?.(); }
  } catch {
    return ''; // not supported here: the library below
  }
}

/** The text in the picture's QR code. */
export async function readQrImage(file) {
  if (!file) throw new Error('no picture');
  const quick = await withDetector(file);
  if (quick) return quick;
  readerElement();
  const { Html5Qrcode } = await import('html5-qrcode');
  const reader = new Html5Qrcode(READER_ID, { verbose: false });
  try {
    return await reader.scanFile(await shrinkImage(file), false);
  } catch (first) {
    // A big receipt screenshot with the QR small in it: try it larger.
    if (typeof createImageBitmap !== 'function') throw first;
    return await reader.scanFile(await shrinkImage(file, 2400), false);
  } finally {
    try { reader.clear(); } catch { /* nothing drawn */ }
  }
}

export default readQrImage;
