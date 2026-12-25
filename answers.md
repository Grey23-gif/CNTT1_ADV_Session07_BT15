# Bài 15: Bảo trì phòng họp khi đã có lịch đặt (`starter-booking-app`)

## 1. Hỏi đáp & chốt quy tắc nghiệp vụ

| STT | Câu hỏi cần chốt | Quyết định đã chốt | Lý do |
|---|---|---|---|
| 1 | Ngày đầu và ngày cuối của đợt bảo trì có tính không? | **Tính cả hai đầu (inclusive)**: từ `start_date` đến hết `end_date` (`start_date <= date <= end_date`) đều chặn đặt mới và đổi giờ. | Tự nhiên với cách hiểu thông thường ("bảo trì từ 14/12 đến 16/12" nghĩa là cả ngày 14, 15, 16 đều đóng phòng; bảo trì 1 ngày thì `start_date = end_date`). |
| 2 | Lịch đã đặt trước đó nằm trong đợt bảo trì xử lý thế nào? | **Tự động hủy mềm** (ghi `cancelled_at` và `cancelled_by_maintenance_id`, không xóa dòng) toàn bộ lịch đang hiệu lực của phòng đó trong khoảng ngày bảo trì. | Bảo đảm phòng không còn giữ lịch họp trong ngày đóng bảo trì, tuân thủ quy ước không xóa dòng của `AGENTS.md` và giữ đầy đủ vết dữ liệu trong DB. |
| 3 | Người đặt biết phòng/lịch đang bảo trì bằng cách nào? | **Hiển thị ở cả 3 màn hình**: (1) Thẻ phòng ở **Phòng họp**, (2) Cảnh báo và lỗi chặn ở **Đặt phòng**, (3) Khung thẻ cảnh báo nổi bật ở **Lịch của tôi** liệt kê rõ lịch của người đặt bị hủy do đợt bảo trì đang hiệu lực. | Người đặt nhìn thấy thông tin dù vào bất kỳ màn hình nào, không bị bất ngờ vì lịch biến mất. |
| 4 | Khi hủy đợt bảo trì thì xử lý thế nào? | **Hủy mềm đợt bảo trì** (ghi `cancelled_at` trong `room_maintenances`, có hỏi xác nhận); phòng lập tức mở đặt mới/đổi giờ trở lại và tự động gỡ cảnh báo khỏi các màn hình; lịch đã hủy mềm trước đó vẫn giữ nguyên dòng trong DB (không xóa, không tự kích hoạt lại tránh đặt chồng nếu người dùng đã đặt phòng khác). | Không mất dữ liệu lịch sử bảo trì hay lịch đặt, tránh tạo xung đột ngoài ý muốn sau khi hủy bảo trì. |

## 2. Tài liệu Spec và Plan
- Spec: [`docs/specs/room-maintenance.md`](docs/specs/room-maintenance.md)
- Plan: [`docs/plans/room-maintenance.md`](docs/plans/room-maintenance.md)

## 3. Bảng chứng minh (4 phép thử bắt buộc + phép thử bổ sung)

> Kiểm thử trực tiếp trên tệp `server/data.db` đã khởi tạo từ phiên bản gốc với 5 lịch đặt có sẵn (`id 1..5`, trong đó Phòng Sen có sẵn lịch ở ngày `14/12`, `16/12`, `17/12`), **không xóa `data.db`** khi nâng cấp để chứng minh tương thích ngược và không mất dữ liệu. Đợt bảo trì thử nghiệm: **Phòng Sen**, từ `2026-12-14` đến hết `2026-12-16` (`Sửa máy chiếu và điều hòa`).

