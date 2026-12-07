# Thanh toán lịch khám bằng VNPay Sandbox

## Cấu hình và chạy

1. Đăng ký merchant thử nghiệm với VNPay. Đặt ba biến môi trường trên tiến trình máy chủ. `VNP_TMN_CODE` là mã terminal Sandbox, `VNP_HASH_SECRET` là khóa ký của terminal, `MEDCARE_PUBLIC_ORIGIN` là origin HTTPS công khai của máy chủ thử nghiệm, ví dụ `https://medcare-test.example.org`. Không thêm tiền tố `EXPO_PUBLIC_` cho khóa ký. Bộ kết nối cố định các endpoint Sandbox.
2. Đăng ký URL IPN với VNPay là `https://medcare-test.example.org/api/payments/ipn`. Return URL là `https://medcare-test.example.org/api/payments/return`. Thay tên miền bằng máy chủ Sandbox thực tế. Trình duyệt quay về mục Lịch hẹn. Máy chủ xác minh IPN kể cả khi bệnh nhân đã đóng trình duyệt.
3. Dùng database thử riêng qua `MEDCARE_DATA_DIR` và các biến đăng nhập quản trị hiện có. Chạy `npm run build:web` rồi `npm run api`. Khi dùng file .env.local cho bản web đã build, chạy `node --env-file=.env.local server/start.cjs` để Node nạp file. Expo phát triển dùng `npx expo start --web`.
4. Mở **Quản trị → Thanh toán**, chọn bác sĩ và lưu phí tính bằng đồng. Giá mặc định 0 giữ luồng gửi yêu cầu hiện có. Giá từ 5.000 đồng kích hoạt đặt lịch trả trước. Nếu thiếu cấu hình cổng, yêu cầu giữ chỗ có phí sẽ báo lỗi và được rollback.
5. Dùng bác sĩ có ca khám được công bố. Đăng nhập bằng bệnh nhân thử nghiệm, chọn giờ, xem phí, bấm **Giữ chỗ và thanh toán → Thanh toán qua VNPay**. Chỉ dùng phương tiện thanh toán thử nghiệm do VNPay cung cấp. Xem kết quả tại **Lịch hẹn → Lịch sử giao dịch**.

## Quy tắc của bản thử nghiệm

- Giữ chỗ tối đa 15 phút và không quá giờ bắt đầu khám. Index duy nhất bảo vệ cả chỗ của bác sĩ và người khám. Giá được chốt lúc tạo giao dịch. Máy chủ kiểm tra lại giá đã hiển thị, ca làm, giờ bận và dữ liệu giá ký từ cổng.
- IPN thành công ghi nhận đã thanh toán và đưa lịch vào hàng chờ trợ lý xác nhận khi giữ chỗ còn hiệu lực. Nếu cổng báo thu tiền sau khi chỗ đã giải phóng hoặc ca đã đóng, tiền vào hàng chờ hoàn để quản trị viên xử lý. IPN thất bại hoặc hết hạn giải phóng chỗ. Tiến trình máy chủ dọn giữ chỗ định kỳ và trước khi xử lý API.
- Bệnh nhân có thể hủy lịch chờ thanh toán hoặc chờ xác nhận trước giờ khám. Khi trợ lý đã xác nhận lịch, bệnh nhân chỉ có thể liên hệ phòng khám để đề nghị đổi giờ. Nếu hủy trước ít nhất 24 giờ, bệnh nhân mở lịch đã hủy và bấm **Yêu cầu hoàn tiền**. Nếu hủy muộn hơn hoặc vắng mặt, phí được giữ lại. Đây là quy tắc sản phẩm cho Sandbox.
- Quản trị viên kiểm tra yêu cầu và gửi lệnh hoàn toàn bộ. Trường hợp mất phản hồi hoặc trạng thái chưa kết thúc, hệ thống lưu mã yêu cầu để tránh gửi lệnh hoàn lần hai. Có thể nhập phản hồi hoàn tiền JSON có chữ ký của VNPay tại **Đối soát phản hồi VNPay**. Chỉ bằng chứng hợp lệ đúng giao dịch, số tiền và trạng thái mới kết thúc hoàn tiền.
- Thực thu là tổng tiền cổng đã xác nhận trừ tiền đã hoàn thành công. Khoản đang chờ hoàn vẫn được tính vào thực thu. Trợ lý xem giao dịch của bác sĩ được phân công trong **Tất cả**, lọc theo tình trạng thanh toán và dùng thao tác vắng mặt hiện có sau thời hạn cho phép.
- Thông báo giao dịch và nhắc lịch hiển thị trong ứng dụng khi đồng bộ. Có hai mốc nhắc lịch xác nhận là 24 giờ và 1 giờ trước buổi khám. Nếu lần đầu mở ứng dụng trong giờ cuối, chỉ hiển thị nhắc lịch gần nhất. Ứng dụng chưa gửi nhắc lịch bên ngoài qua SMS hoặc push.

## SQLite và API

