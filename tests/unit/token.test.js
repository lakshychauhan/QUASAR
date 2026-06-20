/**
 * Unit tests for token and refId generation functions.
 */
require('../setup');
const app = require('../../backend/server');
const { generateUserToken, generateRefId } = app;

describe('generateUserToken()', () => {
  test('returns an object with token and expiresAt', () => {
    const result = generateUserToken();
    expect(result).toHaveProperty('token');
    expect(result).toHaveProperty('expiresAt');
  });

  test('token is a 64-character hex string (32 bytes)', () => {
    const { token } = generateUserToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  test('expiresAt is approximately 7 days from now', () => {
    const now = Date.now();
    const { expiresAt } = generateUserToken();
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    // Allow 5 second tolerance for test execution time
    expect(expiresAt).toBeGreaterThanOrEqual(now + sevenDays - 5000);
    expect(expiresAt).toBeLessThanOrEqual(now + sevenDays + 5000);
  });

  test('generates unique tokens on each call', () => {
    const tokens = new Set();
    for (let i = 0; i < 100; i++) {
      tokens.add(generateUserToken().token);
    }
    expect(tokens.size).toBe(100);
  });
});

describe('generateRefId()', () => {
  test('starts with QSR- prefix', () => {
    const refId = generateRefId();
    expect(refId).toMatch(/^QSR-/);
  });

  test('has expected length (QSR- + 8 chars = 12)', () => {
    const refId = generateRefId();
    expect(refId.length).toBe(12);
  });

  test('uses uppercase alphanumeric characters after prefix', () => {
    const refId = generateRefId();
    const suffix = refId.slice(4);
    expect(suffix).toMatch(/^[A-Z0-9]+$/);
  });

  test('generates unique refIds on each call', () => {
    const refIds = new Set();
    for (let i = 0; i < 50; i++) {
      refIds.add(generateRefId());
    }
    // With 8 random chars, collisions in 50 should be nearly impossible
    expect(refIds.size).toBe(50);
  });
});
