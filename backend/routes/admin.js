const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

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

  const totalRegistrations = db.prepare('SELECT COUNT(*) as count FROM registrations').get().count;
  const pendingPayment = db.prepare("SELECT COUNT(*) as count FROM registrations WHERE status = 'pending_payment'").get().count;
  const paymentSubmitted = db.prepare("SELECT COUNT(*) as count FROM registrations WHERE status = 'payment_submitted'").get().count;
  const confirmed = db.prepare("SELECT COUNT(*) as count FROM registrations WHERE status = 'confirmed'").get().count;
  const withAccommodation = db.prepare("SELECT COUNT(*) as count FROM registrations WHERE accommodation = 1").get().count;
  
  const totalRevenue = db.prepare('SELECT SUM(totalFee) as sum FROM registrations').get().sum || 0;
  
  // Sport breakdown
  const sportCounts = {};
  const regRows = db.prepare('SELECT sports FROM registrations').all();
  regRows.forEach(row => {
    try {
      const sports = JSON.parse(row.sports);
      sports.forEach(s => {
        sportCounts[s] = (sportCounts[s] || 0) + 1;
      });
    } catch (e) {}
  });

  const openTickets = db.prepare("SELECT COUNT(*) as count FROM contacts WHERE status = 'open'").get().count;
  const totalUsers = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  const totalPayments = db.prepare('SELECT COUNT(*) as count FROM payments').get().count;
  const verifiedPayments = db.prepare("SELECT COUNT(*) as count FROM payments WHERE status = 'verified'").get().count;
  const pendingVerification = db.prepare("SELECT COUNT(*) as count FROM payments WHERE status = 'pending_verification'").get().count;

  const statsPayload = {
    totalRegistrations,
    pendingPayment,
    paymentSubmitted,
    confirmed,
    withAccommodation,
    totalRevenue,
    sportBreakdown: sportCounts,
    openTickets,
    totalUsers,
    totalPayments,
    verifiedPayments,
    pendingVerification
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
  const token = uuidv4();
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
