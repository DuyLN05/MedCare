# Điều phối lịch và khám bệnh trong MedCare

## Vai trò và dữ liệu

| Vai trò | Phạm vi và thao tác |
|---|---|
| Bệnh nhân | Gửi yêu cầu cho bản thân hoặc người thân, hủy lịch tương lai theo chính sách đặt cọc, đồng ý hoặc từ chối đề nghị của lịch thuộc tài khoản. Xem kết quả và đơn qua sổ y bạ đã mở khóa. |
| Trợ lý | Chọn bác sĩ trong danh sách được phân công. Xem tên người khám, liên hệ tài khoản đặt lịch nếu có, mã hẹn, ngày giờ, trạng thái và nội dung điều phối. Duyệt, từ chối, ghi vắng, đóng/mở giờ và xử lý báo bận. |
| Bác sĩ | Xem lịch của mình, trao đổi với bệnh nhân, ghi chú chuyên môn, bắt đầu khám, xác nhận kết quả và đơn, báo bằng lời cho trợ lý khi cần điều chỉnh lịch. |

Máy chủ xác định danh tính từ token phiên. Bảng `doctor_accounts` liên kết bác sĩ với hồ sơ. `assistant_accounts` xác định vai trò trợ lý kể cả khi chưa có phân công. `assistant_assignments(account,doctor,active)` giới hạn từng bác sĩ. Người vận hành cấp phân công qua seed hoặc SQLite trong môi trường phát triển. Đăng ký thông thường tạo tài khoản bệnh nhân. API điều phối chọn các trường cần thiết ở máy chủ. API bệnh án, đơn, chat và ghi kết quả kiểm tra quyền riêng.

## Lịch và trạng thái

Lịch mẫu dùng chung cấu hình trong `server/working-hours.cjs`, mỗi ngày 08:00–11:00 và 13:30–16:30 theo UTC+7. Một lượt 30 phút, sức chứa một người. Các mốc bắt đầu cố định loại trừ giờ nghỉ. Nếu có thỏa thuận riêng, người vận hành cấu hình bảng `agreed_work_periods(doctor,weekday,first_slot,last_slot)`. Các khoảng khai báo thay lịch mặc định cho đúng bác sĩ và thứ (Chủ nhật bằng 0). Hai đầu là giờ bắt đầu lượt khám, tính cả hai đầu. Trợ lý chỉ thay đổi việc nhận lịch tại các mốc này trong 30 ngày tới. Đóng giờ có lịch giữ nguyên cuộc hẹn và đưa lịch đang chờ hoặc đã xác nhận vào mục **Cần xử lý**. Sau khi bác sĩ báo bằng lời, trợ lý chọn bác sĩ được phân công rồi mở **Giờ bác sĩ bận**, chọn ngày, giờ bắt đầu và kết thúc theo UTC+7 rồi bấm **Xem tác động**. Máy chủ đếm lịch chờ, lịch đã xác nhận và trả lịch gần nhất. Khi một lịch đã xác nhận chưa bắt đầu còn dưới 24 giờ, trợ lý chọn **Ghi nhận giờ bận khẩn**. Đúng 24 giờ vẫn là báo thường. Đổi ngưỡng qua `MEDCARE_BUSY_NOTICE_HOURS` trước khi khởi động API.

Khi lưu, mọi lượt khám giao với khoảng bận đều ngừng nhận đặt mới và duyệt lịch cũ. Lịch bắt đầu đúng giờ kết thúc của khoảng bận vẫn có thể nhận. Bệnh nhân có lịch đã xác nhận thấy thông báo trong ứng dụng. Trợ lý xem lịch khẩn đầu hàng **Cần xử lý**, đề nghị giờ khác hoặc từ chối lịch chờ kèm lý do gửi bệnh nhân. Trợ lý ghi lý do điều phối gửi bệnh nhân ngay trên đề nghị đổi giờ.

