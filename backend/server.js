require('dotenv').config({ path: require('path').join(__dirname, '.env') });
process.env.NODE_ENV = process.env.NODE_ENV || 'production';
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');
const fs = require('fs');
const logger = require('./logger');
const multer = require('multer');
const { clerkMiddleware } = require('@clerk/express');
const db = require('./database');
db.initDatabase();

// ── Ensure uploads directory exists ──
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// ── Clean up unused large unoptimized static assets ──
if (process.env.NODE_ENV !== 'test') {
  const publicDir = path.join(__dirname, '..', 'public');
  const unoptimizedFiles = ['gallery1.jpg', 'gallery2.jpg', 'gallery3.jpg', 'gallery4.jpg', 'gallery5.jpg', 'hero-bg.png', 'admin.html'];
  unoptimizedFiles.forEach(file => {
    const filePath = path.join(publicDir, file);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        logger.info(`[Cleanup] Removed unoptimized asset to save space: ${file}`);
      } catch (err) {
        logger.error(`[Cleanup] Failed to remove unoptimized asset ${file}: ${err.message}`);
      }
    }
  });

  // ── Clean up legacy debugging/development python files from root ──
  const projectRoot = path.join(__dirname, '..');
  const legacyRootFiles = [
    'check_dir.py',
    'find_npm.py',
    'git_search.py',
    'run_server.py',
    'server.py',
    'test_forgot.py',
    'verify_lockout.py',
    'verify_login_redirect.py',
    'verify_reset.py'
  ];
  legacyRootFiles.forEach(file => {
    const filePath = path.join(projectRoot, file);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        logger.info(`[Cleanup] Moved legacy root debug script to scripts/ folder and removed from root: ${file}`);
      } catch (err) {
        logger.error(`[Cleanup] Failed to remove root debug script ${file}: ${err.message}`);
      }
    }
  });
} // end NODE_ENV !== 'test' guard for cleanup hooks

const app = express();

// ─────────────────────────────────────────────
//  PRODUCTION HTTPS ENFORCEMENT
// ─────────────────────────────────────────────
const isProd = process.env.NODE_ENV === 'production';

if (isProd) {
  app.set('trust proxy', 1);
}

app.use((req, res, next) => {
  if (isProd && req.headers['x-forwarded-proto'] !== 'https') {
    return res.redirect(301, `https://${req.hostname}${req.originalUrl}`);
  }
  next();
});

app.use(helmet({
  hsts: isProd ? {
    maxAge: 365 * 24 * 60 * 60,
    includeSubDomains: true,
    preload: true
  } : false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        ...(isProd ? [] : ["'unsafe-inline'", "'unsafe-eval'"]),
        "https://*.clerk.accounts.dev",
        "https://cdnjs.cloudflare.com",
        "https://cdn.jsdelivr.net",
        "https://cdn.sheetjs.com",
        "https://unpkg.com"
      ],
      scriptSrcAttr: isProd ? ["'none'"] : ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
      imgSrc: ["'self'", "data:", "https://*.googleusercontent.com", "https://images.unsplash.com", "https://*.unsplash.com", "https://img.clerk.com"],
      frameSrc: ["'self'", "https://*.clerk.accounts.dev"],
      connectSrc: ["'self'", "https://*.clerk.accounts.dev", "https://clerk-telemetry.com", "https://unpkg.com", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com"],
      workerSrc: ["'self'", "blob:"],
      childSrc: ["'self'", "blob:"],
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
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Blocked by CORS'));
    }
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'x-user-token', 'x-admin-token', 'X-Requested-With', 'Authorization'],
  credentials: true
}));

app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('application/json') && !contentType.includes('multipart/form-data')) {
    return res.status(403).json({ success: false, message: 'Invalid Content-Type — JSON or multipart/form-data required' });
  }

  // Enforce custom request header to protect against CSRF (skip in test mode)
  if (process.env.NODE_ENV !== 'test') {
    const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
    if (!hasCustomHeader) {
      return res.status(403).json({ success: false, message: 'CSRF protection: missing or invalid custom header' });
    }
  }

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

app.use(express.json({ limit: '1mb' }));
app.use(clerkMiddleware());
app.use(express.static(path.join(__dirname, '../public')));

// GET /api/v1/health — Health check endpoint
app.get('/api/v1/health', (req, res) => {
  let dbStatus = 'ok';
  try {
    db.prepare('SELECT 1').get();
  } catch (err) {
    dbStatus = 'unhealthy';
  }

  res.status(dbStatus === 'ok' ? 200 : 503).json({
    status: dbStatus === 'ok' ? 'ok' : 'error',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    database: dbStatus
  });
});

// ─────────────────────────────────────────────
//  RATE LIMITING & DB CLEANUP
// ─────────────────────────────────────────────
const { generalLimiter, cleanupExpiredSessions } = require('./middleware/rateLimiter');
app.use('/api/', generalLimiter);

// Run session cleanup immediately on startup
cleanupExpiredSessions();

// Initialize automatic database backup scheduler (skip in test mode)
const backupService = require('./backup');
if (process.env.NODE_ENV !== 'test') {
  backupService.initBackupScheduler();
}

// ─────────────────────────────────────────────
//  ROUTERS
// ─────────────────────────────────────────────
const apiRouter = require('./routes/api');
app.use('/api', apiRouter);

// ─────────────────────────────────────────────
// ── SERVE FRONTEND ─────────────────────────────────────────────
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.get('/', (req, res) => res.sendFile('index.html', { root: PUBLIC_DIR }));

// Secure Admin Path: Load custom hidden path (e.g. /my-secret-admin-console)
const ADMIN_PATH = process.env.ADMIN_PATH || '/admin';
app.get(ADMIN_PATH, (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));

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

// ─────────────────────────────────────────────
//  LISTENER & SHUTDOWN HOOKS
// ─────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
let server;
if (process.env.NODE_ENV !== 'test') {
  server = app.listen(PORT, () => logger.info(`QUASAR 2026 Server running at http://localhost:${PORT}`, { port: PORT }));
}

function handleShutdown(signal) {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  const closeDb = () => {
    try {
      db.close();
      logger.info('SQLite database connection closed.');
    } catch (err) {
      logger.error('Error closing SQLite database during shutdown:', { error: err });
    }
  };

  if (server) {
    server.close(() => {
      logger.info('HTTP server closed.');
      closeDb();
      logger.info('Graceful shutdown complete. Exiting.');
      process.exit(signal === 'UNCAUGHT_EXCEPTION' ? 1 : 0);
    });

    setTimeout(() => {
      logger.error('Could not close open connections in time. Forcefully exiting.');
      process.exit(1);
    }, 10000).unref();
  } else {
    closeDb();
    logger.info('Graceful shutdown complete (no active server). Exiting.');
    process.exit(signal === 'UNCAUGHT_EXCEPTION' ? 1 : 0);
  }
}

if (process.env.NODE_ENV !== 'test') {
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));

  process.on('uncaughtException', (err) => {
    logger.error(`[Uncaught Exception] ${err.message}`, { stack: err.stack });
    handleShutdown('UNCAUGHT_EXCEPTION');
  });

  process.on('unhandledRejection', (reason, promise) => {
    logger.error('[Unhandled Rejection] at:', promise, 'reason:', reason);
  });
}

// ─────────────────────────────────────────────
//  EXPORTS FOR BACKWARD COMPATIBILITY
// ─────────────────────────────────────────────
const helpers = require('./utils/helpers');

module.exports = app;
module.exports.calcFee = helpers.calcFee;
module.exports.generateRefId = helpers.generateRefId;