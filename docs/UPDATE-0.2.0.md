# XingchiBot 0.2.0 — thiết kế và kế hoạch cập nhật

Ngày 30/11/2026. Mục tiêu theo yêu cầu: điểm danh theo ngày reset/múi giờ nguồn, spin vé có sẵn theo sự kiện, bật/tắt riêng từng tài khoản, chống lặp, thêm thủ công, tự chuyển tài khoản khi hết việc và đóng gói.

## Thiết kế

Giữ JavaScript thuần, MV3, không dependency runtime; mở rộng worker/hàng đợi hiện có. Alarm một lần theo deadline server (`next_reset_at` có offset) hoặc 00:00 múi giờ được chọn, cộng 30 giây để tránh sát reset. Mặc định nguồn Shanghai (UTC+8); đây là dự phòng có thể chỉnh, không khẳng định nguồn đã xác minh reset điểm danh. Ưu tiên trạng thái GET server trước mỗi thao tác. Không dùng khoảng 24 giờ từ lúc bật. Dữ liệu usage vẫn dùng múi giờ thiết bị như client gốc.

Các cách đã xét: timer 24 giờ trôi khỏi ngày nguồn; thăm dò định kỳ tạo request thừa; chọn alarm reset kết hợp các sự kiện popup, startup, điều hướng nguồn, hoàn tất request nguồn và thay đổi cấu hình. Mỗi tài khoản có điểm danh/spin bật riêng; tài khoản mới mặc định tắt. Các sự kiện trùng gộp trong 30 giây. Worker chỉ khởi tạo không tự phát lại giao dịch; sự kiện startup/popup/reset mới đánh thức tác vụ.

Hàng đợi tuần tự: xác minh ID → điểm danh nếu bật và đến hạn → GET lottery, quay từng vé nếu spin bật → chuyển tài khoản kế tiếp. Bỏ qua phần đã xong/hết vé/đạt giới hạn/hết phiên/lỗi riêng tài khoản. Giữ khóa toàn cục, kiểm tra revision và stop trước POST, nghỉ 2 giây giữa tài khoản. Mỗi sự kiện giới hạn tối đa 20 spin để một tài khoản không giữ hàng đợi vô hạn.

Mỗi spin ghi intent bền vững trước POST. Sau POST đọc lại trạng thái; xác nhận bằng `used_tickets` tăng cùng `reset_at`, hoặc trong cùng ngày nguồn bằng `draws_today + 1` và `available_tickets - 1`; phản hồi prize của POST cũng là bằng chứng hoàn tất. Không dựa vào `remaining_today`, vì API UI không dùng trường này làm điều kiện và sentinel của unlimited chưa biết. Kết quả không rõ giữ intent qua worker/browser restart, không tự gửi lại; người dùng xem lịch sử rồi chọn Tiếp tục spin. Điểm danh cũng giữ intent tới khi xác nhận đã nhận hoặc qua ngày nguồn, tránh tự POST lại sau mất phản hồi. Không mua vé, tiêu tiền, mở hộp hoặc gọi các endpoint ngoài allowlist.

Thêm thủ công: `account:manual {token}` chỉ từ popup của extension; kiểm tra định dạng, GET profile, tạo candidate; xác nhận lại ID qua cùng `account:confirm`. Token input được xóa sau submit; token chỉ lưu trong storage.session có TRUSTED_CONTEXTS. ID, nhãn, lựa chọn và intent không chứa credential lưu local. Kết nối lại không làm mất lựa chọn hoặc intent chưa rõ.

## Kế hoạch thực thi

Tech stack: Chrome MV3, JavaScript, Node >=20, node:test, PowerShell ZIP. Không tạo commit/publish trong phạm vi này; giữ các thay đổi dở có sẵn.

### 1. Worker và kiểm thử hành vi

- [x] Chạy bộ test hiện có, ghi nhận các lỗi trước triển khai.
- [x] Bổ sung test manual add: thiếu/invalid token, xác minh/confirm lại ID, không lộ secret, reconnect không mất tùy chọn.
- [x] Bổ sung test queue rotation và cạnh tranh: tài khoản claimed/no tickets/expired/error, tắt/gỡ/stop trong request, không POST kép khi sự kiện trùng.
- [x] Thực hiện các handler, lịch alarm một lần, intent và kiểm tra bộ đếm; chạy test tới xanh.
- [x] Kiểm tra mất phản hồi/worker recovery, dữ liệu sai kiểu, timestamp reset đã qua và cooldown.

### 2. Popup và sự kiện nguồn

- [x] Giữ UI spin/reset đang có; thêm form token thủ công và kiểm thử sự kiện thật qua DOM giả lập.
- [x] Đăng ký webRequest chỉ đọc metadata của request nguồn có initiator/trang/status/path hợp lệ; không đọc token hoặc body.
- [x] Cập nhật manifest/check quyền webRequest đúng phạm vi nguồn, tiếp tục giữ kho session được bảo vệ bắt buộc.
- [x] Kiểm tra contract popup-worker, trạng thái/progress/khôi phục spin rõ ràng.

### 3. Kiểm tra và giao bản

- [x] Chạy `npm test` (83/83), `npm run check`, `git diff --check`; review độc lập toàn diff cuối không thấy lỗi có thể tái hiện.
- [x] Cập nhật README/design/QA và version 0.2.0; script package lấy version từ manifest và kiểm tra cùng package.json.
- [x] Chạy `npm run package`; xác minh từng byte nội dung ZIP khớp source và băm SHA-256.
- [x] Giao ZIP với hướng dẫn nâng cấp và giới hạn QA; không suy luận test giả lập là claim/spin production thành công.

## Điểm review bắt buộc

1. Missing timezone/tùy chọn tài khoản mới không được sinh alarm NaN.
2. Sự kiện do request extension phát ra không được đánh thức vòng lặp vô hạn.
3. Abort hoặc đổi revision sau khi POST tới server vẫn phải giữ intent chưa rõ.
4. Bộ đếm thiếu, dạng chuỗi, âm hoặc không tiến không cho phép spin tiếp.
5. Alarm trễ khi máy ngủ/startup phải bắt kịp lịch; tắt tất cả phải xóa alarm.

### Điều chỉnh trước release: phiên không bị xoá khi đóng Chrome

Khi kiểm tra lại với người dùng, phát hiện token chỉ nằm trong `chrome.storage.session`, nên Chrome xóa token khi thoát và buộc thêm lại tài khoản mỗi lần khởi động. Bản này lưu token trong `xingchi.token.*` của `chrome.storage.local` (TRUSTED_CONTEXTS), migrate một lần từ session của bản cũ, ưu tiên bản bền hơn và vẫn không đưa token vào metadata/snapshot/broadcast/log. Gỡ tài khoản, 401 và đổi danh tính vẫn xóa token. Hệ quả cần ghi nhận: token là bearer credential lưu tại đĩa trong profile Chrome, cùng nhóm với phiên website đã lưu trong `localStorage`; không có refresh token và không tự gia hạn. Test: 84/84 pass, gồm bài migration và bài khởi động lại giữ phiên.
