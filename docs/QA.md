# XingchiBot — biên bản kiểm tra

Bản ghi 0.1.0 dưới đây được lập ngày 27/11/2026 từ tệp lúc đó có tại `E:\GitHub\xingchibot`; thời điểm ghi nhận chưa có metadata Git. Với bản 0.2.0, source đang ở checkout Git có thay đổi chưa commit. SHA-256 của gói xác định chính xác artifact được xác minh trong từng bản ghi.

## Bản 0.5.1 — 09/12/2026

### Sửa 3 lỗi P0 đã tái hiện + tài liệu khớp runtime
- **Không dùng refresh token nhầm người khi chuyển tài khoản (P0-1):** `switchSourceAccount` giờ cài cả `auth_token` VÀ `refresh_token` của tài khoản đích (và xoá refresh cũ nếu tài khoản đích chưa có) để site không bao giờ ghép access mới với refresh người khác; `refreshSession` gọi `/user/profile` sau `/auth/refresh` và nếu access mới không thuộc account thì xoá refresh + báo `IDENTITY_MISMATCH` (không dùng tiếp). Thêm test: chuyển tài khoản cài cặp access+refresh đúng, thay refresh cũ.
- **Không tự thêm/bật tài khoản mà không xác nhận (P0-2):** bỏ hẳn nhánh auto-add trong `autoDetectToken` (không còn `autoConfirm`); `addAccount`/`registerAccount` không tự confirm; `confirmAccount` mặc định tài khoản mới **disabled** (khớp UI "chưa bật tự động"), người dùng bật qua popup. Test: đăng ký → chỉ pending, chưa add; confirm → add nhưng disabled. `add` helper trong test set enabled/spinEnabled rõ ràng.
- **login-helper chỉ tự bấm trên tab do extension mở (P0-4):** worker báo tab nào là tab `/login` do extension mở (`login:autosubmit-check`, `extensionLoginTabs`); helper chỉ tự bấm khi được xác nhận, không bấm trên `/login` người dùng mở thường. Test: helper false/no-response → không bấm; worker chỉ true cho tab extension mở; reload/`/dashboard` thì dọn nhánh tab.
- **Tài liệu khớp runtime:** README sửa 5 điểm — mật khẩu đăng ký chỉ đọc RAM rồi xóa (không lưu); chuyển tài khoản chủ đích cài session access+refresh vào trang; giữ refresh + tự gia hạn 401; blind-box là opt-in mặc định tắt; auto-submit chỉ trên tab extension mở.

### Kiểm tra tự động
- `npm test`: **PASS — 160 bài** (156 cũ + 4 mới; cập nhật expectation cho hành vi mới: tài khoản mới bắt đầu disabled, không auto-add, helper gated). 0 lỗi.
- `npm run check`: **PASS** — version 0.5.1 khớp package/manifest, 3 content script, cú pháp hợp lệ.
- `npm run package`: tạo `dist/XingchiBot-0.5.1.zip`, kiểm tra version/danh sách/byte từng mục.
- Kiểm tra ZIP độc lập (Python `zipfile`): 15 entry, CRC hợp lệ, từng entry khớp byte source, không test/research/.env/node_modules; marker fix có trong zip.
- Gói: `dist/XingchiBot-0.5.1.zip`, 63.379 bytes; SHA-256 `ccb79be7de05623220883c2e0263a040555c309ccc931915d24b9b06ea05a8b5`.

### Chưa chạy live / cần người dùng xác nhận
- Agent không có Chrome/account thật. Cần xác nhận live: (a) chuyển tài khoản không còn để site giữ refresh người cũ; (b) đăng nhập lại vẫn tự bấm sau captcha trên tab do extension mở; (c) `/login` mở bình thường không bị tự bấm; (d) tài khoản mới thêm/xuất hiện ở trạng thái tắt, bật được trong popup.

## Bản 0.5.0 — 08/12/2026

