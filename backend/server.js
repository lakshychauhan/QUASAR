require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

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
    console.log(`[Sheets] ✓ Pushed ${payload.type} to Google Sheet`);
  } catch (err) {
    console.error('[Sheets] ✗ Failed to push to Google Sheet:', err.message);
  }
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' })); // Increased for screenshot uploads
app.use(express.static(path.join(__dirname, '../public')));

// ── Allowed sports (only 8) ──
const ALLOWED_SPORTS = [
  'Cricket', 'Football', 'Volleyball', 'Basketball',
  'Kabaddi', 'Badminton', 'Athletics', 'Table Tennis'
];

// ── In-memory data store (replace with DB in production) ──
const db = {
  registrations: [],
  contacts: [],
  users: [],
  payments: [],
  admins: [{ username: 'admin', password: 'quasar@2026', role: 'superadmin' }]
};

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
  
  const user = db.users.find(u => u.token === token);
  if (!user) return res.status(401).json({ success: false, message: 'Session expired. Please login again.' });
  
  req.user = user;
  next();
}

// ─────────────────────────────────────────────
//  USER AUTH ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/auth/signup — Create user account
app.post('/api/auth/signup', (req, res) => {
  const { name, email, phone, password } = req.body;

  const errors = [];
  if (!name?.trim()) errors.push('Full name is required');
  if (!email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) errors.push('Valid email is required');
  if (!phone?.match(/^[+\d\s-]{7,15}$/)) errors.push('Valid phone number is required');
  if (!password || password.length < 6) errors.push('Password must be at least 6 characters');

  if (errors.length) return res.status(400).json({ success: false, errors });

  // Check duplicate
  const existing = db.users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (existing) return res.status(409).json({
    success: false,
    errors: ['An account with this email already exists. Please login.']
  });

  const token = generateUserToken(email);
  const user = {
    id: uuidv4(),
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: phone.trim(),
    password, // In production, use bcrypt
    token,
    provider: 'email',
    createdAt: new Date().toISOString()
  };

  db.users.push(user);

  res.json({
    success: true,
    token,
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, provider: user.provider },
    message: 'Account created successfully! Welcome to QUASAR 2026.'
  });
});

// POST /api/auth/login — Authenticate user
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, errors: ['Email and password are required'] });
  }

  const user = db.users.find(u => u.email.toLowerCase() === email.toLowerCase() && u.password === password);
  if (!user) return res.status(401).json({ success: false, message: 'Invalid email or password' });

  // Refresh token
  user.token = generateUserToken(email);

  res.json({
    success: true,
    token: user.token,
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

  let user = db.users.find(u => u.email.toLowerCase() === email.toLowerCase());

  if (user) {
    // Existing user — update token
    user.token = generateUserToken(email);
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
    db.users.push(user);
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
  const registrations = db.registrations.filter(r => r.email === user.email);
  const payments = db.payments.filter(p => registrations.some(r => r.refId === p.refId));

  res.json({
    success: true,
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, provider: user.provider },
    registrations: registrations.map(r => ({ refId: r.refId, sports: r.sports, fees: r.fees, status: r.status })),
    payments: payments.map(p => ({ refId: p.refId, utr: p.utr, amount: p.amount, status: p.status }))
  });
});

// ─────────────────────────────────────────────
//  REGISTRATION ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/register  — submit registration (requires user auth)
app.post('/api/register', userAuth, (req, res) => {
  const { name, collegeId, college, year, email, phone, sports, accommodation } = req.body;

  // Basic validation
  const errors = [];
  if (!name?.trim())       errors.push('Full name is required');
  if (!collegeId?.trim())  errors.push('College ID is required');
  if (!college?.trim())    errors.push('College name is required');
  if (!year)               errors.push('Year of study is required');
  if (!email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) errors.push('Valid email is required');
  if (!phone?.match(/^[+\d\s-]{7,15}$/))            errors.push('Valid phone number is required');
  if (!sports?.length)     errors.push('Select at least one sport');

  // Validate sports are allowed
  if (sports?.length) {
    const invalid = sports.filter(s => !ALLOWED_SPORTS.includes(s));
    if (invalid.length) errors.push(`Invalid sport(s): ${invalid.join(', ')}`);
  }

  if (errors.length) return res.status(400).json({ success: false, errors });

  // Check duplicate
  const dup = db.registrations.find(r => r.email.toLowerCase() === email.toLowerCase());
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

  db.registrations.push(registration);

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
  const reg = db.registrations.find(r => r.refId === req.params.refId.toUpperCase());
  if (!reg) return res.status(404).json({ success: false, message: 'Registration not found' });
  // Include payment status if exists
  const payment = db.payments.find(p => p.refId === reg.refId);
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
  const data = sport
    ? db.registrations.filter(r => r.sports.includes(sport))
    : db.registrations;
  res.json({ success: true, count: data.length, registrations: data });
});

