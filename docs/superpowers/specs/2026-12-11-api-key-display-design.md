# Hiển thị API key an toàn — đề xuất 0.5.11

Trạng thái: triển khai theo yêu cầu trực tiếp hiển thị ẩn/hiện và bổ sung nút **Sao chép** của người dùng sau khi xem đề xuất. Người dùng yêu cầu chức năng ở popup, dashboard và danh sách quản lý tài khoản; phải bảo mật. Cách đọc theo yêu cầu và thời hạn tự che 30 giây là lựa chọn kỹ thuật của agent; người dùng không được ghi là đã tự chọn các chi tiết này.

## Phạm vi và cách hiển thị

- Thêm mục API key vào phần trạng thái/chi tiết của từng tài khoản trong cả ba vị trí, theo theme và bố cục hiện có. Dùng nút chữ có nhãn rõ ràng, hỗ trợ bàn phím; khóa dài xuống dòng trong khung, không gây tràn popup.
- Mặc định chưa tải khóa. Nút **Tải danh sách** chỉ đọc các key có sẵn của tài khoản đã kết nối. Một tài khoản có nhiều key thì hiện từng hàng theo tên/ID và trạng thái, giá trị được che hoàn toàn; phân trang khi cần. Không tự chọn một key thay cho tất cả.
- Mỗi hàng có **Hiện / Ẩn** và **Sao chép**. Chỉ Hiện mới yêu cầu giá trị đầy đủ của đúng key. Sao chép chỉ bật khi key đang hiện, dùng `navigator.clipboard.writeText` ngay trong click để giữ user activation, không xin thêm quyền clipboard lâu dài; khi che có hướng dẫn **Hiện khóa để sao chép**. Sao chép thành công/thất bại chỉ hiện thông báo chung, không kèm khóa. Không có key thì báo chưa có; hết phiên báo kết nối lại; không tự tạo hoặc sửa key.
- Mỗi lần chỉ hiện một key trong mỗi khung. Tự che và xóa tham chiếu sau 30 giây, blur, tab bị ẩn, pagehide, đóng khung quản lý, thu gọn tài khoản, thay bộ lọc/render khiến khung bị bỏ, đổi/gỡ/kết nối lại tài khoản hoặc Dừng. Bấm Hiện lần sau đọc mới, không dùng cache bí mật.

Minh họa bằng dữ liệu giả:

```text
API key                              [Tải danh sách]
Ứng dụng A · đang hoạt động
••••••••••••                         [Hiện] [Sao chép]
```

## Các phương án

1. **Đọc theo yêu cầu, giữ bí mật tạm trong đúng khung đang xem — đề xuất.** Chỉ tải danh sách khi bấm và chỉ trả plaintext cho key được chọn. Ít bản sao bí mật; phải đọc lại sau khi che/rời giao diện.
2. **Tải sẵn và lưu cache các key.** Mở danh sách nhanh hơn nhưng giữ thêm bản sao bí mật trong bộ nhớ hoặc trên đĩa, không cần thiết cho yêu cầu hiện tại.

Người dùng giao triển khai trong extension hiện có và bổ sung Sao chép. Agent chọn phương án 1, tự che sau 30 giây và thao tác Hiện trước Sao chép để giữ mặc định an toàn mà không tăng quyền trình duyệt.

## Ranh giới bảo mật

- API key là khóa gọi API của Xingchi, không phải access/refresh token đăng nhập. Không yêu cầu người dùng cung cấp khóa thật để phát triển hoặc kiểm thử.
- Worker xác thực đúng trang popup/dashboard của chính extension; website, content script, extension khác và trang tài nguyên khác không được đọc khóa. UI không gửi URL tùy ý hoặc credential vào lệnh.
- Dùng phiên riêng của tài khoản đã lưu; GET profile phải khớp ID, từng key phải khớp `user_id`, detail phải khớp key ID được chọn. Không lấy danh tính từ tab website dùng chung. Giữ revision/generation guards và khóa scheduler hiện có; phản hồi đến sau hủy không được hiển thị.
- Danh sách trả UI chỉ gồm metadata tối thiểu đã lọc; bỏ plaintext mà API list có thể trả kèm. Lệnh Hiện trả riêng đúng một khóa cho đúng trang gọi. Không đặt khóa vào account/dashboard/public snapshot, broadcast, badge, nhật ký, lỗi, thông báo, local/session storage hoặc cache trình duyệt. Lỗi chỉ dùng mã/thông điệp đã biết.
- Khóa chỉ ở biến tạm của request và DOM hiển thị trong thời hạn; Ẩn phải xóa nội dung và tham chiếu, không chỉ CSS hoặc đổi kiểu input. Render bằng textContent, không innerHTML; không đặt khóa trong title, dataset, aria-label/aria-live hoặc URL. Không tự sao chép clipboard.
- Khung mới không kế thừa plaintext từ khung cũ hoặc khung trùng tài khoản. Mỗi khung có epoch riêng để bỏ phản hồi muộn; đóng hoặc loại khung vô hiệu hóa trước khi await. Dashboard giữ nguyên widget/node riêng cho từng container + accountId qua cập nhật số dư, không lưu plaintext trong cache dùng chung giữa danh sách chính và quản lý. Dùng phiên bản không chứa bí mật (worker instance/revision/generation) để phát hiện reconnect cùng ID, Stop và worker restart; đây là dấu vô hiệu hóa, không phải quyền truy cập.
- Mở/focus UI, automation, sự kiện số dư và Làm mới không tự đọc key. Không thêm polling, dependency hay quyền Chrome; chỉ thêm route GET đã xác minh. Gia hạn phiên khi 401 dùng cơ chế sẵn có và xác minh cùng tài khoản.
- Cơ chế che giảm hiển thị ngoài ý muốn và bản sao lưu; không phải xác thực lại bằng mật khẩu/PIN. Khi đã bấm Hiện, người đang nhìn màn hình hoặc có quyền kiểm soát profile/DevTools vẫn có thể đọc khóa. Sao chép là hành động chủ đích ghi clipboard hệ điều hành: tự che không xóa clipboard/lịch sử clipboard và extension không xin quyền đọc clipboard.

## Bằng chứng và nghiệm thu

- Mã nguồn hiện tại chỉ cho phép các route chỉ số tài khoản; không có luồng API key. Public snapshot hiện được lưu session và broadcast nên không được thêm key vào đó.
- Asset website đã capture và router upstream đã lưu cùng dùng GET `/api/v1/keys` phân trang theo người dùng và GET `/api/v1/keys/:id` kiểm tra sở hữu; comment `/api-keys` trong handler là đường cũ, không dùng. Envelope danh sách có `items/total/page/page_size/pages`; DTO chứa id/user_id/key/name/status và list có thể trả key đầy đủ. Đây là bằng chứng mã đã capture, không phải kiểm chứng live deployment hiện tại.
- Kiểm thử bằng khóa/API tổng hợp: mặc định không request key, đúng tài khoản/key, sender không tin cậy bị chặn, lỗi/401/dữ liệu sai, phân trang/nhiều key, không ghi key vào bất kỳ kho/log/broadcast, ẩn và response muộn trên cả ba vị trí, bảo toàn automation/checkpoint/intent.
- Chạy full suite/check/whitespace, review độc lập worker/UI bảo mật, đóng ZIP 0.5.11 và kiểm tra CRC/allowlist/từng byte nguồn/version/quyền. Mốc trước thay đổi: 277/277 test đạt. Không commit/push, gọi API production hoặc dùng tài khoản thật trong lượt này.
