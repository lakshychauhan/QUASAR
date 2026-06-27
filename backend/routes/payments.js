const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const db = require('../database');
const logger = require('../logger');
const emailService = require('../email');
const { userAuth, adminAuth } = require('../middleware/auth');
const { submitLimiter } = require('../middleware/rateLimiter');
const {
  insertPayment,
  pushToSheets,
  invalidateStatsCache
} = require('../utils/helpers');
const { validate, paymentSubmitSchema } = require('../validation');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const paymentId = 'PAY-' + crypto.randomBytes(8).toString('hex').toUpperCase().slice(0, 8);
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

function verifyImageMagicBytes(filePath) {
  try {
    const buffer = Buffer.alloc(4);
    const fd = fs.openSync(filePath, 'r');
    fs.readSync(fd, buffer, 0, 4, 0);
    fs.closeSync(fd);

    // PNG: 89 50 4E 47
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return true;
    // JPEG/JPG: FF D8 FF
    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return true;
    // GIF: 47 49 46 38 ("GIF8")
    if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return true;
    // WEBP: 52 49 46 46 (RIFF)
    if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46) return true;

    return false;
  } catch (e) {
    return false;
  }
}

// POST /api/payment/submit — Submit payment proof (requires user auth)
router.post('/payment/submit', submitLimiter, userAuth, upload.single('screenshot'), validate(paymentSubmitSchema), (req, res) => {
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

  if (reg.userId !== req.user.id && reg.email.toLowerCase() !== req.user.email.toLowerCase()) {
    if (req.file && req.file.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    return res.status(403).json({ success: false, message: 'This registration does not belong to you' });
  }

  if (!req.file) {
    return res.status(400).json({ success: false, errors: ['Payment screenshot is mandatory. Please upload.'] });
  }

  const screenshotPath = req.file.path;
  if (!verifyImageMagicBytes(screenshotPath)) {
    try { fs.unlinkSync(screenshotPath); } catch (e) {}
    return res.status(400).json({ success: false, errors: ['Invalid image file. Only genuine image proofs are allowed.'] });
  }

  const paymentId = req.paymentId || 'PAY-' + crypto.randomBytes(8).toString('hex').toUpperCase().slice(0, 8);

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
    invalidateStatsCache();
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
router.get('/payment/:refId', userAuth, (req, res) => {
  const payment = db.prepare('SELECT * FROM payments WHERE UPPER(refId) = ?').get(req.params.refId.toUpperCase());
  if (!payment) return res.json({ success: true, payment: null, message: 'No payment found for this registration' });

  if (payment.userId !== req.user.id) {
    const regRow = db.prepare('SELECT * FROM registrations WHERE UPPER(refId) = ?').get(req.params.refId.toUpperCase());
    if (!regRow || (regRow.userId !== req.user.id && regRow.email.toLowerCase() !== req.user.email.toLowerCase())) {
      return res.status(403).json({ success: false, message: 'This payment does not belong to you' });
    }
  }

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
router.patch('/payment/:refId/verify', adminAuth, (req, res) => {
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

  invalidateStatsCache();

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
router.get('/payments', adminAuth, (req, res) => {
  const page = req.query.page ? parseInt(req.query.page) : null;
  const limit = req.query.limit ? parseInt(req.query.limit) : null;

  let rows;
  let totalCount;

  if (page !== null && limit !== null) {
    const offset = (page - 1) * limit;
    totalCount = db.prepare('SELECT COUNT(*) as count FROM payments').get().count;
    rows = db.prepare('SELECT * FROM payments LIMIT ? OFFSET ?').all(limit, offset);
  } else {
    rows = db.prepare('SELECT * FROM payments').all();
    totalCount = rows.length;
  }

  const response = {
    success: true,
    total: totalCount,
    count: rows.length,
    payments: rows.map(p => ({
      ...p,
      screenshotPath: p.screenshotPath ? '[screenshot on disk]' : null
    }))
  };

  if (page !== null && limit !== null) {
    response.page = page;
    response.limit = limit;
  }

  res.json(response);
});

// GET /api/payment/:refId/screenshot — Admin: get payment screenshot from disk
router.get('/payment/:refId/screenshot', adminAuth, (req, res) => {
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

  // Read file from disk and send as binary image response
  try {
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ success: false, message: 'Screenshot file missing from disk' });
    }
    res.sendFile(resolvedPath);
  } catch (err) {
    logger.error(`[Upload] Failed to read screenshot: ${err.message}`, { error: err });
    res.status(500).json({ success: false, message: 'Failed to read screenshot' });
  }
});

module.exports = router;
