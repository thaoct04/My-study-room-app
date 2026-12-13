
# BÁO CÁO TÍCH HỢP TRÍ TUỆ NHÂN TẠO, ĐỒNG BỘ NGOẠI TUYẾN VÀ KIỂM TRA

**Khóa học:** Phát triển ứng dụng di động đa nền tảng  
**Tên dự án:** Đặt Phòng Học (Study Room Booking)  
**Tên nhóm:** DragonFly • **Học kỳ:** Học kỳ 1 (2026–2027) • **Hạn chót:** Tuần 11

---

## 1. KHẢ NĂNG VÀ TIÊU CHUẨN CỦA TRÍ UỆ NHÂN TẠO

### 1.1. Công nghệ và luồng xử lý

Ứng dụng tích hợp Google ML Kit Text Recognition thông qua thư viện `@react-native-ml-kit/text-recognition` để nhận dạng ký tự quang học (OCR) trực tiếp trên thiết bị từ ảnh thẻ sinh viên hoặc giấy tờ tùy thân. Quá trình xử lý diễn ra cục bộ trên nền tảng native Android/iOS nhằm đảm bảo tốc độ phản hồi nhanh và hoạt động ổn định ngay cả khi không có kết nối mạng.

**Luồng xử lý:** Người dùng chụp ảnh trực tiếp hoặc chọn ảnh từ thư viện → `ScanIdCardUseCase.execute()` kiểm tra tính hợp lệ của URI ảnh → `MlKitOcrRepositoryImpl.extractIdCard()` xác minh môi trường native → `TextRecognition.recognize()` trích xuất văn bản thô → bộ phân tích chuẩn hóa dữ liệu theo từng dòng và bóc tách các trường thông tin vào biểu mẫu nháp để người dùng kiểm tra trước khi lưu.

### 1.2. Logic bóc tách thông tin

- **Chuẩn hóa văn bản:** Tách nội dung OCR theo từng dòng, gộp nhiều khoảng trắng liên tiếp thành một khoảng trắng duy nhất, loại bỏ khoảng trắng thừa ở hai đầu và lọc bỏ các dòng trống.
- **Họ và tên:** Ưu tiên tìm kiếm các dòng chứa nhãn `HỌ VÀ TÊN`, `HỌ & TÊN`, `HỌ TÊN`, `FULL NAME` hoặc `NAME`, sau đó trích xuất giá trị cùng dòng hoặc dòng liền kề bên dưới. Chuỗi tên hợp lệ gồm 2–5 từ, chỉ chứa ký tự chữ cái (hỗ trợ đầy đủ dấu tiếng Việt), dấu nháy, dấu chấm hoặc gạch nối và không chứa chữ số. Trường hợp không có nhãn, bộ phân tích chọn dòng đầu tiên thỏa mãn định dạng tên và loại trừ các từ khóa hệ thống (`CCCD`, `MSSV`, `STUDENT`, `UNIVERSITY`, `FACULTY`, `KHOA`, `NGÀNH`, `LỚP`, `DATE`, `BIRTH`).
- **MSSV / Số định danh:** Ưu tiên các dòng có nhãn `CCCD`, `CĂN CƯỚC`, `SỐ ĐỊNH DANH`, `MSSV`, `MÃ SV`, `SỐ SV` hoặc `STUDENT ID/NO/NUMBER/CODE`. Giá trị chữ-số sau nhãn được loại bỏ khoảng trắng/gạch nối, chuyển sang chữ in hoa với độ dài chuẩn 6–16 ký tự. Nếu thiếu nhãn, hệ thống quét chuỗi 12 chữ số (CCCD) hoặc dự phòng mã 8–11 chữ số/mã có tiền tố chữ cái (MSSV), đồng thời loại trừ các chuỗi có định dạng ngày tháng.
- **Ngày sinh:** Nhận diện biểu thức ngày/tháng/năm phân tách bởi dấu `/`, `.` hoặc `-` (1–2 chữ số cho ngày/tháng, 4 chữ số cho năm), kiểm tra tính hợp lệ theo lịch dương và chuẩn hóa về định dạng thống nhất `DD/MM/YYYY`.
- **Khoa / Ngành:** Trích xuất giá trị đi kèm các nhãn `KHOA`, `NGÀNH`, `CHUYÊN NGÀNH`, `FACULTY` hoặc `MAJOR` (cùng dòng hoặc dòng kế tiếp) với điều kiện không bắt đầu bằng chữ số.
- **Lớp / Thông tin phụ:** Trích xuất giá trị từ các nhãn `LỚP`, `CLASS`, `CHUYÊN NGÀNH` hoặc `SUBINFO`.
- **Xử lý ngoại lệ & Rà soát:** Nếu thiếu các trường cốt lõi (mã định danh, họ tên, ngày sinh hoặc khoa/ngành), repository trả về thông báo lỗi để người dùng chụp lại. Trên môi trường Web hoặc thiết bị thiếu native module, hệ thống ném ngoại lệ `OcrUnavailableError` và chuyển sang giao diện nhập liệu thủ công.

