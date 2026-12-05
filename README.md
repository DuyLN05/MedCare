# MedCare — Doctor Booking & Health Record

Đồ án **Đề tài 08 · Đặt lịch khám bệnh và sổ y bạ điện tử**, môn *Xây dựng ứng dụng trên thiết bị di động*. Ứng dụng dùng Expo SDK 58, React Native và TypeScript, có giao diện tiếng Việt cho Android, iOS và web.

## Tải APK cho Android

[**Tải MedCare.apk**](https://github.com/DuyLN05/MedCare/releases/latest/download/MedCare.apk) · [**Mở MedCare trên web**](https://medcare-api-production-35bb4122.up.railway.app/)

Mở liên kết trên điện thoại Android và cài đặt APK. Bản này kết nối với máy chủ MedCare trên Railway. Để thử trên hai điện thoại, bệnh nhân chọn **Tạo tài khoản**, chọn bác sĩ và gửi yêu cầu đặt lịch. Trên điện thoại còn lại, bác sĩ đăng nhập bằng tài khoản được cấp rồi xác nhận yêu cầu trong **Lịch khám**. Nếu đã cài bản cũ, chọn **Cập nhật** khi Android hỏi.

Ngay sau khi gửi yêu cầu đặt lịch, bệnh nhân có thể mở **Lịch hẹn**, chọn lịch đang **Chờ bác sĩ xác nhận** rồi nhấn **Nhắn tin với bác sĩ**. Hai bên cũng có thể mở biểu tượng **Tin nhắn** để trao đổi trước và sau buổi khám. Chọn **Chỉ hiện hội thoại chưa đọc** để tìm tin cần trả lời.

## Chạy trên điện thoại

Để thử hai vai trò trên máy phát triển, chạy `npm run accounts:demo` trong thư mục dự án, rồi chọn **Đăng nhập** trong ứng dụng.

| Vai trò | Email | Mật khẩu thử |
| --- | --- | --- |
| Bệnh nhân | `benhnhan@example.test` | `benhnhan123` |
| Bác sĩ | `minhchau@example.test` | `minhchau123` |

Cài Node.js từ 22.13 trở lên. Mở terminal trong thư mục chứa `package.json`.

```sh
npm ci
npm start
```

Kết nối máy tính và điện thoại vào cùng mạng Wi-Fi. Mở mã QR của Expo bằng Expo Go tương thích SDK 58. Khi chạy bằng Metro, API đặt lịch dùng chung địa chỉ và cổng với Expo. Máy tính cần cho phép điện thoại truy cập cổng đó.

Để kiểm tra toàn bộ tính năng native, bật khóa màn hình và đăng ký vân tay hoặc khuôn mặt trên thiết bị. Trên Android có Android SDK và máy đã bật USB debugging, chạy `npm run android -- --device`. Trên macOS có Xcode, chạy `npm run ios -- --device` để cài bản phát triển lên iPhone. Face ID trên iOS cần bản phát triển có quyền Face ID. [Tài liệu Expo LocalAuthentication](https://docs.expo.dev/versions/latest/sdk/local-authentication/)

## Chạy trên máy tính

```sh
npm run dev
```

Mở [MedCare trên cổng 8443](http://localhost:8443). Bản này có đầy đủ luồng tìm bác sĩ, đặt lịch và quản lý hồ sơ. Trình duyệt dùng mã PIN 6 số do người dùng tự tạo để mở sổ y bạ. Quyền chụp ảnh trực tiếp được xử lý trong ứng dụng điện thoại.

## Đăng nhập và cỡ chữ

Lần đầu sử dụng, chọn **Tạo tài khoản**, nhập họ tên, email và mật khẩu từ 8 ký tự. Các lần sau, chọn **Đăng nhập**. Để thoát tài khoản, mở biểu tượng hồ sơ ở góc trên bên phải rồi chọn **Đăng xuất**.

Tại màn hình đăng nhập, **Dùng thử với dữ liệu mẫu** mở hồ sơ trình diễn của thiết bị. Nếu máy từng chạy phiên bản cũ hoặc đã dùng thử, nút này có tên **Mở hồ sơ trên thiết bị**. Lịch hẹn, thành viên và sổ y bạ cũ vẫn truy cập được tại đây. Tài khoản mới bắt đầu với hồ sơ riêng.

Chạm **Cỡ chữ** (biểu tượng **Aa** trên điện thoại), chọn **Chữ lớn** rồi **Xong**. Ứng dụng ghi nhớ lựa chọn trên thiết bị. Thanh điều hướng dưới cùng có bốn mục **Trang chủ**, **Bác sĩ**, **Lịch hẹn**, **Sổ y bạ**. Để quản lý gia đình, mở biểu tượng hồ sơ hoặc chọn **Hồ sơ gia đình** trong phần truy cập nhanh.

## Trình diễn bốn chức năng bắt buộc

| Chức năng | Thao tác |
| --- | --- |
| Tìm bác sĩ | Mở **Tìm bác sĩ**, nhập tên có dấu hoặc không dấu, chọn chuyên khoa và mức đánh giá. Chạm trái tim để lưu bác sĩ. |
| Đặt lịch còn trống | Bệnh nhân chọn người khám, ngày, giờ và bấm **Gửi yêu cầu đặt lịch**. Khung giờ được giữ trong lúc chờ. Bác sĩ phụ trách mở yêu cầu trong **Lịch khám** và bấm **Xác nhận lịch khám**. Bệnh nhân xem trạng thái hoặc hủy trong **Lịch hẹn**. |
| Quản lý đơn thuốc gia đình | Thêm thành viên trong **Hồ sơ gia đình**. Vào **Sổ y bạ điện tử → Thêm hồ sơ → Đơn thuốc**, chọn người sở hữu rồi nhập tên thuốc và cách dùng theo đơn. Có thể sửa, xóa, đính kèm ảnh và lọc theo người hoặc loại hồ sơ. |
| Bệnh án ngoại tuyến | Mở khóa sổ, tạo **Bệnh án** hoặc **Xét nghiệm**. Trên điện thoại, bấm **Chụp ảnh**, cấp quyền camera, chụp và lưu. Ngắt mạng rồi mở lại hồ sơ để xem nội dung và ảnh. |

Các lịch hẹn dùng múi giờ Việt Nam. Việc xác nhận và hủy lịch cần kết nối máy chủ để đồng bộ khung giờ giữa các thiết bị. Dữ liệu bác sĩ, đánh giá, tên cơ sở, hồ sơ và lịch hẹn khởi tạo đều phục vụ trình diễn. Để thử tranh chấp lịch, dùng hai thiết bị hoặc hai hồ sơ trình duyệt cùng kết nối một máy chủ.

## Chạy bản web ngoại tuyến

```sh
npm run build:web
npm run api
```

Mở [bản web đã đóng gói](http://localhost:3001) một lần khi có mạng để service worker lưu giao diện, phông chữ và ảnh minh họa. Đăng nhập hoặc mở hồ sơ trên thiết bị. Tạo PIN, lưu một hồ sơ có ảnh, bật chế độ Offline trong công cụ phát triển của trình duyệt rồi tải lại trang. Mở khóa bằng cùng mã PIN để xem hoặc sửa hồ sơ. Service worker và bảo mật Web Crypto cần localhost hoặc HTTPS.

Bản điện thoại đã cài với JavaScript đóng gói sẵn có thể khởi động ngoại tuyến. Khi chạy phát triển qua Metro, giữ kết nối đến khi ứng dụng tải xong mã nguồn.

## Dữ liệu và bảo mật

- **Máy chủ đặt lịch** dùng Node.js và SQLite. Ràng buộc duy nhất trên lịch đang hiệu lực ngăn trùng bác sĩ hoặc trùng người khám trong cùng khung giờ. Mỗi yêu cầu đặt có mã riêng để có thể thử lại khi kết nối gián đoạn.
- **Tài khoản cá nhân** dùng email và mật khẩu. Máy chủ lưu mật khẩu đã băm bằng scrypt với salt riêng, chỉ lưu mã băm của token phiên và áp dụng hạn dùng 30 ngày. Đăng nhập cùng tài khoản trên các thiết bị cho phép xem cùng lịch hẹn. Thành viên gia đình, bác sĩ đã lưu và sổ y bạ được lưu riêng theo từng tài khoản trên mỗi thiết bị. Phiên còn hiệu lực có thể mở lại sổ ngoại tuyến. Khi đăng xuất ngoại tuyến, phiên trên máy được đóng, token trên máy chủ có thể còn hiệu lực đến khi hết hạn.
- **Điện thoại** lưu dữ liệu trong SQLite, mã hóa AES-256-GCM bằng `expo-crypto`. Khóa mã hóa nằm trong `expo-secure-store`. `expo-local-authentication` xác thực trước khi mở hồ sơ. Tệp ảnh lấy từ `expo-image-picker` được đưa vào nội dung mã hóa. [Tài liệu Expo ImagePicker](https://docs.expo.dev/versions/latest/sdk/imagepicker/)
- **Trình duyệt** lưu sổ y bạ mã hóa trong IndexedDB. Khóa được dẫn xuất từ PIN bằng PBKDF2-SHA256 với salt ngẫu nhiên. Mỗi lần lưu dùng IV mới cho AES-GCM. Gia đình, lịch hẹn và mục yêu thích dùng kho dữ liệu giao diện riêng.
- Sổ tự khóa khi rời mục hoặc đưa ứng dụng xuống nền. Khi quên PIN web, dữ liệu sổ đã mã hóa không thể khôi phục từ máy chủ. Xóa dữ liệu ứng dụng hoặc trình duyệt sẽ làm mất sổ cục bộ.

## Cấu hình máy chủ cho bản cài độc lập

Chạy `npm run api` trên máy chủ Node. Cổng mặc định là 3001, có thể đổi bằng biến `PORT`. SQLite nằm trong `.medcare/booking.sqlite`. Biến `MEDCARE_DATA_DIR` cho phép chọn thư mục dữ liệu khác.

Trước khi tạo bản cài điện thoại, đặt `EXPO_PUBLIC_API_URL` trong `.env.local` thành URL HTTPS của máy chủ, ví dụ `https://medcare.example.edu`. Ứng dụng tự thêm đường dẫn `/api`. Bản web đóng gói gọi API cùng nguồn khi được phục vụ bằng `npm run api`.

## Kiểm tra mã nguồn

```sh
npm run typecheck
npm test
npm run build:web
```

Các kiểm thử API dùng SQLite trong bộ nhớ, bao gồm hai phiên đặt cùng khung giờ, đặt trùng người khám, gửi lại yêu cầu, cách ly lịch giữa các phiên và hủy lịch để trả giờ trống.

| Tệp hoặc thư mục | Nội dung |
| --- | --- |
| `src/signin.tsx`, `src/session.ts`, `server/accounts.cjs` | Đăng ký, đăng nhập và quản lý phiên tài khoản |
| `App.tsx`, `src/dashboard.tsx` | Điều hướng, tổng quan, tìm kiếm và bộ lọc |
| `src/booking.tsx`, `server/` | Chọn giờ, xác nhận, hủy và API đặt lịch |
| `src/family.tsx`, `src/vault.tsx` | Thành viên, xác thực, chụp ảnh và quản lý hồ sơ |
| `src/local.ts`, `src/local.web.ts` | Mã hóa, lưu trữ native và lưu trữ web |
| `shared/catalog.json`, `assets/` | Danh mục minh họa, chân dung và ảnh bìa |

<details>
<summary>Ảnh minh họa giao diện</summary>

Bộ hình được tạo bằng ImageGen tích hợp. Ảnh bìa nằm ở `assets/booking-banner.jpg` và `assets/booking-mobile.jpg`. Bốn chân dung nằm ở `assets/doctor-1.jpg` đến `assets/doctor-4.jpg`.

Hai mô tả hình ảnh dùng để tạo bộ minh họa là “A wide cobalt blue medical banner with a tactile 3D ivory clinical clipboard, navy stethoscope, blue cross and capsule, with quiet space for text on the left” và “A two-by-two contact sheet of four distinct Vietnamese physicians in white coats, centered realistic studio portraits on soft pastel backgrounds”.

Ảnh màn hình đăng nhập ở `assets/family-consultation.jpg` và `assets/family-consultation-wide.jpg` dùng mô tả “An older Vietnamese woman with silver gray hair in friendly conversation with a middle-aged Vietnamese female doctor in a naturally lit clinic, realistic healthcare editorial photography.”

</details>
