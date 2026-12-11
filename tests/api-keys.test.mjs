import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../api-keys.js', import.meta.url), 'utf8').catch(() => '');
const KEY_A = 'synthetic_key_abcdefghijklmnopqrstuvwxyz';
const KEY_B = 'synthetic_key_zyxwvutsrqponmlkjihgfedcba';
const VERSION = 'worker-a:7:0';
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = async () => { for (let index = 0; index < 16; index++) await Promise.resolve(); };

class Node {
  constructor(tag, document) { this.tagName = tag; this.ownerDocument = document; this.children = []; this.parentNode = null; this.attributes = {}; this.listeners = new Map(); this.hidden = false; this.disabled = false; this.ownText = ''; this.className = ''; }
  get textContent() { return this.ownText + this.children.map((child) => child.textContent).join(''); }
  set textContent(value) { this.replaceChildren(); this.ownText = String(value); }
  get isConnected() { return this === this.ownerDocument || !!this.parentNode?.isConnected; }
  append(...children) { for (const child of children) { child.remove(); child.parentNode = this; this.children.push(child); } }
  replaceChildren(...children) { for (const child of this.children) child.parentNode = null; this.children = []; this.ownText = ''; this.append(...children); }
  remove() { if (!this.parentNode) return; const siblings = this.parentNode.children; siblings.splice(siblings.indexOf(this), 1); this.parentNode = null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  addEventListener(type, listener) { const list = this.listeners.get(type) || []; list.push(listener); this.listeners.set(type, list); }
  removeEventListener(type, listener) { this.listeners.set(type, (this.listeners.get(type) || []).filter((item) => item !== listener)); }
  dispatch(type) { if (this.disabled && type === 'click') return; for (const listener of this.listeners.get(type) || []) listener({ type, target: this }); }
  querySelectorAll(selector) { return this.children.flatMap((child) => [...(selector.startsWith('.') ? child.className.split(/\s+/).includes(selector.slice(1)) : child.tagName === selector) ? [child] : [], ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}
const listReply = (fields = {}) => ({ ok: true, accountId: '42', keyViewVersion: VERSION, items: [{ id: '11', name: 'Ứng dụng A', status: 'active' }, { id: '12', name: 'Ứng dụng B', status: 'inactive' }], page: 1, pages: 1, total: 2, ...fields });
const revealReply = (fields = {}) => ({ ok: true, accountId: '42', keyViewVersion: VERSION, keyId: '11', key: KEY_A, ...fields });
function app({ handle, clipboard = () => Promise.resolve() } = {}) {
  const document = new Node('document'); document.ownerDocument = document; document.visibilityState = 'visible'; document.hasFocus = () => focused;
  document.createElement = (tag) => new Node(tag, document);
  const window = new Node('window', document);
  let focused = true; let now = 1000; let timerId = 0; const timers = new Map(); const requests = []; const copies = [];
  class Clock extends Date { static now() { return now; } }
  const context = vm.createContext({ document, window, Date: Clock,
    setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { at: now + delay, fn }); return id; }, clearTimeout(id) { timers.delete(id); },
    navigator: { clipboard: clipboard === null ? undefined : { writeText(text) { copies.push(text); return clipboard(text); } } },
    chrome: { storage: new Proxy({}, { get() { throw new Error('API key widget must not use storage'); } }) },
    console: new Proxy({}, { get() { return () => { throw new Error('API key widget must not log'); }; } }),
  });
  vm.runInContext(source, context, { filename: 'api-keys.js' });
  assert.equal(typeof context.XingchiApiKeys?.create, 'function', 'API key widget must expose its real create function');
  function create() {
    let active = true;
    const widget = context.XingchiApiKeys.create({ accountId: '42', isActive: () => active, send: async (type, fields) => {
      const message = { type, ...fields }; requests.push(structuredClone(message));
      return handle ? handle(message) : type === 'account:keys:list' ? listReply() : revealReply({ keyId: fields.keyId, key: fields.keyId === '12' ? KEY_B : KEY_A });
    } });
    document.append(widget.element); widget.update({ accountId: '42', status: 'ready', keyViewVersion: VERSION }, true);
    return { widget, el: (selector) => widget.element.querySelector(selector), rows: () => widget.element.querySelectorAll('.api-key-row'), inactive() { active = false; widget.hide(); } };
  }
  return { create, document, window, requests, copies, timers,
    advance(ms, runTimers = true) { now += ms; if (runTimers) for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); } },
    blur() { focused = false; window.dispatch('blur'); }, focus() { focused = true; window.dispatch('focus'); },
  };
}
async function loaded(options) { const harness = app(options); const view = harness.create(); view.el('.api-keys-load').dispatch('click'); await flush(); return { ...harness, ...view }; }
async function revealed(options) { const harness = await loaded(options); harness.rows()[0].querySelector('.api-key-show').dispatch('click'); await flush(); return harness; }
const shownValue = (view, index = 0) => view.rows()[index]?.querySelector('.api-key-value').textContent;