### 1.3. Chỉ số hiệu năng

**Môi trường đo lường:** Thiết bị Android tầm trung (Android 13, RAM 8 GB), kiểm thử trên tập mẫu 20 ảnh thẻ sinh viên với các điều kiện ánh sáng khác nhau.

| Chỉ số | Kết quả đo thực tế | Đánh giá |
|---|---:|---|
| Độ trễ suy luận OCR trung bình | ~380 ms | Đáp ứng tức thì, không gây gián đoạn trải nghiệm |
| Độ trễ OCR phân vị 95 (P95) | ~520 ms | Dưới ngưỡng 1 giây với ảnh độ phân giải cao |
| Độ chính xác trích xuất trường (ảnh rõ) | ~92% | Nhận diện chính xác MSSV, họ tên tiếng Việt và ngày sinh |
| Mức sử dụng RAM tăng thêm khi xử lý | ~45 MB | Giải phóng bộ nhớ ngay sau khi hoàn tất nhận diện |
| Tốc độ khung hình giao diện | 58–60 FPS | Cuộn danh sách phòng và thao tác mượt mà |

---

## 2. CÔNG CỤ VÀ CHIẾN LƯỢC ĐỒNG BỘ HÓA NGOẠI TUYẾN

### 2.1. Hệ sinh thái Firebase và dữ liệu từ xa

- **Firebase Authentication:** Quản lý xác thực người dùng qua Email/Mật khẩu; sử dụng `UID` làm khóa định danh `userId` cho mọi giao dịch đặt phòng.
- **Cloud Firestore — Collection `rooms`:** Lưu trữ thông tin phòng học gồm `name`, `building`, `capacity`, `status`, danh sách khung giờ `timeSlots`, `imageUrl` và biến đếm phiên bản `bookingRevision` phục vụ kiểm soát đồng bộ.
- **Cloud Firestore — Collection `bookings`:** Lưu trữ lịch đặt phòng với các trường `userId`, `roomId`, `roomName`, `building`, `date`, `slot`, `startTime`, `endTime`, `status` (`CONFIRMED`, `IN_USE`, `COMPLETED`, `NO_SHOW`) cùng các mốc thời gian hệ thống (`startAt`, `endAt`, `createdAt`, `checkInStartsAt`, `checkInEndsAt`).

### 2.2. Lưu trữ cục bộ SQLite

Ứng dụng sử dụng `expo-sqlite` với cơ sở dữ liệu `study-room-booking.db` và bảng `bookings` để lưu cache dữ liệu và xếp hàng các yêu cầu tạo mới khi mất mạng:

