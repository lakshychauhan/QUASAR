/**
 * Unit tests for the MemoryCache class.
 * Tests get/set, TTL expiry, delete, and clear operations.
 */

// Use fake timers to test TTL behavior
beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

// Fresh cache for each test — since cache.js exports a singleton,
// we use jest's module isolation to get a fresh instance.
let cache;
beforeEach(() => {
  jest.resetModules();
  cache = require('../../backend/cache');
  cache.clear();
});

describe('MemoryCache', () => {
  test('set and get returns cached value', () => {
    cache.set('key1', { data: 'hello' }, 5000);
    expect(cache.get('key1')).toEqual({ data: 'hello' });
  });

  test('get returns null for missing key', () => {
    expect(cache.get('nonexistent')).toBeNull();
  });

  test('value expires after TTL', () => {
    cache.set('expire-key', 'value', 3000);
    
    // Before expiry
    jest.advanceTimersByTime(2999);
    expect(cache.get('expire-key')).toBe('value');

    // After expiry
    jest.advanceTimersByTime(2);
    expect(cache.get('expire-key')).toBeNull();
  });

  test('delete removes cached entry', () => {
    cache.set('del-key', 'value', 60000);
    expect(cache.get('del-key')).toBe('value');

    cache.delete('del-key');
    expect(cache.get('del-key')).toBeNull();
  });

  test('clear wipes all entries', () => {
    cache.set('key1', 'v1', 60000);
    cache.set('key2', 'v2', 60000);

    cache.clear();
    expect(cache.get('key1')).toBeNull();
    expect(cache.get('key2')).toBeNull();
  });

  test('overwriting a key updates the value and TTL', () => {
    cache.set('overwrite', 'old', 1000);
    cache.set('overwrite', 'new', 5000);

    jest.advanceTimersByTime(1500);
    // Old TTL would have expired, but new TTL should keep it alive
    expect(cache.get('overwrite')).toBe('new');
  });

  test('caches various data types', () => {
    cache.set('number', 42, 5000);
    cache.set('array', [1, 2, 3], 5000);
    cache.set('null-val', null, 5000);
    cache.set('bool', true, 5000);

    expect(cache.get('number')).toBe(42);
    expect(cache.get('array')).toEqual([1, 2, 3]);
    // Note: null is stored but returned as the value itself
    expect(cache.get('null-val')).toBeNull();
    expect(cache.get('bool')).toBe(true);
  });
});
