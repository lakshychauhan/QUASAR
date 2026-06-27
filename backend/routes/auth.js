const express = require('express');
const router = express.Router();

const db = require('../database');
const logger = require('../logger');
const { userAuth } = require('../middleware/auth');
const { validate, updateProfileSchema } = require('../validation');
const { safeParseJson } = require('../utils/helpers');

// GET /api/auth/clerk-key — Fetch Clerk publishable key for frontend
router.get('/auth/clerk-key', (req, res) => {
  res.json({
    success: true,
    publishableKey: process.env.CLERK_PUBLISHABLE_KEY || ''
  });
});

// GET /api/auth/me — Get current user
router.get('/auth/me', userAuth, (req, res) => {
  const user = req.user;
  // Also check if user has registrations
  const regRows = db.prepare('SELECT * FROM registrations WHERE email = ?').all(user.email);
  const registrations = regRows.map(r => ({
    refId: r.refId,
    name: r.name,
    collegeId: r.collegeId,
    college: r.college,
    year: r.year,
    email: r.email,
    phone: r.phone,
    sports: safeParseJson(r.sports),
    accommodation: r.accommodation,
    fees: { sportFee: r.sportFee, accomFee: r.accomFee, total: r.totalFee },
    status: r.status,
    registeredAt: r.registeredAt
  }));

  const pRows = db.prepare(`
    SELECT p.* FROM payments p
    JOIN registrations r ON p.refId = r.refId
    WHERE r.email = ?
  `).all(user.email);
  const payments = pRows.map(p => ({
    refId: p.refId,
    utr: p.utr,
    amount: p.amount,
    status: p.status
  }));

  res.json({
    success: true,
    user: { id: user.id, clerkId: user.clerkId, name: user.name, email: user.email, phone: user.phone, provider: 'clerk' },
    registrations,
    payments
  });
});

// PATCH /api/user/profile — Update user details
router.patch('/user/profile', userAuth, validate(updateProfileSchema), (req, res) => {
  const { name, phone } = req.body;
  const userId = req.user.id;

  try {
    db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name.trim(), phone.trim(), userId);
    const updatedUser = db.prepare('SELECT id, clerkId, name, email, phone FROM users WHERE id = ?').get(userId);
    if (updatedUser) {
      updatedUser.provider = 'clerk';
    }
    res.json({
      success: true,
      user: updatedUser,
      message: 'Profile updated successfully!'
    });
  } catch (err) {
    logger.error(`[User Update] Failed: ${err.message}`, { error: err });
    res.status(500).json({ success: false, message: 'Failed to update profile' });
  }
});

module.exports = router;