| Phép thử | Trước (khi chưa có tính năng bảo trì / trước đợt bảo trì) | Sau (khi áp dụng bảo trì 14/12–16/12 cho Phòng Sen) | Đạt? |
|---|---|---|---|
| **Đặt mới đúng ngày bảo trì đầu tiên** (`Phòng Sen`, `2026-12-14`) | Máy chủ không biết phòng bảo trì nên cho đặt bình thường (nếu không trùng giờ) | Giao diện hiện hộp cảnh báo ngay trên biểu mẫu **Đặt phòng**; khi gửi, máy chủ chặn `HTTP 409`: `"Phòng Sen đang bảo trì từ Thứ Hai, 14/12 đến Thứ Tư, 16/12 (Sửa máy chiếu và điều hòa), không thể đặt mới"`. Kiểm thêm ngày cuối `2026-12-16` cũng bị chặn `409` (tính cả 2 đầu). | **Đạt** |
| **Đổi giờ một lịch trong ngày bảo trì** (`id 1` `14/12` & `id 4` `16/12`, và đổi ngày `id 5` vào `15/12`) | Máy chủ cho đổi giờ sang khung giờ trống bình thường | Thử bấm **Lưu giờ** trên thẻ `Họp nhóm tuần` (`14/12`) đang mở sẵn trước khi tạo bảo trì → máy chủ chặn `HTTP 409`: `"Phòng Sen đang bảo trì từ Thứ Hai, 14/12 đến Thứ Tư, 16/12 (Sửa máy chiếu và điều hòa), không thể đổi giờ"`. Gọi API đổi giờ `id 4` (`16/12`) hoặc dời `id 5` (`17/12`) vào `15/12` đều bị chặn `409`, không tạo dòng mới. | **Đạt** |
| **Lịch đã có vẫn còn trong dữ liệu** (`npm run show:bookings` trên `data.db` cũ) | `data.db` cấu trúc cũ có 5 dòng (`id 1..5`), chưa có bảng `room_maintenances` và cột `cancelled_by_maintenance_id` | Migration chạy mượt trên chính `data.db` cũ, giữ đủ 5/5 dòng (`id 1..5`), **không xóa dòng nào**: `id 1` (`14/12`) và `id 4` (`16/12`) được tự động hủy mềm (`cancelled_at` + `cancelled_by_maintenance_id = 1`); `id 2`, `id 3`, `id 5` (`17/12`) vẫn nguyên vẹn `cancelled_at = null`. | **Đạt** |
| **Tải lại trang** (`F5` / hard reload) | Không có thông tin bảo trì được lưu | Sau khi tải lại trang hoàn toàn: **Phòng họp** vẫn hiện thẻ cảnh báo bảo trì trên Phòng Sen; **Lịch của tôi** vẫn hiện 2 thẻ thông báo `"Đã hủy do phòng bảo trì"` ở đầu trang cùng 2 lịch không bị ảnh hưởng bên dưới; **Bảo trì phòng** vẫn giữ đợt bảo trì đang hiệu lực từ SQLite. | **Đạt** |
| **Hủy đợt bảo trì (bổ sung)** | Chưa có luồng hủy bảo trì | Hủy mềm có xác nhận (`Chắc chắn hủy`) → ghi `cancelled_at` trong `room_maintenances` (không xóa dòng), cảnh báo tự động biến mất trên cả 3 màn hình, và đặt mới Phòng Sen ngày `2026-12-14` thành công (`HTTP 201`, tạo dòng `id 6`). | **Đạt** |

## 4. Dữ liệu thực tế từ `npm run show:bookings` và `npm run show:maintenances`

### Sau khi tạo đợt bảo trì (5/5 lịch cũ vẫn còn nguyên trong DB)
```text
┌─────────┬────┬─────────┬───────┬────────────────────┬──────────────┬────────────┬──────────┬────────────────────────────┬─────────────────────────────┐
│ (index) │ id │ room_id │ owner │ title              │ date         │ start_time │ end_time │ cancelled_at               │ cancelled_by_maintenance_id │
├─────────┼────┼─────────┼───────┼────────────────────┼──────────────┼────────────┼──────────┼────────────────────────────┼─────────────────────────────┤
│ 0       │ 1  │ 1       │ 'Nam' │ 'Họp nhóm tuần'    │ '2026-12-14' │ '09:00'    │ '10:00'  │ '2026-12-24T07:24:19.295Z' │ 1                           │
│ 1       │ 2  │ 3       │ 'Nam' │ 'Demo cho khách'   │ '2026-12-15' │ '14:00'    │ '15:30'  │ null                       │ null                        │
│ 2       │ 3  │ 2       │ 'Hà'  │ 'Phỏng vấn'        │ '2026-12-14' │ '13:30'    │ '14:30'  │ null                       │ null                        │
│ 3       │ 4  │ 1       │ 'Nam' │ 'Họp kế hoạch quý' │ '2026-12-16' │ '10:00'    │ '11:30'  │ '2026-12-24T07:24:19.295Z' │ 1                           │
│ 4       │ 5  │ 1       │ 'Nam' │ 'Review thiết kế'  │ '2026-12-17' │ '09:00'    │ '10:00'  │ null                       │ null                        │
└─────────┴────┴─────────┴───────┴────────────────────┴──────────────┴────────────┴──────────┴────────────────────────────┴─────────────────────────────┘
```

