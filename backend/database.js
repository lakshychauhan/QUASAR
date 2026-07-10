const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const logger = require('./logger');

// Resolve database file path, defaulting to user's home directory to isolate it from application code updates
const defaultDbDir = path.join(os.homedir(), '.quasar');
if (!fs.existsSync(defaultDbDir) && process.env.NODE_ENV !== 'test') {
  try {
    fs.mkdirSync(defaultDbDir, { recursive: true });
  } catch (err) {
    logger.error(`[Database] Failed to create default directory ${defaultDbDir}: ${err.message}`);
  }
}

const dbPath = process.env.DB_PATH || (
  process.env.NODE_ENV === 'test' 
    ? path.join(__dirname, 'quasar.db') 
    : path.join(defaultDbDir, 'quasar.db')
);

// Set a higher busy timeout (10 seconds) to handle queuing under concurrent write spikes
const db = new Database(dbPath, { timeout: 10000 });

// Enable WAL mode, foreign keys, and performant sync settings for concurrency
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('temp_store = MEMORY');
db.pragma('foreign_keys = ON');


function initDatabase() {
  // Initialize schema
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      clerkId TEXT UNIQUE,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL COLLATE NOCASE,
      phone TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      refId TEXT UNIQUE NOT NULL,
      userId TEXT NOT NULL,
      name TEXT NOT NULL,
      collegeId TEXT NOT NULL,
      college TEXT NOT NULL,
      year INTEGER NOT NULL,
      email TEXT UNIQUE NOT NULL COLLATE NOCASE,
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

    CREATE TABLE IF NOT EXISTS admin_lockout (
      username TEXT PRIMARY KEY,
      failedAttempts INTEGER NOT NULL,
      lockedUntil INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_registrations_user_id ON registrations(userId);
    CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(userId);
    CREATE INDEX IF NOT EXISTS idx_payments_ref_id ON payments(refId);
    CREATE INDEX IF NOT EXISTS idx_registrations_status ON registrations(status);
    CREATE INDEX IF NOT EXISTS idx_contacts_status ON contacts(status);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
    CREATE INDEX IF NOT EXISTS idx_registrations_email ON registrations(email);

    CREATE TRIGGER IF NOT EXISTS trg_users_insert_email_lowercase
    AFTER INSERT ON users
    FOR EACH ROW
    WHEN NEW.email IS NOT NULL AND NEW.email != LOWER(NEW.email)
    BEGIN
      UPDATE users SET email = LOWER(NEW.email) WHERE id = NEW.id;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_users_update_email_lowercase
    AFTER UPDATE OF email ON users
    FOR EACH ROW
    WHEN NEW.email IS NOT NULL AND NEW.email != LOWER(NEW.email)
    BEGIN
      UPDATE users SET email = LOWER(NEW.email) WHERE id = NEW.id;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_registrations_insert_email_lowercase
    AFTER INSERT ON registrations
    FOR EACH ROW
    WHEN NEW.email IS NOT NULL AND NEW.email != LOWER(NEW.email)
    BEGIN
      UPDATE registrations SET email = LOWER(NEW.email) WHERE id = NEW.id;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_registrations_update_email_lowercase
    AFTER UPDATE OF email ON registrations
    FOR EACH ROW
    WHEN NEW.email IS NOT NULL AND NEW.email != LOWER(NEW.email)
    BEGIN
      UPDATE registrations SET email = LOWER(NEW.email) WHERE id = NEW.id;
    END;
  `);

  // Initialize schema migration tracking table
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      appliedAt TEXT NOT NULL
    );
  `);

  // Define structured database migrations
  const migrations = [
    {
      version: '20260601_add_clerk_id_to_users',
      run: () => {
        db.exec('ALTER TABLE users ADD COLUMN clerkId TEXT');
        db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_clerk_id ON users(clerkId)');
      }
    },
    {
      version: '20260602_add_provider_to_users',
      run: () => {
        db.exec("ALTER TABLE users ADD COLUMN provider TEXT NOT NULL DEFAULT 'clerk'");
      }
    }
  ];

  // Execute migrations sequentially in transactions
  migrations.forEach(m => {
    const alreadyApplied = db.prepare('SELECT 1 FROM schema_migrations WHERE version = ?').get(m.version);
    if (!alreadyApplied) {
      try {
        db.transaction(() => {
          m.run();
          db.prepare('INSERT INTO schema_migrations (version, appliedAt) VALUES (?, ?)').run(m.version, new Date().toISOString());
        })();
        logger.info(`[Database] Migration applied successfully: ${m.version}`);
      } catch (err) {
        // Handle backward compatibility for databases that already had these columns added prior to the migration system
        if (err.message.includes('duplicate column name') || err.message.includes('already exists')) {
          logger.warn(`[Database] Columns for migration "${m.version}" already existed in schema. Marking as applied.`);
          try {
            db.prepare('INSERT INTO schema_migrations (version, appliedAt) VALUES (?, ?)').run(m.version, new Date().toISOString());
          } catch (insertErr) {}
        } else {
          logger.error(`[Database] Migration failed: ${m.version} - ${err.message}`);
          throw err; // Stop server startup on genuine migration errors
        }
      }
    }
  });

  // Fix: If 'provider' column exists without a default value, backfill NULLs and recreate with default
  try {
    const cols = db.pragma('table_info(users)');
    const providerCol = cols.find(c => c.name === 'provider');
    if (providerCol) {
      db.prepare("UPDATE users SET provider = 'clerk' WHERE provider IS NULL").run();
    }
  } catch (e) { /* provider column doesn't exist yet */ }

  // Seed default admin
  const adminUsername = process.env.ADMIN_USERNAME || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD || 'change-me-in-env';
  const hashedPassword = bcrypt.hashSync(adminPassword, 10);

  db.prepare(`
    INSERT INTO admins (username, password, role) 
    VALUES (?, ?, ?)
    ON CONFLICT(username) DO NOTHING
  `).run(adminUsername, hashedPassword, 'superadmin');

  // Only update the database password if it doesn't match the current .env value (prevents stale passwords)
  const adminRow = db.prepare('SELECT password FROM admins WHERE username = ?').get(adminUsername);
  if (adminRow && !bcrypt.compareSync(adminPassword, adminRow.password)) {
    db.prepare('UPDATE admins SET password = ? WHERE username = ?').run(hashedPassword, adminUsername);
    logger.info(`[Database] Updated admin password to match current .env configuration`, { username: adminUsername });
  } else {
    logger.info(`[Database] Admin account is up-to-date`, { username: adminUsername });
  }
}

db.initDatabase = initDatabase;

module.exports = db;
