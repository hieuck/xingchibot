# Thiết kế bộ tài liệu release và security XingchiBot

Ngày: 12/12/2026, Asia/Saigon.
Trạng thái: **ĐÃ ĐƯỢC CHỦ REPO DUYỆT NGÀY 12/12/2026** qua lựa chọn **Duyệt, hoàn thiện và lưu Git**. Cho phép agent soạn trực tiếp, review/kiểm chứng rồi commit/push tài liệu và bật GitHub Private vulnerability reporting sau khi hoàn thiện. Reviewer độc lập đã đọc cả giới hạn privacy bổ sung và không còn câu hỏi quan trọng. Việc duyệt không tự chứng minh kênh đã bật hoặc sản phẩm đã đạt security gate.

## Mục tiêu và ranh giới

Người tải tìm được lịch sử thay đổi, cách dữ liệu/credential được xử lý và nơi báo lỗ hổng riêng tư. Người phát hành có thủ tục và mẫu bằng chứng gắn đúng candidate theo [quy chuẩn đã duyệt](2026-12-12-release-policy-design.md). Công tác này chỉ tài liệu và kênh báo lỗi GitHub, không phải audit chứng nhận sản phẩm hoặc triển khai gate mới.

Giữ nguyên source/runtime, quyền, dependency, giấy phép và manifest/package version; không build lại ZIP, dời tag, sửa asset/notes v0.5.15 hoặc tạo release mới. [README](../../../README.md) thuộc [allowlist ZIP](../../../tools/runtime-files.mjs), nên không sửa ở lượt này. Liên kết điều hướng đặt trong tài liệu mới và [AGENTS](../../../AGENTS.md); cập nhật README chỉ khi chuẩn bị candidate sau có kiểm artifact phù hợp.

## Các cách đã cân nhắc

- **Bộ tài liệu gọn + báo lỗi riêng tư — chủ repo đã chọn:** changelog, security, privacy và hướng dẫn release tách theo người đọc; giữ bằng chứng tại QA. Dễ tìm, cần kiểm liên kết và tránh lặp quy tắc.
- **Gộp README và Release notes:** ít tệp hơn, nhưng lịch sử/quy trình/bảo mật trộn nhau và README nằm trong runtime allowlist. Không được chọn.

## Nguồn thông tin và nội dung

| Tài liệu | Sở hữu nội dung | Quy tắc biên soạn |
| --- | --- | --- |
| `CHANGELOG.md` mới tại root | Lịch sử thay đổi hướng người dùng | Mục chưa phát hành cho thay đổi tài liệu; v0.5.15 dẫn release/tag đã công bố. Các phiên bản cũ chỉ ghi từ QA/Git, phân biệt bản đóng gói nội bộ với release công khai; không bịa tag, ngày công bố hoặc chứng nhận bảo mật. Phần lịch sử chưa đủ bằng chứng được nêu rõ. |
| `SECURITY.md` mới tại root | Báo lỗ hổng và cách phối hợp xử lý | Dùng `https://github.com/hieuck/xingchibot/security/advisories/new`; nêu chỉ hoạt động sau bật/xác minh. Không đăng chi tiết khai thác/credential công khai. Mẫu báo cáo gồm version/browser, tác động, bước tái hiện tổng hợp và cách giảm tác động. Tiếp nhận báo cáo mọi bản; tập trung sửa ở bản ổn định mới nhất, không tự cam kết backport/SLA/thưởng. Chính sách hỗ trợ không là tuyên bố bản đó an toàn hoặc đạt chuẩn mới. |
| `docs/PRIVACY.md` mới | Dữ liệu, luồng truyền và giới hạn | Mô tả theo source: token/refresh lưu riêng trong storage.local, metadata/số dư/intent và lịch sử cục bộ; pending session 10 phút, API key chỉ hiện tạm tối đa 30 giây và clipboard không tự xóa, mật khẩu đăng ký tạm trong form/bộ nhớ. Chỉ ra luồng gửi credential tới XingchiAPI/website do thao tác đăng nhập/chuyển tài khoản; kênh GitHub nhận báo cáo là dịch vụ riêng. Không có app encryption/vault hoặc cam kết không gửi dữ liệu. Gỡ tài khoản không tự thu hồi phiên server, xóa website storage, clipboard, backup hoặc dấu vết do OS/browser giữ. |
| `docs/RELEASING.md` mới | Thủ tục thao tác và mẫu Release notes | Dẫn REL-01..10 thay vì lập bộ chuẩn thứ hai; lệnh hiện có, native Chrome/Edge/toolbar, chủ repo kiểm live, nguồn/ZIP/scan/rollback, nháp/tải lại/công bố/tải public. Không bịa lệnh native hoặc đánh dấu đã kiểm. Mẫu notes hướng người tải: thay đổi, security đã có thể công bố, cập nhật giữ dữ liệu, hỗ trợ đã kiểm, giới hạn, hash/size/source và giấy phép. |
| [QA](../../QA.md) hiện có | Registry TEST-ID và biên bản theo candidate | Thêm mẫu trống có trạng thái mặc định NOT_RUN; receipt chứa version/commit/hash/browser/time/test-ID/review/findings/live/upgrade/recovery/remote. Tách quyết định trước công bố với receipt public sau công bố để không cần một bằng chứng chưa thể tồn tại. Giữ nguyên lịch sử và phân biệt covered với PASS. |
| [AGENTS](../../../AGENTS.md) hiện có | Quyết định và đường dẫn chuẩn | Ghi lựa chọn mới, liên kết tài liệu; mỗi nơi chỉ sở hữu đúng vai trò, không sao chép mọi chi tiết. |

