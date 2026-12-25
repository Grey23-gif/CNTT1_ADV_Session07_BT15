import {useEffect, useState} from 'react';
import {formatDate, formatDateRange} from './dateUtils.js';

export default function Maintenance() {
  const [rooms, setRooms] = useState([]);
  const [maintenances, setMaintenances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    roomId: '1',
    startDate: '2026-12-14',
    endDate: '2026-12-16',
    reason: '',
  });
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [affectedList, setAffectedList] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingId, setConfirmingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  const loadData = async () => {
    try {
      const [roomsRes, maintRes] = await Promise.all([fetch('/api/rooms'), fetch('/api/maintenances')]);
      const [roomsData, maintData] = await Promise.all([roomsRes.json(), maintRes.json()]);
      setRooms(roomsData);
      setMaintenances(maintData);
    } catch {
      setIsError(true);
      setMessage('Không tải được dữ liệu bảo trì');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const field = (name) => ({
    value: form[name],
    onChange: (event) => {
      setForm({...form, [name]: event.target.value});
      setMessage('');
      setIsError(false);
    },
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    setIsError(false);
    setAffectedList([]);
    try {
      const response = await fetch('/api/maintenances', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify(form),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setIsError(true);
        setMessage(result.error || 'Không thể tạo lịch bảo trì');
        return;
      }
      setMaintenances((prev) =>
        [...prev, result.maintenance].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id - b.id),
      );
      setAffectedList(result.affectedBookings || []);
      setForm((prev) => ({...prev, reason: ''}));
      const count = result.affectedCount || 0;
      setMessage(
        count > 0
          ? `Đã tạo đợt bảo trì cho ${result.maintenance.roomName} (${formatDateRange(result.maintenance.startDate, result.maintenance.endDate)}). Đã tự động hủy mềm ${count} lịch đặt bị trùng.`
          : `Đã tạo đợt bảo trì cho ${result.maintenance.roomName} (${formatDateRange(result.maintenance.startDate, result.maintenance.endDate)}). Không có lịch đặt nào bị trùng.`,
      );
    } catch {
      setIsError(true);
      setMessage('Không thể kết nối máy chủ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelMaintenance = async (id) => {
    setCancellingId(id);
    setMessage('');
    setIsError(false);
    try {
      const response = await fetch(`/api/maintenances/${id}/cancel`, {method: 'PATCH'});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Không thể hủy đợt bảo trì');
      }
      setMaintenances((prev) => prev.filter((item) => item.id !== id));
      setConfirmingId(null);
      setAffectedList([]);
      setMessage('Đã hủy đợt bảo trì. Phòng đã mở nhận đặt mới và đổi giờ trở lại.');
    } catch (err) {
      setIsError(true);
      setMessage(err.message);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="maintenance-page">
      <form onSubmit={handleSubmit} noValidate>
        <h2 className="section-title">Tạo đợt bảo trì mới</h2>
        <p className="rooms-subtitle">
          Ngày bắt đầu và ngày kết thúc đều được tính là ngày bảo trì. Các lịch đặt trùng ngày sẽ được tự động hủy mềm (không xóa dữ liệu).
        </p>
        <label>
          Phòng
          <select {...field('roomId')}>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </label>
        <div className="form-row">
          <label>
            Từ ngày
            <input type="date" {...field('startDate')} />
          </label>
          <label>
            Đến hết ngày
            <input type="date" {...field('endDate')} />
          </label>
        </div>
        <label>
          Lý do bảo trì
          <input {...field('reason')} placeholder="Ví dụ: Sửa máy chiếu và điều hòa" />
        </label>
        <button type="submit" className="btn-primary" disabled={submitting}>
          Tạo lịch bảo trì
        </button>

        {message && <p className={isError ? 'form-error' : 'form-message'}>{message}</p>}

        {affectedList.length > 0 && (
          <div className="maintenance-alert-box">
            <p className="maintenance-alert-title">Các lịch đã được tự động hủy mềm:</p>
            <ul className="maintenance-alert-list">
              {affectedList.map((booking) => (
                <li key={booking.id}>
                  <strong>{booking.title}</strong> ({booking.owner}) · {formatDate(booking.date)} · {booking.startTime}–{booking.endTime}
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>

      <div className="maintenance-section">
        <h2 className="section-title">Đợt bảo trì đang hiệu lực</h2>
        {loading ? (
          <p className="status-text">Đang tải danh sách bảo trì...</p>
        ) : maintenances.length === 0 ? (
          <div className="empty-state">
            <p>Hiện chưa có phòng nào đang bảo trì.</p>
          </div>
        ) : (
          <div className="booking-list">
            {maintenances.map((item) => {
              const isConfirming = confirmingId === item.id;
              return (
                <article key={item.id} className="booking-card">
                  <div className="booking-card-main">
                    <div className="booking-info">
                      <h3 className="booking-title">{item.roomName}</h3>
                      <span className="maintenance-badge">Đang bảo trì</span>
                      <p className="booking-time">{formatDateRange(item.startDate, item.endDate)}</p>
                      <p className="booking-room">Lý do: {item.reason}</p>
                      <p className="booking-room">
                        Lịch đặt bị ảnh hưởng (đã hủy mềm): {item.affectedCount}
                      </p>
                    </div>
                    <div className="booking-actions">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            className="btn-primary"
                            disabled={cancellingId === item.id}
                            onClick={() => handleCancelMaintenance(item.id)}
                          >
                            Chắc chắn hủy
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={cancellingId === item.id}
                            onClick={() => setConfirmingId(null)}
                          >
                            Giữ lại
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setConfirmingId(item.id)}
                        >
                          Hủy bảo trì
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
