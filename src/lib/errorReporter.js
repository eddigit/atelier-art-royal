// Sends uncaught browser errors to /api/functions/reportClientError (de-duplicated
// server-side). Max 3 reports per page load so a broken page cannot flood the alerts.
const MAX_REPORTS = 3;
let sent = 0;
const seen = new Set();

function report(message, stack) {
  if (!message || sent >= MAX_REPORTS) return;
  const key = String(message).slice(0, 200);
  if (seen.has(key)) return;
  // Ignore noise that is not ours (extensions, cancelled scripts)
  if (/ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:/i.test(`${message} ${stack || ''}`)) return;
  seen.add(key);
  sent += 1;
  try {
    fetch('/api/functions/reportClientError', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: key, stack: String(stack || '').slice(0, 2000), page_url: window.location.origin + window.location.pathname }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* never break the page */
  }
}

export function installErrorReporter() {
  if (typeof window === 'undefined' || window.location.hostname === 'localhost') return;
  window.addEventListener('error', (e) => report(e.message, e.error?.stack));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    report(r?.message || String(r), r?.stack);
  });
}
