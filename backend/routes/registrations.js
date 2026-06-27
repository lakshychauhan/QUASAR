const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

const db = require('../database');
const logger = require('../logger');
const emailService = require('../email');
const { userAuth, adminAuth } = require('../middleware/auth');
const { submitLimiter } = require('../middleware/rateLimiter');
const {
  generateRefId,
  calcFee,
  insertRegistration,
  pushToSheets,
  invalidateStatsCache,
  safeParseJson
} = require('../utils/helpers');
const {
  validate,
  ALLOWED_SPORTS,
  registerSchema,
  adminEditRegistrationSchema,
  userEditRegistrationSchema
} = require('../validation');

// POST /api/register  — submit registration (requires user auth)
router.post('/register', submitLimiter, userAuth, validate(registerSchema), (req, res) => {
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
    invalidateStatsCache();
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
router.get('/registration/:refId', (req, res) => {
  const regRow = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(req.params.refId.toUpperCase());
  if (!regRow) return res.status(404).json({ success: false, message: 'Registration not found' });

  let isAuthorized = false;

  // 1. Check Admin Auth
  const adminToken = req.headers['x-admin-token'];
  if (adminToken) {
    const session = db.prepare('SELECT * FROM admin_sessions WHERE token = ?').get(adminToken);
    if (session && Date.now() <= session.expiresAt) {
      isAuthorized = true;
    }
  }

  // 2. Check User Ownership Auth
  if (!isAuthorized) {
    let user = null;
    if (process.env.NODE_ENV === 'test') {
      const testToken = req.headers['x-user-token'] || req.headers['authorization']?.replace('Bearer ', '');
      if (testToken) {
        user = db.prepare('SELECT * FROM users WHERE clerkId = ? OR id = ?').get(testToken, testToken);
      }
    } else {
      const { getAuth } = require('@clerk/express');
      try {
        const auth = getAuth(req);
        if (auth.userId) {
          user = db.prepare('SELECT * FROM users WHERE clerkId = ?').get(auth.userId);
        }
      } catch (err) {
        // Not authenticated
      }
    }

    if (user && (regRow.userId === user.id || regRow.email.toLowerCase() === user.email.toLowerCase())) {
      isAuthorized = true;
    }
  }

  // Mask string helper to mask PII for guests
  const maskString = (str) => {
    if (!str) return '';
    if (str.length <= 4) return '*'.repeat(str.length);
    return str.slice(0, 2) + '*'.repeat(str.length - 4) + str.slice(-2);
  };

  const reg = {
    id: regRow.id,
    refId: regRow.refId,
    userId: isAuthorized ? regRow.userId : 'Hidden',
    name: isAuthorized ? regRow.name : maskString(regRow.name),
    collegeId: isAuthorized ? regRow.collegeId : 'Hidden (Login to View)',
    college: isAuthorized ? regRow.college : maskString(regRow.college),
    year: isAuthorized ? regRow.year : 'Hidden (Login to View)',
    email: isAuthorized ? regRow.email : 'Hidden (Login to View)',
    phone: isAuthorized ? regRow.phone : 'Hidden (Login to View)',
    sports: safeParseJson(regRow.sports),
    accommodation: regRow.accommodation === 1,
    fees: { sportFee: regRow.sportFee, accomFee: regRow.accomFee, total: regRow.totalFee },
    status: regRow.status,
    registeredAt: regRow.registeredAt
  };

  // Include payment status if exists
  const payment = db.prepare('SELECT * FROM payments WHERE UPPER(refId) = ?').get(reg.refId.toUpperCase());
  const paymentInfo = payment ? {
    paymentId: payment.paymentId,
    utr: isAuthorized ? payment.utr : 'Hidden (Login to View)',
    amount: payment.amount,
    paymentStatus: payment.status,
    submittedAt: payment.submittedAt,
    verifiedAt: payment.verifiedAt
  } : null;

  res.json({ success: true, registration: reg, payment: paymentInfo });
});

// GET /api/registrations  — admin: list all
router.get('/registrations', adminAuth, (req, res) => {
  const sport = req.query.sport;
  const page = req.query.page ? parseInt(req.query.page) : null;
  const limit = req.query.limit ? parseInt(req.query.limit) : null;

  let rows;
  let totalCount;

  if (sport) {
    const matchedSport = ALLOWED_SPORTS.find(s => s.toLowerCase() === sport.toLowerCase());
    if (!matchedSport) {
      return res.status(400).json({ success: false, message: 'Invalid sport filter parameter' });
    }

    if (page !== null && limit !== null) {
      const offset = (page - 1) * limit;
      totalCount = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE sports LIKE ?').get(`%"${matchedSport}"%`).count;
      rows = db.prepare('SELECT * FROM registrations WHERE sports LIKE ? LIMIT ? OFFSET ?').all(`%"${matchedSport}"%`, limit, offset);
    } else {
      rows = db.prepare('SELECT * FROM registrations WHERE sports LIKE ?').all(`%"${matchedSport}"%`);
      totalCount = rows.length;
    }
  } else {
    if (page !== null && limit !== null) {
      const offset = (page - 1) * limit;
      totalCount = db.prepare('SELECT COUNT(*) as count FROM registrations').get().count;
      rows = db.prepare('SELECT * FROM registrations LIMIT ? OFFSET ?').all(limit, offset);
    } else {
      rows = db.prepare('SELECT * FROM registrations').all();
      totalCount = rows.length;
    }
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
    sports: safeParseJson(r.sports),
    accommodation: r.accommodation === 1,
    fees: { sportFee: r.sportFee, accomFee: r.accomFee, total: r.totalFee },
    status: r.status,
    registeredAt: r.registeredAt
  }));

  const response = {
    success: true,
    total: totalCount,
    count: data.length,
    registrations: data
  };

  if (page !== null && limit !== null) {
    response.page = page;
    response.limit = limit;
  }

  res.json(response);
});

