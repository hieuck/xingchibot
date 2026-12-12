# Phát hành XingchiBot

Tài liệu thao tác cho người chuẩn bị release. [Quy chuẩn REL-01..10](superpowers/specs/2026-12-12-release-policy-design.md) sở hữu điều kiện được công bố; hướng dẫn này tổ chức cách thực hiện và không cấp ngoại lệ mới.

[Changelog](../CHANGELOG.md) · [Security](../SECURITY.md) · [Privacy](PRIVACY.md) · [Registry và bằng chứng QA](QA.md) · [Mẫu biên bản candidate](QA.md#release-evidence-template).

## 1. Chốt phạm vi và candidate

Ghi lỗi/tính năng, kết quả mong đợi, phần source/quyền/dữ liệu bị ảnh hưởng và TEST-ID áp dụng. Luồng đăng nhập/phiên/API/storage/Stop/chống lặp cần xem nhóm nhạy cảm tại REL-02. Thay permission hoặc hành vi ngoài phạm vi phải được chủ repo chốt riêng.

Chỉ sửa tài liệu ngoài allowlist và không tạo bản extension thì review nội dung/link, commit/push theo quyền đã có; không tăng version, tạo tag hoặc chạy packager. README có trong [allowlist](../tools/runtime-files.mjs), vì vậy sửa README cho gói tiếp theo phải được đưa vào candidate và kiểm artifact; không thay ZIP cũ để bổ sung tài liệu.

Với bản extension mới:

1. Chọn `X.Y.Z` chưa công bố, cập nhật manifest/package và nội dung changelog liên quan. Ghi phạm vi security có thể công khai; chi tiết chưa khắc phục giữ theo SECURITY.
2. Review source/test và phần được stage, không dùng `git add .`; tạo candidate commit rõ ràng. Không dùng source trộn file chưa commit.
3. Dùng checkout/profile kiểm thử riêng, ghi Node/Windows/browser version/kênh. Không dùng profile hoặc credential thật làm fixture.
4. Tạo một bản sao [mẫu QA](QA.md#release-evidence-template) cho candidate, điền commit/version và ban đầu để mọi kiểm tra là `NOT_RUN`.

Repo hiện không có dependency; Node.js 20+ đủ cho lệnh nguồn. Không tự thêm lockfile/CI/license để làm xanh checklist chung. Nếu thêm dependency trong thay đổi được phép, phải đánh giá lại lockfile, nguồn cung và audit.

## 2. Kiểm nguồn, security và gói

Chạy từ snapshot candidate, giữ kết quả/lệnh/exit code:

```powershell
npm test
npm run check
```

Kiểm bộ test bắt buộc có thực sự chạy, không chỉ exit 0. Regression của lỗi phải khớp chuỗi thao tác và điều kiện trình duyệt đã báo; ghi trước lỗi/sau đạt khi tái chạy bản cũ được. Review độc lập cho phần nhạy cảm và finding phải được xử lý trước công bố.

Security theo REL-06, ghi kết quả cụ thể trong QA:

- Rà staged paths và ZIP để không có credential, profile, capture, log, dữ liệu thật hoặc hiện vật cục bộ. `git diff --cached --name-only` và `git diff --cached --check` hỗ trợ kiểm phạm vi/whitespace; chúng không phải scanner secret.
- Dùng scanner được chọn/ghim phù hợp, ghi version/hash/config và giữ raw report riêng. Đọc ngữ cảnh mọi finding; false positive cần rule/file/fingerprint gắn commit. Không bỏ cả tests hoặc tự chấp nhận finding mới theo tiền tố giả.
- Kiểm đúng sender/origin/tab/nonce/ID và tài khoản/key, lọc credential khỏi state/log/broadcast; kiểm late reply, cancel/Stop, intent chống gửi lặp, DOM/CSP, host/request allowlist và thay đổi quyền. Liên kết regression hoặc thủ tục quan sát, không đánh dấu chỉ vì có checklist.
- Khi dùng readiness action, ghim SHA đã review và đối chiếu các check thật sự xuất hiện. Report upstream FAIL được giữ nguyên; phân loại kỹ thuật hoặc chính sách phải có căn cứ, không biến thành PASS của công cụ.
- Zero dependency chỉ cho phép ghi lockfile/dependency audit `NOT_APPLICABLE` sau xác minh metadata; không ghi `npm audit` xanh nếu chưa chạy.

Đóng gói trên Windows từ checkout candidate riêng:

```powershell
npm run package
Get-FileHash -Algorithm SHA256 -LiteralPath 'dist/XingchiBot-X.Y.Z.zip'
```

Thay `X.Y.Z` bằng version candidate. Packager dùng Windows PowerShell, có thể ghi đè ZIP cùng tên trong thư mục hiện tại; không chạy trên bản lưu artifact công khai hoặc cho lượt chỉ tài liệu. Giữ đúng ZIP đã kiểm để upload, không build lại để thay thế.

Verifier độc lập phải đối chiếu allowlist/tên entry, không trùng, CRC, version/quyền và từng byte với checkout candidate; khi liên kết Git chỉ cho phép chuẩn hóa CRLF/LF của text đã ghi rõ. Ghi size/hash/tool/env. Repo chưa có runner tracked bao phủ toàn bộ native/remote verification: dùng công cụ đã review hoặc thủ tục tay có biên bản, không bịa lệnh đã tồn tại.

## 3. Kiểm trình duyệt, dữ liệu và website thật

Cài **nội dung chính ZIP** dưới MV3 trên Chrome Stable và Edge Stable trên Windows. Ghi từng browser version/kênh, ZIP hash và kết quả từng case của REL-04: popup từ toolbar và đóng/mở lại, dashboard, chuyển acc 1 → 2/một tab bot/giữ tab tay, read-only refresh, opt-in/Start/Stop, worker reload/browser restart và nâng cấp từ bản ổn định trước.

Tự động dùng trang/tài khoản tổng hợp và cô lập mạng production. Nếu tự động chưa phủ toolbar hoặc upgrade/restart, kiểm tay và ghi từng bước/kết quả quan sát được trên profile tổng hợp. [Browser smoke cũ](../tools/browser-smoke.py) mở popup trong tab và đọc repo root; chưa được xác minh phù hợp baseline mới. Không coi việc chạy nó hoặc Edge headless là PASS cho mọi case hai browser.

Theo REL-08, chuẩn bị artifact trước kèm hash và thử đường khôi phục trên dữ liệu tổng hợp: giữ danh tính/opt-in/intent, không phát lại giao dịch. Nếu downgrade không an toàn phải có phương án tương thích đã kiểm. Không mặc định uninstall/xóa storage/xuất credential là đường khôi phục.

Khi sửa đăng nhập/phiên/API, agent chuẩn bị phiếu live gắn commit/version/ZIP hash; chủ repo tự kiểm luồng bị sửa trên Chrome Stable, thêm Edge live nếu có khác biệt hoặc sửa riêng Edge. Chỉ nhận kết quả theo case, browser version và thời điểm. Không nhận credential/profile/HAR; không tự gửi mutation production để chứng minh. Thiếu xác nhận cần thiết hoặc website không kiểm được thì `NOT_RUN` và giữ nháp.

## 4. Quyết định trước công bố và nháp GitHub

Tổng hợp bằng chứng khớp cùng candidate. Mọi gate trước công bố áp dụng phải PASS, N/A có lý do hợp lệ, không finding mở; owner live/review/đường khôi phục phải đủ. Thay source/manifest/ZIP sau kiểm chứng phải đánh giá lại gate và bind hồ sơ theo REL-07, không tái dùng receipt candidate khác.

Tách hai mốc trong QA:

- **Đủ điều kiện tạo tag/nháp và chuẩn bị công bố:** nguồn, security, ZIP, native/live/upgrade/recovery và bằng chứng trước remote đã đủ; chưa tuyên bố public download đạt.
- **Cho phép chuyển nháp sang công khai:** thêm annotated tag/remote đã khớp và asset nháp tải lại đạt. Public receipt chỉ thực hiện sau công bố, là điều kiện kết thúc nhiệm vụ.

Kiểm remote/main/tag không xung đột; tạo annotated tag `vX.Y.Z` đúng candidate, push thường theo quyền trong nhiệm vụ release. Nếu remote thay đổi, đối chiếu trước tiếp tục; không force tag/branch.

Tạo release nháp với notes đã review, upload đúng ZIP đã giữ. Đọc danh sách releases và ID nháp trước retry. Endpoint lookup theo tag có thể không trả nháp; dùng release ID/asset ID từ danh sách qua GitHub API khi cần, không tạo release trùng chỉ vì lookup 404.

Tải lại asset nháp và kiểm size/SHA-256/CRC/content/source. Ghi trạng thái nháp và kết quả tải lại; không công bố nếu khác artifact. Mục giấy phép phải nói rõ repo chưa cấp giấy phép mã nguồn mở, không tự chọn MIT/Apache.

## 5. Công bố và kiểm sau công bố

Chỉ khi điều kiện REL-01 đã đủ trong nhiệm vụ release đang thực hiện, công bố bản ổn định (`draft=false`, `prerelease=false`) và đặt latest phù hợp. Quyền tự release không cấp quyền tạo lịch, đổi sản phẩm hoặc công bố advisory/trao đổi với bên thứ ba ngoài phạm vi.

Tải asset **public** từ URL công khai, kiểm hash/size/CRC/content, tag peel, version và link tải. Điền phần sau công bố của QA. Nếu bước này thất bại, nhiệm vụ chưa hoàn tất dù trang release đã hiện; đọc trạng thái remote trước retry và xử lý theo REL-08, không ghi PASS hoặc âm thầm thay ZIP.

Báo URL release/tải, commit/tag, hash, mức kiểm đã đạt và giới hạn. Biên bản làm sạch có thể commit sau tag trên main, chỉ ngoài runtime; giữ tag/asset. Chi tiết raw nhạy cảm giữ riêng, không dùng link scratch mất trên GitHub làm bằng chứng duy nhất.

## Mẫu GitHub Release notes

Điền dữ kiện đã xác minh, bỏ dòng không áp dụng có giải thích phù hợp; không để placeholder hoặc `NOT_RUN` của gate bắt buộc rồi công bố.

```text
XingchiBot vX.Y.Z

Thay đổi
- Lỗi/tính năng và kết quả người dùng quan sát được.
- Security: thông tin khắc phục đã có thể công bố, nếu có.

Cập nhật
- Ghi đè đúng thư mục extension đang nạp, Tải lại rồi kiểm version.
- Dữ liệu được giữ, migration/giới hạn cụ thể; không gỡ extension để cập nhật.
- Đường khôi phục và artifact trước đã được thử, hoặc phương án tương thích đã chốt.

Đã kiểm
- Chrome Stable <version>, Edge Stable <version>, Windows <version>.
- Nguồn/regression, native toolbar/chuỗi thao tác, nâng cấp/khôi phục.
- Chủ repo xác nhận website thật cho luồng bị sửa khi cần.
- Link biên bản QA làm sạch; nêu đúng phạm vi dữ liệu tổng hợp và live.

Giới hạn đã biết
- Mức ảnh hưởng và cách giảm tác động; không dùng mục này để miễn gate bắt buộc.

Artifact
- Source commit và annotated tag:
- Tên ZIP, số byte, SHA-256:
- Link tải chính thức:

Security và dữ liệu
- Link SECURITY/PRIVACY trên repo; không gửi credential để báo lỗi.
- Giấy phép: dự án chưa cấp giấy phép mã nguồn mở.
```

Release notes tóm tắt phiên bản; [changelog](../CHANGELOG.md) giữ lịch sử; [QA](QA.md) sở hữu bằng chứng. Không chép raw token/log/profile vào cả ba nơi.
