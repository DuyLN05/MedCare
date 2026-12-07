# MedCare — Doctor Booking & Health Record

[Đăng ký ca, duyệt nghỉ, đổi ca và cấu hình định mức nhân lực](docs/MEDCARE_STAFFING.md)

Đồ án **Đề tài 08 · Đặt lịch khám bệnh và sổ y bạ điện tử**, học phần *Phát triển Ứng dụng Di động — React Native & Expo Ecosystem*. Ứng dụng dùng Expo SDK 58, React Native và TypeScript, quản lý phiên đăng nhập bằng Zustand và có giao diện tiếng Việt cho Android, iOS và web.

## Điều phối lịch trong bản phát triển

Khi bác sĩ báo bận bằng lời, trợ lý được phân công ghi nhận khoảng bận và gửi đề nghị đổi giờ cho bệnh nhân. Trợ lý duyệt lịch, sau đó bệnh nhân có 15 phút để đặt cọc mô phỏng và xác nhận chỗ khám. Trong ngày hẹn, bác sĩ mở lịch đã xác nhận để bắt đầu khám, ghi kết quả và xác nhận đơn thuốc. Bệnh nhân phản hồi trước khi lịch được chuyển giờ. Xem [hướng dẫn ba vai trò, migration và tài khoản demo](docs/MEDCARE_ROLE_WORKFLOW.md).

Xem [hướng dẫn đặt cọc mô phỏng, quyết toán BHYT và hoàn cọc](docs/MEDCARE_PAYMENTS.md).

## Quản trị bác sĩ

Để cập nhật hồ sơ bác sĩ cho APK, mở đường dẫn `/admin` trên máy chủ API của ứng dụng. Đăng nhập bằng email và mật khẩu quản trị, chọn bác sĩ và lưu thay đổi. Trang quản trị cho phép thêm, xem, sửa, xóa hồ sơ và tải ảnh JPEG, PNG hoặc WebP từ máy tính hoặc điện thoại. Ảnh được thu nhỏ trước khi lưu. Bác sĩ có lịch khám hoặc tài khoản liên kết được giữ lại để bảo toàn lịch sử. Ứng dụng đọc lại hồ sơ khi mở và khi quay về từ nền có kết nối mạng. Máy chủ cấu hình email trong `MEDCARE_PROFILE_ADMIN_EMAIL` và giá trị kiểm tra mật khẩu trong `MEDCARE_PROFILE_ADMIN_VERIFIER` (salt 16 byte dạng hex, dấu hai chấm và kết quả scrypt 64 byte dạng hex, dùng chuỗi hex của salt làm đầu vào). Phiên quản trị cũng cho phép quản lý định mức nhân lực, chính sách đặt cọc và giao dịch mô phỏng.

## Demo quản trị cục bộ

