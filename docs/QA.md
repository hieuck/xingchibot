# XingchiBot — biên bản kiểm tra

Bản ghi 0.1.0 dưới đây được lập ngày 27/11/2026 từ tệp lúc đó có tại `E:\GitHub\xingchibot`; thời điểm ghi nhận chưa có metadata Git. Với bản 0.2.0, source đang ở checkout Git có thay đổi chưa commit. SHA-256 của gói xác định chính xác artifact được xác minh trong từng bản ghi.

## Ma trận kiểm chứng quy chuẩn release đã duyệt — 12/12/2026

Nguồn tiêu chí: [quy chuẩn release đã được chủ repo duyệt](superpowers/specs/2026-12-12-release-policy-design.md), áp dụng từ nhiệm vụ release tiếp theo. Registry này ánh xạ bằng chứng, không tự cấp trạng thái đạt cho bản tiếp theo. Snapshot đối chiếu là commit `e867f1d0ac456fe03cdab9c8b0043a7337e647a8` của 0.5.15; công tác thiết kế và ban hành tài liệu chỉ đọc nguồn/tài liệu, **không chạy lại test hoặc website thật**.

### Điểm chạy và tài sản test

| Nhóm | Level / purpose | Vị trí và lệnh | Ranh giới / đánh giá |
| --- | --- | --- | --- |
| Worker, phiên và scheduler | unit, integration / rule protection, regression protection | [worker.test.mjs](../tests/worker.test.mjs), `npm test` | Worker trong VM, Chrome/API tổng hợp; required |
| Popup, dashboard, API key | unit, integration / critical path, regression protection | [popup.test.mjs](../tests/popup.test.mjs), [dashboard.test.mjs](../tests/dashboard.test.mjs), [api-keys.test.mjs](../tests/api-keys.test.mjs), `npm test` | DOM/runtime/clipboard giả; required |
| Helper đăng nhập/đăng ký | unit, integration / critical path, regression protection | [login-helper.test.mjs](../tests/login-helper.test.mjs), [register-helper.test.mjs](../tests/register-helper.test.mjs), `npm test` | DOM/CAPTCHA/session giả; required |
| Nhật ký và release assets | unit, integration / rule protection | [insights.test.mjs](../tests/insights.test.mjs), [release.test.mjs](../tests/release.test.mjs), `npm test` | Dữ liệu giả; file runtime thật; required |
| Manifest, syntax và ZIP | integration / specialized protection | [check.mjs](../tools/check.mjs), [package.mjs](../tools/package.mjs); `npm run check`, `npm run package` | File thật; packager cần Windows PowerShell; required |
| Smoke tổng hợp đã có | smoke / critical path | [browser-smoke.py](../tools/browser-smoke.py); `python tools/browser-smoke.py --browser <exe> --output <ignored-dir>` khi đã có Playwright | possibly stale: gắn root repo, mở popup trong tab, chưa được xác minh cho baseline ZIP/toolbar của chuẩn mới; không tự tính là gate đạt |
| Native hai browser, live, upgrade/rollback | E2E, smoke / critical path, specialized protection | Theo thủ tục REL-04/05/08; chưa có một runner bền đã kiểm bao phủ đầy đủ | Một số probe Edge cục bộ có bằng chứng; baseline mới còn missing/unverified |

Không có hợp đồng API do repo kiểm soát để xác minh phía provider. Test consumer dùng fixture và xác nhận website thật không được ghi thành contract test của cả hai phía. Không xóa hoặc thay test bị nghi cũ trước khi review lại.

### Required test points

Mã và trạng thái chuẩn: `covered`, `unverified`, `missing`, `in progress`, `not applicable`. `covered` dưới đây chỉ nói đúng lớp và snapshot ghi trong cột bằng chứng, không có nghĩa toàn bộ REL đã đạt. Tiêu chí hành vi gốc do tài liệu thiết kế sở hữu.

| TEST-ID / nguồn | Input và kết quả cần quan sát | Level / purpose / nhóm chạy | Vị trí và bằng chứng 0.5.15 | State |
| --- | --- | --- | --- | --- |
| TEST-REL-001 / REL-03 | Candidate sạch; đủ bộ test bắt buộc được chạy và exit 0, version/quyền đúng | unit, integration / rule protection / default | `npm test`, `npm run check`; 435/435 và check đạt từ snapshot commit, không fail/skip/cancel | covered |
| TEST-REL-002 / REL-02/04 | Nạp mới → chuyển acc 1 → 2 với URL ban đầu chưa commit; giữ đúng một tab bot/đúng phiên, từ chối tab ngoài nguồn | integration / regression protection / default | [worker.test.mjs](../tests/worker.test.mjs), `node --test --test-name-pattern="managed source tab" tests/worker.test.mjs` hoặc toàn `npm test`; ca dương đỏ trước sửa rồi xanh, ca từ chối đạt; chỉ lớp VM | covered |
| TEST-REL-003 / REL-06 | Key/phiên khác nhau, hủy/rotation; credential không lọt state/storage/log/broadcast không được phép, đúng resource từng acc | integration / specialized protection / default | Các suite worker/API-key/UI; `npm test`; kết quả full suite và audit được ghi trong lịch sử, không phải chứng nhận không có mọi loại secret | covered |
| TEST-REL-004 / REL-04 | ZIP cài thật trên Chrome Stable; toolbar popup, hai tài khoản, stop/restart và baseline đủ | E2E, smoke / critical path / native | Chưa có thực thi Chrome cho candidate cuối; không dùng Edge thay | missing |
| TEST-REL-005 / REL-04 | Cùng baseline native trên Edge Stable | E2E, smoke / critical path / native | Edge 159 MV3 cùng ZIP đã thành công cho chuỗi switch; chưa đủ toolbar/baseline/kênh Stable được xác nhận | unverified |
| TEST-REL-006 / REL-05 | Chủ repo xác nhận luồng login/session/API bị sửa trên website thật, gắn đúng commit/ZIP/browser/time | E2E / critical path / owner-live | Chưa có xác nhận live của candidate cuối; agent không thực hiện thay bằng credential thật | unverified |
| TEST-REL-007 / REL-04 | Nâng từ bản ổn định trước với dữ liệu giả; giữ danh tính/opt-in/intent và không phát lại tác vụ | E2E / regression protection / native-upgrade | Có regression reload/owner; chưa có rehearsal nâng cấp đầy đủ hai browser | missing |
| TEST-REL-008 / REL-08 | Quay về artifact trước trên dữ liệu giả; không mất dữ liệu hoặc phát lại intent | E2E / specialized protection / native-recovery | Chưa có rehearsal rollback theo chuẩn mới | missing |
| TEST-REL-009 / REL-07/09 | ZIP cuối/asset tải lại có allowlist không trùng, CRC, source/version/tag/hash khớp | integration / specialized protection / package-remote | `npm run package` và đối chiếu độc lập đã chạy; 16 entry, public download khớp SHA-256 đã công bố; không có runner xác minh remote bền trong tracked tools | covered |
| TEST-REL-010 / REL-01/10 | Thiếu check, receipt cũ hoặc candidate đổi phải bị từ chối; biên bản đủ thông tin và thủ tục chạy lại tìm được | integration / rule protection / release-decision | Chưa có bộ kiểm evidence đầy đủ; raw/harness hiện chủ yếu nằm scratch; checklist tay chỉ được tính khi đã thực hiện và có biên bản | missing |

Tổng **10 điểm bắt buộc**: 4 covered ở lớp đã nêu, 2 unverified, 4 missing; không có mục not applicable trong 10 điểm này. Không thống kê lại từng hàm test hoặc dùng tổng 435 để suy ra 10 điểm đều đạt. Tài sản possibly stale là ứng viên cần review, không phải đã chứng minh hỏng.

### Phần kiểm tay và thứ tự bổ sung

- REL-04: nếu chưa tự động được toolbar/upgrade/restart, thực hiện trên profile tổng hợp riêng ở cả hai browser; ghi từng case, version, ZIP hash, kết quả và người quan sát. Không có môi trường thì NOT_RUN.
- REL-05: chủ repo tự kiểm website thật vì agent không nhận credential/profile và không tự gửi giao dịch; chỉ nhận tóm tắt kết quả. Các bước cụ thể được chuẩn bị cho candidate cần xác nhận.
- Ưu tiên: hoàn thiện TEST-REL-004/005/007/008 và thủ tục chạy lại; chuẩn bị phiếu live cho TEST-REL-006; bổ sung kiểm quyết định TEST-REL-010. Đây là khoảng thiếu, **chưa được triển khai** trong công tác tài liệu.
- Khi thay nguồn/test/công cụ/permission hoặc luồng nhạy cảm, cập nhật các TEST-ID bị ảnh hưởng và bằng chứng. Không mặc định kết quả 0.5.15 áp cho bản sau; không yêu cầu quét lại toàn hệ thống test khi chỉ sửa tài liệu không liên quan.

<a id="release-evidence-template"></a>

## Mẫu biên bản release theo candidate

Dùng cho nhiệm vụ release tiếp theo theo [RELEASING](RELEASING.md) và [quy chuẩn](superpowers/specs/2026-12-12-release-policy-design.md). Đây là **mẫu trống, không phải một lần test**. Sao chép thành mục cho version thực tế, điền giá trị đã quan sát; không thay biên bản lịch sử bên dưới. Bản bổ sung tài liệu này không chạy lại test/native/live cho v0.5.15.

Trạng thái của một lần kiểm: `PASS`, `FAIL`, `NOT_RUN`, `NOT_APPLICABLE`. Mọi mục mặc định `NOT_RUN`; N/A cần lý do kỹ thuật theo phạm vi, không dùng cho thiếu môi trường. Các từ covered/unverified/missing trong registry phía trên mô tả độ phủ, không thay kết quả từng candidate.

### Candidate và môi trường

- Version và lỗi/tính năng, kết quả mong đợi, phạm vi thay đổi: `<điền>`.
- Candidate commit; tag dự kiến/đã tạo và commit peel; commit tài liệu nếu khác: `<điền>`.
- ZIP giữ để upload: `<tên, số byte, SHA-256, nguồn build, tool/version>`.
- Windows/Node; Chrome Stable và Edge Stable version đầy đủ, cách xác nhận kênh: `<điền>`.
- Profile/trang/tài khoản tổng hợp, cách cô lập production; người quan sát/thời điểm: `<điền>`.
- Link TEST-ID/thủ tục hoặc harness đủ để chạy lại từ checkout khác: `<điền>`.

### Kết quả trước tạo tag/nháp

Tham chiếu tiêu chí của từng TEST-ID trong registry và REL tương ứng; không chỉ điền số test. Mỗi kết quả ghi command/exit code hoặc case/bước/kết quả quan sát, candidate hash, thời điểm và người thực hiện.

