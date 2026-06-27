# QUASAR 2026 — Project Memory System (Brain)

This document serves as the central knowledge hub and project memory for the **QUASAR 2026** platform. It provides an exhaustive guide to the system's architecture, database schemas, key logical workflows, directory structure, configurations, operations, and developer guide.

---

## 1. Project Overview

**QUASAR 2026** is a premium, high-performance web platform built to manage the registration, payments, and administration for the annual inter-college sports festival hosted at **BKBIET Pilani**. 

### Core Features
- **User Authentication**: Secure and modern managed authentication via **Clerk** (including social login/Google OAuth and account management).
- **Event Registrations**: Multi-sport selection, dynamic fee calculation, and accommodation management.
- **Payment Verification**: Upload and tracking of transaction screenshot proofs and UTR codes.
- **Admin Dashboard**: Visual stats/analytics dashboard, registration approval/rejection console, and contact ticket resolution (separate local admin auth).
- **Reliability Systems**: Automated daily SQLite hot-backups with age-based rotation, server memory cache, and robust Winston logging.
- **External Integration**: Webhook synchronization to push registered records to Google Sheets.

---

## 2. System Architecture

The project is structured as a monolithic Node.js application containing a vanilla frontend client directory (`public/`) and an Express-powered backend server (`backend/`).

```mermaid
graph TD
    Client[Vanilla Frontend Client: public/] -->|API Calls via fetch| Express[Express Server: server.js]
    Express --> Router[Routers: routes/]
    Router --> Middleware[Middleware: auth, rateLimiter]
    Router --> Validation[Zod Validation: validation.js]
    Router --> Helpers[Helpers: utils/helpers.js]
    Router --> Database[(SQLite Database: quasar.db)]
    Helpers --> Caching[(Memory Cache: cache.js)]
    Helpers --> Email[Nodemailer: email.js]
    Helpers --> Sheets[Google Sheets Integration]
    Express --> Backups[Backup Service: backup.js]
```

### Technology Stack
- **Frontend Core**: Vanilla HTML5, CSS3, ES6+ Javascript.
- **Aesthetic Enhancements**: Three.js/WebGL (`quasar-3d.js`) for immersive 3D grid backdrops; customized visual effects (`cinematic.js`).
- **Backend Framework**: Express.js with Helmet security headers, Gzip compression, and Express Rate Limit.
- **Database Engine**: SQLite managed using `better-sqlite3`.
- **Validation Engine**: Zod for type-safe schema validation.
- **Email Delivery**: Nodemailer supporting SMTP credentials or console log fallback.

---

## 3. Database Schema & Models

The database file `quasar.db` is managed inside [database.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/database.js). In production, it defaults to `~/.quasar/quasar.db` to isolate data from server deployment file changes.

### Database Tables

#### 1. `users` Table
Stores registered player profiles locally (auto-provisioned from Clerk on first login).
- `id` (TEXT, PRIMARY KEY): Local UUID v4.
- `clerkId` (TEXT, UNIQUE): Clerk unique user identifier (e.g. `user_xxx`).
- `name` (TEXT): Full name of the user.
- `email` (TEXT, UNIQUE): Email address (case-insensitive via `COLLATE NOCASE`).
- `phone` (TEXT): Optional phone number.
- `createdAt` (TEXT): ISO timestamp.

#### 2. `registrations` Table
Stores event registration and fee detail.
- `id` (TEXT, PRIMARY KEY): UUID.
- `refId` (TEXT, UNIQUE): Formatted registration identifier (e.g. `QSR-XXXXXX`).
- `userId` (TEXT): Foreign key linking to `users.id` (ON DELETE CASCADE).
- `name` (TEXT): Registered player's name.
- `collegeId` (TEXT): Registration/ID number from the college.
- `college` (TEXT): College name.
- `year` (INTEGER): Academic year.
- `email` (TEXT, UNIQUE): Registration contact email.
- `phone` (TEXT): Contact number.
- `sports` (TEXT): JSON array of string sports (e.g. `["Cricket", "Football"]`).
- `accommodation` (INTEGER): Accommodation requirement flag (0 = No, 1 = Yes).
- `sportFee` (INTEGER): Calculated sport fee.
- `accomFee` (INTEGER): Calculated accommodation fee.
- `totalFee` (INTEGER): Total payable amount.
- `status` (TEXT): Registration state (`'pending_payment'`, `'payment_submitted'`, `'confirmed'`).
- `registeredAt` (TEXT): ISO timestamp.

