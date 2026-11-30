# XingchiBot — biên bản kiểm tra

MausBot kiểm tra ngày 27/11/2026 từ các tệp hiện có tại `E:\GitHub\xingchibot`.
Thư mục không phải Git repository, nên chưa có SHA commit. Mã SHA-256 của gói
bên dưới xác định chính xác bản được đối chiếu trong biên bản này.

## Kiểm tra trên máy

- `npm test`: **PASS** — 37 bài đạt, 0 bài lỗi, mã thoát 0.
- `npm run check`: **PASS** — manifest MV3, quyền truy cập, phạm vi website,
  khai báo content script và cú pháp JavaScript hợp lệ, mã thoát 0.
- `npm run package`: **PASS** — tạo ZIP và kiểm tra đủ bảy mục: sáu tệp chạy
  tiện ích cùng README, mã thoát 0.
- Gói: `dist/XingchiBot-0.1.0.zip`, SHA-256
  `181b677ff91ce6728a94d17a084251de272376f15c8afacfed25ae6b6fe74972`.
- Đã so sánh từng byte giữa các mục trong ZIP và các tệp nguồn được đóng gói.

Các bài test dùng ID và thông tin phiên giả lập, không gọi XingchiAPI thật.
Phạm vi gồm tách dữ liệu tài khoản, thứ tự hàng đợi, nhãn trùng, danh tính
thay đổi, hết phiên, dừng thao tác, không gửi lại ngay khi kết quả POST chưa
rõ, lọc dữ liệu đưa ra giao diện và ngăn thông tin phiên xuất hiện trong
dữ liệu công khai của tiện ích.

## Trạng thái kiểm tra thực tế

- Cài vào Chrome: **NOT RUN — chưa chạy**.
- Điểm danh bằng tài khoản thật: **NOT RUN — chưa chạy**; tài khoản được khảo
  sát trước đó đã nhận điểm danh trong ngày.
- Chạy hàng đợi với hai tài khoản thật: **NOT RUN — chưa chạy**.
- Kết luận QA độc lập của Rigel: **chưa nhận được**.

Bản này đã được kiểm tra mô phỏng và đóng gói trên máy. Khả năng chạy nhiều
tài khoản trên website thật còn chưa được xác minh. Không dùng các bài test
mô phỏng để kết luận toàn bộ luồng thực tế đã đạt.

## Kiểm thử trực tiếp bổ sung — 28/11/2026

- Đã đọc Dashboard đang đăng nhập trên `xingchiapi.com` trong Cent Browser.
- Website xác nhận `Claimed today`, nút `Claimed today` bị khóa; thông báo hiển thị `Checked in — 300 quota added`. Dashboard ghi 8 lần điểm danh, tổng 2.400 quota.
- Kiểm tra này xác nhận trạng thái đọc live của website. Không gửi POST điểm danh vì tài khoản đã nhận hôm nay; không thể coi thông báo này là kết quả do XingchiBot tạo.
- Chưa hoàn tất kiểm thử popup extension: tab `chrome://extensions` là trang nội bộ và giao diện điều khiển hiện tại không cho phép claim tab đó; cửa sổ Cent Browser cũng không thể điều khiển qua target native đã cung cấp. Vì vậy chưa xác nhận extension được nạp, chưa chạy Làm mới trong popup và chưa đối chiếu số liệu extension với Dashboard.
- Kết luận live: website session **PASS (read-only status)**; extension UI/API **NOT RUN**; thao tác claim thật **NOT RUN**.

## Kiểm tra cài đặt sau khi được chủ tài khoản cho phép — 28/11/2026

- Người dùng đã đồng ý nạp source từ `E:\GitHub\xingchibot` vào Cent Browser để kiểm thử, với giới hạn không gửi điểm danh mới nếu đã nhận trong ngày.
- Chưa cài được qua phiên điều khiển: CUA liệt kê cửa sổ Dashboard của Cent Browser nhưng từ chối gắn điều khiển do không khớp chủ sở hữu cửa sổ; phiên Chrome DevTools riêng chỉ có `about:blank`. Không có bằng chứng extension được nạp hoặc popup được mở.
- Trạng thái extension live vẫn **NOT RUN**. Gói source đã kiểm tra vẫn sẵn sàng tại `dist/XingchiBot-0.1.0.zip`; việc xác minh luồng account-add cần tiếp tục khi có quyền điều khiển giao diện trình duyệt.
