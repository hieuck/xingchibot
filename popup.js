'use strict';

(() => {
  const byId = (id) => document.getElementById(id);
  byId('app-version').textContent = `v${chrome.runtime.getManifest().version}`;
  const ui = {
    feedback: byId('feedback'), accounts: byId('accounts'), template: byId('account-template'), dashboard: byId('open-dashboard'),
    loading: byId('loading'), empty: byId('empty'), error: byId('connection-error'),
    count: byId('account-count'), enabledCount: byId('enabled-count'),
    add: byId('add-account'), capture: byId('capture-account'), retry: byId('retry'),
    registerForm: byId('register-form'), registerEmail: byId('register-email'), registerPassword: byId('register-password'), registerInvite: byId('register-invite'), registerSubmit: byId('register-submit'), registerStatus: byId('register-status'),
    candidate: byId('candidate-panel'), candidateTitle: byId('candidate-title'),
    candidateId: byId('candidate-id'), candidateEmail: byId('candidate-email'),
    candidateLabel: byId('candidate-label'), candidateForm: byId('candidate-form'),
    confirm: byId('confirm-account'), start: byId('start-all'), stop: byId('stop-queue'),
    queueBadge: byId('queue-badge'), queueStatus: byId('queue-status'),
  };
  const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
  const integer = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
  const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  const COLLAPSED_KEY = 'accountCollapsed';
  let collapsedIds = Object.create(null);
  const storage = globalThis.chrome?.storage?.local;
  const cards = new Map();
  const pendingActions = new Set();
  let state = { accounts: [], pending: null, queue: { running: false } };
  let connected = false;
  let candidateId = null;
  let removingId = null;
  let sequence = 0;
  let readInFlight = null;
  let readAgain = false;
  let wakeInFlight = null;
  let connectionErrorCode = null;
  let connectionNoticeVisible = false;

  // Only known error codes become UI text; raw network errors can contain credentials.
  const errorMessages = {
    STORAGE_UNAVAILABLE: 'Không mở được kho phiên. Thử mở lại tiện ích.',
    NO_PENDING_TAB: 'Bấm Thêm tài khoản trước, rồi đăng nhập trong trang vừa mở.',
    CAPTURE_EXPIRED: 'Bước thêm/kết nối đã hết hạn. Bấm Thêm tài khoản hoặc Đăng nhập lại để bắt đầu lại.',
    WRONG_TAB: 'Trang đăng nhập đã chuyển sang website khác. Bấm Thêm tài khoản để mở lại Xingchi.',
    CAPTURE_FAILED: 'Chưa xác minh được đăng nhập. Đăng nhập xong trên Xingchi rồi thử lại.',
    LOGIN_EXPIRED: 'Phiên đã hết hạn. Thêm lại tài khoản và đăng nhập để kết nối lại.',
    UNKNOWN_ACCOUNT: 'Tài khoản không còn trong tiện ích. Hãy tải lại danh sách.',
    INVALID_PROFILE: 'Xingchi chưa trả về ID hợp lệ. Đăng nhập rồi xác minh lại.',
    BAD_RESPONSE: 'Chưa đọc được dữ liệu Xingchi. Dữ liệu thiếu được hiển thị bằng dấu —.',
    API_ERROR: 'Xingchi chưa hoàn tất yêu cầu. Một số dữ liệu có thể chưa tải được.',
    REQUEST_FAILED: 'Chưa kết nối được Xingchi. Kiểm tra trạng thái trước khi thử điểm danh hoặc spin tiếp.',
    TIMEOUT: 'Xingchi phản hồi quá lâu. Kiểm tra trạng thái trước khi thử điểm danh hoặc spin tiếp.',
    CANCELLED: 'Đã dừng các bước chưa gửi.',
    DISABLED: 'Bật điểm danh cho tài khoản này trước khi chạy.',
    CHECKIN_UNKNOWN: 'Chưa xác định được trạng thái điểm danh. Chưa gửi yêu cầu nhận thưởng.',
    SPIN_UNKNOWN: 'Chưa xác định được số vé hoặc trạng thái spin. Không tự quay khi chưa rõ; kiểm tra trạng thái và lịch sử quay trước.',
    SPIN_UNCERTAIN: 'Đã gửi lượt spin nhưng chưa rõ kết quả. Không tự gửi lại để tránh quay trùng. Kiểm tra lịch sử quay trước khi bấm Tiếp tục spin.',
    BUSY: 'Đang xử lý thao tác trước. Hãy đợi lượt hiện tại hoàn tất.',
    NO_TOKEN: 'Chưa nhận được phiên đăng nhập. Đăng nhập trên trang Xingchi vừa mở rồi xác minh lại.',
    INVALID_MESSAGE: 'Thông tin gửi chưa hợp lệ. Thử lại thao tác trong tiện ích.',
    IDENTITY_MISMATCH: 'ID tài khoản đã thay đổi. Hãy xác minh lại trước khi tiếp tục.',
    RATE_LIMITED: 'Xingchi đang giới hạn yêu cầu. Hãy thử lại sau.',
    CHECKIN_ALREADY_CLAIMED: 'Tài khoản đã nhận điểm danh hôm nay.',
    INVALID_REGISTER: 'Thông tin đăng ký chưa hợp lệ. Email phải hợp lệ và mật khẩu tối thiểu 6 ký tự.',
  };

  const registerStatusText = {
    opened: 'Đã mở trang đăng ký và điền sẵn thông tin. Hãy giải CAPTCHA bên cạnh — script sẽ tự bấm Đăng ký khi xong.',
    filled: 'Đã điền form. Giải CAPTCHA (Turnstile) rồi script tự bấm Đăng ký.',
    submitted: 'Đã bấm Đăng ký. Đang chờ site tạo phiên đăng nhập…',
    success: 'Đăng ký thành công và đã tự kết nối tài khoản.',
    'no-session': 'Đã gửi đăng ký nhưng chưa có phiên đăng nhập tự động. Kiểm tra hộp thư để xác minh, sau đó đăng nhập và thêm tài khoản như bình thường.',
    'captcha-timeout': 'Quá chờ CAPTCHA. Vẫn còn form trên trang — hãy giải CAPTCHA rồi bấm Đăng ký thủ công nếu cần.',
    'no-submit': 'Không tìm thấy nút Đăng ký để bấm. Kiểm tra trang đăng ký.',
    error: 'Đăng ký gặp lỗi. Mở lại trang đăng ký và thử lại.',
  };
  function registerStatusMessage(progress) {
    if (!progress || !progress.code) return '';
    return registerStatusText[progress.code] || ('Trạng thái đăng ký: ' + progress.code);
  }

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
    connectionNoticeVisible = false;
    ui.feedback.textContent = message;
    ui.feedback.dataset.tone = tone;
    ui.feedback.hidden = !message;
  }

  function acceptConnectionError(next) {
    const code = next.connectionError?.code === 'CAPTURE_EXPIRED' ? 'CAPTURE_EXPIRED' : null;
    if (code === connectionErrorCode) return;
    connectionErrorCode = code;
    if (!code) {
      if (connectionNoticeVisible) feedback('');
    } else if (pendingActions.size === 0 && (ui.feedback.hidden || ui.feedback.dataset.tone !== 'error')) {
      feedback(errorMessages[code], 'error');
      connectionNoticeVisible = true;
    }
  }

  function errorText(error) {
    const code = typeof error === 'string' ? error : error?.code;
    return Object.hasOwn(errorMessages, code) ? errorMessages[code] : 'Chưa hoàn tất thao tác. Kiểm tra đăng nhập và trạng thái; không tự gửi lại yêu cầu điểm danh hoặc spin khi chưa rõ kết quả.';
  }

  function acceptState(next) {
    if (!next || !Array.isArray(next.accounts)) return false;
    state = next;
    connected = true;
    ui.loading.hidden = true;
    ui.error.hidden = true;
    render();
    acceptConnectionError(next);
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
        return true;
      } catch {
        connected = false;
        ui.loading.hidden = true;
        ui.error.hidden = false;
        render();
        return false;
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

  async function wakeAutomation() {
    if (wakeInFlight) return wakeInFlight;
    wakeInFlight = (async () => {
      try {
        if (!connected && !await readState()) return false;
        const response = await send('automation:wake');
        if (!response.state && !await readState()) return false;
        return true;
      } catch (error) {
        feedback(errorText(error), 'error');
        await readState();
        return false;
      }
    })();
    try {
      return await wakeInFlight;
    } finally {
      wakeInFlight = null;
    }
  }

  async function act(type, fields = {}, success = '') {
    const key = type === 'queue:stop' ? 'stop' : type === 'account:confirm' ? 'global' : fields.accountId || 'global';
    if (pendingActions.has(key)) return false;
    if (type === 'queue:stop') for (const refs of cards.values()) refs.keys.hide();
    else if (['account:remove', 'account:switch', 'account:relogin'].includes(type)) cards.get(fields.accountId)?.keys.hide();
    pendingActions.add(key);
    feedback('Đang xử lý…');
    render();
    try {
      const response = await send(type, fields);
      if (!response.state) await readState();
      const shouldWake = type === 'account:toggle' || type === 'account:automation'
        || type === 'account:confirm';
      const wakeOk = !shouldWake || await wakeAutomation();
      const account = state.accounts.find((item) => item.accountId === fields.accountId);
      const isJob = type === 'account:refresh' || type === 'checkin:run';
      if (wakeOk) {
        if (type === 'spin:resume' && account?.spinPending === true) feedback(errorMessages.SPIN_UNCERTAIN, 'error');
        else if ((isJob || type === 'spin:resume') && account?.error) feedback(errorText(account.error), 'error');
        else if (isJob && account?.lastResult?.kind === 'partial') feedback('Đã tải một phần dữ liệu. Các mục chưa đọc được hiển thị bằng dấu —.', 'info');
        else if (isJob && account?.lastResult?.kind === 'submitted-unverified') feedback('Đã gửi điểm danh nhưng chưa xác minh được kết quả. Kiểm tra lại trạng thái trước khi thử tiếp.', 'info');
        else if (success) feedback(success, 'success');
        else feedback('');
      }
      if (type === 'account:capture' && state.pending?.accountId) ui.candidateTitle.focus();
      if (type === 'account:confirm') byId('accounts-title').focus();
      return true;
    } catch (error) {
      feedback(errorText(error), 'error');
      await readState();
      return false;
    } finally {
      pendingActions.delete(key);
      render();
      const refs = cards.get(fields.accountId);
      if (type === 'spin:resume' && refs?.spinRecovery.hidden) refs.spinStatus.focus();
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
    const checkinResult = account.lastResult?.kind === 'submitted-unverified' || account.lastResult?.checkin?.kind === 'submitted-unverified';
    if (!hasSession(account)) return ['Đăng nhập lại để kiểm tra', 'warning'];
    if (checkinResult) return ['Đã gửi; chưa xác minh kết quả', 'warning'];
    if (checkin?.enabled === false) return ['Trạm đã tắt điểm danh', ''];
    if (checkin?.claimed_today === true) return ['Đã nhận hôm nay', 'success'];
    if (checkin?.claimed_today === false) return ['Chưa nhận hôm nay', 'warning'];
    return ['Chưa có trạng thái điểm danh', ''];
  }

  function spinState(account) {
    const result = account.lastSpinResult;
    const completed = count(Number.isSafeInteger(result?.count) && result.count >= 0 ? result.count : null);
    if (account.spinPending === true || result?.kind === 'uncertain') {
      return [`Spin gần nhất: ${completed} lượt đã xác nhận · ? Kết quả chưa rõ, không tự thử lại.`, 'warning'];
    }
    switch (result?.kind) {
      case 'spun': return [`Spin gần nhất: ${completed} lượt đã xác nhận.`, 'success'];
      case 'no-tickets': return [`Spin gần nhất: ${completed} lượt đã xác nhận · hết vé.`, ''];
      case 'daily-limit': return [`Spin gần nhất: ${completed} lượt đã xác nhận · đạt giới hạn hôm nay.`, ''];
      case 'disabled': return ['Spin: đang tắt.', ''];
      case 'error': return [`Spin gần nhất: ${completed} lượt đã xác nhận · có lỗi, kiểm tra trạng thái trước khi tiếp tục.`, 'error'];
      default: return [account.spinEnabled === true
        ? hasSession(account) ? 'Spin: chờ sự kiện kiểm tra vé.' : 'Spin: kết nối lại để kiểm tra vé.'
        : 'Spin: tự động đang tắt.', ''];
    }
  }

  function applyCollapsedState(refs, accountId) {
    const collapsed = Boolean(collapsedIds[accountId]);
    refs.card.classList.toggle('is-collapsed', collapsed);
    refs.details.hidden = collapsed;
    if (collapsed) refs.keys?.hide();
    if (refs.collapsedBalance) refs.collapsedBalance.hidden = !collapsed;
    refs.toggle.setAttribute('aria-expanded', String(!collapsed));
    refs.toggle.setAttribute('aria-label', collapsed ? 'Mở rộng tài khoản' : 'Thu gọn tài khoản');
  }

  function makeCard(accountId) {
    const card = ui.template.content.firstElementChild.cloneNode(true);
    const find = (selector) => card.querySelector(selector);
    const refs = {
      card, label: find('.account-label'), email: find('.account-email'), id: find('.account-id'),
      login: find('.login-status'), checkin: find('.checkin-status'), updated: find('.updated-at'),
      spinStatus: find('.spin-status'), spinEnable: find('.account-spin-enable'),
      timezone: find('.reset-timezone'), resetNote: find('.reset-note'), nextCheckin: find('.next-checkin'),
      spinRecovery: find('.spin-recovery'), spinRecoveryNote: find('.spin-recovery-note'), resumeSpin: find('.resume-spin'),
      error: find('.account-error'), balance: find('.balance'), cost: find('.cost'),
      dedicated: find('.dedicated'), quota: find('.quota'), spins: find('.spins'), boxes: find('.boxes'),
      note: find('.data-note'), enable: find('.account-enable'), refresh: find('.refresh-account'),
      run: find('.run-checkin'), remove: find('.remove-account'), prompt: find('.remove-prompt'),
      confirmRemove: find('.confirm-remove'), cancelRemove: find('.cancel-remove'),
      toggle: find('.account-toggle'), details: find('.account-details'),
      switch: find('.account-switch'), collapsedBalance: find('.account-collapsed-balance'),
    };
    if (!refs.toggle) refs.toggle = { addEventListener() {}, setAttribute() {} };
    if (!refs.details) refs.details = { hidden: false };
    if (!refs.card.classList) refs.card.classList = { toggle() {}, add() {}, remove() {} };
    refs.keys = XingchiApiKeys.create({ accountId, send, isActive: () => cards.get(accountId) === refs && !refs.details.hidden });
    find('.account-api-keys').append(refs.keys.element);
    refs.label.id = `account-heading-${++sequence}`;
    find('article').setAttribute('aria-labelledby', refs.label.id);
    refs.resetNote.id = `reset-note-${sequence}`;
    refs.timezone.setAttribute('aria-describedby', refs.resetNote.id);
    refs.spinRecoveryNote.id = `spin-recovery-note-${sequence}`;
    refs.resumeSpin.setAttribute('aria-describedby', refs.spinRecoveryNote.id);
    refs.enable.addEventListener('change', () => {
      void act('account:toggle', { accountId, enabled: refs.enable.checked });
    });
    refs.spinEnable.addEventListener('change', () => {
      void act('account:automation', { accountId, spinEnabled: refs.spinEnable.checked });
    });
    refs.timezone.addEventListener('change', () => {
      void act('account:automation', { accountId, resetTimezone: refs.timezone.value }, 'Đã cập nhật mốc đổi ngày.');
    });
    refs.resumeSpin.addEventListener('click', () => {
      void act('spin:resume', { accountId }, 'Đã kiểm tra lại và tiếp tục spin. Xem trạng thái quay của tài khoản.');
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
    refs.toggle.addEventListener('click', () => {
      if (collapsedIds[accountId]) delete collapsedIds[accountId];
      else collapsedIds[accountId] = true;
      if (storage) void storage.set({ [COLLAPSED_KEY]: collapsedIds });
      applyCollapsedState(refs, accountId);
    });
    if (refs.switch) refs.switch.addEventListener('click', () => {
      if (refs.switch.dataset.action === 'relogin') {
        void act('account:relogin', { accountId }, 'Đã xử lý đăng nhập lại — kiểm tra trang nguồn.');
      } else {
        void act('account:switch', { accountId }, 'Đã chuyển trang nguồn sang tài khoản này.');
      }
    });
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
    const [spin, spinTone] = spinState(account);
    refs.spinStatus.textContent = spin;
    refs.spinStatus.dataset.tone = spinTone;
    const nextDate = typeof account.nextCheckinAt === 'string' ? new Date(account.nextCheckinAt) : null;
    refs.nextCheckin.hidden = account.enabled !== true;
    refs.nextCheckin.textContent = nextDate && Number.isFinite(nextDate.getTime())
      ? `Điểm danh kế tiếp: ${time.format(nextDate)} (giờ thiết bị).` : 'Chưa có lịch điểm danh kế tiếp.';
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
    if (refs.collapsedBalance) refs.collapsedBalance.textContent = `Số dư ${amount(profile.balance)}`;

    const usageAt = typeof account.usageCheckedAt === 'string' ? new Date(account.usageCheckedAt) : null;
    const today = new Date();
    const currentUsage = usageAt && usageAt.getFullYear() === today.getFullYear()
      && usageAt.getMonth() === today.getMonth() && usageAt.getDate() === today.getDate();
    refs.cost.textContent = amount(currentUsage ? dashboard.usage?.actual_cost : null);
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
    const manualBusy = pendingActions.has(account.accountId) || pendingActions.has('stop')
      || state.queue?.running === true || state.queue?.stopping === true
      || state.accounts.some((item) => item.busy && item.busyKind !== 'balance');
    refs.card.setAttribute('aria-busy', String(busy));
    refs.enable.checked = account.enabled === true;
    refs.enable.disabled = !connected || pendingActions.has(account.accountId);
    refs.enable.setAttribute('aria-label', `Tự điểm danh hằng ngày cho ${name}, ID ${account.accountId}`);
    refs.spinEnable.checked = account.spinEnabled === true;
    refs.spinEnable.disabled = !connected || pendingActions.has(account.accountId);
    refs.spinEnable.setAttribute('aria-label', `Tự spin khi có vé cho ${name}, ID ${account.accountId}`);
    refs.timezone.value = ['Asia/Shanghai', 'Asia/Ho_Chi_Minh', 'UTC'].includes(account.resetTimezone)
      ? account.resetTimezone : 'Asia/Shanghai';
    refs.timezone.disabled = !connected || pendingActions.has(account.accountId);
    refs.timezone.setAttribute('aria-label', `Mốc đổi ngày cho ${name}, ID ${account.accountId}`);
    refs.spinRecovery.hidden = account.spinPending !== true || account.spinEnabled !== true;
    refs.resumeSpin.disabled = !connected || !hasSession(account) || busy || queueBusy;
    refs.resumeSpin.setAttribute('aria-label', `Tiếp tục spin cho ${name}, ID ${account.accountId}, sau khi kiểm tra lịch sử quay`);
    refs.refresh.disabled = !connected || !hasSession(account) || manualBusy;
    const canSwitch = hasSession(account);
    if (refs.switch) {
      refs.switch.textContent = canSwitch ? 'Chuyển tài khoản' : 'Đăng nhập lại';
      refs.switch.dataset.action = canSwitch ? 'switch' : 'relogin';
      refs.switch.setAttribute('aria-label', canSwitch
        ? `Chuyển trang nguồn sang ${name}, ID ${account.accountId}`
        : `Đăng nhập lại ${name}, ID ${account.accountId}`);
    }
    refs.refresh.setAttribute('aria-label', `Làm mới ${name}, ID ${account.accountId}`);
    refs.run.disabled = !connected || !hasSession(account) || manualBusy || account.enabled !== true || dashboard.checkin?.enabled === false;
    refs.run.setAttribute('aria-label', `Kiểm tra & điểm danh ${name}, ID ${account.accountId}`);
    refs.run.title = account.enabled === true ? 'Kiểm tra trạng thái trước; chỉ nhận nếu chưa nhận hôm nay.' : 'Bật điểm danh cho tài khoản này trước khi chạy.';
    refs.remove.disabled = !connected || pendingActions.has(account.accountId);
    refs.remove.setAttribute('aria-label', `Gỡ ${name}, ID ${account.accountId}`);
    refs.keys.update(account, connected);
    applyCollapsedState(refs, account.accountId);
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
      refs.keys.dispose();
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
    const enabled = accounts.filter((account) => account.enabled === true || account.spinEnabled === true);
    const runnable = enabled.filter(hasSession);
    const globalBusy = pendingActions.has('global');
    const busyAccounts = accounts.filter((account) => account.busy);
    const stopping = state.queue?.stopping === true;
    const running = state.queue?.running === true || busyAccounts.length > 0;
    ui.accounts.setAttribute('aria-busy', String(!connected));
    ui.empty.hidden = !connected || accounts.length > 0;
    ui.count.textContent = `${integer.format(accounts.length)} tài khoản`;
    ui.enabledCount.textContent = `${integer.format(enabled.length)} bật tự động`;
    ui.dashboard.disabled = !connected || globalBusy;
    ui.add.disabled = !connected || globalBusy;
    ui.capture.hidden = !Number.isInteger(state.pending?.tabId);
    ui.capture.disabled = !connected || globalBusy || ui.capture.hidden;
    ui.registerEmail.disabled = !connected || globalBusy;
    ui.registerPassword.disabled = !connected || globalBusy;
    ui.registerInvite.disabled = !connected || globalBusy;
    ui.registerSubmit.disabled = !connected || globalBusy;
    ui.start.disabled = !connected || globalBusy || stopping || state.queue?.running === true
      || busyAccounts.some((account) => account.busyKind !== 'balance') || runnable.length === 0;
    ui.stop.disabled = !connected || pendingActions.has('stop') || !running || stopping;
    ui.queueBadge.textContent = running ? stopping ? 'Đang dừng' : 'Đang chạy' : 'Đang nghỉ';
    ui.queueBadge.dataset.tone = running ? 'warning' : '';
    const current = accounts.find((account) => account.accountId === state.queue?.currentAccountId);
    const currentManual = busyAccounts.find((account) => account.accountId === state.queue?.currentAccountId) || busyAccounts[0];
    ui.queueStatus.textContent = running
      ? stopping
        ? 'Đã yêu cầu dừng. Chờ lượt đang xử lý kết thúc.'
        : state.queue?.running
          ? state.queue.mode === 'refresh' ? 'Đang làm mới lần lượt dữ liệu tài khoản (chỉ đọc, không điểm danh/spin).' : current ? `Đang xử lý ${text(current.label, `ID ${current.accountId}`)}. Điểm danh rồi spin theo lựa chọn, tự chuyển tài khoản tiếp theo.` : 'Đang xử lý lần lượt các tài khoản đã bật; tự chuyển tài khoản sau điểm danh và spin.'
          : currentManual?.busyKind === 'balance' ? 'Đang cập nhật số dư. Bắt đầu tất cả sẽ xếp hàng sau lượt đọc hiện tại.'
            : currentManual ? `Đang xử lý ${text(currentManual.label, `ID ${currentManual.accountId}`)}.` : 'Đang xử lý tài khoản.'
      : `${integer.format(runnable.length)} tài khoản bật điểm danh và/hoặc spin, có phiên đăng nhập. Chỉ điểm danh khi chưa nhận, spin bằng vé sẵn có rồi tự chuyển tài khoản; bỏ qua tài khoản hết phiên.`;
    renderCandidate();
    if (ui.registerStatus) {
      const message = registerStatusMessage(state.register);
      ui.registerStatus.textContent = message;
      ui.registerStatus.hidden = !message;
    }
  }

  async function loadCollapsedState() {
    if (!storage) return;
    try {
      const result = await storage.get(COLLAPSED_KEY);
      const value = result?.[COLLAPSED_KEY];
      if (value && typeof value === 'object' && !Array.isArray(value)) collapsedIds = value;
    } catch { /* Ignore storage errors; show all expanded by default. */ }
  }

  ui.dashboard.addEventListener('click', () => { void act('dashboard:open'); });
  ui.add.addEventListener('click', () => { void act('account:add', {}, 'Đã mở trang đăng nhập Xingchi. Đăng nhập rồi quay lại bấm Xác minh đăng nhập.'); });
  ui.capture.addEventListener('click', () => { void act('account:capture', {}, 'Đã xác minh. Kiểm tra ID và email trước khi thêm.'); });
  ui.registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const email = ui.registerEmail.value.trim();
    const password = ui.registerPassword.value;
    const invite = ui.registerInvite.value.trim();
    ui.registerEmail.setCustomValidity('');
    ui.registerPassword.setCustomValidity('');
    if (!email || !password) {
      if (!email) { ui.registerEmail.setCustomValidity('Nhập email để đăng ký.'); ui.registerEmail.reportValidity(); }
      if (!password) { ui.registerPassword.setCustomValidity('Nhập mật khẩu (tối thiểu 6 ký tự).'); ui.registerPassword.reportValidity(); }
      return;
    }
    if (password.length < 6) {
      ui.registerPassword.setCustomValidity('Mật khẩu tối thiểu 6 ký tự.');
      ui.registerPassword.reportValidity();
      return;
    }
    // Xoá mật khẩu khỏi form ngay sau khi gửi; nó chỉ tồn tại trong message tới service-worker.
    ui.registerPassword.value = '';
    void act('account:register', { email, password, invite }, 'Đã mở trang đăng ký và điền sẵn. Hãy giải CAPTCHA; script sẽ tự bấm Đăng ký.');
  });
  ui.registerEmail.addEventListener('input', () => ui.registerEmail.setCustomValidity(''));
  ui.registerPassword.addEventListener('input', () => ui.registerPassword.setCustomValidity(''));
  ui.candidateForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const label = ui.candidateLabel.value.trim();
    if (!label) {
      ui.candidateLabel.setCustomValidity('Nhập tên gợi nhớ cho tài khoản.');
      ui.candidateLabel.reportValidity();
      return;
    }
    if (candidateId) void act('account:confirm', { accountId: candidateId, label }, 'Đã kết nối tài khoản và bắt đầu kiểm tra theo lựa chọn điểm danh, spin đã lưu.');
  });
  ui.candidateLabel.addEventListener('input', () => ui.candidateLabel.setCustomValidity(''));
  ui.start.addEventListener('click', () => { void act('queue:start', {}, 'Đã bắt đầu hàng đợi điểm danh/spin theo lựa chọn từng tài khoản.'); });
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
  // Đọc trạng thái ngay để không trễ UI; nạp collapse trước render đầu tiên để
  // lần mở popup đúng trạng thái người dùng đã chọn.
  // Chỉ đọc state ở đây — mở/focus popup KHÔNG được kích hoạt automation
  // (luồng event-driven: alarm/startup/install + lệnh người dùng rõ ràng).
  void readState();
  void (async () => { await loadCollapsedState(); render(); })();
})();
