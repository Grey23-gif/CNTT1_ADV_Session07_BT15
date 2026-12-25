# Kế hoạch triển khai: Bảo trì phòng họp khi đã có lịch đặt

## 1. Mục tiêu kỹ thuật
- Mở rộng `starter-booking-app` theo [docs/specs/room-maintenance.md](../specs/room-maintenance.md) mà **tương thích ngược 100%** với `server/data.db` đang tồn tại.
- Không xóa bất kỳ dòng nào trong `bookings` hoặc `room_maintenances`.
- Chặn đặt mới và đổi giờ vào ngày bảo trì ở máy chủ (tính cả ngày đầu và ngày cuối).

## 2. Các bước thực hiện

### Bước 1 — Khởi tạo & bảo toàn dữ liệu hiện có (Migration không mất dữ liệu)
- Trước khi sửa code, chạy bản gốc để có sẵn `server/data.db` chứa các lịch mẫu ban đầu và thêm vài lịch đặt thử nghiệm.
- Cập nhật `server/db.js`:
  - Giữ nguyên bảng `rooms`, `bookings` và không xóa dữ liệu đang có.
  - Thêm `CREATE TABLE IF NOT EXISTS room_maintenances (id, room_id, start_date, end_date, reason, created_at, cancelled_at)`.
  - Kiểm tra `PRAGMA table_info(bookings)`: nếu chưa có cột `cancelled_by_maintenance_id`, chạy `ALTER TABLE bookings ADD COLUMN cancelled_by_maintenance_id INTEGER`.
- Thêm tiện ích `server/show-maintenances.js` và script `show:maintenances` trong `package.json` để dễ kiểm tra bảng `room_maintenances` cùng `npm run show:bookings`.

### Bước 2 — Xử lý nghiệp vụ máy chủ (`server/index.js`)
- Viết hàm dùng chung:
  - `isValidIsoDate(value)` kiểm tra chuỗi `YYYY-MM-DD`.
  - `formatDateVi(isoDate)` định dạng `Thứ Hai, 14/12` cho lời báo lỗi tiếng Việt.
  - `findActiveMaintenance(roomId, date)` truy vấn đợt bảo trì đang hiệu lực (`cancelled_at IS NULL AND start_date <= ? AND end_date >= ?`).
- Bổ sung/cập nhật các endpoint:
  - `GET /api/rooms`: trả danh sách phòng kèm mảng `activeMaintenances` (`id`, `startDate`, `endDate`, `reason`).
  - `GET /api/maintenances`: trả danh sách đợt bảo trì đang hiệu lực kèm `roomName` và `affectedCount`.
  - `POST /api/maintenances`: kiểm tra đầu vào (`roomId`, `startDate`, `endDate >= startDate`, `reason.trim()`), kiểm tra chồng lấn bảo trì trên cùng phòng (`409`); trong transaction `BEGIN/COMMIT`, thêm đợt bảo trì và tự động hủy mềm toàn bộ lịch đang hiệu lực trong `[startDate, endDate]` (`cancelled_at`, `cancelled_by_maintenance_id`). Trả `201` kèm danh sách lịch bị ảnh hưởng.
  - `PATCH /api/maintenances/:id/cancel`: hủy mềm (`UPDATE room_maintenances SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL`).
  - `GET /api/maintenance-notices?owner=...`: trả các lịch bị hủy mềm bởi đợt bảo trì **đang hiệu lực** (`m.cancelled_at IS NULL`) để hiển thị cảnh báo trên **Lịch của tôi**; tự động rỗng khi đợt bảo trì bị hủy.
  - `POST /api/bookings`: kiểm tra `findActiveMaintenance(roomId, date)` trước khi kiểm trùng lịch; nếu trùng bảo trì trả `409` kèm thông tin đợt bảo trì.
  - `PATCH /api/bookings/:id/reschedule`: tra cứu lịch theo `id` (kể cả đã bị hủy mềm bởi bảo trì), kiểm tra `findActiveMaintenance(existing.room_id, existing.date)` và `findActiveMaintenance(existing.room_id, targetDate)` → trả `409` nếu rơi vào ngày bảo trì đang hiệu lực; chỉ đổi giờ khi hợp lệ.

### Bước 3 — Giao diện người dùng (`src/`)
- Tạo `src/dateUtils.js` dùng chung hàm `formatDate` và `formatDateRange`.
- Cập nhật `src/main.jsx`: thêm tab điều hướng **`Bảo trì phòng`** (không đăng nhập, không phân quyền).
- Tạo `src/Maintenance.jsx`:
  - Biểu mẫu tạo đợt bảo trì (Phòng, Từ ngày, Đến ngày, Lý do, nút chính `#b3121b` bo góc `8px`).
  - Danh sách đợt bảo trì đang hiệu lực trình bày bằng thẻ (không dùng bảng), hiển thị số lịch bị hủy mềm và nút **`Hủy bảo trì`** kèm xác nhận (`Chắc chắn hủy` / `Giữ lại`).
- Cập nhật `src/Rooms.jsx`: hiển thị cảnh báo đợt bảo trì ngay trên thẻ phòng.
- Cập nhật `src/BookingForm.jsx`: tải danh sách phòng kèm `activeMaintenances`, hiển thị cảnh báo khi chọn phòng + ngày rơi vào bảo trì, đồng thời hiển thị rõ lỗi `409` từ máy chủ nếu gửi yêu cầu đặt mới.
- Cập nhật `src/MyBookings.jsx`: tải thêm `/api/maintenance-notices?owner=Nam`, hiển thị khung thẻ cảnh báo nổi bật ở đầu trang cho các lịch bị hủy do bảo trì đang hiệu lực (kèm nút "Đặt phòng khác"), giữ danh sách lịch đang hiệu lực ở dưới.
- Cập nhật `src/styles.css`: thêm kiểu dáng thẻ cảnh báo bảo trì, nhãn trạng thái, giữ đúng nút chính `#b3121b` bo góc `8px` và sửa `form button:not(.btn-secondary)`.

### Bước 4 — Kiểm thử, đối chiếu dữ liệu và chụp bằng chứng (`evidence/`)
- Chạy `npm run build` đảm bảo build sạch.
- Kiểm tra trên chính tệp `server/data.db` đã khởi tạo từ bản gốc (không xóa file DB) để chứng minh dùng tiếp được dữ liệu cũ.
- Thực hiện đủ 4 phép thử bắt buộc + kiểm thử hủy bảo trì và kiểm tra ngày cuối:
  1. Đặt mới đúng ngày bảo trì đầu tiên (và ngày cuối).
  2. Đổi giờ một lịch trong ngày bảo trì (cả từ giao diện mở sẵn trước khi bảo trì lẫn API).
  3. Lịch đã có vẫn còn trong dữ liệu (`npm run show:bookings` & `npm run show:maintenances`).
  4. Tải lại trang (`reload`) kiểm tra dữ liệu và cảnh báo còn nguyên.
  5. Hủy đợt bảo trì → cảnh báo gỡ sạch và phòng đặt mới trở lại bình thường.
- Chụp ảnh màn hình lưu vào `evidence/`, hoàn thiện `answers.md` và `ai-log.md`.
