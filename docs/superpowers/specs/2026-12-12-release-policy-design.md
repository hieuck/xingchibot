# Thiết kế quy chuẩn release XingchiBot

Ngày: 12/12/2026, Asia/Saigon.
Trạng thái: **ĐÃ ĐƯỢC CHỦ REPO DUYỆT NGÀY 12/12/2026**, áp dụng từ nhiệm vụ release tiếp theo. Reviewer độc lập không còn câu hỏi quan trọng về thiết kế. Chính sách đã được chốt; công cụ chặn release và các harness còn thiếu chưa được triển khai. Không thay sản phẩm hoặc tạo phiên bản mới trong công tác tài liệu này.

## 1. Mục đích và phạm vi

Chuẩn dùng riêng cho XingchiBot, một extension MV3 quản lý nhiều tài khoản và thao tác với XingchiAPI. Mục tiêu là phát hành công khai có bằng chứng, bảo vệ phiên/dữ liệu người dùng và không lặp lại việc nhiều test đạt nhưng chuỗi thao tác thực vẫn hỏng.

Chỉ đánh giá một phiên bản là ổn định khi mọi điều kiện bắt buộc áp dụng cho phiên bản đó đã được xác minh. Không đồng nhất số lượng test, CI xanh, công cụ readiness xanh hoặc một lần bấm thành công với toàn bộ luồng hoạt động đúng.

Phạm vi công việc hiện tại là thiết kế và ban hành quy tắc, ma trận bằng chứng, đánh giá hiện trạng và commit/push tài liệu đã duyệt. Chưa có yêu cầu triển khai pipeline, chuyển harness thành công cụ, sửa browser support trong manifest hay chạy lại giao dịch/tài khoản thật.

## 2. Các quyết định của chủ repo

Đã chọn trực tiếp qua câu hỏi có đáp án:

1. Áp dụng **riêng XingchiBot**.
2. Phục vụ **người khác tải công khai**.
3. **Chỉ phát hành bản ổn định**. Thiếu bằng chứng bắt buộc thì giữ nháp, không dùng bản thử để bỏ qua điều kiện.
4. Khi đổi **đăng nhập/phiên/API**, chủ repo **tự xác nhận trên website thật**; không đưa credential/profile cho agent.
5. Cam kết kiểm chứng **Chrome Stable và Edge Stable trên Windows**.
6. Cho agent **tự công bố khi đủ mọi điều kiện**. Thiếu bằng chứng hoặc cần ngoại lệ thì dừng.

Giữ quyết định đã có: chưa cấp giấy phép mã nguồn mở; không cài CI trong lượt thiết kế này; chỉ stage nguồn/test giả/tài liệu, không đưa capture/log/profile/credential thật hoặc ZIP vào Git. Lựa chọn không thêm CI của lượt 0.5.15 không được suy thành cấm CI vĩnh viễn.

## 3. Các cách đã cân nhắc

| Cách | Được/mất | Quyết định |
| --- | --- | --- |
| Bản thử và bản ổn định | Có thể nhận phản hồi sớm, nhưng phải quản lý hai mức bảo đảm | Không chọn |
| Chỉ công bố khi đạt chuẩn ổn định | Mọi release công khai mang cùng mức kiểm chứng; phải đợi khi còn thiếu điều kiện | **Người dùng chọn** |

Cách thực hiện do agent đề xuất: sử dụng lệnh hiện có, kiểm tra trình duyệt thật và biên bản có cấu trúc; có thể chạy cục bộ. CI là cơ chế thực thi tùy chọn, không phải điều kiện thay thế bằng chứng. Thiết kế không thêm dependency hay công cụ chỉ để làm xanh một checklist chung.

## 4. Quy tắc quyết định

### REL-01 — Trạng thái và quyền công bố