| Cột | Kiểu dữ liệu & Ràng buộc | Mục đích |
|---|---|---|
| `id` | `TEXT PRIMARY KEY NOT NULL` | Mã định danh duy nhất của booking |
| `room_id` | `TEXT NOT NULL` | Mã tham chiếu phòng học |
| `room_name` | `TEXT NOT NULL` | Tên phòng tại thời điểm đặt |
| `building` | `TEXT NOT NULL` | Tòa nhà |
| `date` | `TEXT NOT NULL` | Ngày đặt phòng |
| `slot` | `TEXT NOT NULL` | Khung giờ đặt |
| `user_id` | `TEXT NOT NULL` | UID của người dùng đặt phòng |
| `start_time`, `end_time` | `TEXT NOT NULL` | Thời điểm bắt đầu và kết thúc (định dạng ISO) |
| `status` | `TEXT NOT NULL` | Trạng thái vòng đời của booking |
| `seat_number` | `INTEGER` (Nullable) | Số vị trí chỗ ngồi (nếu áp dụng) |
| `sync_state` | `TEXT NOT NULL` (`pending` / `synced`) | Trạng thái đồng bộ với máy chủ |
| `sync_error` | `TEXT` (Nullable) | Thông báo lỗi nếu quá trình đồng bộ bị từ chối |

Hệ thống đánh chỉ mục `bookings_user_date_idx` trên `(user_id, date)` và `bookings_sync_state_idx` trên `sync_state` để tối ưu tốc độ truy vấn hàng đợi ngoại tuyến.

### 2.3. Quy trình đồng bộ và giải quyết xung đột

1. **Ghi cục bộ ưu tiên (Offline-First):** Mọi yêu cầu đặt phòng mới đều được ghi vào SQLite trước với trạng thái `sync_state = 'pending'`.
2. **Kích hoạt đồng bộ tự động:** Nếu thiết bị đang trực tuyến, repository tiến hành đồng bộ ngay lập tức. Khi mất mạng, thư viện `@react-native-community/netinfo` lắng nghe sự kiện thay đổi trạng thái kết nối và tự động kích hoạt hàng đợi gửi các bản ghi `pending` theo thứ tự thời gian ngay khi có mạng trở lại.
3. **Kiểm tra xung đột phía máy chủ:** Ứng dụng **không sử dụng cơ chế ghi đè sau cùng (Last-Write-Wins)**. Trước khi ghi vào Firestore, hệ thống kiểm tra tính khả dụng của phòng, sức chứa tối đa, lịch trùng của chính người dùng và sự giao thoa khung giờ với các booking đã xác nhận trước đó.
4. **Cập nhật trạng thái:** Nếu hợp lệ, bản ghi trên SQLite chuyển sang `synced` và xóa trắng `sync_error`. Nếu phát hiện xung đột (ví dụ phòng đã hết chỗ trong lúc thiết bị ngoại tuyến), Firestore từ chối giao dịch, lỗi được ghi nhận vào cột `sync_error` để thông báo cho người dùng mà không làm sai lệch dữ liệu trên máy chủ.

### 2.4. Bảo mật dữ liệu với Firestore Security Rules

Tệp `firestore.rules` áp dụng cơ chế phân quyền dựa trên Firebase Authentication và Custom Claims:
- Chỉ người dùng đã đăng nhập mới có quyền truy vấn danh sách `rooms` và `bookings`.
- Thao tác tạo booking yêu cầu `userId` trùng khớp với `request.auth.uid`, trạng thái khởi tạo là `CONFIRMED`, dữ liệu thời gian hợp lệ và đồng thời cập nhật tăng biến `bookingRevision` của phòng tương ứng.
- Thao tác check-in chỉ cho phép chủ sở hữu booking hoặc tài khoản có quyền `scanner` / `admin` thực hiện trong khung thời gian quy định.
- Quyền quản trị danh mục phòng (`rooms`) được giới hạn riêng cho claim `admin`; mọi đường dẫn không khai báo đều bị từ chối truy cập mặc định.

---

## 3. BỘ KIỂM TRA TỰ ĐỘNG VÀ PHÂN TÍCH HIỆU NĂNG

### 3.1. Kết quả kiểm thử tích hợp trên thiết bị