### Kiểm tra tự động
- `npm test`: **PASS — 156 bài**, 0 lỗi, 0 bỏ qua. 6 bài mới (`tests/login-helper.test.mjs`) phủ login-helper: không bấm khi captcha chưa xong (submit còn disabled); bấm đúng 1 lần sau captcha + form điền; bấm qua sự kiện input; không bấm khi thiếu mật khẩu; chống gửi trùng; không chạy trên trang không phải /login. Phủ luồng đăng nhập lại: nút "Chuyển tài khoản" thành "Đăng nhập lại" theo session; reconnect qua tab nguồn (giữ token/refresh); bỏ qua tab nguồn cũ (401) và fallback /login; bỏ qua login account khác khi đang re-login.
- `npm run check`: **PASS** — version 0.5.0 khớp package/manifest, quyền không tăng, manifest có đúng 3 content script (site-bridge/register-helper/login-helper) và cú pháp hợp lệ.
- `npm run package`: **PASS** — tạo `dist/XingchiBot-0.5.0.zip`, kiểm tra version khớp, danh sách file và byte từng mục.
- Kiểm tra ZIP độc lập (Python `zipfile`): **PASS** — đúng 15 entry, CRC hợp lệ, từng entry khớp byte source, không có test/research/.env/node_modules; có `login-helper.js`, `register-helper.js`, `README.md`, `dashboard.css`, `popup.css`.
- `git diff --check`: sạch (exit 0).
- Gói: `dist/XingchiBot-0.5.0.zip`, 62.580 bytes; SHA-256 `636137c01bebc17c5d1d499cb37f43322c433be68b6dfc4502754b5189972198`.

### Sửa: tự bấm Đăng nhập sau CAPTCHA (`login-helper.js`)
- **Triệu chứng:** "vừa thử đăng nhập lại acc ... không tự sign in khi tôi hoàn thành captcha".
- **Nguyên nhân (đọc source `LoginView`):** nút submit bị chặn cho tới khi có token CAPTCHA (`disabled: A.value || O.value && !R.value`). Callback `onVerify` chỉ lưu token, không tự submit → sau captcha mà người dùng không bấm "Đăng nhập" thì không có request login để extension reconnect.
- **Sửa:** `login-helper.js` (content script trên `/login*`) chờ email + mật khẩu đã điền VÀ nút submit đã bật (captcha + thỏa thuận + cài tải xong) rồi tự bấm Submit. **Event-driven**: `input`/`change` + `MutationObserver` (attribute `disabled`/childList) + debounce 600ms — không `setInterval`. Không điền mật khẩu, không giải captcha; chỉ bấm Submit khi form đã điền + captcha xong. Đăng ký trong manifest trên `/login*`.
- **Nhận diện đúng tài khoản:** helper chỉ bấm Submit trên form đang ở (không tự điền/bấm account). Token do site-bridge đọc, `autoDetectToken` định tuyến: khớp `reloginTarget` → reconnect account đó; account mới → pending/auto-confirm; account khác khi re-login → bị bỏ qua (có test). Nhận diện dựa trên `/user/profile`, không dựa vào helper.
- **Kiểm tra:** 6 bài mới ở trên; `npm test` 156 pass, `npm run check` pass.
- **Chưa chạy live:** agent không có Chrome/account và không giải captcha thật. Cần người dùng xác nhận: đăng nhập lại 1 acc, sau khi giải captcha helper tự bấm Submit và extension phải reconnect đúng account (không nhầm account mới/khác).

### Restyle UI theo trang nguồn (popup + dashboard)
- **Mã nguồn (computed style):** body `#f9fafb`, ink `#111827`, muted `#6b7280`, line `#e5e7eb`, primary teal `#0d9488`; input/button trắng, radius 12px; card radius 16px; body 14px; system-ui.
- **Áp dụng:** `popup.css`/`dashboard.css` tokens light+dark (dark: bg `#111827`, surface `#1f2937`, primary `#14b8a6`, text trên primary là `#111827` để giữ contrast); radius 12/16; 14px; `theme-color` dashboard; badge service-worker `#0d9488`; override dark cho `.button.primary`/`.brand-mark` (text tối trên nền teal).
- **Kiểm tra:** `verify_ui.py` (Playwright) computed style light+dark **PASS**; `check_overflow.py` không tràn trang ở 480/400 (popup) và 1440/900/640/390 (dashboard) **PASS**.
- **Chưa eyeball live:** agent không xem được ảnh chụp local; nên mở Chrome/Cent Browser xem mắt. Không đổi JS/ID/hành vi.

