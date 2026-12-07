import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../popup.html', import.meta.url), 'utf8');
const source = await readFile(new URL('../popup.js', import.meta.url), 'utf8');

class Element {
  constructor(tagName, attributes = {}, ownerDocument) {
    this.tagName = tagName.toUpperCase();
    this.attributes = { ...attributes };
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentNode = null;
    this.listeners = new Map();
    this.dataset = {};
    this.hidden = Object.hasOwn(attributes, 'hidden');
    this.disabled = Object.hasOwn(attributes, 'disabled');
    this.checked = false;
    this.value = attributes.value || '';
    this.ownText = '';
    if (this.tagName === 'TEMPLATE') this.content = new Element('fragment', {}, ownerDocument);
  }
  get id() { return this.attributes.id || ''; }
  set id(value) { this.attributes.id = value; }
  get firstElementChild() { return this.children[0] || null; }
  get textContent() { return this.ownText + this.children.map((child) => child.textContent).join(''); }
  set textContent(value) { this.ownText = String(value); this.children = []; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  dispatch(type, fields = {}) {
    const event = { type, preventDefault() {}, ...fields };
    for (const listener of this.listeners.get(type) || []) listener(event);
  }
  focus() { this.ownerDocument.activeElement = this; }
  setCustomValidity(message) { this.validationMessage = message; }
  reportValidity() { this.validityReported = true; return !this.validationMessage; }
  contains(element) { return this === element || this.children.some((child) => child.contains(element)); }
  insertBefore(element, before) {
    element.remove();
    const index = before ? this.children.indexOf(before) : this.children.length;
    this.children.splice(index, 0, element);
    element.parentNode = this;
    return element;
  }
  remove() {
    if (!this.parentNode) return;
    const siblings = this.parentNode.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentNode = null;
  }
  querySelector(selector) {
    const matches = (element) => selector.startsWith('.')
      ? (element.attributes.class || '').split(/\s+/).includes(selector.slice(1))
      : selector.startsWith('#') ? element.id === selector.slice(1) : element.tagName.toLowerCase() === selector;
    for (const child of this.children) {
      if (matches(child)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
  cloneNode(deep) {
    const copy = new Element(this.tagName, this.attributes, this.ownerDocument);
    copy.ownText = this.ownText;
    copy.value = this.value;
    if (deep) for (const child of this.children) copy.insertBefore(child.cloneNode(true), null);
    return copy;
  }
}

function documentFromHtml() {
  const document = new Element('document');
  document.ownerDocument = document;
  document.visibilityState = 'visible';
  const stack = [document];
  for (const token of html.match(/<!--[\s\S]*?-->|<![^>]*>|<[^>]+>|[^<]+/g) || []) {
    if (token.startsWith('<!')) continue;
    if (token.startsWith('</')) { stack.pop(); continue; }
    if (!token.startsWith('<')) { stack.at(-1).ownText += token; continue; }
    const [, tagName] = token.match(/^<([\w-]+)/);
    const attributes = {};
    for (const [, name, value] of token.slice(tagName.length + 1, -1).matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
      attributes[name] = value ?? '';
    }
    const element = new Element(tagName, attributes, document);
    stack.at(-1).insertBefore(element, null);
    if (!['meta', 'link', 'input', 'br', 'hr', 'img'].includes(tagName)) stack.push(element.content || element);
  }
  document.getElementById = (id) => document.querySelector(`#${id}`);
  return document;
}

const baseState = (accounts = []) => ({ accounts, pending: null, queue: { running: false, currentAccountId: null } });
const readyAccount = (changes = {}) => ({
  accountId: '42', identity: { id: '42', username: 'Test account', email: 'person@example.test' },
  label: 'First account', enabled: true, spinEnabled: true, resetTimezone: 'Asia/Shanghai',
  status: 'ready', busy: false, spinPending: false, dashboard: { checkin: { claimed_today: true }, lottery: { available_tickets: 0 } },
  ...changes,
});
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const flush = async () => { for (let index = 0; index < 12; index += 1) await Promise.resolve(); };

function popup({ initial = baseState(), handle } = {}) {
  const document = documentFromHtml();
  const window = new Element('window', {}, document);
  const messages = [];
  const runtimeListeners = [];
  let now = 10_000;
  class Clock extends Date { static now() { return now; } }
  const chrome = {
    runtime: {
      id: 'popup-test-extension',
      async sendMessage(message) {
        messages.push(structuredClone(message));
        return handle ? handle(message, initial) : { ok: true, state: initial };
      },
      onMessage: { addListener(listener) { runtimeListeners.push(listener); } },
    },
    storage: {
      local: {
        async get(keys) {
          const key = typeof keys === 'string' ? keys : Array.isArray(keys) ? keys[0] : Object.keys(keys ?? {})[0];
          if (key && (String(key).startsWith('xingchi.token.') || key !== 'accountCollapsed' && !String(key).startsWith('accountCollapsed.'))) {
            throw new Error('Popup must not access credential storage');
          }
          return {};
        },
        async set() {},
      },
    },
  };
  const console = new Proxy({}, { get() { return () => { throw new Error('Popup must not log credential-bearing data'); }; } });
  const context = vm.createContext({ document, window, navigator: { onLine: true }, chrome, console, Intl, Date: Clock });
  vm.runInContext(source, context, { filename: 'popup.js' });
  return {
    document, window, messages,
    el: (id) => document.getElementById(id),
    advance(ms) { now += ms; },
    publish(state) { for (const listener of runtimeListeners) listener({ type: 'state:changed', state }, { id: chrome.runtime.id }); },
  };
}

test('opening or focusing the popup never wakes automation', async () => {
  // Event-driven: mở/focus popup chỉ đọc state, không được kích hoạt check-in/spin.
  let readResolve;
  const read = new Promise((resolve) => { readResolve = resolve; });
  let wakes = 0;
  const app = popup({ handle: (message) => {
    if (message.type === 'state:get') return read;
    if (message.type === 'automation:wake') { wakes += 1; return { ok: true, state: baseState() }; }
    return { ok: true, state: baseState() };
  }});
  assert.deepEqual(app.messages.map(({ type }) => type), ['state:get']);
  assert.equal(wakes, 0, 'mở popup không được wake automation');
  app.window.dispatch('focus');
  app.window.dispatch('online');
  assert.equal(wakes, 0, 'focus/online không được wake automation');
  readResolve({ ok: true, state: baseState() });
  await flush();
  assert.equal(wakes, 0, 'khi state xong cũng không được wake');
  assert.equal(app.messages.filter(({ type }) => type === 'automation:wake').length, 0);
});

test('failed initialization shows reconnect; retry reads state without waking automation', async () => {
  let fail = true;
  let wakes = 0;
  const app = popup({ initial: baseState(), handle: (message) => {
    if (message.type === 'automation:wake') { wakes += 1; return { ok: true, state: baseState() }; }
    if (message.type === 'state:get' && fail) throw new Error('offline');
    return { ok: true, state: baseState() };
  } });
  await flush();
  assert.equal(app.el('connection-error').hidden, false);
  assert.deepEqual(app.messages.map(({ type }) => type), ['state:get']);
  assert.equal(wakes, 0, 'lỗi init không được wake');
  fail = false;
  app.el('retry').dispatch('click');
  await flush();
  assert.equal(app.messages.filter(({ type }) => type === 'state:get').length, 2, 'retry đọc lại state');
  assert.equal(wakes, 0, 'retry không được wake automation');
  assert.equal(app.el('connection-error').hidden, true);
});

test('manual token is cleared before verification and account waits for ID/label confirmation', async () => {
  // Catches accidental credential persistence/display and bypassing the confirmation boundary.
  const verification = deferred();
  const app = popup({ handle: (message) => message.type === 'account:manual' ? verification.promise : { ok: true, state: baseState() } });
  await flush();
  const input = app.el('manual-token');
  assert.ok(input, 'Manual access-token input is available');
  assert.equal(input.getAttribute('type'), 'password');
  assert.equal(app.el('manual-token-label')?.getAttribute('for'), 'manual-token');
  input.value = '  session-token-for-test  ';
  app.el('manual-form').dispatch('submit');
  assert.equal(input.value, '');
  assert.deepEqual(app.messages.at(-1), { type: 'account:manual', token: 'session-token-for-test' });
  assert.equal(app.el('manual-submit').disabled, true);
  assert.equal(app.messages.some(({ type }) => type === 'account:confirm'), false);
  assert.equal(app.document.textContent.includes('session-token-for-test'), false);
  const candidateState = { ...baseState(), pending: { tabId: null, accountId: '42', identity: { id: '42', username: 'Verified person', email: 'person@example.test' }, status: 'awaiting-confirmation' } };
  verification.resolve({ ok: true, state: candidateState });
  await flush();
  assert.equal(app.el('candidate-panel').hidden, false);
  assert.equal(app.el('accounts').children.length, 0, 'Verified candidates must not enter the account list before confirmation');
  assert.equal(app.el('candidate-id').textContent, '42');
  assert.equal(app.el('candidate-label').value, 'Verified person');
  assert.equal(app.document.activeElement, app.el('candidate-title'));
  assert.equal(app.messages.some(({ type }) => type === 'account:confirm'), false);
  app.el('candidate-label').value = 'My manual account';
  app.el('candidate-form').dispatch('submit');
  await flush();
  assert.deepEqual(app.messages.find(({ type }) => type === 'account:confirm'), { type: 'account:confirm', accountId: '42', label: 'My manual account' });
  assert.equal(app.messages.filter(({ type }) => type === 'automation:wake').length, 1, 'confirm wakes once (no init wake)');
  assert.equal(input.value, '');
});

for (const failure of [
  { name: 'worker error', result: { ok: false, error: { code: 'NO_TOKEN', message: 'session-secret-in-error' } } },
  { name: 'transport error', error: new Error('session-secret-in-error') },
]) {
  test(`manual ${failure.name} clears the input and never displays raw error details`, async () => {
    const verification = deferred();
    const app = popup({ handle: (message) => message.type === 'account:manual' ? verification.promise : { ok: true, state: baseState() } });
    await flush();
    assert.ok(app.el('manual-token'), 'Manual access-token input is available');
    app.el('manual-token').value = 'session-secret-in-error';
    app.el('manual-form').dispatch('submit');
    assert.equal(app.el('manual-token').value, '');
    if (failure.error) verification.reject(failure.error);
    else verification.resolve(failure.result);
    await flush();
    assert.equal(app.el('feedback').dataset.tone, 'error');
    assert.equal(app.document.textContent.includes('session-secret-in-error'), false);
    assert.equal(app.el('manual-token').value, '');
    assert.equal(app.el('manual-submit').disabled, false);
  });
}

test('blank manual token is rejected locally without sending credentials', async () => {
  const app = popup();
  await flush();
  assert.ok(app.el('manual-token'), 'Manual access-token input is available');
  app.el('manual-token').value = '  ';
  app.el('manual-form').dispatch('submit');
  await flush();
  assert.equal(app.messages.some(({ type }) => type === 'account:manual'), false);
  assert.equal(app.el('manual-token').value, '');
  assert.equal(app.el('manual-token').validityReported, true);
  assert.ok(app.el('manual-token').validationMessage);
});

test('manual submit cannot replace a candidate while its verification is in flight', async () => {
  const verification = deferred();
  const app = popup({ handle: (message) => message.type === 'account:manual' ? verification.promise : { ok: true, state: baseState() } });
  await flush();
  assert.ok(app.el('manual-token'), 'Manual access-token input is available');
  app.el('manual-token').value = 'first-test-token';
  app.el('manual-form').dispatch('submit');
  app.el('manual-token').value = 'second-test-token';
  app.el('manual-form').dispatch('submit');
  assert.equal(app.el('manual-token').value, '');
  assert.equal(app.messages.filter(({ type }) => type === 'account:manual').length, 1);
  verification.resolve({ ok: true, state: baseState() });
  await flush();
});

test('toggle wakes automation; refresh does not; concurrent mutations coalesce', async () => {
  const initial = baseState([readyAccount(), readyAccount({ accountId: '84', label: 'Second account' })]);
  let heldWake = null;
  const app = popup({ initial, handle: (message) => message.type === 'automation:wake' && heldWake
    ? heldWake.promise : { ok: true, state: initial } });
  await flush();
  const first = app.el('accounts').children[0];
  const enable = first.querySelector('.account-enable');
  enable.checked = false;
  enable.dispatch('change');
  await flush();
  // account:toggle là lệnh đổi trạng thái rõ ràng -> wake 1 lần (không có wake lúc mở popup).
  assert.equal(app.messages.filter(({ type }) => type === 'automation:wake').length, 1);
  // account:refresh chỉ đọc dữ liệu, KHÔNG được kích hoạt check-in/spin của cả hàng đợi.
  first.querySelector('.refresh-account').dispatch('click');
  await flush();
  assert.equal(app.messages.filter(({ type }) => type === 'automation:wake').length, 1, 'refresh không được wake automation');
  // Hai mutation account:automation cùng lúc -> gộp thành 1 wake.
  heldWake = deferred();
  first.querySelector('.account-spin-enable').dispatch('change');
  app.el('accounts').children[1].querySelector('.reset-timezone').dispatch('change');
  await flush();
  assert.equal(app.messages.filter(({ type }) => type === 'automation:wake').length, 2, 'Concurrent mutations share one unscoped wake');
  heldWake.resolve({ ok: true, state: initial });
  await flush();
  assert.equal(first.querySelector('.account-spin-enable').disabled, false);
});

test('a failed follow-up wake stays visible instead of being overwritten by the next success', async () => {
  const initial = baseState([readyAccount()]);
  let wakeCount = 0;
  const app = popup({ initial, handle: (message) => {
    if (message.type === 'automation:wake' && ++wakeCount > 1) return { ok: false, error: { code: 'REQUEST_FAILED' } };
    return { ok: true, state: initial };
  } });
  await flush();
  // Mutation đầu: wake #1 thành công.
  app.el('accounts').children[0].querySelector('.reset-timezone').dispatch('change');
  await flush();
  assert.equal(app.el('feedback').dataset.tone, 'success');
  // Mutation follow-up: wake #2 lỗi -> phải hiện error, không bị lấp bởi trạng thái thành công.
  app.el('accounts').children[0].querySelector('.account-spin-enable').dispatch('change');
  await flush();
  assert.equal(app.el('feedback').dataset.tone, 'error');
});

test('renders an unverified check-in nested in an automated result', async () => {
  const app = popup({ initial: baseState([readyAccount({
    dashboard: { checkin: { claimed_today: false }, lottery: { available_tickets: 0 } },
    lastResult: { kind: 'automated', checkin: { kind: 'submitted-unverified' }, spin: { kind: 'disabled' } },
  })]) });
  await flush();
  assert.match(app.el('accounts').children[0].querySelector('.checkin-status').textContent, /Đã gửi; chưa xác minh/);
});


test('automation controls preserve account-specific messages and queue advances visibly', async () => {
  const initial = baseState([readyAccount(), readyAccount({ accountId: '84', label: 'Second account', enabled: false, spinEnabled: true })]);
  const app = popup({ initial });
  await flush();
  const first = app.el('accounts').children[0];
  const spin = first.querySelector('.account-spin-enable');
  spin.checked = false;
  spin.dispatch('change');
  await flush();
  assert.deepEqual(app.messages.find(({ type }) => type === 'account:automation'), { type: 'account:automation', accountId: '42', spinEnabled: false });
  const timezone = first.querySelector('.reset-timezone');
  timezone.value = 'UTC';
  timezone.dispatch('change');
  await flush();
  assert.deepEqual(app.messages.filter(({ type }) => type === 'account:automation').at(-1), { type: 'account:automation', accountId: '42', resetTimezone: 'UTC' });
  assert.equal(app.messages.filter(({ type }) => type === 'automation:wake').length, 2, 'Two settings mutations each wake; no init wake');
  app.el('start-all').dispatch('click');
  await flush();
  assert.ok(app.messages.some(({ type }) => type === 'queue:start'));
  app.publish({ ...initial, queue: { running: true, currentAccountId: '42' } });
  assert.match(app.el('queue-status').textContent, /First account/);
  app.publish({ ...initial, queue: { running: true, currentAccountId: '84' } });
  assert.match(app.el('queue-status').textContent, /Second account/);
  assert.equal(app.el('start-all').disabled, true);
  assert.equal(app.el('stop-queue').disabled, false);
});

test('popup opens the aggregate dashboard without a follow-up automation wake and explains durable login', async () => {
  const app = popup(); await flush();
  assert.ok(app.el('open-dashboard'), 'The dashboard must be discoverable from the popup');
  app.messages.length = 0;
  app.el('open-dashboard').dispatch('click'); await flush();
  assert.deepEqual(app.messages.map((message) => message.type), ['dashboard:open']);
  assert.doesNotMatch(html, /Token chỉ được giữ trong phiên tiện ích|Sau khi đóng Chrome hoặc tải lại tiện ích, bạn cần kết nối lại/);
  assert.match(html, /Token được lưu trong kho riêng của tiện ích/);
});

test('switch account sends account:switch for the clicked account', async () => {
  const initial = baseState([readyAccount(), readyAccount({ accountId: '84', label: 'Second account' })]);
  const app = popup({ initial });
  await flush();
  const second = app.el('accounts').children[1];
  second.querySelector('.account-switch').dispatch('click');
  await flush();
  assert.deepEqual(app.messages.find((message) => message.type === 'account:switch'), { type: 'account:switch', accountId: '84' });
});

test('collapsed card shows the compact balance and restores the full balance on expand', async () => {
  const account = readyAccount({ dashboard: { checkin: { claimed_today: true }, lottery: { available_tickets: 0 }, profile: { balance: 123456 } } });
  const app = popup({ initial: baseState([account]) });
  await flush();
  const card = app.el('accounts').children[0];
  const toggle = card.querySelector('.account-toggle');
  const collapsed = card.querySelector('.account-collapsed-balance');
  const details = card.querySelector('.account-details');
  const full = card.querySelector('.balance');
  assert.equal(details.hidden, false);
  assert.equal(collapsed.hidden, true);
  toggle.dispatch('click');
  await flush();
  assert.equal(details.hidden, true);
  assert.equal(collapsed.hidden, false);
  assert.equal(collapsed.textContent, `Số dư ${full.textContent}`);
  assert.ok(/\d/.test(full.textContent));
  toggle.dispatch('click');
  await flush();
  assert.equal(details.hidden, false);
  assert.equal(collapsed.hidden, true);
});
test('switch button labels and actions follow the account login state', async () => {
  // Đã kết nối -> Chuyển tài khoản / account:switch
  const ready = popup({ initial: baseState([readyAccount({ accountId: '42' })]) });
  await flush();
  let button = ready.el('accounts').children[0].querySelector('.account-switch');
  assert.equal(button.textContent, 'Chuyển tài khoản');
  assert.equal(button.dataset.action, 'switch');
  button.dispatch('click');
  await flush();
  assert.deepEqual(ready.messages.find((m) => m.type === 'account:switch'), { type: 'account:switch', accountId: '42' });

  // Cần đăng nhập lại -> Đăng nhập lại / account:relogin, KHÔNG bao giờ account:switch
  for (const status of ['expired', 'needs-login', 'identity-mismatch']) {
    const app = popup({ initial: baseState([readyAccount({ accountId: '42', status })]) });
    await flush();
    const card = app.el('accounts').children[0];
    const button = card.querySelector('.account-switch');
    assert.equal(button.textContent, 'Đăng nhập lại', `${status}: nhãn`);
    assert.equal(button.dataset.action, 'relogin', `${status}: hành động`);
    button.dispatch('click');
    await flush();
    assert.deepEqual(app.messages.find((m) => m.type === 'account:relogin'), { type: 'account:relogin', accountId: '42' }, `${status}: gửi account:relogin`);
    assert.equal(app.messages.some((m) => m.type === 'account:switch'), false, `${status}: không được account:switch`);
  }
});

test('switch button returns to Chuyển tài khoản once the account reconnects', async () => {
  const app = popup({ initial: baseState([readyAccount({ accountId: '42', status: 'expired' })]) });
  await flush();
  const button = app.el('accounts').children[0].querySelector('.account-switch');
  assert.equal(button.textContent, 'Đăng nhập lại');
  // Đăng nhập lại thành công -> popup nhận state ready và cập nhật lại nút.
  app.publish(baseState([readyAccount({ accountId: '42', status: 'ready' })]));
  await flush();
  assert.equal(button.textContent, 'Chuyển tài khoản');
  assert.equal(button.dataset.action, 'switch');
  button.dispatch('click');
  await flush();
  assert.deepEqual(app.messages.find((m) => m.type === 'account:switch'), { type: 'account:switch', accountId: '42' });
  assert.equal(app.messages.some((m) => m.type === 'account:relogin'), false);
});
