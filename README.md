# XingchiBot

Tiện ích Chrome Manifest V3 để quản lý phiên XingchiAPI của nhiều tài khoản, tự điểm danh theo ngày reset và spin vé sự kiện sẵn có theo lượt.

## Cài đặt trong Chrome

1. Giải nén `dist/XingchiBot-0.5.15.zip` vào thư mục riêng, hoặc mở thư mục gốc của dự án trong môi trường tin cậy.
2. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** và chọn thư mục có `manifest.json`.
3. Ghim biểu tượng XingchiBot để mở popup. Số phiên bản đang cài nằm cạnh tên Xingchi ở đầu popup, tự lấy từ manifest của extension.
4. Bấm **Thêm tài khoản**, đăng nhập tại trang Xingchi vừa mở và hoàn tất CAPTCHA (tiện ích tự bấm Đăng nhập sau khi CAPTCHA xong trên tab do tiện ích mở). Tiện ích chỉ nhận phiên từ tab đang gắn với bước thêm/kết nối lại; nếu chưa thấy tài khoản chờ xác nhận, bấm **Xác minh đăng nhập**. Không có chức năng dán token thủ công.
5. Kiểm tra ID/email của tài khoản chờ xác nhận trước khi thêm/kết nối lại. Lặp lại cho từng tài khoản.
6. Sau khi bạn xác nhận, tài khoản mới mặc định bật cả **Tự điểm danh hằng ngày** và **Tự spin khi có vé**, hàng đợi được đánh thức ngay; bạn có thể tắt riêng từng mục. Khi kết nối lại tài khoản đã có, tiện ích giữ lựa chọn trước đó. Nút **Bắt đầu tất cả** chạy tuần tự; mỗi tài khoản làm hết phần đã bật rồi bot tự chuyển sang tài khoản tiếp theo.

**Cập nhật từ bản cũ:** giải nén bản mới ghi đè đúng thư mục extension đã nạp, mở `chrome://extensions`, bấm **Tải lại** cho XingchiBot. Không gỡ rồi cài lại vì thao tác gỡ sẽ xóa dữ liệu extension. Token đã xác minh được chuyển một lần từ kho phiên cũ sang kho lưu bền; nếu trình duyệt vừa khởi động mà trang web đã thu hồi phiên thì vẫn cần đăng nhập lại. Lựa chọn mỗi tài khoản được giữ lại.

Khi nâng từ bản chưa lưu trạng thái hoàn thành, lượt kiểm tra đầu tiên vẫn có thể đi qua các tài khoản để ghi nhận đã điểm danh/hết vé; các lượt sau bỏ qua tài khoản đã xong cho tới reset hoặc sự kiện vé phù hợp.

Đăng nhập XingchiAPI dùng chung cookie/localStorage giữa các tab trong cùng hồ sơ Chrome. Khi thêm bằng trang login, việc đăng nhập sẽ đổi phiên website dùng chung giữa các tab. Nhiều tài khoản trong extension không phải cách ly nhiều hồ sơ Chrome.

## Phiên, reset và chạy nền

- **Một tab nguồn (0.5.15):** Thêm tài khoản, Đăng ký nhanh, Đăng nhập lại và Chuyển tài khoản dùng lại một tab do bot tạo, giữ tab sau khi xong. Tab vừa mở có thể chưa có URL đã tải; bot đợi trang nguồn tải xong rồi mới ghi dấu sở hữu, nên chuyển acc 1 rồi acc 2 ngay sau nạp extension vẫn dùng chung tab. Bản ghi cục bộ chỉ gồm ID và mã ngẫu nhiên; phải khớp dấu riêng trong sessionStorage của đúng tab trước khi dùng lại, nên **Tải lại/cập nhật extension** không làm mất dấu tab đã được đánh dấu. Trước khi dọn/cài phiên, kiểm tra lại dấu ngay trong thao tác; marker không chứa credential và được giữ qua bước dọn phiên. Tab đóng, rời website hoặc mất dấu sẽ được thay ở lần thao tác sau; tab bạn tự mở được giữ nguyên.
- **Tab cũ khi cập nhật:** tab do bản 0.5.14 mở nhưng lỗi trước khi ghi dấu, hoặc tab 0.5.13 trở về trước đã mất ID trong kho phiên tạm, không được tự nhận/đóng chỉ dựa trên URL; bạn có thể đóng tab dư cũ một lần và giữ tab bot mới. Khi khởi động hẳn trình duyệt, ID từ phiên Chrome cũ bị bỏ để tránh nhận nhầm ID được tái sử dụng; tab Chrome khôi phục vẫn giữ nguyên và có thể cần đóng bớt. Hai tab hiện tên acc khác nhau có thể là dữ liệu còn trên màn hình; localStorage/cookie của website vẫn dùng chung trong cùng profile.
- Tự nhận phiên chỉ hoạt động khi bạn đang thêm, đăng ký nhanh hoặc kết nối lại bằng tiện ích. Tab, frame và mã của lần kết nối phải khớp; mở website bình thường không tự thêm/kết nối lại. Tài khoản đã xác minh chờ bạn xác nhận không bị phiên tab khác thay thế.
- Bước kết nối có hạn **10 phút**. Khi hết hạn, tiện ích xóa dữ liệu tạm và báo bắt đầu lại bằng **Thêm tài khoản** hoặc **Đăng nhập lại**; không xóa các tài khoản đã lưu.