Chạy `npm run admin:demo` rồi mở [MedCare Admin trên máy này](http://127.0.0.1:3187). Đăng nhập bằng `admin@medcare.test` và mật khẩu cục bộ trong `.medcare/admin-demo/password.txt`. Nếu chưa cấu hình tệp này, máy chủ sẽ in mật khẩu ngẫu nhiên trong terminal khi khởi động. Nhấn Ctrl+C trong terminal để dừng.

Admin có thể thêm, xem, sửa và xóa tài khoản bệnh nhân, tài khoản bác sĩ, hồ sơ bác sĩ và chuyên khoa. Khi tạo tài khoản bác sĩ, chọn một hồ sơ chưa gắn với tài khoản nào. Muốn xóa chuyên khoa, hãy chuyển hoặc xóa các hồ sơ thuộc chuyên khoa đó trước.

Dữ liệu demo lưu tại `.medcare/admin-demo/demo.sqlite`, độc lập với tài khoản trên ứng dụng và bản web công khai. Lần chạy đầu nhập danh mục bác sĩ mẫu của dự án. Máy chủ chỉ lắng nghe trên máy hiện tại và chỉ phục vụ các mục quản trị trên.

## Tải APK cho Android

Bản Android [**MedCare 1.0.4**](https://github.com/DuyLN05/MedCare/releases/tag/android-v1.0.4) bổ sung xem ảnh chat toàn màn hình và điều chỉnh ô nhập khi mở bàn phím.

Nếu đang dùng 1.0.3, hãy cài APK 1.0.4 và chọn **Cập nhật** để giữ dữ liệu trên điện thoại. Từ 1.0.4, ứng dụng kiểm tra bản cập nhật tương thích khi mở có mạng và có thể áp dụng ở lần mở tiếp theo.

[**Tải MedCare.apk**](https://github.com/DuyLN05/MedCare/releases/latest/download/MedCare.apk) · [**Mở MedCare trên web**](https://medcare-api-production-35bb4122.up.railway.app/)

Mở liên kết trên điện thoại Android và cài đặt APK. Bản này kết nối với máy chủ MedCare trên Railway. Để thử trên hai điện thoại, bệnh nhân chọn **Tạo tài khoản**, chọn bác sĩ và gửi yêu cầu đặt lịch. Trên điện thoại còn lại, bác sĩ đăng nhập bằng tài khoản được cấp rồi xác nhận yêu cầu trong **Lịch khám**. Nếu đã cài bản cũ, chọn **Cập nhật** khi Android hỏi.

Ngay sau khi gửi yêu cầu đặt lịch, bệnh nhân có thể mở **Lịch hẹn**, chọn lịch đang **Chờ trợ lý xác nhận** rồi nhấn **Nhắn tin với bác sĩ**. Hai bên cũng có thể mở biểu tượng **Tin nhắn** để trao đổi trước và sau buổi khám. Chọn **Chỉ hiện hội thoại chưa đọc** để tìm tin cần trả lời.

## Chạy trên điện thoại

Khi khởi động qua Metro, máy chủ phát triển tự tạo các tài khoản thử dưới đây. Nếu chạy API độc lập, chạy `npm run accounts:demo` với cùng thư mục dữ liệu của máy chủ thử nghiệm, rồi chọn **Đăng nhập** trong ứng dụng.

| Vai trò | Email | Mật khẩu thử |
| --- | --- | --- |
| Bệnh nhân | `benhnhan@example.test` | `benhnhan123` |
| Trợ lý của bác sĩ A | `troly@example.test` | `troly1234` |
| Bác sĩ | `hoanggia@example.test` | `Mật khẩu do người quản trị cấp` |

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

Chọn **Tạo tài khoản**, nhập họ tên, điền **Email hoặc số điện thoại** và đặt mật khẩu từ 8 đến 128 ký tự. Khi đăng nhập lại, dùng email hoặc số điện thoại đã đăng ký cùng mật khẩu đó. Với số Việt Nam, `0912 345 678` và `+84 912 345 678` được nhận diện là cùng một số.

Bệnh nhân đăng xuất trong mục **Cá nhân**. Trên điện thoại, bác sĩ mở **Tài khoản → Đăng xuất tài khoản**.

Tại màn hình đăng nhập, **Dùng thử với dữ liệu mẫu** mở hồ sơ trình diễn của thiết bị. Nếu máy từng chạy phiên bản cũ hoặc đã dùng thử, nút này có tên **Mở hồ sơ trên thiết bị**. Lịch hẹn, thành viên và sổ y bạ cũ vẫn truy cập được tại đây. Tài khoản mới bắt đầu với hồ sơ riêng.

Chạm **Cỡ chữ** (biểu tượng **Aa** trên điện thoại), chọn **Chữ lớn** rồi **Xong**. Ứng dụng ghi nhớ lựa chọn trên thiết bị. Thanh điều hướng dưới cùng có bốn mục **Trang chủ**, **Bác sĩ**, **Lịch hẹn**, **Sổ y bạ**. Để quản lý gia đình, mở biểu tượng hồ sơ hoặc chọn **Hồ sơ gia đình** trong phần truy cập nhanh.

## Trình diễn bốn chức năng bắt buộc

| Chức năng | Thao tác |
| --- | --- |
| Tìm bác sĩ | Mở **Tìm bác sĩ**, nhập tên có dấu hoặc không dấu, chọn chuyên khoa và mức đánh giá. Chạm trái tim để lưu bác sĩ. |
| Đặt lịch còn trống | Bệnh nhân chọn người khám, ngày, giờ và bấm **Gửi yêu cầu đặt lịch**. Khung giờ được giữ trong lúc chờ. Trợ lý phụ trách mở **Chờ xác nhận** và bấm **Xác nhận lịch**. Bệnh nhân mở **Lịch hẹn**, chọn lịch đã duyệt và đặt cọc mô phỏng trong 15 phút. |
| Quản lý đơn thuốc gia đình | Thêm thành viên trong **Hồ sơ gia đình**. Vào **Sổ y bạ điện tử → Thêm hồ sơ → Đơn thuốc**, chọn người sở hữu rồi nhập tên thuốc và cách dùng theo đơn. Bệnh nhân có thể đính kèm ảnh khi tạo hồ sơ. Sau khi lưu, bệnh án và đơn thuốc chỉ cho xem hoặc xóa. Quy tắc này áp dụng cả ngoại tuyến và với kết quả do bác sĩ lập. Hồ sơ xét nghiệm vẫn cho phép chỉnh sửa. |
| Bệnh án ngoại tuyến | Mở khóa sổ, tạo **Bệnh án** hoặc **Xét nghiệm**. Trên điện thoại, bấm **Chụp ảnh**, cấp quyền camera, chụp và lưu. Ngắt mạng rồi mở lại hồ sơ để xem nội dung và ảnh. |

Các lịch hẹn dùng múi giờ Việt Nam. Việc xác nhận và hủy lịch cần kết nối máy chủ để đồng bộ khung giờ giữa các thiết bị. Dữ liệu bác sĩ, đánh giá, tên cơ sở, hồ sơ và lịch hẹn khởi tạo đều phục vụ trình diễn. Để thử tranh chấp lịch, dùng hai thiết bị hoặc hai hồ sơ trình duyệt cùng kết nối một máy chủ.

## Chạy bản web ngoại tuyến

```sh
npm run build:web
npm run api
```

Mở [bản web đã đóng gói](http://localhost:3001) một lần khi có mạng để service worker lưu giao diện, phông chữ và ảnh minh họa. Đăng nhập hoặc mở hồ sơ trên thiết bị. Tạo PIN, lưu một hồ sơ có ảnh, bật chế độ Offline trong công cụ phát triển của trình duyệt rồi tải lại trang. Mở khóa bằng cùng mã PIN để xem hồ sơ hoặc chỉnh sửa xét nghiệm. Service worker và bảo mật Web Crypto cần localhost hoặc HTTPS.

Bản điện thoại đã cài với JavaScript đóng gói sẵn có thể khởi động ngoại tuyến. Khi chạy phát triển qua Metro, giữ kết nối đến khi ứng dụng tải xong mã nguồn.

## Dữ liệu và bảo mật

- **Máy chủ đặt lịch** dùng Node.js và SQLite. Ràng buộc duy nhất trên lịch đang hiệu lực ngăn trùng bác sĩ hoặc trùng người khám trong cùng khung giờ. Mỗi yêu cầu đặt có mã riêng để có thể thử lại khi kết nối gián đoạn.
- **Tài khoản cá nhân.** Máy chủ lưu mật khẩu đã băm bằng scrypt với salt riêng, chỉ lưu mã băm của token phiên và áp dụng hạn dùng 30 ngày. Đăng nhập cùng tài khoản trên các thiết bị cho phép xem cùng lịch hẹn. Thành viên gia đình, bác sĩ đã lưu và sổ y bạ được lưu riêng theo từng tài khoản trên mỗi thiết bị. Phiên còn hiệu lực có thể mở lại sổ ngoại tuyến. Khi đăng xuất ngoại tuyến, phiên trên máy được đóng, token trên máy chủ có thể còn hiệu lực đến khi hết hạn.
- **Điện thoại** lưu dữ liệu trong SQLite, mã hóa AES-256-GCM bằng `expo-crypto`. Khóa mã hóa nằm trong `expo-secure-store`. `expo-local-authentication` xác thực trước khi mở hồ sơ. Tệp ảnh lấy từ `expo-image-picker` được đưa vào nội dung mã hóa. [Tài liệu Expo ImagePicker](https://docs.expo.dev/versions/latest/sdk/imagepicker/)
- **Trình duyệt** lưu sổ y bạ mã hóa trong IndexedDB. Khóa được dẫn xuất từ PIN bằng PBKDF2-SHA256 với salt ngẫu nhiên. Mỗi lần lưu dùng IV mới cho AES-GCM. Gia đình, lịch hẹn và mục yêu thích dùng kho dữ liệu giao diện riêng.
- Sổ tự khóa khi rời mục hoặc đưa ứng dụng xuống nền. Khi quên PIN web, dữ liệu sổ đã mã hóa không thể khôi phục từ máy chủ. Xóa dữ liệu ứng dụng hoặc trình duyệt sẽ làm mất sổ cục bộ.

## Cấu hình máy chủ cho bản cài độc lập

Chạy `npm run api` trên máy chủ Node. Cổng mặc định là 3001, có thể đổi bằng biến `PORT`. SQLite nằm trong `.medcare/booking.sqlite`. Biến `MEDCARE_DATA_DIR` cho phép chọn thư mục dữ liệu khác.

Trước khi tạo bản cài điện thoại, đặt `EXPO_PUBLIC_API_URL` trong `.env.local` thành URL HTTPS của máy chủ, ví dụ `https://medcare.example.edu`. Ứng dụng tự thêm đường dẫn `/api`. Bản web đóng gói gọi API cùng nguồn khi được phục vụ bằng `npm run api`.

Để bật đăng ký bằng số điện thoại trên bản triển khai, cập nhật API rồi phát hành bản ứng dụng có ô **Email hoặc số điện thoại**. Nếu nhập email hợp lệ nhưng gặp “Kiểm tra lại email và mật khẩu.”, hãy kiểm tra phiên bản ứng dụng và API đang kết nối. Bản ứng dụng trong repository gửi email qua trường `email` mà API cũ và mới đều hỗ trợ; số điện thoại dùng trường `identifier` của API mới.

## Kiểm tra mã nguồn

Để phát hành bản sửa JavaScript hoặc tài nguyên cho Android đã bật cập nhật qua mạng, chạy `eas update --channel preview --environment preview --platform android --message "Mô tả thay đổi"`. Môi trường EAS `preview` cần đặt `EXPO_PUBLIC_API_URL` trỏ đến cùng API với APK. Với thay đổi native, tăng phiên bản ứng dụng và versionCode, rồi build APK mới.

```sh
npm run typecheck
npm test
npm run build:web
```

Các kiểm thử API dùng SQLite riêng cho kiểm thử, bao gồm đăng ký và đăng nhập bằng email hoặc số điện thoại, ngăn đăng ký trùng số, tranh khung giờ, gửi lại yêu cầu và phân quyền giữa bệnh nhân với bác sĩ.

Sau khi build web, chạy `node --test scripts/audit-web.test.cjs` trên máy có Playwright và Chromium để thử các vai trò qua giao diện. Cách cấu hình trình duyệt, tạo dữ liệu giả và kiểm tra camera, sinh trắc, sổ ngoại tuyến trên điện thoại nằm trong [checklist demo](docs/MEDCARE_DEMO_CHECKLIST.md). Xem [ma trận kiểm thử](docs/MEDCARE_TEST_MATRIX.md) và [báo cáo đối chiếu đề tài](docs/MEDCARE_AUDIT.md) để tra phạm vi đã xác minh trong đợt rà soát.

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
