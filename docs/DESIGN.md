# Thiết kế XingchiBot 0.1

Ngày 27/11/2026. Phạm vi bản đầu được chọn trong công việc Hiếu đã giao: nhiều tài khoản, tự điểm danh bật/tắt và bảng quota/chi phí/lượt quay/hộp. Tham chiếu khảo sát live: `../LIVE-RECON-2026-11-27.md`.

## Kết quả cần đạt

- Một popup quản lý nhiều tài khoản có ID xác minh từ server; nhãn không thay thế danh tính.
- Thêm tài khoản qua trang đăng nhập chính chủ, kiểm tra danh tính rồi người dùng xác nhận trong popup. Không nhận mật khẩu trong extension.
- Mỗi tài khoản có trạng thái phiên, lần kiểm tra, cờ tự động mặc định tắt, trạng thái điểm danh và số liệu riêng.
- Kiểm tra chỉ đọc riêng từng tài khoản; thao tác kiểm tra/điểm danh thủ công; chạy lần lượt các tài khoản đã bật; dừng phần chưa gửi.
- Bỏ qua tài khoản hết phiên/lỗi và tiếp tục tài khoản khác; không gửi tác vụ cho sai ID khi người dùng đổi tài khoản website.
- Lượt quay/hộp chỉ đọc. Không thực hiện nạp tiền, đổi mã, sửa key, chuyển quota hoàn hoặc sửa hồ sơ.

## Kiến trúc và lựa chọn

JavaScript thuần, Chrome Manifest V3, không dependency runtime. Popup gọi worker bằng message có kiểu cố định; content script chỉ trả phiên trang khi worker yêu cầu trong luồng thêm tài khoản mà người dùng khởi tạo. Worker kiểm tra ID qua `/user/profile` trước khi ghép phiên vào tài khoản. Chỉ worker dùng token Bearer trực tiếp cho những endpoint cho phép.

Lưu token trong kho riêng của extension (`xingchi.token.*` trong `chrome.storage.local`) ở TRUSTED_CONTEXTS, không đồng bộ và không có trong metadata/snapshot/broadcast/log; bản cũ có token trong `chrome.storage.session` được migrate một lần khi khởi động. Metadata, ID, nhãn và cờ bật/tắt được giữ trên máy; token cũng được giữ bền nên đóng/mở Chrome không phải thêm lại tài khoản. Xóa tài khoản xóa token. Đánh đổi đã chấp nhận: token là bearer credential nằm tại đĩa, đúng nhóm với phiên website mà trang đã lưu trong `localStorage`; extension không có refresh token và không tự gia hạn phiên.

Hai tab cùng hồ sơ Chrome chia sẻ localStorage/cookie. Thêm tài khoản khác làm đổi phiên website trong các tab đó; extension dùng bản phiên riêng theo ID để thao tác từng tài khoản sau khi xác minh. Không gọi việc mở hai tab là cách ly tài khoản. Đăng xuất website có thể thu hồi phiên cũ; khi đó extension báo cần đăng nhập lại.

Các lựa chọn đã xét: đọc/click DOM bằng phiên hiện hành không đáp ứng nhiều tài khoản đồng thời; nhiều hồ sơ Chrome là nhiều bản độc lập; lưu phiên bền vững tăng rủi ro. Bản đầu chọn kho phiên trong bộ nhớ và chấp nhận đăng nhập lại sau khi đóng Chrome, nhưng điều đó khiến release không dùng được với vòng đời hàng ngày và trang web đã lưu cùng token trong `localStorage` của chính nó. Bản này chọn lưu bền trong kho riêng của extension, có access level trusted contexts và không lộ ra UI; rủi ro tại đĩa được chấp nhận có kiểm soát và ghi rõ trong README.

## Hợp đồng API dựa trên assets live

**API quản lý là `https://xingchiapi.com/api/v1`**. Bundle chính đặt client base `/api/v1`; `api_base_url=https://api.xingchiapi.com` trong cấu hình là gateway dành cho model, không phải gốc API quản lý. Request tự thêm Bearer, `credentials: omit`, không phụ thuộc cookie tài khoản đang mở.

