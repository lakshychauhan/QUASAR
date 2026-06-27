const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const db = require('../database');
const logger = require('../logger');
const cache = require('../cache');
const { adminAuth } = require('../middleware/auth');
const {
  authLimiter,
  recordFailedAdminLogin,
  clearFailedAdminLogins,
  getAdminLockStatus,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS
} = require('../middleware/rateLimiter');
const { ALLOWED_SPORTS } = require('../validation');
const { safeParseJson } = require('../utils/helpers');

const ADMIN_SESSION_TTL = 24 * 60 * 60 * 1000; // 24 hours

// GET /api/stats — Admin: stats breakdown
router.get('/stats', adminAuth, (req, res) => {
  const cachedStats = cache.get('stats');
  if (cachedStats) {
    return res.json({
      success: true,
      stats: cachedStats,
      fromCache: true
    });
  }

  // 1. registrations stats
  const regStats = db.prepare(`
    SELECT 
      COUNT(*) as totalRegistrations,
      SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END) as pendingPayment,
      SUM(CASE WHEN status = 'payment_submitted' THEN 1 ELSE 0 END) as paymentSubmitted,
      SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) as confirmed,
      SUM(CASE WHEN accommodation = 1 THEN 1 ELSE 0 END) as withAccommodation,
      SUM(totalFee) as totalRevenue
    FROM registrations
  `).get() || { totalRegistrations: 0, pendingPayment: 0, paymentSubmitted: 0, confirmed: 0, withAccommodation: 0, totalRevenue: 0 };

  // 2. payments stats
  const payStats = db.prepare(`
    SELECT 
      COUNT(*) as totalPayments,
      SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) as verifiedPayments,
      SUM(CASE WHEN status = 'pending_verification' THEN 1 ELSE 0 END) as pendingVerification
    FROM payments
  `).get() || { totalPayments: 0, verifiedPayments: 0, pendingVerification: 0 };

  // 3. users count
  const totalUsers = db.prepare('SELECT COUNT(*) as count FROM users').get().count;

  // 4. open tickets count
  const openTickets = db.prepare("SELECT COUNT(*) as count FROM contacts WHERE status = 'open'").get().count;
  
  // Sport breakdown
  const sportCounts = {};
  const regRows = db.prepare('SELECT sports FROM registrations').all();
  regRows.forEach(row => {
    const sports = safeParseJson(row.sports);
    sports.forEach(s => {
      sportCounts[s] = (sportCounts[s] || 0) + 1;
    });
  });

  const statsPayload = {
    totalRegistrations: regStats.totalRegistrations,
    pendingPayment: regStats.pendingPayment || 0,
    paymentSubmitted: regStats.paymentSubmitted || 0,
    confirmed: regStats.confirmed || 0,
    withAccommodation: regStats.withAccommodation || 0,
    totalRevenue: regStats.totalRevenue || 0,
    sportBreakdown: sportCounts,
    openTickets,
    totalUsers,
    totalPayments: payStats.totalPayments,
    verifiedPayments: payStats.verifiedPayments || 0,
    pendingVerification: payStats.pendingVerification || 0
  };

  // Cache stats for 30 seconds to prevent query flooding
  cache.set('stats', statsPayload, 30000);

  res.json({
    success: true,
    stats: statsPayload
  });
});

// POST /api/admin/login — Authenticate admin
router.post('/admin/login', authLimiter, (req, res) => {
  const { username, password } = req.body;

  // Check if admin account is currently locked out
  const lockStatus = getAdminLockStatus(username);
  if (lockStatus.locked) {
    return res.status(429).json({
      success: false,
      message: `Account temporarily locked due to too many failed attempts. Try again in ${lockStatus.remainingMin} minute(s).`
    });
  }

  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin || !bcrypt.compareSync(password, admin.password)) {
    const entry = recordFailedAdminLogin(username);
    const attemptsLeft = MAX_FAILED_ATTEMPTS - entry.count;

    if (attemptsLeft <= 0) {
      const remainingMin = Math.ceil(LOCKOUT_DURATION_MS / 60000);
      logger.warn(`[Admin Auth] Account locked due to too many failed attempts: ${username}`, { username });
      return res.status(429).json({
        success: false,
        message: `Account temporarily locked due to too many failed attempts. Try again in ${remainingMin} minutes.`
      });
    }

    return res.status(401).json({
      success: false,
      message: attemptsLeft <= 3
        ? `Invalid credentials. ${attemptsLeft} attempt(s) remaining before temporary lockout.`
        : 'Invalid credentials'
    });
  }

  // Login successful — clear failed attempts tracker
  clearFailedAdminLogins(username);

  // Generate a secure token and store it in the session store
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = now + ADMIN_SESSION_TTL;
  db.prepare(`
    INSERT INTO admin_sessions (token, username, role, createdAt, expiresAt)
    VALUES (?, ?, ?, ?, ?)
  `).run(token, admin.username, admin.role, now, expiresAt);

  res.json({ success: true, token, role: admin.role, message: 'Login successful' });
});

// POST /api/admin/logout — Invalidate admin session
router.post('/admin/logout', (req, res) => {
  const token = req.headers['x-admin-token'];
  db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
  res.json({ success: true, message: 'Logged out successfully' });
});

module.exports = router;