### Trạng thái live
- Đăng nhập lại / chuyển tài khoản / điểm danh / sống sót qua restart: **người dùng báo thành công** (theo ghi chú trước).
- Luồng captcha→Submit→reconnect (login-helper): **CHƯA chạy live** (xem trên).
- Restyle UI: verified bằng computed style; **chưa eyeball live** (mở Chrome xem).
- Browser smoke: **không gate release** — `tools/browser-smoke.py` dừng ở check giả định cũ (line 99, default OFF/ON) và không phủ login-helper; gate release là `npm test` 156 + `npm run check` + `npm run package` + verify ZIP độc lập (đều PASS).

### Còn lại
- Spin (rút/blind-box) — chưa test. Đây là mống mắt live duy nhất chưa cover.

## Bản 0.4.0 — 07/12/2026

### Kiểm tra tự động
- `npm test`: **PASS — 150 bài**, 0 lỗi, 0 bỏ qua. Phủ luồng đăng nhập lại: nút "Chuyển tài khoản" đổi thành "Đăng nhập lại" theo trạng thái session; reconnect qua tab nguồn (giữ token/refresh, không mở tab login); mở tab /login sạch và chờ người dùng tự đăng nhập rồi reconnect (tiện ích không tự điền/bấm đăng nhập); bỏ qua tab nguồn cũ (401) và fallback /login thay vì hủy; bỏ qua login của account khác khi đang re-login.
- `npm run check`: **PASS** — version khớp package/manifest (0.4.0), quyền không tăng, cú pháp hợp lệ.
- `npm run package`: **PASS** — tạo `dist/XingchiBot-0.4.0.zip`, kiểm tra version khớp, danh sách file và byte từng mục.
- `git diff --check`: sạch; không credential hardcode/lỗi kết thúc dòng. Xác minh README trong ZIP đã tham chiếu 0.4.0 (không còn 0.3.2).
- Gói: `dist/XingchiBot-0.4.0.zip`, 61.051 bytes; SHA-256 `3990d9c3dcff11e93fb18e09d3a940a27139d5e66d4141f43157485df1001096`.

### Trạng thái live
- Đăng nhập lại trên tài khoản thật: **CHƯA chạy trong lượt này**. Người dùng đã xác nhận trên Chrome: bấm "Đăng nhập lại" mở trang /login và KHÔNG tự điền email/pass hay bấm đăng nhập (đúng thiết kế). Chưa xác nhận live việc reconnect sau khi đăng nhập thủ công (bài test A phủ bằng mô phỏng).
- Test dùng ID/token tổng hợp và site/API được mô phỏng — không xác nhận transport/API Xingchi thật.
- Browser smoke (Playwright/Chromium): **NOT RUN** (Playwright chưa cài). UI popup/worker được phủ bằng test mô phỏng DOM thật + test worker.

### Nghiệm thu live còn lại
- Cài 0.4.0, thêm/mở một tài khoản, để hết phiên, bấm "Đăng nhập lại": xác nhận mở /login sạch (không tự đăng nhập), rồi đăng nhập thủ công — account phải tự chuyển "Đã kết nối" và giữ session sau khi đóng/mở Chrome.

## Bản 0.3.0 — 05/12/2026

### Bằng chứng tự động và trình duyệt

