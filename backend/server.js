require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const logger = require('./logger');

// ── Ensure uploads directory exists ──
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const paymentId = 'PAY-' + Math.random().toString(36).toUpperCase().substr(2, 8);
    req.paymentId = paymentId;
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `${paymentId}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const filetypes = /jpeg|jpg|png|webp|gif/;
    const mimetype = filetypes.test(file.mimetype);
    const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
    if (mimetype && extname) {
      return cb(null, true);
    }
    cb(new Error('Only image files are allowed!'));
  }
});

// ─────────────────────────────────────────────
//  GOOGLE SHEETS WEBHOOK
// ─────────────────────────────────────────────
const SHEETS_URL = process.env.SHEETS_WEBHOOK_URL;

async function pushToSheets(payload) {
  if (!SHEETS_URL) return; // graceful no-op if not configured
  try {
    await fetch(SHEETS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    logger.info(`[Sheets] Pushed ${payload.type} to Google Sheet`, { type: payload.type });
  } catch (err) {
    logger.error(`[Sheets] Failed to push to Google Sheet: ${err.message}`, { error: err });
  }
}

const app = express();

// ─────────────────────────────────────────────
//  PRODUCTION HTTPS ENFORCEMENT
// ─────────────────────────────────────────────
const isProd = process.env.NODE_ENV === 'production';

// Trust the first proxy (Nginx, Caddy, cloud load balancer) so that
// req.ip, req.protocol, and req.secure reflect the real client connection
// instead of the proxy-to-app hop.
if (isProd) {
  app.set('trust proxy', 1);
}

// Redirect HTTP → HTTPS in production.
// The reverse proxy sets X-Forwarded-Proto to tell Express whether the
// original client request was HTTP or HTTPS.
app.use((req, res, next) => {
  if (isProd && req.headers['x-forwarded-proto'] !== 'https') {
    return res.redirect(301, `https://${req.hostname}${req.originalUrl}`);
  }
  next();
});

app.use(helmet({
  // HSTS: tell browsers to ONLY use HTTPS for the next 1 year
  // includeSubDomains ensures subdomains are also covered
  // preload allows inclusion in browser HSTS preload lists
  hsts: isProd ? {
    maxAge: 365 * 24 * 60 * 60, // 1 year in seconds
    includeSubDomains: true,
    preload: true
  } : false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://accounts.google.com", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "https://unpkg.com"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
      imgSrc: ["'self'", "data:", "https://*.googleusercontent.com", "https://images.unsplash.com", "https://*.unsplash.com"],
      frameSrc: ["'self'", "https://accounts.google.com"],
      connectSrc: ["'self'", "https://accounts.google.com"],
      // In production, block mixed content (HTTP resources on HTTPS pages)
      ...(isProd ? { upgradeInsecureRequests: [] } : {})
    }
  }
}));

app.use(compression());

// HTTP Request Logger Middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info(`${req.method} ${req.originalUrl} - ${res.statusCode} (${duration}ms)`, {
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      durationMs: duration,
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
  });
  next();
});

// ─────────────────────────────────────────────
//  CORS & CSRF PROTECTION
// ─────────────────────────────────────────────
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || `http://localhost:${process.env.PORT || 3000}`)
  .split(',').map(o => o.trim());

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (same-origin, curl, mobile apps)
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Blocked by CORS'));
    }
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'x-user-token', 'x-admin-token'],
  credentials: true
}));

// CSRF protection: verify Origin/Referer on state-changing requests
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  // Verify Content-Type is JSON or multipart form (for file uploads)
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('application/json') && !contentType.includes('multipart/form-data')) {
    return res.status(403).json({ success: false, message: 'Invalid Content-Type — JSON or multipart/form-data required' });
  }

  // Verify Origin or Referer matches allowed origins
  const origin = req.headers['origin'];
  const referer = req.headers['referer'];
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return res.status(403).json({ success: false, message: 'Cross-origin request blocked' });
  }
  if (!origin && referer) {
    const refOrigin = new URL(referer).origin;
    if (!ALLOWED_ORIGINS.includes(refOrigin)) {
      return res.status(403).json({ success: false, message: 'Cross-origin request blocked' });
    }
  }

  next();
});

app.use(express.json({ limit: '10mb' })); // Increased for screenshot uploads
app.use(express.static(path.join(__dirname, '../public')));

// ─────────────────────────────────────────────
//  RATE LIMITING
// ─────────────────────────────────────────────
const rateLimit = require('express-rate-limit');

