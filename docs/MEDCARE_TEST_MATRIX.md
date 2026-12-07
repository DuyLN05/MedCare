# Ma trận kiểm thử MedCare · 07/12/2026

Báo cáo bên dưới ghi nhận phiên bản trước khi chuyển điều phối sang trợ lý. Phân quyền và kịch bản kiểm thử của bản phát triển hiện tại nằm trong [quy trình ba vai trò](MEDCARE_ROLE_WORKFLOW.md).


Dữ liệu bệnh nhân, bác sĩ, nội dung đơn và ảnh đều là dữ liệu thử. PASS chỉ áp dụng ở tầng ghi trong cột bằng chứng. “Web” là Edge headless chạy bản Expo export qua loopback, truy cập API thật và SQLite tách riêng. Ảnh thư viện dùng assets/icon.png.

| Ca / vai trò | Điều kiện, dữ liệu và các bước | Mong đợi | Thực tế / bằng chứng | Trạng thái |
|---|---|---|---|---|
| A1 · Tài khoản bệnh nhân | Đăng ký, đăng nhập hai lần, đăng xuất một phiên, gọi lại danh sách | Mỗi phiên riêng, chỉ phiên đăng xuất bị đóng | Hai token khác nhau, phiên cũ 401, phiên khác 200. accounts.test.cjs | PASS |
| A2 · Bệnh nhân → tài khoản mới | Tạo đơn trong hồ sơ thiết bị, thoát, mở trực tiếp #records, đăng ký tài khoản | Chặn màn hình và tách dữ liệu/PIN | Hiện đăng nhập, sau đăng ký yêu cầu PIN mới, không thấy đơn cũ. audit-web.test.cjs | PASS |
| A3 · Khởi động/hết phiên | Mở lại sổ bằng reload, cho phiên test hết hạn ở DB test, tải lại rồi Back | Yêu cầu PIN lúc phiên còn hạn; khi hết hạn quay về đăng nhập | Đã kiểm cả hai màn và Back. audit-web.test.cjs | PASS |
| A4 · Phân quyền | Chạy bộ hợp đồng API theo tài khoản và quyền bác sĩ đã cấp | Lịch, hồ sơ bác sĩ, kết quả, đánh giá, tin nhắn và thao tác ghi theo quyền | Các kiểm tra phân quyền sẵn có đạt. accounts.test.cjs, clinic.test.cjs | PASS |
| A5 · Điều hướng vai trò | Đăng nhập tài khoản bác sĩ ở cửa sổ khác rồi mở Khung giờ và Tài khoản | Đúng workspace, danh sách và tên người bệnh | Ba màn bác sĩ mở được. audit-web.test.cjs | PASS |
| B1 · Tìm bác sĩ | Tìm nguyen thanh tung, cùng viewport 390 × 844 | Thấy đúng một bác sĩ có trong catalog | Trước 0, sau 1. Hai ảnh trong evidence/ | PASS |
| B2 · Bộ lọc | Chọn Tim mạch và từ 4.9 sao, mở kết quả, xóa lọc | Số lượng bằng lọc độc lập trên catalog với DB thử mới | Khớp, bỏ lọc trở lại 60. audit-web.test.cjs | PASS |
| B3 · Chọn ngày/người | Mở lịch bác sĩ, chọn mẹ, chọn ngày mai, 08:00, gửi | Ghi đúng người và thời gian | Bản ghi duy nhất hiển thị tên bác sĩ và mẹ; cùng payload được kiểm khi thử lại. Web | PASS |
| B4 · Tranh giờ cuối | Hai phiên gửi song song đến cùng bác sĩ/ngày/giờ. Thử đặt cùng người ở bác sĩ khác cùng giờ | Một thành công, còn lại xung đột | 201/409; xung đột người khám trả 409. booking.test.cjs | PASS |
| B5 · Mất phản hồi | Cho POST lưu thật rồi ngắt phản hồi. Bấm thử lại | Giữ biểu mẫu, không báo thành công trước phản hồi, chỉ một bản ghi | Nút thử lại xuất hiện, POST lặp đúng dữ liệu và mã, UI xác nhận và chỉ có một thẻ lịch. Web + booking.test.cjs | PASS |
| B6 · Hủy | Mở lịch của mẹ → hủy → xác nhận → Đã hủy. Kiểm slot qua API và đặt lại | Lịch đổi trạng thái, giải phóng giờ | Đạt ở UI và API. booking.test.cjs | PASS |
| B7 · Ngày không hợp lệ | Yêu cầu khung giờ ngày quá khứ | Lỗi 400 | booking.test.cjs đạt. So sánh giờ hiện tại cùng ngày dùng +07:00 trong mã | PASS |
| B8 · Chọn lại ngày | Chọn 08:00 ngày mai, đổi sang ngày kế, kiểm nút gửi, quay về ngày mai rồi chọn lại | Xóa giờ cũ, chỉ gửi sau khi chọn lại | Nút gửi bị vô hiệu sau đổi ngày, lịch được gửi sau khi chọn lại. audit-web.test.cjs | PASS |
| D1 · Chờ → xác nhận/từ chối | Bệnh nhân đặt, bác sĩ xem và xử lý; mở lại hai danh sách | Đúng người, trạng thái và điều kiện chuyển | clinic.test.cjs qua HTTP/SQLite. Có kiểm tra thao tác sai trạng thái | PASS |
| D2 · Đổi lịch | Đóng giờ đích, đổi thất bại, mở lại và đổi từ lịch cũ, xem thông báo | Giữ lịch cũ khi lỗi, cập nhật giờ và thông báo đúng người một lần | Lỗi 409 không sinh thông báo; đổi sau đó thành công với ngày/giờ cũ. clinic.test.cjs | PASS |
| D3 · Quản lý giờ | Bác sĩ mở ngày mai, đóng rồi mở lại 08:00 | Nhãn và thao tác kế tiếp tương ứng trạng thái | Thực hiện được cả hai qua giao diện. Web | PASS |
| D4 · Ghi kết quả/đơn | Lịch đã xác nhận hôm qua, bác sĩ nhập kết quả mẫu và đơn. Bệnh nhân mở lịch đã khám | Có thông báo, đọc đúng kết quả và đơn | Hai phiên web thực, thư mục DB riêng. audit-web.test.cjs | PASS |
| D5 · Ghi lại | Sau khi lưu kết quả, gửi lại giống rồi gửi nội dung khác | Không trùng thông báo, không ghi đè tùy ý | 200 khi giống, 409 khi khác; đọc lại đúng đơn và kết quả ban đầu. clinic.test.cjs | PASS |
| D6 · Ghi chú, hồ sơ bác sĩ và đánh giá | Sửa hồ sơ, sửa ghi chú; đánh giá một lịch đã khám | Ghi đúng bác sĩ, ghi chú riêng, một đánh giá | Bộ API kiểm phiên bản hồ sơ, xung đột và đọc lại. clinic.test.cjs | PASS |
| D7 · Chat hai vai trò | Đăng nhập hai phiên web, gửi tin và trả lời | Hai bên nhận đúng tin | .checks/verify-chat-dual.cjs chạy trên DB test. clinic.test.cjs còn kiểm ảnh, thứ tự, gửi lại và dấu đã đọc | PASS |
| V1 · Đơn thuốc gia đình | Lọc Đơn thuốc và mẹ, thêm hồ sơ, điền tên và nội dung, chọn ảnh, lưu | Biểu mẫu kế thừa loại và người, mở lại đúng nội dung | Web kiểm riêng bộ lọc bản thân/mẹ sau reload | PASS |
| V2 · Sổ mất mạng | Đợi service worker, tắt mạng, reload, nhập PIN sai rồi đúng, đọc ảnh và sửa đơn | Khóa trước xác thực, ảnh giải mã được khi offline, lưu được | Kiểm cả naturalWidth của ảnh, nội dung ghi chú và tên sau sửa. Web | PASS |
| V3 · Kết quả chưa tải | Chặn lần GET kết quả đầu tiên sau mở khóa, bấm Tải lại kết quả | Có thể nhận lại ngay trong sổ và mở đúng lần khám | Đọc được kết quả bác sĩ rồi đơn của cùng lịch. Web | PASS |
| V3b · Đơn bác sĩ đã nhận | Tắt mạng trong phiên tài khoản, mở trang mới vào #records, nhập PIN | Đọc được đơn đã nhập dù API ngoại tuyến | Đã mở và đối chiếu nội dung đơn do bác sĩ lập. Web | PASS |
| V4 · Khóa lại | Khóa sổ hoặc reload khi đang xem hồ sơ | Ẩn nội dung, yêu cầu xác thực lại | Khóa sổ ẩn bản ghi, reload cần PIN. Web | PASS |
| V5 · Ghi cạnh tranh | Hai tab mở cùng sổ offline. Một tab mở bản nháp, tab kia lưu hồ sơ mới, tab đầu bấm lưu | Chặn ghi đè, giữ bản nháp và hồ sơ mới | Web báo phiên khác đã thay đổi sổ, tên trong bản nháp còn nguyên, hồ sơ mới vẫn mở được | PASS |
| V5b · Lỗi mở bộ nhớ | Làm kho lưu trữ tạm thời không dùng được, khôi phục rồi thử lại | Báo lỗi, cho thử lại | Đã sửa mở lại kho; chưa tiêm lỗi I/O thực | NOT RUN |
| V5c · Gia đình và xóa | Thêm người thân thử, mở hồ sơ đã sửa, chọn xóa rồi giữ lại. Xác nhận xóa một hồ sơ thử khác | Thành viên có tên đúng, hủy xóa giữ nội dung, xác nhận xóa bỏ bản ghi | Đã thao tác và đối chiếu trực tiếp ở UI web | PASS |
| V6 · Phiên cũ | Mở dữ liệu sổ của một bản phát hành cũ | Giữ đúng hồ sơ, không nhập lại kết quả | Đã đọc readVaultData; chưa chạy fixture của từng bản | NOT RUN |
| N1 · Camera | Trên điện thoại, mở đúng thành viên, từ chối/cấp quyền, hủy rồi chụp và lưu | Chỉ lưu ảnh đã chọn, xem lại sau khởi động offline | Có lời gọi camera native; môi trường kiểm tra không có thiết bị/SDK Android khả dụng | BLOCKED |
| N2 · Sinh trắc | Thành công, sai, hủy, không có hoặc chưa đăng ký sinh trắc | Chỉ thành công mới hiện nội dung | Có kiểm điều kiện trong local.ts, chưa quan sát hộp thoại hệ điều hành | BLOCKED |
| N3 · Cold start native | Đóng hẳn bản cài, tắt mạng, mở lại, xác thực, đọc ảnh/đơn | SQLite trả đúng sổ sau mở khóa | Đã export bundle Android/iOS; chưa chạy bản cài có dữ liệu test | BLOCKED |
| N4 · Vòng đời native | Xuống nền, chuyển app lúc mở sổ hoặc chụp, xoay máy, Back, mở bàn phím | Khóa đúng lúc, giữ đúng ngữ cảnh, không che nút | Cần Android/iOS thực thi | BLOCKED |
| U1 · Bố cục và nhãn | 390 × 844, sau đó 320 × 650 với Chữ lớn | Danh mục không tràn ngang, nút có tên truy cập được | Đã kiểm chiều rộng tài liệu và dùng tên truy cập cho các tác vụ web chính | PASS |
| U2 · Trình đọc màn hình | Duyệt form, lỗi, modal và danh sách trên VoiceOver/TalkBack | Focus và thông báo dễ hiểu | Chưa có thiết bị chạy trình đọc màn hình; chưa đo tương phản toàn bộ | BLOCKED |
| X1 · Bệnh nhân tự đổi lịch / bắt đầu khám | Đối chiếu thao tác thiết kế | Chỉ bác sĩ đổi lịch đang chờ, không có trạng thái bắt đầu khám riêng | Mã giao diện và transition máy chủ thống nhất | N/A |

## Lệnh và kết quả

| Lệnh | Trước sửa | Sau sửa |
|---|---|---|
| npm test | 14/14 | 16/16 |
| npm run typecheck | Đạt | Đạt |
| npm run build:web | Đạt | Đạt, gồm service worker |
| node --test scripts/audit-web.test.cjs | Chưa có | Đạt, một hành trình nhiều bước ở hai vai trò |
| node .checks/verify-chat-dual.cjs | Chưa chạy | Đạt, hai phiên web |
| expo export --platform android --platform ios | Chưa chạy | Đạt, hai bundle Hermes. Chưa cài native |

Lần phát triển ca hết phiên có một timeout vì trang đã tự đăng xuất trước khi script bấm Lịch hẹn. Đã đổi bước kích hoạt thành reload rồi kiểm đăng nhập và Back. Bộ cuối chạy đạt. Dự án không khai báo script lint. Hướng dẫn chạy lại và giới hạn thiết bị ở [checklist demo](MEDCARE_DEMO_CHECKLIST.md).