// Catches eager fetch and accidental metadata/plaintext mixing before a specific reveal.
test('API key widget loads metadata only on click and reveals only the selected key', async () => {
  const h = app(); const view = h.create();
  assert.equal(h.requests.length, 0);
  view.el('.api-keys-load').dispatch('click'); await flush();
  assert.deepEqual(h.requests, [{ type: 'account:keys:list', accountId: '42', keyViewVersion: VERSION, page: 1 }]);
  assert.equal(view.rows().length, 2); assert.match(view.widget.element.textContent, /Ứng dụng A/);
  assert.equal(view.widget.element.textContent.includes(KEY_A), false);
  assert.equal(view.rows()[0].querySelector('.api-key-copy').disabled, true);
  assert.match(view.widget.element.textContent, /Hiện khóa để sao chép/);
  view.rows()[1].querySelector('.api-key-show').dispatch('click'); await flush();
  assert.deepEqual(h.requests[1], { type: 'account:key:reveal', accountId: '42', keyViewVersion: VERSION, keyId: '12' });
  assert.equal(shownValue(view, 1), KEY_B); assert.equal(shownValue(view).includes(KEY_A), false);
});
test('API key copy runs in the original click and hide scrubs plaintext instead of masking CSS', async () => {
  const h = await revealed(); const row = h.rows()[0]; const copy = row.querySelector('.api-key-copy');
  copy.dispatch('click'); assert.deepEqual(h.copies, [KEY_A], 'clipboard write happens before any microtask'); await flush();
  assert.match(h.el('.api-keys-feedback').textContent, /Đã sao chép/); assert.equal(h.el('.api-keys-feedback').textContent.includes(KEY_A), false);
  row.querySelector('.api-key-show').dispatch('click');
  assert.equal(h.widget.element.textContent.includes(KEY_A), false); assert.equal(copy.disabled, true);
  copy.dispatch('click'); assert.equal(h.copies.length, 1);
  row.querySelector('.api-key-show').dispatch('click'); await flush();
  assert.equal(h.requests.filter((entry) => entry.type === 'account:key:reveal').length, 2, 'show after hiding reads again');
});
test('API key failed clipboard write displays no raw error and missing clipboard is recoverable', async () => {
  const h = await revealed({ clipboard() { throw new Error(KEY_A); } });
  h.rows()[0].querySelector('.api-key-copy').dispatch('click'); await flush();
  assert.match(h.el('.api-keys-feedback').textContent, /Không.*sao chép/);
  assert.equal(h.el('.api-keys-feedback').textContent.includes(KEY_A), false);
});
test('API key reveal expires at 30 seconds without extending its timer on ordinary updates', async () => {
  const h = await revealed(); h.advance(29999); assert.equal(shownValue(h), KEY_A);
  h.widget.update({ accountId: '42', status: 'ready', keyViewVersion: VERSION }, true);
  h.advance(1); assert.equal(h.widget.element.textContent.includes(KEY_A), false);
  h.rows()[0].querySelector('.api-key-copy').dispatch('click'); assert.equal(h.copies.length, 0);
});
test('API key Copy enforces the deadline even when the timer has not run', async () => {
  const h = await revealed(); h.advance(30000, false);
  assert.equal(shownValue(h), KEY_A, 'simulate a delayed browser timer');
  h.rows()[0].querySelector('.api-key-copy').dispatch('click');
  assert.equal(h.copies.length, 0); assert.equal(h.widget.element.textContent.includes(KEY_A), false);
});
for (const event of ['blur', 'pagehide', 'hidden']) {
  test(`API key ${event} immediately scrubs an already visible key`, async () => {
    const h = await revealed(); assert.equal(shownValue(h), KEY_A);
    if (event === 'hidden') { h.document.visibilityState = 'hidden'; h.document.dispatch('visibilitychange'); }
    else if (event === 'blur') h.blur();
    else h.window.dispatch('pagehide');
    assert.equal(h.widget.element.textContent.includes(KEY_A), false);
    h.focus(); h.document.visibilityState = 'visible'; h.document.dispatch('visibilitychange');
    assert.equal(h.widget.element.textContent.includes(KEY_A), false);
  });
}
for (const clipboard of [null, () => Promise.reject(new Error(KEY_A))]) {
  test(`API key ${clipboard === null ? 'unavailable' : 'denied'} clipboard is safe and recoverable`, async () => {
    const h = await revealed({ clipboard }); h.rows()[0].querySelector('.api-key-copy').dispatch('click'); await flush();
    assert.match(h.el('.api-keys-feedback').textContent, /Không.*sao chép/);
    assert.equal(h.el('.api-keys-feedback').textContent.includes(KEY_A), false);
    assert.equal(shownValue(h), KEY_A);
  });
}
test('API key late clipboard completion cannot overwrite the hidden state or extend its lifetime', async () => {
  const gate = deferred(); const h = await revealed({ clipboard: () => gate.promise });
  h.rows()[0].querySelector('.api-key-copy').dispatch('click'); h.widget.hide(); const message = h.el('.api-keys-feedback').textContent;
  gate.resolve(); await flush(); assert.equal(h.el('.api-keys-feedback').textContent, message);
  assert.equal(h.widget.element.textContent.includes(KEY_A), false); assert.equal(h.timers.size, 0);
});
test('API key reversed reveal responses cannot replace the most recently selected row', async () => {
  const first = deferred(); const second = deferred();
  const h = await loaded({ handle: (message) => message.type === 'account:keys:list' ? listReply() : message.keyId === '11' ? first.promise : second.promise });
  h.rows()[0].querySelector('.api-key-show').dispatch('click'); h.rows()[1].querySelector('.api-key-show').dispatch('click');
  second.resolve(revealReply({ keyId: '12', key: KEY_B })); await flush();
  first.resolve(revealReply()); await flush();
  assert.equal(shownValue(h, 1), KEY_B); assert.equal(h.widget.element.textContent.includes(KEY_A), false);
});
test('API key a hidden view also drops late list metadata instead of reviving controls', async () => {
  const gate = deferred(); const h = app({ handle: () => gate.promise }); const view = h.create();
  view.el('.api-keys-load').dispatch('click'); view.widget.hide(); gate.resolve(listReply()); await flush();
  assert.equal(view.rows().length, 0); assert.equal(view.el('.api-keys-load').disabled, false);
});

