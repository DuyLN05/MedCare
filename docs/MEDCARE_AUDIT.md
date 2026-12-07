# Kiểm tra MedCare · Đề tài 08 · 07/12/2026

Báo cáo bên dưới ghi nhận phiên bản trước khi chuyển điều phối sang trợ lý. Phân quyền và kịch bản kiểm thử của bản phát triển hiện tại nằm trong [quy trình ba vai trò](MEDCARE_ROLE_WORKFLOW.md).


## Kết quả đối chiếu

| Yêu cầu | Triển khai sau sửa | Mức xác minh |
|---|---|---|
| Zustand | `src/signin.tsx` dùng store phiên cho AccountGate. Đăng nhập, khôi phục và đóng phiên cập nhật store. Provider gắn khóa theo token để dựng lại cây màn hình và cache theo người dùng. | Đáp ứng. Đã chạy đổi tài khoản, reload, hết phiên và Back trên web. |
| SQLite hoặc offline-first | `src/local.ts` mở medcare.db, bảng kv chứa giá trị mã hóa. `src/local.web.ts` dùng IndexedDB. `scripts/offline.cjs` cache giao diện bản web export. | Đáp ứng trên web. Đã đóng gói mã native, chưa chạy SQLite trên điện thoại. |
| Ít nhất một API thiết bị | `src/vault.tsx` gọi camera, `src/local.ts` gọi xác thực hệ điều hành. Quyền được khai báo trong app.json. | Có tích hợp, xác minh một phần. |
| Tìm theo chuyên khoa và đánh giá | `App.tsx` lọc toàn bộ 60 bác sĩ của 12 chuyên khoa theo tên, cơ sở, chuyên khoa và điểm. `src/directory.tsx` ghép hồ sơ máy chủ với điểm mẫu và đánh giá đã lưu. | Đáp ứng. Web kiểm số kết quả theo dữ liệu và truy vấn không dấu. |
| Đặt khung giờ trống | `src/booking.tsx`, `server/api.cjs`. SQLite giữ chỗ theo bác sĩ và theo người khám trong tài khoản, dùng giao dịch và khóa yêu cầu để gửi lại. | Đáp ứng. Hai yêu cầu HTTP đồng thời nhận 201/409. Mất phản hồi sau commit và thử lại trên UI chỉ có một lịch. |
| Đơn thuốc điện tử | `server/clinic.cjs` lưu đơn và kết quả theo cuộc hẹn. `src/vault.tsx` nhập bản sao sau mở khóa. Bệnh nhân cũng có thể tự chép đơn và đính ảnh. | Đáp ứng. Hai phiên UI đã đi từ bác sĩ nhập đơn đến bệnh nhân mở đơn. |
| Hồ sơ gia đình | Chủ tài khoản là phạm vi lưu trữ. Mỗi lịch/hồ sơ có member; khi đặt ghi thêm patientName. Bản sao bác sĩ dùng mã visit-/rx- cộng ID cuộc khám. Hồ sơ tự nhập gắn thành viên, không bắt buộc có cuộc hẹn. | Đáp ứng trong phạm vi từng thiết bị. Đã kiểm đơn của mẹ ẩn khi lọc bản thân. Danh bạ người thân và ghi chép riêng chưa đồng bộ đa thiết bị. |
| Bệnh án ngoại tuyến | Sổ giữ nội dung và ảnh đã nhập, danh sách mã lần khám đã nhận giúp tránh nhập trùng. Lịch hẹn có bản cache riêng. | Đáp ứng trên web đã tải giao diện. Đã thử reload offline, PIN sai/đúng, đọc ảnh và sửa đơn. Cold start native còn cần máy thật. |
| Chụp xét nghiệm bằng expo-image-picker | Xin quyền khi bấm Chụp ảnh, gọi launchCameraAsync, đọc base64, xem trước, lưu vào sổ. Chọn ảnh dùng launchImageLibraryAsync. | Đáp ứng một phần về xác minh. Web đã thử ảnh thư viện. Camera thật chưa chạy. |
| Khóa bằng expo-local-authentication | Kiểm tra phần cứng và đăng ký, yêu cầu xác thực mạnh, chỉ mở khi success. Khóa khi rời sổ hoặc xuống nền, có ngoại lệ lúc hệ thống đang chọn ảnh và xác thực lại khi quay về. | Đáp ứng một phần về xác minh. PIN web đã chạy; Face ID/vân tay, hủy và chuyển nền native cần máy thật. |

