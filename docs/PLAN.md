# Kế hoạch triển khai XingchiBot

Mục tiêu: extension MV3 nhiều tài khoản, lưu phiên tạm thời, điểm danh có điều khiển và chỉ đọc quota/chi phí/lượt/hộp. Thiết kế: `DESIGN.md`. Phối hợp bằng đồng đội được chỉ định, không cần vòng chọn công nghệ.

| Người | File sở hữu | Đầu ra kiểm chứng |
| --- | --- | --- |
| Ada | manifest, package, docs, tools/check, tools/package | host giới hạn, không dependency; đóng gói đúng file; bản API live so với upstream |
| Pixel | popup.html, popup.css, popup.js | UI danh sách nhiều ID, thêm/xác nhận, toggle, đọc và chạy/dừng; không render secrets |
| Lin | service-worker.js, site-bridge.js, tests/worker.test.mjs | worker session-only, xác minh ID, API đúng origin, chống trùng và test hành vi |
| Rigel | QA report, test bổ sung khi cần | chạy kiểm tra độc lập đúng revision, kết luận PASS/FAIL/BLOCKED/NOT RUN |

1. Đối chiếu live và viết thiết kế/manifest; khóa API origin theo bundle, không theo gateway config.
2. Lin viết test đỏ cho hai tài khoản/claim/lỗi/dừng, triển khai đủ để xanh; Pixel hiện thực popup contract.
3. Ada đối chiếu snapshot/message thực tế, kiểm tra bảo mật và hợp nhất. Chạy `npm test`, `npm run check`.
4. Ghi snapshot hash hoặc SHA cụ thể, giao Rigel QA. Nếu có lỗi sửa và giao rework đúng revision.
5. Chỉ đóng gói các file runtime và README; chạy script kiểm tra và băm file ZIP. Hướng dẫn cài, thêm tài khoản và hành vi khi đóng trang/Chrome.

Trọng tâm review: sai ID khi đổi tài khoản, POST timeout chưa rõ kết quả, 401 một tài khoản, stop khi đang delay, phiên/session bị mất sau restart, schema live thay đổi. Không suy luận green mock tests thành QA production.