// Strict: auth endpoints (brute-force protection)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,                   // 10 attempts per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts from this IP. Please try again after 15 minutes.' }
});

// ── Per-Account Login Lockout ──
// Tracks consecutive failed login attempts per email address/username.
// After MAX_FAILED_ATTEMPTS consecutive failures, the account is
// locked for LOCKOUT_DURATION_MS. Resets on successful login.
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

// Periodically clean up stale entries to prevent memory leaks
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of loginAttempts) {
    // Remove entries that are either not locked or have expired locks
    if (!entry.lockedUntil || now > entry.lockedUntil) {
      loginAttempts.delete(key);
    }
  }
  for (const [key, entry] of adminAttempts) {
    if (!entry.lockedUntil || now > entry.lockedUntil) {
      adminAttempts.delete(key);
    }
  }
}, 60 * 60 * 1000); // Cleanup every hour

// Moderate: form submissions (spam protection)
const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,                  // 10 submissions per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many submissions. Please try again later.' }
});

// General: all API routes (DDoS baseline)
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,                 // 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.' }
});

app.use('/api/', generalLimiter);

// ── Allowed sports & request validation ──
const {
  validate,
  ALLOWED_SPORTS,
  signupSchema,
  loginSchema,
  registerSchema,
  paymentSubmitSchema,
  contactSchema,
  updateProfileSchema,
  adminEditRegistrationSchema,
  userEditRegistrationSchema,
  forgotPasswordSchema,
  resetPasswordSchema
} = require('./validation');

// ── Database persistence ──
const db = require('./database');
const emailService = require('./email');

// ─────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────
function generateRefId() {
  return 'QSR-' + Math.random().toString(36).toUpperCase().substr(2, 8);
}

// Session token TTL: 7 days (in milliseconds)
const USER_TOKEN_TTL = 7 * 24 * 60 * 60 * 1000;

function generateUserToken() {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + USER_TOKEN_TTL;
  return { token, expiresAt };
}

function calcFee(sports, accommodation) {
  const sportFee = (sports?.length || 0) * 800;
  const accomFee = accommodation === 'yes' ? 500 : 0;
  return { sportFee, accomFee, total: sportFee + accomFee };
}

const insertRegistration = db.transaction((registration) => {
  const dup = db.prepare('SELECT * FROM registrations WHERE LOWER(email) = LOWER(?)').get(registration.email);
  if (dup) {
    const err = new Error(`Email already registered. Your Ref ID: ${dup.refId}`);
    err.code = 'DUPLICATE_REGISTRATION';
    throw err;
  }

  db.prepare(`
    INSERT INTO registrations (id, refId, userId, name, collegeId, college, year, email, phone, sports, accommodation, sportFee, accomFee, totalFee, status, registeredAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    registration.id,
    registration.refId,
    registration.userId,
    registration.name,
    registration.collegeId,
    registration.college,
    registration.year,
    registration.email,
    registration.phone,
    JSON.stringify(registration.sports),
    registration.accommodation ? 1 : 0,
    registration.fees.sportFee,
    registration.fees.accomFee,
    registration.fees.total,
    registration.status,
    registration.registeredAt
  );
});

const insertPayment = db.transaction((payment, regStatus) => {
  const existingPayment = db.prepare('SELECT * FROM payments WHERE UPPER(refId) = ?').get(payment.refId);
  if (existingPayment) {
    const err = new Error(`Payment already submitted for this registration. Status: ${existingPayment.status}`);
    err.code = 'DUPLICATE_PAYMENT';
    throw err;
  }

  db.prepare(`
    INSERT INTO payments (id, paymentId, refId, userId, utr, amount, mode, paymentDate, screenshotPath, status, submittedAt, verifiedAt, verifiedBy)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    payment.id,
    payment.paymentId,
    payment.refId,
    payment.userId,
    payment.utr,
    payment.amount,
    payment.mode,
    payment.paymentDate,
    payment.screenshotPath,
    payment.status,
    payment.submittedAt,
    payment.verifiedAt,
    payment.verifiedBy
  );

  if (regStatus !== 'confirmed') {
    db.prepare('UPDATE registrations SET status = ? WHERE UPPER(refId) = ?').run('payment_submitted', payment.refId);
  }
});

