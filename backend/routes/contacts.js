const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

const db = require('../database');
const { adminAuth } = require('../middleware/auth');
const { submitLimiter } = require('../middleware/rateLimiter');
const { pushToSheets, invalidateStatsCache } = require('../utils/helpers');
const { validate, contactSchema } = require('../validation');

// POST /api/contact  — submit enquiry
router.post('/contact', submitLimiter, validate(contactSchema), (req, res) => {
  const { name, email, queryType, message } = req.body;

  const contact = {
    id: uuidv4(),
    ticketId: 'TKT-' + crypto.randomBytes(6).toString('hex').toUpperCase().slice(0, 6),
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

  invalidateStatsCache();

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
router.get('/contacts', adminAuth, (req, res) => {
  const page = req.query.page ? parseInt(req.query.page) : null;
  const limit = req.query.limit ? parseInt(req.query.limit) : null;

  let rows;
  let totalCount;

  if (page !== null && limit !== null) {
    const offset = (page - 1) * limit;
    totalCount = db.prepare('SELECT COUNT(*) as count FROM contacts').get().count;
    rows = db.prepare('SELECT * FROM contacts LIMIT ? OFFSET ?').all(limit, offset);
  } else {
    rows = db.prepare('SELECT * FROM contacts').all();
    totalCount = rows.length;
  }

  const response = {
    success: true,
    total: totalCount,
    count: rows.length,
    contacts: rows
  };

  if (page !== null && limit !== null) {
    response.page = page;
    response.limit = limit;
  }

  res.json(response);
});

// PATCH /api/contact/:ticketId/status
router.patch('/contact/:ticketId/status', adminAuth, (req, res) => {
  const ticketId = req.params.ticketId.toUpperCase();
  const contactRow = db.prepare('SELECT * FROM contacts WHERE UPPER(ticketId) = ?').get(ticketId);
  if (!contactRow) return res.status(404).json({ success: false, message: 'Ticket not found' });
  
  const newStatus = req.body.status || contactRow.status;
  db.prepare('UPDATE contacts SET status = ? WHERE UPPER(ticketId) = ?').run(newStatus, ticketId);
  invalidateStatsCache();

  res.json({ 
    success: true, 
    contact: {
      ...contactRow,
      status: newStatus
    }
  });
});

module.exports = router;
