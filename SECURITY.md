# Security Policy

XingchiBot xử lý phiên đăng nhập nhiều tài khoản và có thể gửi thao tác theo lựa chọn của người dùng. Báo riêng tư nếu phát hiện rò credential, sai tài khoản, vượt phạm vi quyền, thao tác ngoài ý muốn, mất dữ liệu hoặc khả năng khai thác khác.

[Riêng tư và dữ liệu](docs/PRIVACY.md) · [Changelog](CHANGELOG.md) · [Hướng dẫn release](docs/RELEASING.md) · [Quy chuẩn phát hành](docs/superpowers/specs/2026-12-12-release-policy-design.md).

## Báo lỗ hổng riêng tư

Dùng **[Report a vulnerability trên GitHub](https://github.com/hieuck/xingchibot/security/advisories/new)**, hoặc mở Security → Advisories → Report a vulnerability của repo. **Biểu mẫu chỉ hoạt động sau khi repo bật và xác minh Private vulnerability reporting.** Cần đăng nhập GitHub. Nội dung được gửi qua cơ chế private vulnerability reporting cho người có quyền xử lý security trong repo và GitHub theo quyền truy cập của nền tảng.

Nếu không truy cập được biểu mẫu, kiểm tra tài khoản GitHub và [trang Security](https://github.com/hieuck/xingchibot/security). Không đưa credential hoặc chi tiết khai thác lên issue công khai để thay cho kênh riêng tư. Dự án không công bố một địa chỉ email security thay thế; không suy đoán địa chỉ từ tên chủ repo.

Mẫu báo cáo đủ dùng:

```text
Phiên bản XingchiBot và nguồn tải/source commit:
Browser version/kênh và Windows version:
Tóm tắt vấn đề và tác động:
Điều kiện cần có/quyền mà người tấn công cần:
Các bước tái hiện với tài khoản và dữ liệu tổng hợp:
Kết quả mong đợi / kết quả thực tế:
Phạm vi phiên bản bị ảnh hưởng (nếu đã biết):
Cách giảm tác động hoặc đề xuất sửa (nếu có):
```

Không gửi access token, refresh token, mật khẩu, API key, cookie, profile browser, storage dump hoặc HAR có dữ liệu thật, kể cả qua kênh riêng tư. Che thông tin nhận dạng trong ảnh; ưu tiên mô tả hoặc fixture giả. Nếu đã lộ credential, chủ tài khoản cần tự thu hồi/đổi credential bằng chức năng chính thức của website; đừng dán chúng vào báo cáo để chứng minh.

Chỉ thử nghiệm trên tài khoản/dữ liệu mình có quyền dùng. Chính sách này không cấp phép truy cập tài khoản người khác, gửi giao dịch thật, kiểm tải hoặc tấn công XingchiAPI hay nhà cung cấp CAPTCHA. Lỗi của các dịch vụ đó ngoài phạm vi sửa của repo; báo cho bên sở hữu qua kênh chính thức của họ.

## Phiên bản được xử lý

Tiếp nhận báo cáo cho mọi phiên bản. Bản sửa tập trung vào **bản ổn định mới nhất được công bố**; tại thời điểm lập chính sách 12/12/2026 là [v0.5.15](https://github.com/hieuck/xingchibot/releases/tag/v0.5.15). Bản cũ không có cam kết backport; hướng nâng cấp/giảm tác động được đánh giá theo từng vấn đề.

“Được xử lý” là phạm vi bảo trì, không phải chứng nhận bản đó không có lỗ hổng hoặc đã đạt toàn bộ chuẩn release mới. Giới hạn kiểm chứng v0.5.15 được giữ tại [QA](docs/QA.md). Nhánh phát triển và gói tự build không tự được coi là bản ổn định đã nghiệm thu.

## Xử lý và phối hợp công bố

1. Maintainer phân loại tác động và phạm vi, xác minh bằng dữ liệu tổng hợp khi có thể; có thể hỏi thêm bước tái hiện đã làm sạch.
2. Chi tiết chưa có biện pháp khắc phục được trao đổi trong kênh riêng tư. Dự án phối hợp thông báo, biện pháp giảm tác động và thời điểm công bố theo mức rủi ro; không hứa xử lý hoặc trả lời trong một thời hạn cố định, và không có chương trình thưởng được công bố.
3. Bản sửa được review, có regression phù hợp và đi qua các điều kiện release áp dụng. Nếu cần cảnh báo sớm để bảo vệ người dùng, chỉ công bố phần thông tin cần thiết đã được chủ repo duyệt.
4. Công bố bản sửa bằng version mới, notes/changelog và advisory khi chủ repo cho phép. Giữ nguyên tag và ZIP đã công bố; không che lịch sử bằng cách thay asset cùng tên.

Báo cáo không phải sự đồng ý để agent tự công bố advisory, trả lời bên thứ ba hoặc dùng credential thật. Quyền tự release có điều kiện trong [quy chuẩn](docs/superpowers/specs/2026-12-12-release-policy-design.md) vẫn phải được kiểm riêng.

## Giới hạn cần hiểu

- Token là bearer credential lưu trong profile; XingchiBot không triển khai vault hoặc lớp mã hóa token riêng. Quyền truy cập máy/profile và website nguồn vẫn quan trọng.
- Xóa tài khoản khỏi extension không thu hồi phiên/token/API key trên server, không đăng xuất website và không xóa clipboard.
- Stop hủy các bước chưa gửi và cố hủy request đang bay; không thu hồi được thao tác server đã nhận. Khi kết quả chưa rõ, giữ dấu chống gửi lại và đối chiếu website trước tiếp tục.
- Quét secret, push protection và test hỗ trợ phát hiện lỗi, không bảo đảm nhận diện mọi credential hoặc mọi đường khai thác. Mỗi release vẫn cần bằng chứng và review theo phạm vi thay đổi.

Chi tiết dữ liệu/quyền tại [PRIVACY](docs/PRIVACY.md); bằng chứng và mẫu kiểm release tại [QA](docs/QA.md). Dự án chưa cấp giấy phép mã nguồn mở; chính sách security không thay đổi quyền sử dụng mã nguồn.
