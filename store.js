/**
 * store.js
 * -----------------------------------------------------------------------
 * Lightweight JSON-file data store used for local development / demo.
 *
 * In production (see docs/Architecture_Report.docx) this module's
 * interface (get/getAll/insert/update/remove) would be backed by a
 * managed relational database such as AWS RDS (PostgreSQL, Multi-AZ)
 * instead of a flat file, with zero changes required to the routes/
 * controllers above it - they only ever talk to this module.
 *
 * Writes are queued through a simple in-process mutex so concurrent
 * requests cannot corrupt the file (a real DB gives you this via
 * transactions).
 * -----------------------------------------------------------------------
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const FILES = {
  users: path.join(DATA_DIR, 'users.json'),
  routes: path.join(DATA_DIR, 'routes.json'),
  tickets: path.join(DATA_DIR, 'tickets.json'),
  auditLog: path.join(DATA_DIR, 'audit_log.json'),
};

function ensureFile(file) {
  if (!fs.existsSync(file)) fs.writeFileSync(file, '[]', 'utf-8');
}
Object.values(FILES).forEach(ensureFile);

// Extremely simple write queue to serialize file writes per-table.
const queues = {};
function withLock(table, fn) {
  queues[table] = (queues[table] || Promise.resolve()).then(fn, fn);
  return queues[table];
}

function readTable(table) {
  ensureFile(FILES[table]);
  const raw = fs.readFileSync(FILES[table], 'utf-8');
  return raw ? JSON.parse(raw) : [];
}

function writeTable(table, data) {
  fs.writeFileSync(FILES[table], JSON.stringify(data, null, 2), 'utf-8');
}

const store = {
  getAll(table) {
    return readTable(table);
  },
  find(table, predicate) {
    return readTable(table).find(predicate) || null;
  },
  filter(table, predicate) {
    return readTable(table).filter(predicate);
  },
  insert(table, record) {
    return withLock(table, () => {
      const rows = readTable(table);
      rows.push(record);
      writeTable(table, rows);
      return record;
    });
  },
  update(table, predicate, updater) {
    return withLock(table, () => {
      const rows = readTable(table);
      const idx = rows.findIndex(predicate);
      if (idx === -1) return null;
      rows[idx] = { ...rows[idx], ...updater };
      writeTable(table, rows);
      return rows[idx];
    });
  },
  appendAudit(entry) {
    return withLock('auditLog', () => {
      const rows = readTable('auditLog');
      rows.push({ ts: new Date().toISOString(), ...entry });
      writeTable('auditLog', rows);
    });
  },
};

module.exports = { store, FILES };
