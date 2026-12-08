# Đăng ký và điều phối lịch làm việc

## Sử dụng

1. Bác sĩ mở **Tài khoản → Đăng ký lịch làm việc**. Chọn tuần hoặc tháng, chọn ngày trên lịch rồi đánh dấu ca sáng, chiều hoặc cả hai. Có thể đổi ngày để thêm ca vào cùng một lần gửi. Lịch đăng ký dùng giờ Việt Nam trong phạm vi 30 ngày, cùng thời hạn với đặt khám.
2. Trợ lý mở **Điều phối lịch làm việc**. Xem số ca thiếu và danh sách chờ, lọc theo bác sĩ, chuyên khoa, ca và kỳ. Mở yêu cầu để duyệt, từ chối có lý do hoặc yêu cầu điều chỉnh. Bác sĩ có thể gửi lại sau khi điều chỉnh.
3. Khi định mức lớn hơn một, những đăng ký đã xét được giữ ở trạng thái dự kiến. Khi đủ người đã được xét, hệ thống công bố nhóm ca trong cùng giao dịch. Các ca công bố mới xuất hiện trong luồng đặt khám.
4. Trong **Điều phối lịch làm việc**, trợ lý chọn ngày và bấm **Gỡ ca của** bác sĩ phụ trách trước khi ca bắt đầu. Sau khi xác nhận, vị trí trống để bác sĩ khác đăng ký và được duyệt theo định mức hiện hành. Với **Đổi ca với đồng nghiệp**, chọn một ca của mình, một đồng nghiệp cùng chuyên khoa và ca đối ứng. Người thay cần đồng ý. Trợ lý khoa kiểm tra yêu cầu và duyệt đổi ca. Nếu thiếu người, yêu cầu chuyển sang **Cần điều phối** và trợ lý có thể mời người phù hợp.
5. Với **Bận đột xuất**, xác nhận tác động trước khi gửi. Máy chủ khóa ngay các lượt đặt mới bị ảnh hưởng. Trợ lý mở **Cần xử lý** để đề xuất giờ cho từng bệnh nhân. Việc đổi bác sĩ trực không chuyển hồ sơ hoặc lịch hẹn của bệnh nhân sang bác sĩ khác. Với yêu cầu bận khẩn, khóa an toàn tồn tại đến hết khoảng bận.
6. Quản trị viên đăng nhập trang **/admin**, mở **Định mức nhân lực**, chọn chuyên khoa, thứ và ca, nhập tối thiểu và mục tiêu rồi xác nhận lưu. Mức mặc định là một bác sĩ. Mục tiêu là số mong muốn, mức tối thiểu dùng để quyết định mở lịch. Tăng định mức có hiệu lực cho lần đặt hoặc xác nhận kế tiếp.

## Giờ khám và dữ liệu cũ

Ca tối (17:00–22:00) và ca đêm (22:00–06:00 hôm sau) dành cho trực bệnh viện. Chọn ngày bắt đầu ca để đăng ký hoặc điều phối. Hai ca này có định mức riêng và không mở khung giờ đặt khám. Khi nâng cấp từ lịch hai ca, máy chủ sao lưu DB vào tệp có hậu tố `.before-duty-shifts.sqlite`.

Mỗi lượt khám dài 30 phút, sức chứa một bệnh nhân. Ca sáng có sáu lượt từ 08:00 đến 10:30, ca chiều có sáu lượt từ 13:30 đến 16:00. Số bác sĩ trên bảng ca là số thấp nhất trong các lượt của ca. Với định mức đang hoạt động, thiếu người ở bất kỳ lượt nào sẽ đóng đặt mới cả ca. Với lịch cũ dùng mức mặc định, khóa bận một phần áp dụng cho các lượt giao nhau. Lịch chính thức, trạng thái bác sĩ và số người có thể phụ trách được kiểm tra lại khi đặt, xác nhận và đồng ý đổi giờ.