- Mật khẩu đăng ký chỉ được đọc trong bộ nhớ để điền form đăng ký rồi xóa ngay, không lưu ở đâu. Access/refresh token của tài khoản đã xác nhận nằm trong các khóa riêng của extension (`xingchi.token.*`, `xingchi.refresh.*` trong `chrome.storage.local`, access level `TRUSTED_CONTEXTS`), không có trong metadata, snapshot, broadcast hay log. Phiên đang chờ xác nhận chỉ nằm tạm trong `chrome.storage.session` được giới hạn quyền; hết hạn 10 phút, đóng tab hoặc hoàn tất thì xóa phiên tạm.
- Token là bearer credential lưu tại đĩa trong profile Chrome (không đồng bộ qua tài khoản Google). Trang web cũng lưu phiên của mình trong `localStorage`; khi chuyển tài khoản, extension cài session (access + refresh) của tài khoản được chọn vào trang để đăng nhập lại — thao tác chủ đích khi người dùng bấm chuyển — ngoài ra không lộ token cho trang hay content script. Gỡ tài khoản hoặc xóa dữ liệu extension để tháo toàn bộ.
- ID, nhãn, lựa chọn bật/tắt, thời điểm kiểm tra gần nhất, trạng thái đã điểm danh/hết vé có hạn và dấu intent chưa rõ được lưu cục bộ. Tải lại extension hoặc mở lại Chrome giữ mốc kiểm tra cũ, không đổi thành giờ vừa mở popup. Khi nâng từ bản cũ, mốc này có thể được khôi phục từ phiên hoặc nhật ký đã xác nhận; nếu không còn dữ liệu cũ, bấm **Làm mới** một lần để ghi nhận. Gỡ tài khoản xóa token và metadata của tài khoản đó.
- Số dư chính gần nhất của từng tài khoản được lưu cục bộ và giữ sau khi tải lại extension hoặc mở lại Chrome, kể cả khi tài khoản đã hoàn thành nên hàng đợi bỏ qua. Số dư 0 được giữ đúng, chưa có dữ liệu vẫn là **—**. Việc khôi phục chỉ đọc kho cục bộ và giữ mốc kiểm tra cũ. Nếu bản cũ đã mất dữ liệu, sự kiện phù hợp tiếp theo sẽ điền lại; có thể bấm **Làm mới tất cả** một lần để lấy ngay.
- **Số dư theo sự kiện (0.5.8):** sau mỗi lần bot gửi điểm danh, spin hoặc mở hộp quà, đọc lại profile và cập nhật popup/bảng tổng hợp ngay khi có phản hồi; không tự cộng số tiền thưởng. Nếu POST mất phản hồi vẫn thử đọc số dư nhưng giữ dấu chống gửi lại. Lỗi đọc số dư giữ giá trị cũ và không biến kết quả nhận thưởng thành thất bại; hết phiên/sai ID chỉ vô hiệu hóa tài khoản đó.
- Khi Chrome thấy website đọc profile/thông tin người dùng hoặc hoàn tất POST điểm danh/spin/mở hộp/đổi mã/chuyển quota phù hợp, extension đọc lại profile của các tài khoản đang kết nối bằng phiên đã lưu. Các sự kiện dồn được gộp, sự kiện đến giữa lần đọc được giữ lại. Tài khoản có thể đợi job đang chạy và khoảng cách 2 giây giữa các job, cộng thời gian phản hồi mạng; không hứa tất cả tài khoản đổi đồng thời. Lượt đọc số dư riêng không chạy điểm danh/spin, không đổi mốc kiểm tra toàn bộ/chi phí và không xóa kết quả hay dấu intent cũ.
- **Bắt đầu khi đang cập nhật số dư (0.5.9):** đọc số dư nền không khóa nút **Bắt đầu tất cả/Bắt đầu hàng đợi**, kể cả trong khung quản lý. Khi bấm, hàng đợi được nhận ngay và chạy sau lượt đọc đang bay; bấm lặp không tạo hàng đợi thứ hai. **Dừng** vẫn hủy các bước chưa gửi. Lượt làm mới toàn bộ hoặc thao tác tài khoản khác đang chạy vẫn giữ khóa hiện có.
- **Hai nút popup khi đọc số dư (0.5.13):** **Làm mới** và **Kiểm tra & điểm danh** vẫn bấm được khi tài khoản này hoặc tài khoản khác chỉ đang cập nhật số dư nền; lệnh xếp sau lượt đọc hiện tại, bấm lặp không gửi trùng. Hai nút giữ khóa khi đang chạy tác vụ khác hoặc đang Dừng. Điểm danh vẫn cần bật cho tài khoản, phiên còn hiệu lực và trạm không tắt chức năng này; trước khi nhận, worker kiểm tra trạng thái hôm nay. **Làm mới** chỉ đọc dữ liệu, không tự chạy điểm danh/spin.
- **Vé spin mới (0.5.10):** **Bắt đầu tất cả/Bắt đầu hàng đợi** kiểm tra lại vé cho tài khoản bật Tự spin, kể cả trước đó đã ghi nhận hết vé; giữ mốc điểm danh đã hoàn thành và dấu lượt quay chưa rõ. Sự kiện GET trạng thái vé/điểm danh, tải lại website hoặc alarm kiểm tra vé được xếp vào cùng hàng đợi sau lượt đọc số dư đang bay, không bị hoãn liên tục hoặc mất khi chuyển giữa các tài khoản. Tự làm mới profile/auth-me vẫn chỉ cập nhật số dư, không thay cho sự kiện vé. Không thêm polling spin.
- Extension không tạo lịch thăm dò số dư. Website có thể tự làm mới thông tin người dùng khi đang mở; các request đó cũng là tín hiệu cập nhật (asset đã lưu dùng chu kỳ 60 giây). Sau thanh toán thành công, website đọc lại thông tin người dùng và extension theo sự kiện đó; các request kiểm tra đơn còn chờ không kích hoạt quét số dư. Thay đổi từ thiết bị/ứng dụng khác không gửi sự kiện đến Chrome chỉ được thấy ở sự kiện tiếp theo hoặc khi bấm **Làm mới**. Mở/focus popup và reload vẫn chỉ đọc cache.
- Điểm danh chạy theo ngày lịch của múi giờ nguồn. Mặc định 00:00 Asia/Shanghai (23:00 giờ Việt Nam); mỗi tài khoản có thể chọn Shanghai, Việt Nam hoặc UTC. Nếu trạng thái server trả `next_reset_at` có múi giờ thì dùng mốc đó; nếu không, dùng lựa chọn dự phòng. Alarm one-shot đặt trễ 30 giây sau mốc đổi ngày, không tính 24 giờ từ lúc bật.
- Spin chỉ POST `/lottery/draw` khi GET `/lottery` xác nhận trạm bật, vé là số nguyên dương và chưa chạm giới hạn ngày. `daily_limit: 0` được hiểu là không có giới hạn; mỗi sự kiện chạy tối đa 20 lượt mỗi tài khoản rồi chờ sự kiện sau.
- Hàng đợi xử lý từng tài khoản: điểm danh nếu bật, sau đó spin nếu bật, rồi chuyển tài khoản kế tiếp. Tài khoản đã xác nhận điểm danh và hết vé được bỏ qua trước khi gọi API hoặc hiện đang xử lý; trạng thái này còn sau khi đóng popup hoặc khởi động lại Chrome, và hết hạn khi đến reset. Hết phiên hoặc lỗi ở một tài khoản không chặn tài khoản sau.
- Tự đánh thức khi reset, startup, điều hướng website hoặc GET trạng thái điểm danh/vé phù hợp từ Xingchi hoàn tất. Sự kiện từ website cho phép kiểm tra lại vé đã hết; sự kiện sát nhau được gộp và có thể chờ khoảng 30 giây. Không thăm dò mỗi giờ. Mở/focus popup chỉ đọc trạng thái đã lưu; bấm **Bắt đầu tất cả** để kiểm tra và chạy vé mới ngay theo lựa chọn Tự spin. **Làm mới** vẫn chỉ đọc dữ liệu. Chrome và extension phải đang chạy.
- Trước mỗi POST, bot xác minh danh tính và trạng thái server. Nếu kết quả checkin hoặc spin chưa rõ, lưu dấu chống lặp, không tự gửi lại. Spin chưa rõ cần kiểm tra lịch sử trên Xingchi rồi mới bấm **Tiếp tục spin**. Dừng có thể hủy request đang bay; nếu server đã nhận thì vẫn giữ dấu intent cho đến khi xác minh.
- Token được lưu bền nên đóng/mở Chrome không làm mất phiên của extension; nếu trạm thu hồi phiên (401 hoặc đổi danh tính) extension tự xóa token và báo cần đăng nhập lại. Công tắc và dấu intent chưa rõ được giữ lại.
- Tiện ích giữ cả access và refresh token trong kho riêng (chỉ chuyển sang website khi bạn chủ động chuyển tài khoản) và tự gia hạn phiên khi gặp 401 để automation tiếp tục; refresh token không vào metadata, snapshot, broadcast hay log.