## Phạm vi và dữ liệu

Đã đọc README, báo cáo tiến độ ngày 07/12, package.json, app.json, cấu hình Metro, mã giao diện và máy chủ. Không tìm thấy AGENTS.md trong dự án. Git ban đầu có thay đổi tại metro.config.js, scripts/demo-doctors.cjs và một báo cáo Word chưa theo dõi. Các thay đổi đó được giữ lại.

Expo 58.1.1, React Native 0.88.1, React 19.3.0, Node thử 26.13.0, Zustand 5.1.0. Trước sửa ứng dụng dùng React Context và state cho phiên. Kho lưu phiên cũ vẫn là nguồn khôi phục. Máy chủ dùng scrypt, token băm, phiên tài khoản 30 ngày. Phiên dùng thử có mã thiết bị riêng. Máy chủ xác định bác sĩ từ doctor_accounts. Tài khoản tự đăng ký là bệnh nhân.

Bệnh nhân có tổng quan, danh mục, yêu thích, bộ lọc, gia đình, đặt/hủy lịch, danh sách theo trạng thái, đánh giá, thông báo, chat chữ/ảnh, sổ và quản lý ảnh/đơn. Bác sĩ có lịch theo ngày/trạng thái, xác nhận, đổi hoặc từ chối yêu cầu, ghi chú riêng, hoàn tất và xem kết quả, quản lý khung giờ, chat và sửa hồ sơ nghề nghiệp. Hai vai trò dùng chung đăng nhập và cỡ chữ. Không thấy giao diện quản trị hay thao tác bắt đầu khám riêng.

Danh mục, ảnh đại diện, đánh giá ban đầu và hồ sơ dùng thử là mẫu. API thực chạy trên loopback với SQLite bộ nhớ hoặc thư mục thử riêng. Đặt lịch, đóng/mở giờ, hồ sơ bác sĩ, kết quả, đánh giá, thông báo và tin nhắn trao đổi qua backend. Khi thử hoàn tất buổi khám, bài UI tạo sẵn một lịch đã xác nhận ngày hôm qua để kết quả không phụ thuộc giờ chạy. Các thao tác lưu và nhận đơn sau đó đi qua giao diện và API thực.

Schema lịch có UNIQUE(owner, request) và hai unique index có điều kiện cho lịch đang hiệu lực. Các bảng kết quả và đánh giá có khóa theo cuộc hẹn. Khởi động tạo bảng/index còn thiếu, thay index cũ và bổ sung cột ảnh chat khi cần. Sổ đọc được định dạng mảng cũ qua readVaultData. Ca chạy lần này dùng DB test mới, chưa thử nâng cấp từ mọi bản phát hành cũ.

**Phạm vi bảo mật.** Native mã hóa dữ liệu bằng AES-GCM, khóa thiết bị nằm trong SecureStore. Sinh trắc kiểm soát mở màn hình ở tầng ứng dụng. Web dẫn xuất khóa sổ từ PIN với PBKDF2, dùng IV mới khi lưu. Các mục phiên, gia đình và lịch ở IndexedDB web nằm ngoài phần sổ mã hóa. Ảnh trong sổ được lưu cùng nội dung nên sau khi lưu không phụ thuộc URI ảnh gốc. Khi lưu sổ, cả hai nền tảng so sánh phiên bản trước ghi để phát hiện xung đột. Cần mạng để nhận kết quả lần đầu và thực hiện thay đổi lịch. Thu hồi phiên từ xa được phát hiện khi ứng dụng liên lạc lại máy chủ.

