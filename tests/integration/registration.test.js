/**
 * Integration tests for registration endpoints.
 * Covers: create, lookup, duplicate, auth checks.
 */
require('../setup');
const request = require('supertest');
const { getApp, resetDatabase, createTestUser, createTestRegistration } = require('../helpers');

let app;

beforeAll(() => {
  app = getApp();
});

beforeEach(() => {
  resetDatabase();
});

// ─────────────────────────────────────────────
//  POST /api/v1/register
// ─────────────────────────────────────────────
describe('POST /api/v1/register', () => {
  test('successful registration returns 200 with refId and correct fees', async () => {
    const { token, user } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/register')
      .set('Content-Type', 'application/json')
      .set('x-user-token', token)
      .send({
        name: 'Player One',
        collegeId: 'COL-001',
        college: 'Test College',
        year: '2nd Year',
        email: user.email,
        phone: '+91 9876543210',
        sports: ['Cricket', 'Football'],
        accommodation: 'yes'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.refId).toMatch(/^QSR-/);
    expect(res.body.fees).toEqual({
      sportFee: 1600,
      accomFee: 500,
      total: 2100
    });
    expect(res.body.message).toContain('Registration submitted');
  });

  test('3 sports + no accommodation calculates correctly', async () => {
    const { token, user } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/register')
      .set('Content-Type', 'application/json')
      .set('x-user-token', token)
      .send({
        name: 'Player Two',
        collegeId: 'COL-002',
        college: 'Another College',
        year: '1st Year',
        email: user.email,
        phone: '+91 1234567890',
        sports: ['Cricket', 'Football', 'Volleyball'],
        accommodation: 'no'
      });

    expect(res.status).toBe(200);
    expect(res.body.fees).toEqual({
      sportFee: 2400,
      accomFee: 0,
      total: 2400
    });
  });

  test('duplicate email registration returns 409', async () => {
    const { token, user } = await createTestUser();

    // First registration
    await request(app)
      .post('/api/v1/register')
      .set('Content-Type', 'application/json')
      .set('x-user-token', token)
      .send({
        name: 'Player One',
        collegeId: 'COL-001',
        college: 'Test College',
        year: '2nd Year',
        email: user.email,
        phone: '+91 9876543210',
        sports: ['Cricket'],
        accommodation: 'no'
      });

    // Duplicate
    const res = await request(app)
      .post('/api/v1/register')
      .set('Content-Type', 'application/json')
      .set('x-user-token', token)
      .send({
        name: 'Player One Again',
        collegeId: 'COL-001',
        college: 'Test College',
        year: '2nd Year',
        email: user.email,
        phone: '+91 9876543210',
        sports: ['Football'],
        accommodation: 'no'
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.errors[0]).toContain('already registered');
  });

  test('unauthenticated request returns 401', async () => {
    const res = await request(app)
      .post('/api/v1/register')
      .set('Content-Type', 'application/json')
      .send({
        name: 'Nobody',
        collegeId: 'COL-001',
        college: 'College',
        year: '1st Year',
        email: 'nobody@test.com',
        phone: '+91 9876543210',
        sports: ['Cricket'],
        accommodation: 'no'
      });

    expect(res.status).toBe(401);
  });

  test('invalid sports array returns 400', async () => {
    const { token } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/register')
      .set('Content-Type', 'application/json')
      .set('x-user-token', token)
      .send({
        name: 'Player',
        collegeId: 'COL-001',
        college: 'College',
        year: '1st Year',
        email: 'player@test.com',
        phone: '+91 9876543210',
        sports: ['InvalidSport'],
        accommodation: 'no'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  GET /api/v1/registration/:refId
// ─────────────────────────────────────────────
describe('GET /api/v1/registration/:refId', () => {
  test('returns registration details for valid refId', async () => {
    const { token, user } = await createTestUser();
    const { refId } = await createTestRegistration(token, { email: user.email });

    const res = await request(app)
      .get(`/api/v1/registration/${refId}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.registration.refId).toBe(refId);
    expect(res.body.registration.fees).toHaveProperty('sportFee');
    expect(res.body.registration.fees).toHaveProperty('accomFee');
    expect(res.body.registration.fees).toHaveProperty('total');
    expect(Array.isArray(res.body.registration.sports)).toBe(true);
  });

  test('non-existent refId returns 404', async () => {
    const res = await request(app).get('/api/v1/registration/QSR-NONEXIST');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  test('case-insensitive refId lookup', async () => {
    const { token, user } = await createTestUser();
    const { refId } = await createTestRegistration(token, { email: user.email });

    const res = await request(app)
      .get(`/api/v1/registration/${refId.toLowerCase()}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