## Tính năng

- Nhiều tài khoản được xác minh bằng ID; thêm qua đăng nhập Xingchi; kết nối lại cùng ID không tạo bản trùng.
- Trạng thái đăng nhập, điểm danh, số dư/quota/chi phí, vé spin và hộp quà theo tài khoản khi API trả trường tương ứng.
- Bật/tắt điểm danh và spin riêng từng tài khoản, chọn múi giờ reset, làm mới và chạy/dừng hàng đợi tuần tự.
- Spin vé sẵn có; mở hộp quà (blind-box) chỉ khi tài khoản được bật tùy chọn này (mặc định tắt), không mua vé, tiêu số dư, đổi mã, tạo/xóa API key, chuyển quota hoặc sửa hồ sơ.
- Các số dư/quota/chi phí giữ đơn vị website trả và cách hiển thị `$`; chưa xác minh tỷ giá hay giá trị tiền nạp, không quy đổi sang VNĐ.

## API key của từng tài khoản (0.5.11)

- Trong popup, bảng tổng hợp và danh sách **Quản lý tài khoản**, mở phần **API key** rồi bấm **Tải danh sách**. Tiện ích chỉ đọc các khóa đã có, hiển thị từng khóa theo tên/ID và trạng thái, có chuyển trang; không tự tạo, sửa hoặc xóa khóa.
- Bấm **Hiện** ở đúng khóa cần dùng, sau đó **Sao chép**. Sao chép chỉ bật khi khóa đang hiện, chỉ ghi đúng khóa đó vào clipboard qua lần bấm của bạn; thông báo thành công/thất bại không chứa khóa. Bấm **Ẩn** để che ngay.
- Khóa tự che sau tối đa **30 giây**, khi rời/ẩn tab, mất focus, đóng khung quản lý, thu gọn/lọc bỏ tài khoản, gỡ/kết nối lại hoặc Dừng. Phản hồi cũ bị bỏ khi khung xem hoặc phiên tài khoản đã thay đổi. Mở lại hoặc Hiện lần sau đọc mới, không lấy từ cache khóa.
- Worker dùng phiên riêng đã lưu, xác minh ID tài khoản và quyền sở hữu key; chỉ trả khóa được chọn cho đúng trang extension đã yêu cầu. Danh sách API có thể trả khóa đầy đủ từ server nhưng tiện ích loại bỏ trước khi trả metadata cho giao diện. Khóa không được đưa vào snapshot/broadcast/nhật ký/thông báo hay kho local/session của tiện ích; chỉ hiện tạm ở đúng khung được chọn. Mở/focus, cập nhật số dư và automation không tự tải khóa.
- Không thêm quyền clipboard hoặc dependency. **Ẩn khóa không xóa clipboard/lịch sử clipboard của hệ điều hành.** Người đang nhìn màn hình hoặc có quyền kiểm soát profile Chrome/DevTools vẫn có thể đọc khóa khi bạn chủ động hiện; ẩn/hiện không thay cho khóa máy hoặc quyền truy cập profile.