#### 3. `payments` Table
Tracks submitted payment proofs for registrations.
- `id` (TEXT, PRIMARY KEY): UUID.
- `paymentId` (TEXT, UNIQUE): Auto-generated payment identifier.
- `refId` (TEXT, UNIQUE): Foreign key linking to `registrations.refId` (ON DELETE CASCADE).
- `userId` (TEXT): Foreign key linking to `users.id` (ON DELETE CASCADE).
- `utr` (TEXT, UNIQUE): Unique Transaction Reference number.
- `amount` (REAL): Paid amount.
- `mode` (TEXT): UPI, Bank Transfer, Card, etc.
- `paymentDate` (TEXT): Date payment was made.
- `screenshotPath` (TEXT): File path to verified payment screenshot on disk.
- `status` (TEXT): Verification state (`'pending_verification'`, `'verified'`, `'rejected'`).
- `submittedAt` (TEXT): ISO timestamp.
- `verifiedAt` (TEXT): Verification completion timestamp.
- `verifiedBy` (TEXT): Username of verifying administrator.

#### 4. `contacts` Table
Tracks support tickets submitted through the frontend contact form.
- `id` (TEXT, PRIMARY KEY): UUID.
- `ticketId` (TEXT, UNIQUE): Ticket ID.
- `name` (TEXT): Submitter name.
- `email` (TEXT): Contact email.
- `queryType` (TEXT): Dropdown category.
- `message` (TEXT): Query body.
- `status` (TEXT): Ticket state (`'open'`, `'resolved'`).
- `submittedAt` (TEXT): ISO timestamp.

#### 5. `admins` Table
Admin credentials for verifying registrations and managing configs.
- `username` (TEXT, PRIMARY KEY): Unique identifier.
- `password` (TEXT): BCRYPT hashed password.
- `role` (TEXT): Role hierarchy (`'superadmin'`, `'admin'`).

#### 6. `admin_sessions` Table
Tracks active admin logins.
- `token` (TEXT, PRIMARY KEY): Session token UUID.
- `username` (TEXT): Admin username.
- `role` (TEXT): Admin role.
- `createdAt` (INTEGER): Login timestamp.
- `expiresAt` (INTEGER): Expiry timestamp.

### Database Triggers & Performance
- **Case-Insensitive Triggers**: Ensures all inserted/updated emails are lowercase using SQL triggers:
  - `trg_users_insert_email_lowercase`
  - `trg_users_update_email_lowercase`
  - `trg_registrations_insert_email_lowercase`
  - `trg_registrations_update_email_lowercase`
- **Secondary Indexes**: Speeds up querying on large lists:
  - `idx_registrations_user_id` on `registrations(userId)`
  - `idx_payments_user_id` on `payments(userId)`
  - `idx_payments_ref_id` on `payments(refId)`
  - `idx_registrations_status` on `registrations(status)`
- **WAL Mode**: Enabled for safe concurrency during high traffic.
- **Synchronous Mode**: Set to `NORMAL` to optimize disk writes.

---

## 4. Key Workflows & Logic

### 4.1 Authentication & Clerk Integration
Implemented in [auth.js middleware](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/middleware/auth.js) and [auth.js routes](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/auth.js).

- **Clerk Managed Auth**: Frontend sign-up, login, password resets, and Google OAuth are completely managed via Clerk's vanilla JS SDK.
- **Auto-Provisioning**: On first successful login, the `userAuth` middleware validates the Clerk session JWT, retrieves user profile metadata, and auto-provisions a local user record (or links an existing user record with matching email).
- **Admin Authentication**: Admin authentication remains local and separate (`admins` table, BCRYPT password verification, and `admin_sessions` table tokens).
- **Admin Lockout**: Admin login brute-force lockout remains active (max 5 failed attempts locks the admin account for 15 minutes).
- **IP Rate Limiting**: General rate limiting restricts API routes to `100` calls per 15 minutes to block spam/DDoS.