| Điểm kiểm | Trạng thái ban đầu | Bằng chứng/lý do N/A |
| --- | --- | --- |
| TEST-REL-001 — nguồn và check | NOT_RUN | `<lệnh, môi trường, kết quả, không thiếu/skip điểm bắt buộc>` |
| TEST-REL-002 — regression lỗi thực tế | NOT_RUN | `<trước/sau, điều kiện lỗi, phạm vi đã phủ>` |
| TEST-REL-003 — credential và isolation | NOT_RUN | `<suite/probe/thủ tục và đúng lớp đã kiểm>` |
| TEST-REL-004 — Chrome Stable native | NOT_RUN | `<ZIP/hash, từng case REL-04, toolbar thật>` |
| TEST-REL-005 — Edge Stable native | NOT_RUN | `<ZIP/hash, từng case REL-04, toolbar thật>` |
| TEST-REL-006 — chủ repo kiểm live khi bắt buộc | NOT_RUN | `<case PASS/FAIL, browser, thời điểm, đúng commit/hash; không credential>` |
| TEST-REL-007 — nâng cấp | NOT_RUN | `<bản trước, dữ liệu tổng hợp, hai browser, kết quả giữ dữ liệu/intent>` |
| TEST-REL-008 — khôi phục | NOT_RUN | `<artifact trước/hash, thủ tục đã thử, kết quả>` |
| TEST-REL-009 — phần ZIP/source trước remote | NOT_RUN | `<allowlist/không trùng/CRC/byte/version/quyền/hash>` |
| TEST-REL-010 — phần đầy đủ hồ sơ trước remote | NOT_RUN | `<đối chiếu mọi check mong đợi/receipt còn phù hợp, cách chạy lại>` |

Security REL-06 bổ sung:

- Phần stage và ZIP đã rà: `NOT_RUN`; scanner/version/SHA/config/raw report cục bộ, phạm vi và cách phân loại: `<điền>`.
- Finding mở/đã xử lý/báo nhầm: `<liệt kê rule/file/fingerprint gắn commit và lý do, không giá trị secret>`.
- Review nhạy cảm: `NOT_RUN`; phạm vi/commit/reviewer/finding cuối: `<điền>`.
- Dependency/lockfile/audit, permission/host/CSP và thay đổi privacy: `NOT_RUN`; lý do N/A hoặc bằng chứng: `<điền>`.

**Quyết định đủ điều kiện tạo tag/nháp:** `CHƯA ĐỦ`. Chỉ đổi khi mọi gate trước remote áp dụng PASS, N/A hợp lệ và không finding mở. Các phần tải asset nháp/public dưới đây chưa thể có ở mốc này, không được điền PASS trước.

### Kiểm remote nháp trước công bố

- Remote/main không xung đột; annotated tag đúng candidate; release/asset ID và `draft=true`: `NOT_RUN`.
- TEST-REL-009 — asset nháp tải lại: `NOT_RUN`; size/hash/CRC/content/source/URL/công cụ/thời điểm: `<điền>`.
- TEST-REL-010 — đối chiếu nguồn/ZIP/notes và hồ sơ không đổi sau kiểm: `NOT_RUN`.
- **Quyết định chuyển nháp sang công khai:** `GIỮ NHÁP`. Chỉ cho phép khi các phần trước và nháp áp dụng đã đạt; quyền theo REL-01 nằm trong nhiệm vụ release đang được thực hiện.

### Sau công bố — điều kiện kết thúc nhiệm vụ

- `draft=false`, `prerelease=false`, latest phù hợp, tag peel đúng candidate: `NOT_RUN`.
- TEST-REL-009 — tải asset public qua link công khai, size/hash/CRC/content/source khớp: `NOT_RUN`.
- TEST-REL-010 — biên bản cuối tự đủ thông tin, link tải/QA/review và giới hạn đúng: `NOT_RUN`.
- URL release/download, thời điểm và người kiểm, kết quả/công cụ: `<điền>`.
- **Kết luận hoàn tất:** `CHƯA HOÀN TẤT`. Nếu đã public nhưng kiểm cuối thất bại, ghi sự cố và xử lý theo REL-08; không tự thay ZIP/tag hoặc gọi toàn bộ PASS.

## Release readiness 0.5.15 — 12/12/2026