// ─────────────────────────────────────────────
//  USER AUTH MIDDLEWARE
// ─────────────────────────────────────────────
function userAuth(req, res, next) {
  const token = req.headers['x-user-token'];
  if (!token) return res.status(401).json({ success: false, message: 'Please login to continue' });
  
  const user = db.prepare('SELECT * FROM users WHERE token = ?').get(token);
  if (!user) return res.status(401).json({ success: false, message: 'Session expired. Please login again.' });
  
  // Check if the session token has expired
  if (user.tokenExpiresAt && Date.now() > user.tokenExpiresAt) {
    // Clear the expired token from the database
    db.prepare('UPDATE users SET token = NULL, tokenExpiresAt = NULL WHERE id = ?').run(user.id);
    return res.status(401).json({ success: false, message: 'Session expired. Please login again.' });
  }
  
  req.user = user;
  next();
}

// ─────────────────────────────────────────────
//  ADMIN AUTH MIDDLEWARE
// ─────────────────────────────────────────────
function adminAuth(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (!token) return res.status(401).json({ success: false, message: 'Unauthorized — no token provided' });

  const session = db.prepare('SELECT * FROM admin_sessions WHERE token = ?').get(token);
  if (!session) return res.status(401).json({ success: false, message: 'Invalid token — please login again' });

  // Check expiry
  if (Date.now() > session.expiresAt) {
    // Remove expired session
    db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
    return res.status(401).json({ success: false, message: 'Session expired — please login again' });
  }

  req.admin = { username: session.username, role: session.role };
  next();
}

// GET /api/health — Health check endpoint
app.get('/api/health', (req, res) => {
  let dbStatus = 'ok';
  try {
    db.prepare('SELECT 1').get();
  } catch (err) {
    dbStatus = 'unhealthy';
  }

  res.json({
    status: dbStatus === 'ok' ? 'ok' : 'error',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    database: dbStatus
  });
});

