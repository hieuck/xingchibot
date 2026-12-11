/* API key plaintext belongs only to one requested view, never account state or storage. */
(() => {
  'use strict';

  const MASK = '••••••••••••';
  const statuses = { active: 'Đang hoạt động', inactive: 'Đã tắt', quota_exhausted: 'Hết quota', expired: 'Hết hạn', unknown: 'Chưa rõ trạng thái' };
  const validId = (value) => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value);
  const validKey = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{16,4096}$/.test(value);
  const node = (tag, className, text = '') => {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  };
  const button = (className, text) => {
    const element = node('button', `button ${className}`, text);
    element.type = 'button';
    return element;
  };
  const errorText = (error) => {
    if (error?.code === 'LOGIN_EXPIRED' || error?.code === 'IDENTITY_MISMATCH') return 'Đăng nhập lại tài khoản để xem API key.';
    if (error?.code === 'CANCELLED') return 'Lượt xem đã hủy. Tải lại danh sách để tiếp tục.';
    if (error?.code === 'RATE_LIMITED') return 'Xingchi đang giới hạn yêu cầu. Hãy thử lại sau.';
    return 'Chưa đọc được API key. Thử tải lại danh sách.';
  };

  function create({ accountId, send, isActive }) {
    const element = node('section', 'api-keys');
    element.setAttribute('aria-label', 'API key');
    element.setAttribute('aria-live', 'off');
    const heading = node('div', 'api-keys-heading');
    const title = node('h4', 'api-keys-title', 'API key');
    const loadButton = button('api-keys-load', 'Tải danh sách');
    heading.append(title, loadButton);
    const note = node('p', 'hint api-keys-note', 'Chỉ đọc khóa có sẵn. Khóa tự ẩn sau 30 giây hoặc khi rời khung.');
    const list = node('div', 'api-keys-list');
    const pager = node('div', 'api-keys-pager');
    const previous = button('api-keys-prev', 'Trang trước');
    const pageLabel = node('span', 'hint api-keys-page');
    const next = button('api-keys-next', 'Trang sau');
    pager.append(previous, pageLabel, next);
    pager.hidden = true;
    const feedback = node('p', 'hint api-keys-feedback', 'Chưa tải danh sách API key.');
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');
    element.append(heading, note, list, pager, feedback);

    let version = null;
    let available = false;
    let disposed = false;
    let epoch = 0;
    let timer = null;
    let deadline = 0;
    let page = 1;
    let pages = 0;
    let loading = false;
    let shown = null;
    let pendingRow = null;
    let rows = [];

    const active = () => !disposed && available && element.isConnected && document.visibilityState !== 'hidden'
      && (typeof document.hasFocus !== 'function' || document.hasFocus()) && isActive();
    const current = (ticket) => ticket === epoch && active();
    const responseMatches = (response) => response?.ok === true && response.accountId === accountId && response.keyViewVersion === version;
    function controls() {
      loadButton.disabled = disposed || !available || loading;
      previous.disabled = disposed || !available || loading || page <= 1;
      next.disabled = disposed || !available || loading || page >= pages;
      for (const row of rows) {
        row.show.disabled = disposed || !available;
        row.copy.disabled = disposed || !available || shown !== row;
        row.show.textContent = shown === row || pendingRow === row ? 'Ẩn' : 'Hiện';
      }
    }
    function hide() {
      epoch++;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      deadline = 0;
      for (const row of rows) row.value.textContent = MASK;
      if (shown || pendingRow) feedback.textContent = 'Đã ẩn API key. Hiện khóa để sao chép.';
      shown = null;
      pendingRow = null;
      loading = false;
      controls();
    }
    function clearList() {
      rows = [];
      list.replaceChildren();
      page = 1;
      pages = 0;
      pager.hidden = true;
      loadButton.textContent = 'Tải danh sách';
    }
    function update(account, connected) {
      const nextVersion = typeof account?.keyViewVersion === 'string' && account.keyViewVersion.length > 0 ? account.keyViewVersion : null;
      const nextAvailable = connected === true && account?.accountId === accountId && account.status === 'ready' && nextVersion !== null;
      if (version !== nextVersion || !nextAvailable) {
        hide();
        clearList();
        feedback.textContent = nextAvailable ? 'Chưa tải danh sách API key.'
          : connected ? 'Đăng nhập lại tài khoản để xem API key.' : 'Kết nối lại tiện ích để xem API key.';
      }
      version = nextVersion;
      available = nextAvailable;
      controls();
    }
    function copy(row) {
      if (!active() || shown !== row || Date.now() >= deadline) { hide(); return; }
      const ticket = epoch;
      try {
        if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('UNAVAILABLE');
        // Invoke within the click, before awaiting, to keep the browser's user activation.
        const write = navigator.clipboard.writeText(row.value.textContent);
        Promise.resolve(write).then(() => {
          if (current(ticket) && shown === row && Date.now() < deadline) feedback.textContent = 'Đã sao chép API key. Tự ẩn không xóa clipboard.';
        }, () => {
          if (current(ticket) && shown === row) feedback.textContent = 'Không thể sao chép. Thử lại khi trình duyệt cho phép clipboard.';
        });
      } catch {
        if (current(ticket)) feedback.textContent = 'Không thể sao chép. Thử lại khi trình duyệt cho phép clipboard.';
      }
    }
    async function reveal(row) {
      if (!active() || !rows.includes(row)) return;
      if (shown === row || pendingRow === row) { hide(); return; }
      hide();
      const ticket = epoch;
      pendingRow = row;
      loading = true;
      feedback.textContent = 'Đang đọc API key đã chọn…';
      controls();
      try {
        const response = await send('account:key:reveal', { accountId, keyViewVersion: version, keyId: row.id });
        if (!current(ticket) || pendingRow !== row || !rows.includes(row)) return;
        if (!responseMatches(response) || response.keyId !== row.id || !validKey(response.key)) throw new Error('BAD_RESPONSE');
        row.value.textContent = response.key;
        shown = row;
        pendingRow = null;
        deadline = Date.now() + 30000;
        timer = setTimeout(hide, 30000);
        feedback.textContent = 'Khóa đang hiện trong tối đa 30 giây. Chỉ sao chép khi cần sử dụng.';
      } catch (error) {
        if (current(ticket)) {
          hide();
          feedback.textContent = errorText(error);
        }
      } finally {
        if (ticket === epoch) { loading = false; controls(); }
      }
    }
    function renderRow(item) {
      const row = node('div', 'api-key-row');
      row.append(node('p', 'api-key-name', `${item.name || `Khóa ${item.id}`} · ID ${item.id}`),
        node('p', 'hint api-key-status', statuses[item.status] || statuses.unknown));
      const value = node('code', 'api-key-value', MASK);
      value.setAttribute('tabindex', '0');
      const actions = node('div', 'api-key-actions');
      const show = button('api-key-show', 'Hiện');
      const copyButton = button('api-key-copy', 'Sao chép');
      show.setAttribute('aria-label', `Hiện hoặc ẩn API key ID ${item.id} của tài khoản ${accountId}`);
      copyButton.setAttribute('aria-label', `Sao chép API key ID ${item.id} của tài khoản ${accountId}`);
      const entry = { id: item.id, element: row, value, show, copy: copyButton };
      show.addEventListener('click', () => { void reveal(entry); });
      copyButton.addEventListener('click', () => copy(entry));
      actions.append(show, copyButton);
      row.append(value, actions, node('p', 'hint api-key-copy-hint', 'Hiện khóa để sao chép.'));
      return entry;
    }
    async function load(requestedPage) {
      if (!active() || loading) return;
      hide();
      const ticket = epoch;
      loading = true;
      feedback.textContent = 'Đang tải danh sách API key…';
      controls();
      try {
        const response = await send('account:keys:list', { accountId, keyViewVersion: version, page: requestedPage });
        if (!current(ticket)) return;
        if (!responseMatches(response) || response.page !== requestedPage || !Number.isInteger(response.pages) || response.pages < 1 || response.pages > 10000 || requestedPage > response.pages
          || !Number.isSafeInteger(response.total) || response.total < 0 || !Array.isArray(response.items) || response.items.length > 10 || response.total < response.items.length
          || response.items.some((item) => !validId(item?.id) || typeof item.name !== 'string' || item.name.length > 80)
          || new Set(response.items.map((item) => item.id)).size !== response.items.length) throw new Error('BAD_RESPONSE');
        // Retain only the fields needed to render; never keep a server response or secret cache.
        rows = response.items.map((item) => renderRow({ id: item.id, name: item.name, status: item.status }));
        list.replaceChildren(...rows.map((row) => row.element));
        page = requestedPage;
        pages = response.pages;
        pager.hidden = pages <= 1;
        pageLabel.textContent = `Trang ${page}/${Math.max(1, pages)} · ${response.total} khóa`;
        loadButton.textContent = 'Tải lại danh sách';
        feedback.textContent = rows.length ? 'Danh sách đã tải. Chọn Hiện cho khóa cần xem.' : 'Chưa có API key. Tiện ích không tạo khóa mới.';
      } catch (error) {
        if (current(ticket)) feedback.textContent = errorText(error);
      } finally {
        if (ticket === epoch) { loading = false; controls(); }
      }
    }
    loadButton.addEventListener('click', () => { void load(1); });
    previous.addEventListener('click', () => { if (page > 1) void load(page - 1); });
    next.addEventListener('click', () => { if (page < pages) void load(page + 1); });
    const visibility = () => { if (document.visibilityState === 'hidden') hide(); };
    window.addEventListener('blur', hide);
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', visibility);
    controls();
    return {
      element, update, hide,
      dispose() {
        hide();
        disposed = true;
        clearList();
        window.removeEventListener('blur', hide);
        window.removeEventListener('pagehide', hide);
        document.removeEventListener('visibilitychange', visibility);
        element.remove();
        controls();
      },
    };
  }
  globalThis.XingchiApiKeys = { create };
})();