| Tác vụ | Method và đường dẫn | Nguồn live |
| --- | --- | --- |
| Xác minh ID/số dư | GET `/user/profile` | `AppLayout.vue_vue_type_script_setup_true_lang-BEm1ufRt.js` |
| Trạng thái điểm danh | GET `/user/checkin` | AppLayout, hàm `wn` |
| Điểm danh | POST `/user/checkin` | AppLayout, hàm `Cn`; Dashboard kiểm tra `enabled`, `claimed_today`, `CHECKIN_ALREADY_CLAIMED` |
| Quota riêng | GET `/user/dedicated-balance` | AppLayout, hàm `bt` |
| Hoàn quota theo chi tiêu | GET `/user/welfare` | `welfare-BpAMRxVc.js` |
| Chi phí hôm nay | GET `/usage/stats?period=today` | `usage-BvbdYXhv.js` |
| Lượt quay/hộp | GET `/lottery`, GET `/lottery/blind-box` | `lottery-D9l07TD3.js` |

Response server có envelope `{code:0,data:...}`. Chỉ giữ trường cần hiển thị, không chuyển dữ liệu hồ sơ/phiên/keys nguyên vẹn ra popup. Không gọi `/keys`.

Các GET gửi múi giờ trình duyệt trong `timezone` như client live và `X-User-UI-Request: 1`. Đường dẫn `period=today` nghĩa theo múi giờ đã gửi. `X-User-UI-Request` là nhãn đo `Server-Timing`, không phải ủy quyền. POST điểm danh gửi JSON content type và body rỗng như client live.

## Nhịp và chống lặp

Tự động mỗi 24 giờ khi Chrome đang chạy, chỉ tài khoản đã bật và có phiên. Lượt tự động đầu tiên sau 24 giờ kể từ khi tạo lịch; có thể chạy thủ công ngay. Khi khởi tạo/cập nhật, xóa alarm 60 phút cũ và giữ nguyên thời hạn alarm hằng ngày nếu đã có. Chạy từng tài khoản, nghỉ tối thiểu 2 giây giữa tài khoản, khóa một tác vụ mỗi ID và một hàng đợi chung. Kiểm tra trạng thái server trước mọi lần claim; đã nhận thì không POST. Mất kết quả POST phải kiểm tra GET lại trước khi cho phép thử tiếp. Không tự thử lại POST ngay khi timeout, 429 hoặc lỗi không rõ. Dừng được khi hàng đợi hoặc tác vụ tài khoản đơn lẻ đang chạy và ngăn các bước chưa gửi. Lệnh dừng có thể hủy request đang bay; nếu server đã nhận POST mà kết quả bị mất, trạng thái sẽ được GET kiểm tra lại trước lần chạy tiếp theo.

Giờ reset riêng của điểm danh chưa được kiểm chứng. Bản đầu không hardcode thời điểm reset từ giờ Bắc Kinh của rebate/lottery; GET trạng thái quyết định đã nhận hay chưa. Không tuyên bố nhận đúng phút reset.

## Nghiệm thu

Mô phỏng ít nhất hai ID và chứng minh token/response/state không lẫn nhau; sai ID không POST; claimed bỏ qua; lỗi 401 tiếp tục tài khoản còn lại; chồng run không claim lặp; tắt/xóa/dừng ngăn phần chưa gửi; không có token ở snapshot/local. Kiểm tra cú pháp/manifest và contract popup-worker. Rigel review revision/hash cuối. Cài Chrome, đăng nhập hai tài khoản thật và claim thành công phải báo riêng với chứng cứ thực; hiện chỉ có một tài khoản đã được MausBot quan sát.

## Phiên bản cập nhật

Reset theo timezone, spin vé sự kiện, nhập token thủ công, hàng đợi và giới hạn chống gửi lặp nằm trong [`UPDATE-0.2.0.md`](UPDATE-0.2.0.md). Bản hiện tại **0.3.0** bổ sung dashboard tổng hợp, nhật ký và cảnh báo tùy chọn; hợp đồng và giới hạn ở [`UPDATE-0.3.0.md`](UPDATE-0.3.0.md). Các mô tả trong thiết kế 0.1 phía trên giữ nguyên làm lịch sử, không còn mô tả hành vi bản hiện tại.
