# Release and Security Documentation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` for the direct execution selected by the owner. Steps use checkbox syntax. This is documentation plus one explicitly authorized GitHub setting, not product implementation.

**Goal:** Ban hành bộ tài liệu release/security gọn và bật kênh báo lỗ hổng riêng tư được chủ repo duyệt.

**Architecture:** Bốn tài liệu mới sở hữu lịch sử, chính sách báo lỗi, privacy và thao tác release. QA giữ mẫu/bằng chứng; AGENTS giữ quyết định và liên kết. Giữ nguyên allowlist và artifact v0.5.15.

**Tech Stack:** Markdown, Git, GitHub CLI/API và công cụ kiểm tài liệu cục bộ; không dependency mới.

**Spec:** [Thiết kế đã duyệt](../specs/2026-12-12-release-security-docs-design.md).

## Global Constraints

- Văn bản tiếng Việt; không thêm sổ test, license, CI, workflow hoặc scanner.
- Không đổi source/runtime, README trong allowlist, permission hoặc manifest/package version.
- Không build lại ZIP, dời tag, sửa asset/notes v0.5.15 hoặc tạo release mới.
- Báo cáo không có token/password/profile/HAR/dữ liệu production; không gửi thử advisory hoặc thông báo cho bên thứ ba.
- Chủ repo đã chọn thực hiện trực tiếp, review/kiểm chứng rồi commit/push và bật riêng Private vulnerability reporting.

## Review Focus

- Lịch sử gói nội bộ bị gọi là release công khai: Task 1 đối chiếu QA/Git/GitHub, chỉ v0.5.15 có release public hiện tại.
- Cam kết xóa/mã hóa credential vượt source: Task 1 đối chiếu conditional storage API, form/GC/timer/clipboard/server giới hạn.
- Security policy bị hiểu là chứng nhận an toàn hoặc SLA: Task 1 nói rõ phạm vi hỗ trợ và không hứa thời hạn/backport.
- Mẫu QA tạo vòng lặp cần public receipt trước publish: Task 2 tách kiểm trước công bố và receipt sau công bố, mặc định NOT_RUN.
- Link reporting được công bố dù chưa bật: Task 3 kiểm GET trước/sau và điểm vào báo cáo; không claim thành công nếu chưa xác minh.

---

### Task 1: Soạn tài liệu hướng người tải và người báo lỗi

**Files:** Create `CHANGELOG.md`, `SECURITY.md`, `docs/PRIVACY.md`.
**Interfaces:** Consumes source/QA/history đã đọc và source review độc lập; produces lịch sử có căn cứ, kênh báo riêng tư, dữ liệu/lifetime/deletion/permissions/trust limits chính xác.

- [ ] Soạn changelog theo phiên bản, chỉ gắn public release v0.5.15; lịch sử thiếu được nêu rõ.
- [ ] Soạn SECURITY với URL báo riêng tư, phiên bản tiếp nhận, mẫu báo tổng hợp, xử lý và giảm tác động; không SLA/backport tự đặt.
- [ ] Soạn PRIVACY theo ma trận dữ liệu và kiểm các giới hạn trong Review Focus.

### Task 2: Soạn thủ tục release và mẫu bằng chứng

**Files:** Create `docs/RELEASING.md`; modify [QA](../../QA.md), [AGENTS](../../../AGENTS.md), [spec](../specs/2026-12-12-release-security-docs-design.md).
**Interfaces:** Consumes REL-01..10 và TEST-REL-001..010; produces thủ tục và release notes template dẫn đúng chuẩn, QA template có phase và status, quyết định đã duyệt.

- [ ] Viết thứ tự candidate/source/ZIP/native/live/security/recovery/draft/publish/remote, giữ mọi gate chưa có bằng chứng là NOT_RUN.
- [ ] Thêm mẫu QA với mapping TEST-ID; tách quyết định đủ điều kiện công bố khỏi kết quả public-download bắt buộc sau công bố.
- [ ] Ghi quyết định đã duyệt và đường dẫn tài liệu trong AGENTS; cập nhật spec thành đã duyệt, không ghi reporting đã bật trước thực thi.

### Task 3: Review, ban hành và bật kênh báo riêng tư

**Files:** Review/stage đúng các tài liệu Task 1/2 và kế hoạch này. Raw evidence giữ ở thư mục ignored.
**Interfaces:** Consumes bộ tài liệu cuối và quyền commit/push/enable; produces main được push, tài liệu hiển thị, GET reporting enabled=true, runtime/tag/ZIP cũ giữ nguyên.

- [ ] Reviewer độc lập đối chiếu toàn bộ nội dung cuối với source, spec và lịch sử; root sửa finding có căn cứ.
- [ ] Kiểm UTF-8/link mới/whitespace, staged paths và không có credential. Kiểm allowlist source/tag/hash gói cũ; không rerun test runtime cho docs-only.
- [ ] Stage rõ từng đường dẫn; commit `docs: add release history and security guidance`, push main thường sau kiểm remote.
- [ ] Bật riêng `PUT repos/hieuck/xingchibot/private-vulnerability-reporting`, GET phải trả enabled=true; kiểm link vào báo riêng tư và các tài liệu remote. Không gửi report.
- [ ] Đối chiếu main/tree, tag, ZIP/release asset; báo những gì đã đạt và giới hạn còn lại. Nếu GitHub setting thất bại, báo thật và giữ việc đó chưa hoàn tất.
