# Dùng lại tab nguồn — kế hoạch triển khai

> **For agentic workers:** root triển khai trực tiếp, TDD và review độc lập; không commit/push trong lượt này.

**Goal:** Dùng lại một tab do bot tạo cho các thao tác nguồn, không tích tab hoặc sửa tab người dùng tự mở.
**Architecture:** Ghi ID tab vào session, kiểm tra tab/origin trước dùng lại, giữ một khóa điều hướng và một candidate mới cho mỗi lượt. Giữ kiểm tra phiên/ID/nonce, không nhận lại phản hồi của lượt cũ.
**Tech Stack:** JavaScript thuần, Chrome MV3, Node test/VM; không dependency/quyền mới.
**Spec:** [Thiết kế](../specs/2026-12-12-source-tab-design.md).

## Ràng buộc

- Giữ tab sau hoàn tất, không đóng/gom tab cũ hoặc tự nhận quyền sở hữu tab người dùng.
- Giữ lựa chọn account, credential riêng, guards refresh/capture và API key.
- Chỉ ID tab không nhạy cảm vào khóa session mới; không thêm token vào snapshot/log.

## Review focus

- Worker restart có tab còn sống; tab bị đóng/chuyển origin trong khi thao tác.
- Hai UI gọi thêm/đăng ký/chuyển đồng thời không điều hướng chồng.
- Candidate cũ của chính tab dùng lại, phản hồi xác minh cũ và progress cũ.
- Giữ route khi chuyển, cài access/refresh cùng tài khoản, không đụng tab tự mở.
- Auth cleanup được thực hiện trước mở quyền đọc phiên mới.

## Thực hiện

- [x] Thêm regression worker: thêm nhiều acc giữ một tab; đăng ký lặp/mixed giữ một tab; switch ưu tiên tab quản lý dù tab người dùng active; relogin lặp; closed/offorigin thay thế; session restart phục hồi; concurrent navigation BUSY; nonce/candidate cũ bị từ chối.
- [x] Chạy regression mới trên mã 0.5.11 để quan sát lỗi.
- [x] Sửa helper tab dùng chung và các callsite add/register/relogin/switch, phục hồi session và sự kiện đóng/chuyển origin; giữ bảo vệ document/capture.
- [x] Chạy worker/full suite, sửa expectation cũ dựa trên tab mới; review độc lập và xử lý finding có regression.
- [x] Cập nhật README/QA/AGENTS, version 0.5.12, check/whitespace, đóng ZIP và đối chiếu allowlist/CRC/từng byte, bàn giao không commit.
