# Trình diễn MedCare trên dữ liệu thử

## Khởi động

Dùng Node từ 22.13 trở lên. Với checkout mới, chạy `npm ci`. Trong PowerShell, tại thư mục có package.json, tạo một DB riêng cho buổi demo. Giữ cùng cửa sổ lệnh cho các bước sau để biến môi trường được kế thừa.

```powershell
$env:MEDCARE_DATA_DIR = Join-Path $env:TEMP ("medcare-demo-" + [guid]::NewGuid())
$env:PORT = '3001'
npm run accounts:demo
npm run build:web
npm run api
```

Mở [MedCare cục bộ](http://localhost:3001). Dùng hai **hồ sơ trình duyệt riêng** hoặc hai thiết bị để duy trì hai phiên đăng nhập khác nhau. Các tab cùng hồ sơ có cơ chế đồng bộ tài khoản. Để phát triển qua Metro có thể dùng `npm run dev`. Dùng bản export cho bài web ngoại tuyến.

| Vai trò | Email | Mật khẩu demo |
|---|---|---|
| Bệnh nhân | benhnhan@example.test | benhnhan123 |
| Bác sĩ Nguyễn Minh Châu | minhchau@example.test | minhchau123 |
| Bác sĩ Trần Đức Anh | ducanh@example.test | ducanh123 |

**Dữ liệu mẫu.** Dùng thử với dữ liệu mẫu mở hồ sơ thiết bị, có sẵn thành viên và hồ sơ minh họa. Để thử cách ly, chọn Tạo tài khoản với tên và email giả khác. Ghi lại tên người thân, bác sĩ, ngày/giờ UTC+7, trạng thái, tiêu đề hồ sơ và một chuỗi ghi chú dễ nhận biết. Chỉ dùng ảnh thử.

## Bệnh nhân và bác sĩ

- [ ] Bệnh nhân mở Cá nhân → Hồ sơ gia đình → Thêm thành viên. Tạo “Người thân thử”. Tìm bác sĩ không dấu, lọc Tim mạch, thử hai ngưỡng đánh giá rồi xóa lọc. Chọn Nguyễn Minh Châu để tài khoản bác sĩ ở trên nhận được yêu cầu.
- [ ] Chọn người thân, ngày và giờ còn trống. Đổi ngày sau khi chọn giờ rồi kiểm nút gửi. Chọn lại giờ, thêm ghi chú mẫu, gửi. Đối chiếu tên người khám, bác sĩ, giờ và nhãn Chờ bác sĩ xác nhận.
- [ ] Bác sĩ mở Lịch khám → Làm mới, mở đúng người. Thử ghi chú riêng, nhắn tin và trả lời từ bên bệnh nhân. Đổi yêu cầu sang giờ mở khác. Bệnh nhân mở lại danh sách, đối chiếu thông báo và giờ mới; kiểm giờ cũ đã mở.
- [ ] Bác sĩ xác nhận. Bệnh nhân làm mới, thấy Đã xác nhận. Với lịch tương lai dành riêng cho ca hủy, chọn Hủy lịch hẹn rồi xác nhận; kiểm lại khung giờ. Dùng lịch chờ khác để thử từ chối.
- [ ] Bác sĩ mở Khung giờ, chọn ngày mai, đóng một giờ chưa có người đặt. Bệnh nhân mở lại ngày đó; giờ vừa đóng phải không đặt được. Mở lại giờ từ tài khoản bác sĩ.
- [ ] Với lịch **đã xác nhận và đến ngày khám**, nhập kết quả thử, đơn mẫu và lưu. Bệnh nhân đọc thông báo, vào Lịch hẹn → Đã khám → Xem kết quả trong sổ y bạ; mở khóa và đối chiếu đúng người, ngày, nội dung. Có thể đánh giá một lần. Nếu đã hết giờ có thể đặt trong ngày, dùng bài hồi quy bên dưới, bài này tự tạo lịch hợp lệ ngày hôm qua trong DB riêng.
- [ ] Bệnh nhân lọc đơn thuốc của người thân → Thêm hồ sơ. Kiểm loại và thành viên được điền sẵn, nhập tên và nội dung đơn, lưu. Lọc bản thân rồi người thân để kiểm tra phạm vi. Mở lại, sửa và thử xóa một bản ghi thử, kiểm cả lựa chọn Giữ lại.
- [ ] Đăng xuất. Dùng Back hoặc mở lại đường dẫn #records. Đăng nhập sang một tài khoản bệnh nhân mới rồi kiểm PIN khởi tạo, thành viên, lịch và danh sách yêu thích riêng.

## Ngoại tuyến và ảnh

- [ ] **Web.** Mở bản export trên localhost khi online, mở sổ, tạo PIN 6 số và lưu một hồ sơ có ảnh. Mở ít nhất một lần kết quả bác sĩ muốn dùng offline. Đợi service worker sẵn sàng rồi bật Offline trong DevTools. Tải lại hoặc đóng và mở trang cùng hồ sơ trình duyệt. Sổ phải hỏi PIN. Thử sai rồi đúng. Đọc nội dung, ảnh và sửa một ghi chú. Bật mạng lại; với kết quả chưa nhận, dùng Tải lại kết quả.
- [ ] **Android/iOS.** Cài development build kết nối **API thử**. Khi dùng Metro qua LAN, đặt máy tính và điện thoại trên cùng Wi-Fi. Bản cài độc lập cần EXPO_PUBLIC_API_URL trỏ đến API thử truy cập được. Dùng `npm run android -- --device` trên máy có Android SDK hoặc `npm run ios -- --device` trên macOS có Xcode. Để thử mở nguội offline, dùng bản đã đóng gói JavaScript. APK phát hành được mô tả trong README kết nối môi trường triển khai.
- [ ] Mở đúng thành viên → Thêm hồ sơ → Xét nghiệm → Chụp ảnh. Lần đầu từ chối quyền, đọc thông báo và kiểm bản nháp. Cấp lại quyền rồi thử hủy chụp. Chụp ảnh thử thật, kiểm ảnh xem trước, bỏ ảnh và chụp lại, đặt tên và lưu. Thử riêng nút Chọn ảnh. Kiểm ảnh lớn/không đọc được không thay bản đã lưu.
- [ ] Tắt mạng, đóng hẳn ứng dụng, mở lại, xác thực, kiểm đúng người, ảnh và đơn. Chuyển tài khoản sau khi có mạng rồi lặp lại. Ghi riêng kết quả với hồ sơ đã lưu và kết quả máy chủ chưa tải. Gửi yêu cầu đặt lịch khi offline phải báo lỗi hoặc cho thử lại.

## Sinh trắc và giao diện native

- [ ] Dùng thiết bị có sinh trắc đã đăng ký. Vào sổ qua tab, lối tắt xét nghiệm và chi tiết lịch đã khám. Trước xác thực không được thấy nội dung. Thử thành công, thất bại và hủy. Thử riêng thiết bị chưa đăng ký hoặc không có phần cứng.
- [ ] Rời sổ, chuyển nền khi đang đọc, mở lại và đổi tài khoản. Kiểm khóa lại. Lặp khi đang mở camera; nếu bước xác thực lại thất bại, nội dung sổ phải bị khóa. Face ID cần bản cài iOS có quyền tương ứng.
- [ ] Thử màn hình nhỏ, chữ hệ thống lớn, xoay ngang, danh sách dài, tên dài và bàn phím mở trong form kết quả. Đọc các nút biểu tượng và trạng thái bằng TalkBack/VoiceOver; kiểm focus khi mở/đóng hộp thoại và khi báo lỗi. Ghi model máy, hệ điều hành, bản build và ảnh thực tế trước khi đánh dấu đạt.

## Chạy hồi quy

```powershell
npm test
npm run typecheck
npm run build:web
node --test scripts/audit-web.test.cjs
```

Bài cuối cần Playwright và Chromium có sẵn trên máy kiểm thử. Nếu Playwright nằm ngoài dự án, đặt MEDCARE_PLAYWRIGHT bằng đường dẫn tới module playwright và MEDCARE_BROWSER bằng đường dẫn tệp thực thi Chromium/Edge. Bài tự mở server ở cổng loopback trống, tạo SQLite tạm và đóng server/trình duyệt khi xong. Node sẽ báo lỗi assertion nếu kết quả khác kỳ vọng. Để kiểm đóng gói native, dùng `npx expo export --platform android --platform ios --output-dir .checks/audit-native-export`.

Xem [ma trận kiểm thử](MEDCARE_TEST_MATRIX.md) để biết bước nào đã chạy và bước nào cần thiết bị.
