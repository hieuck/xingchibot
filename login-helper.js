/* Đăng nhập nhanh: khi người dùng đã điền email/mật khẩu VÀ đã giải CAPTCHA
   (nút submit tự bật — site chặn submit cho tới khi token có), tiện ích tự bấm "Đăng nhập".
   CHỈ tự bấm trên tab do tiện ích tự mở để đăng nhập (add / đăng nhập lại). Trang /login
   do người dùng mở bình thường không bị tự bấm — xem login:autosubmit-check ở service-worker.js.
   Event-driven: nghe input/change + MutationObserver, không dùng setInterval để poll.
   Script không giải captcha và không điền mật khẩu — chỉ bấm Submit khi form đã sẵn sàng. */
(() => {
  'use strict';
  if (location.origin !== 'https://xingchiapi.com') return;
  if (!/\/login(\/|$)/.test(location.pathname)) return;

  // Giãn cách ngắn sau lần sự kiện cuối để không bấm khi người dùng còn gõ dở.
  const DEBOUNCE_MS = globalThis.__loginHelperDebounceMs ?? 600;

  let submitted = false;
  let timer = 0;
  // Chỉ tự bấm trên tab do tiện ích mở để đăng nhập; trang đăng nhập bình thường để người dùng tự bấm.
  let extensionLogin = false;

  const field = (id) => document.getElementById(id);

  function submitButton() {
    const buttons = Array.from(document.querySelectorAll('button[type="submit"]'));
    const labeled = buttons.find((button) =>
      /đăng ?nhập|sign ?in|log ?in/i.test(button.textContent || button.value || ''));
    const enabled = buttons.find((button) => !button.disabled && button.offsetParent !== null);
    return labeled || enabled || buttons[0] || null;
  }

  // Trả về nút submit nếu form đã sẵn sàng, ngược lại null.
  function readySubmit() {
    const email = field('email');
    const password = field('password');
    if (!email || !password) return null;               // Form chưa render
    if (!(email.value || '').trim()) return null;        // chưa nhập email
    if (!password.value) return null;                    // chưa nhập mật khẩu
    const button = submitButton();
    // Nút bật = CAPTCHA đã xong + thỏa thuận đã nhận + cài đã tải
    // (site chặn submit: disabled = ... || turnstile_enabled && !token).
    if (!button || button.disabled || button.offsetParent === null) return null;
    return button;
  }

  function maybeSubmit() {
    if (!extensionLogin || submitted) return;
    const button = readySubmit();
    if (!button) return;
    submitted = true;
    button.click(); // kích hoạt submit của form -> gọi API đăng nhập
  }

  function schedule() {
    if (!extensionLogin || submitted) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; maybeSubmit(); }, DEBOUNCE_MS);
  }

  // Bật tự bấm — chỉ sau khi worker xác nhận tab này là tab đăng nhập do tiện ích mở.
  function enableAutosubmit() {
    if (extensionLogin) return;
    extensionLogin = true;
    document.addEventListener('input', schedule, true);
    document.addEventListener('change', schedule, true);
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      subtree: true, childList: true,
      attributes: true, attributeFilter: ['disabled'],
    });
    schedule(); // xử lý ngay nếu form đã sẵn sàng khi script chạy
  }

  // Worker báo tab này có do tiện ích mở để đăng nhập hay không. Không phải → không tự bấm.
  try {
    const reply = chrome.runtime.sendMessage({ type: 'login:autosubmit-check' });
    if (reply && typeof reply.then === 'function') {
      reply.then((res) => { if (res && res.extensionLogin === true) enableAutosubmit(); }).catch(() => {});
    }
  } catch { /* Không có worker / không phải tab của tiện ích: không tự bấm. */ }
})();