- `npm test`: **PASS — 124 bài**, 0 lỗi, 0 bỏ qua; test dùng ID/token tổng hợp, không gọi production.
- `npm run check`: **PASS** — version package/manifest khớp 0.3.0, quyền bắt buộc không tăng, `notifications` là tùy chọn, mọi JavaScript runtime hợp lệ và tài nguyên đóng gói tồn tại.
- `git diff --check`: **PASS**; quét các dòng runtime mới không thấy gán HTML động, eval/Function động hoặc credential hardcode theo các mẫu đã kiểm tra. Đây không phải chứng nhận bảo mật toàn diện.
- **Chromium 153.0.8010.12, extension thật, profile thử nghiệm riêng: PASS — 25 kiểm tra.** Bao gồm thêm/xác nhận hai tài khoản bằng token tổng hợp, xóa ngay input token, mặc định không bật automation, mở dashboard từ popup, tìm/sắp xếp không gọi API, refresh-all chỉ GET và xử lý đủ tài khoản, số tổng hợp, badge native, cảnh báo mặc định tắt, giữ cài đặt chưa lưu, không có token trong state, journal, hủy/xác nhận xóa, không tràn trang ở 1440px/390px, không có lỗi JavaScript.
- **Đóng hẳn tiến trình Chromium rồi mở lại cùng profile: PASS** — hai tài khoản vẫn kết nối, journal và cài đặt cảnh báo còn nguyên. Dashboard mở lại không gọi upstream. Không nhầm worker restart với browser restart.
- API trong bài Chromium được thay bằng fixture tại `worker.fetch`; hostname production bị chặn. Kết quả này xác nhận luồng extension/storage/DOM, **không** xác nhận transport hoặc API Xingchi thật.
- Script tái chạy: `tools/browser-smoke.py`; báo cáo và ba screenshot desktop/mobile/popup tại `research/evidence/v0.3-browser/` (evidence được gitignore, không vào ZIP).
- Review code độc lập phát hiện hai lỗi thực ở đường phục hồi spin: nó có thể chạy điểm danh ngoài ý muốn; và một giá trị prize hoặc usage tuần có thể cho phép POST tiếp trước khi GET xác nhận allowance vé/ngày. Cả hai đã được tái hiện bằng test đỏ, sửa tại worker rồi chạy xanh; ba test bao phủ prize-index, prize-kind và usage-tuần với quota hàng ngày còn stale. Chưa coi báo cáo static ban đầu là review lại bản sửa cuối.

### Artifact

- `npm run package`: **PASS**; package dùng `tools/runtime-files.mjs` làm allowlist.
- Kiểm tra ZIP độc lập bằng Python `zipfile`: **PASS** — đúng **13 entry**, CRC hợp lệ, từng entry khớp byte source, không có fixture credential tổng hợp; có đầy đủ dashboard, `insights.js` và PNG 128px.
- Gói: `dist/XingchiBot-0.3.0.zip`, **51.175 bytes**.
- SHA-256: `ffa050f50e9d3c3bfa2386f7199936fdd7c3a9f2b576b5e108c5633a814d3fde`.
- Source chưa commit/push; không phát hành lên Chrome Web Store trong lượt này.

### Giới hạn live và bước nghiệm thu còn lại

- **NOT RUN:** thêm/làm mới tài khoản production trên bản 0.3.0; checkin thật, spin thật, hàng đợi hai tài khoản thật; popup thông báo desktop và quyền hệ điều hành thực tế. Các lượt production của bản cũ phía dưới không chứng minh bản 0.3.0.
- Cập nhật ghi đè đúng thư mục đã nạp rồi bấm **Tải lại**, không gỡ extension. Giữ các công tắc tự động tắt để kiểm tra đọc trước.
- Thêm/kết nối một tài khoản thật, đối chiếu ID và số liệu qua **Làm mới**; đóng Chrome hoàn toàn, mở lại và xác nhận tài khoản vẫn kết nối. 401/thu hồi phiên phải báo đăng nhập lại, không gọi đó là mất cấu hình.
- Mở **Bảng tổng hợp · Nhật ký & cảnh báo**, kiểm tra **Làm mới tất cả** không claim/spin; đặt ngưỡng số dư để đối chiếu badge. Nếu muốn desktop, bật trực tiếp và cấp quyền Chrome/OS, đối chiếu giờ yên lặng.
- Chỉ bật checkin/spin thật khi chủ tài khoản chủ động lựa chọn; kiểm tra nguồn trước khi tiếp tục một kết quả chưa rõ. Không suy luận test giả lập thành giao dịch thật thành công.

## Bản 0.1.0 — Kiểm tra trên máy

- `npm test`: **PASS** — 37 bài đạt, 0 bài lỗi, mã thoát 0.
- `npm run check`: **PASS** — manifest MV3, quyền truy cập, phạm vi website,
  khai báo content script và cú pháp JavaScript hợp lệ, mã thoát 0.
- `npm run package`: **PASS** — tạo ZIP và kiểm tra đủ bảy mục: sáu tệp chạy
  tiện ích cùng README, mã thoát 0.
- Gói: `dist/XingchiBot-0.1.0.zip`, SHA-256
  `181b677ff91ce6728a94d17a084251de272376f15c8afacfed25ae6b6fe74972`.
- Đã so sánh từng byte giữa các mục trong ZIP và các tệp nguồn được đóng gói.

