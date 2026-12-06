# XingchiBot 0.3.0

## Phạm vi

Ba phần: nhật ký kết quả lưu bền, bảng tổng hợp nhiều tài khoản trong tab riêng, badge và cảnh báo desktop tùy chọn. Không đổi luồng đăng nhập, không nhận mật khẩu, không thêm endpoint hay tác vụ chi tiêu. Popup tiếp tục là nơi thêm/xác nhận và cấu hình từng tài khoản.

## Hợp đồng UI/worker

- Chỉ đúng `popup.html` và `dashboard.html` của extension được gửi lệnh. Website, content script và tài nguyên extension khác vẫn bị từ chối.
- `state:get` và `state:changed` trả state cũ cùng các trường mới:
  - `history`: mới nhất trước, tối đa 1.000 bản ghi trong 30 ngày. Mỗi bản ghi gồm `id`, `at` (ISO), `accountId` (ID hoặc null cho hàng đợi), `action`, `outcome`, `source`, `count` (số nguyên hoặc null), `errorCode` (mã cố định hoặc null). Không lưu nhãn/email/token/raw response.
  - `usageCheckedAt` trên từng tài khoản: timestamp ISO của lần GET usage thành công, không dùng `lastCheckedAt` chung để suy luận ngày chi phí. GET usage lỗi xóa độ mới; snapshot cũ không có timestamp thì hiển thị thiếu cho đến khi làm mới.
  - `alerts`: tối đa một cảnh báo ưu tiên mỗi tài khoản, gồm `accountId`, `code`. Mã gồm `NEEDS_LOGIN`, `LOGIN_EXPIRED`, `IDENTITY_MISMATCH`, `SPIN_UNCERTAIN`, `CHECKIN_UNCERTAIN`, các mã lỗi worker đã có, `LOW_BALANCE`.
  - `alertSettings`: `{desktop:false,lowBalance:null,quietStart:22,quietEnd:7}`. Ngưỡng số dư dùng đơn vị `profile.balance` từ nguồn, không quy đổi tiền. null = tắt; quietStart == quietEnd = không có giờ yên lặng. Giờ theo máy.
- `dashboard:open`: mở tab dashboard. `accounts:refresh`: chỉ GET, làm mới lần lượt tất cả tài khoản; không đánh thức POST tự động. Khóa/spacing hiện có vẫn áp dụng, `queue:stop` dừng phần chưa gửi.
- `history:clear`: xóa nhật ký, không đổi intent hay trạng thái tự động.
- `spin:resume`: chỉ tiếp tục phục hồi spin, không chạy checkin dù tùy chọn checkin riêng vẫn bật. Prize trong phản hồi POST hoặc mức dùng theo tuần không đủ để cho phép POST tiếp khi giới hạn vé/ngày còn là snapshot cũ. Phải xác minh allowance sau draw bằng trạng thái GET đã tiến; nếu trạng thái còn cũ hoặc không đủ trường cần thiết, giữ intent qua khởi động lại và yêu cầu xác minh thủ công, tuyệt đối không suy đoán một vé mới còn dùng được.
- `alerts:configure {desktop,lowBalance,quietStart,quietEnd}`: lưu cài đặt sau validate. Desktop chỉ được bật khi đã cấp optional permission `notifications` từ thao tác trực tiếp trên UI; bỏ chọn không thu hồi quyền nhưng ngừng gửi.
- `account:refresh`, `queue:start`, `queue:stop` giữ hợp đồng cũ. Dashboard chỉ gửi lệnh khi người dùng chủ động, không wake automation khi mở/focus. Việc xem/lọc/sắp xếp không tạo request API.

## Hiển thị

- Bảng tìm kiếm theo nhãn/ID/email, lọc tất cả/cần chú ý/hết phiên/chưa điểm danh/còn vé, sắp xếp tên/số dư/chi phí/lần cập nhật.
- Tổng hợp số tài khoản, số cần chú ý, tổng số dư cơ bản và chi phí hôm nay với số tài khoản có dữ liệu. Không cộng quota riêng/hoàn vào số dư. Dữ liệu thiếu là —, không phải 0; thời gian và ngày dữ liệu phải hiện rõ.
- Nhật ký lọc theo tài khoản/kết quả, có xác nhận trước khi xóa; lỗi không được hiển thị raw. Chuỗi nguồn render bằng textContent, không HTML.
- Badge đếm tài khoản cần xử lý, không đếm nhiều lần một tài khoản. Desktop opt-in, gộp/chống lặp và giữ giờ yên lặng; không chứa email/token/nhãn người dùng. Chrome phải đang chạy.

## Lưu trữ và an toàn

Nhật ký/cài đặt/dấu chống spam nằm trong `chrome.storage.local` được bảo vệ cùng metadata. Gỡ tài khoản xóa nhật ký/dấu liên quan. Giới hạn 30 ngày và 1.000 bản ghi được áp dụng cả khi đọc/khởi động và ghi; dữ liệu khôi phục chỉ nhận trường enum/ID/timestamp hợp lệ. Mở dashboard hoặc xóa nhật ký không được xóa dấu chống gửi lặp checkin/spin. Không suy luận timeout thành thất bại chắc chắn; nếu còn intent phải hiển thị kết quả chưa rõ. Nhật ký là các kết quả worker đã ghi nhận, không thay thế lịch sử giao dịch ở nguồn.

## Kiểm chứng release

Regression bao gồm toàn bộ 0.2, journal qua browser restart/giới hạn/sanitization/concurrency/xóa, badge/cảnh báo mặc định tắt/permission/dedupe/quiet hours, trusted sender, dashboard DOM/search/filter/sort/không HTML injection/không đọc kho token và refresh-all chỉ GET.

Đã chạy kiểm thử Node và nạp extension 0.3.0 thật trong Chromium 153 với profile riêng, API tổng hợp tại worker.fetch; kết quả và giới hạn được ghi trong `QA.md`. Script tái chạy: `tools/browser-smoke.py --browser <chromium.exe> --output <evidence-dir>` (cần Python Playwright; `--playwright-path <dir>` nếu cài vào scratch). Script không dùng profile thật, chặn hostname production và không kiểm chứng mạng/API thật.

Package dùng chung allowlist với kiểm tra release, phải chứa `insights.js`, mọi tài nguyên dashboard và PNG 128px cho thông báo. Sau freeze phải so từng byte ZIP với source và ghi SHA-256. Checkin/spin production và thông báo desktop thực tế được ghi riêng là chưa chạy khi không có chứng cứ.
