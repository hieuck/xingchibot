# XingchiBot

Tiện ích Chrome Manifest V3 để quản lý phiên XingchiAPI của nhiều tài khoản, tự điểm danh theo ngày reset và spin vé sự kiện sẵn có theo lượt.

## Cài đặt trong Chrome

1. Giải nén `dist/XingchiBot-0.5.2.zip` vào thư mục riêng, hoặc mở thư mục gốc của dự án trong môi trường tin cậy.
2. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** và chọn thư mục có `manifest.json`.
3. Ghim biểu tượng XingchiBot để mở popup.
4. Thêm tài khoản bằng **Thêm tài khoản**: đăng nhập tại trang Xingchi vừa mở, hoàn tất CAPTCHA (tiện ích tự bấm Đăng nhập sau khi captcha xong trên tab do tiện ích mở), rồi **Xác minh đăng nhập**; hoặc mở **Thêm bằng access token**, dán access token phiên (không nhập mật khẩu) để xác minh ID từ server.
5. Kiểm tra ID/email và xác nhận candidate trước khi thêm/kết nối lại. Lặp lại cho từng tài khoản.
6. Bật riêng **Tự điểm danh hằng ngày** và/hoặc **Tự spin khi có vé** cho từng tài khoản. Nút **Bắt đầu tất cả** chạy tuần tự; mỗi tài khoản làm hết phần đã bật rồi bot tự chuyển sang tài khoản tiếp theo.

**Cập nhật từ bản cũ:** giải nén bản mới ghi đè đúng thư mục extension đã nạp, mở `chrome://extensions`, bấm **Tải lại** cho XingchiBot. Không gỡ rồi cài lại vì thao tác gỡ sẽ xóa dữ liệu extension. Token đã xác minh được chuyển một lần từ kho phiên cũ sang kho lưu bền; nếu trình duyệt vừa khởi động mà trang web đã thu hồi phiên thì vẫn cần đăng nhập lại. Lựa chọn mỗi tài khoản được giữ lại.

Đăng nhập XingchiAPI dùng chung cookie/localStorage giữa các tab trong cùng hồ sơ Chrome. Khi thêm bằng trang login, việc đăng nhập sẽ đổi phiên website dùng chung giữa các tab. Nhiều tài khoản trong extension không phải cách ly nhiều hồ sơ Chrome.

## Phiên, reset và chạy nền

- Mật khẩu đăng ký chỉ được đọc trong bộ nhớ để điền form đăng ký rồi xóa ngay, không lưu ở đâu. Access token chỉ nằm trong kho riêng của extension (`xingchi.token.*` trong `chrome.storage.local`, có access level `TRUSTED_CONTEXTS` nên content script không đọc được), không có trong metadata, snapshot, broadcast hay log; form token thủ công được xóa ngay sau khi gửi.
- Token là bearer credential lưu tại đĩa trong profile Chrome (không đồng bộ qua tài khoản Google). Trang web cũng lưu phiên của mình trong `localStorage`; khi chuyển tài khoản, extension cài session (access + refresh) của tài khoản được chọn vào trang để đăng nhập lại — thao tác chủ đích khi người dùng bấm chuyển — ngoài ra không lộ token cho trang hay content script. Gỡ tài khoản hoặc xóa dữ liệu extension để tháo toàn bộ.
- ID, nhãn, lựa chọn bật/tắt và dấu intent chưa rõ được lưu cục bộ. Gỡ tài khoản xóa token và metadata của tài khoản đó.
- Điểm danh chạy theo ngày lịch của múi giờ nguồn. Mặc định 00:00 Asia/Shanghai (23:00 giờ Việt Nam); mỗi tài khoản có thể chọn Shanghai, Việt Nam hoặc UTC. Nếu trạng thái server trả `next_reset_at` có múi giờ thì dùng mốc đó; nếu không, dùng lựa chọn dự phòng. Alarm one-shot đặt trễ 30 giây sau mốc đổi ngày, không tính 24 giờ từ lúc bật.
- Spin chỉ POST `/lottery/draw` khi GET `/lottery` xác nhận trạm bật, vé là số nguyên dương và chưa chạm giới hạn ngày. `daily_limit: 0` được hiểu là không có giới hạn; mỗi sự kiện chạy tối đa 20 lượt mỗi tài khoản rồi chờ sự kiện sau.
- Hàng đợi xử lý từng tài khoản: điểm danh nếu bật, sau đó spin nếu bật, rồi chuyển tài khoản kế tiếp. Hết vé, đã điểm danh, hết phiên hoặc lỗi ở một tài khoản không chặn tài khoản sau.
- Tự đánh thức khi reset, startup, mở/focus popup, điều hướng website hoặc request trạng thái phù hợp từ Xingchi hoàn tất. Không thăm dò mỗi giờ; nếu sự kiện cấp vé ở ngoài website, lần tải trang/popup tiếp theo sẽ kiểm tra lại. Chrome và extension phải đang chạy.
- Trước mỗi POST, bot xác minh danh tính và trạng thái server. Nếu kết quả checkin hoặc spin chưa rõ, lưu dấu chống lặp, không tự gửi lại. Spin chưa rõ cần kiểm tra lịch sử trên Xingchi rồi mới bấm **Tiếp tục spin**. Dừng có thể hủy request đang bay; nếu server đã nhận thì vẫn giữ dấu intent cho đến khi xác minh.
- Token được lưu bền nên đóng/mở Chrome không làm mất phiên của extension; nếu trạm thu hồi phiên (401 hoặc đổi danh tính) extension tự xóa token và báo cần đăng nhập lại. Công tắc và dấu intent chưa rõ được giữ lại.
- Tiện ích giữ cả access và refresh token trong kho riêng (không lộ cho trang/content script) và tự gia hạn phiên khi gặp 401 để automation tiếp tục; refresh token không vào metadata, snapshot, broadcast hay log.