Mỗi kiểm tra có trạng thái `PASS`, `FAIL`, `NOT_RUN` hoặc `NOT_APPLICABLE`. `NOT_APPLICABLE` cần lý do kỹ thuật gắn với phạm vi thay đổi; không dùng cho việc khó kiểm hoặc môi trường thiếu.

Một bản chỉ được công bố nếu: mọi kiểm tra bắt buộc là PASS; mọi mục không áp dụng có lý do hợp lệ; không có finding an toàn chưa phân loại; xác nhận website thật còn phù hợp khi bắt buộc; commit/tag/ZIP và đường khôi phục đều khớp hồ sơ.

FAIL, NOT_RUN, bằng chứng cũ không còn khớp hoặc thiếu kiểm tra mong đợi đều giữ release ở nháp. Không lấy điểm trung bình hoặc số lượng check đạt để bù cho một điều kiện bắt buộc chưa đạt. Không cho phép bỏ qua lỗi lộ credential, sai tài khoản, mất dữ liệu hay gửi thao tác trùng.

Quyền tự công bố chỉ áp dụng trong một nhiệm vụ có phạm vi phát hành đang được thực hiện, sau khi các điều kiện thực sự đạt; không tự tạo lịch hoặc phát hành khi không có nhiệm vụ. Không hỏi lại quyền công bố đã được cấp cho phạm vi đó. Quyền này không cấp quyền thay hành vi sản phẩm, mở rộng permission, đổi giấy phép hoặc tự dùng tài khoản/gửi giao dịch thật. Muốn thay quy tắc phải chốt lại chính sách trước, không gọi việc bỏ qua là đạt.

### REL-02 — Phạm vi thay đổi và mức kiểm chứng

Agent ghi rõ lỗi/tính năng, hành vi mong đợi và phần bị ảnh hưởng trước khi chuẩn bị bản phát hành. Mỗi lỗi quan trọng có TEST-ID hoặc thủ tục kiểm tay có bằng chứng; phải khớp chuỗi lỗi thực tế và điều kiện trình duyệt liên quan.

| Loại thay đổi | Kiểm chứng bổ sung bắt buộc |
| --- | --- |
| Chỉ tài liệu, ngoài danh sách runtime, không tạo bản extension mới | Review nội dung/link; không phát hành version extension chỉ vì cập nhật biên bản |
| UI/runtime không chạm đăng nhập, phiên, API hoặc dữ liệu lưu | Baseline mọi release; kiểm chuỗi click/state/đóng mở bị ảnh hưởng trên hai trình duyệt |
| Đăng nhập, capture, chuyển tài khoản, refresh, API, quyền, API key, storage/migration, chống lặp hoặc Stop | Baseline; case bình thường và từ chối; race/hủy/phản hồi muộn; review độc lập; xác nhận website thật nếu đổi đăng nhập/phiên/API |

Không rõ ảnh hưởng thì điều tra hoặc xếp nhóm nhạy cảm cho tới khi chứng minh được phạm vi hẹp hơn. Thay permission/nguồn kết nối phải có chấp thuận sản phẩm riêng, không được gộp ngầm vào release.

### REL-03 — Kiểm tra nguồn và regression

Mỗi bản extension chạy toàn bộ `npm test` và `npm run check` trên snapshot của candidate commit trong môi trường sạch. Ghi lệnh, exit code và kết quả; không khóa vào con số 435 hoặc ngưỡng coverage tùy ý. Các điểm kiểm bắt buộc phải có mặt và không bị skip/quarantine hoặc sửa yếu đi để đạt.

Bản sửa lỗi phải có bằng chứng trước lỗi/sau đạt khi có thể chạy bản cũ; nếu không thể thì ghi cơ sở tái hiện và phần chưa xác minh. Test phải kiểm kết quả quan sát được, danh tính đúng, request có/không xảy ra và trạng thái cuối; không chỉ kiểm đã gọi hàm hay HTTP 200.

