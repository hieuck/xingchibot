import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const helperSource = await readFile(new URL('../login-helper.js', import.meta.url), 'utf8');

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

function createDom({ pathname = '/login', email = '', password = '', submitDisabled = true, submitText = 'Đăng nhập', extensionLogin = true, noResponse = false } = {}) {
  const emailEl = { value: email, disabled: false, offsetParent: {} };
  const passwordEl = { value: password, disabled: false, offsetParent: {} };
  const submitEl = { value: '', disabled: submitDisabled, offsetParent: {}, textContent: submitText, clickCount: 0,
    click() { this.clickCount += 1; } };
  const inputListeners = [];
  const changeListeners = [];
  let mutationCallback = null;

  const document = {
    getElementById: (id) => (id === 'email' ? emailEl : id === 'password' ? passwordEl : null),
    querySelectorAll: (selector) => (String(selector).includes('submit') ? [submitEl] : []),
    addEventListener: (type, callback) => {
      if (type === 'input') inputListeners.push(callback);
      if (type === 'change') changeListeners.push(callback);
    },
    documentElement: {},
  };

  class MutationObserver {
    constructor(callback) { mutationCallback = callback; }
    observe() {}
    disconnect() {}
  }

  const sandbox = {
    location: { origin: 'https://xingchiapi.com', pathname },
    document,
    MutationObserver,
    chrome: { runtime: { id: 'synthetic', sendMessage: noResponse ? () => undefined : () => Promise.resolve({ extensionLogin }) } },
    setTimeout,
    clearTimeout,
    __loginHelperDebounceMs: 0,
    __fireMutation: () => mutationCallback?.(),
    __fireInput: () => inputListeners.slice().forEach((cb) => cb({})),
    __fireChange: () => changeListeners.slice().forEach((cb) => cb({})),
  };
  vm.createContext(sandbox);
  vm.runInContext(helperSource, sandbox, { filename: 'login-helper.js' });

  return {
    emailEl, passwordEl, submitEl,
    fireMutation: sandbox.__fireMutation,
    fireInput: sandbox.__fireInput,
    fireChange: sandbox.__fireChange,
    inputListenerCount: () => inputListeners.length,
  };
}

test('không bấm khi chưa giải CAPTCHA (nút submit còn disabled)', async () => {
  const dom = createDom({ email: 'user@example.com', password: 'matkhau', submitDisabled: true });
  await tick();
  assert.equal(dom.submitEl.clickCount, 0, 'không được bấm khi captcha chưa xong');
});

test('bấm Submit sau khi CAPTCHA xong và form đã điền (event-driven)', async () => {
  const dom = createDom({ email: 'user@example.com', password: 'matkhau', submitDisabled: true });
  await tick();
  dom.submitEl.disabled = false;      // site bật submit sau khi có turnstile token
  dom.fireMutation();                 // MutationObserver bắt được attribute disabled đổi
  await tick();
  assert.equal(dom.submitEl.clickCount, 1, 'bấm đúng 1 lần khi captcha xong + form điền');
});

test('bấm qua sự kiện input khi captcha đã xong trước đó', async () => {
  const dom = createDom({ email: 'user@example.com', password: 'matkhau', submitDisabled: true });
  await tick();
  dom.submitEl.disabled = false;      // captcha đã xong (nút bật) nhưng chưa bấm
  dom.fireInput();                    // người dùng hoàn tất form -> sự kiện input
  await tick();
  assert.equal(dom.submitEl.clickCount, 1, 'bấm qua input event khi captcha đã xong');
});

test('không bấm khi còn thiếu mật khẩu dù captcha đã xong', async () => {
  const dom = createDom({ email: 'user@example.com', password: '', submitDisabled: false });
  await tick();
  dom.fireInput();
  await tick();
  assert.equal(dom.submitEl.clickCount, 0, 'không bấm khi thiếu mật khẩu');
});

test('không bấm hai lần (chống gửi trùng)', async () => {
  const dom = createDom({ email: 'user@example.com', password: 'matkhau', submitDisabled: true });
  await tick();
  dom.submitEl.disabled = false;
  dom.fireMutation();
  await tick();
  dom.fireInput();
  dom.fireMutation();
  await tick();
  assert.equal(dom.submitEl.clickCount, 1, 'chỉ bấm một lần dù có nhiều sự kiện');
});

test('không chạy trên trang không phải đăng nhập', async () => {
  const dom = createDom({ pathname: '/register', email: 'a@b.c', password: 'x', submitDisabled: false });
  await tick();
  dom.fireInput();
  dom.fireMutation();
  await tick();
  assert.equal(dom.submitEl.clickCount, 0, 'không tự bấm đăng nhập trên trang khác');
  assert.equal(dom.inputListenerCount(), 0, 'không lắng nghe sự kiện trên trang khác');
});

test('không tự bấm khi tab không do tiện ích mở để đăng nhập', async () => {
  const dom = createDom({ email: 'user@example.com', password: 'matkhau', submitDisabled: true, extensionLogin: false });
  await tick();
  dom.submitEl.disabled = false;
  dom.fireMutation();
  dom.fireInput();
  await tick();
  assert.equal(dom.submitEl.clickCount, 0, 'không bấm khi worker báo không phải tab đăng nhập của tiện ích');
  assert.equal(dom.inputListenerCount(), 0, 'không lắng nghe sự kiện khi không phải tab của tiện ích');
});

test('không tự bấm khi worker không phản hồi', async () => {
  const dom = createDom({ email: 'user@example.com', password: 'matkhau', submitDisabled: true, noResponse: true });
  await tick();
  dom.submitEl.disabled = false;
  dom.fireMutation();
  await tick();
  assert.equal(dom.submitEl.clickCount, 0, 'không bấm khi không có phản hồi từ worker');
});
