import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import BookingForm from './BookingForm.jsx';
import Maintenance from './Maintenance.jsx';
import MyBookings from './MyBookings.jsx';
import Rooms from './Rooms.jsx';
import './styles.css';

const TITLES = {
  rooms: 'Phòng họp',
  book: 'Đặt phòng họp',
  my: 'Lịch của tôi',
  maintenance: 'Bảo trì phòng họp',
};

function App() {
  const [screen, setScreen] = useState('rooms');
  const [selectedRoomId, setSelectedRoomId] = useState(null);

  const handleBookRoom = (roomId) => {
    setSelectedRoomId(roomId ?? null);
    setScreen('book');
  };

  return (
    <main className="app-container">
      <header className="app-header">
        <h1>{TITLES[screen]}</h1>
        <nav className="app-nav" aria-label="Điều hướng chính">
          <button
            type="button"
            className={screen === 'rooms' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setScreen('rooms')}
          >
            Phòng họp
          </button>
          <button
            type="button"
            className={screen === 'book' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setScreen('book')}
          >
            Đặt phòng
          </button>
          <button
            type="button"
            className={screen === 'my' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setScreen('my')}
          >
            Lịch của tôi
          </button>
          <button
            type="button"
            className={screen === 'maintenance' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => setScreen('maintenance')}
          >
            Bảo trì phòng
          </button>
        </nav>
      </header>
      {screen === 'rooms' && <Rooms onBookRoom={handleBookRoom} />}
      {screen === 'book' && <BookingForm initialRoomId={selectedRoomId} />}
      {screen === 'my' && <MyBookings onBookRoom={() => handleBookRoom()} />}
      {screen === 'maintenance' && <Maintenance />}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