Có test file hoặc một lệnh exit 0 không đủ nếu bộ kiểm quan trọng không được thực thi. Khi chỉ thay tài liệu ngoài runtime, không chạy lại toàn suite nếu không có lý do ảnh hưởng.

### REL-04 — Baseline trên trình duyệt thật

**Mỗi bản extension** phải cài chính nội dung ZIP candidate dưới MV3 trên **Chrome Stable và Edge Stable ở Windows**. Ghi version đầy đủ, kênh Stable và Windows đã kiểm; không coi Edge là bằng chứng thay Chrome. `minimum_chrome_version: 102` hiện tại là ngưỡng cho phép cài, không phải bằng chứng đã kiểm Chrome 102. Thiết kế không tự thay ngưỡng này hoặc cam kết mọi phiên bản cũ.

Dùng profile kiểm thử riêng, tài khoản/trang giả và cô lập mạng production cho kiểm tự động. Có thể kiểm tay nếu không tự động hóa được, nhưng phải ghi lý do, từng bước và kết quả quan sát được. Không nhận profile người dùng làm fixture.

Baseline bắt buộc trên mỗi trình duyệt:

- Cài mới; mở popup **từ biểu tượng extension**, đóng/mở lại, mở dashboard; không lỗi runtime hoặc nút chính kẹt trạng thái.
- Nạp bản mới rồi chuyển tài khoản 1 → tài khoản 2: đúng phiên, một tab bot, tab tự mở của người dùng được giữ nguyên.
- Làm mới chỉ đọc dữ liệu; check-in/spin chỉ chạy theo opt-in; Start/Stop không sinh thao tác trùng hoặc chạy tiếp sau hủy ngoài request đã được server nhận.
- Reload/khôi phục worker và khởi động lại browser: giữ tài khoản/lựa chọn/số dư/intent theo hợp đồng; không tự nhận nhầm tab hoặc phiên khác.
- Nâng cấp từ bản ổn định trước trên dữ liệu tổng hợp: giữ danh tính, lựa chọn và dữ liệu cần bảo toàn; không chạy lại giao dịch vì nâng cấp.

Một document popup mở trong tab extension hoặc một browser headless chỉ thay được các bước nó thực sự phủ. Không dùng chúng để ghi PASS cho vòng đời bong bóng toolbar chưa thao tác. Browser smoke cũ phải được kiểm tính phù hợp trước khi dùng làm gate.

### REL-05 — Xác nhận website thật cho luồng nhạy cảm

Khi thay đổi đăng nhập/phiên/API, agent chuẩn bị kịch bản và chủ repo tự kiểm trong profile của mình trên website thật. Mức tối thiểu là luồng bị sửa trên Chrome Stable; nếu thay đổi riêng Edge hoặc có khác biệt giữa hai browser thì thêm kiểm website thật trên Edge. Kiểm tổng hợp trên hai browser theo REL-04 vẫn bắt buộc.

Kịch bản phải chỉ rõ candidate version/commit/ZIP SHA-256, các bước và điều kiện thành công; phủ đúng nguồn lỗi, đúng danh tính sau từng bước và dữ liệu được giữ. Chủ repo chỉ trả tóm tắt PASS/FAIL theo case, browser version và thời điểm. Không yêu cầu token/password/key, HAR, ảnh có thông tin nhạy cảm, storage dump hoặc profile.

Không tự gọi check-in/spin/mở hộp thật để kiểm. Nếu việc chứng minh API mutation là bắt buộc cho thay đổi, mô tả tác động để chủ repo tự quyết định/thực hiện; chưa có kết quả thì NOT_RUN, không coi mô phỏng là live PASS. Lỗi website/mạng khiến không thể kiểm thì vẫn giữ nháp.

Thay runtime/manifest hoặc ZIP sau xác nhận phải đánh giá lại tính còn hiệu lực; không dùng xác nhận cho candidate khác. Biên bản bổ sung ngoài runtime không tự làm hủy kiểm hành vi, nhưng cần đối chiếu diff và liên kết đúng candidate.

