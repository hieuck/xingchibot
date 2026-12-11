# Hướng dẫn cho agent làm việc trong repo

## Bắt buộc đặt câu hỏi có lựa chọn

- Khi cần người dùng chọn phương án, chốt phạm vi hoặc xác nhận một quyết định, **BẮT BUỘC dùng công cụ câu hỏi có đáp án để người dùng bấm chọn** (`ask_user_question` trong môi trường hiện tại).
- Không chỉ đặt câu hỏi bằng văn bản trong tin nhắn. Không tự chọn thay người dùng hoặc coi việc chưa trả lời/bỏ qua câu hỏi là đồng ý.
- Viết câu hỏi bằng tiếng Việt, ngắn và dễ hiểu. Mỗi đáp án phải nói rõ tác động; nếu có phương án khuyên dùng, đặt đầu tiên và ghi “Khuyên chọn”. Cho phép câu trả lời khác khi các phương án chưa bao quát nhu cầu.
- Hỏi trước khi triển khai nếu còn lựa chọn chưa được người dùng quyết định và lựa chọn đó làm thay đổi phạm vi hoặc hành vi sản phẩm.
- Dùng thông tin trong repo để tự xác minh chi tiết kỹ thuật; không bắt người dùng quyết định những điều có thể kiểm tra từ mã nguồn.
- Không hỏi lại quyết định đã được người dùng chốt. Tiếp tục các công việc rõ ràng đã được cho phép; chỉ hỏi phần còn thiếu.
- Nếu môi trường không có công cụ câu hỏi có lựa chọn, đưa các đáp án đánh số để người dùng chọn trong tin nhắn.
- Ghi các quyết định đã xác nhận vào tệp này, phân biệt rõ kế hoạch với việc đã triển khai và kiểm chứng.
- Không yêu cầu hoặc lưu access token, refresh token, mật khẩu hay dữ liệu đăng nhập thật trong tệp hướng dẫn, câu hỏi hoặc báo cáo.

## Quyết định đã được người dùng xác nhận

Nguồn: các câu trả lời trực tiếp trong phiên làm việc ngày 2026-12-11, múi giờ Asia/Saigon.

- Đăng nhập thông thường đã đủ cho nhu cầu sử dụng.
- Giữ tự điểm danh và spin ngay sau khi xác nhận tài khoản mới; sửa lời giải thích trước khi xác nhận cho khớp hành vi này. Khi kết nối lại tài khoản đã có, giữ các lựa chọn bật/tắt trước đó.
- Bỏ chức năng **nhập access token thủ công**. Việc này không có nghĩa xóa token nội bộ cần cho đăng nhập thông thường hoặc xóa dữ liệu tài khoản hiện có.
- Chỉ tự nhận phiên website trong lúc người dùng đang thêm tài khoản hoặc kết nối lại, gắn với thao tác người dùng đã khởi tạo.
- Người dùng đã chọn **Sửa ngay và đóng gói bản mới** sau audit; phạm vi thực hiện là cả sáu vấn đề dưới đây. Chỉ ghi hoàn tất khi đã kiểm thử, review và xác minh ZIP:
  1. Không gán nhầm “Hết phiên” cho tài khoản khác khi token website thất bại.
  2. Lời giải thích phải nói rõ tài khoản mới bật điểm danh/spin và tự chạy sau xác nhận.
  3. Xử lý mất khả năng gia hạn khi thay phiên; khi bỏ nhập token thủ công, gỡ đường lỗi liên quan và giữ luồng gia hạn của đăng nhập thông thường.
  4. Không để phiên website khác thay thế tài khoản đang chờ xác nhận.
  5. Khi bước xác nhận hết hạn, dọn dữ liệu tạm và hiển thị hướng bắt đầu lại.
  6. Gỡ đường nhập token thủ công và các nút xác minh lại không còn phù hợp ở cả popup lẫn bảng tổng hợp.

