import {db} from './db.js';

console.table(db.prepare('SELECT * FROM room_maintenances ORDER BY id').all());
