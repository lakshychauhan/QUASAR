const express = require('express');
const router = express.Router();

/**
 * Graceful API Version Deprecation Middleware (RFC 8594 Compliant).
 * Attaches standard deprecation, sunset, and link headers to warn consumers.
 * 
 * @param {string} successorVersion - The active successor version (e.g. 'v2')
 * @param {string} [sunsetDate] - ISO Date string indicating when the version will be shut down
 */
const deprecateVersion = (successorVersion, sunsetDate) => (req, res, next) => {
  res.setHeader('Deprecation', 'true');
  if (sunsetDate) {
    res.setHeader('Sunset', new Date(sunsetDate).toUTCString());
  }
  if (successorVersion) {
    res.setHeader('Link', `</api/${successorVersion}${req.path}>; rel="successor-version"`);
  }
  next();
};

// ── VERSION 1 API ROUTER BUNDLE ──
const v1Router = express.Router();

// Load sub-routers
const authRouter = require('./auth');
const regsRouter = require('./registrations');
const paysRouter = require('./payments');
const contactsRouter = require('./contacts');
const adminRouter = require('./admin');

// Mount sub-routers on V1
v1Router.use(authRouter);
v1Router.use(regsRouter);
v1Router.use(paysRouter);
v1Router.use(contactsRouter);
v1Router.use(adminRouter);

// Mount V1 Namespace
// If V1 is ever deprecated in favor of V2, attach deprecation middleware:
// router.use('/v1', deprecateVersion('v2', '2026-12-31T23:59:59Z'), v1Router);
router.use('/v1', v1Router);

module.exports = router;
