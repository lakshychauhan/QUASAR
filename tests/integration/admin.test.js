/**
 * Integration tests for admin endpoints.
 * Covers: admin login, admin-only routes, stats, payment verification,
 *         registration management (status update, delete).
 */
require('../setup');
const request = require('supertest');
const path = require('path');
const fs = require('fs');
const { getApp, getDb, resetDatabase, createTestUser, createTestAdmin, createTestRegistration } = require('../helpers');

let app;

// Create a tiny valid PNG for payment tests
const TEST_IMAGE_PATH = path.join(__dirname, '..', 'tmp', 'test_admin_screenshot.png');

beforeAll(() => {
  app = getApp();
  const tmpDir = path.join(__dirname, '..', 'tmp');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
  const pngBuffer = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4' +
    '89000000097048597300000ec300000ec301c76fa86400000015494441' +
    '5478da6260600000000200014e43d08600000000049454e44ae426082',
    'hex'
  );
  fs.writeFileSync(TEST_IMAGE_PATH, pngBuffer);
});

beforeEach(() => {
  resetDatabase();
});

// ─────────────────────────────────────────────
//  POST /api/v1/admin/login
// ─────────────────────────────────────────────
describe('POST /api/v1/admin/login', () => {
  test('correct credentials return 200 with token', async () => {
    const res = await request(app)
      .post('/api/v1/admin/login')
      .set('Content-Type', 'application/json')
      .send({ username: 'admin', password: 'test-admin-pass' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body).toHaveProperty('token');
    expect(res.body.role).toBe('superadmin');
  });

  test('wrong password returns 401', async () => {
    const res = await request(app)
      .post('/api/v1/admin/login')
      .set('Content-Type', 'application/json')
      .send({ username: 'admin', password: 'wrongpass' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Invalid credentials');
  });

  test('non-existent admin returns 401', async () => {
    const res = await request(app)
      .post('/api/v1/admin/login')
      .set('Content-Type', 'application/json')
      .send({ username: 'nobody', password: 'anypass' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  Admin-protected routes without token
// ─────────────────────────────────────────────
describe('Admin auth enforcement', () => {
  test('GET /api/v1/registrations without admin token returns 401', async () => {
    const res = await request(app).get('/api/v1/registrations');
    expect(res.status).toBe(401);
  });

  test('GET /api/v1/stats without admin token returns 401', async () => {
    const res = await request(app).get('/api/v1/stats');
    expect(res.status).toBe(401);
  });

  test('GET /api/v1/payments without admin token returns 401', async () => {
    const res = await request(app).get('/api/v1/payments');
    expect(res.status).toBe(401);
  });

  test('GET /api/v1/contacts without admin token returns 401', async () => {
    const res = await request(app).get('/api/v1/contacts');
    expect(res.status).toBe(401);
  });
});

// ─────────────────────────────────────────────
//  GET /api/v1/stats
// ─────────────────────────────────────────────
describe('GET /api/v1/stats', () => {
  test('returns all expected stat fields', async () => {
    const { token } = await createTestAdmin();

    const res = await request(app)
      .get('/api/v1/stats')
      .set('x-admin-token', token);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.stats).toHaveProperty('totalRegistrations');
    expect(res.body.stats).toHaveProperty('pendingPayment');
    expect(res.body.stats).toHaveProperty('paymentSubmitted');
    expect(res.body.stats).toHaveProperty('confirmed');
    expect(res.body.stats).toHaveProperty('withAccommodation');
    expect(res.body.stats).toHaveProperty('totalRevenue');
    expect(res.body.stats).toHaveProperty('sportBreakdown');
    expect(res.body.stats).toHaveProperty('openTickets');
    expect(res.body.stats).toHaveProperty('totalUsers');
    expect(res.body.stats).toHaveProperty('totalPayments');
    expect(res.body.stats).toHaveProperty('verifiedPayments');
    expect(res.body.stats).toHaveProperty('pendingVerification');
  });

  test('stats reflect actual data counts', async () => {
    // Create some data
    const { token: userToken, user } = await createTestUser();
    await createTestRegistration(userToken, { email: user.email });

    const { token: adminToken } = await createTestAdmin();
    const res = await request(app)
      .get('/api/v1/stats')
      .set('x-admin-token', adminToken);

    expect(res.body.stats.totalRegistrations).toBe(1);
    expect(res.body.stats.totalUsers).toBeGreaterThanOrEqual(1);
  });
});

// ─────────────────────────────────────────────
//  GET /api/v1/registrations (admin)
// ─────────────────────────────────────────────
describe('GET /api/v1/registrations', () => {
  test('returns all registrations for admin', async () => {
    const { token: userToken, user } = await createTestUser();
    await createTestRegistration(userToken, { email: user.email });

    const { token: adminToken } = await createTestAdmin();

    const res = await request(app)
      .get('/api/v1/registrations')
      .set('x-admin-token', adminToken);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.total).toBe(1);
    expect(res.body.registrations).toHaveLength(1);
    expect(res.body.registrations[0]).toHaveProperty('refId');
  });

  test('supports pagination', async () => {
    const { token: adminToken } = await createTestAdmin();

    const res = await request(app)
      .get('/api/v1/registrations?page=1&limit=10')
      .set('x-admin-token', adminToken);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('page', 1);
    expect(res.body).toHaveProperty('limit', 10);
  });
});

// ─────────────────────────────────────────────
//  PATCH /api/v1/registration/:refId/status (admin)
// ─────────────────────────────────────────────
describe('PATCH /api/v1/registration/:refId/status', () => {
  test('updates registration status', async () => {
    const { token: userToken, user } = await createTestUser();
    const { refId } = await createTestRegistration(userToken, { email: user.email });
    const { token: adminToken } = await createTestAdmin();

    const res = await request(app)
      .patch(`/api/v1/registration/${refId}/status`)
      .set('Content-Type', 'application/json')
      .set('x-admin-token', adminToken)
      .send({ status: 'confirmed' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.registration.status).toBe('confirmed');
  });

  test('non-existent refId returns 404', async () => {
    const { token: adminToken } = await createTestAdmin();

    const res = await request(app)
      .patch('/api/v1/registration/QSR-NONEXIST/status')
      .set('Content-Type', 'application/json')
      .set('x-admin-token', adminToken)
      .send({ status: 'confirmed' });

    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────
//  DELETE /api/v1/registration/:refId (admin)
// ─────────────────────────────────────────────
describe('DELETE /api/v1/registration/:refId', () => {
  test('deletes registration', async () => {
    const { token: userToken, user } = await createTestUser();
    const { refId } = await createTestRegistration(userToken, { email: user.email });
    const { token: adminToken } = await createTestAdmin();

    const res = await request(app)
      .delete(`/api/v1/registration/${refId}`)
      .set('Content-Type', 'application/json')
      .set('x-admin-token', adminToken);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain('deleted');

    // Verify it's gone
    const lookupRes = await request(app).get(`/api/v1/registration/${refId}`);
    expect(lookupRes.status).toBe(404);
  });

  test('non-existent refId returns 404', async () => {
    const { token: adminToken } = await createTestAdmin();

    const res = await request(app)
      .delete('/api/v1/registration/QSR-NONEXIST')
      .set('Content-Type', 'application/json')
      .set('x-admin-token', adminToken);

    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────
//  PATCH /api/v1/payment/:refId/verify (admin)
// ─────────────────────────────────────────────
describe('PATCH /api/v1/payment/:refId/verify', () => {
  test('verifying payment updates both payment and registration status', async () => {
    const { token: userToken, user } = await createTestUser();
    const { refId } = await createTestRegistration(userToken, { email: user.email });

    // Submit payment
    await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', userToken)
      .field('refId', refId)
      .field('utr', 'UTR-VERIFY-TEST')
      .field('amount', '1600')
      .field('mode', 'UPI')
      .field('paymentDate', '2026-10-01')
      .attach('screenshot', TEST_IMAGE_PATH);

    const { token: adminToken } = await createTestAdmin();

    // Verify payment
    const res = await request(app)
      .patch(`/api/v1/payment/${refId}/verify`)
      .set('Content-Type', 'application/json')
      .set('x-admin-token', adminToken)
      .send({ status: 'verified' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.payment.status).toBe('verified');
    expect(res.body.payment.verifiedBy).toBe('admin');

    // Check that registration status was also updated
    const regRes = await request(app).get(`/api/v1/registration/${refId}`);
    expect(regRes.body.registration.status).toBe('confirmed');
  });

  test('rejecting payment updates statuses', async () => {
    const { token: userToken, user } = await createTestUser();
    const { refId } = await createTestRegistration(userToken, { email: user.email });

    await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', userToken)
      .field('refId', refId)
      .field('utr', 'UTR-REJECT-TEST')
      .field('amount', '1600')
      .field('mode', 'UPI')
      .field('paymentDate', '2026-10-01')
      .attach('screenshot', TEST_IMAGE_PATH);

    const { token: adminToken } = await createTestAdmin();

    const res = await request(app)
      .patch(`/api/v1/payment/${refId}/verify`)
      .set('Content-Type', 'application/json')
      .set('x-admin-token', adminToken)
      .send({ status: 'rejected' });

    expect(res.status).toBe(200);
    expect(res.body.payment.status).toBe('rejected');

    // Check registration status
    const regRes = await request(app).get(`/api/v1/registration/${refId}`);
    expect(regRes.body.registration.status).toBe('payment_rejected');
  });

  test('invalid status value returns 400', async () => {
    const { token: userToken, user } = await createTestUser();
    const { refId } = await createTestRegistration(userToken, { email: user.email });

    await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', userToken)
      .field('refId', refId)
      .field('utr', 'UTR-BAD-STATUS')
      .field('amount', '1600')
      .field('mode', 'UPI')
      .field('paymentDate', '2026-10-01')
      .attach('screenshot', TEST_IMAGE_PATH);

    const { token: adminToken } = await createTestAdmin();

    const res = await request(app)
      .patch(`/api/v1/payment/${refId}/verify`)
      .set('Content-Type', 'application/json')
      .set('x-admin-token', adminToken)
      .send({ status: 'invalid_status' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  POST /api/v1/admin/logout
// ─────────────────────────────────────────────
describe('POST /api/v1/admin/logout', () => {
  test('logout invalidates the session token', async () => {
    const { token } = await createTestAdmin();

    // Logout
    const logoutRes = await request(app)
      .post('/api/v1/admin/logout')
      .set('Content-Type', 'application/json')
      .set('x-admin-token', token);

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);

    // Token should now be invalid
    const statsRes = await request(app)
      .get('/api/v1/stats')
      .set('x-admin-token', token);

    expect(statsRes.status).toBe(401);
  });
});
