# Nhật ký giao việc

## 1. Lời giao đã dùng

| Lần | Lời giao (chép nguyên văn) | Agent trả về gì | Bạn kiểm thế nào |
|---|---|---|---|
| 1 | Yêu cầu S07 Bài 15 — Bảo trì phòng khi đã có lịch đặt trên `starter-booking-app`: hỏi đáp chốt 4 quy tắc (ngày đầu/cuối, lịch đã có, cách người đặt biết, hủy bảo trì), viết `docs/specs/room-maintenance.md` và plan, triển khai trên dữ liệu đã có sẵn vài lịch (không xóa dòng, dùng tiếp DB cũ, chặn ở máy chủ, không đăng nhập/phân quyền) và chứng minh bằng ít nhất 4 phép thử. | Agent mở phiên hỏi đáp 5 câu để chốt đầy đủ quy tắc nghiệp vụ và thư mục làm bài, sau đó viết `docs/specs/room-maintenance.md`, `docs/plans/room-maintenance.md` và phần hỏi đáp trong `answers.md`. | Duyệt 5 phương án trả lời trực tiếp qua bảng hỏi đáp, đọc lại spec và plan đảm bảo bám sát mọi ràng buộc nghiệp vụ và `AGENTS.md`. |
| 2 | Triển khai theo spec & plan đã chốt trên `starter-booking-app` có sẵn `server/data.db` cấu trúc cũ (5 lịch đặt), chạy đủ 4+ phép thử, đối chiếu DB và chụp bằng chứng `evidence/`. | Agent cài dependency, tạo sẵn `data.db` cấu trúc cũ với 5 lịch, viết migration không mất dữ liệu (`room_maintenances` + `ALTER TABLE bookings ADD COLUMN cancelled_by_maintenance_id`), cập nhật API (`server/index.js`) và giao diện 4 màn hình (`Rooms`, `BookingForm`, `MyBookings`, `Maintenance`), chạy `npm run build`, chạy đủ 5 phép thử, đối chiếu `npm run show:bookings` & `npm run show:maintenances`, chụp 6 ảnh `evidence/`. | Kiểm tra kết quả `npm run build`, đối chiếu toàn bộ 6 ảnh chụp trong `evidence/` và bảng dữ liệu DB trước/sau bảo trì & sau khi hủy bảo trì để chắc chắn không dòng nào bị xóa. |

## 2. Quyết định đã chốt

| Tình huống | Bạn chọn | Lý do |
|---|---|---|
| Ngày đầu và ngày cuối của đợt bảo trì | Tính cả hai đầu (`start_date <= date <= end_date`) | Phù hợp cách hiểu thực tế khi đặt khoảng ngày bảo trì; bảo trì 1 ngày thì ngày đầu bằng ngày cuối. |
| Lịch đã đặt trước đó nằm trong đợt bảo trì | Tự động hủy mềm (`cancelled_at` + `cancelled_by_maintenance_id`), không xóa dòng | Giải phóng khung giờ trong ngày đóng phòng, giữ đúng nguyên tắc không xóa dữ liệu trong `AGENTS.md` và vẫn truy vết được lịch nào bị ảnh hưởng bởi đợt bảo trì nào. |
| Cách người đặt biết phòng/lịch đang bảo trì | Hiển thị ở cả 3 màn hình (**Phòng họp**, **Đặt phòng**, **Lịch của tôi**) | Người đặt nhìn thấy cảnh báo dù truy cập từ màn hình nào; lịch đã hủy không nằm trong danh sách giữ chỗ nhưng vẫn hiện thẻ thông báo riêng trên **Lịch của tôi**. |
| Hủy đợt bảo trì | Hủy mềm (`room_maintenances.cancelled_at`, có hỏi xác nhận); mở lại phòng và tự động gỡ cảnh báo khỏi cả 3 màn hình | Không xóa lịch sử bảo trì; tránh tự kích hoạt lại lịch cũ gây trùng nếu người đặt đã chủ động chuyển sang phòng khác. |
| Thư mục triển khai | Làm trực tiếp trong `starter-booking-app` | Đúng theo phạm vi đề bài chọn và tiện đóng gói nộp trực tiếp. |

## 3. Một chỗ agent làm lệch, làm thiếu hoặc tự đoán

- Lệch gì: Khi chốt phương án tự động hủy mềm các lịch trùng đợt bảo trì, nếu `PATCH /api/bookings/:id/reschedule` chỉ lọc `WHERE id = ? AND cancelled_at IS NULL` theo kiểu mặc định thì khi người dùng thử **đổi giờ một lịch trong ngày bảo trì** (từ tab mở sẵn trước khi tạo bảo trì hoặc gọi trực tiếp API), máy chủ sẽ trả `404 Không tìm thấy` thay vì chặn với thông điệp bảo trì `409`.
- Phát hiện bằng cách nào: Rà soát chéo giữa quyết định A2 (tự động hủy mềm lịch trùng) với Phép thử bắt buộc số 2 (*"Đổi giờ một lịch trong ngày bảo trì — chặn ở máy chủ"*) ngay trước khi viết code.
- Đã xử lý và kiểm lại ra sao: Điều chỉnh thứ tự kiểm tra trong `PATCH /api/bookings/:id/reschedule` để tra cứu bản ghi lịch trước, kiểm tra `findActiveMaintenance` cho cả ngày hiện tại lẫn ngày đích (kể cả khi lịch vừa bị hủy mềm bởi chính đợt bảo trì đang hiệu lực đó) rồi mới trả `409` với thông báo bảo trì chi tiết. Đã kiểm thử lại cả trên giao diện đang mở sẵn (`evidence/01-proof2-reschedule-in-maintenance-blocked.png`) lẫn API (`id 4` ngày cuối và dời `id 5` vào `15/12`) — tất cả đều bị chặn `409` chính xác.
