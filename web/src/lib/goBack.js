// "Back" that always goes somewhere. A page opened in a new tab, from a
// shared link or from a bookmark has nothing behind it, so router.back() did
// nothing and the button looked broken. Then it goes to `fallback` instead.
export function goBack(router, fallback = '/') {
  let behind = false;
  try { behind = window.history.length > 1; } catch { /* no history */ }
  if (behind) router.back();
  else router.push(fallback);
}
