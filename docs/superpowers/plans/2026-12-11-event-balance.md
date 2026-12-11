# Event-driven Balance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans for implementation; lead owns worker/tests, one read-only teammate reviews.

**Goal:** Cập nhật số dư ngay sau các thao tác bot và khi Chrome nhận sự kiện website phù hợp, không polling hoặc POST do luồng số dư.

**Architecture:** Profile-only reads dùng scheduler hiện có; mutation đọc profile inline dưới khóa hiện có. Một bộ gộp sự kiện gọi profile-only jobs và giữ lượt đọc tiếp cho sự kiện trong lúc đang chạy. Không dùng token website làm nguồn định danh.

**Tech Stack:** Chrome MV3, JavaScript thuần, Node test/VM harness hiện có.

**Spec:** [Thiết kế](../specs/2026-12-11-event-balance-design.md).

## Global Constraints

- Không polling, dependency mới, quyền mới, API production hoặc commit/push.
- Giữ credential riêng, xác minh ID, revision/stop guards, completion và intent chống lặp.
- Không dùng số thưởng phản hồi để tự cộng số dư.

## Review Focus

- Sự kiện tới giữa một GET cũ phải có lượt đọc tiếp, không mất trailing update.
- GET số dư thất bại không ghi đè outcome/intent của POST chưa rõ.
- Stop/remove/reconnect trong lúc GET không cho dữ liệu cũ ghi lại hoặc POST tiếp.
- Metadata website sai origin/initiator/tab/method/status không gây request; request extension không phản hồi lặp.
- Profile-only reads không xóa lỗi/lastResult/checkpoint/mốc usage hay đánh thức queue.

### Task 1: Profile refresh after bot mutation

**Files:** `service-worker.js`, `tests/worker.test.mjs`.
**Interfaces:** `refreshProfile(account, controller, revision, generation, kind)` cập nhật profile đã xác minh; `mutateAndRefresh(account, path, controller, revision, generation, kind)` gửi POST hiện có rồi đọc profile inline, giữ lỗi/intent.

- [x] Viết test: sau checkin, từng spin và từng box, số dư fixture thay đổi phải xuất hiện trong state/broadcast/local metadata; GET lỗi và POST mất phản hồi vẫn giữ outcome/intent, không POST lặp; stop/remove chặn ghi muộn.
- [x] Chạy test chọn lọc, ghi đỏ đúng kỳ vọng.
- [x] Thêm helper tối thiểu và thay ba call site POST, giữ xác minh trạng thái/counters cũ.
- [x] Chạy regression xanh và kiểm tra các bài uncertain mutation hiện có.

### Task 2: Native website event batch

**Files:** `service-worker.js`, `tests/worker.test.mjs`.
**Interfaces:** `scheduleJob(accountId, 'balance', generation, 'source')` chỉ GET profile; `refreshBalances()` gộp batch dựa trên sự kiện; event handler chỉ nhận allowlist metadata.

- [x] Viết test: account disabled hoặc đã hoàn thành vẫn nhận balance mới bằng GET-only; nhiều ID/zero/missing; cùng burst gộp; sự kiện trong GET cũ tạo trailing read; sai metadata không gọi mạng; stop/remove/reconnect bỏ job cũ; balance-only giữ lastResult/error/lastCheckedAt/usage/intent/checkpoint.
- [x] Chạy regression đỏ trước sửa.
- [x] Thêm balance-only branch dùng workTail, bộ gộp và allowlist native events; loại self-feedback bằng initiator/tab.
- [x] Chạy regression xanh rồi `npm test` toàn repo.

### Task 3: Review and release

**Files:** README, QA, AGENTS, manifest/package; dist artifact.

- [x] Review độc lập toàn diff so với ZIP 0.5.7; xử lý phát hiện cụ thể bằng regression đỏ/xanh.
- [x] Cập nhật hướng dẫn/phạm vi event-driven, version 0.5.8, ghi giới hạn sự kiện từ ứng dụng khác.
- [x] Chạy `npm test`, `npm run check`, `git diff --check` trên source cuối.
- [x] Đóng gói; Python xác minh allowlist15/CRC/byte/version/SHA-256, ghi QA và bàn giao.

## Tiến độ và quyết định triển khai

- Task 1–2 đã triển khai: 11 regression đầu đỏ trước sửa và xanh sau sửa; nhóm timeout/cancel bổ sung 6/7 đỏ trước sửa, sau sửa 7/7 xanh. Full suite giữa chặng đạt 246/246. Nhóm số dư sau bổ sung các biên lưu credential/recovery/ID đạt 24/24.
- Ruling: giữ `GET /auth/me` cùng `GET /user/profile`, bỏ ba payment verify/resolve POST khỏi nguồn số dư — asset thanh toán chỉ gọi `refreshUser → /auth/me` khi đã thành công; verify/resolve được lặp mỗi 2–15 giây cả khi pending, metadata HTTP 2xx không phân biệt đã cộng tiền. Chi phí: website tự gọi `/auth/me` mỗi 60 giây khi mở cũng sinh tín hiệu đọc các profile đã lưu; không thêm timer ở extension và ghi rõ hành vi này trong README.
- Ruling: mỗi lần đọc số dư sau POST dùng controller riêng nhưng cùng revision/generation và khóa job — timeout đọc số dư không hủy bước GET xác minh điểm danh/vé đã gửi; POST mất phản hồi giữ intent và không phát lại.
- Ruling: gia hạn phiên dùng signal/deadline hiện có, xác minh đúng ID trước lưu cặp access/refresh và rollback trong storageTail nếu bị hủy giữa lần ghi — tránh phục hồi credential sau stop/remove/reconnect. Không thay phiên từ website cho luồng số dư.
- Final: fixed cảnh báo LOW_BALANCE không resolve sau số dư mới — regression `website balance recovery resolves a low-balance incident without changing the full-check timestamp` đỏ trước sửa, xanh sau sửa; regression notification cũ và lost-draw mở rộng đều xanh. Dùng bằng chứng đọc profile riêng chỉ ở bộ nhớ, không đổi full-check hoặc giả freshness khi restore cache.
- Final: fixed cancellation sau profile riêng vẫn lọt GET lottery/box — hai regression stop/toggle đều đỏ với 6 request thay vì 4; truyền CANCELLED qua các catch để thoát cả lượt. Nhóm 30 regression liên quan đạt sau sửa; intent điểm danh đã gửi vẫn giữ.
- Task 3 complete: review độc lập PASS (28 bài chọn lọc + 3 probe); full suite cuối 255/255, syntax/whitespace đạt. ZIP 0.5.8 đã xác minh 15 entry/CRC/byte nguồn/version/quyền: 71.590 bytes, SHA-256 `107269e5329be3049f76efce7ada6de1e649a46b96613b70f306b8eb1e76b6d6`. QA đã ghi bằng chứng và hướng cập nhật. Không có minor deferred hoặc finding còn mở; chưa nghiệm thu trên Chrome/tài khoản thật.