// PATCH /api/registration/:refId/status  — admin: update status
router.patch('/registration/:refId/status', adminAuth, (req, res) => {
  const refId = req.params.refId.toUpperCase();
  const newStatus = req.body.status;
  if (!newStatus) return res.status(400).json({ success: false, message: 'Status is required' });

  let reg;
  try {
    db.transaction(() => {
      const regRow = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId);
      if (!regRow) {
        throw { status: 404, message: 'Not found' };
      }

      db.prepare('UPDATE registrations SET status = ? WHERE UPPER(refId) = ?').run(newStatus, refId);

      reg = {
        id: regRow.id,
        refId: regRow.refId,
        userId: regRow.userId,
        name: regRow.name,
        collegeId: regRow.collegeId,
        college: regRow.college,
        year: regRow.year,
        email: regRow.email,
        phone: regRow.phone,
        sports: safeParseJson(regRow.sports),
        accommodation: regRow.accommodation === 1,
        fees: { sportFee: regRow.sportFee, accomFee: regRow.accomFee, total: regRow.totalFee },
        status: newStatus,
        registeredAt: regRow.registeredAt
      };
    })();

    invalidateStatsCache();
    res.json({ success: true, registration: reg });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    logger.error(`[Admin Update Status] Transaction failed: ${err.message}`, { error: err });
    res.status(500).json({ success: false, message: 'Failed to update status' });
  }
});

// DELETE /api/registration/:refId  — admin: delete
router.delete('/registration/:refId', adminAuth, (req, res) => {
  const refId = req.params.refId.toUpperCase();
  const result = db.prepare('DELETE FROM registrations WHERE UPPER(refId) = ?').run(refId);
  if (result.changes === 0) return res.status(404).json({ success: false, message: 'Not found' });
  
  invalidateStatsCache();
  res.json({ success: true, message: 'Registration deleted' });
});

// PATCH /api/registration/:refId/edit — User (add sports) or Admin (change anything) registration details
router.patch('/registration/:refId/edit', async (req, res) => {
  const adminToken = req.headers['x-admin-token'];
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
    // In test mode, support mock bypass
    if (process.env.NODE_ENV === 'test') {
      const testToken = req.headers['x-user-token'] || req.headers['authorization']?.replace('Bearer ', '');
      if (testToken) {
        user = db.prepare('SELECT * FROM users WHERE clerkId = ? OR id = ?').get(testToken, testToken);
      }
    } else {
      const { getAuth } = require('@clerk/express');
      try {
        const auth = getAuth(req);
        if (auth.userId) {
          user = db.prepare('SELECT * FROM users WHERE clerkId = ?').get(auth.userId);
        }
      } catch (err) {
        logger.error(`[Inline Auth] Clerk validation failed: ${err.message}`);
      }
    }
    
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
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

      invalidateStatsCache();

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
    const existingSports = safeParseJson(reg.sports);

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

      invalidateStatsCache();

      const updatedReg = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(refId);
      res.json({
        success: true,
        registration: {
          ...updatedReg,
          sports: safeParseJson(updatedReg.sports),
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

module.exports = router;
