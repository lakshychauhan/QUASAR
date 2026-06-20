const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { OAuth2Client } = require('google-auth-library');
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const db = require('../database');
const logger = require('../logger');
const emailService = require('../email');
const { userAuth } = require('../middleware/auth');
const {
  authLimiter,
  recordFailedLogin,
  clearFailedLogins,
  getAccountLockStatus,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS
} = require('../middleware/rateLimiter');
const {
  generateUserToken,
  invalidateStatsCache
} = require('../utils/helpers');
const {
  validate,
  signupSchema,
  loginSchema,
  updateProfileSchema,
  forgotPasswordSchema,
  resetPasswordSchema
} = require('../validation');

// POST /api/auth/signup — Create user account
router.post('/auth/signup', authLimiter, validate(signupSchema), async (req, res) => {
  const { name, email, phone, password } = req.body;

  // Check duplicate
  const existing = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
  if (existing) return res.status(409).json({
    success: false,
    errors: ['An account with this email already exists. Please login.']
  });

  const hashedPassword = await bcrypt.hash(password, 10);
  const { token, expiresAt: tokenExpiresAt } = generateUserToken();
  const user = {
    id: uuidv4(),
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: phone.trim(),
    password: hashedPassword,
    token,
    tokenExpiresAt,
    provider: 'email',
    createdAt: new Date().toISOString()
  };

  db.prepare(`
    INSERT INTO users (id, name, email, phone, password, token, tokenExpiresAt, provider, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(user.id, user.name, user.email, user.phone, user.password, user.token, user.tokenExpiresAt, user.provider, user.createdAt);

  // Invalidate statistics cache
  invalidateStatsCache();

  // Send welcome email (async, non-blocking)
  emailService.sendWelcomeEmail(user);

  res.json({
    success: true,
    token,
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, provider: user.provider },
    message: 'Account created successfully! Welcome to QUASAR 2026.'
  });
});

// POST /api/auth/login — Authenticate user
router.post('/auth/login', authLimiter, validate(loginSchema), async (req, res) => {
  const { email, password } = req.body;

  // Check if this account is currently locked out
  const lockStatus = getAccountLockStatus(email);
  if (lockStatus.locked) {
    return res.status(429).json({
      success: false,
      message: `Account temporarily locked due to too many failed attempts. Try again in ${lockStatus.remainingMin} minute(s).`
    });
  }

  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
  
  // Intercept Google-registered accounts with no password set
  if (user && !user.password && user.provider === 'google') {
    // Generate a 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes validity

    try {
      db.prepare('UPDATE users SET resetToken = ?, resetTokenExpires = ? WHERE id = ?').run(otp, expiresAt, user.id);
      
      // Send OTP email
      await emailService.sendResetOtpEmail(user, otp);

      return res.status(401).json({
        success: false,
        code: 'PASSWORD_NOT_SET',
        message: 'This account was registered via Google. An OTP verification code has been sent to your email to set a login password.'
      });
    } catch (err) {
      logger.error(`[Login OTP Init] Failed: ${err.message}`, { error: err });
      return res.status(500).json({ success: false, message: 'Failed to initiate password setup flow.' });
    }
  }

  if (!user || !user.password || !await bcrypt.compare(password, user.password)) {
    // Record the failed attempt (even if user doesn't exist — prevents email enumeration timing)
    const entry = recordFailedLogin(email);
    const attemptsLeft = MAX_FAILED_ATTEMPTS - entry.count;

    if (attemptsLeft <= 0) {
      const remainingMin = Math.ceil(LOCKOUT_DURATION_MS / 60000);
      logger.warn(`[Auth] Account locked due to too many failed attempts: ${email}`, { email });
      return res.status(429).json({
        success: false,
        message: `Account temporarily locked due to too many failed attempts. Try again in ${remainingMin} minutes.`
      });
    }

    return res.status(401).json({
      success: false,
      message: attemptsLeft <= 3
        ? `Invalid email or password. ${attemptsLeft} attempt(s) remaining before temporary lockout.`
        : 'Invalid email or password'
    });
  }

  // Login successful — clear any failed attempt tracking
  clearFailedLogins(email);

  // Refresh token with new expiry
  const { token, expiresAt: tokenExpiresAt } = generateUserToken();
  db.prepare('UPDATE users SET token = ?, tokenExpiresAt = ? WHERE id = ?').run(token, tokenExpiresAt, user.id);

  res.json({
    success: true,
    token: token,
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, provider: user.provider },
    message: 'Login successful! Welcome back.'
  });
});

// POST /api/auth/google — Google Sign-In
router.post('/auth/google', async (req, res) => {
  const { name, email, googleId, credential } = req.body;

  let verifiedName = name;
  let verifiedEmail = email;
  let verifiedGoogleId = googleId;

  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  if (googleClientId && googleClientId !== 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com') {
    if (!credential) {
      return res.status(400).json({ success: false, errors: ['Google ID token is required'] });
    }
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: googleClientId,
      });
      const payload = ticket.getPayload();
      verifiedName = payload.name || payload.given_name || 'Google User';
      verifiedEmail = payload.email;
      verifiedGoogleId = payload.sub;
    } catch (err) {
      logger.error(`[Auth] Google ID token verification failed: ${err.message}`, { error: err });
      return res.status(401).json({ success: false, errors: ['Invalid Google token'] });
    }
  } else {
    // Demo / Dev mode fallback
    if (!verifiedEmail || !verifiedName) {
      return res.status(400).json({ success: false, errors: ['Google account info is required'] });
    }
  }

  let user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(verifiedEmail);

  if (user) {
    // Existing user — update token
    const { token, expiresAt: tokenExpiresAt } = generateUserToken();
    db.prepare('UPDATE users SET token = ?, tokenExpiresAt = ?, googleId = ? WHERE id = ?').run(token, tokenExpiresAt, verifiedGoogleId, user.id);
    user.token = token;
    user.googleId = verifiedGoogleId;
  } else {
    // New user via Google
    const { token, expiresAt: tokenExpiresAt } = generateUserToken();
    user = {
      id: uuidv4(),
      name: verifiedName.trim(),
      email: verifiedEmail.toLowerCase().trim(),
      phone: '',
      password: null,
      googleId: verifiedGoogleId,
      token,
      tokenExpiresAt,
      provider: 'google',
      createdAt: new Date().toISOString()
    };
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password, googleId, token, tokenExpiresAt, provider, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(user.id, user.name, user.email, user.phone, user.password, user.googleId, user.token, user.tokenExpiresAt, user.provider, user.createdAt);

    // Invalidate statistics cache
    invalidateStatsCache();
  }

  res.json({
    success: true,
    token: user.token,
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, provider: user.provider },
    message: 'Google sign-in successful!'
  });
});

// GET /api/auth/me — Get current user
router.get('/auth/me', userAuth, (req, res) => {
  const user = req.user;
  // Also check if user has registrations
  const regRows = db.prepare('SELECT * FROM registrations WHERE email = ?').all(user.email);
  const registrations = regRows.map(r => ({
    refId: r.refId,
    sports: JSON.parse(r.sports),
    fees: { sportFee: r.sportFee, accomFee: r.accomFee, total: r.totalFee },
    status: r.status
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
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, provider: user.provider },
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
    const updatedUser = db.prepare('SELECT id, name, email, phone, provider FROM users WHERE id = ?').get(userId);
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

// POST /api/auth/forgot-password — Request password reset OTP
router.post('/auth/forgot-password', authLimiter, validate(forgotPasswordSchema), async (req, res) => {
  const { email } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);

  if (!user) {
    // Return success to prevent email harvesting, but do nothing
    return res.json({ success: true, message: 'If the email exists, an OTP verification code has been sent.' });
  }

  // Generate 6-digit numeric OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes validity

  try {
    db.prepare('UPDATE users SET resetToken = ?, resetTokenExpires = ? WHERE id = ?').run(otp, expiresAt, user.id);
    
    // Send OTP email
    await emailService.sendResetOtpEmail(user, otp);

    res.json({ success: true, message: 'An OTP verification code has been sent to your email.' });
  } catch (err) {
    logger.error(`[Forgot Password] Failed: ${err.message}`, { error: err });
    res.status(500).json({ success: false, message: 'Failed to request password reset' });
  }
});

// POST /api/auth/reset-password — Verify OTP and save new password
router.post('/auth/reset-password', authLimiter, validate(resetPasswordSchema), async (req, res) => {
  const { email, otp, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);

  if (!user) {
    return res.status(400).json({ success: false, errors: ['User not found'] });
  }

  if (!user.resetToken || user.resetToken !== otp || Date.now() > user.resetTokenExpires) {
    return res.status(400).json({ success: false, errors: ['Invalid or expired verification code'] });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    db.prepare('UPDATE users SET password = ?, resetToken = NULL, resetTokenExpires = NULL WHERE id = ?').run(hashedPassword, user.id);
    res.json({ success: true, message: 'Password updated successfully! You can now log in.' });
  } catch (err) {
    logger.error(`[Reset Password] Failed: ${err.message}`, { error: err });
    res.status(500).json({ success: false, message: 'Failed to reset password' });
  }
});

module.exports = router;