### REL-06 — Credential, quyền và công cụ kiểm tra

Rà cả phần đưa vào Git và nội dung ZIP; chỉ stage đường dẫn đã review. Không dùng `git add .`. Không đưa capture/log/profile/evidence production, dữ liệu ACL, `.env`, token/key/password thật hoặc hiện vật cục bộ vào Git/asset. Icon tĩnh của ứng dụng được giữ. Biên bản tổng hợp đã làm sạch là tài liệu, không kèm giá trị credential hoặc dữ liệu tài khoản.

Không có finding chưa xử lý. Báo nhầm trong test phải được đọc ngữ cảnh, gắn rule/file/nội dung fingerprint với source commit và ghi lý do. Không loại toàn bộ tests, tắt scanner hay tự chấp nhận mọi chuỗi giống tiền tố giả. Raw report giữ nguyên và giữ riêng; kết luận thủ công không sửa trạng thái của công cụ.

Readiness action là công cụ bổ sung. Khi dùng phải ghim full SHA đã review, ghi cấu hình và kiểm các kết quả bắt buộc có thực sự xuất hiện. Không dùng `fail-on: never` hoặc bỏ kiểm bắt buộc chỉ để xanh. Repo chưa có dependency thì lockfile/audit được ghi không áp dụng sau khi kiểm metadata; thêm dependency bắt buộc lockfile, audit phù hợp và review nguồn cung.

Chính sách hiện tại là chưa cấp giấy phép mở. Công bố trạng thái đó rõ trong tài liệu/notes, không tự cấp MIT/Apache. Profile readiness cần biểu diễn đúng chính sách đã chốt; không coi thiếu một giấy phép mở là lỗi runtime, cũng không tuyên bố default upstream đã đạt khi report còn FAIL.

### REL-07 — Candidate, phiên bản và ZIP

Chốt candidate commit rõ ràng, không trộn file chưa commit. Version dạng `X.Y.Z` khớp manifest/package, tag `vX.Y.Z`, tên ZIP và notes. Không tái sử dụng version/tag đã công bố. SemVer là quy tắc đặt số: patch cho sửa tương thích, minor cho tính năng tương thích; thay đổi mất tương thích phải thông báo rõ và quyết định kế hoạch chuyển đổi, kể cả khi còn 0.x.

Đóng gói bằng `npm run package` trên Windows từ candidate sạch. Dùng allowlist trong [runtime-files.mjs](../../../tools/runtime-files.mjs); kiểm tên entry, không trùng, CRC, version/quyền và từng byte so với candidate checkout. Liên kết với Git chỉ cho phép khác CRLF/LF đã ghi rõ đối với text; không cho phép khác nội dung khác.

Ghi kích thước, SHA-256, công cụ đóng gói và môi trường. ZIP tạo lại có thể khác hash vì timestamp/compression; chuẩn yêu cầu cùng nội dung và **giữ nguyên artifact đã kiểm**, không giả định hai build luôn giống byte.

Sau kiểm chứng cuối, giữ đúng ZIP đó để upload. Đổi bất kỳ tệp trong allowlist, version hoặc ZIP đều tạo candidate mới và phải kiểm lại các gate chịu ảnh hưởng, bind lại toàn bộ hồ sơ. Thay tài liệu sau tag trên main chỉ được phép ngoài runtime, không đổi tag/asset đã phát hành.

### REL-08 — Khôi phục và xử lý lỗi

Trước công bố phải có artifact bản đã dùng ổn trước đó kèm hash, hướng tắt automation và đường khôi phục đã thử trên profile tổng hợp. Kiểm đường quay về không làm mất danh tính/lựa chọn hoặc phát lại intent. Không hứa hạ bản an toàn chỉ vì còn ZIP cũ.

