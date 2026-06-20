/**
 * Integration tests for user authentication endpoints.
 * Covers: signup, login, session check, forgot/reset password.
 */
require('../setup');
const request = require('supertest');
const { getApp, getDb, resetDatabase, createTestUser } = require('../helpers');

let app;

beforeAll(() => {
  app = getApp();
});

beforeEach(() => {
  resetDatabase();
});

// ─────────────────────────────────────────────
//  POST /api/v1/auth/signup
// ─────────────────────────────────────────────
describe('POST /api/v1/auth/signup', () => {
  const validPayload = {
    name: 'Alice Smith',
    email: 'alice@example.com',
    phone: '+91 9876543210',
    password: 'secure123'
  };

  test('successful signup returns 200 with token and user', async () => {
    const res = await request(app)
      .post('/api/v1/auth/signup')
      .set('Content-Type', 'application/json')
      .send(validPayload);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body).toHaveProperty('token');
    expect(res.body.token).toMatch(/^[0-9a-f]{64}$/);
    expect(res.body.user).toMatchObject({
      name: 'Alice Smith',
      email: 'alice@example.com',
      provider: 'email'
    });
    expect(res.body.message).toContain('Account created');
  });

  test('duplicate email returns 409', async () => {
    // First signup
    await request(app)
      .post('/api/v1/auth/signup')
      .set('Content-Type', 'application/json')
      .send(validPayload);

    // Duplicate
    const res = await request(app)
      .post('/api/v1/auth/signup')
      .set('Content-Type', 'application/json')
      .send(validPayload);

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.errors[0]).toContain('already exists');
  });

  test('missing fields return 400 with validation errors', async () => {
    const res = await request(app)
      .post('/api/v1/auth/signup')
      .set('Content-Type', 'application/json')
      .send({ name: '', email: '', phone: '', password: '' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.errors)).toBe(true);
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  test('email is stored lowercase', async () => {
    const res = await request(app)
      .post('/api/v1/auth/signup')
      .set('Content-Type', 'application/json')
      .send({ ...validPayload, email: 'ALICE@EXAMPLE.COM' });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('alice@example.com');
  });
});

// ─────────────────────────────────────────────
//  POST /api/v1/auth/login
// ─────────────────────────────────────────────
describe('POST /api/v1/auth/login', () => {
  test('successful login returns 200 with token', async () => {
    const { email, password } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email, password });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body).toHaveProperty('token');
    expect(res.body.message).toContain('Login successful');
  });

  test('wrong password returns 401', async () => {
    const { email } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email, password: 'wrongpassword' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Invalid email or password');
  });

  test('non-existent email returns 401', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'nobody@example.com', password: 'anypass' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  GET /api/v1/auth/me
// ─────────────────────────────────────────────
describe('GET /api/v1/auth/me', () => {
  test('valid token returns user info', async () => {
    const { token } = await createTestUser();

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('x-user-token', token);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user).toHaveProperty('id');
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

  test('invalid token returns 401', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('x-user-token', 'totally-invalid-token');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  PATCH /api/v1/user/profile
// ─────────────────────────────────────────────
describe('PATCH /api/v1/user/profile', () => {
  test('updates user name and phone', async () => {
    const { token } = await createTestUser();

    const res = await request(app)
      .patch('/api/v1/user/profile')
      .set('Content-Type', 'application/json')
      .set('x-user-token', token)
      .send({ name: 'Updated Name', phone: '+91 1111111111' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user.name).toBe('Updated Name');
    expect(res.body.user.phone).toBe('+91 1111111111');
  });
});

// ─────────────────────────────────────────────
//  POST /api/v1/auth/forgot-password
// ─────────────────────────────────────────────
describe('POST /api/v1/auth/forgot-password', () => {
  test('returns success for existing email (no enumeration)', async () => {
    const { email } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set('Content-Type', 'application/json')
      .send({ email });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('returns success for non-existent email (no enumeration)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set('Content-Type', 'application/json')
      .send({ email: 'nonexistent@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

// ─────────────────────────────────────────────
//  POST /api/v1/auth/reset-password
// ─────────────────────────────────────────────
describe('POST /api/v1/auth/reset-password', () => {
  test('valid OTP resets password', async () => {
    const { email } = await createTestUser();
    const db = getDb();

    // Manually insert an OTP for the user
    const otp = '999888';
    const expiresAt = Date.now() + 15 * 60 * 1000;
    db.prepare('UPDATE users SET resetToken = ?, resetTokenExpires = ? WHERE LOWER(email) = LOWER(?)').run(otp, expiresAt, email);

    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('Content-Type', 'application/json')
      .send({ email, otp, password: 'newpassword123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain('Password updated');

    // Verify new password works
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email, password: 'newpassword123' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
  });

  test('wrong OTP returns 400', async () => {
    const { email } = await createTestUser();
    const db = getDb();

    db.prepare('UPDATE users SET resetToken = ?, resetTokenExpires = ? WHERE LOWER(email) = LOWER(?)')
      .run('111111', Date.now() + 15 * 60 * 1000, email);

    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('Content-Type', 'application/json')
      .send({ email, otp: '000000', password: 'newpass123' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('expired OTP returns 400', async () => {
    const { email } = await createTestUser();
    const db = getDb();

    // Set OTP that already expired
    db.prepare('UPDATE users SET resetToken = ?, resetTokenExpires = ? WHERE LOWER(email) = LOWER(?)')
      .run('222222', Date.now() - 1000, email);

    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('Content-Type', 'application/json')
      .send({ email, otp: '222222', password: 'newpass123' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
