# Một tab nguồn do tiện ích quản lý — thiết kế 0.5.12

Người dùng xác nhận tab tăng khi **Thêm tài khoản** và **Đăng ký nhanh**, chọn **Dùng lại 1 tab nguồn**, giữ tab sau khi hoàn tất. Lựa chọn này áp dụng cho thêm/đăng ký/đăng nhập lại/chuyển tài khoản; các tab do người dùng tự mở được giữ nguyên.

- Dùng một ID tab do bot tạo, chỉ lưu ID trong kho session đã có bảo vệ để worker khởi động lại vẫn dùng được. Không nhận quyền sở hữu tab chỉ vì URL trùng website. Nếu ID mất, tab bị đóng hoặc chuyển sang origin khác, lần thao tác sau tạo tab thay thế.
- Thêm/đăng ký/đăng nhập lại bắt đầu bước kết nối mới trên tab đó; vô hiệu hóa candidate cũ trước khi điều hướng, giữ kiểm tra tab/frame/nonce/identity, dọn phiên cũ theo luồng hiện có. Chuyển tài khoản dùng tab quản lý, giữ route không phải trang auth và cài đúng cặp access/refresh.
- Các thao tác điều hướng tab dùng chung khóa đang có để không chồng nhau. Không tự đóng hoặc gom các tab cũ đã mở trước cập nhật; không sửa tab người dùng đang dùng cho mục đích khác.
- Chỉ đọc một phiên website đang có để kết nối lại đúng ID vẫn được giữ; thao tác đọc đó không biến tab người dùng thành tab do bot quản lý.
- Không thêm quyền, dependency, polling, gọi API production hoặc dữ liệu thật trong kiểm thử. Giữ automation và bảo vệ API key. Website cùng profile vẫn dùng chung localStorage/cookie, một tab bot không tạo cách ly profile.

Các phương án đã trình bày: dùng lại một tab và giữ (người dùng chọn); dùng một tab rồi tự đóng sau kết nối; giữ tạo tab mới rồi tự đóng. Hai phương án đóng tab không được triển khai.

Các chi tiết lưu session ID và phục hồi khi tab mất là quyết định kỹ thuật để thực hiện lựa chọn đã chốt, không ghi là lựa chọn bấm riêng của người dùng.