### Sau khi hủy mềm đợt bảo trì và đặt mới lại ngày `2026-12-14`
```text
// npm run show:bookings
┌─────────┬────┬─────────┬───────┬───────────────────────────────┬──────────────┬────────────┬──────────┬────────────────────────────┬─────────────────────────────┐
│ (index) │ id │ room_id │ owner │ title                         │ date         │ start_time │ end_time │ cancelled_at               │ cancelled_by_maintenance_id │
├─────────┼────┼─────────┼───────┼───────────────────────────────┼──────────────┼────────────┼──────────┼────────────────────────────┼─────────────────────────────┤
│ 0       │ 1  │ 1       │ 'Nam' │ 'Họp nhóm tuần'               │ '2026-12-14' │ '09:00'    │ '10:00'  │ '2026-12-24T07:24:19.295Z' │ 1                           │
│ 1       │ 2  │ 3       │ 'Nam' │ 'Demo cho khách'              │ '2026-12-15' │ '14:00'    │ '15:30'  │ null                       │ null                        │
│ 2       │ 3  │ 2       │ 'Hà'  │ 'Phỏng vấn'                   │ '2026-12-14' │ '13:30'    │ '14:30'  │ null                       │ null                        │
│ 3       │ 4  │ 1       │ 'Nam' │ 'Họp kế hoạch quý'            │ '2026-12-16' │ '10:00'    │ '11:30'  │ '2026-12-24T07:24:19.295Z' │ 1                           │
│ 4       │ 5  │ 1       │ 'Nam' │ 'Review thiết kế'             │ '2026-12-17' │ '09:00'    │ '10:00'  │ null                       │ null                        │
│ 5       │ 6  │ 1       │ 'Nam' │ 'Đặt lại sau khi hủy bảo trì' │ '2026-12-14' │ '09:00'    │ '10:00'  │ null                       │ null                        │
└─────────┴────┴─────────┴───────┴───────────────────────────────┴──────────────┴────────────┴──────────┴────────────────────────────┴─────────────────────────────┘

// npm run show:maintenances
┌─────────┬────┬─────────┬──────────────┬──────────────┬─────────────────────────────┬────────────────────────────┬────────────────────────────┐
│ (index) │ id │ room_id │ start_date   │ end_date     │ reason                      │ created_at                 │ cancelled_at               │
├─────────┼────┼─────────┼──────────────┼──────────────┼─────────────────────────────┼────────────────────────────┼────────────────────────────┤
│ 0       │ 1  │ 1       │ '2026-12-14' │ '2026-12-16' │ 'Sửa máy chiếu và điều hòa' │ '2026-12-24T07:24:19.295Z' │ '2026-12-24T07:24:26.048Z' │
└─────────┴────┴─────────┴──────────────┴──────────────┴─────────────────────────────┴────────────────────────────┴────────────────────────────┘
```

## 5. Danh sách ảnh chụp bằng chứng (`evidence/`)
- `evidence/01-proof2-reschedule-in-maintenance-blocked.png` — Phép thử 2: Đổi giờ lịch trong ngày bảo trì (`14/12`) bị máy chủ chặn `409`.
- `evidence/02-proof1-book-first-day-blocked.png` — Phép thử 1: Đặt mới đúng ngày bảo trì đầu tiên (`14/12`) hiện cảnh báo và bị máy chủ chặn `409`.
- `evidence/03-proof4-rooms-after-reload.png` — Phép thử 4: Sau khi tải lại trang, màn hình **Phòng họp** giữ nguyên thẻ cảnh báo bảo trì trên Phòng Sen.
- `evidence/04-proof4-my-bookings-notices-after-reload.png` — Phép thử 4: Sau khi tải lại trang, màn hình **Lịch của tôi** giữ nguyên 2 thẻ thông báo lịch bị hủy do bảo trì (`14/12`, `16/12`) và 2 lịch không bị ảnh hưởng (`15/12`, `17/12`).
- `evidence/05-maintenance-tab-active.png` — Màn hình **Bảo trì phòng** hiển thị đợt bảo trì đang hiệu lực (dạng thẻ, không đăng nhập/phân quyền).
- `evidence/06-after-cancel-maintenance.png` — Sau khi hủy mềm đợt bảo trì (có xác nhận), phòng mở đặt lại bình thường.
