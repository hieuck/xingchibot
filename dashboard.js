"use strict";

(() => {
  const model = globalThis.XingchiDashboardModel;
  if (!model) return;

  const byId = (id) => document.getElementById(id);
  const ui = {
    feedback: byId("feedback"),
    retry: byId("retry-state"),
    accountTotal: byId("account-total"),
    attentionTotal: byId("attention-total"),
    balanceTotal: byId("balance-total"),
    balanceCoverage: byId("balance-coverage"),
    costTotal: byId("cost-total"),
    costCoverage: byId("cost-coverage"),
    accountsTitle: byId("accounts-title"),
    accountSearch: byId("account-search"),
    accountFilter: byId("account-filter"),
    accountSort: byId("account-sort"),
    accountCount: byId("account-count"),
    accountList: byId("account-list"),
    accountEmpty: byId("account-empty"),
    accountNoResults: byId("account-no-results"),
    refreshAll: byId("refresh-all"),
    startQueue: byId("start-queue"),
    stopQueue: byId("stop-queue"),
    queueBadge: byId("queue-badge"),
    queueStatus: byId("queue-status"),
    historyAccount: byId("history-account"),
    historyOutcome: byId("history-outcome"),
    historyCount: byId("history-count"),
    historyList: byId("history-list"),
    historyEmpty: byId("history-empty"),
    clearHistory: byId("clear-history"),
    alertsList: byId("alerts-list"),
    alertsEmpty: byId("alerts-empty"),
    alertForm: byId("alert-settings-form"),
    desktop: byId("desktop-alerts"),
    lowBalance: byId("low-balance"),
    quietStart: byId("quiet-start"),
    quietEnd: byId("quiet-end"),
    quietNote: byId("quiet-note"),
    saveAlerts: byId("save-alert-settings"),
    attentionBanner: byId("attention-banner"),
    attentionList: byId("attention-list"),
    attentionCount: byId("attention-count"),
    pendingPanel: byId("pending-panel"),
    pendingContent: byId("pending-content"),
    addAccount: byId("add-account"),
    addAccountEmpty: byId("add-account-empty"),
    managePanel: byId("manage-panel"),
    manageList: byId("manage-list"),
    managePending: byId("manage-pending"),
    manageEmpty: byId("manage-empty"),
    manageAdd: byId("manage-add"),
    manageStart: byId("manage-start"),
    manageStop: byId("manage-stop"),
    manageQueueStatus: byId("manage-queue-status"),
    manageClose: byId("manage-close"),
  };
  const defaultSettings = {
    desktop: false,
    lowBalance: null,
    quietStart: 22,
    quietEnd: 7,
  };
  const actionLabels = {
    connection: "Kết nối",
    refresh: "Làm mới",
    checkin: "Điểm danh",
    spin: "Spin",
    automation: "Tự động hóa",
    queue: "Hàng đợi",
  };
  const outcomeLabels = {
    connected: "Đã kết nối",
    refreshed: "Đã làm mới",
    partial: "Dữ liệu một phần",
    claimed: "Đã điểm danh",
    "already-claimed": "Đã nhận hôm nay",
    disabled: "Đã tắt",
    "submitted-unverified": "Đã gửi, chưa xác minh",
    spun: "Đã spin",
    "no-tickets": "Hết vé",
    "daily-limit": "Đạt giới hạn ngày",
    uncertain: "Chưa rõ kết quả",
    error: "Có lỗi",
    cancelled: "Đã hủy",
    "needs-login": "Cần đăng nhập",
    completed: "Hoàn tất",
  };
  const sourceLabels = {
    manual: "Thủ công",
    automation: "Tự động",
    startup: "Khi khởi động",
    reset: "Đổi ngày",
    source: "Nguồn",
  };
  const alertLabels = {
    NEEDS_LOGIN: "Cần đăng nhập lại",
    LOGIN_EXPIRED: "Phiên đăng nhập hết hạn",
    IDENTITY_MISMATCH: "Cần xác minh lại danh tính",
    SPIN_UNCERTAIN: "Spin chưa rõ kết quả",
    CHECKIN_UNCERTAIN: "Điểm danh chưa rõ kết quả",
    LOW_BALANCE: "Số dư dưới ngưỡng đã đặt",
    STORAGE_UNAVAILABLE: "Kho dữ liệu chưa sẵn sàng",
    REQUEST_FAILED: "Không kết nối được nguồn",
    TIMEOUT: "Nguồn phản hồi quá lâu",
    RATE_LIMITED: "Nguồn đang giới hạn yêu cầu",
    API_ERROR: "Nguồn chưa hoàn tất yêu cầu",
    BAD_RESPONSE: "Dữ liệu nguồn chưa hợp lệ",
    CHECKIN_UNKNOWN: "Chưa xác định được trạng thái điểm danh",
    SPIN_UNKNOWN: "Chưa xác định được điều kiện spin",
  };
  const errorLabels = {
    CAPTURE_EXPIRED: "Bước thêm/kết nối đã hết hạn. Bấm Thêm tài khoản hoặc Đăng nhập lại để bắt đầu lại.",
    NO_PENDING_TAB: "Bấm Thêm tài khoản để mở lại trang đăng nhập và xác minh.",
    STORAGE_UNAVAILABLE: "Kho dữ liệu chưa sẵn sàng. Thử tải lại.",
    REQUEST_FAILED:
      "Chưa kết nối được nguồn. Kiểm tra trạng thái trước khi thử lại.",
    TIMEOUT: "Nguồn phản hồi quá lâu. Kiểm tra trạng thái trước khi thử lại.",
    RATE_LIMITED: "Nguồn đang giới hạn yêu cầu. Hãy thử lại sau.",
    API_ERROR:
      "Nguồn chưa hoàn tất yêu cầu. Một số dữ liệu có thể chưa tải được.",
    BAD_RESPONSE:
      "Chưa đọc được dữ liệu nguồn. Mục thiếu được hiển thị bằng dấu —.",
    LOGIN_EXPIRED: "Phiên đăng nhập hết hạn. Mở cửa sổ quản lý để kết nối lại.",
    NEEDS_LOGIN: "Cần đăng nhập lại trong cửa sổ quản lý.",
    IDENTITY_MISMATCH:
      "Danh tính đã thay đổi. Hãy xác minh lại trong cửa sổ quản lý.",
    SPIN_UNCERTAIN:
      "Spin chưa rõ kết quả. Kiểm tra lịch sử nguồn trước khi tiếp tục.",
    CHECKIN_UNCERTAIN:
      "Điểm danh chưa rõ kết quả. Kiểm tra trạng thái trước khi thử tiếp.",
    CANCELLED: "Đã dừng các bước chưa gửi.",
    CHECKIN_UNKNOWN:
      "Chưa xác định được trạng thái điểm danh; không gửi yêu cầu khi chưa rõ.",
    SPIN_UNKNOWN:
      "Chưa xác định được điều kiện spin; không gửi lượt quay khi chưa rõ.",
    NOTIFICATIONS_DENIED:
      "Chưa được cấp quyền thông báo. Cấp quyền trực tiếp tại đây rồi lưu lại.",
  };
  const validCurrency = (candidate) =>
    typeof candidate === "string" && /^[A-Za-z]{3}$/.test(candidate.trim())
      ? candidate.trim().toUpperCase()
      : null;
  let state = {
    accounts: [],
    history: [],
    alerts: [],
    alertSettings: defaultSettings,
    queue: { running: false },
  };
  let connected = false;
  const pendingActions = new Set();
  let readInFlight = null;
  let settingsDirty = false;
  let settingsSaving = false;
  let connectionErrorCode = null;
  let connectionNoticeVisible = false;

  const finite = (value) => typeof value === "number" && Number.isFinite(value);
  const formatCount = (value) =>
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(value);
  const formatNumber = (value) =>
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 }).format(value);
  const dateValue = (value) => {
    if (typeof value !== "string" && typeof value !== "number") return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  };
  const formatDateTime = (value) => {
    const date = dateValue(value);
    return date
      ? new Intl.DateTimeFormat("vi-VN", {
          dateStyle: "short",
          timeStyle: "short",
        }).format(date)
      : "Chưa kiểm tra";
  };
  const formatDay = (date) =>
    new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  const displayName = (account) => {
    const label =
      typeof account?.label === "string" ? account.label.trim() : "";
    const username =
      typeof account?.identity?.username === "string"
        ? account.identity.username.trim()
        : "";
    return label || username || `Tài khoản ${account?.accountId || ""}`;
  };
  const setText = (element, value) => {
    if (element) element.textContent = value;
  };
  const element = (tag, className = "", value = "") => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== "") node.textContent = value;
    return node;
  };
  const errorMessage = (error) => {
    const code = typeof error === "string" ? error : error?.code;
    return Object.hasOwn(errorLabels, code)
      ? errorLabels[code]
      : "Thao tác chưa hoàn tất. Kiểm tra trạng thái trước khi thử lại.";
  };
  const showFeedback = (message, tone = "info") => {
    connectionNoticeVisible = false;
    ui.feedback.textContent = message;
    ui.feedback.dataset.tone = tone;
    ui.feedback.hidden = !message;
  };
  function acceptConnectionError(next) {
    const code = next.connectionError?.code === "CAPTURE_EXPIRED" ? "CAPTURE_EXPIRED" : null;
    if (code === connectionErrorCode) return;
    connectionErrorCode = code;
    if (!code) {
      if (connectionNoticeVisible) showFeedback("");
    } else if (pendingActions.size === 0 && (ui.feedback.hidden || ui.feedback.dataset.tone !== "error")) {
      showFeedback(errorLabels[code], "error");
      connectionNoticeVisible = true;
    }
  }

  let pendingLabelDraft = "";
  const keyViews = { main: new Map(), manage: new Map() };

  function syncKeyViews(views, accounts) {
    const ids = new Set(accounts.map((account) => account.accountId));
    for (const [id, widget] of views) {
      if (ids.has(id)) continue;
      widget.dispose();
      views.delete(id);
    }
  }

  function hideKeyViews(accountId = null) {
    for (const views of Object.values(keyViews)) {
      for (const [id, widget] of views) if (accountId === null || id === accountId) widget.hide();
    }
  }

  function openManage() {
    if (ui.managePanel.hidden) {
      renderManage();
      ui.managePanel.hidden = false;
    }
  }

  function closeManage() {
    for (const widget of keyViews.manage.values()) widget.hide();
    ui.managePanel.hidden = true;
  }

  function primaryActionFor(account) {
    if (
      ["expired", "needs-login", "identity-mismatch"].includes(account.status)
    ) {
      return {
        label: "Đăng nhập lại",
        type: "account:relogin",
        fields: { accountId: account.accountId },
      };
    }
    if (account.spinPending === true)
      return {
        label: "Tiếp tục spin",
        type: "spin:resume",
        fields: { accountId: account.accountId },
      };
    return { label: "Mở quản lý", type: "manage", fields: {} };
  }

  function attentionAccounts() {
    const pendingId = state.pending?.accountId;
    return state.accounts.filter(
      (account) =>
        !(pendingId && account.accountId === pendingId) &&
        attentionFor(account) !== null,
    );
  }

  function renderAttention() {
    const rows = attentionAccounts();
    ui.attentionBanner.hidden = rows.length === 0;
    if (rows.length === 0) {
      ui.attentionList.replaceChildren();
      ui.attentionCount.textContent = "";
      return;
    }
    ui.attentionCount.textContent = formatCount(rows.length);
    ui.attentionList.replaceChildren();
    for (const account of rows) {
      const item = element("div", "attention-item");
      const copy = element("div", "attention-copy");
      copy.append(element("strong", "", displayName(account)));
      copy.append(element("span", "", attentionFor(account)[0]));
      item.append(copy);
      const action = primaryActionFor(account);
      const btn = element("button", "button", action.label);
      btn.type = "button";
      btn.disabled = !connected || pendingActions.size > 0;
      btn.addEventListener("click", () => {
        if (action.type === "manage") {
          openManage();
          return;
        }
        void perform(action.type, action.fields, "Đã cập nhật trạng thái.");
      });
      item.append(btn);
      ui.attentionList.append(item);
    }
  }

  function renderPending() {
    const pending = state.pending;
    const hasPending = !!(
      pending &&
      (pending.accountId || pending.status === "awaiting-capture")
    );
    ui.pendingPanel.hidden = !hasPending;
    if (!hasPending) {
      pendingLabelDraft = "";
      ui.pendingContent.replaceChildren();
      if (ui.managePending) ui.managePending.replaceChildren();
      return;
    }
    const awaitingCapture =
      !pending.accountId || pending.status === "awaiting-capture";
    const canCapture = Number.isInteger(pending.tabId);
    const existing = state.accounts.some((account) => account.accountId === pending.accountId);
    const build = (container) => {
      container.replaceChildren();
      const title = element(
        "p",
        "pending-title",
        awaitingCapture ? "Đăng nhập rồi xác minh" : existing ? "Xác nhận kết nối lại" : "Xác nhận tài khoản mới",
      );
      const identity = element("p", "pending-identity", "");
      if (!awaitingCapture) {
        const id = pending.identity || {};
        identity.textContent = `ID: ${pending.accountId} · ${id.email || id.username || "Chưa có email"}`;
      } else {
        identity.textContent = canCapture
          ? "Đã mở trang đăng nhập Xingchi. Đăng nhập xong trên trang đó, rồi bấm Xác minh bên dưới."
          : "Bấm Thêm tài khoản để mở trang đăng nhập và xác minh phiên mới.";
      }
      const row = element("div", "pending-actions");
      const capture = element(
        "button",
        "button primary",
        canCapture ? awaitingCapture ? "Xác minh đăng nhập" : "Xác minh lại" : "Thêm tài khoản",
      );
      capture.type = "button";
      capture.disabled = !connected || pendingActions.size > 0;
      capture.addEventListener("click", () => {
        void perform(
          canCapture ? "account:capture" : "account:add",
          {},
          canCapture ? "Đã xác minh. Kiểm tra ID và email trước khi xác nhận thêm." : "Đã mở trang đăng nhập Xingchi. Đăng nhập rồi quay lại xác minh.",
        );
      });
      row.append(capture);
      if (!awaitingCapture) {
        const label = element("input", "text-input pending-label");
        label.type = "text";
        label.placeholder = "Tên gợi nhớ cho tài khoản";
        label.maxLength = 80;
        label.value = pendingLabelDraft;
        label.disabled = !connected || pendingActions.size > 0;
        label.addEventListener("input", () => {
          pendingLabelDraft = label.value;
        });
        const confirm = element(
          "button",
          "button primary",
          existing ? "Xác nhận kết nối lại tài khoản" : "Xác nhận thêm tài khoản",
        );
        confirm.type = "button";
        confirm.disabled =
          !connected || pendingActions.size > 0 || !label.value.trim();
        label.addEventListener("input", () => {
          confirm.disabled =
            !connected || pendingActions.size > 0 || !label.value.trim();
        });
        confirm.addEventListener("click", () => {
          const labelValue = label.value.trim();
          if (!labelValue) {
            showFeedback("Nhập tên gợi nhớ cho tài khoản.", "error");
            label.focus();
            return;
          }
          void perform(
            "account:confirm",
            { accountId: pending.accountId, label: labelValue },
            "Đã kết nối tài khoản và bắt đầu kiểm tra theo lựa chọn điểm danh, spin đã lưu.",
          );
        });
        row.append(label, confirm);
      }
      container.append(title, identity, row);
      if (!awaitingCapture) container.append(element("p", "hint",
        "Tài khoản mới bật cả tự điểm danh và spin, bắt đầu chạy sau khi bạn xác nhận. Kết nối lại giữ lựa chọn bật/tắt trước đó."));
    };
    build(ui.pendingContent);
    if (ui.managePending) build(ui.managePending);
  }

  function renderManage() {
    if (!ui.manageList) return;
    const rows = model.sortAccounts(state.accounts, "updated-desc");
    syncKeyViews(keyViews.manage, rows);
    ui.manageList.replaceChildren(
      ...rows.map((account) => renderAccount(account, { management: true })),
    );
    ui.manageEmpty.hidden = connected && state.accounts.length > 0;
    const queue = state.queue || {};
    const running =
      queue.running === true ||
      state.accounts.some((account) => account.busy === true);
    const runnable = state.accounts.some(
      (account) =>
        account.status === "ready" &&
        (account.enabled === true || account.spinEnabled === true),
    );
    ui.manageStart.disabled =
      !connected || pendingActions.size > 0 || queue.stopping === true || queue.running === true || !runnable ||
      state.accounts.some((account) => account.busy === true && account.busyKind !== "balance");
    ui.manageStop.disabled =
      !connected ||
      pendingActions.has("queue:stop") ||
      (!running && !queue.stopping);
    ui.manageQueueStatus.textContent = running
      ? queue.stopping
        ? "Đang dừng…"
        : "Đang chạy."
      : "Hàng đợi đang nghỉ.";
  }

  function acceptState(next) {
    if (!next || !Array.isArray(next.accounts)) return false;
    state = {
      ...next,
      history: Array.isArray(next.history) ? next.history : [],
      alerts: Array.isArray(next.alerts) ? next.alerts : [],
      alertSettings:
        next.alertSettings && typeof next.alertSettings === "object"
          ? next.alertSettings
          : defaultSettings,
      queue:
        next.queue && typeof next.queue === "object"
          ? next.queue
          : { running: false },
    };
    connected = true;
    ui.retry.hidden = true;
    ui.accountList.setAttribute("aria-busy", "false");
    render();
    acceptConnectionError(next);
    return true;
  }

  async function send(type, fields = {}) {
    if (!globalThis.chrome?.runtime?.sendMessage)
      throw new Error("UNAVAILABLE");
    const response = await chrome.runtime.sendMessage({ type, ...fields });
    if (response?.state) acceptState(response.state);
    if (!response || response.ok === false) {
      const failure = new Error("COMMAND_FAILED");
      failure.code = response?.error?.code || response?.code || response?.error;
      throw failure;
    }
    return response;
  }

  async function readState() {
    if (readInFlight) return readInFlight;
    readInFlight = (async () => {
      try {
        const response = await send("state:get");
        if (!acceptState(response.state)) throw new Error("INVALID_STATE");
        if (!connectionErrorCode) showFeedback("");
        return true;
      } catch {
        connected = false;
        ui.accountList.setAttribute("aria-busy", "true");
        ui.retry.hidden = false;
        showFeedback(
          "Không kết nối được với tiện ích. Thử tải trạng thái lại.",
          "error",
        );
        render();
        return false;
      } finally {
        readInFlight = null;
      }
    })();
    return readInFlight;
  }

  async function perform(type, fields = {}, success = "") {
    if (
      !connected ||
      pendingActions.has(type) ||
      (pendingActions.size > 0 && type !== "queue:stop")
    )
      return false;
    if (type === "queue:stop") hideKeyViews();
    else if (["account:remove", "account:switch", "account:relogin"].includes(type)) hideKeyViews(fields.accountId);
    pendingActions.add(type);
    showFeedback("Đang xử lý…");
    render();
    try {
      const response = await send(type, fields);
      if (!response.state) await readState();
      if (type === "account:confirm") await send("automation:wake");
      showFeedback(success || "Đã cập nhật trạng thái.", "success");
      return true;
    } catch (error) {
      showFeedback(errorMessage(error), "error");
      return false;
    } finally {
      pendingActions.delete(type);
      render();
    }
  }

  function loginStatus(account) {
    switch (account?.status) {
      case "ready":
        return ["Đã kết nối", "success"];
      case "expired":
        return ["Hết phiên", "error"];
      case "needs-login":
        return ["Cần đăng nhập", "warning"];
      case "identity-mismatch":
        return ["Sai danh tính", "error"];
      case "error":
        return ["Có lỗi", "error"];
      default:
        return ["Chưa xác minh", "warning"];
    }
  }

  function attentionFor(account) {
    const alert = state.alerts.find(
      (item) => item?.accountId === account.accountId,
    );
    if (alert)
      return [
        alertLabels[alert.code] || "Có cảnh báo cần kiểm tra.",
        "warning",
      ];
    if (account.status === "expired" || account.status === "needs-login")
      return ["Phiên cần đăng nhập lại.", "error"];
    if (account.status === "identity-mismatch")
      return ["Cần xác minh lại danh tính.", "error"];
    if (account.status !== "ready")
      return ["Cần kiểm tra trạng thái kết nối.", "warning"];
    if (
      account.spinPending === true ||
      account.lastResult?.kind === "uncertain"
    )
      return ["Spin chưa rõ kết quả; không tự gửi lại.", "warning"];
    if (account.lastResult?.kind === "submitted-unverified")
      return ["Đã gửi điểm danh nhưng chưa xác minh kết quả.", "warning"];
    return null;
  }

  function checkinText(account) {
    const checkin = account.dashboard?.checkin;
    if (checkin?.enabled === false) return "Điểm danh đã tắt";
    if (checkin?.claimed_today === true) return "Đã nhận hôm nay";
    if (checkin?.claimed_today === false) return "Chưa nhận hôm nay";
    return "Chưa có dữ liệu";
  }

  function formatCost(value, currency) {
    if (!finite(value)) return "—";
    const code = validCurrency(currency);
    if (code) {
      try {
        return new Intl.NumberFormat("vi-VN", {
          style: "currency",
          currency: code,
          maximumFractionDigits: 6,
        }).format(value);
      } catch {
        /* Invalid currency metadata falls back to source units, never to another cost field. */
      }
    }
    return `${formatNumber(value)} đơn vị nguồn`;
  }

  function renderSummary() {
    const summary = model.summarize(state.accounts, state.alerts, new Date());
    setText(ui.accountTotal, formatCount(summary.accountCount));
    setText(ui.attentionTotal, formatCount(summary.attentionCount));
    setText(
      ui.balanceTotal,
      summary.balance.total === null
        ? "—"
        : `${formatNumber(summary.balance.total)} đơn vị nguồn`,
    );
    setText(
      ui.balanceCoverage,
      `${formatCount(summary.balance.count)}/${formatCount(summary.accountCount)} tài khoản có dữ liệu · đơn vị từ nguồn`,
    );
    ui.costTotal.replaceChildren();
    if (!summary.todayActualCost.groups.length) {
      ui.costTotal.textContent = "—";
    } else {
      for (const group of summary.todayActualCost.groups) {
        const line = element("span", "cost-group");
        line.append(
          element("span", "", formatCost(group.total, group.currency)),
        );
        line.append(
          element("small", "", `${formatCount(group.count)} tài khoản`),
        );
        ui.costTotal.append(line);
      }
    }
    setText(
      ui.costCoverage,
      `${formatCount(summary.todayActualCost.count)}/${formatCount(summary.accountCount)} tài khoản · chỉ tính chi phí thực tế được kiểm tra hôm nay (${formatDay(new Date())})`,
    );
  }

  function renderAccount(account, options = {}) {
    const management = options.management === true;
    const card = element("article", "account-card");
    card.setAttribute("aria-label", displayName(account));
    card.setAttribute("aria-busy", String(account.busy === true));
    const heading = element("div", "account-heading");
    const identity = element("div", "account-identity");
    identity.append(element("h3", "account-label", displayName(account)));
    const meta = element("div", "account-meta");
    if (
      typeof account.identity?.email === "string" &&
      account.identity.email.trim()
    )
      meta.append(
        element("span", "account-email", account.identity.email.trim()),
      );
    meta.append(element("span", "account-id", `ID: ${account.accountId}`));
    identity.append(meta);
    const [status, tone] = loginStatus(account);
    const statusBadge = element("span", "badge account-status", status);
    statusBadge.dataset.tone = tone;
    heading.append(identity, statusBadge);
    card.append(heading);

    const attention = attentionFor(account);
    if (attention) {
      const notice = element("p", "account-alert", attention[0]);
      notice.dataset.tone = attention[1];
      card.append(notice);
    }

    const dashboard = account.dashboard || {};
    const profile = dashboard.profile || {};
    const usage = dashboard.usage || {};
    const costToday = model.actualCostToday(account, new Date());
    const metrics = element("dl", "account-metrics");
    const addMetric = (label, value) => {
      const wrapper = element("div");
      wrapper.append(element("dt", "", label), element("dd", "", value));
      metrics.append(wrapper);
    };
    addMetric(
      "Số dư (đơn vị nguồn)",
      finite(profile.balance)
        ? `${formatNumber(profile.balance)} đơn vị nguồn`
        : "—",
    );
    addMetric(
      "Chi phí thực tế hôm nay",
      costToday === null
        ? "—"
        : formatCost(
            costToday,
            usage.actual_cost_currency ?? usage.currency ?? usage.currency_code,
          ),
    );
    addMetric(
      "Chi phí danh nghĩa (total_cost)",
      finite(usage.total_cost)
        ? formatCost(
            usage.total_cost,
            usage.total_cost_currency ?? usage.currency ?? usage.currency_code,
          )
        : "—",
    );
    addMetric("Điểm danh", checkinText(account));
    const tickets = dashboard.lottery?.available_tickets;
    addMetric("Vé spin", finite(tickets) ? formatCount(tickets) : "—");
    const boxes = dashboard.blindBox?.available;
    addMetric("Hộp blind-box", finite(boxes) ? formatCount(boxes) : "—");
    addMetric("Kiểm tra gần nhất", formatDateTime(account.lastCheckedAt));
    addMetric("Chi phí được tải lúc", formatDateTime(account.usageCheckedAt));
    card.append(metrics);

    const dataNote = element(
      "p",
      "account-data-note",
      costToday === null
        ? `Chi phí hôm nay chưa có dữ liệu mới. Lần tải chi phí: ${formatDateTime(account.usageCheckedAt)}. Số liệu thiếu không được xem là 0.`
        : `Chi phí được tải lúc ${formatDateTime(account.usageCheckedAt)} theo giờ thiết bị. Chi phí thực tế và danh nghĩa được hiển thị riêng.`,
    );
    card.append(dataNote);
    if (
      account.spinPending === true ||
      account.lastResult?.kind === "uncertain"
    ) {
      card.append(
        element(
          "p",
          "account-last-result",
          "Lượt spin trước chưa rõ kết quả. Kiểm tra lịch sử ở nguồn trước khi tiếp tục.",
        ),
      );
    } else if (account.lastResult?.kind === "submitted-unverified") {
      card.append(
        element(
          "p",
          "account-last-result",
          "Đã gửi yêu cầu điểm danh nhưng kết quả chưa được xác minh.",
        ),
      );
    }
    if (
      account.lastBlindBoxResult &&
      ["opened", "uncertain", "error"].includes(account.lastBlindBoxResult.kind)
    ) {
      const r = account.lastBlindBoxResult;
      card.append(
        element(
          "p",
          "account-last-result",
          r.kind === "opened"
            ? `Đã mở ${r.count} hộp blind-box.`
            : r.kind === "uncertain"
              ? "Kết quả mở hộp blind-box chưa rõ. Kiểm tra nguồn trước khi tiếp tục."
              : "Mở hộp blind-box thất bại. Xem chi tiết ở phần kết quả.",
        ),
      );
    }

    const toggles = element("div", "account-toggles");
    const toggleItem = (text, checkedValue, onToggle) => {
      const input = element("input", "toggle-check");
      input.type = "checkbox";
      input.checked = checkedValue;
      input.disabled = !connected || pendingActions.size > 0;
      input.addEventListener("change", () => onToggle(input.checked));
      const item = element("label", "toggle-item");
      item.append(input, element("span", "", text));
      return item;
    };
    toggles.append(
      toggleItem("Tự điểm danh", account.enabled === true, (checked) => {
        void perform(
          "account:toggle",
          { accountId: account.accountId, enabled: checked },
          checked ? "Đã bật tự điểm danh." : "Đã tắt tự điểm danh.",
        );
      }),
      toggleItem("Tự spin", account.spinEnabled === true, (checked) => {
        void perform(
          "account:automation",
          { accountId: account.accountId, spinEnabled: checked },
          checked ? "Đã bật tự spin." : "Đã tắt tự spin.",
        );
      }),
    );
    const quick = element("div", "account-quick");
    const runBtn = element("button", "button", "Điểm danh ngay");
    runBtn.type = "button";
    const canRun =
      connected &&
      account.status === "ready" &&
      account.enabled === true &&
      dashboard.checkin?.enabled !== false &&
      account.busy !== true &&
      pendingActions.size === 0;
    runBtn.disabled = !canRun;
    runBtn.setAttribute(
      "aria-label",
      `Điểm danh ngay cho ${displayName(account)}, ID ${account.accountId}`,
    );
    runBtn.addEventListener("click", () => {
      void perform(
        "checkin:run",
        { accountId: account.accountId },
        "Đã xử lý lượt điểm danh. Xem trạng thái điểm danh của tài khoản.",
      );
    });
    quick.append(runBtn);
    if (account.spinPending === true) {
      const resume = element("button", "button", "Tiếp tục spin");
      resume.type = "button";
      resume.disabled =
        !connected || account.busy === true || pendingActions.size > 0;
      resume.addEventListener("click", () => {
        void perform(
          "spin:resume",
          { accountId: account.accountId },
          "Đã kiểm tra lại và tiếp tục spin. Xem trạng thái quay của tài khoản.",
        );
      });
      quick.append(resume);
    }
    const tz = element("div", "timezone-field");
    tz.append(element("span", "", "Múi giờ đổi ngày"));
    const tzSelect = element("select", "timezone-select");
    for (const tzName of ["Asia/Shanghai", "Asia/Ho_Chi_Minh", "UTC"]) {
      const opt = element(
        "option",
        "",
        tzName === "Asia/Shanghai"
          ? "Shanghai (GMT+8)"
          : tzName === "Asia/Ho_Chi_Minh"
            ? "Hồ Chí Minh (GMT+7)"
            : "UTC",
      );
      opt.value = tzName;
      tzSelect.append(opt);
    }
    tzSelect.value = ["Asia/Shanghai", "Asia/Ho_Chi_Minh", "UTC"].includes(
      account.resetTimezone,
    )
      ? account.resetTimezone
      : "Asia/Shanghai";
    tzSelect.disabled =
      !connected || pendingActions.size > 0 || account.busy === true;
    tzSelect.addEventListener("change", () => {
      void perform(
        "account:automation",
        { accountId: account.accountId, resetTimezone: tzSelect.value },
        "Đã cập nhật mốc đổi ngày.",
      );
    });
    tz.append(tzSelect);
    quick.append(tz);
    const actions = element("div", "account-actions");
    const needsRelogin = [
      "expired",
      "needs-login",
      "identity-mismatch",
    ].includes(account.status);
    if (needsRelogin) {
      const relogin = element("button", "button", "Đăng nhập lại");
      relogin.type = "button";
      relogin.addEventListener("click", () => {
        void perform(
          "account:relogin",
          { accountId: account.accountId },
          "Đã xử lý đăng nhập lại — kiểm tra trang nguồn.",
        );
      });
      actions.append(relogin);
    }
    const refresh = element("button", "button", "Làm mới");
    refresh.type = "button";
    refresh.disabled =
      !connected ||
      pendingActions.size > 0 ||
      account.busy === true ||
      account.status !== "ready";
    refresh.setAttribute(
      "aria-label",
      `Làm mới ${displayName(account)}, ID ${account.accountId}`,
    );
    refresh.addEventListener("click", () => {
      void perform(
        "account:refresh",
        { accountId: account.accountId },
        "Đã yêu cầu làm mới dữ liệu tài khoản.",
      );
    });
    actions.append(refresh);
    if (management) {
      const manageRow = element("div", "account-manage");
      if (account.status === "ready") {
        const switchBtn = element("button", "button", "Chuyển tài khoản");
        switchBtn.type = "button";
        switchBtn.disabled =
          !connected || pendingActions.size > 0 || account.busy === true;
        switchBtn.addEventListener("click", () => {
          void perform(
            "account:switch",
            { accountId: account.accountId },
            "Đã chuyển trang nguồn sang tài khoản này.",
          );
        });
        manageRow.append(switchBtn);
      }
      const removeBtn = element(
        "button",
        "button quiet-danger",
        "Xóa tài khoản",
      );
      removeBtn.type = "button";
      removeBtn.disabled = !connected || pendingActions.size > 0;
      removeBtn.addEventListener("click", () => {
        if (
          !window.confirm(
            `Xóa "${displayName(account)}" khỏi tiện ích? Thao tác này không thể hoàn tác.`,
          )
        )
          return;
        void perform(
          "account:remove",
          { accountId: account.accountId },
          "Đã gỡ tài khoản khỏi tiện ích.",
        );
      });
      manageRow.append(removeBtn);
      actions.append(manageRow);
    }
    const views = management ? keyViews.manage : keyViews.main;
    let widget = views.get(account.accountId);
    if (!widget) {
      widget = XingchiApiKeys.create({ accountId: account.accountId, send,
        isActive: () => views.get(account.accountId) === widget && (!management || !ui.managePanel.hidden) });
      views.set(account.accountId, widget);
    }
    widget.update(account, connected);
    card.append(widget.element);
    card.append(toggles, quick, actions);
    return card;
  }

  function renderAccounts() {
    const filtered = model.filterAccounts(
      state.accounts,
      { query: ui.accountSearch.value, filter: ui.accountFilter.value },
      state.alerts,
    );
    const rows = model.sortAccounts(filtered, ui.accountSort.value || "name");
    syncKeyViews(keyViews.main, rows);
    ui.accountList.replaceChildren(...rows.map(renderAccount));
    setText(
      ui.accountCount,
      `${formatCount(rows.length)} / ${formatCount(state.accounts.length)} tài khoản`,
    );
    ui.accountEmpty.hidden = !connected || state.accounts.length > 0;
    ui.accountNoResults.hidden =
      !connected || state.accounts.length === 0 || rows.length > 0;
  }

  function addOption(select, value, label) {
    const option = element("option", "", label);
    option.value = value;
    option.setAttribute("value", value);
    select.append(option);
  }

  function renderHistoryFilters() {
    const accountValue = ui.historyAccount.value || "all";
    ui.historyAccount.replaceChildren();
    addOption(ui.historyAccount, "all", "Tất cả");
    addOption(ui.historyAccount, "queue", "Hàng đợi");
    for (const account of state.accounts)
      addOption(ui.historyAccount, account.accountId, displayName(account));
    ui.historyAccount.value = [
      "all",
      "queue",
      ...state.accounts.map((account) => account.accountId),
    ].includes(accountValue)
      ? accountValue
      : "all";
  }

  function renderHistory() {
    const rows = model.filterHistory(
      state.history,
      ui.historyAccount.value || "all",
      ui.historyOutcome.value || "all",
    );
    const accountNames = new Map(
      state.accounts.map((account) => [
        account.accountId,
        displayName(account),
      ]),
    );
    ui.historyList.replaceChildren();
    for (const entry of rows) {
      const item = element("article", "history-entry");
      const time = element("time", "", formatDateTime(entry.at));
      if (typeof entry.at === "string" && dateValue(entry.at))
        time.setAttribute("datetime", entry.at);
      const action = `${actionLabels[entry.action] || "Thao tác"} · ${outcomeLabels[entry.outcome] || "Kết quả khác"}`;
      item.append(time, element("strong", "", action));
      const accountLabel =
        entry.accountId == null
          ? "Hàng đợi"
          : accountNames.get(entry.accountId) || "Tài khoản";
      const source = sourceLabels[entry.source] || "Nguồn khác";
      let details = `${accountLabel} · ${source}`;
      if (Number.isSafeInteger(entry.count))
        details += ` · ${formatCount(entry.count)} lượt`;
      item.append(element("p", "history-details", details));
      if (entry.errorCode)
        item.append(
          element("p", "history-error", errorMessage(entry.errorCode)),
        );
      ui.historyList.append(item);
    }
    setText(ui.historyCount, `${formatCount(rows.length)} kết quả`);
    ui.historyEmpty.hidden = rows.length > 0;
    ui.clearHistory.disabled =
      !connected || pendingActions.size > 0 || state.history.length === 0;
  }

  function renderAlerts() {
    const accountsById = new Map(
      state.accounts.map((account) => [account.accountId, account]),
    );
    const seen = new Set();
    const entries = [];
    for (const alert of state.alerts) {
      if (
        !alert ||
        typeof alert.accountId !== "string" ||
        seen.has(alert.accountId)
      )
        continue;
      const account = accountsById.get(alert.accountId);
      if (!account) continue;
      seen.add(alert.accountId);
      entries.push({ account, alert });
    }
    ui.alertsList.replaceChildren();
    for (const { account, alert } of entries) {
      const item = element("article", "alert-entry");
      const copy = element("div");
      copy.append(element("strong", "", displayName(account)));
      copy.append(
        element(
          "p",
          "",
          alertLabels[alert.code] || "Có cảnh báo cần kiểm tra.",
        ),
      );
      const manage = element("button", "button", "Quản lý");
      manage.type = "button";
      manage.addEventListener("click", () => {
        openManage();
      });
      manage.setAttribute(
        "aria-label",
        `Mở quản lý tài khoản cho ${displayName(account)}`,
      );
      item.append(copy, manage);
      ui.alertsList.append(item);
    }
    ui.alertsEmpty.hidden = entries.length > 0;
  }

  function renderSettings() {
    const settings = { ...defaultSettings, ...state.alertSettings };
    if (!settingsDirty) {
      ui.desktop.checked = settings.desktop === true;
      ui.lowBalance.value =
        finite(settings.lowBalance) && settings.lowBalance >= 0
          ? String(settings.lowBalance)
          : "";
      ui.quietStart.value = String(
        Number.isInteger(settings.quietStart)
          ? settings.quietStart
          : defaultSettings.quietStart,
      );
      ui.quietEnd.value = String(
        Number.isInteger(settings.quietEnd)
          ? settings.quietEnd
          : defaultSettings.quietEnd,
      );
    }
    const sameHour = Number(ui.quietStart.value) === Number(ui.quietEnd.value);
    const quiet = model.isQuietTime(
      {
        quietStart: Number(ui.quietStart.value),
        quietEnd: Number(ui.quietEnd.value),
      },
      new Date(),
    );
    ui.quietNote.textContent = sameHour
      ? "Giờ bắt đầu và kết thúc giống nhau: giờ yên lặng đang tắt."
      : quiet
        ? "Đang trong giờ yên lặng. Cảnh báo desktop đang tắt tiếng; badge và nhật ký vẫn cập nhật."
        : "Ngoài giờ yên lặng hiện tại.";
  }

  function renderQueue() {
    const queue = state.queue || {};
    const busy = state.accounts.some((account) => account.busy === true);
    const running = queue.running === true || busy;
    const stopping = queue.stopping === true;
    const current = state.accounts.find(
      (account) => account.accountId === queue.currentAccountId,
    );
    ui.queueBadge.textContent = running
      ? stopping
        ? "Đang dừng"
        : "Đang chạy"
      : connected
        ? "Đang nghỉ"
        : "Chưa kết nối";
    ui.queueBadge.dataset.tone = running ? "warning" : "";
    if (!connected)
      ui.queueStatus.textContent = "Kết nối để xem trạng thái hàng đợi.";
    else if (stopping)
      ui.queueStatus.textContent =
        "Đã yêu cầu dừng. Lượt đang xử lý có thể cần hoàn tất.";
    else if (queue.running && queue.mode === "refresh")
      ui.queueStatus.textContent =
        "Đang làm mới lần lượt dữ liệu tài khoản (chỉ đọc, không điểm danh/spin).";
    else if (queue.running && current)
      ui.queueStatus.textContent = `Đang xử lý ${displayName(current)}.`;
    else if (queue.running)
      ui.queueStatus.textContent =
        "Hàng đợi đang xử lý lần lượt theo lựa chọn trong cửa sổ quản lý.";
    else if (busy) ui.queueStatus.textContent = state.accounts.some((account) => account.busy === true && account.busyKind === "balance")
      ? "Đang cập nhật số dư. Bắt đầu hàng đợi sẽ xếp hàng sau lượt đọc hiện tại."
      : "Một tài khoản đang bận xử lý.";
    else
      ui.queueStatus.textContent =
        "Hàng đợi đang nghỉ. Làm mới tất cả chỉ tải dữ liệu, không khởi chạy tự động hóa.";
    const readyForQueue = state.accounts.some(
      (account) =>
        account.status === "ready" &&
        (account.enabled === true || account.spinEnabled === true),
    );
    ui.startQueue.disabled =
      !connected || pendingActions.size > 0 || stopping || queue.running === true || !readyForQueue ||
      state.accounts.some((account) => account.busy === true && account.busyKind !== "balance");
    const refreshPending =
      pendingActions.has("accounts:refresh") ||
      pendingActions.has("account:refresh");
    ui.stopQueue.disabled =
      !connected ||
      pendingActions.has("queue:stop") ||
      (!running && !refreshPending) ||
      stopping;
    ui.refreshAll.disabled =
      !connected ||
      pendingActions.size > 0 ||
      running ||
      state.accounts.length === 0;
  }

  function render() {
    syncKeyViews(keyViews.manage, state.accounts);
    for (const account of state.accounts) keyViews.manage.get(account.accountId)?.update(account, connected);
    renderSummary();
    renderAccounts();
    renderHistoryFilters();
    renderHistory();
    renderAlerts();
    renderAttention();
    renderPending();
    renderSettings();
    renderQueue();
    for (const control of [
      ui.accountSearch,
      ui.accountFilter,
      ui.accountSort,
      ui.historyAccount,
      ui.historyOutcome,
      ui.desktop,
      ui.lowBalance,
      ui.quietStart,
      ui.quietEnd,
      ui.saveAlerts,
    ]) {
      control.disabled =
        !connected || pendingActions.size > 0 || settingsSaving;
    }
    ui.clearHistory.disabled =
      !connected || pendingActions.size > 0 || state.history.length === 0;
    if (!ui.managePanel.hidden) renderManage();
  }

  function initializeHours(select) {
    for (let hour = 0; hour < 24; hour += 1)
      addOption(select, String(hour), `${String(hour).padStart(2, "0")}:00`);
  }

  function validateAlertSettings() {
    const rawBalance = ui.lowBalance.value.trim();
    const lowBalance = rawBalance === "" ? null : Number(rawBalance);
    const quietStart = Number(ui.quietStart.value);
    const quietEnd = Number(ui.quietEnd.value);
    if (
      lowBalance !== null &&
      (!Number.isFinite(lowBalance) || lowBalance < 0)
    ) {
      showFeedback(
        "Ngưỡng số dư phải là số hữu hạn lớn hơn hoặc bằng 0.",
        "error",
      );
      ui.lowBalance.focus();
      return null;
    }
    if (
      !Number.isInteger(quietStart) ||
      quietStart < 0 ||
      quietStart > 23 ||
      !Number.isInteger(quietEnd) ||
      quietEnd < 0 ||
      quietEnd > 23
    ) {
      showFeedback("Giờ yên lặng phải nằm trong khoảng 00:00–23:00.", "error");
      ui.quietStart.focus();
      return null;
    }
    return { lowBalance, quietStart, quietEnd };
  }

  async function saveAlertSettings(permissionResult, settings, wantsDesktop) {
    let granted = false;
    if (wantsDesktop) {
      try {
        granted = (await permissionResult) === true;
      } catch {
        granted = false;
      }
    }
    const config = { desktop: wantsDesktop && granted, ...settings };
    const saved = await perform(
      "alerts:configure",
      config,
      config.desktop
        ? "Cài đặt cảnh báo đã lưu."
        : wantsDesktop
          ? "Cài đặt đã lưu; quyền thông báo bị từ chối nên desktop alerts đang tắt."
          : "Cài đặt cảnh báo đã lưu.",
    );
    if (saved) {
      settingsDirty = false;
      renderSettings();
    }
    if (saved && wantsDesktop && !granted) {
      showFeedback(
        "Cài đặt đã lưu; quyền thông báo bị từ chối nên desktop alerts đang tắt.",
        "warning",
      );
      ui.desktop.checked = false;
    }
  }

  ui.retry.addEventListener("click", () => {
    void readState();
  });
  ui.accountSearch.addEventListener("input", renderAccounts);
  ui.accountFilter.addEventListener("change", renderAccounts);
  ui.accountSort.addEventListener("change", renderAccounts);
  ui.historyAccount.addEventListener("change", renderHistory);
  ui.historyOutcome.addEventListener("change", renderHistory);
  ui.refreshAll.addEventListener("click", () => {
    void perform(
      "accounts:refresh",
      {},
      "Đã yêu cầu làm mới lần lượt các tài khoản. Chỉ tải dữ liệu; tự động hóa không được khởi chạy.",
    );
  });
  ui.startQueue.addEventListener("click", () => {
    void perform(
      "queue:start",
      {},
      "Đã bắt đầu hàng đợi theo lựa chọn từng tài khoản.",
    );
  });
  ui.stopQueue.addEventListener("click", () => {
    void perform("queue:stop", {}, "Đã yêu cầu dừng các bước chưa gửi.");
  });
  ui.clearHistory.addEventListener("click", () => {
    if (!connected || pendingActions.size > 0 || state.history.length === 0)
      return;
    if (
      !window.confirm(
        "Xóa toàn bộ nhật ký kết quả đã ghi nhận? Thao tác này không đổi cài đặt tự động hoặc trạng thái hàng đợi.",
      )
    )
      return;
    void perform("history:clear", {}, "Đã xóa nhật ký kết quả.");
  });
  ui.alertForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!connected || pendingActions.size > 0 || settingsSaving) return;
    const settings = validateAlertSettings();
    if (!settings) return;
    const wantsDesktop = ui.desktop.checked;
    let permissionResult = Promise.resolve(false);
    if (wantsDesktop) {
      try {
        permissionResult = chrome.permissions?.request
          ? chrome.permissions.request({ permissions: ["notifications"] })
          : Promise.resolve(false);
      } catch {
        permissionResult = Promise.resolve(false);
      }
    }
    settingsSaving = true;
    render();
    void saveAlertSettings(permissionResult, settings, wantsDesktop)
      .catch(() => {
        showFeedback("Không lưu được cài đặt cảnh báo. Thử lại sau.", "error");
      })
      .finally(() => {
        settingsSaving = false;
        render();
      });
  });
  const updateQuietNote = () => {
    const sameHour = Number(ui.quietStart.value) === Number(ui.quietEnd.value);
    ui.quietNote.textContent = sameHour
      ? "Giờ bắt đầu và kết thúc giống nhau: giờ yên lặng đang tắt."
      : "Giờ yên lặng áp dụng theo giờ thiết bị.";
  };
  ui.lowBalance.addEventListener("input", () => {
    settingsDirty = true;
  });
  ui.desktop.addEventListener("change", () => {
    settingsDirty = true;
  });
  ui.quietStart.addEventListener("change", () => {
    settingsDirty = true;
  });
  ui.quietEnd.addEventListener("change", () => {
    settingsDirty = true;
  });
  ui.quietStart.addEventListener("change", updateQuietNote);
  ui.quietEnd.addEventListener("change", updateQuietNote);
  for (const id of ["manage-accounts", "manage-footer"]) {
    const button = document.getElementById(id);
    if (button)
      button.addEventListener("click", (event) => {
        event.preventDefault();
        openManage();
      });
  }
  const addFromDashboard = () => {
    void perform(
      "account:add",
      {},
      "Đã mở trang đăng nhập Xingchi. Đăng nhập rồi quay lại bấm Xác minh đăng nhập.",
    );
  };
  if (ui.addAccount) ui.addAccount.addEventListener("click", addFromDashboard);
  if (ui.addAccountEmpty)
    ui.addAccountEmpty.addEventListener("click", addFromDashboard);
  if (ui.manageAdd) ui.manageAdd.addEventListener("click", addFromDashboard);
  if (ui.manageClose) ui.manageClose.addEventListener("click", closeManage);
  if (ui.manageStart)
    ui.manageStart.addEventListener("click", () => {
      void perform(
        "queue:start",
        {},
        "Đã bắt đầu hàng đợi theo lựa chọn từng tài khoản.",
      );
    });
  if (ui.manageStop)
    ui.manageStop.addEventListener("click", () => {
      void perform("queue:stop", {}, "Đã yêu cầu dừng các bước chưa gửi.");
    });
  const manageBackdrop = document.querySelector("[data-close-manage]");
  if (manageBackdrop) manageBackdrop.addEventListener("click", closeManage);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && ui.managePanel && !ui.managePanel.hidden) {
      closeManage();
      event.preventDefault();
    }
  });

  initializeHours(ui.quietStart);
  initializeHours(ui.quietEnd);
  if (globalThis.chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (
        sender?.id === chrome.runtime.id &&
        !sender.tab &&
        message?.type === "state:changed"
      ) {
        if (!acceptState(message.state)) void readState();
      }
    });
  }
  render();
  void readState();
})();