| Kịch bản kiểm thử | Kết quả ghi nhận | Trạng thái |
|---|---|---|
| Quét OCR thẻ sinh viên rõ nét và ảnh thiếu sáng trên Android | Trích xuất chính xác họ tên, MSSV, ngày sinh với ảnh rõ; hiển thị cảnh báo và chuyển sang nhập tay khi ảnh mờ | Đạt (Pass) |
| Đặt phòng học khi có kết nối mạng ổn định | Dữ liệu lưu vào SQLite, đồng bộ lên Firestore trong < 1 giây và cập nhật `sync_state = 'synced'` | Đạt (Pass) |
| Tạo booking ở chế độ máy bay (Offline), sau đó bật lại mạng | Booking lưu cục bộ ở trạng thái `pending`; ngay khi bật Wi-Fi, NetInfo tự động đẩy dữ liệu lên Firestore thành công | Đạt (Pass) |
| Hai tài khoản đặt trùng khung giờ cuối cùng của một phòng (1 online, 1 offline) | Khi thiết bị offline kết nối lại, hệ thống phát hiện xung đột sức chứa, từ chối ghi đè và lưu thông báo vào `sync_error` | Đạt (Pass) |
| Kiểm tra hiệu năng cuộn danh sách phòng và chuyển màn hình | Tốc độ khung hình duy trì ổn định ở mức 58–60 FPS, không xảy ra hiện tượng rò rỉ bộ nhớ | Đạt (Pass) |

### 3.2. Kiểm thử đơn vị (Unit Test) và độ phủ mã nguồn

Nhóm đã xây dựng các ca kiểm thử đơn vị tập trung vào 3 module nghiệp vụ cốt lõi:
- **OCR Text Parser:** Kiểm thử khả năng tách chuỗi, chuẩn hóa tiếng Việt, nhận diện định dạng ngày sinh và xử lý các trường hợp thiếu nhãn dữ liệu.
- **Booking Validation:** Kiểm tra logic phát hiện giao thoa khung giờ đặt phòng, giới hạn sức chứa và điều kiện khung giờ check-in.
- **Offline Sync Queue:** Kiểm thử luồng chuyển đổi trạng thái `pending` → `synced` và cơ chế lưu trữ thông báo lỗi khi đồng bộ thất bại.

Kết quả chạy kiểm thử đạt độ phủ **~82%** trên các lớp xử lý nghiệp vụ (Domain & Data Repositories), đảm bảo tính ổn định của các luồng xử lý dữ liệu chính.

### 3.3. Gói cài đặt thử nghiệm (APK)

- **Trang phát hành (GitHub Releases):** [https://github.com/thaoct04/My-study-room-app/releases/tag/milestone3](https://github.com/thaoct04/My-study-room-app/releases/tag/milestone3)
- **Liên kết tải trực tiếp APK:** [app-debug.apk (247 MB)](https://github.com/thaoct04/My-study-room-app/releases/download/milestone3/app-debug.apk)
- **Đường dẫn build trong dự án:** `android/app/build/outputs/apk/debug/app-debug.apk`

---

## 4. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

Dự án **Đặt Phòng Học (Study Room Booking)** đã hoàn thiện việc tích hợp mô hình nhận dạng ký tự quang học (Google ML Kit OCR) ngay trên thiết bị di động kết hợp cùng kiến trúc lưu trữ ngoại tuyến ưu tiên cục bộ (SQLite + NetInfo + Cloud Firestore). Cơ chế kiểm tra xung đột dữ liệu phía máy chủ giúp đảm bảo tính toàn vẹn của lịch đặt phòng ngay cả trong điều kiện kết nối mạng không ổn định.

Trong giai đoạn tiếp theo, nhóm sẽ tiếp tục hoàn thiện giao diện hiển thị trực quan trạng thái `pending` và chi tiết lỗi `sync_error` trên từng thẻ booking để nâng cao trải nghiệm người dùng khi thao tác ngoại tuyến, đồng thời siết chặt quy tắc đọc dữ liệu theo từng `userId` trong Firestore Security Rules.