for (const event of ['blur', 'pagehide', 'hidden', 'context', 'dispose', 'version', 'worker-restart', 'stop', 'logout', 'disconnect']) {
  test(`API key ${event} scrubs visible plaintext and rejects an in-flight reveal`, async () => {
    const pending = deferred(); let hold = false;
    const h = await revealed({ handle: (message) => message.type === 'account:keys:list' ? listReply() : hold ? pending.promise : revealReply() });
    hold = true;
    h.rows()[0].querySelector('.api-key-show').dispatch('click'); h.rows()[0].querySelector('.api-key-show').dispatch('click');
    if (event === 'blur') h.blur();
    else if (event === 'pagehide') h.window.dispatch('pagehide');
    else if (event === 'hidden') { h.document.visibilityState = 'hidden'; h.document.dispatch('visibilitychange'); }
    else if (event === 'context') h.inactive();
    else if (event === 'dispose') h.widget.dispose();
    else h.widget.update({ accountId: '42', status: event === 'logout' ? 'expired' : 'ready', keyViewVersion: event === 'version' ? 'worker-a:8:0' : event === 'worker-restart' ? 'worker-b:7:0' : event === 'stop' ? 'worker-a:7:1' : VERSION }, event !== 'disconnect');
    pending.resolve(revealReply()); await flush();
    assert.equal(h.widget.element.textContent.includes(KEY_A), false);
    assert.equal(h.document.textContent.includes(KEY_A), false);
  });
}
test('API key masking while a reveal is loading prevents a late reply from reappearing', async () => {
  const pending = deferred(); const h = await loaded({ handle: (message) => message.type === 'account:keys:list' ? listReply() : pending.promise });
  h.rows()[0].querySelector('.api-key-show').dispatch('click'); h.widget.hide(); pending.resolve(revealReply()); await flush();
  assert.equal(h.widget.element.textContent.includes(KEY_A), false);
});
test('API key simultaneous views of one account never inherit plaintext or cancel each other', async () => {
  const h = app(); const first = h.create(); const second = h.create();
  for (const view of [first, second]) { view.el('.api-keys-load').dispatch('click'); await flush(); }
  first.rows()[0].querySelector('.api-key-show').dispatch('click'); await flush();
  assert.equal(shownValue(first), KEY_A); assert.equal(second.widget.element.textContent.includes(KEY_A), false);
  second.widget.hide(); assert.equal(shownValue(first), KEY_A);
  first.rows()[1].querySelector('.api-key-show').dispatch('click'); await flush();
  assert.equal(first.widget.element.textContent.includes(KEY_A), false); assert.equal(shownValue(first, 1), KEY_B);
});
for (const mismatch of [{ accountId: '43' }, { keyViewVersion: 'worker-a:8:0' }, { keyId: '12' }, { key: 'sk-*************' }, { key: '<img onerror=secret>' }]) {
  test(`API key rejects mismatched or malformed detail ${JSON.stringify(mismatch)}`, async () => {
    const h = await loaded({ handle: (message) => message.type === 'account:keys:list' ? listReply() : revealReply(mismatch) });
    h.rows()[0].querySelector('.api-key-show').dispatch('click'); await flush();
    assert.equal(h.rows()[0].querySelector('.api-key-copy').disabled, true);
    assert.notEqual(shownValue(h), KEY_A);
  });
}
test('API key pagination is explicit and a page change cancels prior plaintext', async () => {
  const h = await revealed({ handle: (message) => message.type === 'account:key:reveal' ? revealReply() : listReply({ items: message.page === 1 ? [{ id: '11', name: 'A', status: 'active' }] : [{ id: '21', name: 'B', status: 'unknown' }], page: message.page, pages: 2, total: 11 }) });
  h.el('.api-keys-next').dispatch('click'); await flush();
  assert.equal(h.requests.at(-1).page, 2); assert.equal(h.widget.element.textContent.includes(KEY_A), false);
  assert.equal(h.el('.api-keys-next').disabled, true); assert.equal(h.el('.api-keys-prev').disabled, false);
});
for (const invalid of [{ pages: 0 }, { total: 1 }]) {
  test(`API key list rejects inconsistent page metadata ${JSON.stringify(invalid)}`, async () => {
    const h = await loaded({ handle: () => listReply(invalid) });
    assert.equal(h.rows().length, 0, 'inconsistent metadata must not create key rows');
    assert.match(h.el('.api-keys-feedback').textContent, /Chưa đọc được/);
  });
}
test('API key list rejects a requested page beyond the reported last page', async () => {
  const h = await loaded({ handle: (message) => message.page === 1
    ? listReply({ items: [{ id: '11', name: 'Allowed page', status: 'active' }], pages: 2, total: 11 })
    : listReply({ items: [{ id: '21', name: 'Invalid page metadata', status: 'active' }], page: 2, pages: 1, total: 11 }) });
  h.el('.api-keys-next').dispatch('click'); await flush();
  assert.equal(h.widget.element.textContent.includes('Invalid page metadata'), false);
  assert.match(h.el('.api-keys-feedback').textContent, /Chưa đọc được/);
});

