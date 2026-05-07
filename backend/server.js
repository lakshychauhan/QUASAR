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
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// ── In-memory data store (replace with DB in production) ──
const db = {
  registrations: [],
  contacts: [],
  admins: [{ username: 'admin', password: 'quasar@2026', role: 'superadmin' }]
};

// ─────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────
function generateRefId() {
  return 'QSR-' + Math.random().toString(36).toUpperCase().substr(2, 8);
}

function calcFee(sports, accommodation) {
  const sportFee = (sports?.length || 0) * 800;
  const accomFee = accommodation === 'yes' ? 500 : 0;
  return { sportFee, accomFee, total: sportFee + accomFee };
}

// ─────────────────────────────────────────────
//  REGISTRATION ENDPOINTS
// ─────────────────────────────────────────────

// POST /api/register  — submit registration
app.post('/api/register', (req, res) => {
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
  res.json({ success: true, registration: reg });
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
      confirmed: regs.filter(r => r.status === 'confirmed').length,
      withAccommodation: regs.filter(r => r.accommodation).length,
      totalRevenue,
      sportBreakdown: sportCounts,
      openTickets: db.contacts.filter(c => c.status === 'open').length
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