// ─────────────────────────────────────────────
//  USER AUTH ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/auth/signup — Create user account
app.post('/api/auth/signup', authLimiter, validate(signupSchema), async (req, res) => {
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
app.post('/api/auth/login', authLimiter, validate(loginSchema), async (req, res) => {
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
app.post('/api/auth/google', async (req, res) => {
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
  }

  res.json({
    success: true,
    token: user.token,
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, provider: user.provider },
    message: 'Google sign-in successful!'
  });
});

// GET /api/auth/me — Get current user
app.get('/api/auth/me', userAuth, (req, res) => {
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
app.patch('/api/user/profile', userAuth, validate(updateProfileSchema), (req, res) => {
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
app.post('/api/auth/forgot-password', authLimiter, validate(forgotPasswordSchema), async (req, res) => {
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
app.post('/api/auth/reset-password', authLimiter, validate(resetPasswordSchema), async (req, res) => {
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

// ─────────────────────────────────────────────
//  REGISTRATION ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/register  — submit registration (requires user auth)
app.post('/api/register', submitLimiter, userAuth, validate(registerSchema), (req, res) => {
  const { name, collegeId, college, year, email, phone, sports, accommodation } = req.body;

  const fees = calcFee(sports, accommodation);
  const registration = {
    id: uuidv4(),
    refId: generateRefId(),
    userId: req.user.id,
    name: name.trim(),
    collegeId: collegeId.trim(),
    college: college.trim(),
    year,
    email: email.toLowerCase().trim(),
    phone: phone.trim(),
    sports,
    accommodation: accommodation === 'yes',
    fees,
    status: 'pending_payment',
    registeredAt: new Date().toISOString()
  };

  try {
    insertRegistration(registration);
  } catch (err) {
    if (err.code === 'DUPLICATE_REGISTRATION') {
      return res.status(409).json({ success: false, errors: [err.message] });
    }
    throw err;
  }

  // Forward to Google Sheets (non-blocking)
  pushToSheets({
    type: 'registration',
    timestamp: registration.registeredAt,
    refId: registration.refId,
    name: registration.name,
    collegeId: registration.collegeId,
    college: registration.college,
    year: registration.year,
    email: registration.email,
    phone: registration.phone,
    sports: registration.sports.join(', '),
    accommodation: registration.accommodation ? 'Yes' : 'No',
    sportFee: fees.sportFee,
    accomFee: fees.accomFee,
    totalFee: fees.total,
    status: registration.status
  });

  // Send registration confirmation email (async, non-blocking)
  emailService.sendRegistrationEmail(req.user, registration);

  res.json({
    success: true,
    refId: registration.refId,
    name: registration.name,
    sports: registration.sports,
    fees: registration.fees,
    message: `Registration submitted! Your Reference ID is ${registration.refId}. Total payable: ₹${fees.total}.`
  });
});

// GET /api/registration/:refId  — lookup by ref ID
app.get('/api/registration/:refId', (req, res) => {
  const regRow = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(req.params.refId.toUpperCase());
  if (!regRow) return res.status(404).json({ success: false, message: 'Registration not found' });
  
  const reg = {
    id: regRow.id,
    refId: regRow.refId,
    userId: regRow.userId,
    name: regRow.name,
    collegeId: regRow.collegeId,
    college: regRow.college,
    year: regRow.year,
    email: regRow.email,
    phone: regRow.phone,
    sports: JSON.parse(regRow.sports),
    accommodation: regRow.accommodation === 1,
    fees: { sportFee: regRow.sportFee, accomFee: regRow.accomFee, total: regRow.totalFee },
    status: regRow.status,
    registeredAt: regRow.registeredAt
  };

  // Include payment status if exists
  const payment = db.prepare('SELECT * FROM payments WHERE UPPER(refId) = ?').get(reg.refId.toUpperCase());
  const paymentInfo = payment ? {
    paymentId: payment.paymentId,
    utr: payment.utr,
    amount: payment.amount,
    paymentStatus: payment.status,
    submittedAt: payment.submittedAt,
    verifiedAt: payment.verifiedAt
  } : null;

  res.json({ success: true, registration: reg, payment: paymentInfo });
});

// GET /api/registrations  — admin: list all
app.get('/api/registrations', adminAuth, (req, res) => {
  const sport = req.query.sport;
  let rows;
  if (sport) {
    const matchedSport = ALLOWED_SPORTS.find(s => s.toLowerCase() === sport.toLowerCase());
    if (!matchedSport) {
      return res.status(400).json({ success: false, message: 'Invalid sport filter parameter' });
    }
    rows = db.prepare('SELECT * FROM registrations WHERE sports LIKE ?').all(`%"${matchedSport}"%`);
  } else {
    rows = db.prepare('SELECT * FROM registrations').all();
  }
  
  const data = rows.map(r => ({
    id: r.id,
    refId: r.refId,
    userId: r.userId,
    name: r.name,
    collegeId: r.collegeId,
    college: r.college,
    year: r.year,
    email: r.email,
    phone: r.phone,
    sports: JSON.parse(r.sports),
    accommodation: r.accommodation === 1,
    fees: { sportFee: r.sportFee, accomFee: r.accomFee, total: r.totalFee },
    status: r.status,
    registeredAt: r.registeredAt
  }));

  res.json({ success: true, count: data.length, registrations: data });
});

// PATCH /api/registration/:refId/status  — admin: update status
app.patch('/api/registration/:refId/status', adminAuth, (req, res) => {
  const refId = req.params.refId.toUpperCase();
  const regRow = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId);
  if (!regRow) return res.status(404).json({ success: false, message: 'Not found' });

  const newStatus = req.body.status || regRow.status;
  db.prepare('UPDATE registrations SET status = ? WHERE UPPER(refId) = ?').run(newStatus, refId);

  const reg = {
    id: regRow.id,
    refId: regRow.refId,
    userId: regRow.userId,
    name: regRow.name,
    collegeId: regRow.collegeId,
    college: regRow.college,
    year: regRow.year,
    email: regRow.email,
    phone: regRow.phone,
    sports: JSON.parse(regRow.sports),
    accommodation: regRow.accommodation === 1,
    fees: { sportFee: regRow.sportFee, accomFee: regRow.accomFee, total: regRow.totalFee },
    status: newStatus,
    registeredAt: regRow.registeredAt
  };

  res.json({ success: true, registration: reg });
});

// DELETE /api/registration/:refId  — admin: delete
app.delete('/api/registration/:refId', adminAuth, (req, res) => {
  const refId = req.params.refId.toUpperCase();
  const result = db.prepare('DELETE FROM registrations WHERE UPPER(refId) = ?').run(refId);
  if (result.changes === 0) return res.status(404).json({ success: false, message: 'Not found' });
  res.json({ success: true, message: 'Registration deleted' });
});

// PATCH /api/registration/:refId/edit — User (add sports) or Admin (change anything) registration details
app.patch('/api/registration/:refId/edit', async (req, res) => {
  const adminToken = req.headers['x-admin-token'];
  const userToken = req.headers['x-user-token'];
  const refId = req.params.refId.toUpperCase();

  let isAdmin = false;
  let user = null;

  // Check admin auth first
  if (adminToken) {
    const session = db.prepare('SELECT * FROM admin_sessions WHERE token = ?').get(adminToken);
    if (session && Date.now() <= session.expiresAt) {
      isAdmin = true;
    }
  }

  // If not admin, check user auth
  if (!isAdmin) {
    if (!userToken) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    user = db.prepare('SELECT * FROM users WHERE token = ?').get(userToken);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Session expired. Please login again.' });
    }
  }

  // Retrieve registration
  const reg = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId);
  if (!reg) {
    return res.status(404).json({ success: false, message: 'Registration not found' });
  }

  if (isAdmin) {
    // ── ADMIN UPDATE FLOW ──
    const validationResult = adminEditRegistrationSchema.safeParse(req.body);
    if (!validationResult.success) {
      const errors = [...new Set(validationResult.error.errors.map(err => err.message))];
      return res.status(400).json({ success: false, errors });
    }

    const { name, collegeId, college, year, email, phone, sports, accommodation } = validationResult.data;

    // Check email uniqueness if email is changed
    if (email && email.toLowerCase() !== reg.email.toLowerCase()) {
      const dup = db.prepare('SELECT * FROM registrations WHERE LOWER(email) = LOWER(?) AND UPPER(refId) != ?').get(email, refId);
      if (dup) {
        return res.status(409).json({ success: false, errors: [`Email already registered by another user. Ref ID: ${dup.refId}`] });
      }
    }

    const updatedName = name !== undefined ? name.trim() : reg.name;
    const updatedCollegeId = collegeId !== undefined ? collegeId.trim() : reg.collegeId;
    const updatedCollege = college !== undefined ? college.trim() : reg.college;
    const updatedYear = year !== undefined ? year : reg.year;
    const updatedEmail = email !== undefined ? email.toLowerCase().trim() : reg.email;
    const updatedPhone = phone !== undefined ? phone.trim() : reg.phone;

    let updatedSports = reg.sports;
    let updatedAccommodation = reg.accommodation;

    if (sports !== undefined) {
      updatedSports = JSON.stringify(sports);
    }
    if (accommodation !== undefined) {
      updatedAccommodation = accommodation === 'yes' ? 1 : 0;
    }

    // Recalculate fees if sports or accommodation changed
    let updatedSportFee = reg.sportFee;
    let updatedAccomFee = reg.accomFee;
    let updatedTotalFee = reg.totalFee;

    if (sports !== undefined || accommodation !== undefined) {
      const parsedSports = sports !== undefined ? sports : JSON.parse(reg.sports);
      const parsedAccom = accommodation !== undefined ? accommodation : (reg.accommodation === 1 ? 'yes' : 'no');
      const newFees = calcFee(parsedSports, parsedAccom);
      updatedSportFee = newFees.sportFee;
      updatedAccomFee = newFees.accomFee;
      updatedTotalFee = newFees.total;
    }

    try {
      db.prepare(`
        UPDATE registrations 
        SET name = ?, collegeId = ?, college = ?, year = ?, email = ?, phone = ?, sports = ?, accommodation = ?, sportFee = ?, accomFee = ?, totalFee = ?
        WHERE UPPER(refId) = ?
      `).run(
        updatedName,
        updatedCollegeId,
        updatedCollege,
        updatedYear,
        updatedEmail,
        updatedPhone,
        updatedSports,
        updatedAccommodation,
        updatedSportFee,
        updatedAccomFee,
        updatedTotalFee,
        refId
      );

      const updatedReg = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId);
      res.json({
        success: true,
        registration: {
          ...updatedReg,
          sports: JSON.parse(updatedReg.sports),
          accommodation: updatedReg.accommodation === 1,
          fees: { sportFee: updatedReg.sportFee, accomFee: updatedReg.accomFee, total: updatedReg.totalFee }
        },
        message: 'Registration updated successfully by Admin!'
      });
    } catch (err) {
      logger.error(`[Admin Update Registration] Failed: ${err.message}`, { error: err });
      res.status(500).json({ success: false, message: 'Failed to update registration' });
    }

  } else {
    // ── USER UPDATE FLOW (ONLY ADD SPORTS) ──
    // Check ownership
    if (reg.userId !== user.id && reg.email.toLowerCase() !== user.email.toLowerCase()) {
      return res.status(403).json({ success: false, message: 'This registration does not belong to you' });
    }

    // Enforce status check (cannot add sports to confirmed or payment_submitted registrations)
    if (reg.status === 'confirmed' || reg.status === 'payment_submitted') {
      return res.status(400).json({ success: false, errors: ['Cannot edit sports after payment has been submitted or confirmed.'] });
    }

    const validationResult = userEditRegistrationSchema.safeParse(req.body);
    if (!validationResult.success) {
      const errors = [...new Set(validationResult.error.errors.map(err => err.message))];
      return res.status(400).json({ success: false, errors });
    }

    const { sports } = validationResult.data;
    const existingSports = JSON.parse(reg.sports);

    // Make sure new sports array contains all existing sports
    const hasAllExisting = existingSports.every(s => sports.includes(s));
    if (!hasAllExisting) {
      return res.status(400).json({ success: false, errors: ['Users can only add new sports. Existing sports cannot be removed.'] });
    }

    const newFees = calcFee(sports, reg.accommodation === 1 ? 'yes' : 'no');

    try {
      db.prepare(`
        UPDATE registrations
        SET sports = ?, sportFee = ?, totalFee = ?
        WHERE UPPER(refId) = ?
      `).run(
        JSON.stringify(sports),
        newFees.sportFee,
        newFees.total,
        refId
      );

      const updatedReg = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId);
      res.json({
        success: true,
        registration: {
          ...updatedReg,
          sports: JSON.parse(updatedReg.sports),
          accommodation: updatedReg.accommodation === 1,
          fees: { sportFee: updatedReg.sportFee, accomFee: updatedReg.accomFee, total: updatedReg.totalFee }
        },
        message: 'Sports added successfully!'
      });
    } catch (err) {
      logger.error(`[User Update Registration] Failed: ${err.message}`, { error: err });
      res.status(500).json({ success: false, message: 'Failed to update sports' });
    }
  }
});

// ─────────────────────────────────────────────
//  PAYMENT ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/payment/submit — Submit payment proof (requires user auth)
app.post('/api/payment/submit', submitLimiter, userAuth, upload.single('screenshot'), validate(paymentSubmitSchema), (req, res) => {
  const { refId, utr, amount, mode, paymentDate } = req.body;

  // Verify registration exists and belongs to user
  const regRow = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId.toUpperCase());
  if (!regRow) {
    if (req.file && req.file.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    return res.status(404).json({ success: false, message: 'Registration not found' });
  }
  
  const reg = {
    id: regRow.id,
    refId: regRow.refId,
    userId: regRow.userId,
    name: regRow.name,
    collegeId: regRow.collegeId,
    college: regRow.college,
    year: regRow.year,
    email: regRow.email,
    phone: regRow.phone,
    sports: JSON.parse(regRow.sports),
    accommodation: regRow.accommodation === 1,
    fees: { sportFee: regRow.sportFee, accomFee: regRow.accomFee, total: regRow.totalFee },
    status: regRow.status,
    registeredAt: regRow.registeredAt
  };

  if (reg.email !== req.user.email) {
    if (req.file && req.file.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    return res.status(403).json({ success: false, message: 'This registration does not belong to you' });
  }

  if (!req.file) {
    return res.status(400).json({ success: false, errors: ['Payment screenshot is mandatory. Please upload.'] });
  }

  const paymentId = req.paymentId || 'PAY-' + Math.random().toString(36).toUpperCase().substr(2, 8);
  const screenshotPath = req.file.path;

  const payment = {
    id: uuidv4(),
    paymentId,
    refId: refId.toUpperCase(),
    userId: req.user.id,
    utr: utr.trim(),
    amount: Number(amount),
    mode,
    paymentDate,
    screenshotPath, // File path on disk (not base64)
    status: 'pending_verification',
    submittedAt: new Date().toISOString(),
    verifiedAt: null,
    verifiedBy: null
  };

  try {
    insertPayment(payment, reg.status);
    payment.status = reg.status === 'confirmed' ? 'confirmed' : 'payment_submitted';
  } catch (err) {
    if (screenshotPath && fs.existsSync(screenshotPath)) {
      try { fs.unlinkSync(screenshotPath); } catch (e) {}
    }
    if (err.code === 'DUPLICATE_PAYMENT') {
      return res.status(409).json({ success: false, message: err.message });
    }
    throw err;
  }

  // Forward to Google Sheets (non-blocking)
  pushToSheets({
    type: 'payment',
    timestamp: payment.submittedAt,
    paymentId: payment.paymentId,
    refId: payment.refId,
    name: reg.name,
    utr: payment.utr,
    amount: payment.amount,
    mode: payment.mode,
    paymentDate: payment.paymentDate,
    status: payment.status
  });

  res.json({
    success: true,
    paymentId: payment.paymentId,
    status: payment.status,
    message: 'Payment details submitted successfully! Our team will verify within 24-48 hours.'
  });
});

// GET /api/payment/:refId — Get payment status
app.get('/api/payment/:refId', userAuth, (req, res) => {
  const payment = db.prepare('SELECT * FROM payments WHERE UPPER(refId) = ?').get(req.params.refId.toUpperCase());
  if (!payment) return res.json({ success: true, payment: null, message: 'No payment found for this registration' });

  res.json({
    success: true,
    payment: {
      paymentId: payment.paymentId,
      refId: payment.refId,
      utr: payment.utr,
      amount: payment.amount,
      mode: payment.mode,
      paymentDate: payment.paymentDate,
      status: payment.status,
      submittedAt: payment.submittedAt,
      verifiedAt: payment.verifiedAt
    }
  });
});

// PATCH /api/payment/:refId/verify — Admin: verify/reject payment
app.patch('/api/payment/:refId/verify', adminAuth, (req, res) => {
  const refId = req.params.refId.toUpperCase();
  const payment = db.prepare('SELECT * FROM payments WHERE UPPER(refId) = ?').get(refId);
  if (!payment) return res.status(404).json({ success: false, message: 'Payment not found' });

  const { status } = req.body; // 'verified' or 'rejected'
  if (!['verified', 'rejected'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Status must be "verified" or "rejected"' });
  }

  const verifiedAt = new Date().toISOString();
  const verifiedBy = 'admin';

  db.prepare('UPDATE payments SET status = ?, verifiedAt = ?, verifiedBy = ? WHERE UPPER(refId) = ?').run(
    status,
    verifiedAt,
    verifiedBy,
    refId
  );

  // Update registration status accordingly
  const regRow = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId);
  if (regRow) {
    const regStatus = status === 'verified' ? 'confirmed' : 'payment_rejected';
    db.prepare('UPDATE registrations SET status = ? WHERE UPPER(refId) = ?').run(regStatus, refId);

    // Send payment update email (async, non-blocking)
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(regRow.userId);
    if (user) {
      if (status === 'verified') {
        emailService.sendPaymentVerifiedEmail(user, payment);
      } else {
        emailService.sendPaymentRejectedEmail(user, payment);
      }
    }
  }

  res.json({ 
    success: true, 
    payment: {
      ...payment,
      status,
      verifiedAt,
      verifiedBy
    }, 
    message: `Payment ${status} successfully` 
  });
});

// GET /api/payments — Admin: list all payments
app.get('/api/payments', adminAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM payments').all();
  res.json({
    success: true,
    count: rows.length,
    payments: rows.map(p => ({
      ...p,
      screenshotPath: p.screenshotPath ? '[screenshot on disk]' : null
    }))
  });
});

// GET /api/payment/:refId/screenshot — Admin: get payment screenshot from disk
app.get('/api/payment/:refId/screenshot', adminAuth, (req, res) => {
  const payment = db.prepare('SELECT * FROM payments WHERE UPPER(refId) = ?').get(req.params.refId.toUpperCase());
  if (!payment || !payment.screenshotPath) {
    return res.status(404).json({ success: false, message: 'Screenshot not found' });
  }

  // Resolve paths to verify bounds and prevent directory traversal / arbitrary file read
  const resolvedPath = path.resolve(payment.screenshotPath);
  const resolvedUploadsDir = path.resolve(UPLOADS_DIR);

  if (!resolvedPath.startsWith(resolvedUploadsDir + path.sep)) {
    logger.warn(`[Security] Path traversal attempt detected on payment refId: ${req.params.refId}. Path: ${payment.screenshotPath}`);
    return res.status(403).json({ success: false, message: 'Access denied: invalid file path' });
  }

  // Read file from disk and send as image
  try {
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ success: false, message: 'Screenshot file missing from disk' });
    }
    const ext = path.extname(resolvedPath).slice(1) || 'png';
    const imageBuffer = fs.readFileSync(resolvedPath);
    const base64 = `data:image/${ext};base64,${imageBuffer.toString('base64')}`;
    res.json({ success: true, screenshotData: base64 });
  } catch (err) {
    logger.error(`[Upload] Failed to read screenshot: ${err.message}`, { error: err });
    res.status(500).json({ success: false, message: 'Failed to read screenshot' });
  }
});

// ─────────────────────────────────────────────
//  CONTACT ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/contact  — submit enquiry
app.post('/api/contact', submitLimiter, validate(contactSchema), (req, res) => {
  const { name, email, queryType, message } = req.body;

  const contact = {
    id: uuidv4(),
    ticketId: 'TKT-' + Math.random().toString(36).toUpperCase().substr(2, 6),
    name: name.trim(),
    email: email.toLowerCase().trim(),
    queryType: queryType || 'General Enquiry',
    message: message.trim(),
    status: 'open',
    submittedAt: new Date().toISOString()
  };

  db.prepare(`
    INSERT INTO contacts (id, ticketId, name, email, queryType, message, status, submittedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    contact.id,
    contact.ticketId,
    contact.name,
    contact.email,
    contact.queryType,
    contact.message,
    contact.status,
    contact.submittedAt
  );

  // Forward to Google Sheets (non-blocking)
  pushToSheets({
    type: 'contact',
    timestamp: contact.submittedAt,
    ticketId: contact.ticketId,
    name: contact.name,
    email: contact.email,
    queryType: contact.queryType,
    message: contact.message,
    status: contact.status
  });

  res.json({
    success: true,
    ticketId: contact.ticketId,
    message: `Message received! Ticket ID: ${contact.ticketId}. We'll reply within 24 hours.`
  });
});

// GET /api/contacts  — admin: list all contacts
app.get('/api/contacts', adminAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM contacts').all();
  res.json({ success: true, count: rows.length, contacts: rows });
});

