# Release Policy Adoption Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` or `executing-plans` for a future execution that needs them. This plan only records the approved documentation adoption; it does not authorize product, harness or pipeline implementation. Steps use checkbox syntax for tracking.

**Goal:** Ban hành quy chuẩn release XingchiBot đã được chủ repo duyệt và lưu tài liệu vào Git.

**Architecture:** Quy tắc ở một tài liệu thiết kế; registry và bằng chứng ở QA; quyết định vận hành ở AGENTS. Triển khai bằng thay đổi tài liệu, kiểm phạm vi/link/whitespace và commit/push thường; không tạo version/tag/asset mới.

**Tech Stack:** Markdown, Git, các công cụ kiểm tài liệu hiện có. Không dependency hoặc CI mới.

**Spec:** [Quy chuẩn release đã duyệt](../specs/2026-12-12-release-policy-design.md).

## Global Constraints

- Chỉ XingchiBot; người tải công khai; chỉ phát hành bản ổn định.
- Browser mục tiêu: Chrome Stable và Edge Stable trên Windows.
- Đổi đăng nhập/phiên/API phải có xác nhận website thật từ chủ repo, không nhận credential/profile.
- Agent được tự công bố trong nhiệm vụ release chỉ khi đủ mọi điều kiện; thiếu gate thì giữ nháp.
- Lượt hiện tại chỉ tài liệu: không thay runtime, test, manifest/package version, CI hoặc giấy phép.
- Giữ nguyên tag/ZIP 0.5.15. Không công bố release mới hoặc biến bằng chứng thiếu thành PASS.
- Chỉ stage các đường dẫn tài liệu được review; không đưa raw evidence, log, profile, credential hoặc ZIP vào Git.

## Review Focus

- Quyền tự publish bị hiểu thành được bỏ gate: văn bản phải ràng buộc quyền vào đủ điều kiện.
- Edge hoặc popup document bị hiểu thành đã kiểm Chrome/toolbar: bảng hiện trạng phải giữ thiếu kiểm chứng.
- Duyệt quy tắc bị hiểu thành công cụ gate đã triển khai: trạng thái chính sách và trạng thái công cụ phải tách rõ.
- Chỉ số covered bị hiểu thành tất cả release đã đạt: registry phải gắn đúng snapshot và ranh giới.
- Commit tài liệu làm đổi artifact cũ: phạm vi diff ngoài runtime, tag và hash ZIP phải giữ nguyên.

---

### Task 1: Ban hành thiết kế và quyết định vận hành

**Files:**
- Modify: [thiết kế quy chuẩn](../specs/2026-12-12-release-policy-design.md).
- Modify: [AGENTS.md](../../../AGENTS.md).

**Interfaces:**
- Consumes: sáu lựa chọn đã xác nhận và đáp án **Duyệt và lưu vào Git**.
- Produces: quy chuẩn đã duyệt, áp dụng từ nhiệm vụ release tiếp theo; không thêm quyền ngoài phạm vi đã chọn.

- [ ] Đổi trạng thái dự thảo thành đã duyệt, ghi review độc lập không còn câu hỏi quan trọng.
- [ ] Ghi AGENTS rằng quy tắc đã ban hành; giữ điều kiện tự publish và phạm vi chỉ tài liệu.
- [ ] Đọc lại phần quyền, browser và trạng thái công cụ; xác minh năm Review Focus không bị diễn giải sai.

### Task 2: Chốt registry và đánh giá hiện trạng

**Files:**
- Modify: [QA.md](../../QA.md).

**Interfaces:**
- Consumes: REL-01 đến REL-10 trong spec; bằng chứng 0.5.15 tại commit `e867f1d0ac456fe03cdab9c8b0043a7337e647a8`.
- Produces: TEST-REL-001 đến TEST-REL-010, vị trí/lệnh/ranh giới và khoảng thiếu, không sửa lịch sử release.

- [ ] Chuyển header sang ma trận của quy chuẩn đã duyệt; giữ snapshot và câu không chạy lại test trong công tác thiết kế.
- [ ] Kiểm đủ 10 TEST-ID: 4 covered trong phạm vi ghi nhận, 2 unverified, 4 missing; không có claimed native/live mới.
- [ ] Kiểm UTF-8, whitespace và link nội bộ trong tài liệu mới. Không cần thêm test sản phẩm cho thay đổi thuần tài liệu.

### Task 3: Commit và push tài liệu đã được duyệt

**Files:**
- Stage đúng bốn tài liệu: AGENTS, QA, spec và bản kế hoạch này.

**Interfaces:**
- Consumes: bản tài liệu cuối đã review; quyền commit/push tài liệu được chủ repo chấp thuận.
- Produces: commit Conventional Commits trên main, remote cùng commit và working tree sạch; không tag/release mới.

- [ ] Review toàn bộ diff cuối, chạy `git diff --check` và kiểm các file runtime khớp tag 0.5.15.
- [ ] Stage rõ từng đường dẫn; kiểm index chỉ có đúng bốn tệp Markdown được duyệt.
- [ ] Commit `docs: establish XingchiBot release policy`, push main thường; nếu remote đổi thì đối chiếu trước tiếp tục.
- [ ] Đối chiếu remote main, tag 0.5.15 và hash ZIP giữ nguyên; báo kết luận quy trình hiện tại chưa đạt toàn bộ chuẩn mới.

## Ngoài phạm vi thực thi này

Chuyển harness thành tool, tự động kiểm receipt/gate, thực hiện native baseline/upgrade/rollback, xác nhận website thật và phát hành phiên bản tiếp theo cần nhiệm vụ triển khai/phát hành riêng. Chưa chọn kiến trúc/hàm/đường dẫn code cho các phần đó; kế hoạch này không giả định chúng đã tồn tại hoặc đã được cho phép triển khai.
