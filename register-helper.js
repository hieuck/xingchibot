/* Đăng ký nhanh: điền sẵn form đăng ký rồi bấm Submit SAU KHI người giải CAPTCHA (Turnstile).
   Script không giải captcha — chỉ chờ token có mặt rồi bấm Submit. */
(() => {
  'use strict';
  if (location.origin !== 'https://xingchiapi.com') return;
  if (!location.pathname.includes('/register')) return;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

  function fillForm(email, password, invite) {
    setValue(document.getElementById('email'), email);
    setValue(document.getElementById('password'), password);
    setValue(document.getElementById('confirmPassword'), password);
    if (invite) setValue(document.getElementById('affiliate_code'), invite);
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

  async function waitFor(predicate, timeoutMs, intervalMs = 300) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const value = predicate();
      if (value) return value;
      await sleep(intervalMs);
    }
    return null;
  }

  function sessionToken() {
    try { return localStorage.getItem('auth_token') || ''; } catch { return ''; }
  }

  function report(code, extra = {}) {
    try {
      chrome.runtime.sendMessage({ type: 'register:progress', code, ...extra });
    } catch { /* Ignore; the tab still works without reporting. */ }
  }

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message?.type !== 'register:start') return;
    if (sender?.id !== chrome.runtime.id) return;
    if (typeof message.email !== 'string' || typeof message.password !== 'string') return;

    void (async () => {
      try {
        await waitFor(() => document.getElementById('email'), 15000);
        fillForm(message.email, message.password, message.invite || '');
        report('filled');

        // Chờ người dùng giải Turnstile (token có mặt) rồi bấm Submit. Không tự giải captcha.
        const token = await waitFor(() => turnstileToken(), 300000, 400);
        if (!token) { report('captcha-timeout'); return; } // Hết giờ chờ; để người dùng xử lý tay.

        const button = await waitFor(
          () => {
            const candidate = submitButton();
            return candidate && !candidate.disabled ? candidate : null;
          },
          10000,
          200,
        );
        if (!button) { report('no-submit'); return; }

        button.click();
        report('submitted');

        // Đợi site đặt phiên đăng nhập mới (nếu tài khoản được tự đăng nhập ngay).
        const session = await waitFor(() => sessionToken(), 90000, 500);
        report(session ? 'success' : 'no-session', { hasSession: Boolean(session) });
      } catch {
        report('error');
      }
    })();
  });
})();
