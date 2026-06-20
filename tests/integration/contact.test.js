/**
 * Integration tests for contact/support enquiry endpoints.
 */
require('../setup');
const request = require('supertest');
const { getApp, resetDatabase } = require('../helpers');

let app;

beforeAll(() => {
  app = getApp();
});

beforeEach(() => {
  resetDatabase();
});

// ─────────────────────────────────────────────
//  POST /api/v1/contact
// ─────────────────────────────────────────────
describe('POST /api/v1/contact', () => {
  test('successful contact submission returns 200 with ticketId', async () => {
    const res = await request(app)
      .post('/api/v1/contact')
      .set('Content-Type', 'application/json')
      .send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        queryType: 'Registration Issue',
        message: 'I need help with my registration.'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body).toHaveProperty('ticketId');
    expect(res.body.ticketId).toMatch(/^TKT-/);
    expect(res.body.message).toContain('Message received');
  });

  test('queryType defaults to General Enquiry when missing', async () => {
    const res = await request(app)
      .post('/api/v1/contact')
      .set('Content-Type', 'application/json')
      .send({
        name: 'John',
        email: 'john@example.com',
        message: 'General question here'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('missing name returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/contact')
      .set('Content-Type', 'application/json')
      .send({
        name: '',
        email: 'jane@example.com',
        message: 'Help!'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.errors)).toBe(true);
  });

  test('missing email returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/contact')
      .set('Content-Type', 'application/json')
      .send({
        name: 'Jane',
        email: '',
        message: 'Help!'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('invalid email returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/contact')
      .set('Content-Type', 'application/json')
      .send({
        name: 'Jane',
        email: 'not-valid',
        message: 'Help!'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('missing message returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/contact')
      .set('Content-Type', 'application/json')
      .send({
        name: 'Jane',
        email: 'jane@example.com',
        message: ''
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