test('API key empty list and server errors remain safe and do not create or mutate keys', async () => {
  let fail = false;
  const h = app({ handle: () => { if (fail) throw Object.assign(new Error(KEY_A), { code: 'LOGIN_EXPIRED' }); return listReply({ items: [], total: 0, pages: 1 }); } }); const view = h.create();
  view.el('.api-keys-load').dispatch('click'); await flush(); assert.match(view.widget.element.textContent, /Chưa có API key/);
  fail = true; view.el('.api-keys-load').dispatch('click'); await flush();
  assert.match(view.el('.api-keys-feedback').textContent, /[Đđ]ăng nhập lại/); assert.equal(view.widget.element.textContent.includes(KEY_A), false);
  assert.ok(h.requests.every((entry) => entry.type === 'account:keys:list'));
});
test('API key names render as text and secrets never enter attributes or live announcements', async () => {
  const h = await revealed({ handle: (message) => message.type === 'account:keys:list' ? listReply({ items: [{ id: '11', name: '<img src=x onerror=alert(1)>', status: 'active' }] }) : revealReply({ key: 'a'.repeat(4096) }) });
  assert.equal(h.el('img'), null); assert.ok(h.widget.element.textContent.includes('<img src=x onerror=alert(1)>'));
  assert.equal(h.widget.element.getAttribute('aria-live'), 'off');
  const inspect = (node) => { assert.ok(!JSON.stringify(node.attributes).includes('a'.repeat(4096))); for (const child of node.children) inspect(child); }; inspect(h.widget.element);
  assert.ok(!h.el('.api-keys-feedback').textContent.includes('a'.repeat(4096)));
});
