# Spec: Bảo trì phòng họp khi đã có lịch đặt

## 1. Vấn đề
Phòng họp thỉnh thoảng cần tạm ngưng để bảo trì trong một hoặc nhiều ngày. Trong khoảng thời gian đó có thể đã có người đặt lịch trước. Hệ thống cần quy tắc rõ ràng để chặn đặt/đổi lịch vào ngày bảo trì, xử lý minh bạch các lịch đã có mà **không xóa dữ liệu**, và thông báo rõ cho người đặt mà không cần đăng nhập hay phân quyền.

## 2. Phạm vi
- **Làm**:
  - Tạo đợt bảo trì cho một phòng theo khoảng ngày (`start_date` đến `end_date`) kèm lý do.
  - Hủy mềm đợt bảo trì (ghi `cancelled_at`, có hỏi xác nhận).
  - Chặn đặt mới và chặn đổi giờ vào ngày bảo trì ở máy chủ.
  - Tự động hủy mềm các lịch đang hiệu lực nằm trong đợt bảo trì khi tạo đợt bảo trì mới (không xóa dòng).
  - Hiển thị thông tin và cảnh báo bảo trì trên cả 3 màn hình: **Phòng họp**, **Đặt phòng**, **Lịch của tôi**.
  - Dùng tiếp được cơ sở dữ liệu `server/data.db` đang có sẵn mà không mất dữ liệu.
- **Không làm**:
  - Đăng nhập, tài khoản, hay phân quyền quản trị.
  - Bảo trì theo khung giờ trong ngày (đơn vị bảo trì là trọn ngày).
  - Tự động khôi phục lại các lịch đã hủy mềm khi hủy đợt bảo trì (tránh tự ý kích hoạt lại lịch sau khi người đặt đã chuyển sang phòng khác).

## 3. Quy tắc nghiệp vụ đã chốt qua hỏi đáp
1. **Ngày đầu và ngày cuối**: Tính cả hai đầu (**inclusive**). Mọi ngày `date` thỏa `start_date <= date <= end_date` đều là ngày bảo trì. Nếu bảo trì 1 ngày thì `start_date === end_date`.
2. **Lịch đã đặt trước đó nằm trong đợt bảo trì**:
   - Khi tạo đợt bảo trì, máy chủ **tự động hủy mềm** (ghi `cancelled_at` và liên kết `cancelled_by_maintenance_id`) toàn bộ lịch đang hiệu lực (`cancelled_at IS NULL`) của phòng đó trong khoảng `[start_date, end_date]` trong cùng một giao dịch (transaction).
   - **Không xóa bất kỳ dòng nào** trong bảng `bookings` hay `room_maintenances`.
   - Các lịch đã hủy mềm không còn nằm trong danh sách lịch đang hiệu lực và không giữ chỗ (đúng quy ước `AGENTS.md`).
3. **Chặn ở máy chủ**:
   - **Đặt mới (`POST /api/bookings`)**: Nếu `(roomId, date)` nằm trong bất kỳ đợt bảo trì nào đang hiệu lực (`cancelled_at IS NULL` và `start_date <= date <= end_date`), máy chủ từ chối với HTTP `409` và lời báo lỗi tiếng Việt nêu rõ phòng và khoảng ngày bảo trì.
   - **Đổi giờ (`PATCH /api/bookings/:id/reschedule`)**: Nếu lịch cần đổi đang ở ngày thuộc đợt bảo trì đang hiệu lực (kể cả khi trình duyệt mở thẻ cũ chưa tải lại sau khi lịch đã bị hủy mềm bởi đợt bảo trì đó), hoặc đổi sang ngày nằm trong đợt bảo trì đang hiệu lực, máy chủ từ chối với HTTP `409` và lời báo lỗi tiếng Việt.