Các dòng thực có trong `agreed_work_periods` tiếp tục là lịch chính thức lặp theo thứ. Thay đổi đã công bố theo ngày được ưu tiên cho riêng ca tương ứng. Khi cả hai nguồn đều trống, bệnh nhân chưa thể đặt. Lịch hẹn đang có cần điều phối vẫn giữ giờ cũ, kết quả khám và đơn thuốc.

## Dữ liệu và API

| Thành phần | Công dụng |
|---|---|
| `staffing_rules` | Định mức và mục tiêu theo chuyên khoa, thứ, ca |
| `roster_requests` | Nguyện vọng, nghỉ, đổi ca, phản hồi, người và thời điểm duyệt |
| `roster_overrides` | Quyết định chính thức theo bác sĩ, ngày và ca, liên kết yêu cầu gốc |
| `staffing_notice_reads` | Ghi nhận bệnh nhân đã đọc cảnh báo lịch bị ảnh hưởng |
| `scheduling_events`, `busy_periods`, `busy_impacts` | Nhật ký thao tác, khoảng bận và tác động tới lịch hẹn |

| API | Quyền và tác vụ |
|---|---|
| `GET/POST/PUT /api/doctor/roster` | Xem lịch, gửi nhiều ca, hủy yêu cầu, phản hồi lời mời |
| `POST /api/doctor/roster/preview` | Xem số lịch chờ, số lịch đã xác nhận và giờ hẹn gần nhất trước khi gửi báo khẩn. Máy chủ yêu cầu xem lại nếu lịch hẹn thay đổi. |
| `GET/PUT /api/assistant/roster` | Xem lịch trong phạm vi, xét duyệt và mời người thay |
| `GET /api/{doctor,assistant}/roster/alerts` | Tổng hợp ca thiếu trong bảy ngày và yêu cầu đang xử lý |
| `GET /api/admin/roster` | Xem tổng quan nhân lực toàn phòng khám |
| `GET/PUT /api/admin/staffing` | Đọc, lưu định mức với phiên quản trị |

Truy vấn xem lịch nhận `date=YYYY-MM-DD` và `days` bằng 1, 7 hoặc số ngày của tháng. Các thao tác ghi tính lại nhân lực trong giao dịch SQLite `BEGIN IMMEDIATE`. Các bảng lịch làm việc không lưu ghi chú khám hay đơn thuốc.

## Chạy và kiểm tra

Chạy `npx expo start` từ thư mục dự án. Khi Metro đang chạy từ phiên cũ, khởi động lại để nạp phần API. Để thử web cùng trang quản trị bằng máy chủ Node, chạy `npm run build:web`, tiếp theo `npm run api` rồi mở địa chỉ máy chủ in ra. Trang quản trị dùng tài khoản quản trị hồ sơ hiện có.

Dùng `npm run typecheck` và `npm test` để kiểm tra TypeScript và máy chủ. Sau khi build web, chạy `node --test --test-concurrency=1 scripts/roster-web.test.cjs scripts/workflow-web.test.cjs scripts/audit-web.test.cjs` với Playwright và Chromium có sẵn. Có thể khai báo `MEDCARE_PLAYWRIGHT` và `MEDCARE_BROWSER` để trỏ đến bản đã cài. Các bài test dùng DB riêng. Để khởi động demo độc lập, đặt `MEDCARE_DATA_DIR` tới thư mục mới trước khi chạy máy chủ.

## Sao lưu và khôi phục

Lần đầu nâng cấp một tệp SQLite đã có bảng lịch hẹn, máy chủ dùng `VACUUM INTO` để tạo bản sao nhất quán, gồm các thay đổi đã commit trong WAL. Bản sao nằm cạnh DB với hậu tố `.before-roster.sqlite`. Để phục hồi, dừng tất cả tiến trình đang dùng DB, giữ nguyên bản hiện hành cùng các tệp WAL/SHM để đối chiếu rồi dùng bản sao trong một thư mục dữ liệu riêng. Chạy mã phiên bản tương ứng với bản sao trước khi đưa thư mục này vào sử dụng.
