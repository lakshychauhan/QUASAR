/**
 * Test helper utilities — shared factories and app bootstrapper.
 * 
 * IMPORTANT: Always require this module AFTER tests/setup.js has been required,
 * to ensure environment variables are set before backend modules load.
 */
const request = require('supertest');

let _app = null;
let _db = null;

/**
 * Get or lazily-load the Express app (without starting a listener).
 * Caches the instance for the lifetime of the test process.
 */
function getApp() {
  if (!_app) {
    _app = require('../backend/server');
  }
  return _app;
}

/**
 * Get or lazily-load the database instance.
 */
function getDb() {
  if (!_db) {
    _db = require('../backend/database');
  }
  return _db;
}

/**
 * Clear all data tables to ensure test isolation.
 * Call this in beforeEach() hooks.
 */
function resetDatabase() {
  const db = getDb();
  db.exec('DELETE FROM payments');
  db.exec('DELETE FROM registrations');
  db.exec('DELETE FROM contacts');
  db.exec('DELETE FROM admin_sessions');
  db.exec('DELETE FROM admin_lockout');
  // Keep users but clear test data
  db.exec('DELETE FROM users');
}

/**
 * Create a test user via the signup API endpoint and return the token + user.
 * @param {object} overrides - Fields to override in the default user payload.
 * @returns {Promise<{token: string, user: object, response: object}>}
 */
async function createTestUser(overrides = {}) {
  const db = getDb();
  const clerkId = `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const user = {
    id: clerkId,
    clerkId: clerkId,
    name: overrides.name || 'Test User',
    email: overrides.email || `test_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`,
    phone: overrides.phone || '+91 9876543210',
    createdAt: new Date().toISOString()
  };

  db.prepare(`
    INSERT INTO users (id, clerkId, name, email, phone, createdAt)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(user.id, user.clerkId, user.name, user.email, user.phone, user.createdAt);

  return {
    token: user.clerkId,
    user: { id: user.id, clerkId: user.clerkId, name: user.name, email: user.email, phone: user.phone },
    response: { body: { success: true } },
    email: user.email
  };
}

/**
 * Log in as the seeded admin and return the session token.
 * @returns {Promise<{token: string}>}
 */
async function createTestAdmin() {
  const app = getApp();
  const res = await request(app)
    .post('/api/v1/admin/login')
    .set('Content-Type', 'application/json')
    .send({
      username: process.env.ADMIN_USERNAME || 'admin',
      password: process.env.ADMIN_PASSWORD || 'test-admin-pass'
    });

  return { token: res.body.token, response: res };
}

/**
 * Create a test registration via the API. Returns refId and fees.
 * @param {string} userToken - User auth token from createTestUser.
 * @param {object} overrides - Fields to override in the default registration payload.
 * @returns {Promise<{refId: string, fees: object, response: object}>}
 */
async function createTestRegistration(userToken, overrides = {}) {
  const app = getApp();
  const userEmail = overrides.email || `reg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`;
  const payload = {
    name: 'Test Player',
    collegeId: 'COL-001',
    college: 'Test College',
    year: '2nd Year',
    email: userEmail,
    phone: '+91 9876543210',
    sports: ['Cricket', 'Football'],
    accommodation: 'no',
    ...overrides
  };

  const res = await request(app)
    .post('/api/v1/register')
    .set('Content-Type', 'application/json')
    .set('x-user-token', userToken)
    .send(payload);

  return {
    refId: res.body.refId,
    fees: res.body.fees,
    response: res,
    email: userEmail
  };
}

module.exports = {
  getApp,
  getDb,
  resetDatabase,
  createTestUser,
  createTestAdmin,
  createTestRegistration
};
