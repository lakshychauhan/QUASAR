/**
 * Test setup — configures the test environment.
 * Sets NODE_ENV and DB_PATH before any backend modules are loaded.
 */
const path = require('path');
const fs = require('fs');

// Ensure test environment
process.env.NODE_ENV = 'test';

// Use a temporary database in tests/tmp/
const tmpDir = path.join(__dirname, 'tmp');
if (!fs.existsSync(tmpDir)) {
  fs.mkdirSync(tmpDir, { recursive: true });
}

// Each test run gets a unique DB file to avoid cross-run contamination
const dbPath = path.join(tmpDir, `test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.db`);
process.env.DB_PATH = dbPath;

// Suppress SMTP in tests
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

// Mock Clerk environment keys for tests
process.env.CLERK_PUBLISHABLE_KEY = 'pk_test_bW9jay1jbGVyay1rZXktOTkuY2xlcmsuYWNjb3VudHMuZGV2JA==';
process.env.CLERK_SECRET_KEY = 'sk_test_mock_secret_key_for_local_testing_purposes';

// Set a known admin password for tests
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_PASSWORD = 'test-admin-pass';

// Disable backup scheduling
process.env.BACKUP_INTERVAL_MS = '0';

module.exports = { tmpDir, dbPath };
