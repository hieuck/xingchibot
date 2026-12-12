/* Đăng ký nhanh: điền sẵn form đăng ký rồi bấm Submit SAU KHI người giải CAPTCHA (Turnstile).
   Script không giải captcha — chỉ chờ token có mặt rồi bấm Submit. */
(() => {
  'use strict';
  if (location.origin !== 'https://xingchiapi.com') return;
  if (!location.pathname.includes('/register')) return;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const started = new Set();
  let currentJob = null;
  let pageActive = true;
  const active = (job) => pageActive && currentJob === job;
  window.addEventListener('pagehide', () => { pageActive = false; currentJob = null; });

  // Đặt value bằng setter gốc + dispatch input/change để trang (React/Vue) cập nhật state.
  function setValue(element, value) {
    if (!element) return;
    const proto = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function fillForm(job, email, password, invite) {
    if (active(job)) setValue(document.getElementById('email'), email);
    if (active(job)) setValue(document.getElementById('password'), password);
    if (active(job)) setValue(document.getElementById('confirmPassword'), password);
    if (active(job) && invite) setValue(document.getElementById('affiliate_code'), invite);
  }

  // Token Turnstile nằm trong input ẩn name="cf-turnstile-response" (id có thể thay đổi theo widget).
  function turnstileToken() {
    const el = document.querySelector('input[name="cf-turnstile-response"]');
    return el && el.value ? el.value : '';
  }

  function submitButton() {
    const submits = Array.from(document.querySelectorAll('button[type="submit"]'));
    // Ưu tiên nút có text nhận diện (đa ngôn ngữ), fallback nút submit đầu tiên nếu site đổi nhãn.
    const labeled = submits.find((button) =>
      /create account|sign ?up|register|tạo tài khoản|đăng ký/i.test(button.textContent || ''));
    return labeled || submits.find((b) => !b.disabled && b.offsetParent !== null) || submits[0] || null;
  }

  async function waitFor(job, predicate, timeoutMs, intervalMs = 300) {
    const deadline = Date.now() + timeoutMs;
    while (active(job) && Date.now() < deadline) {
      const value = predicate();
      if (active(job) && value) return value;
      await sleep(intervalMs);
    }
    return null;
  }

  function sessionToken() {
    try { return localStorage.getItem('auth_token') || ''; } catch { return ''; }
  }

  function report(job, code, extra = {}) {
    if (!active(job)) return;
    try {
      chrome.runtime.sendMessage({ type: 'register:progress', nonce: job.nonce, code, ...extra })?.catch(() => {});
    } catch { /* Ignore; the tab still works without reporting. */ }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== 'register:start' || !pageActive) return false;
    if (sender?.id !== chrome.runtime.id || sender.tab || sender.url && sender.url !== chrome.runtime.getURL('service-worker.js')) return false;
    if (typeof message.nonce !== 'string' || !message.nonce || message.nonce.length > 160
      || typeof message.email !== 'string' || typeof message.password !== 'string') return false;
    if (started.has(message.nonce)) { sendResponse({ ok: true }); return false; }
    const job = { nonce: message.nonce };
    started.add(job.nonce);
    currentJob = job;
    sendResponse({ ok: true });

    void (async () => {
      try {
        await waitFor(job, () => document.getElementById('email'), 15000);
        if (!active(job)) return;
        fillForm(job, message.email, message.password, message.invite || '');
        report(job, 'filled');

        // Chờ người dùng giải Turnstile (token có mặt) rồi bấm Submit. Không tự giải captcha.
        const token = await waitFor(job, () => turnstileToken(), 300000, 400);
        if (!token) { report(job, 'captcha-timeout'); return; } // Hết giờ chờ; để người dùng xử lý tay.

        const button = await waitFor(
          job,
          () => {
            const candidate = submitButton();
            return candidate && !candidate.disabled ? candidate : null;
          },
          10000,
          200,
        );
        if (!button) { report(job, 'no-submit'); return; }
        if (!active(job)) return;

        button.click();
        report(job, 'submitted');

        // Đợi site đặt phiên đăng nhập mới (nếu tài khoản được tự đăng nhập ngay).
        const session = await waitFor(job, () => sessionToken(), 90000, 500);
        report(job, session ? 'success' : 'no-session', { hasSession: Boolean(session) });
      } catch {
        report(job, 'error');
      }
    })();
    return false;
  });
})();
