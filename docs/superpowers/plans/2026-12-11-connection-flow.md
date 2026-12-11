# Sửa luồng kết nối tài khoản — kế hoạch thực hiện

**Mục tiêu:** xử lý sáu phát hiện audit theo lựa chọn đã xác nhận trong [AGENTS.md](../../../AGENTS.md), bỏ nhập token thủ công và giữ tự chạy sau xác nhận tài khoản mới.

**Cách làm:** giữ JavaScript thuần và các kho hiện tại. Worker ràng buộc lần thêm/kết nối lại với tab, nonce và hạn 10 phút; bridge chỉ đọc/gửi phiên khi worker cho phép lần kết nối đó. Candidate đã xác minh không bị sự kiện nền thay thế. Không có thay đổi xóa tài khoản hiện có, mặc định tự động hoặc quy tắc chống gửi POST trùng.

## Phạm vi và giao diện

- Worker/bridge/test worker do lead sửa; popup/dashboard và hai test UI do agent `connection-ui-fix` sửa, không ghi đè phạm vi nhau.
- Snapshot giữ `pending` hiện có, thêm `connectionError: null | {code, message}` cho hết hạn kết nối. `pending: null` nghĩa không còn bước có thể xác nhận.
- Gỡ lệnh `account:manual` cùng toàn bộ form/caller runtime. Lệnh cũ trả lỗi và không gửi mạng/ghi credential.
- Tự nhận phiên chỉ từ tab và frame nguồn được gắn với lần thêm/đăng ký/kết nối lại đang còn hạn. Định danh được kiểm tra qua `/user/profile`; không suy ra tài khoản từ token thất bại.
- Kết nối lại giữ công tắc, nhãn, dấu intent và phiên đã lưu khi chưa có xác minh thay thế hợp lệ; duy trì cặp access/refresh của phiên đăng nhập thông thường.
- Hết hạn: xóa credential tạm và candidate bằng kiểm tra khi đọc/thao tác và alarm một lần, phát trạng thái để UI hướng dẫn bắt đầu lại. Khôi phục worker giữ intent còn hạn, không hồi sinh intent đã hết hoặc nhập token thủ công cũ.

## Các bước và bằng chứng

- [x] Viết và chạy regression thất bại trước sửa: lệnh nhập token bị từ chối; token ngoài intent bị bỏ qua; tab/frame/nonce khác không thay candidate; token lỗi không gán sai trạng thái; hết hạn dọn kho và không cho xác nhận; kết nối lại không mất refresh/intent.
- [x] Sửa tối thiểu worker/bridge, chuyển test của nhập thủ công sang luồng đăng nhập được phép; giữ test chống lặp và hoàn thành tài khoản hiện có.
- [x] Sửa UI: bỏ nhập token và nút không dùng được, thông báo đúng tự chạy sau xác nhận, hết hạn có hướng khôi phục. UI regression phải thấy lỗi trước sửa và xanh sau sửa.
- [x] Rà soát độc lập đường tin cậy, race với đóng tab/xóa tài khoản/hết hạn/khởi động worker; xử lý mọi phát hiện cụ thể.
- [x] Chạy `npm test`, `npm run check`, `git diff --check`; không dùng API hoặc dữ liệu thật.
- [x] Cập nhật README, biên bản QA và phiên bản 0.5.6; đổi browser smoke sang đăng nhập tổng hợp (không cài dependency chỉ để chạy).
- [x] Đóng gói bằng công cụ repo, kiểm tra độc lập allowlist/CRC/source bytes/version/SHA-256, bàn giao ZIP và hướng dẫn cập nhật.

Kết quả cuối: **218/218 test**, 0 lỗi/0 bỏ qua; check cú pháp và whitespace đạt. ZIP **70.052 bytes**, đúng 15 entry và từng byte khớp source. Bằng chứng chi tiết và SHA-256 trong [QA.md](../../QA.md). Không thay đổi runtime sau khi xác minh ZIP.

## Giới hạn

Không commit/push hoặc gọi API production. Không cài thư viện hay dựng server. Nếu không có môi trường Chromium/Playwright phù hợp, ghi rõ chưa kiểm chứng trực tiếp Chrome. Các quyết định sản phẩm đã được người dùng chọn; không hỏi lại.