Trợ lý chọn **Rút báo bận** cho từng khoảng. Máy chủ giữ mọi khóa khác và giờ khám mà bệnh nhân đã đồng ý chuyển tới. Migration nhập các báo bận cũ còn hiệu lực. Bảng khóa cũ không ghi nguồn, nên khóa đã tồn tại trong `closed_hours` được giữ để trợ lý kiểm tra trước khi mở lại.

| Từ | Sang | Người thực hiện và điều kiện |
|---|---|---|
| Giờ trống | Chờ xác nhận | Bệnh nhân gửi yêu cầu. Ràng buộc duy nhất trên SQLite giữ chỗ cho cả bác sĩ và người khám. |
| Chờ xác nhận | Chờ thanh toán / Đã từ chối | Trợ lý đúng phân công xử lý trước giờ hẹn. Duyệt yêu cầu cần giờ còn mở. |
| Chờ thanh toán | Đã xác nhận / Đã hủy | Bệnh nhân đặt cọc mô phỏng thành công hoặc lịch hết hạn sau 15 phút. |
| Đã xác nhận | Vắng mặt | Trợ lý ghi nhận từ khi hết 30 phút của khung giờ. Thời gian chờ thêm mặc định bằng 0 phút. |
| Đã xác nhận | Đang khám | Trong ngày hẹn, bác sĩ phụ trách nhấn **Bắt đầu khám**. |
| Đang khám | Đã khám | Bác sĩ nhập kết quả và đơn nếu cần, nhấn **Xác nhận đã khám xong**. Một lần ghi SQLite xác nhận nội dung, tạo thông báo và lưu dấu vết. |
| Chờ xác nhận / Đã xác nhận | Đã hủy | Bệnh nhân hủy lịch của mình trước giờ hẹn. |

Trong **Khám và kê đơn**, chọn **Thêm thuốc**, tìm thuốc theo tên hoặc hàm lượng, chọn số lượng, liều mỗi lần và số lần trong ngày. Có thể thêm dặn dò hoặc bỏ từng thuốc trước khi xác nhận. Sau khi lưu, mở **Kết quả buổi khám → Xuất / In đơn thuốc** để in hoặc chọn lưu PDF nếu thiết bị hỗ trợ. Danh mục mẫu nằm trong `shared/prescribing.json`. Đơn mới lưu chi tiết từng dòng và bản văn bản để đọc ngoại tuyến; lịch sử đơn văn bản vẫn đọc và in được. Để trống phần thuốc khi buổi khám không kê đơn. Sổ y bạ chỉ nhập bản ghi đơn khi có nội dung. Bảng `scheduling_events` lưu hành động, người thực hiện, đối tượng và thời điểm UTC.

## Đề nghị đổi giờ

Trợ lý chọn **Đề nghị đổi giờ** trên lịch đang chờ hoặc đã xác nhận. Đề nghị lưu giờ cũ, giờ mới, lý do, người đề xuất và trạng thái. Bệnh nhân thấy thông báo trong ứng dụng, mở chi tiết để so sánh hai giờ rồi chọn **Đồng ý** hoặc **Từ chối**. Trợ lý có thể gửi đề nghị thay thế.

Giờ cũ tiếp tục được giữ. Giờ đề xuất vẫn có thể được người khác đặt. Khi đồng ý, máy chủ dùng giao dịch SQLite để kiểm tra chủ lịch, trạng thái, hiệu lực đề nghị, giờ làm việc, giờ đóng, sức chứa và trùng lịch người khám trước khi cập nhật cùng một cuộc hẹn. Khi có xung đột, bệnh nhân thấy lý do và vẫn giữ lịch cũ. Khi từ chối, trợ lý thấy phản hồi ở mục **Cần xử lý**. Đề nghị cũ mất hiệu lực khi bị thay thế, hủy lịch hoặc bắt đầu khám. Nếu lịch chưa có cọc, đồng ý với giờ trợ lý đề xuất sẽ mở thời hạn đặt cọc. Giờ đề xuất đã qua không thể được áp dụng.

## Migration và chạy demo

