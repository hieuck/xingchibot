# Dữ liệu và quyền riêng tư

Phạm vi: mã extension XingchiBot v0.5.15, đối chiếu ngày 12/12/2026. Tài liệu mô tả dữ liệu và giới hạn thực tế; không phải chứng nhận security hay chính sách thay mặt XingchiAPI/GitHub/nhà cung cấp CAPTCHA.

[Changelog](../CHANGELOG.md) · [Báo lỗ hổng riêng tư](../SECURITY.md) · [Hướng dẫn sử dụng](../README.md) · [Quy trình release](RELEASING.md).

## Dữ liệu trên máy

| Nhóm | Lưu ở đâu và dùng để làm gì | Thời hạn và thao tác xóa |
| --- | --- | --- |
| Access/refresh token của tài khoản đã xác nhận | Khóa riêng theo account ID trong `chrome.storage.local`; xác thực request XingchiAPI và cài phiên website khi người dùng chuyển tài khoản | Sống qua restart; gỡ tài khoản xóa khóa khỏi storage extension. Lỗi phiên/sai ID được quan sát có thể làm vô hiệu hóa và dọn credential. Không có TTL tự xóa chung khi browser không chạy. |
| ID, username/email, nhãn, lựa chọn automation/múi giờ, số dư gần nhất, mốc kiểm tra/hoàn thành, intent chưa rõ | Metadata local; giữ lựa chọn và trạng thái theo tài khoản qua reload/restart | Giữ tới khi thay đổi/gỡ tài khoản hoặc xóa dữ liệu extension; các checkpoint có hạn theo quy tắc riêng. Không dùng xóa intent để giải quyết kết quả giao dịch chưa rõ. |
| Dashboard/metrics và trạng thái runtime | `chrome.storage.session` và bộ nhớ, phục vụ popup/dashboard; snapshot lọc bỏ token credential | Kho phiên do browser quản lý, không thay cho dữ liệu bền. Credential cũ trong session được migrate/dọn theo code. |
| Candidate đăng nhập chưa xác nhận | `chrome.storage.session`, có thể gồm token/refresh, ID và nonce/tab; chờ chủ tài khoản xác nhận | Hạn 10 phút. Alarm hoặc lần xử lý tiếp theo dọn hết hạn; hoàn tất/reset luồng, đóng/rời tab nguồn hoặc browser startup cũng dọn theo điều kiện. Dọn candidate không tự đăng xuất website hoặc xóa form. |
| Dấu tab bot | ID + nonce trong local/session extension và marker trong `sessionStorage` website | Phục vụ đối chiếu đúng tab; đóng/rời nguồn/mất marker làm bỏ quyền dùng lại, browser startup bỏ ID phiên cũ. Không có credential trong marker; website cùng origin có thể đọc/sửa marker. |
| Nhật ký và cảnh báo | Local lưu UUID, thời điểm, account ID, action/outcome/source, count và mã lỗi theo allowlist; settings/ngưỡng/giờ yên lặng và dấu chống spam | Lọc tối đa 1.000 mục trong 30 ngày khi dữ liệu được đọc/xử lý/lưu; không hứa xóa vật lý đúng ngày khi browser tắt. Xóa nhật ký chỉ xóa history; không xóa tài khoản hoặc intent. Gỡ tài khoản lọc mục riêng của tài khoản đó. |

Mã extension không dùng `chrome.storage.sync`. Điều này không kiểm soát backup, công cụ sao chép profile hoặc đồng bộ khác của OS/browser. Dữ liệu local có thể còn trong backup hoặc dấu vết ổ đĩa ngoài khả năng xóa của extension.

Session bắt buộc đặt access level `TRUSTED_CONTEXTS`; local chỉ đặt khi browser hỗ trợ API `setAccessLevel`. Đây là giới hạn truy cập context, **không phải mã hóa dữ liệu trên đĩa**. Không có lớp mã hóa/vault do XingchiBot triển khai; không cam kết content script bị chặn khỏi local ở mọi browser cũ chỉ vì được phép cài. `minimum_chrome_version: 102` chỉ là ngưỡng cài, không phải danh sách phiên bản đã được kiểm chứng.

## Mật khẩu và API key

Đăng ký nhanh truyền email/mật khẩu/mã giới thiệu từ giao diện tới worker và helper để điền form website. Không có đường ghi mật khẩu đăng ký vào storage extension trong mã đã đối chiếu; nhưng giá trị có thể còn trong bộ nhớ JavaScript, message và form website trong lúc xử lý. Không có bảo đảm xóa vật lý hoặc xóa form ngay sau điền. Người dùng hoàn thành CAPTCHA; helper mới bấm submit khi điều kiện phù hợp. Form, password manager và browser có thể xử lý giá trị theo cơ chế riêng.

API key chỉ được tải theo thao tác Tải danh sách/Hiện; server có thể trả plaintext trong list/detail. Worker kiểm danh tính/quyền sở hữu, lọc list thành metadata và chỉ trả key được chọn cho đúng UI yêu cầu. Plaintext đi qua response/bộ nhớ và khung đang hiển thị; không được đưa vào storage local/session extension, snapshot, broadcast chung hoặc schema nhật ký.

Widget đặt thời hạn hiển thị 30 giây, che khi rời/ẩn trang hoặc context/phiên thay đổi; phản hồi cũ bị bỏ. Browser có thể trì hoãn timer khi tab bị treo/ngủ, nên không coi 30 giây là bảo đảm xóa bộ nhớ đúng giờ. Nút Sao chép kiểm thêm deadline tuyệt đối và chỉ hoạt động khi key đang hiện trong khung active. Ẩn thay nội dung DOM bằng mask; **không xóa clipboard/lịch sử clipboard, không thu hồi key và không bảo đảm zeroize bộ nhớ JavaScript**.