Các bài test dùng ID và thông tin phiên giả lập, không gọi XingchiAPI thật.
Phạm vi gồm tách dữ liệu tài khoản, thứ tự hàng đợi, nhãn trùng, danh tính
thay đổi, hết phiên, dừng thao tác, không gửi lại ngay khi kết quả POST chưa
rõ, lọc dữ liệu đưa ra giao diện và ngăn thông tin phiên xuất hiện trong
dữ liệu công khai của tiện ích.

## Trạng thái kiểm tra thực tế

- Cài vào Chrome: **NOT RUN — chưa chạy**.
- Điểm danh bằng tài khoản thật: **NOT RUN — chưa chạy**; tài khoản được khảo
  sát trước đó đã nhận điểm danh trong ngày.
- Chạy hàng đợi với hai tài khoản thật: **NOT RUN — chưa chạy**.
- Kết luận QA độc lập của Rigel: **chưa nhận được**.

Bản này đã được kiểm tra mô phỏng và đóng gói trên máy. Khả năng chạy nhiều
tài khoản trên website thật còn chưa được xác minh. Không dùng các bài test
mô phỏng để kết luận toàn bộ luồng thực tế đã đạt.

## Kiểm thử trực tiếp bổ sung — 28/11/2026

- Đã đọc Dashboard đang đăng nhập trên `xingchiapi.com` trong Cent Browser.
- Website xác nhận `Claimed today`, nút `Claimed today` bị khóa; thông báo hiển thị `Checked in — 300 quota added`. Dashboard ghi 8 lần điểm danh, tổng 2.400 quota.
- Kiểm tra này xác nhận trạng thái đọc live của website. Không gửi POST điểm danh vì tài khoản đã nhận hôm nay; không thể coi thông báo này là kết quả do XingchiBot tạo.
- Chưa hoàn tất kiểm thử popup extension: tab `chrome://extensions` là trang nội bộ và giao diện điều khiển hiện tại không cho phép claim tab đó; cửa sổ Cent Browser cũng không thể điều khiển qua target native đã cung cấp. Vì vậy chưa xác nhận extension được nạp, chưa chạy Làm mới trong popup và chưa đối chiếu số liệu extension với Dashboard.
- Kết luận live: website session **PASS (read-only status)**; extension UI/API **NOT RUN**; thao tác claim thật **NOT RUN**.

## Kiểm tra cài đặt sau khi được chủ tài khoản cho phép — 28/11/2026

- Người dùng đã đồng ý nạp source từ `E:\GitHub\xingchibot` vào Cent Browser để kiểm thử, với giới hạn không gửi điểm danh mới nếu đã nhận trong ngày.
- Chưa cài được qua phiên điều khiển: CUA liệt kê cửa sổ Dashboard của Cent Browser nhưng từ chối gắn điều khiển do không khớp chủ sở hữu cửa sổ; phiên Chrome DevTools riêng chỉ có `about:blank`. Không có bằng chứng extension được nạp hoặc popup được mở.
- Trạng thái extension live vẫn **NOT RUN**. Gói source đã kiểm tra vẫn sẵn sàng tại `dist/XingchiBot-0.1.0.zip`; việc xác minh luồng account-add cần tiếp tục khi có quyền điều khiển giao diện trình duyệt.

## Bản sửa 0.1.1 — 30/11/2026

### Nguyên nhân đã tái hiện và sửa

- Cent Browser trên máy có `chrome.storage.session.setAccessLevel` nhưng không có `chrome.storage.local.setAccessLevel`. Bản 0.1.0 gọi cả hai nên khởi tạo thất bại. Bản sửa kiểm tra khả năng hỗ trợ trước khi gọi setter của local; bảo vệ session vẫn bắt buộc, không chuyển token sang local.
- Mở `popup.html` trong tab riêng bị từ chối với `UNTRUSTED_SENDER` do kiểm tra `sender.tab`. Bản sửa xác minh đúng extension ID và chính xác URL `popup.html`, vẫn từ chối website, extension khác và các tài nguyên khác trong extension.
- Bốn bài kiểm thử bổ sung bao phủ hai trường hợp tương thích, từ chối hoạt động khi thiếu bảo vệ session và giới hạn nguồn gửi. Đã tái hiện các bài lỗi trước khi sửa rồi kiểm tra lại sau khi sửa.