### 4.2 Registration & Fee Calculation
Implemented in [registrations.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/registrations.js) and [helpers.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/utils/helpers.js).

- **Valid Sports**: `'Cricket'`, `'Football'`, `'Volleyball'`, `'Basketball'`, `'Kabaddi'`, `'Badminton'`, `'Athletics'`, `'Table Tennis'`.
- **Pricing Strategy**:
  - Event entry: **₹800 per sport**.
  - Campus accommodation: **₹500 flat fee**.
- **Atomic Transactions**: Writing registrations verifies email uniqueness and writes to the DB inside a single transaction to prevent race conditions during heavy traffic.
- **Google Sheets Sync**: Pushes registration details as JSON payloads async via Apps Script webhook (`pushToSheets()`).

### 4.3 Payment Verification Cycle
Implemented in [payments.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/payments.js) and [admin.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/admin.js).

- **Multer Image Handling**: Restricts uploads strictly to binary images up to 5MB, avoiding Event Loop blocks from Base64 decoding.
- **Confirmation Flow**:
  1. User registers $\rightarrow$ status: `pending_payment`.
  2. User uploads receipt $\rightarrow$ status: `payment_submitted` (registration), payment state: `pending_verification`.
  3. Admin checks receipt $\rightarrow$ triggers **Verify** (sets status to `confirmed` and `verified`, sends confirmation email) or **Reject** (sets payment to `rejected`, registration rolls back to `pending_payment`, sends error details email).

### 4.4 Caching System
- Memory-based caching utility [cache.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/cache.js) prevents querying database continuously for stats endpoints.
- Stats cache has a TTL of **30 seconds**.
- Cache is programmatically invalidated (`invalidateStatsCache()`) whenever a registration is updated or added.

### 4.5 SQLite Hot-Backup & Rotation
Implemented in [backup.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/backup.js).
- Runs an immediate backup on startup and schedules backups at fixed intervals (default: every **24 hours**).
- Performs thread-safe hot database backups utilizing the SQLite `db.backup(path)` API.
- Automatically retains the last **7** backup files, rotating and purging older files alphabetically.
- Executes an optional external script (`BACKUP_UPLOAD_SCRIPT`) to move files off-server (e.g. to AWS S3).

---

## 5. Project Directory Structure

```
quasar2026/
├── .dist/                        # Built production assets (if compiled)
├── backend/                      # Backend Server Directory
│   ├── backups/                  # SQLite backup folder
│   ├── logs/                     # Winston daily rotated logs
│   ├── middleware/               # Express authentication and rate limiting files
│   │   ├── auth.js               # User and admin header token authentication
│   │   └── rateLimiter.js        # DDoS/Spam rate limiters and login locking Map
│   ├── routes/                   # Router controllers mapping API paths
│   │   ├── admin.js              # Admin verification and system metrics endpoint
│   │   ├── auth.js               # Sign up, local login, Google sign in, OTP triggers
│   │   ├── contacts.js           # Query ticket submission and listing
│   │   ├── payments.js           # Payment proof upload endpoints
│   │   └── registrations.js      # Player event registrations endpoints
│   ├── utils/                    # General helpers
│   │   └── helpers.js            # Fee calculation, transactional DB inserts, sheet webhook sync
│   ├── backup.js                 # SQLite database hot-backup & rotation service
│   ├── cache.js                  # TTL memory caching system
│   ├── database.js               # SQLite driver setup, migrations, schema definition
│   ├── email.js                  # Nodemailer HTML template and mailing execution utility
│   ├── logger.js                 # Winston logger and file rotation transports
│   ├── server.js                 # Main server file initializing express and middleware
│   ├── sheets-webhook.gs         # Google Apps Script webhook code for reference
│   ├── uploads/                  # Uploaded payment screenshot receipts folder
│   └── validation.js             # Zod validation schemas for all inputs
├── coverage/                     # Jest coverage reports
├── public/                       # Frontend Static Web Server Client Assets
│   ├── css/                      # Stylesheets
│   ├── js/                       # Auxiliary frontend scripts
│   ├── 404.html                  # Catch-all fallback error page
│   ├── admin.html                # Visual administration control panel
│   ├── app-demo.js               # Interactive demo driver for testing
│   ├── app.js                    # Core frontend logic orchestrating user login & forms
│   ├── cinematic-boot.js         # Cinematic bootscreen and loader effect
│   ├── cinematic-lite.js         # Optimized lightweight cinematic effects
│   ├── cinematic.js              # Full canvas graphics initialization
│   ├── index.html                # Landing page, registration dashboard, and payment portal
│   ├── quasar-3d.js              # Three.js 3D backdrop rendering canvas
│   └── styles.css                # Global UI stylesheet overrides
├── scripts/                      # Automated maintenance and execution scripts
├── tests/                        # Automated testing suite
│   ├── helpers.js                # Testing assertions helpers
│   ├── integration/              # Express integration tests (health, auth, admin, etc.)
│   ├── setup.js                  # Jest hook initializing mock test environments
│   └── unit/                     # Business logic unit tests (validation, tokens, cache, fees)
├── Dockerfile                    # Containerization setup
├── ecosystem.config.js           # PM2 Cluster mode config
├── Nginx.conf                    # Nginx reverse proxy configuration
├── Caddyfile                     # Caddy server SSL deployment configuration
├── package.json                  # Dependencies and scripts definitions
└── improvements.md               # Security audit and improvements tracker
```

