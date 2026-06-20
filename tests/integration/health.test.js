/**
 * Integration tests for the health check endpoint.
 */
require('../setup');
const request = require('supertest');
const { getApp } = require('../helpers');

describe('GET /api/v1/health', () => {
  test('returns 200 with ok status', async () => {
    const app = getApp();
    const res = await request(app).get('/api/v1/health');
    
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('ok');
    expect(res.body).toHaveProperty('uptime');
    expect(res.body).toHaveProperty('timestamp');
  });

  test('returns 503 with error status when database is unhealthy', async () => {
    const app = getApp();
    const db = require('../../backend/database');
    const originalPrepare = db.prepare;
    db.prepare = () => { throw new Error('Database connection failed'); };

    try {
      const res = await request(app).get('/api/v1/health');
      expect(res.status).toBe(503);
      expect(res.body.status).toBe('error');
      expect(res.body.database).toBe('unhealthy');
    } finally {
      db.prepare = originalPrepare;
    }
  });
});
