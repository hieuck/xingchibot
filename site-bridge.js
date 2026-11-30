/* Isolated content script: no automatic credential reads and no page/DOM message channel. */
(() => {
  'use strict';
  if (location.origin !== 'https://xingchiapi.com') return;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== 'site:capture' || typeof message.nonce !== 'string' || !message.nonce || message.nonce.length > 160) return false;
    if (sender?.id !== chrome.runtime.id || sender.tab || sender.url && sender.url !== chrome.runtime.getURL('service-worker.js')) return false;
    try {
      const token = localStorage.getItem('auth_token');
      if (typeof token !== 'string' || !token || token.length > 16384 || /[\s\x00-\x1f\x7f]/.test(token)) {
        sendResponse({ ok: false, nonce: message.nonce, code: 'NO_TOKEN' });
      } else sendResponse({ ok: true, nonce: message.nonce, token });
    } catch { sendResponse({ ok: false, nonce: message.nonce, code: 'CAPTURE_FAILED' }); }
    return false;
  });
})();
