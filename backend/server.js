require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const logger = require('./logger');

// ── Ensure uploads directory exists ──
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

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

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://accounts.google.com", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "https://unpkg.com"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
      imgSrc: ["'self'", "data:", "https://*.googleusercontent.com", "https://images.unsplash.com", "https://*.unsplash.com"],
      frameSrc: ["'self'", "https://accounts.google.com"],
      connectSrc: ["'self'", "https://accounts.google.com"]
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

  // Verify Content-Type is JSON (browsers can't send cross-origin JSON without CORS preflight)
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('application/json')) {
    return res.status(403).json({ success: false, message: 'Invalid Content-Type — JSON required' });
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
  max: 5,                   // 5 attempts per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please try again after 15 minutes.' }
});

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
  contactSchema
} = require('./validation');

// ── Database persistence ──
const db = require('./database');

// ─────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────
function generateRefId() {
  return 'QSR-' + Math.random().toString(36).toUpperCase().substr(2, 8);
}

function generateUserToken(email) {
  return Buffer.from(`user:${email}:${Date.now()}`).toString('base64');
}

function calcFee(sports, accommodation) {
  const sportFee = (sports?.length || 0) * 800;
  const accomFee = accommodation === 'yes' ? 500 : 0;
  return { sportFee, accomFee, total: sportFee + accomFee };
}

// ─────────────────────────────────────────────
//  USER AUTH MIDDLEWARE
// ─────────────────────────────────────────────
function userAuth(req, res, next) {
  const token = req.headers['x-user-token'];
  if (!token) return res.status(401).json({ success: false, message: 'Please login to continue' });
  
  const user = db.prepare('SELECT * FROM users WHERE token = ?').get(token);
  if (!user) return res.status(401).json({ success: false, message: 'Session expired. Please login again.' });
  
  req.user = user;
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
  const token = generateUserToken(email);
  const user = {
    id: uuidv4(),
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: phone.trim(),
    password: hashedPassword,
    token,
    provider: 'email',
    createdAt: new Date().toISOString()
  };

  db.prepare(`
    INSERT INTO users (id, name, email, phone, password, token, provider, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(user.id, user.name, user.email, user.phone, user.password, user.token, user.provider, user.createdAt);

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

  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
  if (!user || !user.password || !await bcrypt.compare(password, user.password)) {
    return res.status(401).json({ success: false, message: 'Invalid email or password' });
  }

  // Refresh token
  const token = generateUserToken(email);
  db.prepare('UPDATE users SET token = ? WHERE id = ?').run(token, user.id);

  res.json({
    success: true,
    token: token,
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, provider: user.provider },
    message: 'Login successful! Welcome back.'
  });
});

// POST /api/auth/google — Google Sign-In
app.post('/api/auth/google', (req, res) => {
  const { name, email, googleId } = req.body;

  if (!email || !name) {
    return res.status(400).json({ success: false, errors: ['Google account info is required'] });
  }

  let user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);

  if (user) {
    // Existing user — update token
    const token = generateUserToken(email);
    db.prepare('UPDATE users SET token = ?, googleId = ? WHERE id = ?').run(token, googleId, user.id);
    user.token = token;
    user.googleId = googleId;
  } else {
    // New user via Google
    const token = generateUserToken(email);
    user = {
      id: uuidv4(),
      name: name.trim(),
      email: email.toLowerCase().trim(),
      phone: '',
      password: null,
      googleId,
      token,
      provider: 'google',
      createdAt: new Date().toISOString()
    };
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password, googleId, token, provider, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(user.id, user.name, user.email, user.phone, user.password, user.googleId, user.token, user.provider, user.createdAt);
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

// ─────────────────────────────────────────────
//  REGISTRATION ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/register  — submit registration (requires user auth)
app.post('/api/register', submitLimiter, userAuth, validate(registerSchema), (req, res) => {
  const { name, collegeId, college, year, email, phone, sports, accommodation } = req.body;

  // Check duplicate
  const dup = db.prepare('SELECT * FROM registrations WHERE LOWER(email) = LOWER(?)').get(email);
  if (dup) return res.status(409).json({
    success: false,
    errors: [`Email already registered. Your Ref ID: ${dup.refId}`]
  });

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
    rows = db.prepare('SELECT * FROM registrations WHERE sports LIKE ?').all(`%"${sport}"%`);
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

// ─────────────────────────────────────────────
//  PAYMENT ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/payment/submit — Submit payment proof (requires user auth)
app.post('/api/payment/submit', submitLimiter, userAuth, validate(paymentSubmitSchema), (req, res) => {
  const { refId, utr, amount, mode, paymentDate, screenshotData } = req.body;

  // Verify registration exists and belongs to user
  const regRow = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId.toUpperCase());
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

  if (reg.email !== req.user.email) {
    return res.status(403).json({ success: false, message: 'This registration does not belong to you' });
  }

  // Check for existing payment
  const existingPayment = db.prepare('SELECT * FROM payments WHERE UPPER(refId) = ?').get(refId.toUpperCase());
  if (existingPayment) {
    return res.status(409).json({
      success: false,
      message: `Payment already submitted for this registration. Status: ${existingPayment.status}`
    });
  }

  // Save screenshot to disk instead of keeping in memory
  const paymentId = 'PAY-' + Math.random().toString(36).toUpperCase().substr(2, 8);
  let screenshotPath = null;
  try {
    // Extract mime type and raw base64 data
    const matches = screenshotData.match(/^data:image\/(\w+);base64,(.+)$/);
    const ext = matches ? matches[1] : 'png';
    const base64Data = matches ? matches[2] : screenshotData;
    const filename = `${paymentId}.${ext}`;
    screenshotPath = path.join(UPLOADS_DIR, filename);
    fs.writeFileSync(screenshotPath, Buffer.from(base64Data, 'base64'));
  } catch (err) {
    logger.error(`[Upload] Failed to save screenshot: ${err.message}`, { error: err });
    return res.status(500).json({ success: false, message: 'Failed to save payment screenshot' });
  }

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

  // Update registration status (don't overwrite admin confirmations)
  if (reg.status !== 'confirmed') {
    db.prepare('UPDATE registrations SET status = ? WHERE UPPER(refId) = ?').run('payment_submitted', refId.toUpperCase());
    payment.status = 'payment_submitted'; // update memory object for log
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

  // Read file from disk and send as image
  try {
    if (!fs.existsSync(payment.screenshotPath)) {
      return res.status(404).json({ success: false, message: 'Screenshot file missing from disk' });
    }
    const ext = path.extname(payment.screenshotPath).slice(1) || 'png';
    const imageBuffer = fs.readFileSync(payment.screenshotPath);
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
  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin || !bcrypt.compareSync(password, admin.password)) {
    return res.status(401).json({ success: false, message: 'Invalid credentials' });
  }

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

// Middleware — verify admin token against session store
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

  const isProd = process.env.NODE_ENV === 'production';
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