Dùng Node.js 22.13 trở lên. API tự tạo bảng, trigger và chỉ mục khi khởi động. Với database phát triển đang dùng, dừng API, sao lưu SQLite bằng SQLite backup rồi khởi động API mới với cùng `MEDCARE_DATA_DIR`. Lịch có bản ghi `visit_results` được hiển thị là **Đã khám**. Lịch cũ chỉ có trạng thái `confirmed` giữ **Đã xác nhận** kể cả khi đã qua ngày. Trạng thái tiếp nhận cũ được chuyển về **Đã xác nhận**; lịch có kết quả vẫn hiển thị **Đã khám**. Hồ sơ ngoại tuyến và ảnh tiếp tục dùng kho dữ liệu theo tài khoản trên thiết bị.

Để chạy với dữ liệu giả riêng, dùng một cửa sổ PowerShell từ thư mục dự án.

```powershell
$env:MEDCARE_DATA_DIR = Join-Path $env:TEMP ("medcare-demo-" + [guid]::NewGuid())
$env:MEDCARE_BIND_HOST = "127.0.0.1"
$env:PORT = "3001"
npm run workflow:demo
npm run build:web
npm run api
```

Giữ nguyên thư mục dữ liệu để chạy lại seed. Seed giữ nguyên tài khoản và lịch đã tạo. Bác sĩ A có mã `chau`, bác sĩ B có mã `anh`. Tài khoản thử trên database mới dùng các thông tin sau.

| Vai trò | Đăng nhập | Mật khẩu demo |
|---|---|---|
| Bệnh nhân | benhnhan@example.test | benhnhan123 |
| Trợ lý của A | troly@example.test | troly1234 |
| Bác sĩ A | hoanggia@example.test | medcare-local-demo |
| Bác sĩ B | ducanh@example.test | ducanh123 |

Nếu đã bật xoay mật khẩu bác sĩ A, dùng mật khẩu do quản trị viên cấp. Mở [MedCare cục bộ](http://localhost:3001) trong ba hồ sơ trình duyệt riêng hoặc lần lượt đăng xuất để chuyển vai trò.

1. Bệnh nhân chọn Nguyễn Minh Châu, một giờ còn mở hôm nay và gửi yêu cầu. Ghi lại ngày, giờ và người khám.
2. Trợ lý mở **Chờ xác nhận**, chọn đúng lịch và xác nhận. Để thử đổi giờ, gửi đề nghị, chuyển về bệnh nhân, làm mới **Lịch hẹn** và phản hồi. Kiểm tra giờ thực tế sau khi đồng ý hoặc từ chối.
3. Bệnh nhân mở chi tiết lịch và đặt cọc mô phỏng sau khi trợ lý duyệt. Bác sĩ mở lịch đã xác nhận của người khám trong ngày, chọn **Bắt đầu khám**, nhập kết quả, điền đơn mẫu rồi xác nhận hoàn tất.
4. Bệnh nhân làm mới **Lịch hẹn**, mở thông báo và vào **Đã khám → Xem kết quả trong sổ y bạ**. Mở khóa sổ để kiểm tra kết quả và đơn.

## Kiểm chứng

`npm test` kiểm tra HTTP/SQLite, phân quyền, tranh giờ, các nhánh đổi lịch, kết quả và migration chạy lặp. `npm run typecheck` kiểm tra TypeScript. Sau `npm run build:web`, chạy `node --test scripts/audit-web.test.cjs scripts/workflow-web.test.cjs` với Playwright và Chromium. Có thể đặt `MEDCARE_PLAYWRIGHT` và `MEDCARE_BROWSER` tới bản cài cục bộ. Bài kiểm thử ba vai trò đặt đồng hồ thử ở 07:00 giờ Việt Nam để đặt và bắt đầu khám cùng ngày.

Thông báo trong ứng dụng cập nhật khi làm mới. Kiểm tra camera, bàn phím hệ điều hành, vùng an toàn và sinh trắc học trên thiết bị theo [checklist demo](MEDCARE_DEMO_CHECKLIST.md).
