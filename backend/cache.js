/**
 * Simple, zero-dependency in-memory cache utility with TTL support.
 */
class MemoryCache {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Retrieve an item from the cache. Returns null if expired or missing.
   * @param {string} key 
   * @returns {any|null}
   */
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;
    
    if (Date.now() > entry.expiry) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  /**
   * Store an item in the cache.
   * @param {string} key 
   * @param {any} value 
   * @param {number} ttlMs Time to live in milliseconds
   */
  set(key, value, ttlMs) {
    this.cache.set(key, {
      value,
      expiry: Date.now() + ttlMs
    });
  }

  /**
   * Delete a cached item (invalidate).
   * @param {string} key 
   */
  delete(key) {
    this.cache.delete(key);
  }

  /**
   * Clear the entire cache.
   */
  clear() {
    this.cache.clear();
  }
}

module.exports = new MemoryCache();
