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

  let checking = false;
  async function checkToken() {
    if (checking) return;
    checking = true;
    try {
      const permit = await chrome.runtime.sendMessage({ type: 'site:capture-check' });
      if (!permit?.nonce) { lastSeenToken = null; return; }
      const { token, refreshToken } = readSession();
      const seen = `${permit.nonce}:${token}`;
      if (token && seen !== lastSeenToken) {
        lastSeenToken = seen;
        await chrome.runtime.sendMessage({ type: 'site:token-detected', token, refreshToken, nonce: permit.nonce });
      } else if (!token) lastSeenToken = null;
    } catch { /* The next permitted check or explicit capture can retry. */ }
    finally { checking = false; }
  }

  // Ask before reading the website session; only an active user connection grants a nonce.
  void checkToken();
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