---

## 6. Environment Configurations (`.env`)

Backend configurations are loaded via `dotenv`. The schema of expected environment variables is defined in [backend/.env.example](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/.env.example):

| Variable | Description | Default / Example Value |
| :--- | :--- | :--- |
| `PORT` | Listening port for the backend server | `3000` |
| `NODE_ENV` | Running node environment (`production` or `development`) | `production` |
| `ADMIN_USERNAME` | Superadmin username | `admin` |
| `ADMIN_PASSWORD` | Superadmin password (seeded on startup) | `change-me-in-env` |
| `ALLOWED_ORIGINS` | Permitted origins for CORS and CSRF protection | `http://localhost:3000` |
| `CLERK_PUBLISHABLE_KEY` | Clerk Publishable Key for frontend initialization | `pk_test_...` |
| `CLERK_SECRET_KEY` | Clerk Secret Key for backend JWT validation | `sk_test_...` |
| `SHEETS_WEBHOOK_URL`| Target Google Sheets script receiver url | `https://script.google.com/macros/s/.../exec`|
| `DB_PATH` | Path to SQLite database file | `~/.quasar/quasar.db` |
| `BACKUP_INTERVAL_MS`| Backup trigger interval in ms | `86400000` (24 hours) |
| `BACKUP_RETENTION_COUNT` | Number of backups to keep | `7` |
| `BACKUP_UPLOAD_SCRIPT`| Path to post-backup script | `/scripts/upload.sh` |
| `SMTP_HOST` | Host address of SMTP server for nodemailer | `smtp.gmail.com` |
| `SMTP_PORT` | Port of SMTP server | `587` |
| `SMTP_USER` | Authenticating SMTP username | `your-email@gmail.com` |
| `SMTP_PASS` | SMTP password / Gmail app password | `your-app-password` |
| `SMTP_FROM` | Outgoing mail identity header | `"QUASAR 2026 Support" <email@domain.com>`|

---

## 7. Developer & Maintenance Workflows

### 7.1 Running the Server
```powershell
# Install node dependencies
npm install

# Run dev server with nodemon reload
npm run dev

# Start the production server
npm start
```

### 7.2 Running Tests
The project features complete test coverage for integration and unit checks:
```powershell
# Run the Jest testing suite
npm test

# Generate a detailed test coverage report
npm run test:coverage
```

### 7.3 Verifying Components Individually
You can verify the backend sub-systems directly by executing their verification scripts:
```powershell
# Verify backup creation, integrity, and rotation mechanics
node backend/verify_backup_system.js

# Verify TTL memory caching operations and invalidations
node backend/verify_caching.js

# Verify asset optimization and cleanups
node backend/verify_asset_cleanup.js
```

### 7.4 Running in Production
PM2 is used to run the server in cluster mode across multiple process instances:
```powershell
# Start PM2 application cluster
npm run pm2:start

# Show PM2 process status
npm run pm2:status

# View application logs
npm run pm2:logs

# Stop the PM2 application cluster
npm run pm2:stop
```
