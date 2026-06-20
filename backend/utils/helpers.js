const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const cache = require('../cache');
const logger = require('../logger');

const USER_TOKEN_TTL = 7 * 24 * 60 * 60 * 1000; // 7 days in ms

function generateRefId() {
  return 'QSR-' + Math.random().toString(36).toUpperCase().substr(2, 8);
}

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

function invalidateStatsCache() {
  cache.delete('stats');
}

module.exports = {
  generateRefId,
  generateUserToken,
  calcFee,
  insertRegistration,
  insertPayment,
  pushToSheets,
  invalidateStatsCache
};
