import {useEffect, useState} from 'react';
import {formatDateRange} from './dateUtils.js';

export default function Rooms({onBookRoom}) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/rooms')
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được danh sách phòng');
        return response.json();
      })
      .then((data) => {
        if (active) {
          setRooms(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <p className="status-text">Đang tải danh sách phòng...</p>;
  }

  if (error) {
    return <p className="error-text">{error}</p>;
  }

  if (rooms.length === 0) {
    return (
      <div className="empty-state">
        <p>Chưa có phòng họp nào.</p>
      </div>
    );
  }

  return (
    <section aria-label="Danh sách phòng họp">
      <p className="rooms-subtitle">Chọn phòng họp phù hợp và đặt lịch nhanh chóng</p>
      <div className="room-grid">
        {rooms.map((room) => {
          const activeMaintenances = room.activeMaintenances || [];
          return (
            <article key={room.id} className="room-card">
              <div className="room-card-info">
                <h2 className="room-name">{room.name}</h2>
                <p className="room-capacity">Sức chứa: {room.capacity} người</p>
                {activeMaintenances.length > 0 && (
                  <div className="room-maintenance-list">
                    {activeMaintenances.map((item) => (
                      <div key={item.id} className="room-maintenance-note">
                        <span className="maintenance-badge">Bảo trì</span>
                        <p className="room-maintenance-dates">
                          {formatDateRange(item.startDate, item.endDate)}
                        </p>
                        <p className="room-maintenance-reason">{item.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn-primary room-book-btn"
                onClick={() => onBookRoom(room.id)}
              >
                Đặt phòng này
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
