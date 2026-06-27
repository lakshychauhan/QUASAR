const rateLimit = require('express-rate-limit');
const db = require('../database');
const logger = require('../logger');

// Mock rate limiter in tests to prevent 429 errors
const mockLimiter = () => (req, res, next) => next();

// Strict: auth endpoints (brute-force protection)
const authLimiter = process.env.NODE_ENV === 'test' ? mockLimiter() : rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,                   // 10 attempts per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts from this IP. Please try again after 15 minutes.' }
});

// Moderate: form submissions (spam protection)
const submitLimiter = process.env.NODE_ENV === 'test' ? mockLimiter() : rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,                  // 10 submissions per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many submissions. Please try again later.' }
});

// General: all API routes (DDoS baseline)
const generalLimiter = process.env.NODE_ENV === 'test' ? mockLimiter() : rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,                 // 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.' }
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
function recordFailedAdminLogin(username) {
  const key = username.toLowerCase().trim();
  try {
    const row = db.prepare('SELECT * FROM admin_lockout WHERE username = ?').get(key);
    if (!row) {
      db.prepare('INSERT INTO admin_lockout (username, failedAttempts, lockedUntil) VALUES (?, 1, 0)').run(key);
      return { count: 1, lockedUntil: 0 };
    } else {
      const count = row.failedAttempts + 1;
      let lockedUntil = row.lockedUntil;
      if (count >= MAX_FAILED_ATTEMPTS) {
        lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
      }
      db.prepare('UPDATE admin_lockout SET failedAttempts = ?, lockedUntil = ? WHERE username = ?').run(count, lockedUntil, key);
      return { count, lockedUntil };
    }
  } catch (err) {
    logger.error(`[RateLimiter] Failed to record failed admin login: ${err.message}`, { error: err });
    return { count: 1, lockedUntil: 0 };
  }
}

function clearFailedAdminLogins(username) {
  const key = username.toLowerCase().trim();
  try {
    db.prepare('DELETE FROM admin_lockout WHERE username = ?').run(key);
  } catch (err) {
    logger.error(`[RateLimiter] Failed to clear failed admin logins: ${err.message}`, { error: err });
  }
}

function getAdminLockStatus(username) {
  const key = username.toLowerCase().trim();
  try {
    const row = db.prepare('SELECT * FROM admin_lockout WHERE username = ?').get(key);
    if (!row) return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS };

    // If lock has expired, clear it
    if (row.lockedUntil && Date.now() > row.lockedUntil) {
      db.prepare('DELETE FROM admin_lockout WHERE username = ?').run(key);
      return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS };
    }

    if (row.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      const remainingMs = row.lockedUntil - Date.now();
      const remainingMin = Math.ceil(remainingMs / 60000);
      return { locked: true, remainingMin };
    }

    return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS - row.failedAttempts };
  } catch (err) {
    logger.error(`[RateLimiter] Failed to get admin lock status: ${err.message}`, { error: err });
    return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS };
  }
}

function cleanupExpiredSessions() {
  try {
    const now = Date.now();
    const result = db.prepare('DELETE FROM admin_sessions WHERE expiresAt < ?').run(now);
    if (result.changes > 0) {
      logger.info(`[Cleanup] Deleted ${result.changes} expired admin session(s) from database`);
    }
  } catch (err) {
    logger.error(`[Cleanup] Failed to clean up expired admin sessions: ${err.message}`, { error: err });
  }
}

// Periodically clean up stale entries to prevent memory leaks (skip in tests to avoid open handles)
if (process.env.NODE_ENV !== 'test') {
  setInterval(() => {
    try {
      const now = Date.now();
      // Clean up locked entries whose duration has passed
      db.prepare('DELETE FROM admin_lockout WHERE lockedUntil > 0 AND ? > lockedUntil').run(now);
      // Clean up single un-locked failed attempts to prevent table growth over time
      db.prepare('DELETE FROM admin_lockout WHERE lockedUntil = 0').run();
      cleanupExpiredSessions();
    } catch (err) {
      logger.error(`[RateLimiter] Failed to clean up expired lockout entries: ${err.message}`, { error: err });
    }
  }, 60 * 60 * 1000); // Cleanup every hour
}

module.exports = {
  authLimiter,
  submitLimiter,
  generalLimiter,
  recordFailedAdminLogin,
  clearFailedAdminLogins,
  getAdminLockStatus,
  cleanupExpiredSessions,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS
};
