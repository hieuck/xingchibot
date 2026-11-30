# XingchiAPI — khảo sát trực tiếp sau đăng nhập

Ngày kiểm tra: 27/11/2026, khoảng 15:59–16:07 giờ Việt Nam. Người kiểm tra: MausBot.

Đây là kết quả đọc trực tiếp website đã đăng nhập trong Browser của cuộc trò chuyện với Hiếu. Không dùng mã upstream để khẳng định chức năng live. Người dùng đã thực hiện bước đăng nhập; MausBot đã kiểm tra lại trang chủ, mở Dashboard và đọc dữ liệu tài khoản để xác nhận.

## Phạm vi quan sát

| Màn hình | Đường dẫn | Chức năng đã thấy trên website | Giới hạn của kiểm tra |
| --- | --- | --- | --- |
| Dashboard | `/dashboard` | Daily Check-in; quota riêng; hoàn quota theo chi tiêu; tiến độ lượt quay/hộp quà; số dư, yêu cầu, chi phí, token, RPM/TPM, thời gian phản hồi; thống kê theo model và khoảng ngày; các thao tác nhanh | Chỉ đọc dữ liệu. Điểm danh đang ở trạng thái đã nhận hôm nay và nút bị khóa; chưa gửi yêu cầu điểm danh. |
| API Keys | `/keys` | Danh sách, tìm kiếm/lọc, nhóm, đồng thời, mức dùng, hạn dùng, trạng thái; Use Key, Import to CCS, Disable, Edit, Delete; tạo API key | Có 1 key đang hoạt động. Đã đọc dữ liệu với phần key che đi; không sao chép key hoặc bấm hiển thị. Mở biểu mẫu tạo để đọc các trường rồi rời đi, không gửi biểu mẫu. |
| Usage | `/usage` | Tổng yêu cầu/token/chi phí/thời gian; biểu đồ theo model/nhóm/đường dẫn API; bộ lọc; cài cột; Export CSV; phân trang | Có dữ liệu thật. Không xuất CSV hoặc tra vùng IP. Không đưa giá trị key hoặc IP vào báo cáo. |
| Channel Status | `/monitor` | Mốc 7/15/30 ngày, Refresh, tự làm mới với bộ đếm khoảng 60 giây | Website báo No channels available, chưa cấu hình kênh được theo dõi. Chữ OPERATIONAL không chứng minh mọi model hoạt động. |
| My Subscriptions | `/subscriptions` | Xem gói đăng ký | Tài khoản báo No Active Subscriptions, cần liên hệ quản trị để có gói. |
| Redeem | `/redeem` | Nhập mã đổi quota/số dư, tăng đồng thời hoặc quyền dùng thử; lịch sử đổi mã | Mã phân biệt hoa/thường, dùng một lần, thay đổi có hiệu lực ngay. Không nhập mã hoặc gửi yêu cầu đổi. |
| Lottery | `/lottery` | Xem lượt quay, tiến độ chi tiêu, lịch sử; nút quay; liên kết hộp quà | Hiện có 0 lượt, nút No spins bị khóa; chưa quay thử. |
| Open Blind Box | `/blind-box` | Xem số hộp, giải thưởng/xác suất và lịch sử mở | Hiện có 0 hộp; chưa mở hộp. |
| Affiliate Rebates | `/affiliate` | Mã/link mời, tỷ lệ hoàn quota, người được mời, chuyển quota hoàn về số dư | Hiện không có quota hoàn để chuyển; nút chuyển bị khóa. Không sao chép mã/link hoặc thực hiện chuyển. |
| Profile | `/profile` | Ảnh, tên người dùng, email, liên kết đăng nhập, đổi mật khẩu, 2FA, passkey | Chỉ đọc. 2FA và passkey báo chưa được quản trị cấu hình. Không đổi hoặc liên kết gì. |

## Chi tiết có ích cho tiện ích

### Điểm danh và quota

- Dashboard hiển thị `Daily Check-in`, `Claimed today. Come back after midnight for the next one.`, `Checked in 7 times for 2,100 quota in total`; nút `Claimed today` bị khóa.
- Chưa xác định bằng kiểm tra này giờ máy chủ áp dụng riêng cho điểm danh, mức thưởng cho lần kế tiếp, đường dẫn API hay cơ chế xác thực của thao tác. Không suy ra mức thưởng cố định từ tổng 7 lần.
- Dashboard có quota chuyên dụng, áp dụng nhóm `Astra-专属余额`. Nhóm `GPT公益` ghi nhận 5.000 quota riêng cho mỗi 15.000 quota đã chi, reset thứ Hai 00:00 giờ Bắc Kinh, tức Chủ nhật 23:00 giờ Việt Nam.
- Hoàn quota theo ngưỡng chi tiêu trong ngày được ghi là tự cộng ngay. Các ngưỡng quan sát: 600 → 300; 1.200 → 600; 2.400 → 1.600; 4.800 → 3.300; 9.600 → 9.600; 15.000 → 20.000. Trang ghi reset 00:00 giờ Bắc Kinh, tức 23:00 giờ Việt Nam ngày trước đó.
- Những con số mang nhãn `$` trên giao diện là số website hiển thị; khảo sát không xác minh tỷ giá, giá trị nạp tiền thật hoặc khả năng rút tiền. Báo cáo này không quy đổi sang tiền Việt.