## Các lỗi đã sửa

| Tái hiện | Nguyên nhân | Thay đổi và bằng chứng |
|---|---|---|
| Tìm “nguyen thanh tung” trên màn hình Bác sĩ | Danh mục loại mọi bác sĩ sau người đầu tiên cùng chuyên khoa trước khi tìm. Bộ chọn bác sĩ ở hồ sơ cũng dùng danh sách rút gọn đó. | Lọc toàn danh mục, hiển thị thêm từng 12 thẻ. Bộ chọn hồ sơ lấy đủ bác sĩ của chuyên khoa. Cùng thiết bị web và truy vấn, số kết quả từ 0 lên 1. |
| Máy chủ đã giữ giờ nhưng phản hồi đặt lịch bị mất | UI tải lại giờ ngay, xóa lựa chọn và vô hiệu hóa chính giờ đã giữ. Trang thành công dùng trạng thái dựng từ biểu mẫu. | Giữ nguyên dữ liệu và mã yêu cầu khi kết quả chưa rõ, cho thử lại hoặc xem lịch. Khóa lựa chọn đang gửi. Ghép phản hồi theo mã yêu cầu, hiển thị trạng thái máy chủ. Bài web chủ động ngắt phản hồi sau 201. |
| Bệnh nhân mở sổ khi một kết quả chưa tải được | Bộ nhớ lần tải trước ngăn chạy lại khi danh sách không đổi, dù thông báo hứa tự đồng bộ. | Nút tải lại trong sổ. Đã thử làm thất bại lần tải đầu, bấm lại, đọc cả kết quả và đơn. Xóa tham chiếu phiên sổ khi khóa. |
| Lỗi mở kho lần đầu khiến nút mở sổ bị khóa | Promise mở DB bị giữ ở trạng thái lỗi và trang khóa không có thao tác phục hồi. | Cho thử đọc lại, giải phóng promise mở DB thất bại trên web/native. Đã kiểm kiểu và build; chưa gây lỗi I/O native. |
| Đã lọc Đơn thuốc nhưng Thêm hồ sơ vẫn mở Bệnh án | Loại mặc định được gán cố định, sau lưu xóa cả bộ lọc. | Kế thừa loại và thành viên. Bộ lọc theo bản lưu sau khi ghi thành công. Đã tạo/sửa đơn trong bộ lọc và mở lại offline. |
| Xem lịch cho người thân trên máy chưa có thành viên đó | Thẻ lịch bỏ qua patientName từ máy chủ | Dùng tên ghi nhận lúc đặt khi không tìm thấy thành viên cục bộ. Đã kiểm mã và kiểu; chưa thử với hai điện thoại. |

![Tìm cùng bác sĩ trước khi sửa](evidence/directory-before.png)
![Tìm cùng bác sĩ sau khi sửa](evidence/directory-after.png)

## Chuyển trạng thái

| Hiện tại | Hành động | Vai trò | Điều kiện | Sau |
|---|---|---|---|---|
| Giờ mở | Gửi đặt | Bệnh nhân | Giờ tương lai, người khám và bác sĩ còn trống | pending, giữ chỗ |
| pending | Đổi giờ | Bác sĩ phụ trách | Lịch cũ còn hiệu lực, khớp ngày/giờ đã đọc, đích trống | pending ở giờ mới, trả giờ cũ, thông báo |
| pending | Xác nhận | Bác sĩ phụ trách | Chưa qua giờ và lịch còn khớp | confirmed |
| pending | Từ chối | Bác sĩ phụ trách | Còn hiệu lực, lịch cũ khớp | declined, trả giờ |
| pending/confirmed | Hủy | Bệnh nhân sở hữu | Tương lai, chưa có kết quả | cancelled, trả giờ |
| confirmed | Lưu kết quả và đơn tùy chọn | Bác sĩ phụ trách | Đã tới ngày khám, có nội dung kết quả | completed qua view clinic_visits, sinh một thông báo |
| completed | Đánh giá | Bệnh nhân sở hữu | Một đánh giá mỗi lần khám | completed |
| pending/confirmed | Qua giờ | Đồng hồ | UTC+7 | Giữ trạng thái lưu, giao diện đổi nhãn theo thời gian |

