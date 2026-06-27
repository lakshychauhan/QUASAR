/**
 * Integration tests for user authentication endpoints.
 * Covers: Clerk public configuration and Clerk-authenticated profile management.
 */
require('../setup');
const request = require('supertest');
const { getApp, getDb, resetDatabase } = require('../helpers');

let app;

beforeAll(() => {
  app = getApp();
});

beforeEach(() => {
  resetDatabase();
});

// ─────────────────────────────────────────────
//  GET /api/v1/auth/clerk-key
// ─────────────────────────────────────────────
describe('GET /api/v1/auth/clerk-key', () => {
  test('returns the clerk publishable key configured in env', async () => {
    const res = await request(app)
      .get('/api/v1/auth/clerk-key');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body).toHaveProperty('publishableKey');
  });
});

// ─────────────────────────────────────────────
//  GET /api/v1/auth/me
// ─────────────────────────────────────────────
describe('GET /api/v1/auth/me', () => {
  test('valid token returns user info', async () => {
    const mockToken = 'mock_clerk_user_id';
    
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('x-user-token', mockToken);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user).toHaveProperty('id');
    expect(res.body.user.clerkId).toBe(mockToken);
    expect(res.body.user).toHaveProperty('name');
    expect(res.body.user).toHaveProperty('email');
    expect(res.body).toHaveProperty('registrations');
    expect(res.body).toHaveProperty('payments');
  });

  test('no token returns 401', async () => {
    const res = await request(app).get('/api/v1/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('login');
  });
});

// ─────────────────────────────────────────────
//  PATCH /api/v1/user/profile
// ─────────────────────────────────────────────
describe('PATCH /api/v1/user/profile', () => {
  test('updates user name and phone', async () => {
    const mockToken = 'mock_profile_user';
    
    const res = await request(app)
      .patch('/api/v1/user/profile')
      .set('Content-Type', 'application/json')
      .set('x-user-token', mockToken)
      .send({ name: 'Updated Name', phone: '+91 1111111111' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user.name).toBe('Updated Name');
    expect(res.body.user.phone).toBe('+91 1111111111');
  });
});
