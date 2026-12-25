import {useEffect, useState} from 'react';
import {formatDateRange} from './dateUtils.js';

const empty = {roomId: '1', owner: 'Nam', title: '', date: '2026-12-16', startTime: '09:00', endTime: '10:00'};

export default function BookingForm({initialRoomId}) {
  const [rooms, setRooms] = useState([]);
  const [form, setForm] = useState({...empty, roomId: initialRoomId ? String(initialRoomId) : empty.roomId});
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    fetch('/api/rooms').then((response) => response.json()).then(setRooms);
  }, []);

  const field = (name) => ({
    value: form[name],
    onChange: (event) => {
      setForm({...form, [name]: event.target.value});
      setMessage('');
      setIsError(false);
    },
  });

  const selectedRoom = rooms.find((room) => String(room.id) === String(form.roomId));
  const matchingMaintenance = (selectedRoom?.activeMaintenances || []).find(
    (item) => form.date && item.startDate <= form.date && item.endDate >= form.date,
  );

  const submit = async (event) => {
    event.preventDefault();
    const response = await fetch('/api/bookings', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(form),
    });
    const result = await response.json().catch(() => ({}));
    setIsError(!response.ok);
    setMessage(response.ok ? 'Đã đặt phòng' : result.error || 'Không thể đặt phòng');
  };

  return (
    <form onSubmit={submit} noValidate>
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
      <label>
        Nội dung
        <input {...field('title')} placeholder="Nhập nội dung cuộc họp" />
      </label>
      <label>
        Ngày
        <input type="date" {...field('date')} />
      </label>

      {matchingMaintenance && (
        <div className="maintenance-alert-box" role="alert">
          <p className="maintenance-alert-title">
            Cảnh báo: {selectedRoom.name} đang bảo trì ({formatDateRange(matchingMaintenance.startDate, matchingMaintenance.endDate)})
          </p>
          <p className="maintenance-alert-text">
            Lý do: {matchingMaintenance.reason}. Máy chủ sẽ không nhận đặt mới trong thời gian này.
          </p>
        </div>
      )}

      <label>
        Từ
        <input type="time" {...field('startTime')} />
      </label>
      <label>
        Đến
        <input type="time" {...field('endTime')} />
      </label>
      <button type="submit" className="btn-primary">
        Đặt phòng
      </button>
      {message && <p className={isError ? 'form-error' : 'form-message'}>{message}</p>}
    </form>
  );
}