Đây là các lựa chọn kỹ thuật do agent đề xuất: văn bản tiếng Việt; bốn tệp mới và bổ sung QA/AGENTS, không thêm sổ test, file license, CI, workflow hoặc scanner. Không chuyển token sang biến môi trường/cookie vì extension là client của website, không kiểm soát cơ chế server.

## Security trong release

SECURITY hướng dẫn tiếp nhận và xử lý; bằng chứng security vẫn nằm ở QA theo REL-06: nguồn gửi message/origin/tab/nonce/ID, account/key isolation, allowlist quyền và request, CSP/DOM, secret trong Git/ZIP, hủy/race/late response, Stop/intent và nguồn cung khi có dependency. Scanner xanh không thay review/nghiệm thu và không bao phủ mọi loại credential. Chi tiết lỗ hổng chưa có bản sửa được giữ riêng; changelog/release notes chỉ nhận thông tin đã có thể công bố.

Đối chiếu nguồn độc lập đã chỉ ra các giới hạn phải ghi đúng: local `TRUSTED_CONTEXTS` chỉ được đặt khi browser có API tương ứng; JavaScript/form không có bảo đảm xóa vật lý mật khẩu hoặc key; timer 30 giây có thể bị browser trì hoãn nhưng Copy kiểm deadline; TTL pending/lịch sử được dọn khi worker xử lý và không là cam kết xóa đúng thời điểm trên đĩa. Khi chủ tài khoản bấm đăng nhập lại, worker có thể đọc phiên từ tab Xingchi đã mở để tìm đúng ID. Bridge hỏi quyền capture mỗi 2 giây; không gọi đó là API polling số dư. Website/CAPTCHA/OS/browser và server giữ dữ liệu theo cơ chế riêng mà extension không kiểm soát. README cũ có câu về xóa mật khẩu quá tuyệt đối; privacy mới mô tả đúng source, không dùng lại lời hứa đó, và điểm chỉnh README được để dành candidate sau.

Lúc khảo sát trước triển khai, GitHub repo public, secret scanning và push protection bật; Private vulnerability reporting tắt. Sau tài liệu hoàn thiện và được duyệt ban hành: commit/push tài liệu nếu được chủ repo duyệt trong bước này, gọi API bật riêng Private vulnerability reporting, GET xác minh `enabled: true` và kiểm điểm vào báo cáo riêng tư. Không gửi báo cáo thử, mở issue/advisory, đổi thiết lập security khác hoặc thông báo cho bên thứ ba. Nếu bật/kiểm không thành công, báo tình trạng thật và không tuyên bố kênh đã sẵn sàng.

## Cách kiểm và hoàn tất

Review claims với source và lịch sử Git/QA; reviewer nguồn độc lập đối chiếu privacy/security. Kiểm UTF-8, whitespace, các link mới, đúng staged paths, không dữ liệu nhạy cảm. Không cần rerun test runtime cho thay đổi thuần tài liệu. Sau commit/push, kiểm remote/tree, tag và ZIP giữ nguyên; xác minh kênh báo lỗi. Không sửa lại gói v0.5.15 để thêm tài liệu: bộ mới ở main và áp dụng cho release sau.
