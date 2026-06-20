/**
 * Unit tests for the calcFee() function.
 * Tests fee calculation logic for sports registration + accommodation.
 */
require('../setup');
const app = require('../../backend/server');
const { calcFee } = app;

describe('calcFee()', () => {
  test('1 sport, no accommodation', () => {
    const result = calcFee(['Cricket'], 'no');
    expect(result).toEqual({ sportFee: 800, accomFee: 0, total: 800 });
  });

  test('3 sports, no accommodation', () => {
    const result = calcFee(['Cricket', 'Football', 'Volleyball'], 'no');
    expect(result).toEqual({ sportFee: 2400, accomFee: 0, total: 2400 });
  });

  test('2 sports, with accommodation', () => {
    const result = calcFee(['Cricket', 'Football'], 'yes');
    expect(result).toEqual({ sportFee: 1600, accomFee: 500, total: 2100 });
  });

  test('all 8 sports, with accommodation', () => {
    const sports = ['Cricket', 'Football', 'Volleyball', 'Basketball', 'Kabaddi', 'Badminton', 'Athletics', 'Table Tennis'];
    const result = calcFee(sports, 'yes');
    expect(result).toEqual({ sportFee: 6400, accomFee: 500, total: 6900 });
  });

  test('empty sports array, no accommodation', () => {
    const result = calcFee([], 'no');
    expect(result).toEqual({ sportFee: 0, accomFee: 0, total: 0 });
  });

  test('empty sports array, with accommodation', () => {
    const result = calcFee([], 'yes');
    expect(result).toEqual({ sportFee: 0, accomFee: 500, total: 500 });
  });

  test('null sports gracefully handled', () => {
    const result = calcFee(null, 'no');
    expect(result).toEqual({ sportFee: 0, accomFee: 0, total: 0 });
  });

  test('undefined sports gracefully handled', () => {
    const result = calcFee(undefined, 'no');
    expect(result).toEqual({ sportFee: 0, accomFee: 0, total: 0 });
  });

  test('accommodation value other than "yes" treated as no', () => {
    const result = calcFee(['Cricket'], 'maybe');
    expect(result).toEqual({ sportFee: 800, accomFee: 0, total: 800 });
  });

  test('accommodation undefined treated as no', () => {
    const result = calcFee(['Cricket'], undefined);
    expect(result).toEqual({ sportFee: 800, accomFee: 0, total: 800 });
  });
});
