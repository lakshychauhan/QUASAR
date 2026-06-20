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

// ── Per-Account Login Lockout ──
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const loginAttempts = new Map(); // email → { count, lockedUntil }
const adminAttempts = new Map(); // username → { count, lockedUntil }

function recordFailedLogin(email) {
  const key = email.toLowerCase().trim();
  const entry = loginAttempts.get(key) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    entry.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
  }
  loginAttempts.set(key, entry);
  return entry;
}

function clearFailedLogins(email) {
  loginAttempts.delete(email.toLowerCase().trim());
}

function getAccountLockStatus(email) {
  const key = email.toLowerCase().trim();
  const entry = loginAttempts.get(key);
  if (!entry) return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS };
  // If lock has expired, clear it
  if (entry.lockedUntil && Date.now() > entry.lockedUntil) {
    loginAttempts.delete(key);
    return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    const remainingMs = entry.lockedUntil - Date.now();
    const remainingMin = Math.ceil(remainingMs / 60000);
    return { locked: true, remainingMin };
  }
  return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS - entry.count };
}

function recordFailedAdminLogin(username) {
  const key = username.toLowerCase().trim();
  const entry = adminAttempts.get(key) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    entry.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
  }
  adminAttempts.set(key, entry);
  return entry;
}

function clearFailedAdminLogins(username) {
  adminAttempts.delete(username.toLowerCase().trim());
}

function getAdminLockStatus(username) {
  const key = username.toLowerCase().trim();
  const entry = adminAttempts.get(key);
  if (!entry) return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS };
  // If lock has expired, clear it
  if (entry.lockedUntil && Date.now() > entry.lockedUntil) {
    adminAttempts.delete(key);
    return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    const remainingMs = entry.lockedUntil - Date.now();
    const remainingMin = Math.ceil(remainingMs / 60000);
    return { locked: true, remainingMin };
  }
  return { locked: false, attemptsLeft: MAX_FAILED_ATTEMPTS - entry.count };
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
    const now = Date.now();
    for (const [key, entry] of loginAttempts) {
      if (!entry.lockedUntil || now > entry.lockedUntil) {
        loginAttempts.delete(key);
      }
    }
    for (const [key, entry] of adminAttempts) {
      if (!entry.lockedUntil || now > entry.lockedUntil) {
        adminAttempts.delete(key);
      }
    }
    cleanupExpiredSessions();
  }, 60 * 60 * 1000); // Cleanup every hour
}

module.exports = {
  authLimiter,
  submitLimiter,
  generalLimiter,
  recordFailedLogin,
  clearFailedLogins,
  getAccountLockStatus,
  recordFailedAdminLogin,
  clearFailedAdminLogins,
  getAdminLockStatus,
  cleanupExpiredSessions,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS
};