## Tính năng

- Nhiều tài khoản được xác minh bằng ID; thêm qua login Xingchi hoặc access token thủ công; kết nối lại cùng ID không tạo bản trùng.
- Trạng thái đăng nhập, điểm danh, số dư/quota/chi phí, vé spin và hộp quà theo tài khoản khi API trả trường tương ứng.
- Bật/tắt điểm danh và spin riêng từng tài khoản, chọn múi giờ reset, làm mới và chạy/dừng hàng đợi tuần tự.
- Spin vé sẵn có; mở hộp quà (blind-box) chỉ khi tài khoản được bật tùy chọn này (mặc định tắt), không mua vé, tiêu số dư, đổi mã, tạo/xóa API key, chuyển quota hoặc sửa hồ sơ.
- Các số dư/quota/chi phí giữ đơn vị website trả và cách hiển thị `$`; chưa xác minh tỷ giá hay giá trị tiền nạp, không quy đổi sang VNĐ.

## Bảng tổng hợp, nhật ký và cảnh báo

- Từ popup, bấm **Bảng tổng hợp · Nhật ký & cảnh báo** để mở tab riêng. Tìm theo nhãn/ID/email, lọc trạng thái hoặc sắp xếp tài khoản; **Quản lý tài khoản** đưa về trang popup để thêm/kết nối lại và đổi lựa chọn tự động.
- **Làm mới tất cả** chỉ đọc dữ liệu bằng GET, không điểm danh hay spin. **Bắt đầu hàng đợi** mới chạy theo lựa chọn từng tài khoản; **Dừng hàng đợi** ngăn các bước chưa gửi. Mở dashboard, tìm kiếm hoặc đổi bộ lọc không đánh thức tự động hóa.
- Số dư cơ bản không cộng lẫn quota riêng/hoàn. Chi phí hôm nay chỉ tính dữ liệu usage đã tải trong ngày theo giờ thiết bị; điểm danh hoặc spin hôm nay không làm chi phí hôm qua thành mới. Số liệu thiếu là **—**, không phải 0; đồng tiền khác nhau được giữ riêng, không quy đổi.
- Nhật ký lưu cục bộ tối đa **1.000 kết quả trong 30 ngày**, sống sót qua đóng/mở Chrome. Có lọc theo tài khoản/kết quả và xác nhận trước khi xóa. Đây là kết quả worker ghi nhận, không phải lịch sử giao dịch chính thức; xóa nhật ký không bỏ dấu chống gửi lặp. Gỡ tài khoản xóa nhật ký riêng của tài khoản đó.
- Badge đếm mỗi tài khoản cần chú ý một lần. Cảnh báo desktop **mặc định tắt**; trong tab tổng hợp, chọn ngưỡng số dư và giờ yên lặng rồi lưu. Chỉ khi bật desktop, Chrome mới hỏi quyền `notifications` tùy chọn. Từ chối quyền vẫn lưu được ngưỡng/giờ, nhưng không gửi desktop.
- Giờ yên lặng theo giờ máy; bắt đầu bằng kết thúc nghĩa là tắt khoảng yên lặng. Khi tắt tiếng, badge và nhật ký vẫn cập nhật. Thông báo được gộp/chống lặp, không chứa token/email/nhãn tài khoản; Chrome và extension phải đang chạy.

## Kiểm tra, đóng gói

Cần Node.js 20+. Không cần cài dependency.

```powershell
npm test
npm run check
npm run package
```

`npm test` chạy với ID và token tổng hợp, không gọi API production. `npm run package` trên Windows tạo `dist/XingchiBot-0.5.2.zip`, kiểm tra version khớp manifest/package, danh sách file và từng byte trong ZIP, rồi in SHA-256.

ZIP gồm các tệp runtime, dashboard, mô-đun nhật ký/cảnh báo, icon và README theo allowlist `tools/runtime-files.mjs`; không kèm dữ liệu tài khoản, test, nghiên cứu hoặc công cụ phát triển. Kết quả kiểm tra từng lớp được lưu trong `docs/QA.md`; hợp đồng 0.3.0 ở `docs/UPDATE-0.3.0.md`. Kiểm thử trình duyệt tổng hợp có thể chạy bằng `tools/browser-smoke.py` với Python Playwright và Chromium; nó dùng profile riêng, chặn hostname production và thay fetch của worker bằng fixture, không kiểm chứng API/tài khoản thật.