Nếu downgrade/migration không bảo toàn dữ liệu, giữ nháp cho tới khi có phương án khôi phục tương thích đã kiểm và được chốt cho thay đổi đó. Không gỡ extension, xóa storage hay xuất credential thật để làm phương án khôi phục mặc định.

Sau công bố, nếu phát hiện lộ credential, sai danh tính, mất dữ liệu hoặc POST trùng: dừng coi bản đó là an toàn, ghi cảnh báo và hướng giảm tác động không chứa dữ liệu nhạy cảm, chuẩn bị bản sửa version mới. Không force tag, thay ZIP cùng tên/hash công bố hoặc xóa dấu vết để che lỗi. Không tự sửa profile/tài khoản production.

### REL-09 — Trình tự phát hành và xác minh remote

1. Ghi phạm vi, TEST-ID và các gate áp dụng; hoàn thiện sửa/test/review được phép.
2. Chuẩn bị candidate commit và ZIP; chạy các gate nguồn, security, native hai browser, nâng cấp/khôi phục và xác nhận live cần thiết.
3. Lập biên bản cuối, kiểm source/ZIP không đổi, không còn điều kiện thiếu. Quyền tự công bố ở REL-01 chỉ có hiệu lực tại đây.
4. Kiểm remote/nhánh/tag không xung đột; tạo annotated tag gắn đúng candidate, push thường, không force. Nếu remote đổi, đối chiếu lại trước khi tiếp tục.
5. Tạo/cập nhật **release nháp**, upload đúng ZIP; tải lại asset nháp để so SHA-256/kích thước/CRC/source. Notes có thay đổi, cách cập nhật giữ dữ liệu, phạm vi hỗ trợ đã kiểm, giới hạn và chính sách giấy phép.
6. Công bố bản ổn định, đặt latest phù hợp. Tải lại asset công khai; kiểm draft=false, prerelease=false, tag peel đúng commit, version/hash/CRC/content và link tải.
7. Ghi kết quả cuối và thông báo URL tải, commit/tag, hash, kiểm đã đạt và giới hạn còn lại. Chỉ báo hoàn tất sau bước này.

Nếu lỗi mạng hoặc upload, đọc trạng thái remote trước khi retry để không tạo trùng. Nếu lỗi phát hiện sau công bố, giữ lịch sử và áp dụng REL-08; không ghi cả quy trình thành công khi bước cuối chưa xác minh.

### REL-10 — Hồ sơ bằng chứng và quyền sở hữu

Mỗi phiên bản có một biên bản tổng hợp trong [QA.md](../../QA.md) tham chiếu rule/TEST-ID, candidate commit, version, ZIP hash, môi trường/browser, command/exit code, case native/live, kết quả nâng cấp/khôi phục, review và remote verification. Biên bản có thể bổ sung sau tag; nêu rõ commit tài liệu khác commit runtime.

Các trạng thái/mã test được đặt trong phần registry của QA, không chép mọi hàm test. Tiêu chí hành vi ở tài liệu quy chuẩn/spec; registry chỉ ánh xạ bằng chứng. Lệnh thực thi chuẩn là `npm test`, `npm run check`, `npm run package` và nhóm native/manual có tên cụ thể; không invent lệnh native đang chưa có.

Raw logs/capture/profile và dữ liệu thật giữ riêng theo chính sách, không bắt công khai chúng để chứng minh đã test. Bản tổng hợp phải tự đủ thông tin kiểm tra trạng thái; không chỉ trỏ tới link `.superpowers` bị thiếu trên GitHub. Không giả định đã kiểm nếu raw evidence thất lạc hoặc không thể đối chiếu.

Agent chuẩn bị và kiểm tự động; chủ repo xác nhận live khi cần; reviewer độc lập kiểm thay đổi nhạy cảm. Mỗi người xác nhận đúng phần mình quan sát. Phương pháp chạy lại phải tìm được; harness cần cho release phải được review/thành công cụ test ổn định hoặc có thủ tục kiểm tay đủ chi tiết, không phụ thuộc duy nhất vào scratch của một phiên agent.