Bổ sung các bảng `visit_fees`, `payments`, `payment_events`, `payment_reads`, hai index giữ chỗ trên `appointments` và index tìm giao dịch hết hạn. Dữ liệu lịch trước khi bật phí vẫn dùng quy trình cũ. Trạng thái giữ chỗ thuộc lịch hẹn. Thu tiền, hết hạn, yêu cầu hoàn và hoàn tất thuộc bản ghi thanh toán. Nhật ký lưu mã tham chiếu, loại thao tác, chủ thể và thời gian.

Bệnh nhân lấy phí qua `GET /api/payment-quote?doctor=...`, gửi giá đã xem bằng `expectedAmount` trong API tạo lịch, mở cổng qua `POST /api/payments/:appointment/checkout` và yêu cầu hoàn qua `POST /api/payments/:appointment/refund`. API lịch hiện có trả trạng thái giao dịch theo quyền của người gọi.

Quản trị dùng `GET /api/admin/payments`, `PUT /api/admin/payments/fee`, `POST /api/admin/payments/:ref/refund` và `POST /api/admin/payments/:ref/reconcile`.

## Tệp triển khai và kiểm thử

- Máy chủ và SQLite nằm trong `server/payments.cjs`, `server/api.cjs`, `server/clinic.cjs`, `server/coordination.cjs`.
- Giao diện nằm trong `App.tsx`, `src/booking.tsx`, `src/model.ts`, `src/assistant-workspace.tsx`, `src/doctor-calendar.tsx`, `server/profile-admin/index.html` và `server/profile-admin/profile.js`.
- Chạy `npm run typecheck`, `npm test` và `npm run build:web`. Bộ test máy chủ trong `server/payments.test.cjs` dùng SQLite trong RAM, khóa ký ngẫu nhiên và phản hồi nhà cung cấp cục bộ.
- Sau khi build, chạy `node --test scripts/payments-web.test.cjs` với Playwright Chromium. Có thể đặt `MEDCARE_PLAYWRIGHT` trỏ tới module Playwright và `MEDCARE_BROWSER` trỏ tới Edge hoặc Chromium. Test dùng DB tạm, chặn điều hướng tại miền Sandbox và kiểm tra giá trị đơn hàng. Giao dịch thật với merchant Sandbox cần được kiểm tra riêng sau khi có terminal và URL IPN công khai.

Tham khảo [kết nối thanh toán VNPay](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html) và [API hoàn tiền](https://sandbox.vnpayment.vn/apis/docs/truy-van-hoan-tien/querydr%26refund.html).

## Trình diễn trên APK bằng chế độ mô phỏng

1. Tạo APK **MedCare Demo** bằng `npx eas-cli build --platform android --profile demo`, tải và cài APK do EAS trả về. Bản này dùng package `vn.medcare.student.demo` riêng.
2. Trên máy tính, chạy `npm run payments:demo`. Máy chủ mặc định lắng nghe ở `127.0.0.1:3002`, tạo SQLite `.medcare/payment-simulation.sqlite` và chuẩn bị bác sĩ Nguyễn Minh Châu với phí mẫu 150.000 đồng cùng lịch khám hằng ngày.
3. Bật **Gỡ lỗi USB** trên điện thoại, kết nối cáp, chấp nhận kết nối với máy tính rồi chạy `adb reverse tcp:3002 tcp:3002` bằng Android Platform Tools. Giữ máy chủ và kết nối USB trong buổi demo. Có thể mở `http://localhost:3002` trên máy tính để tập trước sau `npm run build:web`.
4. Trong APK, đăng nhập bằng **benhnhan@example.test** và mật khẩu **benhnhan123**. Chọn bác sĩ Nguyễn Minh Châu, chọn một giờ còn trống rồi bấm **Giữ chỗ và thanh toán**.
5. Trong mục **Mô phỏng · Không thu tiền**, thử **Thất bại**, đặt lại cùng giờ, chọn **Hết hạn**, rồi đặt lại và chọn **Thành công**. Hai lựa chọn đầu giải phóng chỗ ngay. Lựa chọn cuối ghi nhận đã thanh toán. Trợ lý mở **Lịch hẹn bệnh nhân → Chờ xác nhận** để duyệt lịch. Có thể xem kết quả trong **Lịch hẹn → Lịch sử giao dịch**.

Nếu sử dụng máy chủ demo HTTPS riêng, đặt `MEDCARE_DEMO_API_URL` trong cấu hình môi trường build demo trước khi tạo APK. Máy chủ đó cần chạy chế độ mô phỏng với database riêng. Để nhận kết nối qua reverse proxy trên máy chủ, đặt `MEDCARE_BIND_HOST` và `PORT` phù hợp. Cách này cho phép trình diễn trên điện thoại qua Internet.

Máy chủ xác thực người sở hữu và chỉ cho đổi trạng thái một lần khi đang giữ chỗ. Các giao dịch mô phỏng có tiền tố `demo-`; đường dẫn mô phỏng bị tắt ở chế độ VNPay và giao dịch mô phỏng không tính vào thực thu. Kiểm thử giao diện bằng `node --test scripts/payment-simulation-web.test.cjs` với môi trường Playwright như trên.
