# Ghi nhớ tài khoản đã hoàn thành

> **For agentic workers:** implement sequentially in the current session using test-driven-development and verification-before-completion. Preserve the user's existing uncommitted new-account defaults.

**Goal:** Không duyệt lại tài khoản đã điểm danh và hết vé trong cùng ngày, nhưng tiếp tục tự động khi đổi ngày hoặc có sự kiện vé.

**Architecture:** Worker lưu riêng thời hạn xác nhận điểm danh và thời hạn xác nhận hết vé trong metadata từng ID. Hàng đợi lọc tài khoản không còn việc trước khi công bố đang xử lý hoặc gọi profile. Sự kiện từ trang Xingchi làm hết hiệu lực thông tin hết vé; GET thủ công luôn đọc mới.

**Tech Stack:** JavaScript thuần, Chrome MV3, node:test, ZIP theo allowlist hiện có.

**Spec:** Phần yêu cầu bên dưới ghi lại lựa chọn trực tiếp của người dùng ngày 11/12/2026.

## Yêu cầu đã thống nhất

- Ghi nhớ acc đã điểm danh và hết vé để không đi lại qua acc đã xong.
- Kiểm tra lại khi qua ngày/reset nguồn hoặc có sự kiện liên quan đến vé.
- Giữ nút Làm mới chỉ đọc và chống gửi lặp cho kết quả chưa rõ.
- Mở popup chỉ đọc trạng thái. Chưa xác định nguồn thực tế kích hoạt vòng chạy trên Chrome của người dùng; thay đổi này sửa lựa chọn công việc của hàng đợi.

## Global Constraints

- Không thêm dependency hoặc quyền Chrome; không gọi API production khi kiểm thử.
- Không xóa hay tự bật/tắt lựa chọn của tài khoản đã có.
- Không coi lỗi, dữ liệu thiếu hoặc POST chưa xác minh là hoàn thành.
- Bảo toàn mặc định bật cả hai cho acc mới đã được sửa trong phiên này.

## Review Focus

- Lịch reset và checkpoint phải hết hiệu lực đúng lúc, kể cả khởi động lại trình duyệt.
- Sự kiện vé đến khi GET đang chạy không được mất hoặc gây POST trùng.
- Làm mới thủ công phải phát hiện vé mới; đổi múi giờ phải bỏ checkpoint cũ.
- Checkpoint lỗi hoặc quá xa trong tương lai không được chặn automation mãi.
- Hộp quà vẫn chạy theo lựa chọn và ngày riêng, không bị bộ lọc mới chặn.

## Thực hiện

- [x] Bổ sung regression trong tests/worker.test.mjs: không request/không busy cho acc đã xong; chỉ xử lý acc còn việc; recovery từ local; reset; sự kiện vé; refresh thủ công; checkpoint sai; cạnh tranh sự kiện.
- [x] Chạy các bài mới với mã cũ, xác nhận thất bại do vẫn duyệt acc đã xong.
- [x] Sửa service-worker.js: checkpoint có hạn, ghi/đọc metadata, chọn công việc trước profile, hủy checkpoint vé theo sự kiện nguồn, bảo toàn refresh và intent chưa rõ.
- [x] Chạy npm test và npm run check, giải quyết mọi regression.
- [x] Rà soát diff; cập nhật README.md và docs/QA.md; nâng manifest/package lên 0.5.3 và đóng gói ZIP.
- [x] Kiểm tra ZIP theo allowlist và byte nguồn; bàn giao gói cùng hướng dẫn tải lại, không gỡ extension.