## 5. Đối chiếu v0.5.15 theo chuẩn mới

Đối chiếu dựa trên bằng chứng đã có, không chạy lại kiểm thử trong công tác thiết kế này. Không áp chuẩn hồi tố để âm thầm đổi tag, asset hoặc trạng thái release đã công bố.

| Hạng mục | Bằng chứng v0.5.15 | Đánh giá theo thiết kế mới |
| --- | --- | --- |
| Regression và syntax/version/quyền | 435/435 trên snapshot commit; check đạt | Đạt lớp nguồn; không thay các lớp còn lại |
| Native Chrome Stable | Chưa chạy | **Chưa đạt điều kiện bắt buộc** |
| Native Edge Stable | MV3 Edge 159, popup document trong tab, synthetic | Có bằng chứng MV3; chưa đủ toolbar lifecycle/kênh Stable và baseline đầy đủ |
| Xác nhận website thật cho sửa phiên | Chưa có xác nhận cho candidate cuối | **Chưa đạt điều kiện bắt buộc** |
| Nâng cấp/khôi phục hai browser | Regression ownership có; chưa có rehearsal đầy đủ của quy trình nâng/hạ bản | **Chưa đạt điều kiện bắt buộc** |
| Rà nội dung đưa Git/ZIP | Finding được phân loại; không có finding chưa xử lý trong phạm vi scan đã chạy | Có bằng chứng; scanner không bảo đảm mọi định dạng secret |
| ZIP/source/remote tag/download | 16 entry/CRC/source bytes/hash; tải lại public đạt | Đạt |
| Biên bản có thể tái kiểm từ checkout khác | Có bản tổng hợp nhưng nhiều harness/raw ở scratch bị ignore | Registry đã bổ sung khi ban hành chuẩn; còn cần thủ tục/công cụ thực thi bền |
| CI/giấy phép mở | Không CI, chưa cấp phép theo lựa chọn | Không tự coi là lỗi chặn nếu chính sách được công bố đúng |

**Kết luận:** v0.5.15 được phát hành có ngoại lệ theo quyết định và bằng chứng lúc đó. Nó **chưa đủ bằng chứng để được coi là đạt bộ chuẩn ổn định mới**. Không nên lấy 435 test hoặc readiness audit để tuyên bố đã đạt hai trình duyệt và website thật.

## 6. Áp dụng và việc còn phải làm

Quy chuẩn đã được chủ repo duyệt toàn bộ, áp dụng từ nhiệm vụ release tiếp theo; chủ repo cho phép lưu tài liệu vào Git bằng commit/push. Việc duyệt tài liệu chỉ kích hoạt chính sách vận hành và quyền công bố có điều kiện; không làm các công cụ hiện tại tự có thêm khả năng chặn.

- Agent lựa chọn kỹ thuật: lưu quy chuẩn ở tài liệu này, ánh xạ test/bằng chứng ở [QA.md](../../QA.md), ghi quyết định ở [AGENTS.md](../../../AGENTS.md); giữ framework/lệnh hiện có và không thêm CI/dependency trong bước tài liệu.
- Registry trong QA đã ánh xạ 10 điểm kiểm; đây là chỉ mục bằng chứng và khoảng thiếu. Cần chuẩn bị ở lần triển khai riêng: thủ tục/harness native Chrome+Edge/toolbar/upgrade/rollback; hồ sơ release có cấu trúc và gate kiểm đủ bằng chứng. Các công cụ đó chưa được triển khai bởi bản thiết kế.
- Trước khi có công cụ gate tự động, vẫn có thể làm bằng checklist và kiểm tay có biên bản đầy đủ; thiếu bước thì không công bố. Việc triển khai công cụ không được tự suy thành đã PASS các gate.
- Không tạo release/version mới, không sửa ngầm bản v0.5.15 để trông như đã đạt chuẩn.
