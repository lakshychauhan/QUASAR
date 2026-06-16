const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');
const logger = require('./logger');

const dbPath = path.join(__dirname, 'quasar.db');
const db = new Database(dbPath);

// Enable WAL mode and foreign keys for better reliability and performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    password TEXT,
    googleId TEXT,
    token TEXT UNIQUE,
    provider TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    resetToken TEXT,
    resetTokenExpires INTEGER
  );

  CREATE TABLE IF NOT EXISTS registrations (
    id TEXT PRIMARY KEY,
    refId TEXT UNIQUE NOT NULL,
    userId TEXT NOT NULL,
    name TEXT NOT NULL,
    collegeId TEXT NOT NULL,
    college TEXT NOT NULL,
    year INTEGER NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT NOT NULL,
    sports TEXT NOT NULL, -- JSON array of strings
    accommodation INTEGER NOT NULL, -- 0 or 1
    sportFee INTEGER NOT NULL,
    accomFee INTEGER NOT NULL,
    totalFee INTEGER NOT NULL,
    status TEXT NOT NULL,
    registeredAt TEXT NOT NULL,
    FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    paymentId TEXT UNIQUE NOT NULL,
    refId TEXT UNIQUE NOT NULL,
    userId TEXT NOT NULL,
    utr TEXT UNIQUE NOT NULL,
    amount REAL NOT NULL,
    mode TEXT NOT NULL,
    paymentDate TEXT NOT NULL,
    screenshotPath TEXT NOT NULL,
    status TEXT NOT NULL,
    submittedAt TEXT NOT NULL,
    verifiedAt TEXT,
    verifiedBy TEXT,
    FOREIGN KEY(refId) REFERENCES registrations(refId) ON DELETE CASCADE,
    FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    ticketId TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    queryType TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL,
    submittedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    token TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    role TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    expiresAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admins (
    username TEXT PRIMARY KEY,
    password TEXT NOT NULL,
    role TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_registrations_user_id ON registrations(userId);
  CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(userId);
  CREATE INDEX IF NOT EXISTS idx_payments_ref_id ON payments(refId);
  CREATE INDEX IF NOT EXISTS idx_registrations_status ON registrations(status);
`);

// Ensure reset columns exist for existing databases
try {
  db.exec('ALTER TABLE users ADD COLUMN resetToken TEXT');
} catch (e) {}
try {
  db.exec('ALTER TABLE users ADD COLUMN resetTokenExpires INTEGER');
} catch (e) {}

// Seed default admin
const adminUsername = process.env.ADMIN_USERNAME || 'admin';
const adminPassword = process.env.ADMIN_PASSWORD || 'change-me-in-env';
const hashedPassword = bcrypt.hashSync(adminPassword, 10);

db.prepare(`
  INSERT INTO admins (username, password, role) 
  VALUES (?, ?, ?)
  ON CONFLICT(username) DO UPDATE SET password = excluded.password
`).run(adminUsername, hashedPassword, 'superadmin');

logger.info(`[Database] Seeding/Updating admin: ${adminUsername}`, { username: adminUsername });

module.exports = db;
