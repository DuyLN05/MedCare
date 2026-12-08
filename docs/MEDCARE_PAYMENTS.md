# Đặt cọc mô phỏng MedCare

Đây là môi trường thanh toán mô phỏng phục vụ trình diễn đồ án. Không có giao dịch tiền thật được thực hiện.

## Chạy thử

1. Cài phụ thuộc bằng `npm ci` với Node.js 22.13 trở lên. Chạy `npm run build:web`, sau đó `npm run payments:demo`. Mở [MedCare cục bộ](http://127.0.0.1:3002). Máy chủ demo tạo SQLite riêng và lịch làm việc mẫu cho bác sĩ Nguyễn Hoàng Gia.
2. Đăng nhập bằng tài khoản bệnh nhân thử trong README. Chọn bác sĩ, ngày và giờ khám cho bản thân. Bấm **Gửi yêu cầu đặt lịch**.
3. Trong một phiên khác, trợ lý của bác sĩ mở **Chờ xác nhận**, kiểm tra lịch và duyệt. Bệnh nhân nhận thông báo, mở chi tiết lịch và chọn **Mở thanh toán mô phỏng**.
4. Thử lần lượt **Giả lập thanh toán thất bại**, **Thử thanh toán lại**, **Hủy thanh toán** và cuối cùng **Thanh toán thành công (Demo)**. Mỗi lần mở lại sau một kết quả sẽ có mã giao dịch mới. Xem **Lịch hẹn → Lịch sử giao dịch**.
5. Để thử hết hạn, duyệt một lịch khác rồi chờ 15 phút. Backend kiểm tra hạn theo giờ máy chủ trước khi phục vụ API và dọn lịch định kỳ mỗi 30 giây. Khung giờ đã giải phóng có thể đặt lại nếu vẫn mở và đủ nhân lực.

## Quyết toán và hoàn cọc

Mức cọc mặc định là 150.000 VNĐ. Quản trị viên vào **/admin → Thanh toán** để chỉnh mức cọc và số giờ cần duyệt hủy. Mỗi lịch lưu chính sách tại thời điểm đặt.

Bệnh nhân hủy trước giờ khám được hoàn toàn bộ cọc mô phỏng. Theo mặc định, yêu cầu gửi trong vòng 24 giờ trước giờ khám cần trợ lý duyệt. Ngoài khoảng đó, hệ thống hủy lịch và ghi nhận khoản chờ hoàn ngay. Trợ lý được phân công hoặc quản trị viên xác nhận hoàn mô phỏng. Hủy một lần thanh toán trong thời hạn giữ chỗ vẫn cho phép thử lại.

Với các lịch cũ đã khai BHYT, sau khi bác sĩ lưu kết quả khám, quản trị viên mở giao dịch đã thu và nhập tổng chi phí, số tiền BHYT chi trả và mã đối chiếu quyền lợi đã xác minh. Việc xác minh trong đồ án được thực hiện thủ công. Hệ thống trừ BHYT trước, trừ cọc vào phần bệnh nhân phải trả, sau đó ghi số dư cần hoàn hoặc số tiền còn thiếu. Ví dụ, chi phí 500.000 VNĐ, BHYT chi trả 420.000 VNĐ, cọc 150.000 VNĐ thì bệnh nhân còn phải trả 0 VNĐ và được hoàn 70.000 VNĐ.

## Dữ liệu SQLite

| Bảng | Nội dung |
|---|---|
| `deposit_policy`, `deposit_orders` | Chính sách, điều kiện từng lịch, thời hạn và yêu cầu hủy |
| `payments`, `mock_attempts` | Một mã cho mỗi lần thử, số tiền, phương thức, kết quả và thời điểm |
| `payment_events`, `payment_reads` | Nhật ký xử lý, hoàn cọc và thông báo đã đọc |
| `visit_bills` | Chi phí, BHYT xác minh, số đã đối trừ, còn thiếu và cần hoàn |

Backend xác thực chủ lịch, phiên thanh toán do máy chủ cấp, trạng thái và thời hạn trong giao dịch SQLite. Gửi lại cùng kết quả trả về trạng thái hiện có. Một lịch chỉ có một lần thu thành công. Lịch sử cũ được giữ lại khi nâng cấp. Lịch đang ở bước thanh toán của quy trình cũ được đưa về hàng chờ duyệt.

## Android

Dự án dùng Expo và hồ sơ EAS `demo` với package `vn.medcare.student.demo`. Cài APK bằng cách mở tệp trên Android hoặc chạy `adb install -r release/MedCare-Mock-Payment.apk` khi đã kết nối thiết bị. Mở **MedCare Demo** và đăng nhập. APK sử dụng HTTPS của backend Railway đã cấu hình. Có thể đổi sang một máy chủ HTTPS khác qua `MEDCARE_DEMO_API_URL` khi build. Để kiểm tra đường truyền, mở `/api/payment-mode` trên cùng máy chủ bằng điện thoại, sau đó thực hiện luồng trên trong ứng dụng.

## Kiểm thử

Chạy `npm test`, `npm run typecheck` và `npm run build:web`. Sau khi build web, chạy `node --test scripts/payment-simulation-web.test.cjs scripts/payments-web.test.cjs scripts/workflow-web.test.cjs` với Playwright và Chromium. Có thể đặt `MEDCARE_PLAYWRIGHT` và `MEDCARE_BROWSER` tới bản cài trên máy.
