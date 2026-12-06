/* Isolated content script: auto-detect login and manual capture on demand. */
(() => {
  'use strict';
  if (location.origin !== 'https://xingchiapi.com') return;

  let lastSeenToken = null;

  // Read the live session: the access token plus the rotating refresh token. Both are
  // validated the same way and sent only to the worker; nothing here writes or touches
  // the page, so captures stay read-only.
  function readSession() {
    try {
      const valid = (value) => typeof value === 'string' && value.length > 0 && value.length <= 16384 && !/[\s\x00-\x1f\x7f]/.test(value);
      const token = localStorage.getItem('auth_token');
      const refreshToken = localStorage.getItem('refresh_token');
      return { token: valid(token) ? token : null, refreshToken: valid(refreshToken) ? refreshToken : null };
    } catch { return { token: null, refreshToken: null }; }
  }

  function checkToken() {
    try {
      const { token, refreshToken } = readSession();
      if (token && token !== lastSeenToken) {
        lastSeenToken = token;
        chrome.runtime.sendMessage({ type: 'site:token-detected', token, refreshToken }).catch(() => {});
      } else if (!token && lastSeenToken) {
        lastSeenToken = null;
      }
    } catch { /* Ignore read errors; the worker will handle capture failures. */ }
  }

  // Check immediately on script load and every 2 seconds to detect login/logout.
  checkToken();
  if (typeof setInterval === 'function') setInterval(checkToken, 2000);

  // Manual capture on demand (existing flow for explicit capture requests).
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== 'site:capture' || typeof message.nonce !== 'string' || !message.nonce || message.nonce.length > 160) return false;
    if (sender?.id !== chrome.runtime.id || sender.tab || sender.url && sender.url !== chrome.runtime.getURL('service-worker.js')) return false;
    try {
      const { token, refreshToken } = readSession();
      if (!token) {
        sendResponse({ ok: false, nonce: message.nonce, code: 'NO_TOKEN' });
      } else sendResponse({ ok: true, nonce: message.nonce, token, refreshToken });
    } catch { sendResponse({ ok: false, nonce: message.nonce, code: 'CAPTURE_FAILED' }); }
    return false;
  });
})();
