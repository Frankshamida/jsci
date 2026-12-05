// Print one receipt, and nothing else on the page.
//
// The receipt is copied into a hidden #rcp-print-root at the end of <body>;
// while printing, components/receipts/receipt.css hides everything else and
// shows that copy. No pop-up window, so no pop-up blocker and no "Allow
// pop-ups" message - and the receipt prints exactly as it looks on screen.
//
// Browser only.

const ROOT_ID = 'rcp-print-root';

// Wait for the copy's pictures (the logo, a QR) so the page is not printed
// with holes in it - at most a second and a half.
function imagesReady(root) {
  const imgs = [...root.querySelectorAll('img')].filter((img) => !img.complete);
  if (!imgs.length) return Promise.resolve();
  return Promise.race([
    Promise.all(imgs.map((img) => new Promise((resolve) => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    }))),
    new Promise((resolve) => { setTimeout(resolve, 1500); }),
  ]);
}

let busy = false;

/**
 * Print `node` (a receipt element, or the element holding one).
 * `title` names the PDF when "Save as PDF" is chosen.
 */
export async function printReceipt(node, { title } = {}) {
  if (typeof window === 'undefined' || !node || busy) return;
  busy = true;
  try {
    document.getElementById(ROOT_ID)?.remove();
    const root = document.createElement('div');
    root.id = ROOT_ID;
    // The committee page's print rules (contributions.css) hide every child of
    // <body> but a .rcpt-print-root, and stay loaded after visiting it - so
    // the copy carries that class too, or it would print blank.
    root.className = 'rcpt-print-root';
    const copy = node.cloneNode(true);
    // Ids must stay unique on the page.
    copy.removeAttribute?.('id');
    copy.querySelectorAll?.('[id]').forEach((el) => el.removeAttribute('id'));
    root.appendChild(copy);
    document.body.appendChild(root);
    document.body.classList.add('rcp-printing');
    await imagesReady(root);

    const before = document.title;
    if (title) document.title = title;
    const done = () => {
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('rcp-printing');
      document.title = before;
      root.remove();
    };
    window.addEventListener('afterprint', done);
    window.print();
    // A browser that never says "afterprint": the copy is hidden on screen
    // anyway, and is cleaned up the next time - or here, a while later.
    setTimeout(() => { if (document.body.contains(root) && !window.matchMedia?.('print').matches) done(); }, 60000);
  } finally {
    busy = false;
  }
}

export default printReceipt;