### Kiểm tra trình duyệt

- Cent Browser 5.2.1168.83, hồ sơ thử nghiệm riêng, chế độ headless: **PASS**. Nạp extension thật; chạy popup, tab đăng nhập, content script, xác minh ID, lưu tài khoản, làm mới và điểm danh với phản hồi API giả lập. Chạy lại sau khi đã nhận không tạo POST thứ hai. Không gọi API production trong bài thử này.
- Chromium 153 headless, hồ sơ riêng: cùng luồng kiểm tra **PASS**, không lỗi JavaScript ở popup.
- Cent Browser đang dùng: đã xác minh bản cài lấy source từ `E:\GitHub\xingchibot`, tải lại lên **0.1.1**, trạng thái **ENABLED**, không có lỗi manifest hoặc cảnh báo cài đặt.
- Luồng live: **PASS** — mở giao diện extension, dùng phiên website đã đăng nhập để xác minh danh tính, xác nhận tài khoản và bấm Làm mới. Giao diện báo `Đã làm mới dữ liệu tài khoản.`, tài khoản đã kết nối, chưa điểm danh hôm nay, không báo hết phiên.
- Tự điểm danh của tài khoản mới vẫn **tắt**; chưa gửi POST điểm danh trên tài khoản thật trong lần kiểm tra này. Lượt claim thật và hàng đợi nhiều tài khoản thật vẫn **NOT RUN**; không dùng kết quả giả lập để khẳng định các mục này đã kiểm thử live.

## Bản 0.2.0 — 30/11/2026

### Kiểm tra tự động

- `npm test`: **PASS** — 83 bài đạt, 0 bài lỗi, mã thoát 0.
- `npm run check`: **PASS** — manifest MV3, quyền tối thiểu, version khớp package, phạm vi origin và cú pháp JavaScript hợp lệ.
- `npm run package`: **PASS** — tạo ZIP, kiểm tra đủ bảy mục và so byte từng mục với source.
- Xác minh archive độc lập: **PASS** — đúng bảy entry, hash từng entry khớp source, không có credential tổng hợp trong artifact.
- Review độc lập vùng reset/alarm, spin intent, phục hồi worker, UI trạng thái nested: **không thấy lỗi có thể tái hiện**.
- Gói: `dist/XingchiBot-0.2.0.zip`, 27.729 bytes; SHA-256
  `fa5a2f56e3d729bf526b7dbb3c4ad3037f4c102ef04c49ae242d569e57e7a690`.
- Test dùng ID/token tổng hợp, không gọi API production. Phủ timestamp reset ISO hợp lệ/không hợp lệ, fallback timezone, lưu và phục hồi intent an toàn, queue và alarm, tùy chọn tài khoản, rotation khi hết việc/lỗi, giới hạn spin, nhập thủ công và bảo vệ secret.

### Trạng thái live

- Nạp bản 0.2.0 vào Chrome/Cent Browser: **NOT RUN** trong lượt cập nhật này.
- Checkin thật và spin thật: **NOT RUN**. Không có kết luận thành công live từ mô phỏng.
- Sự kiện website: worker chỉ nghe metadata GET hoàn tất từ origin Xingchi theo initiator/status/path cho phép; không đọc body/token.

### Sửa trước khi release 0.2.0: phiên sống sót qua khởi động lại