- Người dùng yêu cầu số dư cập nhật ngay khi thay đổi và chọn **event-driven** (11/12/2026). Đã triển khai cho 0.5.8: đọc lại sau thao tác bot và sự kiện website phù hợp, không thêm timer/alarm polling số dư; giữ giới hạn nhận phiên website chỉ trong luồng kết nối. GET `/auth/me` do website tự làm mới cũng là tín hiệu (asset đã lưu: 60 giây khi mở); không theo dõi payment verify/resolve đang pending. Full suite **255/255** và review độc lập đạt; xác minh gói được ghi ở QA sau khi hoàn tất.
- Khi báo có vé spin nhưng tiện ích không phát hiện/chạy, người dùng xác nhận vé xuất hiện **trên website Xingchi**, tài khoản đã bật Tự spin. Giữ lựa chọn event-driven; sửa bỏ lỡ tín hiệu/checkpoint, không đổi profile/auth-me thành spin trigger hoặc thêm polling.
- Người dùng yêu cầu thêm **API key có ẩn/hiện** vào tài khoản ở **popup, dashboard và danh sách quản lý**; sau đó bổ sung rõ **nút Sao chép**. Phạm vi là đọc khóa có sẵn, giữ riêng từng tài khoản và bảo mật. Tải danh sách theo yêu cầu, Hiện trước Sao chép và tự ẩn 30 giây là các mặc định kỹ thuật đã thông báo; không ghi nhận chúng thành lựa chọn được người dùng bấm xác nhận. Không đưa khóa vào snapshot, storage, nhật ký hoặc broadcast; ẩn không xóa clipboard hệ điều hành.

- Hậu kiểm UX API key: người dùng báo chỉ một acc có key ở cả ba giao diện; xác nhận thông báo thực tế **Chưa có API key**, sau đó xác nhận **các acc đó chưa tạo API key**. Đây là luồng đọc danh sách rỗng, không phải đã chứng minh lỗi chỉ hỗ trợ một acc. Đăng nhập/kết nối không tự tạo khóa gọi API; chưa có yêu cầu tự tạo key. Giữ phạm vi đọc khóa có sẵn, không tự POST tạo key. Canvas góp ý UI đã đóng theo yêu cầu bỏ qua UI.

- Trước commit, người dùng yêu cầu audit **nội dung đưa vào Git** để không lộ ảnh, chuỗi credential hoặc dữ liệu nhạy cảm; đã làm rõ không yêu cầu thay hành vi runtime/tương thích trình duyệt. Chỉ stage tệp nguồn, test tổng hợp và tài liệu cần thiết sau rà; không dùng `git add .`. Không đưa ảnh chụp/capture/log/profile, hiện vật `.superpowers/`, dữ liệu ACL `.dsh-permission-recovery/`, evidence production, `.env` hoặc gói ZIP vào Git; icon tĩnh của ứng dụng vẫn được giữ. Chuỗi key/token trong regression phải là dữ liệu giả rõ ràng; không thay bằng credential thật.

## Trạng thái

Đã triển khai và xác minh bản **0.5.6** theo đủ sáu mục đã chọn: worker/bridge và giao diện có regression đỏ/xanh; review độc lập đã xử lý các race cụ thể; `npm test` đạt **218/218**, kiểm tra cú pháp và whitespace đạt. ZIP đã được đối chiếu độc lập đủ 15 entry, CRC và từng byte nguồn; bằng chứng và SHA-256 được ghi trong [QA.md](docs/QA.md). Chưa chạy kiểm chứng trực tiếp trên Chrome/tài khoản thật của người dùng.

Bản **0.5.7** xử lý báo cáo nhiều tài khoản mất số dư sau reload: lưu số dư chính hữu hạn theo ID trong metadata, khôi phục số dư gần nhất và giữ mốc kiểm tra cũ; không gọi API chỉ để khôi phục, không bỏ checkpoint hoàn thành. Regression đã đỏ/xanh, full suite **228/228** đạt, review độc lập đạt; ZIP đủ 15 entry/CRC/byte nguồn đã xác minh (chi tiết trong QA). Nếu bản cũ đã mất số dư ở kho session, cần **Làm mới tất cả** một lần bằng GET sau cập nhật; không suy đoán số dư từ nhật ký. Chưa kiểm chứng trên Chrome/tài khoản thật.