## Số thao tác

Ước lượng từ đường đi giao diện, đối chiếu các đường đã chạy trong ma trận. Tính cả màn hình đầu và hộp thoại, mỗi lần chọn/điều hướng/xác nhận là một lần bấm. Không đếm ký tự, thao tác cuộn hoặc bước của hệ điều hành.

| Điểm đầu → mục tiêu | Màn hình trước/sau | Bấm trước/sau | Trường nhập | Khác biệt |
|---|---|---|---|---|
| Trang chủ → tìm đúng Nguyễn Thanh Tùng bằng tên | 2/2 | 1/1 để tới danh mục | 1 | Trước không có kết quả; sau có thể đặt ngay từ thẻ. |
| Danh mục → gửi lịch cho người thân ngày mai | 3/3 | 5/5 | 0 bắt buộc, 1 ghi chú tùy chọn | Chọn bác sĩ, người, ngày, giờ, gửi; vẫn đối chiếu thông tin trước khi gửi. |
| Sau mất phản hồi đã commit → biết kết quả cùng yêu cầu | Trước không có đường gửi lại giờ đã giữ; sau 2 trạng thái cùng hộp thoại | Sau 1 | 0 | Giữ nguyên người khám, ngày, giờ và ghi chú. |
| Danh sách lịch → hủy lịch | 2/2 | 3/3 | 0 | Mở lịch, hủy, xác nhận. |
| Chi tiết lịch chờ → bác sĩ đổi lịch | 1/1 (các trạng thái trong hộp thoại) | 4/4 nếu đổi cả ngày | 0 | Đổi lịch, ngày, giờ, lưu. Thất bại vẫn giữ lịch cũ. |
| Trang chủ → mở sổ đã có PIN | 3/3 | 2/2 | 1 PIN | Chọn sổ, nhập PIN, mở khóa. |
| Sổ đã lọc đơn của mẹ → lưu thêm đơn cùng người | 2/2 | 3/2 | 2 (tên và nội dung nếu không đính ảnh) | Bỏ lần chọn lại loại Đơn thuốc. Người khám được điền sẵn. |
| Trang chủ → lưu ảnh xét nghiệm trên điện thoại | 4 trạng thái ứng dụng/4 | 4/4 | 1 tên | Lối tắt, mở khóa, chụp, lưu. Ngày điền sẵn. Quyền, màn chụp và sinh trắc tính riêng, chưa đo trên thiết bị. |
| Danh sách bác sĩ → lưu kết quả và đơn cho lịch đủ điều kiện | 2/2 | 2/2 | 1 kết quả, 1 đơn tùy chọn | Mở lịch, điền, xác nhận hoàn tất. |

Đã kiểm web ở 390 × 844 và danh mục ở 320 × 650 với tùy chọn Chữ lớn. Danh mục nhỏ không tràn ngang. Các nút được bài UI truy cập bằng tên, trạng thái lịch có nhãn chữ. Chưa đo tương phản toàn bộ, chưa chạy trình đọc màn hình, bàn phím mềm, vùng an toàn và xoay trên máy thật. Chat, yêu thích, đánh giá và sửa hồ sơ bác sĩ là chức năng bổ sung. Các giới hạn và bước thực hiện tiếp được ghi trong [ma trận](MEDCARE_TEST_MATRIX.md) và [checklist demo](MEDCARE_DEMO_CHECKLIST.md).