- Phạm vi được người dùng bấm chọn: **Chỉ đánh giá v0.5.15 lần này**, **Giữ chưa cấp phép**. Không cài workflow CI, không cấp giấy phép mã nguồn mở; đây là chính sách cho lượt đánh giá, không phải finding đã tự biến mất. [Commit phát hành](https://github.com/hieuck/xingchibot/commit/e867f1d0ac456fe03cdab9c8b0043a7337e647a8) gắn annotated tag `v0.5.15`; biên bản bổ sung ở commit sau không dời tag hoặc thay ZIP.
- Chạy CLI upstream 1.3.0 của [release-readiness-action tại commit 40bf5315fb09626dc880fc3caebf773c8ffa68c9](https://github.com/adamblansett/release-readiness-action/tree/40bf5315fb09626dc880fc3caebf773c8ffa68c9), đối chiếu bundle CLI với Git blob `c1164ae6ad94cba471009f2de4527e267fca3586`. Checkout riêng từ đúng tag, không dùng cây tài liệu bổ sung để thay kết quả cây phát hành. Không có GitHub Actions run; reviewer độc lập chỉ đọc upstream, root mới là bên thực thi CLI.
- Mặc định + clean-tree: **FAIL**, 20 checks gồm 5 pass, 12 error, 2 warning, 1 skip. Cấu hình MV3 bổ sung tài liệu QA, tag-version và thực thi bốn lệnh: **FAIL**, 35 checks gồm 21 pass, 11 error, 2 warning, 1 skip. Cả bốn lệnh **PASS/exit 0**: xác minh dependency rỗng; syntax/version/quyền; full test tổng hợp; package Windows/allowlist/từng byte. Full suite từ snapshot đã commit trước push đạt **435/435**, không fail/skip/cancel. Không gán kết quả xanh cho action hoặc CI.
- Rà đủ **10 finding `SEC-ASSIGN-01`**: hằng khóa UI giả và chín access token trong route fixture của regression. Tất cả có tiền tố tổng hợp, được đọc ngữ cảnh và gắn vị trí/nội dung với chính commit tag; không có trong ZIP. Giữ raw report, không tắt scan hoặc bỏ toàn thư mục test. Lượt này không có finding secret chưa phân loại; không tự chấp nhận tương tự cho revision khác.
- Lockfile: upstream mặc định yêu cầu ngay khi có package metadata. Cây này không có dependencies/devDependencies/optionalDependencies/peerDependencies; đã kiểm bằng lệnh thực thi và nội dung Git. Tắt riêng yêu cầu lockfile trong lượt MV3, không thêm dependency/lockfile cho đủ hình thức. `npm audit` không chạy và không được ghi là audit xanh. Khi có dependency phải đánh giá lại.
- Giấy phép thiếu (`STRUC-LICENSE`, error; `PKG-LICENSE-REQ`, warning) và CI thiếu (`STRUC-CI`, warning) được giữ trong báo cáo, chấp nhận theo hai lựa chọn rõ ràng của người dùng. **Kết luận thủ công: chấp nhận phát hành có ngoại lệ cho đúng cây 0.5.15**, không phải toàn bộ rule upstream đạt. Công cụ là lớp bổ sung; các giới hạn bỏ qua check khi thiếu tag/checklist, quét regex và thiếu bao phủ MV3 được reviewer xác nhận.
- Asset GitHub được tải lại ngay từ release nháp: **80.886 bytes**, **16 entry**, CRC/từng byte nguồn đạt, SHA-256 `667f32168397a47b9a66efcffb40410959b1e59a0f419a368fd0d0c73997807d`; không thay bằng ZIP build thử trong worktree. Bằng chứng raw và phân loại giữ cục bộ theo quy định loại hiện vật khỏi Git. Các link evidence cục bộ trong biên bản lịch sử không tồn tại trên GitHub; không công bố log/profile/credential để bổ sung chúng.
- Giữ các giới hạn đã ghi: native MV3 trên Edge với trang/tài khoản tổng hợp; chưa kiểm Chrome/CAPTCHA/tài khoản thật, vòng đời bong bóng toolbar hoặc rollback riêng. Không gọi website/API Xingchi thật trong công tác readiness.

## Bản 0.5.15 — 12/12/2026 — Hai lần chuyển tài khoản giữ cùng tab

- Người dùng xác nhận **v0.5.14** và mô tả chính xác: **nạp tiện ích bản mới → Chuyển tài khoản 1 → Chuyển tài khoản 2 → hai tab**, không nêu reload giữa hai lần chuyển. Lỗi lần này khác với mất storage.session qua reload đã xử lý ở 0.5.14; bản đó chưa phủ hợp đồng tab trước lần tải đầu.
- Tái hiện bằng **extension MV3 cài thật trên Edge headless 159.0.4402.55**, profile mới và hai lần bấm chuột CDP trong document popup thật. ZIP 0.5.14 trả `WRONG_TAB` cả hai lần, tạo hai tab ID `1513315460` và `1513315461`. `tabs.create/get` trả `pendingUrl: https://xingchiapi.com/dashboard`, `status: loading` nhưng **chưa có thuộc tính `url`**; `claimSourceTab` kiểm tra origin trước đợi tải nên không ghi bằng chứng sở hữu. Fixture cũ luôn gán URL đích ngay khi tạo tab nên không phát hiện. [Baseline native](../.superpowers/switch-mv3-probe/native-popup-baseline.json), [trace ban đầu](../.superpowers/switch-mv3-probe/baseline-0.5.14-native.json). [Hợp đồng Chrome Tab](https://developer.chrome.com/docs/extensions/reference/api/tabs?hl=en#type-Tab).
- Sửa hẹp ở worker: chỉ trong lúc nhận tab mới/legacy tin cậy, chấp nhận URL thiếu/rỗng/`about:blank` khi `status: loading` và pending URL đúng origin. Gắn trạng thái nhận tab trước đợi để tránh automation wake; đọc lại tab sau tải, kiểm tra origin/pendingUrl/ID/nonce chặt trước ghi marker. Ngoại lệ trong `onUpdated` chỉ dành đúng claim đang chạy, xóa trong `finally` và khi quên tab; tab đã sở hữu vẫn kiểm tra như cũ. Không nới `loginTab`, không thêm quyền/dependency/polling.
- TDD thêm **8 regression**: ba chuỗi chuyển acc 1→2 với URL ban đầu thiếu/rỗng/blank; ba luồng thêm/đăng ký/đăng nhập lại; hai trường hợp rời nguồn khi đang tải. Trước sửa **6 ca dương lỗi, 2 ca từ chối đạt**; sau sửa **8/8 PASS**. Giữ tab thủ công, không thay credential sau hủy/rời origin, marker/nonce null/ACK muộn và tự động hóa trong các regression hiện có.
- Full suite cuối ở version **0.5.15**: `node --test --test-reporter=tap tests/*.test.mjs` **435/435 PASS**, 0 fail/skip/cancel; `npm run check` và `git diff --check` **PASS** (chỉ cảnh báo LF/CRLF). [TAP](../.superpowers/switch-first-load-0.5.15-tests.tap).
- Hai review độc lập **PASS**, không còn finding trên worker hash dưới đây. Worker: **46/46 regression + 20/20 probe** (claim trước commit, manual/legacy, rời nguồn/đóng tab/quay lại, ACK muộn, automation 0 request). UI: **56/56 scoped + 11/11 guard**, thêm **4 test + 4 probe click-sequence**; hai click chỉ gửi đúng hai `account:switch`, double click cùng acc gửi một lệnh. [Guard report](../.superpowers/qa/precommit-ui-sequence-0.5.14/claim-guard-report.json), [UI sequence](../.superpowers/qa/precommit-ui-sequence-0.5.14/ui-sequence-report.json). Bundle website đã lưu không chứng minh việc xóa marker, không suy rộng thành kiểm chứng website live hiện tại.
- Candidate qua cùng native harness: hai lần bấm đều **thành công**, cùng tab ID `259522391`, chỉ **một `tabs.create`**; sau mỗi lần, token tổng hợp đúng account và marker còn. **4 document tổng hợp**, 4 request phụ bị chặn, **0 request management API**. Worker chạy thực, không thay bằng VM; chỉ bọc API để ghi trace và seed hai tài khoản giả. Document popup thật được mở trong tab extension để điều khiển chuột, chưa kiểm tra hành vi đóng/mở bong bóng toolbar. [Script](../.superpowers/switch-mv3-probe.mjs), [candidate report](../.superpowers/switch-mv3-probe/native-popup-candidate.json).
- Native dùng server HTTPS tổng hợp ở loopback và DNS mapping của riêng tiến trình Edge: nguồn chỉ tới máy, tên miền khác bị chặn; không kết nối website/API thật, không dùng credential/profile người dùng. Các lượt harness đầu có error page vì CDP gắn sau navigation, đã sửa riêng harness sang HTTPS loopback; không sửa runtime để bỏ kiểm tra nguồn. Đây là kiểm chứng **MV3 trên Edge với tài khoản/trang giả**, chưa xác minh Chrome, CAPTCHA hay tài khoản thật.
- **Chạy lại từ chính ZIP 0.5.15 đã xác minh byte: PASS**, manifest 0.5.15, hai lần bấm popup thành công, cùng tab ID `1261493241`, token tổng hợp đúng account và marker còn; một `tabs.create`, 4 document tổng hợp, **0 request management API**. [Report bản phát hành](../.superpowers/switch-mv3-probe/native-popup-release-0.5.15.json).
- Worker SHA-256: `1708b3e52ce8aa4854681741060e4bd293f36fce51d0c770cdf7831745db9a39`. Popup `e3fd3d7143ddb6f336ffede92f29ddea8522bdfa372bc0b3b80a6acf2e27c1a8`, register helper `d69d9f2f25a4b54212bfde8f4020906f281b86c72d0aa7bd0de57f3e0d59c312` và dashboard giữ nguyên như 0.5.14. [Diff worker so với ZIP 0.5.14](../.superpowers/switch-mv3-probe/worker-vs-0.5.14.diff).
- `npm run package` **PASS**; verifier Python độc lập xác minh **16 entry**, không trùng/đúng allowlist, CRC, từng byte nguồn, version 0.5.15, toàn bộ manifest ngoài version giữ nguyên và không marker fixture. So với ZIP 0.5.14 chỉ worker/README/manifest đổi; các gói 0.5.12–0.5.14 giữ nguyên hash. Gói [XingchiBot-0.5.15.zip](../dist/XingchiBot-0.5.15.zip), **80.886 bytes**, SHA-256 `667f32168397a47b9a66efcffb40410959b1e59a0f419a368fd0d0c73997807d`. [Verifier](../.superpowers/verify-switch-first-load-release.py), [report](../.superpowers/switch-first-load-release-verification.json).
- Cập nhật bằng ghi đè đúng thư mục extension đã nạp → **Tải lại** tại `chrome://extensions` → mở lại popup và xác nhận **v0.5.15**. Không gỡ extension để giữ dữ liệu. Tab dư do lần lỗi 0.5.14 chưa có marker không được tự nhận/đóng chỉ theo URL; có thể đóng tab dư cũ một lần trước khi thử chuỗi hai lần chuyển. Không stage/commit/push trong lượt này.

## Bản 0.5.14 — 12/12/2026 — Giữ tab nguồn qua tải lại extension

- Người dùng xác nhận **Chuyển tài khoản** từ một tab thành hai tab trên **v0.5.13**, không nhớ tab cũ do bot hay tự mở. Root và hai reviewer tái hiện: worker suspend giữ session → vẫn một tab; **Tải lại extension** xóa `storage.session` nhưng giữ tab website → bot mất ID và tạo tab thứ hai. Chưa quan sát thao tác/profile thật của người dùng. [Chrome storage.session](https://developer.chrome.com/docs/extensions/reference/api/storage?hl=en#storage_areas) bị xóa khi disable/reload/update hoặc browser restart; [tab ID](https://developer.chrome.com/docs/extensions/reference/api/tabs?hl=en#type-Tab) chỉ duy nhất trong một phiên trình duyệt.
- Lưu `{tabId, nonce}` vào local với access level hiện có; chỉ dùng lại đúng ID, đúng origin/pendingUrl và khớp dấu riêng trong sessionStorage của tab. Marker là mã tương quan không chứa credential; không phải ranh giới bảo mật trước chính website. Chỉ gắn dấu cho tab mới do bot tạo hoặc ID legacy còn trong session tin cậy khi chưa có thuộc tính owner bền. Bằng chứng mất/sai/hỏng không được gắn dấu lại qua fallback; không tìm/nhận tab theo URL và không tự đóng tab cũ/thủ công.
- Các hàm chèn dọn/cài phiên kiểm tra nonce là chuỗi không rỗng, origin và marker ngay trước thay đổi credential; cleanup giữ lại marker sau sessionStorage.clear(). Giữ hard navigation hủy document/helper cũ, khóa luồng kết nối, nonce/frame/document/expiry và đúng cặp access/refresh. `onStartup` bỏ ID phiên trình duyệt cũ trước lệnh UI; `onInstalled` giữ bằng chứng tab đã đánh dấu qua reload/cập nhật. Không thêm quyền, dependency hoặc polling.
- TDD thêm **13 regression** so với 0.5.13: bảy bài đầu **7/7 lỗi rồi đạt** (reload session rỗng × switch/add/register, legacy migration, marker mất/sai và mất ngay trong injection); startup **1/1 lỗi rồi đạt**. Review bổ sung: tải tab mới trong lúc claim từng làm phát **12 request automation** ngoài ý định, nay **0 request**; ACK marker muộn sau hủy không được hồi sinh ownership; nonce thành null sau await cuối không được trùng với marker vắng mặt. Bốn bài race cuối (ACK và null × ba thao tác) đều đã lỗi trước chốt chặn rồi đạt; không thay credential/gửi thông tin đăng ký sau hủy.
- Kiểm tra cuối: `node --test --test-reporter=tap tests/*.test.mjs` **427/427 PASS**, 0 fail/skip/cancel; `npm run check` **PASS**, manifest/package 0.5.14; `git diff --check` **PASS** (chỉ cảnh báo LF/CRLF). [TAP cục bộ](../.superpowers/source-owner-tests.tap).
- Review worker cuối **PASS**, không còn finding trên hash dưới đây: **38/38 regression** và **13/13 probe độc lập**. Probe phủ ba luồng reload, bằng chứng thiếu/sai/hỏng không được restamp, marker mất đúng lúc dọn/cài phiên, startup chờ cleanup ACK, late forget/onRemoved không xóa owner mới và late claim ACK không hồi sinh owner cũ. Ba regression nonce null sau await cuối đều không thay credential.
- Review UI cuối **PASS**, **48/48 bài chọn lọc** và **10/10 probe VM độc lập**. Edge headless **159.0.4402.55** qua CDP đạt **10/10 kiểm tra native** bằng đúng các hàm claim/check/cleanup/install lấy từ worker hash cuối: marker sống qua hard navigation/reload; dọn auth/refresh/session phụ nhưng giữ marker và local data khác; cài đúng cặp phiên khi dấu khớp; marker thiếu/sai hoặc nonce null đều từ chối trước thay đổi credential. Profile riêng, chỉ Fetch-fulfill ba document tổng hợp, chặn ba request khác, không request nào được tiếp tục ra website; dead proxy và DNS block chặn kết nối thật. Đây là kiểm tra sessionStorage/hàm chèn thực trên Edge, **không phải MV3 đã cài hoặc API/tài khoản thật**. Tổng **20/20 VM + native PASS**, không còn finding. [Script](../.superpowers/qa/owner-0.5.14-final-4f3c5dd9/native-review.mjs), [report](../.superpowers/qa/owner-0.5.14-final-4f3c5dd9/native-report.json).
- Worker SHA-256 cuối: `4f3c5dd9b623085befa558bc3f062a0588334213d37ac20a997b30096ec03fd0`. Popup `e3fd3d7143ddb6f336ffede92f29ddea8522bdfa372bc0b3b80a6acf2e27c1a8` và register helper `d69d9f2f25a4b54212bfde8f4020906f281b86c72d0aa7bd0de57f3e0d59c312` giữ nguyên như 0.5.13; hai nút popup vẫn có regression trong full suite.
- `npm run package` **PASS**; Python xác minh độc lập **16 entry**, allowlist/không trùng, CRC, từng byte nguồn, version, toàn bộ manifest ngoài version và không fixture. So với ZIP 0.5.13 chỉ đổi worker, README và manifest; gói 0.5.12/0.5.13 giữ nguyên hash. Gói [XingchiBot-0.5.14.zip](../dist/XingchiBot-0.5.14.zip), **80.635 bytes**, SHA-256 `2ea63bc7228a4a6471cccfc7e1907f858a4858daf72e89be6a433fb6ab3a562d`. [Verifier](../.superpowers/verify-source-owner-release.py), [report](../.superpowers/source-owner-release-verification.json).
- Cập nhật: giải nén ghi đè thư mục extension đang nạp → **Tải lại** tại `chrome://extensions` → đóng/mở popup, xác nhận **v0.5.14**. Không gỡ extension để giữ dữ liệu. Tab 0.5.13 đã mất dấu trước cập nhật không thể được nhận an toàn: có thể đóng tab cũ một lần rồi giữ tab bot mới. Sau tắt/mở hẳn Chrome, tab tự khôi phục cũng có thể cần đóng bớt vì ID phiên cũ bị bỏ có chủ đích. Các tab website cùng profile vẫn chia sẻ localStorage/cookie; hai giao diện hiện acc khác nhau có thể là trạng thái cũ trên màn hình.
- Các kiểm tra dùng tài khoản/API tổng hợp; không dùng credential/API production, stage, commit hoặc push. Chưa kiểm chứng MV3 cài thật, Chrome, CAPTCHA hay tài khoản thật.

## Bản 0.5.13 — 12/12/2026 — Mở đúng hai nút popup khi đọc số dư nền

- Người dùng xác nhận **Làm mới** và **Kiểm tra & điểm danh** bị mờ trong popup khi bấm biểu tượng extension; không nhớ dòng trạng thái hàng đợi. Tái hiện bằng UI thực chạy trong VM: lượt đọc số dư nền của chính tài khoản hoặc tài khoản khác khiến `busy || queueBusy` khóa cả hai nút, dù worker đã hỗ trợ xếp hai lệnh này sau lượt đọc đang bay. Đây là nguyên nhân đã tái hiện được, chưa quan sát trực tiếp phiên lỗi trên trình duyệt người dùng.
- Chỉ hai nút dùng điều kiện khóa riêng: cho qua `busyKind: balance`, giữ khóa theo lệnh đang chờ của tài khoản, **Dừng** cục bộ chưa ACK, queue đang chạy/đang dừng hoặc bất kỳ job khác/không rõ loại. Phiên phải ready; điểm danh vẫn cần opt-in và trạm không tắt chức năng, worker vẫn GET xác minh trước POST. Nút Tiếp tục spin và các điều khiển còn lại giữ nguyên. Không sửa worker/dashboard hoặc thêm polling, quyền hay dependency; bản dùng chung tab nguồn 0.5.12 giữ nguyên từng byte.
- TDD: sáu bài đầu **6/6 lỗi trước sửa → 6/6 đạt**, gồm một bài hiện có cập nhật hợp đồng và năm bài mới. Review thêm biên click Dừng trước ACK **1/1 lỗi rồi đạt**. Tổng sáu bài mới; phủ own/other balance × hai nút, click lặp chỉ gửi một lệnh, idle broadcast không mở khóa lệnh đang chờ, không tự wake automation, giữ opt-in/phiên/trạm/queue và mở lại sau phản hồi.
- Kiểm tra cuối: `node --test --test-reporter=tap tests/*.test.mjs` **414/414 PASS**, 0 fail/skip/cancel; `npm run check` **PASS** với manifest/package 0.5.13; `git diff --check` **PASS** (chỉ cảnh báo LF/CRLF). [TAP cục bộ](../.superpowers/popup-manual-actions-tests.tap).
- Review độc lập hai phía **PASS**, không còn finding: UI chạy **21/21 acceptance probe + 31/31 popup test**, reviewer worker chạy **7/7 regression popup** và **9/9 probe scheduler**. Hai lệnh mới xếp sau balance, ba lần gửi trùng vẫn chỉ một job; refresh không POST nhận thưởng, check-in đủ điều kiện chỉ một POST. Stop/remove/tắt tài khoản trước khi job chạy đều không phát request bổ sung; check-in opt-out trả DISABLED. Không cần đổi scheduler.
- Edge headless **158.0.4370.61**, **32/32 kiểm tra PASS** bằng DOM thật và thao tác chuột CDP: click hai nút khi own/other balance, bấm lặp, chờ response, stale idle, khóa active/stopping/unknown/expired/opt-out/server và Stop trước ACK. Không có runtime exception. Dùng profile riêng, runtime giả trên loopback, chặn hostname production; **chưa kiểm chứng MV3 cài thật, Chrome hoặc API/tài khoản thật**. Không tạo/review ảnh thị giác. [Script](../.superpowers/popup-manual-actions-browser-smoke.mjs), [report](../.superpowers/popup-manual-actions-browser-smoke/report.json).
- Popup SHA-256 được root/reviewer/browser/ZIP đối chiếu: `e3fd3d7143ddb6f336ffede92f29ddea8522bdfa372bc0b3b80a6acf2e27c1a8`. Worker `f607c79b963bea0caa5f84568c6d1e24259a2bbe3cee046eb47b0f82cd122e28` và register helper `d69d9f2f25a4b54212bfde8f4020906f281b86c72d0aa7bd0de57f3e0d59c312` giữ nguyên như 0.5.12.
- `npm run package` **PASS**; Python xác minh độc lập **16 entry**, allowlist/không trùng, CRC, từng byte nguồn, version 0.5.13, manifest ngoài version giữ nguyên và không fixture. So với ZIP 0.5.12 chỉ đổi popup, README và manifest; gói 0.5.12 giữ nguyên hash cũ. Gói [XingchiBot-0.5.13.zip](../dist/XingchiBot-0.5.13.zip), **79.751 bytes**, SHA-256 `a92a6c75d5c04ca0f439c7e71a46e726d3ead67fc3e35fb87dc13bfe92ab6de3`. [Verifier](../.superpowers/verify-popup-manual-release.py), [report](../.superpowers/popup-manual-release-verification.json).
- Cập nhật: giải nén ghi đè đúng thư mục extension đã nạp → **Tải lại** tại `chrome://extensions` → đóng/mở popup, xác nhận **v0.5.13**. Không gỡ extension để giữ dữ liệu. Nếu đang xử lý job khác, Dừng, hết phiên hoặc chưa bật điểm danh thì nút tương ứng vẫn khóa đúng điều kiện. Không dùng credential/API production, stage, commit hoặc push trong lượt này.

## Bản 0.5.12 — 12/12/2026 — Dùng lại một tab nguồn

- Người dùng yêu cầu xác minh trước rồi đặt câu hỏi; probe baseline xác nhận 3 lượt thêm → 3 tab, 3 lượt đăng ký → 3 tab và đăng nhập lại không có phiên dùng được cũng mở thêm tab. Người dùng chọn **Dùng lại 1 tab nguồn**, giữ tab sau thao tác, giữ các tab tự mở; điểm gây tích tab được xác nhận là Thêm tài khoản và Đăng ký nhanh.
- Worker chỉ dùng ID tab do chính bot tạo, lưu ID vào session để phục hồi qua worker restart. Không tìm tab nguồn bất kỳ để nhận quyền sở hữu. Đóng hoặc rời origin làm mất quyền dùng lại; lần sau tạo tab thay thế. Thêm/đăng ký/đăng nhập lại/chuyển tài khoản dùng chung khóa thao tác. Xác nhận/hết hạn dọn candidate mà giữ tab; không tự đóng/gom tab cũ trước cập nhật.
- Trước khi thay phiên trên tab dùng lại, điều hướng cứng hủy document/helper cũ, rồi dọn access/refresh/sessionStorage và điều hướng sạch theo luồng cần thiết. Listener được đăng ký trước navigation, chờ loading → complete, kiểm tra origin trong đoạn chèn và sau các await. Candidate/nonce mới không kế thừa credential hoặc danh tính cũ; document đã thay bị từ chối khi trình duyệt cung cấp ID. Không khóa capture vào document login duy nhất vì đăng nhập có thể mở document dashboard mới; Chrome 102 vẫn dùng prepared/nonce/tab/frame/origin và chờ navigation.
- Tiến độ đăng ký gắn nonce, start lặp cùng nonce được ACK nhưng không chạy lại; job mới/pagehide hủy job cũ trước điền/click/report. Worker chỉ coi `{ok:true}` là đã chuyển giao thành công, giữ retry 10 lần cách 250 ms; hết retry báo helper-unavailable và dọn pending. Mật khẩu không vào storage/snapshot/log. Chuyển tài khoản chỉ ghi đúng cặp access/refresh lên tab bot, giữ route không phải trang auth; phiên website đúng ID trên tab khác vẫn có thể được đọc để kết nối lại, không điều hướng/chèn ghi lên tab đó.
- TDD: **7/7 regression đầu lỗi trên 0.5.11 rồi đạt**. Helper **25 lỗi/26 bài trước sửa → 26/26 đạt**. Review ACK có **3/3 lỗi trước guard rồi đạt**, bổ sung biên `{ok:"true"}`. Tổng thêm **23 bài tab nguồn + 26 bài helper**, gồm worker restart, manual tab, closed/off-origin, concurrency, stale nonce/document/progress, expiry giữa navigation, hủy helper trước thay phiên và ACK.
- Kiểm tra cuối: `node --test --test-reporter=tap tests/*.test.mjs` **408/408 PASS**, 0 fail/skip/cancel; `npm run check` **PASS**; `git diff --check` **PASS** (cảnh báo LF/CRLF, không lỗi whitespace). [TAP cục bộ](../.superpowers/source-tab-tests.tap). Hai reviewer độc lập đều chạy **49/49** bài tab/helper và không còn finding. Worker review thêm **7/7 probe** (retire helper ba luồng, remove/revision trong navigation, remove lúc đọc credential, off-origin khi chèn); UI review thêm **5/5 trường hợp ACK** và probe helper/worker xác nhận pagehide trước cài token, CAPTCHA sẵn sàng muộn vẫn 0 click cũ.
- Hash runtime được hai reviewer và ZIP đối chiếu: worker `f607c79b963bea0caa5f84568c6d1e24259a2bbe3cee046eb47b0f82cd122e28`; helper đăng ký `d69d9f2f25a4b54212bfde8f4020906f281b86c72d0aa7bd0de57f3e0d59c312`. Không thêm quyền, dependency hoặc polling; UI/API key và các runtime còn lại giữ nguyên byte so với 0.5.11.
- `npm run package` **PASS**. Python xác minh độc lập đủ **16 entry** đúng allowlist/không trùng, CRC, từng byte nguồn, manifest/package **0.5.12**, manifest ngoài version giữ nguyên và không có fixture. So với ZIP 0.5.11 chỉ đổi manifest, worker, register helper và README. Gói [XingchiBot-0.5.12.zip](../dist/XingchiBot-0.5.12.zip), **79.558 bytes**; SHA-256 `43c19a7c4594482aa30fffbcada979edb66dc854e93a45990fc471a72fed2088`. [Verifier cục bộ](../.superpowers/verify-source-tab-release.py), [report](../.superpowers/source-tab-release-verification.json).
- Cập nhật bằng giải nén ghi đè đúng thư mục extension đang nạp → **Tải lại** ở `chrome://extensions` → đóng/mở lại popup để thấy 0.5.12; không gỡ extension để giữ dữ liệu. Tab đã tích từ trước được giữ, có thể tự đóng bớt. Website cùng profile vẫn chia sẻ phiên localStorage/cookie; đây là quản lý một tab, không phải cách ly profile.
- Bằng chứng là test tổng hợp VM/DOM, chưa kiểm chứng bản này bằng extension MV3 cài thật/CAPTCHA hoặc tài khoản thật. Không gọi API production, dùng credential thật, stage, commit hay push trong lượt bản sửa này.

## Rà nội dung Git trước commit — 12/12/2026

- Người dùng làm rõ yêu cầu là tránh lộ **ảnh, chuỗi credential và dữ liệu nhạy cảm qua commit**. Không thay hành vi runtime hay tương thích trình duyệt trong lượt này.
- Không stage ảnh chụp, capture HTML/JSON, log, profile, ZIP hoặc evidence tài khoản. `.superpowers/`, `.dsh-permission-recovery/`, báo cáo `LIVE-RECON-*.md` và `research/FEATURE-MAP-*.md` được ignore; các báo cáo khảo sát/ACL từng tracked được bỏ theo dõi ở cây hiện tại và giữ nguyên bản cục bộ. Các liên kết `.superpowers/` bên dưới là bằng chứng cục bộ, không phải tệp phát hành trong Git.
- Quét đầu **72 tệp văn bản làm việc và 132 blob lịch sử**. Sau khi loại hiện vật, mở rộng mẫu cho JSON/biến môi trường/tên key và tự kiểm bằng 5 canary giả: **42 văn bản + 132 blob lịch sử**, 319 match literal; index cuối có **42 văn bản + icon ứng dụng giữ nguyên**, 66 match literal đều thuộc test. Không có match JWT/provider-key/private-key theo các mẫu đã chạy. Sáu fingerprint chưa nhận marker trong lịch sử và năm trong index đã được đọc ngữ cảnh: tất cả là fixture tĩnh giả của khôi phục, phiên cũ, đăng ký hoặc lỗi API. Đây là rà mẫu và mã nguồn, không bảo đảm nhận diện mọi định dạng secret.
- Kiểm tra mới trước commit: `npm test` **359/359 PASS**, `npm run check` **PASS**. Review bổ sung UI **85 bài chọn lọc + 15 probe PASS**; worker **62 bài chọn lọc + 4 nhóm probe PASS**. Các giá trị được dùng là tổng hợp; không gửi API production hoặc dùng credential thật.
- Review privacy độc lập trên toàn bộ **43 blob trong index: PASS**, không có finding cụ thể chặn commit. Chỉ có icon PNG ứng dụng giữ nguyên từng byte so với HEAD, không metadata phụ hoặc dữ liệu nối cuối; không có ảnh nhúng, URL chứa credential, đường dẫn user hay SID trong tree mới. Rà literal entropy cao bổ sung chỉ gặp tên gói/asset công khai và fixture tổng hợp. `git diff --cached --check`: **PASS**.
- Phạm vi loại bỏ dữ liệu chỉ áp dụng cây/commit mới. Bản báo cáo cũ vẫn có thể tồn tại trong các commit cha; không sửa lịch sử hoặc force-push. Không phát hiện credential thật trong các mẫu lịch sử đã rà; có metadata máy và quan sát tài khoản trong báo cáo cũ.

## Bản 0.5.11 — 11/12/2026 — API key có ẩn/hiện và sao chép

- Yêu cầu trực tiếp: thêm API key cho từng tài khoản trong popup, dashboard và danh sách quản lý, có ẩn/hiện, bảo mật; người dùng bổ sung rõ nút **Sao chép**. Mặc định kỹ thuật đã thông báo: tải theo yêu cầu, Hiện trước Sao chép và tự che 30 giây; không ghi là người dùng đã chọn riêng các mặc định này.
- Mỗi khung có **Tải danh sách**, tên/ID/trạng thái và phân trang; **Hiện / Ẩn / Sao chép** cho đúng key được chọn. Không tự đọc khi mở/focus UI, cập nhật số dư hoặc chạy automation; chỉ đọc khóa có sẵn, không tạo/sửa/xóa key. Không có khóa và hết phiên có thông báo riêng.
- Hợp đồng API đối chiếu từ asset website và router upstream đã capture: GET `/api/v1/keys?page=N&page_size=10`, GET `/api/v1/keys/:id`; không dùng comment handler cũ `/api-keys`. List có thể trả plaintext nhưng worker chỉ chuyển metadata tối thiểu đã lọc cho UI; reveal chỉ chuyển đúng một khóa tới trang yêu cầu. Đây chưa phải xác minh schema/deployment production hiện tại.
- Worker chỉ nhận đúng popup/dashboard của extension, dùng phiên riêng đã lưu, kiểm tra profile ID, `user_id` và key ID. Job dùng scheduler/controller/khoảng cách hiện có; giữ checkpoint, intent, mốc full-check và kết quả automation khi đọc key lỗi thông thường. Lỗi auth chỉ vô hiệu hóa tài khoản đó. Promise trong `jobs` và `workTail` resolve void, không giữ payload plaintext; key không vào account state, local/session storage, snapshot/broadcast, log, badge hoặc thông báo. HTTP đọc dùng `cache: no-store`.
- Widget có epoch/version/account/selected-key/context guards, chỉ dùng `textContent`; không đặt khóa trong URL/title/dataset/ARIA/feedback. Tự che và xóa DOM khi 30 giây, blur, hidden, pagehide, đóng quản lý, thu gọn/lọc bỏ, gỡ/kết nối lại, Stop hoặc worker đổi instance. Main/manage có widget riêng cho cùng ID; giữ node và deadline qua cập nhật số dư/busy, không kéo dài thời gian hiện. Sao chép kiểm tra deadline ngay trong click, gọi clipboard đồng bộ trước await; lỗi và phản hồi muộn đều dùng thông báo chung.
- Regression worker: **23/23 lỗi trước triển khai rồi đạt**; thêm 8 biên gia hạn/auth/phân trang/hủy. Hai regression credential refresh cũ trong tên và Stop khi queue nghỉ đã quan sát **2/2 lỗi trước sửa**, sau sửa đạt. Review độc lập tái hiện tên chứa credential trung gian khi profile và list đều gia hạn; regression chính thức **1/1 lỗi trước sửa rồi đạt**, bổ sung cặp credential sau profile vào tập lọc. Tổng **34 bài API key worker**.
- Regression UI: **36/36 lỗi trước triển khai rồi đạt**, thêm 9 biên clipboard/lifecycle/thứ tự phản hồi; ba biên metadata phân trang không nhất quán đã quan sát **3/3 lỗi trước sửa rồi đạt**. Tổng **48 bài API key UI**. Root chạy full `npm test` sau sửa cuối: **359/359 đạt**, 0 lỗi/bỏ qua; `npm run check`: **PASS**, manifest/package **0.5.11**. `git diff --check`: **PASS**, chỉ cảnh báo LF/CRLF, không lỗi whitespace.
- Review độc lập **worker và UI: PASS**, không còn finding mở. Reviewer tự chạy **82/82 bài API key** và **11/11 probe bổ sung** (5 worker, 6 UI): void scheduler, Stop trong publish cuối, cleanup ném lỗi vẫn dọn và đọc tiếp được, Stop giữa gia hạn/credential trung gian; thứ tự list, node đã tháo, khung ẩn không fetch/reveal/copy, đóng/mở quản lý không kế thừa, Stop ngoài UI và filter bỏ widget đúng. Hash được reviewer/root đối chiếu: worker `107ba021c69dfe3f5c51eed0bed6dc3291124d2f6e3e787fd1e513b39094e11e`; widget `86bdd72e5f69cf0a71b988fd6f3af7359d1a46ebb3c42ad25e816a176de90e11`; popup `cbe11bc63ac4727af8bc28f1eb65c2c400e4adc09eece2a415d4297ad7bf773c`; dashboard `93c77cb71c0e0906232249c1ff1c4ef7571e3f2177db8a52582d81c3115e2bc1`.
- Browser smoke cuối: **25/25 PASS** trên Edge headless **158.0.4370.61**, profile riêng, CDP, DOM và thao tác chuột thật, clipboard write thật không thêm quyền extension. Phủ popup/dashboard/manage, trạng thái che/mở/copy, mất focus thật, đóng khung, giữ node qua balance broadcast, khóa dài và viewport 390px. Dùng runtime giả trên loopback, chặn hostname production; **không xác minh MV3 messaging/storage thực hoặc API/tài khoản thật**. Ảnh chụp được tạo nhưng model phiên này không đọc được ảnh, chỉ xác minh DOM/geometry; không tuyên bố review thị giác. Script và report: [smoke](../.superpowers/api-key-browser-smoke.mjs), [report](../.superpowers/api-key-browser-smoke/report.json).
- Đóng gói `npm run package`: **PASS**. Python xác minh độc lập **16 entry** đúng allowlist, không trùng, CRC hợp lệ, từng byte khớp source, manifest/package 0.5.11, toàn bộ manifest ngoài version giữ nguyên, không có marker credential/fixture test. So với ZIP 0.5.10 chỉ đổi worker, hai giao diện/HTML/CSS, README và manifest; thêm helper API key. Bridge, helper đăng nhập/đăng ký, insights, dashboard model và icon giữ nguyên từng byte. Gói [XingchiBot-0.5.11.zip](../dist/XingchiBot-0.5.11.zip), **78.639 bytes**; SHA-256 `1b8de9c484b0b2b501969b15c2a0c27d65e94d0fe98a177eca13fb756b1f7463`. Verifier và report: [verifier](../.superpowers/verify-api-key-release.py), [report](../.superpowers/api-key-release-verification.json).
- Cập nhật: giải nén ghi đè đúng thư mục extension đang nạp, **Tải lại** tại `chrome://extensions`, đóng giao diện cũ và mở lại để thấy v0.5.11. Không gỡ extension để giữ tài khoản/lựa chọn. Trong tài khoản, bấm **Tải danh sách → Hiện → Sao chép**; có thể **Ẩn** ngay. **Ẩn không xóa clipboard/lịch sử clipboard hệ điều hành**, không thay cho khóa máy/quyền truy cập profile; người đang nhìn màn hình hoặc có DevTools vẫn đọc được lúc hiện.
- Không thêm dependency, quyền Chrome hoặc polling; không gọi production API, dùng credential thật, commit hoặc push. Các luồng sự kiện vé/số dư 0.5.10 vẫn có regression trong full suite.

### Hậu kiểm UX nhiều tài khoản — 11/12/2026

- Báo cáo ban đầu: chỉ thấy API key của một acc, các acc khác không tải được trên popup/dashboard/manage. Qua câu hỏi lựa chọn, người dùng xác nhận thông báo thực tế là **Chưa có API key** và các acc đó **chưa tạo API key**. Với dữ kiện này, nguyên nhân là chưa có khóa gọi API để hiển thị; kết nối phiên đăng nhập không tự tạo key. Không phát hành bản sửa hoặc thêm POST tạo khóa.
- Trace: `api-keys.js` chỉ hiện thông báo trống sau khi response thành công/đúng account/version/context, hợp lệ metadata và `items` rỗng. Worker map danh sách 1:1, không lọc bỏ key của acc khác; lỗi auth/API/schema có nhánh riêng. Không suy ra toàn bộ tài khoản không có key chỉ từ trang trống khi `total` có thể khác 0; kết luận trường hợp này dựa thêm xác nhận trực tiếp của người dùng.
- Root native smoke **31/31 PASS** trên Edge 158: tạo ba tài khoản tổng hợp qua harness worker thực, nối request/broadcast qua loopback tới DOM popup/dashboard/manage; thử tải→hiện→copy ở từng acc theo thứ tự khác nhau, mỗi tài khoản nhận đúng key riêng và credential gắn đúng resource. [Builder](../.superpowers/build-multi-account-api-key-smoke.mjs), [runner](../.superpowers/run-multi-account-api-key-smoke.mjs), [report](../.superpowers/multi-account-api-key-smoke/report.json). Lượt đầu script kiểm thử mất selector tạm khi dashboard dựng lại thẻ; chuyển dấu định vị sang widget được giữ nguyên, sau đó chạy đủ đạt. Không có sửa runtime để làm test đạt.
- Review UI độc lập **25/25 probe DOM PASS**: 3 ID/version khác nhau, cùng keyId để ép cách ly, phản hồi đảo thứ tự, bận/hết phiên ở acc đầu không chặn acc sau, sort/collapse/focus/main/manage. Review worker **5/5 probe đa tài khoản PASS**: queued reads, empty list riêng, auth lỗi/gia hạn/sai ID cô lập; matrix schema **16/16** theo kết quả dự kiến, không có bằng chứng cần nới ownership/schema checks.
- Kiểm tra tập trung `API key empty list` chạy lại **2/2 PASS** ở worker và widget; verifier ZIP/source chạy lại **PASS**, đủ 16 entry, từng byte nguồn/CRC/version/quyền, SHA-256 gói giữ nguyên. Chỉ thêm tài liệu và công cụ kiểm chứng ngoài gói, không thay runtime. Bằng chứng và tự đánh giá: [findings](../.superpowers/multi-account-api-key-findings.md).
- Giữ bản 0.5.11, runtime và ZIP đã giao không thay đổi. Kiểm tra dùng tài khoản/API tổng hợp, chưa dùng phiên hoặc API production. Hướng xử lý: **Chuyển tài khoản** tới đúng acc trên website, tạo API key nếu cần, rồi quay lại tiện ích **Tải lại danh sách → Hiện → Sao chép**. Không cần gỡ hoặc kết nối lại tài khoản chỉ vì chưa có API key.

## Bản 0.5.10 — 11/12/2026 — Phát hiện và chạy vé spin mới

- Báo cáo người dùng: website Xingchi có vé mới, tài khoản đã bật Tự spin nhưng tiện ích không phát hiện/chạy. Tái hiện hai nguyên nhân: checkpoint hết vé khiến Bắt đầu tất cả bỏ qua tài khoản; sự kiện vé bị hoãn sau mọi job nền, hoặc mất giữa lần xóa ticket alarm và balance batch mới. Probe độc lập tái hiện cả mất tín hiệu với hai tài khoản và bị hoãn liên tục khi có nhiều tín hiệu số dư.
- Bắt đầu tất cả/Bắt đầu hàng đợi chủ động kiểm tra lại vé cho tài khoản bật spin sau khi được nhận vào scheduler. Không xóa checkpoint điểm danh đã xác nhận hoặc intent spin chưa rõ; automatic wake thông thường vẫn bỏ qua tài khoản đã hoàn thành. Tài khoản tắt spin không phát POST.
- Dùng chung `hasNonBalanceJobs()` cho admission và ticket deferral: sự kiện vé/alarm được giữ queue trước await đầu tiên và nối sau balance job đang bay. Balance pass tiếp theo không làm mất hoặc trì hoãn vé vô hạn; vẫn giữ full-refresh guard, khoảng cách job, revision/generation và trailing balance event.
- Review phát hiện race Dừng trước lúc queue được giữ: source wake đang chờ xóa ticket alarm có thể tiếp tục bằng generation mới và gửi draw sau Stop. Ba regression đã lỗi trước sửa (balance đang bay/đã xong và queue đang nghỉ). `runAutomation` giữ generation trước await và kiểm tra trước gọi queue; Stop luôn tăng generation để hủy cả wake chưa có job. Sự kiện cũ không thể khởi động lại sau Dừng; sự kiện mới vẫn dùng cơ chế hiện có.
- **12/12 regression vé mới lỗi trước sửa**, sau sửa đạt; **3/3 regression Stop lỗi trước guard**, sau guard đạt. Phủ manual Start/double-start, lottery/checkin/navigation/alarm, cooldown, sustained/trailing balance, Stop/remove/tắt spin, intent chưa rõ và balance bắt đầu trong alarm cleanup. Test checkpoint cũ được cập nhật để phân biệt explicit Start với automatic wake.
- `npm test` cuối: **277/277 đạt**, 0 lỗi, 0 bỏ qua; `npm run check`: **PASS**, manifest/package 0.5.10; `git diff --check`: **PASS**, chỉ cảnh báo LF/CRLF. Review độc lập cuối **PASS**, tự chạy **53/53 bài chọn lọc**, bốn tổ hợp Stop (balance/idle × cached-empty/chưa xử lý) đều không phát request mới/POST sau Stop, và ba probe storage publish, sustained balance/opt-out/trailing, giữ nguyên intent/không replay đều đạt. Không còn finding mở.
- SHA-256 worker được reviewer và root đối chiếu: `c7e5770c3f4b42ee944a6d2f8145b4e9d64233e5a29b5bf0b95a5b263c6dfaa6`. Runtime so với ZIP 0.5.9 chỉ đổi worker, README và version manifest. Không mở rộng profile/auth-me thành spin trigger, không thêm polling, dependency hoặc quyền Chrome.
- `npm run package`: **PASS**. Python xác minh độc lập đúng 15 entry/allowlist, không trùng, CRC hợp lệ, từng byte khớp source, version đúng, manifest ngoài version giữ nguyên và không có fixture credential. Gói [XingchiBot-0.5.10.zip](../dist/XingchiBot-0.5.10.zip), **72.165 bytes**; SHA-256 `5a312f5002e38fb53c0a290336ab6f70e016af350a05f946f416f5e2bd3b5544`.
- Sau cập nhật: ghi đè đúng thư mục extension đã nạp, bấm **Tải lại** tại `chrome://extensions`, đóng giao diện cũ và mở lại để thấy v0.5.10; không gỡ extension. Bấm **Bắt đầu tất cả** một lần để đọc/chạy vé mới theo lựa chọn từng tài khoản. Tải lại/điều hướng website hoặc GET trạng thái vé/điểm danh phù hợp cũng cho phép tự kiểm tra; sự kiện sát nhau có thể chờ khoảng 30 giây và còn phụ thuộc lượt đang bay/mạng. Profile/auth-me tự làm mới chỉ cập nhật số dư; thay đổi ngoài Chrome không có tín hiệu cần lần đọc hoặc sự kiện tiếp theo.
- Các test/probe dùng API/tài khoản tổng hợp trong VM/DOM. Chưa kiểm chứng trên native Chrome/tài khoản thật; không cài dependency, gọi production API, commit hoặc push.

## Bản 0.5.9 — 11/12/2026 — Bắt đầu khi đang đọc số dư nền

- Tái hiện từ 0.5.8: balance job đặt `account.busy` dù `queue.running` vẫn false. Popup, thanh hàng đợi và khung quản lý coi mọi busy là automation, khóa nút bắt đầu; worker cũng trả BUSY do `jobs.size > 0`. Probe độc lập xác nhận profile GET đang bay, queue nghỉ, lệnh bắt đầu bị từ chối.
- Snapshot thêm `busyKind` lấy từ loại job nội bộ, dọn khi kết thúc; không đọc lại từ snapshot cũ và không đưa vào metadata bền. Các nút bắt đầu bỏ qua riêng busy do balance, còn Dừng và khóa làm mới/thao tác tài khoản vẫn giữ. Lúc đang dừng hoặc có hàng đợi đã nhận, nút bắt đầu vẫn khóa.
- Worker nhận lệnh bắt đầu thủ công khi tất cả job hiện tại chỉ đọc số dư và chưa dừng. `queue.running` được giữ trước await đầu tiên, công việc mới nối vào `workTail` cũ. Bấm lặp dùng cùng queue; không chờ rồi tạo queue với generation mới sau Dừng. Không xóa trailing balance event hoặc thay checkpoint/intent.
- Regression đầu **7/7 lỗi** trước sửa (UI khóa và worker BUSY/thiếu phân loại), sau sửa **7/7 đạt**. Phủ popup, dashboard và khung quản lý, nhiều tài khoản, double-start, trailing balance, Stop/remove/toggle trước POST, loại công việc được dọn và giữ BUSY cho manual full-refresh.
- `npm test`: **262/262 đạt**, 0 lỗi, 0 bỏ qua; `npm run check`: **PASS**, manifest/package 0.5.9; `git diff --check`: **PASS**, chỉ cảnh báo LF/CRLF. Review độc lập **PASS**, 37 bài chọn lọc và 3 probe: Stop trong publish đầu bị trì hoãn; double-start/trailing cho hai tài khoản; spin chưa rõ không bị phát lại. Không còn finding regression; SHA-256 ba runtime worker/popup/dashboard khớp nguồn root đóng gói.
- `npm run package`: **PASS**. Gói [XingchiBot-0.5.9.zip](../dist/XingchiBot-0.5.9.zip), **71.977 bytes**; SHA-256 `cc40dbd450490273eaad9022840a7c780365f708c8439fe4002d2c442e3f4f14`. Python xác minh độc lập đúng 15 entry/allowlist, không trùng, CRC hợp lệ, từng byte khớp source, version đúng và manifest ngoài version giữ nguyên. So với 0.5.8 chỉ worker, popup, dashboard, README và manifest đổi; không có fixture credential.
- Test dùng API/tài khoản tổng hợp. Chưa kiểm chứng trên Chrome/tài khoản thật; Python được cung cấp không có Playwright. Không cài dependency, gọi production API, commit hoặc push. Cập nhật bằng ghi đè đúng thư mục extension đang nạp rồi **Tải lại**, không gỡ extension.

## Bản 0.5.8 — 11/12/2026 — Số dư theo sự kiện

- Theo lựa chọn event-driven: sau mỗi POST điểm danh/spin/mở hộp của bot, đọc profile trong cùng khóa và phát số dư đã xác minh tới popup/dashboard, lưu bền theo ID. Không tự cộng tiền thưởng. POST mất phản hồi vẫn đọc số dư với controller riêng nhưng giữ intent và không phát lại.
- Native `webRequest.onCompleted` chỉ nhận exact origin/initiator, tab ID nguyên không âm, HTTP 2xx và allowlist method/path: GET profile/auth-me hoặc POST checkin/draw/box/redeem/aff-transfer. Không đọc header/body hoặc nhận credential website. Sự kiện không biết ID chỉ đọc profile bằng phiên đã lưu của các tài khoản đang kết nối, xác minh ID trước ghi. Gộp burst và giữ trailing event trong GET cũ.
- Luồng số dư dùng scheduler/revision/generation cũ, giữ nguyên kết quả/lỗi thao tác, completion/intent, mốc kiểm tra toàn bộ và freshness usage. Lỗi đọc thường giữ số dư cũ và lỗi profile riêng; auth lỗi chỉ vô hiệu hóa tài khoản đó. Stop dừng cả batch/trailing event; remove/reconnect ngăn ghi dữ liệu/credential muộn.
- Timeout đọc số dư được cô lập để không hủy GET xác minh thao tác đã thành công. Gia hạn 401 có signal/deadline, bắt buộc profile đúng ID và lưu cặp access/refresh dưới khóa storage với rollback khi hủy giữa lần ghi. Lượt cập nhật số dư có thể POST auth/refresh theo cơ chế gia hạn; không tự POST điểm danh/spin/hộp.
- Bằng chứng: **11/11 regression đầu lỗi trước sửa**, sau sửa xanh. Nhóm timeout/cancel **6 lỗi / 7 bài** trước sửa, sau sửa xanh; thêm các biên storage rollback, renewal thành công, cách ly ID và recovery lỗi. Nguồn thanh toán **1/1 lỗi** trước thu hẹp allowlist, sau sửa xanh. Nhóm số dư cuối **27/27 đạt**; full `npm test` **255/255 đạt**, không lỗi/bỏ qua; `npm run check` đạt version 0.5.8, `git diff --check` đạt (chỉ cảnh báo LF/CRLF).
- Review độc lập: **PASS**, 28 bài chọn lọc và 3 probe độc lập đạt (stop giữa profile riêng, deadline gia hạn, gia hạn sai ID). Hai finding P2 đã có regression đỏ/xanh: số dư phục hồi không dọn dấu cảnh báo cũ; stop/toggle giữa profile sau POST còn lọt GET lottery/hộp tiếp theo. Dùng bằng chứng đọc profile riêng chỉ ở bộ nhớ cho LOW_BALANCE và truyền CANCELLED thoát toàn bộ lượt; không đổi mốc full-check hoặc intent đã gửi.
- Quyết định nguồn: không bắt payment verify/resolve vì website gọi lặp 2–15 giây khi đơn pending; HTTP 2xx không phân biệt đã cộng tiền. Dùng GET `/auth/me` do `refreshUser()` gọi sau thanh toán thành công. Website cũng tự đọc route này mỗi 60 giây khi mở trong asset đã lưu: các tín hiệu đó có thể kích hoạt đọc profile đã lưu, nhưng extension không thêm timer/alarm polling số dư. Đây là bằng chứng asset đã capture, chưa kiểm chứng deployment hiện tại.
- Đã đối chiếu runtime với ZIP 0.5.7: chỉ worker, manifest và README đổi. `npm run package`: **PASS**. Python xác minh độc lập đúng **15 entry**, không trùng, CRC hợp lệ, từng byte khớp source, version 0.5.8, toàn bộ manifest ngoài version giữ nguyên và không có fixture credential.
- Gói: [XingchiBot-0.5.8.zip](../dist/XingchiBot-0.5.8.zip), **71.590 bytes**; SHA-256 `107269e5329be3049f76efce7ada6de1e649a46b96613b70f306b8eb1e76b6d6`. Ghi đè đúng thư mục extension đang nạp rồi vào `chrome://extensions` bấm **Tải lại**; không gỡ extension để giữ dữ liệu.
- Mọi test dùng tài khoản/API tổng hợp; chưa chạy trực tiếp trên Chrome/tài khoản thật. Cập nhật tuần tự còn phụ thuộc job đang bay, khoảng cách 2 giây và mạng. Thay đổi ngoài Chrome không có sự kiện chỉ thấy ở lần đọc/sự kiện kế tiếp hoặc **Làm mới**.

## Bản 0.5.7 — 11/12/2026 — Giữ số dư sau reload

- Đã tái hiện lỗi bằng ba tài khoản đã điểm danh/hết vé: khi kho session trống, cả ba mất số dư mặc dù checkpoint và mốc kiểm tra vẫn còn. Startup bỏ qua tài khoản đã hoàn thành nên không có GET để lấp phần hiển thị bị mất. Nguyên nhân: profile/số dư chỉ được lưu trong snapshot session.
- Metadata cục bộ nay giữ riêng số dư chính hữu hạn theo đúng ID tài khoản. Khôi phục vào `dashboard.profile.balance` cho cả popup, dòng thu gọn và bảng tổng hợp; không gọi API hay thay mốc kiểm tra chỉ để khôi phục số dư. Số dư 0 được giữ, chưa có dữ liệu vẫn chưa biết; các mục dashboard khác giữ cách lưu phiên hiện có.
- Metadata đã có trường `balance` được ưu tiên, kể cả null hoặc dữ liệu sai kiểu; snapshot phiên cũ không hồi sinh số dư đã xóa. Metadata bản cũ chưa có trường này được migrate từ số dư session hợp lệ và lưu trước khi phục vụ UI. Hết phiên/sai danh tính dọn số dư qua đường invalidation hiện có; xóa tài khoản xóa luôn cache.
- Regression đầu: **7 lỗi / 9 bài** trước sửa; sau sửa **9/9 đạt**. Review độc lập phát hiện số dư legacy sai kiểu còn ở snapshot đầu; regression bổ sung **1/1 lỗi** trước normalization, sau sửa đã xanh trong full suite.
- `npm test`: **PASS — 228 bài**, 0 lỗi, 0 bỏ qua. `npm run check`: **PASS**, manifest/package khớp **0.5.7**. `git diff --check`: **PASS**, chỉ cảnh báo LF/CRLF. Đã đối chiếu diff runtime với ZIP 0.5.6, giữ nguyên các bảo vệ phiên/automation của bản đó.
- Review cuối độc lập: **PASS**, không còn phát hiện cụ thể; **28/28 test chọn lọc** và **6 nhóm probe trong bộ nhớ** đạt (đảo thứ tự/ID, zero/negative, legacy sai kiểu, identity lỗi, profile mới không có số dư và invalidation, sự kiện chỉ đổi số dư). Mọi probe khôi phục ghi nhận **0 request API**.
- `npm run package`: **PASS**. Python xác minh độc lập đúng **15 entry**, CRC hợp lệ, từng byte khớp source, version 0.5.7 và quyền Chrome giữ nguyên. So với ZIP 0.5.6, chỉ manifest, worker và README đổi trong runtime; không có fixture test.
- Gói: [XingchiBot-0.5.7.zip](../dist/XingchiBot-0.5.7.zip), **70.334 bytes**; SHA-256 `c74a02739c941774749a24b50d3e692e079d126460fe83e62e635c325b0708a0`.
- Nếu bản 0.5.6 đã mất kho session trước nâng cấp, không thể suy ra lại số dư cũ từ nhật ký chỉ lưu kết quả. Sau cập nhật, dùng **Làm mới tất cả** một lần để lấy số dư qua GET; không cần chạy điểm danh/spin. Số dư hiển thị sau reload là lần đọc gần nhất.
- Các test dùng tài khoản/API tổng hợp. Chưa chạy trực tiếp trên Chrome hoặc tài khoản thật; không gọi API production, cài dependency hay commit/push.

## Bản 0.5.6 — 11/12/2026 — Kết nối qua đăng nhập có giới hạn

- Theo lựa chọn người dùng: bỏ nhập access token thủ công ở popup, bảng tổng hợp và worker; lệnh cũ bị từ chối trước request/ghi credential. Tài khoản đã lưu vẫn được giữ, không có migration xóa tài khoản.
- Chỉ nhận phiên trong lần thêm/đăng ký/kết nối lại do người dùng khởi tạo. Tab, frame nguồn, origin và nonce phải khớp; bridge xin phép trước khi đọc phiên. Token website lỗi không được dùng để suy ra tài khoản đang kết nối nào đã hết phiên.
- Tài khoản đã xác minh chờ xác nhận không bị sự kiện website thay thế. Luồng kết nối lại giữ công tắc, nhãn, mốc đã kiểm tra và dấu intent chống gửi trùng; cặp access/refresh của đăng nhập thông thường vẫn được lưu và gia hạn.
- Bước kết nối có hạn 10 phút; alarm một lần, đọc trạng thái và thao tác xác nhận đều dọn candidate/credential tạm đã hết hạn. Đóng tab cũng dọn. Snapshot thêm mã lỗi kết nối đã lọc để UI hướng dẫn bắt đầu lại.
- Trạng thái chuẩn bị tab được lưu cùng intent; worker khởi động lại giữa lúc dọn phiên không được cấp quyền đọc phiên cũ. Candidate cũ không có dấu chuẩn bị hoàn tất phải bắt đầu lại; các tài khoản đã xác nhận không bị ảnh hưởng.
- Review độc lập tái hiện ba race: credential ghi xong sau khi hủy/hết hạn; cleanup cũ xóa alarm mới; restart làm mất khóa chuẩn bị chỉ ở bộ nhớ. Đã có regression đỏ trước sửa, sau đó bổ sung guard trước/sau lưu, rollback phiên cũ khi hủy, tuần tự hóa thao tác session/alarm và dấu chuẩn bị lưu bền.
- Bằng chứng worker: nhóm đầu **14 lỗi / 16 bài** trước sửa, sau sửa **16/16 đạt**; bridge xin phép trước đọc phiên có test đỏ/xanh; hai đường chuẩn bị/sender đăng ký có test đỏ/xanh; nhóm race review **4 lỗi / 4 bài** trước sửa và xanh sau sửa. Review cuối tự chạy **33 regression đạt** cùng hai probe hủy xác nhận giữ nguyên cặp token cũ. Mọi fixture dùng dữ liệu tổng hợp.
- UI: nội dung trước xác nhận nói rõ tài khoản mới bật điểm danh/spin và chạy sau xác nhận; kết nối lại giữ lựa chọn cũ. Bỏ nút lấy phiên khi không có tab liên kết, thay bằng hướng bắt đầu lại. Mở giao diện và làm mới chỉ đọc, không tự đánh thức automation.
- UI regression: trước sửa **34/44 đạt, 10 lỗi**; sau sửa **45/45 đạt**. Test lỗi đánh thức automation sau xác nhận cũng đã chạy đỏ trước sửa và xanh sau sửa; lỗi không bị thông báo thành công ghi đè.
- Kiểm tra tích hợp cuối: `npm test` **PASS — 218 bài**, 0 lỗi, 0 bỏ qua; `npm run check` **PASS**, manifest/package khớp **0.5.6**; `git diff --check` **PASS** (chỉ cảnh báo LF/CRLF). Đã rà soát diff giao diện và đối chiếu các entry runtime thay đổi với ZIP 0.5.5; không còn form/caller nhập token thủ công.
- `npm run package` **PASS**. Xác minh độc lập bằng Python: đúng **15 entry** theo allowlist, CRC hợp lệ, từng byte khớp source, phiên bản và quyền Chrome đúng; không có test hoặc dữ liệu tài khoản ngoài allowlist.
- Gói: [XingchiBot-0.5.6.zip](../dist/XingchiBot-0.5.6.zip), **70.052 bytes**; SHA-256 `8fd591cb44f5943137ce09470083ad2bd5261234e0be6cc3440862a7a7dd3bca`.
- Công cụ browser smoke được chuyển sang đăng nhập tổng hợp, bỏ form token; đã kiểm tra cú pháp Python. Chưa chạy smoke Chromium hoặc kiểm tra trực tiếp trên Chrome/tài khoản người dùng; không cài dependency, không gọi API production.

## Bản 0.5.5 — 11/12/2026 — Giữ mốc kiểm tra sau tải lại

- Đã tái hiện mất `lastCheckedAt` khi xóa kho session rồi khởi tạo worker: popup dùng giá trị này cho dòng Kiểm tra/Chưa kiểm tra, nhưng trước đó mốc chỉ được lưu trong snapshot phiên. Dấu đã điểm danh/hết vé vẫn lưu riêng và không đồng nghĩa với mốc hiển thị này.
- Mốc kiểm tra gần nhất nay được lưu trong metadata cục bộ và khôi phục bằng bộ kiểm tra ISO hiện có. Tải lại hoặc mở lại Chrome giữ mốc cũ; không dùng giờ khởi động làm mốc kiểm tra.
- Với bản cũ chưa lưu mốc trong metadata, ưu tiên snapshot phiên còn hợp lệ; nếu phiên đã mất thì tìm kết quả refresh/checkin/spin đã xác nhận trong nhật ký của đúng tài khoản. Kết nối tài khoản và request thất bại không được coi là một lần kiểm tra. Mốc đã khôi phục được lưu lại trước khi phục vụ popup, nên không mất khi tải lại lần nữa hoặc xóa nhật ký sau đó.
- Khôi phục mốc chỉ đọc dữ liệu cục bộ, không gửi thêm API. Số liệu dashboard vẫn ở kho phiên, giữ cách xử lý dữ liệu thiếu hiện có; không đưa dashboard hoặc credential vào metadata.
- Regression trước sửa: **5 lỗi / 6 bài**, đúng các đường mất mốc hoặc chưa làm sạch dữ liệu; sau sửa: **6/6 đạt**. `npm test` cuối: **PASS — 190 bài**, 0 lỗi, 0 bỏ qua. `npm run check`: **PASS**, manifest/package khớp 0.5.5.
- `npm run package`: **PASS**. Kiểm tra ZIP độc lập bằng Python: **PASS** — 15 entry theo allowlist, CRC hợp lệ, từng byte khớp source, version 0.5.5 đúng. `git diff --check` không có lỗi whitespace.
- Gói: [XingchiBot-0.5.5.zip](../dist/XingchiBot-0.5.5.zip), **69.281 bytes**; SHA-256 `f4a76c9841a94bcedfff60b9c39b668a9f5493e21fb966eba1aa764f5ef18290`.
- Nếu dữ liệu phiên và nhật ký của bản cũ đều đã mất hoặc không có kết quả xác nhận, không thể suy ra mốc kiểm tra trước đó: bấm **Làm mới** một lần để ghi nhận. Ghi đè đúng thư mục extension đang nạp, vào `chrome://extensions` bấm **Tải lại**, không gỡ extension.
- Kiểm thử dùng tài khoản/API tổng hợp; chưa kiểm tra trực tiếp trên Chrome và tài khoản của người dùng.

## Bản 0.5.4 — Hiển thị phiên bản trong popup

- Thêm số phiên bản cạnh tên Xingchi ở đầu popup, dùng chữ nhỏ và màu phụ theo theme hiện có. Đọc trực tiếp bằng `chrome.runtime.getManifest().version`, hiển thị ngay cả khi worker chưa trả trạng thái.
- Fixture Chrome của bộ test popup bổ sung `runtime.getManifest`; không thay đổi luồng automation hoặc quyền extension.
- `npm test`: **PASS — 184 bài**, 0 lỗi, 0 bỏ qua. `npm run check`: **PASS**, manifest/package khớp 0.5.4.
- `npm run package`: **PASS** — 15 tệp trong allowlist, so sánh từng byte với source.
- Gói: [XingchiBot-0.5.4.zip](../dist/XingchiBot-0.5.4.zip), **69.092 bytes**; SHA-256 `5be8d97d07faf931742a7771196799e76aecfa624acaacdbf12194facb131d6e`.
- Chưa kiểm tra hình ảnh popup trực tiếp trên Chrome đang dùng. Sau khi ghi đè đúng thư mục đã nạp và bấm Tải lại trong `chrome://extensions`, mở lại popup để thấy **Xingchi v0.5.4**.

## Bản 0.5.3 — 11/12/2026

### Ghi nhớ tài khoản đã hoàn thành

- Worker lưu checkpoint điểm danh/hết vé có hạn theo ID trong metadata cục bộ. Những tài khoản không còn việc được bỏ qua trước GET profile và trạng thái busy, kể cả sau khi đóng popup, worker khởi tạo lại hoặc Chrome khởi động lại trong ngày.
- Qua reset thì kiểm tra lại; mốc reset do server cung cấp còn được giữ sau khi mất kho session. Đổi múi giờ làm mất hiệu lực checkpoint cũ. Giá trị khôi phục sai hoặc quá xa trong tương lai không được dùng để chặn công việc.
- GET trạng thái vé/điểm danh hợp lệ từ website hoặc điều hướng trang Xingchi cho phép kiểm tra lại vé. Sự kiện sát nhau hoặc tới trong lúc làm mới được hẹn bằng alarm one-shot; không mất sự kiện sau phản hồi hết vé cũ hoặc sau các job làm mới riêng lẻ nối tiếp.
- Làm mới vẫn chỉ GET và có thể phát hiện vé mới. Kết quả POST chưa rõ vẫn giữ intent chống gửi lặp; lỗi và dữ liệu không xác nhận được không trở thành trạng thái hoàn thành.
- Review độc lập tìm ra việc snapshot phiên cũ có thể hồi sinh checkpoint đã bị hủy rõ ràng trong kho bền. Regression đã tái hiện lỗi; chỉ migrate từ session khi metadata cũ chưa có trường checkpoint, còn giá trị 0 đã lưu được ưu tiên.
- Tài khoản mới mặc định bật checkin và spin sau khi xác nhận; kết nối lại giữ lựa chọn cũ. Hộp quà vẫn mặc định tắt và giữ logic ngày riêng. Không thêm dependency hoặc quyền Chrome.
- Đã sửa hướng dẫn cũ nói mở/focus popup đánh thức automation: mã popup hiện chỉ đọc trạng thái. Chưa xác định được trigger live gây vòng chạy mà người dùng báo trên 0.5.2; bản sửa này ngăn hàng đợi chọn lại tài khoản đã hoàn thành.

### Kiểm tra tự động và artifact

- `npm test`: **PASS — 184 bài**, 0 lỗi, 0 bỏ qua. Bao gồm bỏ qua trước request/busy, chọn acc còn việc, recovery worker/browser, reset calendar/server, sự kiện vé đang chạy/đang cooldown/đang làm mới, phục hồi sau lỗi mạng, đổi múi giờ, checkpoint lỗi và migrate dữ liệu cũ. Các regression mới đã được chạy đỏ trước khi sửa rồi chạy xanh.
- `npm run check`: **PASS** — manifest/package khớp 0.5.3, cú pháp JavaScript và cấu hình hợp lệ.
- `git diff --check`: **PASS** — chỉ có cảnh báo chuyển LF sang CRLF khi Git chạm manifest, không có lỗi whitespace.
- `npm run package`: **PASS** — allowlist 15 tệp, so sánh từng byte của mọi entry với source.
- Kiểm tra ZIP độc lập bằng Python `zipfile`: **PASS** — đúng 15 entry, CRC hợp lệ, mọi entry khớp source, manifest/README đúng 0.5.3, không kèm token fixture tổng hợp hoặc tệp ngoài allowlist.
- Gói: [XingchiBot-0.5.3.zip](../dist/XingchiBot-0.5.3.zip), **68.973 bytes**.
- SHA-256: `c7eeca0a1c74da1595995c7538e7f3646b4ffa566dee35bba7c9e82d2870e53f`.

### Giới hạn và nghiệm thu sau cập nhật

- Mọi test dùng tài khoản/token và API tổng hợp, không gọi production. Chưa tái hiện trực tiếp bằng tài khoản thật trên Chrome của người dùng. Browser smoke riêng chưa chạy trong lượt này; Python được cung cấp không có Playwright và script còn các giả định cũ.
- Ghi đè đúng thư mục extension đang nạp, vào `chrome://extensions` bấm **Tải lại**; không gỡ extension vì sẽ xóa dữ liệu. Lượt đầu sau nâng cấp từ bản chưa có checkpoint có thể cần đọc các tài khoản một lần.
- Sau khi hàng đợi đã xác nhận xong: đóng/mở popup phải giữ trạng thái và không duyệt lại toàn bộ. Có thể bấm Bắt đầu để đối chiếu việc bỏ qua, dùng Làm mới để kiểm tra vé ngay; qua reset hoặc có sự kiện nguồn phù hợp thì được kiểm tra lại.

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