// PATCH /api/registration/:refId/status  — admin: update status
app.patch('/api/registration/:refId/status', adminAuth, (req, res) => {
  const reg = db.registrations.find(r => r.refId === req.params.refId.toUpperCase());
  if (!reg) return res.status(404).json({ success: false, message: 'Not found' });
  reg.status = req.body.status || reg.status;
  res.json({ success: true, registration: reg });
});

// DELETE /api/registration/:refId  — admin: delete
app.delete('/api/registration/:refId', adminAuth, (req, res) => {
  const idx = db.registrations.findIndex(r => r.refId === req.params.refId.toUpperCase());
  if (idx === -1) return res.status(404).json({ success: false, message: 'Not found' });
  db.registrations.splice(idx, 1);
  res.json({ success: true, message: 'Registration deleted' });
});

// ─────────────────────────────────────────────
//  PAYMENT ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/payment/submit — Submit payment proof (requires user auth)
app.post('/api/payment/submit', userAuth, (req, res) => {
  const { refId, utr, amount, mode, paymentDate, screenshotData } = req.body;

  const errors = [];
  if (!refId?.trim()) errors.push('Registration Reference ID is required');
  if (!utr?.trim()) errors.push('UTR/Transaction ID is required');
  if (!amount || isNaN(amount) || Number(amount) <= 0) errors.push('Valid payment amount is required');
  if (!mode) errors.push('Payment mode is required');
  if (!paymentDate) errors.push('Payment date is required');
  if (!screenshotData) errors.push('Payment screenshot is mandatory');

  if (errors.length) return res.status(400).json({ success: false, errors });

  // Verify registration exists and belongs to user
  const reg = db.registrations.find(r => r.refId === refId.toUpperCase());
  if (!reg) return res.status(404).json({ success: false, message: 'Registration not found' });
  if (reg.email !== req.user.email) {
    return res.status(403).json({ success: false, message: 'This registration does not belong to you' });
  }

  // Check for existing payment
  const existingPayment = db.payments.find(p => p.refId === refId.toUpperCase());
  if (existingPayment) {
    return res.status(409).json({
      success: false,
      message: `Payment already submitted for this registration. Status: ${existingPayment.status}`
    });
  }

  const payment = {
    id: uuidv4(),
    paymentId: 'PAY-' + Math.random().toString(36).toUpperCase().substr(2, 8),
    refId: refId.toUpperCase(),
    userId: req.user.id,
    utr: utr.trim(),
    amount: Number(amount),
    mode,
    paymentDate,
    screenshotData, // Base64 encoded image
    status: 'pending_verification',
    submittedAt: new Date().toISOString(),
    verifiedAt: null,
    verifiedBy: null
  };

  db.payments.push(payment);

  // Update registration status (don't overwrite admin confirmations)
  if (reg.status !== 'confirmed') {
    reg.status = 'payment_submitted';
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
  const payment = db.payments.find(p => p.refId === req.params.refId.toUpperCase());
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
  const payment = db.payments.find(p => p.refId === req.params.refId.toUpperCase());
  if (!payment) return res.status(404).json({ success: false, message: 'Payment not found' });

  const { status } = req.body; // 'verified' or 'rejected'
  if (!['verified', 'rejected'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Status must be "verified" or "rejected"' });
  }

  payment.status = status;
  payment.verifiedAt = new Date().toISOString();
  payment.verifiedBy = 'admin';

  // Update registration status accordingly
  const reg = db.registrations.find(r => r.refId === payment.refId);
  if (reg) {
    reg.status = status === 'verified' ? 'confirmed' : 'payment_rejected';
  }

  res.json({ success: true, payment, message: `Payment ${status} successfully` });
});

// GET /api/payments — Admin: list all payments
app.get('/api/payments', adminAuth, (req, res) => {
  res.json({
    success: true,
    count: db.payments.length,
    payments: db.payments.map(p => ({
      ...p,
      screenshotData: p.screenshotData ? '[screenshot attached]' : null // Don't send full base64 in list
    }))
  });
});

// GET /api/payment/:refId/screenshot — Admin: get payment screenshot
app.get('/api/payment/:refId/screenshot', adminAuth, (req, res) => {
  const payment = db.payments.find(p => p.refId === req.params.refId.toUpperCase());
  if (!payment || !payment.screenshotData) {
    return res.status(404).json({ success: false, message: 'Screenshot not found' });
  }
  res.json({ success: true, screenshotData: payment.screenshotData });
});

// ─────────────────────────────────────────────
//  CONTACT ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/contact  — submit enquiry
app.post('/api/contact', (req, res) => {
  const { name, email, queryType, message } = req.body;

  const errors = [];
  if (!name?.trim())    errors.push('Name is required');
  if (!email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) errors.push('Valid email is required');
  if (!message?.trim()) errors.push('Message is required');
  if (errors.length) return res.status(400).json({ success: false, errors });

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

  db.contacts.push(contact);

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
  res.json({ success: true, count: db.contacts.length, contacts: db.contacts });
});

// PATCH /api/contact/:ticketId/status
app.patch('/api/contact/:ticketId/status', adminAuth, (req, res) => {
  const c = db.contacts.find(c => c.ticketId === req.params.ticketId.toUpperCase());
  if (!c) return res.status(404).json({ success: false, message: 'Ticket not found' });
  c.status = req.body.status || c.status;
  res.json({ success: true, contact: c });
});

// ─────────────────────────────────────────────
//  STATS ENDPOINT
// ─────────────────────────────────────────────
app.get('/api/stats', adminAuth, (req, res) => {
  const regs = db.registrations;
  const sportCounts = {};
  regs.forEach(r => r.sports.forEach(s => { sportCounts[s] = (sportCounts[s] || 0) + 1; }));
  const totalRevenue = regs.reduce((sum, r) => sum + r.fees.total, 0);

  res.json({
    success: true,
    stats: {
      totalRegistrations: regs.length,
      pendingPayment: regs.filter(r => r.status === 'pending_payment').length,
      paymentSubmitted: regs.filter(r => r.status === 'payment_submitted').length,
      confirmed: regs.filter(r => r.status === 'confirmed').length,
      withAccommodation: regs.filter(r => r.accommodation).length,
      totalRevenue,
      sportBreakdown: sportCounts,
      openTickets: db.contacts.filter(c => c.status === 'open').length,
      totalUsers: db.users.length,
      totalPayments: db.payments.length,
      verifiedPayments: db.payments.filter(p => p.status === 'verified').length,
      pendingVerification: db.payments.filter(p => p.status === 'pending_verification').length
    }
  });
});

// ─────────────────────────────────────────────
//  ADMIN AUTH
// ─────────────────────────────────────────────
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  const admin = db.admins.find(a => a.username === username && a.password === password);
  if (!admin) return res.status(401).json({ success: false, message: 'Invalid credentials' });
  // Simple token (use JWT in production)
  const token = Buffer.from(`${username}:${Date.now()}`).toString('base64');
  res.json({ success: true, token, role: admin.role, message: 'Login successful' });
});

// Middleware
function adminAuth(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
  next(); // In production, verify JWT here
}

// ─────────────────────────────────────────────
//  SERVE FRONTEND
// ─────────────────────────────────────────────
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.get('/', (req, res) => res.sendFile('index.html', { root: PUBLIC_DIR }));
app.get('/admin', (req, res) => res.sendFile('admin.html', { root: PUBLIC_DIR }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`\n🚀 QUASAR 2026 Server running at http://localhost:${PORT}\n`));

module.exports = app;