/**
 * Unit tests for refId generation function.
 */
require('../setup');
const app = require('../../backend/server');
const { generateRefId } = app;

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
