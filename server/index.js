import {createServer} from 'node:http';
import {db} from './db.js';

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const send = (response, status, body) => {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
};

const readJson = async (request) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return JSON.parse(raw);
};

const isValidIsoDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.toISOString().slice(0, 10) === value;
};

const formatDateVi = (isoDate) => {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = WEEKDAYS[date.getUTCDay()];
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${weekday}, ${dd}/${mm}`;
};

const formatRangeVi = (startDate, endDate) =>
  startDate === endDate ? formatDateVi(startDate) : `từ ${formatDateVi(startDate)} đến ${formatDateVi(endDate)}`;

const BOOKING_SELECT = `
  SELECT b.id, b.room_id AS roomId, r.name AS roomName, b.owner, b.title,
         b.date, b.start_time AS startTime, b.end_time AS endTime,
         b.cancelled_by_maintenance_id AS cancelledByMaintenanceId
  FROM bookings b
  JOIN rooms r ON r.id = b.room_id
`;

const MAINTENANCE_SELECT = `
  SELECT m.id, m.room_id AS roomId, r.name AS roomName,
         m.start_date AS startDate, m.end_date AS endDate,
         m.reason, m.created_at AS createdAt, m.cancelled_at AS cancelledAt
  FROM room_maintenances m
  JOIN rooms r ON r.id = m.room_id
`;

const findActiveMaintenance = (roomId, date) =>
  db
    .prepare(
      `${MAINTENANCE_SELECT}
       WHERE m.room_id = ? AND m.cancelled_at IS NULL AND m.start_date <= ? AND m.end_date >= ?
       ORDER BY m.start_date ASC
       LIMIT 1`,
    )
    .get(roomId, date, date);

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');

  if (request.method === 'GET' && url.pathname === '/api/rooms') {
    const rooms = db.prepare('SELECT * FROM rooms ORDER BY id ASC').all();
    const activeMaintenances = db
      .prepare(`${MAINTENANCE_SELECT} WHERE m.cancelled_at IS NULL ORDER BY m.start_date ASC, m.id ASC`)
      .all();
    const enriched = rooms.map((room) => ({
      ...room,
      activeMaintenances: activeMaintenances.filter((item) => item.roomId === room.id),
    }));
    return send(response, 200, enriched);
  }

  if (request.method === 'GET' && url.pathname === '/api/maintenances') {
    const rows = db
      .prepare(
        `SELECT m.id, m.room_id AS roomId, r.name AS roomName,
                m.start_date AS startDate, m.end_date AS endDate,
                m.reason, m.created_at AS createdAt,
                (SELECT COUNT(*) FROM bookings b WHERE b.cancelled_by_maintenance_id = m.id) AS affectedCount
         FROM room_maintenances m
         JOIN rooms r ON r.id = m.room_id
         WHERE m.cancelled_at IS NULL
         ORDER BY m.start_date ASC, m.id ASC`,
      )
      .all();
    return send(response, 200, rows);
  }

  if (request.method === 'POST' && url.pathname === '/api/maintenances') {
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin bảo trì chưa hợp lệ'});
    }
    const {roomId, startDate, endDate, reason} = body || {};
    const numericRoomId = Number(roomId);
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (!Number.isInteger(numericRoomId) || !isValidIsoDate(startDate) || !isValidIsoDate(endDate) || !cleanReason) {
      return send(response, 400, {error: 'Vui lòng nhập đầy đủ phòng, ngày bắt đầu, ngày kết thúc và lý do bảo trì'});
    }
    if (endDate < startDate) {
      return send(response, 400, {error: 'Ngày kết thúc bảo trì phải từ ngày bắt đầu trở đi'});
    }
    const room = db.prepare('SELECT id, name FROM rooms WHERE id = ?').get(numericRoomId);
    if (!room) {
      return send(response, 404, {error: 'Không tìm thấy phòng họp'});
    }
    const overlap = db
      .prepare(
        `SELECT id, start_date AS startDate, end_date AS endDate
         FROM room_maintenances
         WHERE room_id = ? AND cancelled_at IS NULL AND start_date <= ? AND end_date >= ?`,
      )
      .get(numericRoomId, endDate, startDate);
    if (overlap) {
      return send(response, 409, {
        error: `${room.name} đã có lịch bảo trì trùng khoảng ngày này (${formatRangeVi(overlap.startDate, overlap.endDate)})`,
      });
    }

    const nowIso = new Date().toISOString();
    let maintenanceId;
    let affectedBookings = [];
    db.exec('BEGIN');
    try {
      const inserted = db
        .prepare(
          'INSERT INTO room_maintenances (room_id, start_date, end_date, reason, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(numericRoomId, startDate, endDate, cleanReason, nowIso);
      maintenanceId = Number(inserted.lastInsertRowid);

      affectedBookings = db
        .prepare(
          `${BOOKING_SELECT}
           WHERE b.room_id = ? AND b.cancelled_at IS NULL AND b.date >= ? AND b.date <= ?
           ORDER BY b.date ASC, b.start_time ASC`,
        )
        .all(numericRoomId, startDate, endDate);

      if (affectedBookings.length > 0) {
        db.prepare(
          `UPDATE bookings
           SET cancelled_at = ?, cancelled_by_maintenance_id = ?
           WHERE room_id = ? AND cancelled_at IS NULL AND date >= ? AND date <= ?`,
        ).run(nowIso, maintenanceId, numericRoomId, startDate, endDate);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const maintenance = db
      .prepare(
        `SELECT m.id, m.room_id AS roomId, r.name AS roomName,
                m.start_date AS startDate, m.end_date AS endDate,
                m.reason, m.created_at AS createdAt
         FROM room_maintenances m
         JOIN rooms r ON r.id = m.room_id
         WHERE m.id = ?`,
      )
      .get(maintenanceId);

    return send(response, 201, {
      ok: true,
      maintenance: {...maintenance, affectedCount: affectedBookings.length},
      affectedBookings,
      affectedCount: affectedBookings.length,
    });
  }

  const cancelMaintenanceMatch = url.pathname.match(/^\/api\/maintenances\/(\d+)\/cancel$/);
  if (request.method === 'PATCH' && cancelMaintenanceMatch) {
    const id = Number(cancelMaintenanceMatch[1]);
    const result = db
      .prepare('UPDATE room_maintenances SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
      .run(new Date().toISOString(), id);
    if (result.changes === 0) {
      return send(response, 404, {error: 'Không tìm thấy đợt bảo trì'});
    }
    return send(response, 200, {ok: true});
  }

  if (request.method === 'GET' && url.pathname === '/api/maintenance-notices') {
    const owner = url.searchParams.get('owner');
    const baseQuery = `
      SELECT b.id, b.room_id AS roomId, r.name AS roomName, b.owner, b.title,
             b.date, b.start_time AS startTime, b.end_time AS endTime,
             b.cancelled_at AS cancelledAt,
             m.id AS maintenanceId, m.start_date AS maintenanceStartDate,
             m.end_date AS maintenanceEndDate, m.reason AS maintenanceReason
      FROM bookings b
      JOIN rooms r ON r.id = b.room_id
      JOIN room_maintenances m ON m.id = b.cancelled_by_maintenance_id
      WHERE m.cancelled_at IS NULL
    `;
    const rows = owner
      ? db.prepare(`${baseQuery} AND b.owner = ? ORDER BY b.date ASC, b.start_time ASC`).all(owner)
      : db.prepare(`${baseQuery} ORDER BY b.date ASC, b.start_time ASC`).all();
    return send(response, 200, rows);
  }

  if (request.method === 'GET' && url.pathname === '/api/bookings') {
    const owner = url.searchParams.get('owner');
    const baseQuery = `${BOOKING_SELECT} WHERE b.cancelled_at IS NULL`;
    const rows = owner
      ? db.prepare(`${baseQuery} AND b.owner = ? ORDER BY b.date ASC, b.start_time ASC`).all(owner)
      : db.prepare(`${baseQuery} ORDER BY b.date ASC, b.start_time ASC`).all();
    return send(response, 200, rows);
  }

  if (request.method === 'POST' && url.pathname === '/api/bookings') {
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {roomId, owner, title, date, startTime, endTime} = body || {};
    const numericRoomId = Number(roomId);
    const cleanOwner = typeof owner === 'string' ? owner.trim() : '';
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    if (!Number.isInteger(numericRoomId) || !cleanOwner || !cleanTitle || !isValidIsoDate(date) || !startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const maintenance = findActiveMaintenance(numericRoomId, date);
    if (maintenance) {
      return send(response, 409, {
        error: `${maintenance.roomName} đang bảo trì ${formatRangeVi(maintenance.startDate, maintenance.endDate)} (${maintenance.reason}), không thể đặt mới`,
        maintenance,
      });
    }
    const clash = db
      .prepare('SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND start_time < ? AND end_time > ?')
      .get(numericRoomId, date, endTime, startTime);
    if (clash) return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    db.prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)').run(
      numericRoomId, cleanOwner, cleanTitle, date, startTime, endTime,
    );
    return send(response, 201, {ok: true});
  }

  const cancelMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
  if (request.method === 'PATCH' && cancelMatch) {
    const id = Number(cancelMatch[1]);
    const result = db
      .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
      .run(new Date().toISOString(), id);
    if (result.changes === 0) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    return send(response, 200, {ok: true});
  }

  const rescheduleMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/reschedule$/);
  if (request.method === 'PATCH' && rescheduleMatch) {
    const id = Number(rescheduleMatch[1]);
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {date, startTime, endTime} = body || {};
    if (!startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    if (date !== undefined && !isValidIsoDate(date)) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const existing = db
      .prepare('SELECT id, room_id, owner, title, date, cancelled_at, cancelled_by_maintenance_id FROM bookings WHERE id = ?')
      .get(id);
    if (!existing) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    const targetDate = date || existing.date;
    const maintenanceOnCurrent = findActiveMaintenance(existing.room_id, existing.date);
    const maintenanceOnTarget = targetDate !== existing.date ? findActiveMaintenance(existing.room_id, targetDate) : null;
    const blockingMaintenance = maintenanceOnCurrent || maintenanceOnTarget;
    if (blockingMaintenance && (existing.cancelled_at === null || existing.cancelled_by_maintenance_id === blockingMaintenance.id)) {
      return send(response, 409, {
        error: `${blockingMaintenance.roomName} đang bảo trì ${formatRangeVi(blockingMaintenance.startDate, blockingMaintenance.endDate)} (${blockingMaintenance.reason}), không thể đổi giờ`,
        maintenance: blockingMaintenance,
      });
    }
    if (existing.cancelled_at !== null) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    const clash = db
      .prepare('SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND id != ? AND start_time < ? AND end_time > ?')
      .get(existing.room_id, targetDate, id, endTime, startTime);
    if (clash) {
      return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    }
    let newId;
    db.exec('BEGIN');
    try {
      const updated = db
        .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
        .run(new Date().toISOString(), id);
      if (updated.changes === 0) {
        db.exec('ROLLBACK');
        return send(response, 404, {error: 'Không tìm thấy'});
      }
      const inserted = db
        .prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)')
        .run(existing.room_id, existing.owner, existing.title, targetDate, startTime, endTime);
      newId = Number(inserted.lastInsertRowid);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const booking = db.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(newId);
    return send(response, 200, {ok: true, booking});
  }

  return send(response, 404, {error: 'Không tìm thấy'});
}).listen(5191, () => console.log('API: http://localhost:5191'));