4. **Người đặt biết phòng/lịch đang bảo trì bằng cách nào** (hiện ở cả 3 màn hình):
   - **Phòng họp**: Thẻ mỗi phòng liệt kê các đợt bảo trì đang hiệu lực (hiển thị dạng `Thứ Hai, 14/12 – Thứ Tư, 16/12` kèm lý do).
   - **Đặt phòng**: Khi chọn phòng và ngày rơi vào đợt bảo trì, hiển thị khung cảnh báo ngay trên biểu mẫu; nếu vẫn bấm "Đặt phòng", máy chủ từ chối `409` và hiện thông báo lỗi.
   - **Lịch của tôi**: Hiển thị khung thông báo nổi bật dạng thẻ ở đầu trang cho các lịch của người dùng bị hủy mềm do đợt bảo trì đang hiệu lực (nêu tên cuộc họp, phòng, ngày giờ cũ, khoảng ngày bảo trì và lý do).
5. **Hủy đợt bảo trì**:
   - Phải hỏi xác nhận trước khi hủy (`Chắc chắn hủy` / `Giữ lại`).
   - Thực hiện **hủy mềm** bằng cách ghi `cancelled_at` vào bảng `room_maintenances` (không xóa dòng).
   - Ngay sau khi hủy: phòng mở nhận đặt mới và đổi giờ trở lại; mọi cảnh báo trên **Phòng họp**, **Đặt phòng** và thông báo lịch bị ảnh hưởng trên **Lịch của tôi** tự động biến mất.
   - Các dòng lịch đã hủy mềm trước đó vẫn còn nguyên trong cơ sở dữ liệu (`cancelled_at` giữ nguyên để bảo toàn lịch sử).
6. **Ràng buộc hợp lệ khi tạo đợt bảo trì**:
   - Phải chọn phòng tồn tại, có `startDate`, `endDate` hợp lệ (`YYYY-MM-DD`), `endDate >= startDate`, và lý do không rỗng (sau `trim`).
   - Không cho tạo hai đợt bảo trì đang hiệu lực bị chồng lấn ngày trên cùng một phòng (`409`).
7. **Quy ước giao diện & dữ liệu (`AGENTS.md`)**:
   - Toàn bộ chữ giao diện và thông báo lỗi bằng tiếng Việt; tên file, biến, hàm bằng tiếng Anh.
   - Nút chính màu `#b3121b`, bo góc `8px`.
   - Ngày hiển thị dạng `Thứ Hai, 14/12`; API và cơ sở dữ liệu giữ `YYYY-MM-DD`.
   - Trình bày bằng thẻ (card), không dùng bảng HTML (`<table>`).

## 4. Tiêu chí nghiệm thu (4+ phép thử bắt buộc)
1. **Đặt mới đúng ngày bảo trì đầu tiên**: Tạo đợt bảo trì cho Phòng Sen từ `14/12` đến `16/12`; thử đặt mới Phòng Sen ngày `14/12` (và ngày cuối `16/12`) → máy chủ trả `409`, không tạo dòng mới trong `bookings`.
2. **Đổi giờ một lịch trong ngày bảo trì**: Thử đổi giờ lịch đã có ở Phòng Sen ngày `14/12` (cả từ giao diện mở sẵn trước bảo trì lẫn gọi trực tiếp `PATCH /api/bookings/:id/reschedule`) → máy chủ chặn `409`, không tạo dòng đổi giờ mới.
3. **Lịch đã có vẫn còn trong dữ liệu**: Khởi chạy trên `server/data.db` đã có sẵn các lịch đặt trước đó; sau khi tạo bảo trì, chạy `npm run show:bookings` → tất cả các dòng lịch cũ vẫn tồn tại đầy đủ, lịch trùng ngày bảo trì có `cancelled_at` và `cancelled_by_maintenance_id` (không dòng nào bị `DELETE`).
4. **Tải lại trang**: Tải lại trình duyệt (`reload`) sau khi tạo bảo trì → cảnh báo trên **Phòng họp**, **Đặt phòng**, **Lịch của tôi** và danh sách trong **Bảo trì phòng** vẫn giữ nguyên từ SQLite.
5. **Hủy đợt bảo trì (kiểm bổ sung)**: Hủy mềm đợt bảo trì → cảnh báo biến mất trên cả 3 màn hình, dòng bảo trì vẫn còn trong DB với `cancelled_at`, và Phòng Sen đặt mới lại được vào ngày `14/12`.