### API key

- Đã mở Create API Key, quan sát các trường: Name, Provider, Group, Custom Key, IP Restriction, Quota Limit, Rate Limit và Expiration; có Cancel/Create.
- Trên tài khoản đang kiểm tra, provider OpenAI được chọn và khả dụng; Anthropic, Chinese AI, Other bị vô hiệu hóa.
- Mở danh sách Group cho thấy `GPT公益` và `Astra-专属余额`, đều ghi `1x rate`.
- Không tạo, sửa, vô hiệu hóa hoặc xóa key. Không lưu thông tin đăng nhập, cookie, token hay giá trị key vào tệp này.

### Vòng quay và hộp quà

- 1 lượt quay cho mỗi 500 quota đã chi từ balance trong tuần; có độ trễ cộng lượt khoảng 2 phút. Yêu cầu tính phí bằng subscription không được tính.
- Lượt chưa dùng không chuyển sang tuần kế tiếp. Trang Lottery ghi reset ngày 29/11/2026 lúc 23:00 theo cách hiển thị trên tài khoản; Dashboard ghi mốc tương ứng 30/11/2026 00:00 giờ Bắc Kinh.
- Ảnh giao diện vòng quay có các ô quota 20, 50, 100, 300, 1.000, ô không trúng và ô hộp quà +1. Trang ghi kết quả do phía website quyết định, hình vòng quay chỉ hiển thị kết quả.
- Mỗi lượt quay có xác suất 5% nhận hộp, độc lập từng lần, theo nội dung trang Blind Box.
- Hộp chưa mở cũng hết hạn khi reset tuần. Bảng giải live: Balance 100 (30%), 200 (25%), 500 (15%), 1.000 (6%), 3.000 (1%); Dedicated 200 (12%), 500 (8%), 1.500 (3%).
- 0 lượt/0 hộp nên chưa kiểm chứng phản hồi hoặc trạng thái sau thao tác nhận thưởng.

## Hướng triển khai do MausBot chọn trong phạm vi yêu cầu

Hiếu đã yêu cầu xây tiện ích Chrome tự động hóa tại `E:\GitHub\xingchibot` và yêu cầu khám phá bên trong trước khi bàn tiếp. Với các chức năng live vừa xác minh, phạm vi bản đầu được chọn là điểm danh tự động có thể bật/tắt và bảng theo dõi quota/chi phí. Đây là quyết định triển khai của MausBot, không phải nguyên văn yêu cầu chi tiết do Hiếu cung cấp.

- Tiện ích Manifest V3, giới hạn quyền theo nhu cầu thực và chỉ phục vụ XingchiAPI; tận dụng trạng thái đã đăng nhập sẵn, không thu thập mật khẩu/key.
- Hiển thị trạng thái đăng nhập, điểm danh, số dư/quota, chi phí, lượt quay và hộp còn lại; cập nhật theo nhu cầu với nhịp có giới hạn.
- Tự điểm danh khi người dùng bật chức năng; có thao tác kiểm tra ngay, báo đã nhận/chưa nhận/cần đăng nhập/lỗi đúng thực tế; chống lặp và có điều khiển tắt.
- Lượt quay/hộp chỉ hiển thị trạng thái trong bản đầu; chưa tự dùng lượt. Không tự nạp/đổi mã, tạo/xóa key, chuyển quota hoàn hoặc sửa hồ sơ.
- Xác định cơ chế thao tác từ bản website live hoặc tài liệu đúng phiên bản trước khi triển khai; không đoán API hoặc hứa chắc giờ reset điểm danh.
- QA phân biệt đọc được giao diện, xử lý trạng thái đã điểm danh, và gửi yêu cầu điểm danh thành công. Nếu chưa có ngày/lượt hợp lệ để kiểm tra thì ghi rõ NOT RUN.

## Tình trạng sản phẩm ở thời điểm khảo sát

Đây là bằng chứng khảo sát, chưa phải tiện ích đã cài hoặc QA PASS. MausBot chưa viết mã extension hoặc gọi tác vụ API AI có tính phí trên website trong đợt khảo sát này. Việc dùng AI để làm dự án có thể tiếp tục làm số liệu tài khoản thay đổi, nên báo cáo không đóng băng số dư hiện tại.