## Bảng tổng hợp, nhật ký và cảnh báo

- Từ popup, bấm **Bảng tổng hợp · Nhật ký & cảnh báo** để mở tab riêng. Tìm theo nhãn/ID/email, lọc trạng thái hoặc sắp xếp tài khoản; **Quản lý tài khoản** mở khung ngay trong bảng tổng hợp để thêm/kết nối lại và đổi lựa chọn tự động.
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

`npm test` chạy với ID và token tổng hợp, không gọi API production. `npm run package` trên Windows tạo `dist/XingchiBot-0.5.15.zip`, kiểm tra version khớp manifest/package, danh sách file và từng byte trong ZIP, rồi in SHA-256.

ZIP gồm các tệp runtime, dashboard, mô-đun nhật ký/cảnh báo, icon và README theo allowlist `tools/runtime-files.mjs`; không kèm dữ liệu tài khoản, test, nghiên cứu hoặc công cụ phát triển. Kết quả kiểm tra từng lớp được lưu trong `docs/QA.md`; hợp đồng 0.3.0 ở `docs/UPDATE-0.3.0.md`. Kiểm thử trình duyệt tổng hợp có thể chạy bằng `tools/browser-smoke.py` với Python Playwright và Chromium; nó dùng profile riêng, chặn hostname production và thay fetch của worker bằng fixture, không kiểm chứng API/tài khoản thật.
