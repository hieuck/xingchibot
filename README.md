# XingchiBot

Tiện ích Chrome Manifest V3 để quản lý phiên XingchiAPI của nhiều tài khoản, theo dõi trạng thái từng tài khoản và tự kiểm tra/điểm danh theo lượt.

## Cài đặt trong Chrome

1. Giải nén `dist/XingchiBot-0.1.0.zip` vào thư mục riêng, hoặc mở thư mục gốc của dự án trong môi trường tin cậy.
2. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** và chọn thư mục có `manifest.json`.
3. Ghim biểu tượng XingchiBot để mở popup.
4. Chọn **Thêm tài khoản**. Tiện ích mở trang `xingchiapi.com/login`; bạn đăng nhập và hoàn tất CAPTCHA ngay trên trang đó.
5. Quay lại popup, chọn **Xác minh đăng nhập**, kiểm tra ID/email trả về rồi đặt tên gợi nhớ và xác nhận.
6. Lặp lại các bước cho từng tài khoản. Bật công tắc riêng từng tài khoản để cho phép tự điểm danh; sau đó có thể dùng **Bắt đầu tất cả** hoặc **Kiểm tra & điểm danh**.

Đăng nhập XingchiAPI dùng chung cookie/localStorage giữa các tab trong cùng hồ sơ Chrome. Khi thêm tài khoản, đăng nhập website bằng tài khoản cần thêm rồi xác nhận ID đó trong popup; tiện ích giữ token truy cập riêng theo ID đã xác minh. Đây là nhiều tài khoản trong một extension, không phải cách ly nhiều hồ sơ Chrome.

## Phiên và chạy nền

- Mật khẩu không được đọc hay lưu. Token chỉ nằm trong `chrome.storage.session` của extension và không được ghi ra đĩa hoặc hiển thị trong giao diện.
- ID, tên gợi nhớ và lựa chọn bật/tắt được lưu cục bộ. Gỡ tài khoản xóa token phiên của tài khoản đó.
- Đóng tab XingchiAPI không làm dừng kiểm tra tự động. Chrome và extension phải đang chạy để alarm mỗi 60 phút hoạt động.
- Đóng Chrome, tải lại/cập nhật/vô hiệu hóa extension sẽ mất token phiên. Danh sách tài khoản còn lại ở trạng thái cần đăng nhập; xác minh lại từng ID để nạp phiên mới. Mở lại Chrome không tự gửi điểm danh cho đến khi có phiên.
- Tiện ích chỉ giữ access token, không giữ refresh token và không tự gia hạn phiên. Khi token hết hạn theo website, tài khoản báo Hết phiên và cần kết nối lại, kể cả khi Chrome vẫn mở.
- Mốc reset riêng của điểm danh chưa được xác minh. Mỗi lần chạy đọc trạng thái từ server trước; không bảo đảm thực hiện đúng một phút cụ thể.
- Nút Dừng ngăn các tài khoản/bước chưa gửi và hủy request đang chờ khi có thể. Nếu POST đã tới server nhưng bị hủy/mất phản hồi, làm mới để xác nhận trạng thái trước lần thử sau.

## Bản đầu có gì

- Trạng thái đăng nhập/ID/điểm danh riêng từng tài khoản.
- Số dư, chi phí hôm nay, quota hoàn, số dư riêng, vé quay và hộp quà khi API trả các trường đó.
- Các số dư/quota/chi phí giữ đơn vị số liệu do website trả và cách hiển thị `$` của trang; chưa xác minh tỷ giá hay giá trị tiền nạp, không quy đổi sang VNĐ.
- Bật/tắt tự điểm danh cho từng tài khoản, làm mới, kiểm tra/điểm danh riêng, chạy lần lượt mọi tài khoản đã bật và dừng.
- Lượt quay và hộp chỉ đọc; tiện ích không quay, mở hộp, nạp tiền, đổi mã, tạo/xóa API key, chuyển quota hoặc sửa hồ sơ.

## Kiểm tra, đóng gói

Cần Node.js 20+. Không cần cài dependency.

```powershell
npm test
npm run check
npm run package
```

`npm test` chạy mô phỏng với nhiều ID tổng hợp, không gọi API production. `npm run package` trên Windows tạo ZIP ở `dist/XingchiBot-0.1.0.zip` và xác minh danh sách file trong archive. Cài tiện ích thủ công theo các bước trên; chưa tự cài hoặc kiểm tra tài khoản live bằng dự án này.

ZIP có sáu tệp chạy tiện ích và README này để cài ngoại tuyến; không kèm dữ liệu tài khoản, nghiên cứu hoặc công cụ phát triển. Trong thư mục mã nguồn, thiết kế ở `docs/DESIGN.md`, kế hoạch ở `docs/PLAN.md` và kết quả QA ở `docs/QA.md`.