// PATCH /api/contact/:ticketId/status
app.patch('/api/contact/:ticketId/status', adminAuth, (req, res) => {
  const ticketId = req.params.ticketId.toUpperCase();
  const contactRow = db.prepare('SELECT * FROM contacts WHERE UPPER(ticketId) = ?').get(ticketId);
  if (!contactRow) return res.status(404).json({ success: false, message: 'Ticket not found' });
  
  const newStatus = req.body.status || contactRow.status;
  db.prepare('UPDATE contacts SET status = ? WHERE UPPER(ticketId) = ?').run(newStatus, ticketId);

  res.json({ 
    success: true, 
    contact: {
      ...contactRow,
      status: newStatus
    }
  });
});

// ─────────────────────────────────────────────
//  STATS ENDPOINT
// ─────────────────────────────────────────────
app.get('/api/stats', adminAuth, (req, res) => {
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

  res.json({
    success: true,
    stats: {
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
    }
  });
});

// ─────────────────────────────────────────────
//  ADMIN AUTH
// ─────────────────────────────────────────────
const ADMIN_SESSION_TTL = 24 * 60 * 60 * 1000; // 24 hours

app.post('/api/admin/login', authLimiter, (req, res) => {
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
app.post('/api/admin/logout', (req, res) => {
  const token = req.headers['x-admin-token'];
  db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
  res.json({ success: true, message: 'Logged out successfully' });
});

// ─────────────────────────────────────────────
//  SERVE FRONTEND
// ─────────────────────────────────────────────
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.get('/', (req, res) => res.sendFile('index.html', { root: PUBLIC_DIR }));
app.get('/admin', (req, res) => res.sendFile('admin.html', { root: PUBLIC_DIR }));

// Catch-all route to serve the 404 page
app.use((req, res) => {
  res.status(404).sendFile('404.html', { root: PUBLIC_DIR });
});

// ─────────────────────────────────────────────
//  GLOBAL ERROR HANDLING MIDDLEWARE
// ─────────────────────────────────────────────
app.use((err, req, res, next) => {
  logger.error(`[Unhandled Error] ${err.message}`, {
    stack: err.stack,
    url: req.originalUrl,
    method: req.method,
    ip: req.ip
  });



  // Handle Multer errors specially
  if (err instanceof multer.MulterError || err.message === 'Only image files are allowed!') {
    let msg = err.message;
    if (err.code === 'LIMIT_FILE_SIZE') {
      msg = 'File size too large. Max limit is 5MB.';
    }
    return res.status(400).json({
      success: false,
      message: msg
    });
  }

  res.status(err.status || 500).json({
    success: false,
    message: isProd ? 'Internal Server Error' : err.message,
    ...(isProd ? {} : { stack: err.stack })
  });
});

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => logger.info(`QUASAR 2026 Server running at http://localhost:${PORT}`, { port: PORT }));

// ─────────────────────────────────────────────
//  GRACEFUL SHUTDOWN
// ─────────────────────────────────────────────
function handleShutdown(signal) {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  // Stop accepting new connections
  server.close(() => {
    logger.info('HTTP server closed.');

    // Close SQLite database connection
    try {
      db.close();
      logger.info('SQLite database connection closed.');
    } catch (err) {
      logger.error('Error closing SQLite database during shutdown:', { error: err });
    }

    logger.info('Graceful shutdown complete. Exiting.');
    process.exit(0);
  });

  // Force shutdown after 10 seconds safety window
  setTimeout(() => {
    logger.error('Could not close open connections in time. Forcefully exiting.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

module.exports = app;