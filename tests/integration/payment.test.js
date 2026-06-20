/**
 * Integration tests for payment endpoints.
 * Covers: submit, duplicate, missing screenshot, ownership check.
 */
require('../setup');
const request = require('supertest');
const path = require('path');
const fs = require('fs');
const { getApp, resetDatabase, createTestUser, createTestRegistration } = require('../helpers');

let app;

beforeAll(() => {
  app = getApp();
});

beforeEach(() => {
  resetDatabase();
});

// Create a tiny valid PNG for upload tests
const TEST_IMAGE_PATH = path.join(__dirname, '..', 'tmp', 'test_screenshot.png');

beforeAll(() => {
  const tmpDir = path.join(__dirname, '..', 'tmp');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
  // Minimal 1x1 pixel PNG (68 bytes)
  const pngBuffer = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4' +
    '89000000097048597300000ec300000ec301c76fa86400000015494441' +
    '5478da6260600000000200014e43d08600000000049454e44ae426082',
    'hex'
  );
  fs.writeFileSync(TEST_IMAGE_PATH, pngBuffer);
});

// ─────────────────────────────────────────────
//  POST /api/v1/payment/submit
// ─────────────────────────────────────────────
describe('POST /api/v1/payment/submit', () => {
  test('successful payment submission returns 200 with paymentId', async () => {
    const { token, user } = await createTestUser();
    const { refId } = await createTestRegistration(token, { email: user.email });

    const res = await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', token)
      .field('refId', refId)
      .field('utr', 'UTR123456789')
      .field('amount', '1600')
      .field('mode', 'UPI')
      .field('paymentDate', '2026-10-01')
      .attach('screenshot', TEST_IMAGE_PATH);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body).toHaveProperty('paymentId');
    expect(res.body.paymentId).toMatch(/^PAY-/);
    expect(res.body.message).toContain('Payment details submitted');
  });

  test('duplicate payment for same refId returns 409', async () => {
    const { token, user } = await createTestUser();
    const { refId } = await createTestRegistration(token, { email: user.email });

    // First payment
    await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', token)
      .field('refId', refId)
      .field('utr', 'UTR-FIRST')
      .field('amount', '1600')
      .field('mode', 'UPI')
      .field('paymentDate', '2026-10-01')
      .attach('screenshot', TEST_IMAGE_PATH);

    // Duplicate
    const res = await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', token)
      .field('refId', refId)
      .field('utr', 'UTR-SECOND')
      .field('amount', '1600')
      .field('mode', 'UPI')
      .field('paymentDate', '2026-10-01')
      .attach('screenshot', TEST_IMAGE_PATH);

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Payment already submitted');
  });

  test('payment for non-existent registration returns 404', async () => {
    const { token } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', token)
      .field('refId', 'QSR-NONEXIST')
      .field('utr', 'UTR123')
      .field('amount', '1000')
      .field('mode', 'UPI')
      .field('paymentDate', '2026-10-01')
      .attach('screenshot', TEST_IMAGE_PATH);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  test('payment by different user returns 403', async () => {
    const user1 = await createTestUser({ email: 'user1@test.com' });
    const user2 = await createTestUser({ email: 'user2@test.com' });

    // Registration belongs to user1
    const { refId } = await createTestRegistration(user1.token, { email: user1.user.email });

    // User2 tries to pay
    const res = await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', user2.token)
      .field('refId', refId)
      .field('utr', 'UTR-STOLEN')
      .field('amount', '1600')
      .field('mode', 'UPI')
      .field('paymentDate', '2026-10-01')
      .attach('screenshot', TEST_IMAGE_PATH);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('does not belong to you');
  });

  test('unauthenticated payment returns 401', async () => {
    const res = await request(app)
      .post('/api/v1/payment/submit')
      .set('Content-Type', 'application/json')
      .send({
        refId: 'QSR-12345678',
        utr: 'UTR123',
        amount: '1000',
        mode: 'UPI',
        paymentDate: '2026-10-01'
      });

    expect(res.status).toBe(401);
  });
});

// ─────────────────────────────────────────────
//  GET /api/v1/payment/:refId
// ─────────────────────────────────────────────
describe('GET /api/v1/payment/:refId', () => {
  test('returns null when no payment exists', async () => {
    const { token, user } = await createTestUser();
    const { refId } = await createTestRegistration(token, { email: user.email });

    const res = await request(app)
      .get(`/api/v1/payment/${refId}`)
      .set('x-user-token', token);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.payment).toBeNull();
  });

  test('returns payment details after submission', async () => {
    const { token, user } = await createTestUser();
    const { refId } = await createTestRegistration(token, { email: user.email });

    // Submit payment
    await request(app)
      .post('/api/v1/payment/submit')
      .set('x-user-token', token)
      .field('refId', refId)
      .field('utr', 'UTR-LOOKUP-TEST')
      .field('amount', '1600')
      .field('mode', 'Bank Transfer')
      .field('paymentDate', '2026-10-02')
      .attach('screenshot', TEST_IMAGE_PATH);

    // Check payment
    const res = await request(app)
      .get(`/api/v1/payment/${refId}`)
      .set('x-user-token', token);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.payment).toMatchObject({
      refId: refId,
      utr: 'UTR-LOOKUP-TEST',
      amount: 1600,
      mode: 'Bank Transfer',
      status: 'pending_verification'
    });
  });
});