## Dữ liệu gửi đi và hoạt động website

Request trực tiếp của worker dùng HTTPS tới `https://xingchiapi.com/api/v1`:

- Bearer access token trong header cho profile/trạng thái/số liệu, API key và thao tác được hỗ trợ; GET có thể kèm timezone.
- Refresh token trong body JSON của `/auth/refresh` khi cần gia hạn; sau đó kiểm lại đúng danh tính.
- POST điểm danh, spin hoặc mở hộp chỉ theo điều kiện và lựa chọn automation. Tài khoản mới sau xác nhận mặc định bật điểm danh/spin; hộp quà mặc định tắt. Mở popup hoặc làm mới không tự bật các lựa chọn đó.

Fetch của worker dùng `credentials: 'omit'`, `redirect: 'error'`, `cache: 'no-store'` và timeout 15 giây. `omit` bỏ cookie do browser tự đính kèm, **không bỏ bearer/refresh gửi chủ đích**. Server vẫn nhận credential và metadata mạng như IP/thời điểm; extension không kiểm soát log hay thời hạn giữ dữ liệu phía server.

Bridge chỉ tự đọc phiên website khi worker cấp phép cho luồng kết nối đang hoạt động; nó hỏi worker quyền capture mỗi 2 giây. Đây không phải timer gọi API đọc số dư. Khi người dùng chủ động bấm đăng nhập lại, worker cũng có thể đọc phiên từ các tab Xingchi đã mở để tìm đúng ID; không tự nhận các tab đó làm tab bot để ghi/điều hướng.

Khi bấm Chuyển tài khoản, extension chủ đích ghi access/refresh của tài khoản đã chọn vào `localStorage` website sau kiểm tra nguồn/marker. Cookie/localStorage website được dùng chung giữa các tab cùng origin trong cùng profile; nhiều tài khoản trong extension không tạo các profile website cách ly.

Listener `webRequest` quan sát metadata request Xingchi phù hợp (URL/method/status/initiator/tab) để đánh thức cập nhật, không đọc header/body trong listener đó. Bản runtime đã đối chiếu không có đích fetch analytics hoặc máy chủ riêng của maintainer. Website/CAPTCHA/browser vẫn có thể liên hệ dịch vụ khác theo cơ chế riêng; không suy từ mã extension thành cam kết toàn bộ hoạt động duyệt web không có bên thứ ba.

Nếu người dùng chọn gửi báo lỗi/lỗ hổng trên GitHub, nội dung họ gửi được GitHub xử lý theo cơ chế riêng. Không có luồng tự gửi token, history hoặc profile tới GitHub trong runtime extension. Dùng [hướng dẫn security](../SECURITY.md) để chỉ gửi bước tái hiện đã làm sạch.

## Vì sao cần các quyền

Theo [manifest](../manifest.json):

| Quyền | Mục đích trong extension |
| --- | --- |
| `storage` | Giữ tài khoản, credential, lựa chọn và trạng thái. |
| `alarms` | Hẹn reset, sự kiện vé và dọn luồng kết nối theo hạn. |
| `webRequest` | Quan sát metadata request Xingchi trong phạm vi host để cập nhật theo sự kiện. |
| `scripting` | Kiểm origin/marker và dọn/cài phiên trên tab nguồn đúng điều kiện. |
| `notifications` — tùy chọn | Cảnh báo desktop khi người dùng bật và cấp quyền; mặc định tắt, thông báo dùng số lượng tổng hợp. |
| `https://xingchiapi.com/*` | Host duy nhất được khai báo cho API/content script; không cấp quyền đọc mọi website. |

CSP extension pages chỉ cho script/object từ chính extension. Giới hạn host/CSP không bảo vệ trước người đã kiểm soát profile, DevTools, mã extension hoặc website nguồn bị xâm nhập. Marker tab là đối chiếu tương quan, không phải ranh giới chống website cùng origin độc hại.

## Xóa dữ liệu và giảm tác động

- Gỡ một tài khoản trong extension xóa credential/metadata và nhật ký riêng được quản lý theo ID, hủy công việc/candidate liên quan. Không tự xóa tài khoản Xingchi, API key, phiên/cookie/localStorage website hoặc thu hồi credential trên server.
- Xóa nhật ký không xóa credential hay dấu chống gửi lặp. Đóng popup cũng không xóa token đã xác nhận.
- Nếu nghi lộ credential, dùng chức năng chính thức của website để thu hồi/đổi credential và đăng xuất, tự kiểm clipboard và bảo vệ máy/profile. Không gửi credential cho maintainer để nhờ thu hồi.
- Gỡ extension/xóa dữ liệu extension làm mất dữ liệu lưu của extension; không dùng cách đó để cập nhật thông thường. Cập nhật theo hướng dẫn giữ dữ liệu trong [README](../README.md); khôi phục theo [quy trình release](RELEASING.md) chỉ khi đã có đường được kiểm chứng.
- Stop ngăn các bước chưa gửi và abort request đang bay; server có thể đã nhận thao tác. Giữ intent và kiểm website trước khi cho phép tiếp tục kết quả chưa rõ.

Mô tả cũ trong README về mật khẩu “xóa ngay” không phải bảo đảm zeroization; giới hạn thực tế được mô tả ở tài liệu này. Bộ tài liệu bổ sung trên main không thay nội dung ZIP/tag v0.5.15 đã công bố. Bằng chứng kiểm thử và các khoảng chưa xác minh giữ trong [QA](QA.md).
