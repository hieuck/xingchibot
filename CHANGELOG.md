# Changelog

Lịch sử thay đổi hướng người dùng của XingchiBot. [Hướng dẫn sử dụng](README.md) · [Báo lỗ hổng](SECURITY.md) · [Dữ liệu và riêng tư](docs/PRIVACY.md) · [Quy trình release](docs/RELEASING.md).

Các mục cũ được tổng hợp từ [biên bản QA](docs/QA.md) và lịch sử Git, không phải mọi phiên bản đều có tag hoặc GitHub Release. Ngày chỉ ghi khi có bằng chứng; lịch sử dưới đây không chứng minh một bản đã đạt toàn bộ [quy chuẩn release mới](docs/superpowers/specs/2026-12-12-release-policy-design.md).

## Chưa phát hành

- Bổ sung tài liệu security/privacy, thủ tục release và mẫu bằng chứng theo candidate; không thay hành vi extension.
- Bổ sung lịch sử thay đổi và quy chuẩn phát hành cho các nhiệm vụ release tiếp theo.
- Các tài liệu bổ sung nằm trên nhánh chính, chưa được đóng vào ZIP v0.5.15 đã công bố.

## 0.5.15 — 12/12/2026 — GitHub Release công khai

[Release và gói tải](https://github.com/hieuck/xingchibot/releases/tag/v0.5.15) · [Source của tag](https://github.com/hieuck/xingchibot/tree/v0.5.15).

### Sửa lỗi

- Sau nạp extension mới, Chuyển tài khoản 1 rồi Chuyển tài khoản 2 dùng lại đúng một tab bot khi tab vừa tạo còn đang tải và chưa có URL đã commit.
- Chỉ nhận tab đang tải đúng nguồn trong giai đoạn claim; kiểm lại origin và dấu sở hữu trước khi ghi phiên. Tab người dùng tự mở được giữ nguyên.

### Cập nhật và giới hạn

- Ghi đè thư mục đã nạp rồi Tải lại extension để giữ dữ liệu. Tab dư cũ chưa được đánh dấu có thể cần đóng thủ công một lần.
- Bằng chứng gồm regression và MV3 thật trên Edge với dữ liệu tổng hợp; chưa đủ Chrome Stable, vòng đời popup toolbar, live website hoặc diễn tập nâng cấp/khôi phục theo chuẩn mới. Chi tiết tại [QA](docs/QA.md).
- Bản công bố có ngoại lệ theo quyết định lúc đó; không suy từ số test hoặc audit thành chứng nhận bảo mật.

## Lịch sử trước GitHub Release đầu tiên

Các mục sau ghi lại thay đổi có trong Git hoặc biên bản đóng gói. Không gán cho chúng URL release/tag công khai chưa tồn tại. Các hành vi lịch sử có thể đã được bản sau thay thế; hướng dẫn dùng hiện tại nằm trong [README](README.md).

### 0.5.14 — 12/12/2026

- Giữ bằng chứng tab bot qua tải lại/cập nhật extension bằng ID và nonce; kiểm marker trước thay phiên, không tự nhận tab chỉ vì cùng URL.
- Chặn các race tải tab, nhận ownership muộn và nonce rỗng. Bản này còn lỗi tab mới chưa có URL, được sửa ở 0.5.15.

### 0.5.13 — 12/12/2026

- Mở hai nút popup Làm mới và Kiểm tra & điểm danh khi chỉ đang đọc số dư nền; giữ khóa chống thao tác trùng, Stop và điều kiện phiên/opt-in.

### 0.5.12 — 12/12/2026

- Dùng chung một tab bot cho thêm tài khoản, đăng ký nhanh, đăng nhập lại và chuyển tài khoản; giữ tab sau khi xong, giữ nguyên tab người dùng tự mở.
- Hủy helper cũ trước khi thay phiên, kiểm nonce/ACK và chống submit lặp. Việc mất dấu qua reload và URL ban đầu tiếp tục được sửa ở 0.5.14/0.5.15.

### 0.5.11 — 11/12/2026

- Đọc API key có sẵn theo từng tài khoản trong popup, dashboard và khung quản lý; có Hiện, Ẩn và Sao chép, phân trang và che sau thời hạn hiển thị.
- Chỉ trả key cho khung yêu cầu, lọc credential khỏi metadata; không lưu API key vào kho local/session hoặc nhật ký. Ẩn không xóa clipboard.

### 0.5.10 — 11/12/2026

- Bắt đầu hàng đợi kiểm tra lại vé cho tài khoản bật spin; giữ tín hiệu vé tới khi đọc số dư hoặc dọn alarm đang chạy.
- Dừng vô hiệu hóa cả lượt đánh thức đang chờ để không phát thêm thao tác sau hủy.

### 0.5.9 — 11/12/2026

- Cho phép Bắt đầu tất cả/Bắt đầu hàng đợi khi chỉ đang đọc số dư; lệnh nối vào hàng đợi hiện có và bấm lặp không tạo hàng đợi thứ hai.

### 0.5.8 — 11/12/2026

- Cập nhật số dư theo kết quả thao tác bot và sự kiện website phù hợp, không thêm timer thăm dò số dư của extension.
- Giữ sự kiện đến muộn, đúng danh tính và dấu chống gửi lại; không dùng vòng kiểm đơn thanh toán pending làm trigger số dư.

### 0.5.7 — 11/12/2026

- Giữ số dư chính gần nhất theo ID qua reload và browser restart, không gọi API chỉ để khôi phục hoặc đổi mốc kiểm tra thành giờ hiện tại.

### 0.5.6 — 11/12/2026

- Bỏ nhập access token thủ công; giới hạn nhận phiên vào luồng thêm/kết nối lại do người dùng khởi tạo, có xác nhận và hạn 10 phút.
- Chặn phiên tài khoản khác thay candidate; giữ cặp access/refresh, lựa chọn và dấu chống lặp khi kết nối lại.
- Làm rõ tài khoản mới mặc định bật điểm danh/spin và chạy sau xác nhận theo lựa chọn chủ repo.

### 0.5.5 — 11/12/2026

- Lưu và khôi phục mốc kiểm tra gần nhất, không dùng thời điểm mở popup/restart thay cho lần kiểm tra thành công.

### 0.5.4 — ngày đóng gói không ghi rõ

- Hiển thị phiên bản trong popup bằng manifest. Không suy ngày công bố từ thứ tự ghi trong QA.

### 0.5.3 — 11/12/2026

- Ghi nhớ tài khoản đã điểm danh/hết vé và bỏ qua đến reset hoặc sự kiện vé phù hợp; giữ checkpoint qua restart và bảo vệ intent chưa rõ.

### 0.5.2 — 09/12/2026

- Bổ sung điều khiển opt-in ngay trong dashboard và sửa đường mở quản lý từ dashboard. Phần quản lý giao diện tiếp tục thay đổi ở các bản sau.

### 0.5.1 — 09/12/2026

- Chuyển tài khoản cài đúng cặp access/refresh và kiểm danh tính sau gia hạn.
- Siết bước xác nhận trước thêm tài khoản và chỉ tự bấm login trên tab do extension mở.

### 0.5.0 — 08/12/2026

- Helper chờ người dùng hoàn thành CAPTCHA trước submit login; điều chỉnh giao diện popup/dashboard theo theme của trang nguồn.

### 0.4.0 — 07/12/2026

- Thêm đăng nhập lại khi phiên hết hạn, kiểm đúng ID trước kết nối lại; hỗ trợ giữ refresh token và đọc lại danh tính khi gia hạn.

### 0.3.2 — 06/12/2026, theo lịch sử Git

- Chuyển automation sang sự kiện; mở/focus/làm mới popup không tự đánh thức điểm danh hoặc spin.

### 0.3.1 — 06/12/2026, theo lịch sử Git

- Đăng ký nhanh dọn phiên website cũ và điều hướng cứng tới trang đăng ký trước bắt đầu.

### 0.3.0 — 05/12/2026, theo biên bản QA

- Thêm dashboard, nhật ký cục bộ, badge và cảnh báo desktop tùy chọn; các số liệu thiếu vẫn giữ trạng thái chưa biết.

### 0.2.0 — 30/11/2026

- Bổ sung reset theo múi giờ, sự kiện website, quản lý intent spin và khôi phục worker.
- Chuyển token đã xác nhận từ kho phiên sang kho cục bộ riêng để giữ phiên qua browser restart; không có lớp mã hóa riêng của ứng dụng.

### 0.1.1 — 30/11/2026

- Kiểm tra khả năng hỗ trợ API giới hạn truy cập storage và cho popup trong tab riêng dùng lệnh extension sau xác minh nguồn gửi.

### 0.1.0 — 27/11/2026, theo biên bản kiểm tra đầu

- Quản lý nhiều tài khoản, đọc trạng thái và automation cơ bản với xác minh danh tính, tuần tự hóa và bảo vệ credential trong payload UI.

## Cập nhật changelog

Mỗi thay đổi có ảnh hưởng người dùng được ghi ngắn vào mục chưa phát hành. Khi chốt candidate, chuyển đúng nội dung sang phiên bản/ngày đã xác minh; chỉ gắn link release sau khi nó tồn tại. Bản sửa security chỉ công bố mức chi tiết đã phối hợp an toàn theo [SECURITY](SECURITY.md). [QA](docs/QA.md) giữ bằng chứng thực thi; changelog không thay biên bản test.
