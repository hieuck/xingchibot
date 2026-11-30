'use strict';

(() => {
  const byId = (id) => document.getElementById(id);
  const ui = {
    feedback: byId('feedback'), accounts: byId('accounts'), template: byId('account-template'),
    loading: byId('loading'), empty: byId('empty'), error: byId('connection-error'),
    count: byId('account-count'), enabledCount: byId('enabled-count'),
    add: byId('add-account'), capture: byId('capture-account'), retry: byId('retry'),
    candidate: byId('candidate-panel'), candidateTitle: byId('candidate-title'),
    candidateId: byId('candidate-id'), candidateEmail: byId('candidate-email'),
    candidateLabel: byId('candidate-label'), candidateForm: byId('candidate-form'),
    confirm: byId('confirm-account'), start: byId('start-all'), stop: byId('stop-queue'),
    queueBadge: byId('queue-badge'), queueStatus: byId('queue-status'),
  };
  const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
  const integer = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
  const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  const cards = new Map();
  const pendingActions = new Set();
  let state = { accounts: [], pending: null, queue: { running: false } };
  let connected = false;
  let candidateId = null;
  let removingId = null;
  let sequence = 0;
  let readInFlight = null;
  let readAgain = false;

  // Only known error codes become UI text; raw network errors can contain credentials.
  const errorMessages = {
    STORAGE_UNAVAILABLE: 'Không mở được kho phiên. Thử mở lại tiện ích.',
    NO_PENDING_TAB: 'Bấm Thêm tài khoản trước, rồi đăng nhập trong trang vừa mở.',
    CAPTURE_EXPIRED: 'Bước thêm tài khoản đã hết hạn. Bấm Thêm tài khoản để bắt đầu lại.',
    WRONG_TAB: 'Trang đăng nhập đã chuyển sang website khác. Bấm Thêm tài khoản để mở lại Xingchi.',
    CAPTURE_FAILED: 'Chưa xác minh được đăng nhập. Đăng nhập xong trên Xingchi rồi thử lại.',
    LOGIN_EXPIRED: 'Phiên đã hết hạn. Thêm lại tài khoản và đăng nhập để kết nối lại.',
    UNKNOWN_ACCOUNT: 'Tài khoản không còn trong tiện ích. Hãy tải lại danh sách.',
    INVALID_PROFILE: 'Xingchi chưa trả về ID hợp lệ. Đăng nhập rồi xác minh lại.',
    BAD_RESPONSE: 'Chưa đọc được dữ liệu Xingchi. Dữ liệu thiếu được hiển thị bằng dấu —.',
    API_ERROR: 'Xingchi chưa hoàn tất yêu cầu. Một số dữ liệu có thể chưa tải được.',
    REQUEST_FAILED: 'Chưa kết nối được Xingchi. Kiểm tra lại trạng thái trước khi thử điểm danh tiếp.',
    TIMEOUT: 'Xingchi phản hồi quá lâu. Kiểm tra lại trạng thái trước khi thử điểm danh tiếp.',
    CANCELLED: 'Đã dừng các bước chưa gửi.',
    DISABLED: 'Bật điểm danh cho tài khoản này trước khi chạy.',
    CHECKIN_UNKNOWN: 'Chưa xác định được trạng thái điểm danh. Chưa gửi yêu cầu nhận thưởng.',
    BUSY: 'Đang xử lý thao tác trước. Hãy đợi lượt hiện tại hoàn tất.',
    NO_TOKEN: 'Chưa có phiên đăng nhập. Đăng nhập trên trang Xingchi rồi xác minh lại.',
    IDENTITY_MISMATCH: 'ID tài khoản đã thay đổi. Hãy xác minh lại trước khi tiếp tục.',
    RATE_LIMITED: 'Xingchi đang giới hạn yêu cầu. Hãy thử lại sau.',
    CHECKIN_ALREADY_CLAIMED: 'Tài khoản đã nhận điểm danh hôm nay.',
  };

  function text(value, fallback = '—') {
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, 160) : fallback;
  }

  function number(value) {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  function amount(value) {
    const result = number(value);
    return result === null ? '—' : money.format(result);
  }

  function count(value) {
    const result = number(value);
    return result === null ? '—' : integer.format(result);
  }

  function feedback(message, tone = 'info') {
    ui.feedback.textContent = message;
    ui.feedback.dataset.tone = tone;
    ui.feedback.hidden = !message;
  }

  function errorText(error) {
    const code = typeof error === 'string' ? error : error?.code;
    return Object.hasOwn(errorMessages, code) ? errorMessages[code] : 'Chưa hoàn tất thao tác. Kiểm tra đăng nhập rồi thử lại; không tự gửi lại yêu cầu điểm danh.';
  }

  function acceptState(next) {
    if (!next || !Array.isArray(next.accounts)) return false;
    state = next;
    connected = true;
    ui.loading.hidden = true;
    ui.error.hidden = true;
    render();
    return true;
  }

  async function send(type, fields = {}) {
    if (!globalThis.chrome?.runtime?.sendMessage) throw new Error('UNAVAILABLE');
    const response = await chrome.runtime.sendMessage({ type, ...fields });
    if (response?.state) acceptState(response.state);
    if (!response || response.ok === false) {
      const failure = new Error('COMMAND_FAILED');
      failure.code = response?.error?.code || response?.code || response?.error;
      throw failure;
    }
    return response;
  }

  async function readState() {
    if (readInFlight) {
      readAgain = true;
      return readInFlight;
    }
    readInFlight = (async () => {
      try {
        const response = await send('state:get');
        if (!acceptState(response.state)) throw new Error('INVALID_STATE');
      } catch {
        connected = false;
        ui.loading.hidden = true;
        ui.error.hidden = false;
        render();
      } finally {
        readInFlight = null;
        if (readAgain) {
          readAgain = false;
          void readState();
        }
      }
    })();
    return readInFlight;
  }

  async function act(type, fields = {}, success = '') {
    const key = type === 'queue:stop' ? 'stop' : type === 'account:confirm' ? 'global' : fields.accountId || 'global';
    if (pendingActions.has(key)) return;
    pendingActions.add(key);
    feedback('Đang xử lý…');
    render();
    try {
      const response = await send(type, fields);
      const account = state.accounts.find((item) => item.accountId === fields.accountId);
      const isJob = type === 'account:refresh' || type === 'checkin:run';
      if (isJob && account?.lastResult?.kind === 'partial') feedback('Đã tải một phần dữ liệu. Các mục chưa đọc được hiển thị bằng dấu —.', 'info');
      else if (isJob && account?.error) feedback(errorText(account.error), 'error');
      else if (isJob && account?.lastResult?.kind === 'submitted-unverified') feedback('Đã gửi điểm danh nhưng chưa xác minh được kết quả. Kiểm tra lại trạng thái trước khi thử tiếp.', 'info');
      else if (success) feedback(success, 'success');
      else feedback('');
      if (!response.state) await readState();
      if (type === 'account:capture' && state.pending?.accountId) ui.candidateTitle.focus();
      if (type === 'account:confirm') byId('accounts-title').focus();
    } catch (error) {
      feedback(errorText(error), 'error');
      await readState();
    } finally {
      pendingActions.delete(key);
      render();
    }
  }

  function loginState(account) {
    switch (account.status) {
      case 'ready':
        return ['Đã kết nối', 'success'];
      case 'expired': return ['Hết phiên', 'error'];
      case 'needs-login': return ['Cần đăng nhập', 'warning'];
      case 'identity-mismatch': return ['Sai danh tính', 'error'];
      case 'error': return ['Có lỗi', 'error'];
      default: return ['Chưa xác minh', 'warning'];
    }
  }

  function hasSession(account) {
    return account.status === 'ready';
  }

  function checkinState(account) {
    if (account.busy || pendingActions.has(account.accountId)) return ['Đang xử lý…', ''];
    const checkin = account.dashboard?.checkin;
    if (!hasSession(account)) return ['Đăng nhập lại để kiểm tra', 'warning'];
    if (account.lastResult?.kind === 'submitted-unverified') return ['Đã gửi; chưa xác minh kết quả', 'warning'];
    if (checkin?.enabled === false) return ['Trạm đã tắt điểm danh', ''];
    if (checkin?.claimed_today === true) return ['Đã nhận hôm nay', 'success'];
    if (checkin?.claimed_today === false) return ['Chưa nhận hôm nay', 'warning'];
    return ['Chưa có trạng thái điểm danh', ''];
  }

  function makeCard(accountId) {
    const card = ui.template.content.firstElementChild.cloneNode(true);
    const find = (selector) => card.querySelector(selector);
    const refs = {
      card, label: find('.account-label'), email: find('.account-email'), id: find('.account-id'),
      login: find('.login-status'), checkin: find('.checkin-status'), updated: find('.updated-at'),
      error: find('.account-error'), balance: find('.balance'), cost: find('.cost'),
      dedicated: find('.dedicated'), quota: find('.quota'), spins: find('.spins'), boxes: find('.boxes'),
      note: find('.data-note'), enable: find('.account-enable'), refresh: find('.refresh-account'),
      run: find('.run-checkin'), remove: find('.remove-account'), prompt: find('.remove-prompt'),
      confirmRemove: find('.confirm-remove'), cancelRemove: find('.cancel-remove'),
    };
    refs.label.id = `account-heading-${++sequence}`;
    find('article').setAttribute('aria-labelledby', refs.label.id);
    refs.enable.addEventListener('change', () => {
      void act('account:toggle', { accountId, enabled: refs.enable.checked });
    });
    refs.refresh.addEventListener('click', () => { void act('account:refresh', { accountId }, 'Đã làm mới dữ liệu tài khoản.'); });
    refs.run.addEventListener('click', () => { void act('checkin:run', { accountId }, 'Đã xử lý lượt kiểm tra. Xem trạng thái điểm danh của tài khoản.'); });
    refs.remove.addEventListener('click', () => {
      removingId = accountId;
      render();
      refs.cancelRemove.focus();
    });
    refs.cancelRemove.addEventListener('click', () => {
      removingId = null;
      render();
      refs.remove.focus();
    });
    refs.confirmRemove.addEventListener('click', () => { void act('account:remove', { accountId }, 'Đã gỡ tài khoản khỏi tiện ích.'); });
    cards.set(accountId, refs);
    return refs;
  }

  function renderAccount(account, refs) {
    const identity = account.identity || {};
    const name = text(account.label, text(identity.username, `Tài khoản ${account.accountId}`));
    refs.label.textContent = name;
    refs.email.textContent = text(identity.email, 'Chưa có email');
    refs.id.textContent = `ID: ${text(identity.id, account.accountId)}`;
    const [login, loginTone] = loginState(account);
    refs.login.textContent = login;
    refs.login.dataset.tone = loginTone;
    const [checkin, checkinTone] = checkinState(account);
    refs.checkin.textContent = checkin;
    refs.checkin.dataset.tone = checkinTone;
    const stamp = account.lastCheckedAt;
    const date = typeof stamp === 'string' || typeof stamp === 'number' ? new Date(stamp) : null;
    refs.updated.textContent = date && Number.isFinite(date.getTime()) ? `Kiểm tra ${time.format(date)}` : 'Chưa kiểm tra';
    refs.error.hidden = !account.error;
    refs.error.textContent = account.error ? errorText(account.error) : '';

    const dashboard = account.dashboard || {};
    const profile = dashboard.profile || {};
    const dedicated = dashboard.dedicatedBalance || {};
    const rebate = dashboard.welfare?.rebate;
    refs.balance.textContent = amount(profile.balance);
    refs.cost.textContent = amount(dashboard.usage?.actual_cost);
    refs.dedicated.textContent = dedicated.enabled === false ? 'Tắt tại trạm' : amount(dedicated.balance);
    refs.quota.textContent = rebate?.enabled === false ? 'Tắt tại trạm' : amount(rebate?.rebated);
    refs.spins.textContent = dashboard.lottery?.enabled === false ? 'Tắt tại trạm' : count(dashboard.lottery?.available_tickets);
    refs.boxes.textContent = dashboard.blindBox?.enabled === false ? 'Tắt tại trạm' : count(dashboard.blindBox?.available);
    const partial = dashboard.errors && Object.keys(dashboard.errors).length > 0;
    refs.note.hidden = hasSession(account) && Boolean(account.dashboard) && !account.error && !partial;
    refs.note.textContent = hasSession(account)
      ? account.dashboard ? 'Dữ liệu có thể chưa đầy đủ. Dấu — nghĩa là chưa có dữ liệu.' : 'Bấm Làm mới để tải số liệu. Dấu — nghĩa là chưa có dữ liệu.'
      : 'Số liệu cũ chỉ để tham khảo. Thêm lại cùng ID để kết nối lại.';

    const busy = Boolean(account.busy) || pendingActions.has(account.accountId);
    const queueBusy = state.queue?.running === true || state.accounts.some((item) => item.busy);
    refs.card.setAttribute('aria-busy', String(busy));
    refs.enable.checked = account.enabled === true;
    refs.enable.disabled = !connected || pendingActions.has(account.accountId);
    refs.enable.setAttribute('aria-label', `Tự điểm danh mỗi 60 phút cho ${name}, ID ${account.accountId}`);
    refs.refresh.disabled = !connected || !hasSession(account) || busy || queueBusy;
    refs.refresh.setAttribute('aria-label', `Làm mới ${name}, ID ${account.accountId}`);
    refs.run.disabled = !connected || !hasSession(account) || busy || queueBusy || account.enabled !== true || dashboard.checkin?.enabled === false;
    refs.run.setAttribute('aria-label', `Kiểm tra & điểm danh ${name}, ID ${account.accountId}`);
    refs.run.title = account.enabled === true ? 'Kiểm tra trạng thái trước; chỉ nhận nếu chưa nhận hôm nay.' : 'Bật điểm danh cho tài khoản này trước khi chạy.';
    refs.remove.disabled = !connected || pendingActions.has(account.accountId);
    refs.remove.setAttribute('aria-label', `Gỡ ${name}, ID ${account.accountId}`);
    refs.prompt.hidden = removingId !== account.accountId;
    refs.confirmRemove.disabled = !connected || pendingActions.has(account.accountId);
    refs.cancelRemove.disabled = pendingActions.has(account.accountId);
  }

  function renderCandidate() {
    const pending = state.pending;
    const id = pending?.accountId;
    ui.candidate.hidden = !id;
    if (!id) {
      candidateId = null;
      ui.candidateLabel.value = '';
      return;
    }
    const identity = pending.identity || {};
    const existing = state.accounts.find((account) => account.accountId === id);
    ui.candidateId.textContent = text(id);
    ui.candidateEmail.textContent = text(identity.email, 'Chưa có email');
    if (candidateId !== id) {
      candidateId = id;
      ui.candidateLabel.value = text(existing?.label, text(identity.username, `Tài khoản ${id}`)).slice(0, 80);
    }
    ui.confirm.textContent = existing ? 'Xác nhận kết nối lại tài khoản' : 'Xác nhận thêm tài khoản';
    ui.confirm.disabled = !connected || pendingActions.has('global');
    ui.candidateLabel.disabled = pendingActions.has('global');
  }

  function render() {
    const accounts = state.accounts.filter((account) => account && typeof account.accountId === 'string' && account.accountId);
    const ids = new Set(accounts.map((account) => account.accountId));
    for (const [id, refs] of cards) {
      if (ids.has(id)) continue;
      const wasFocused = refs.card.contains(document.activeElement);
      refs.card.remove();
      cards.delete(id);
      if (removingId === id) removingId = null;
      if (wasFocused) byId('accounts-title').focus();
    }
    accounts.forEach((account, index) => {
      const refs = cards.get(account.accountId) || makeCard(account.accountId);
      renderAccount(account, refs);
      if (ui.accounts.children[index] !== refs.card) ui.accounts.insertBefore(refs.card, ui.accounts.children[index] || null);
    });
    const enabled = accounts.filter((account) => account.enabled === true);
    const runnable = enabled.filter(hasSession);
    const globalBusy = pendingActions.has('global');
    const busyAccounts = accounts.filter((account) => account.busy);
    const stopping = state.queue?.stopping === true;
    const running = state.queue?.running === true || busyAccounts.length > 0;
    ui.accounts.setAttribute('aria-busy', String(!connected));
    ui.empty.hidden = !connected || accounts.length > 0;
    ui.count.textContent = `${integer.format(accounts.length)} tài khoản`;
    ui.enabledCount.textContent = `${integer.format(enabled.length)} đã bật`;
    ui.add.disabled = !connected || globalBusy;
    ui.capture.disabled = !connected || globalBusy;
    ui.start.disabled = !connected || globalBusy || running || runnable.length === 0;
    ui.stop.disabled = !connected || pendingActions.has('stop') || !running || stopping;
    ui.queueBadge.textContent = running ? stopping ? 'Đang dừng' : 'Đang chạy' : 'Đang nghỉ';
    ui.queueBadge.dataset.tone = running ? 'warning' : '';
    const current = accounts.find((account) => account.accountId === state.queue?.currentAccountId);
    const currentManual = busyAccounts.find((account) => account.accountId === state.queue?.currentAccountId) || busyAccounts[0];
    ui.queueStatus.textContent = running
      ? stopping
        ? 'Đã yêu cầu dừng. Chờ lượt đang xử lý kết thúc.'
        : state.queue?.running
          ? current ? `Đang xử lý ${text(current.label, `ID ${current.accountId}`)}. Các tài khoản chạy lần lượt.` : 'Đang xử lý lần lượt các tài khoản đã bật.'
          : currentManual ? `Đang xử lý ${text(currentManual.label, `ID ${currentManual.accountId}`)}.` : 'Đang xử lý tài khoản.'
      : `${integer.format(runnable.length)} tài khoản đã bật và có phiên đăng nhập. Chỉ nhận nếu chưa điểm danh hôm nay.`;
    renderCandidate();
  }

  ui.add.addEventListener('click', () => { void act('account:add', {}, 'Đã mở trang đăng nhập Xingchi. Đăng nhập rồi quay lại bấm Xác minh đăng nhập.'); });
  ui.capture.addEventListener('click', () => { void act('account:capture', {}, 'Đã xác minh. Kiểm tra ID và email trước khi thêm.'); });
  ui.candidateForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const label = ui.candidateLabel.value.trim();
    if (!label) {
      ui.candidateLabel.setCustomValidity('Nhập tên gợi nhớ cho tài khoản.');
      ui.candidateLabel.reportValidity();
      return;
    }
    if (candidateId) void act('account:confirm', { accountId: candidateId, label }, 'Đã kết nối tài khoản. Kiểm tra cờ điểm danh trước khi chạy.');
  });
  ui.candidateLabel.addEventListener('input', () => ui.candidateLabel.setCustomValidity(''));
  ui.start.addEventListener('click', () => { void act('queue:start', {}, 'Đã bắt đầu hàng đợi cho các tài khoản đã bật.'); });
  ui.stop.addEventListener('click', () => { void act('queue:stop', {}, 'Đã yêu cầu dừng các lượt chưa gửi.'); });
  ui.retry.addEventListener('click', () => { ui.loading.hidden = false; ui.error.hidden = true; void readState(); });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !removingId) return;
    const refs = cards.get(removingId);
    removingId = null;
    render();
    refs?.remove.focus();
    event.preventDefault();
  });
  if (globalThis.chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (sender?.id === chrome.runtime.id && !sender.tab && message?.type === 'state:changed') {
        if (!acceptState(message.state)) void readState();
      }
    });
  }
  void readState();
})();