- **Triệu chứng người dùng báo:** đã thêm tài khoản, sang ngày hôm sau phải thêm lại.
- **Nguyên nhân tái hiện:** token chỉ được lưu trong `chrome.storage.session`. Chrome xóa kho session khi trình duyệt thoát, nên mỗi lần mở Chrome extension mất phiên dù metadata (ID, nhãn, công tắc) vẫn còn trong `chrome.storage.local`. Test mô phỏng khởi động lại đã cố định hành vi cũ: trạng thái `needs-login` và token không tồn tại sau khi chỉ còn metadata.
- **Sửa gốc:** token được lưu trong kho riêng của extension (`xingchi.token.*` trong `chrome.storage.local`) với access level `TRUSTED_CONTEXTS`, không nằm trong metadata, snapshot, broadcast hay log. Khi khởi động, token còn trong session của bản cũ được migrate một lần; bản bền hơn được ưu tiên, token session cũ bị xóa. Gỡ tài khoản, 401 và đổi danh tính vẫn xóa token. Trang web đã lưu cùng bearer token trong `localStorage` của mình, nên extension không tạo lớp rò rỉ mới; đánh đổi đã ghi trong README/DESIGN.
- **Kiểm tra tự động:** `npm test` **PASS — 84 bài**, 0 lỗi. Thêm bài migration session→local và bài khởi động lại giữ phiên mà không cần đăng nhập lại; cập nhật các bài cũ để khẳng định token nằm đúng kho riêng và không lọt vào payload công khai. `npm run check` **PASS**.
- **Chưa chạy live:** vẫn **NOT RUN** — cần cài bản mới, thêm một tài khoản, đóng Chrome hoàn toàn rồi mở lại: tài khoản phải hiện "Đã kết nối" và không phải thêm lại. Nếu trình duyệt vừa mở mà trang web đã thu hồi phiên, extension sẽ báo "Hết phiên" và cần đăng nhập một lần; đó là hành vi của trang, không phải mất cấu hình.
- **Không dùng kết quả mô phỏng** để khẳng định checkin/spin thật thành công.
- **Gói release:** `dist/XingchiBot-0.2.0.zip`, 28.425 bytes; SHA-256 `413bff90ee2c10a1bf16d50bade2a18780ae4c51fff3269d80e2313a7e3c79e2`. Kiểm tra độc lập: đúng 7 entry, từng file runtime khớp byte với source (`service-worker.js`, `popup.js`, `popup.html`, `popup.css`, `manifest.json`, `site-bridge.js`).


## Bản 0.5.2 — 09/12/2026 (dashboard quản lý inline + mở popup đúng cách)

### Tình huống người dùng báo
- Mở dashboard, nhấn vào danh sách tài khoản/quản lý thì điều hướng sang `popup.html` như một tab đầy đủ (mất dashboard), thay vì quản lý trong dashboard hoặc mở popup thật.

### Đã sửa
- `dashboard.js` thêm `openManager()`: mở popup thật qua `chrome.action.openPopup()` (giữ tab dashboard); chỉ fallback sang `window.open('popup.html','_blank')` trên Chrome cũ không có openPopup. Bỏ mọi `href="popup.html"` trong dashboard (header, trạng thái rỗng, footer, cảnh báo) → đổi thành nút gọi `openManager()`.
- `dashboard.js` `renderAccount`: thêm toggle inline **Tự điểm danh** (`account:toggle`) và **Tự spin** (`account:automation`) trên mỗi thẻ tài khoản — quản lý phổ biến không cần popup; nút khoá khi đang thao tác/không kết nối, trạng thái đồng bộ từ snapshot worker (hủy cục bộ nếu thất bại).
- `dashboard.js` `renderAlerts`: nút "Quản lý" của cảnh báo mở popup thật thay vì `<a href="popup.html">`.
- `dashboard.html`: 3 nút quản lý (header/trạng thái rỗng/footer) chuyển từ `<a href="popup.html">` sang `<button id="manage-*">`; version eyebrow `0.3` → `0.5.2`.
- `dashboard.css`: style cho `.account-toggles/.toggle-item/.footer-link`.

### Kiểm tra tự động
- `npm test`: **162/162 pass** (trước 160). Thêm 2 bài dashboard: (1) mở quản lý gọi `chrome.action.openPopup`, không nhảy tab/`popup.html`, không toggle tài khoản; (2) toggle tự điểm danh/tự spin gửi `account:toggle`/`account:automation` đúng accountId.
- `npm run check`: PASS. `npm run package`: PASS.
- Xác minh archive độc lập: `dist/XingchiBot-0.5.2.zip`, 63.947 bytes, SHA-256 `29214634094104da1beef776d8cd999134ad5faae72fe8e1c4c3584f2952fa03`, 15 entry, CRC OK, 0 lệch byte, version 0.5.2, không file dev.

### Trạng thái live / cần người dùng xác nhận
- Cài 0.5.2, mở dashboard: bấm toggle trên thẻ tài khoản → trạng thái đổi, dashboard còn nguyên (không nhảy popup); bấm "Quản lý tài khoản" → mở cửa sổ popup thật (không chuyển tab). Chưa chạy live trong lượt này (môi trường agent không có Chrome/account).