Bản **0.5.8** cập nhật số dư theo sự kiện sau từng thao tác bot và tín hiệu profile/auth-me hoặc mutation website phù hợp, bằng phiên từng tài khoản đã lưu. Lỗi GET không xóa kết quả/intent/mốc full-check; giữ trailing event, hủy batch và chặn lưu credential muộn. Review độc lập đã xử lý hai regression cảnh báo LOW_BALANCE và GET lọt sau stop/toggle; full suite **255/255**, check/whitespace đạt. ZIP **71.590 bytes**, 15 entry/CRC/byte nguồn/version/quyền đã xác minh độc lập; SHA-256 và giới hạn nguồn sự kiện ở [QA.md](docs/QA.md). Không thêm timer polling, dependency, quyền hoặc mở rộng nhận phiên website. Chưa chạy trên Chrome/tài khoản thật.

Bản **0.5.9** sửa báo cáo không bấm được **Bắt đầu tất cả** sau cập nhật event-driven. Worker công khai loại job nội bộ `busyKind`; popup, dashboard và khung quản lý không khóa nút bắt đầu khi chỉ đọc số dư nền. Lệnh thủ công giữ queue/generation ngay và nối sau job balance, giữ workTail, trailing event, Stop và revision guards. Regression **7/7 đỏ rồi xanh**, full suite **262/262**, check/whitespace đạt; review độc lập **37 bài + 3 probe PASS**, không còn finding. ZIP **71.977 bytes**, 15 entry/CRC/byte nguồn/version/quyền đã xác minh, hash ở [QA.md](docs/QA.md). Chưa kiểm tra Chrome/tài khoản thật.

Bản **0.5.10** sửa bỏ lỡ vé spin mới: explicit Start kiểm tra lại checkpoint hết vé; ticket event/alarm được nhận vào queue sau balance job đang bay, không mất giữa alarm cleanup và batch mới hoặc bị balance hoãn liên tục. Giữ checkpoint điểm danh, opt-in và intent chưa rõ. Finding Stop trước queue reservation đã được sửa bằng generation của source wake và Stop vô hiệu hóa cả wake đang chờ khi queue nghỉ. **12 regression vé + 3 Stop đỏ rồi xanh**, full suite **277/277**, check/whitespace đạt; review cuối **53 bài + 4 tổ hợp Stop + 3 probe PASS**, không còn finding. ZIP **72.165 bytes**, 15 entry/CRC/từng byte nguồn/version/quyền đã xác minh độc lập; SHA-256 và hướng dẫn cập nhật giữ dữ liệu ở [QA.md](docs/QA.md). Runtime chỉ worker/README/version manifest đổi so với 0.5.9; không thêm polling/quyền/dependency hoặc spin trigger auth-me. Chưa kiểm native Chrome/tài khoản thật.

Bản **0.5.11** thêm API key đọc theo yêu cầu, phân trang, **Hiện / Ẩn / Sao chép** ở popup/dashboard/quản lý. Plaintext chỉ nằm tạm ở request/khung được chọn, không vào state/storage/log/broadcast; tự che 30 giây/lifecycle/version/Stop, không kéo dài khi số dư cập nhật. Chỉ Sao chép khi đang hiện và còn hạn; không xóa clipboard hệ điều hành. Đã xử lý regression credential cũ/trung gian trong tên sau gia hạn và idle Stop không vô hiệu hóa các trang khác. Full suite **359/359**, syntax/quyền/whitespace đạt; review độc lập **82 bài + 11 probe PASS**, không còn finding. Edge headless **25/25** kiểm tra DOM/tương tác clipboard thật đạt với runtime tổng hợp qua loopback; chưa xác minh MV3 cài thực hoặc API/tài khoản thật, chưa review ảnh bằng mắt. ZIP **78.639 bytes**, **16 entry**/CRC/từng byte nguồn/version/quyền/không fixture đã xác minh độc lập; SHA-256 và giới hạn ở [QA.md](docs/QA.md). Không thêm quyền, dependency hoặc polling; các runtime ngoài API key được giữ nguyên theo đối chiếu ZIP 0.5.10.
