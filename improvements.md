# QUASAR 2026 — Security Audit & Improvement Suggestions

This document presents a comprehensive audit of the **QUASAR 2026** platform, identifying current system strengths, resolved problems, and future recommended improvements to make the platform production-ready and highly secure.

---

## 1. Executive Summary & Architecture Audit

The **QUASAR 2026** codebase is structured as a robust, modern monolithic Node.js application. It separates concerns cleanly between a vanilla frontend client (`public/`) and an Express-powered backend server (`backend/`).

### Core System Strengths
*   **Authentication Flow**: Player authentication is delegated to **Clerk** (using managed OAuth and session handling), while admin portals use a localized, BCRYPT-hashed, rate-limited login lock system.
*   **Database Reliability**: SQLite is integrated using the high-performance `better-sqlite3` driver. The database runs in **Write-Ahead Logging (WAL)** mode for safe concurrent access, uses SQL triggers for email consistency, and utilizes indices on all major query targets.
*   **Automatic Backups**: The system runs a thread-safe hot database backup on startup and schedules daily backups with automatic age-based rotation (retaining the last 7 files).
*   **Input Validation**: Strict schema validation is enforced on all API request bodies using **Zod**.
*   **Security Headers**: Helmet is configured to block common exploits (XSS, clickjacking, MIME sniffing, HSTS).

---

## 2. Recently Resolved Problems (Audit Actions)

During the current audit and pairs sessions, several critical client-side and backend vulnerabilities were identified and resolved:

### 2.1 Clerk Layout & Contrast Bugs
*   **Problem**: Clerk's default social buttons (e.g., "Continue with Google") and text elements had low contrast or were completely invisible against the premium dark background.
*   **Resolution**: Implemented custom variables and strict CSS overrides targeting Clerk's `.cl-` selector namespace in [components.css](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/css/components.css).

### 2.2 Background Scroll Leak
*   **Problem**: When active modals (Auth, Profile, Registration Success) were opened, background smooth scrolling (Lenis) and browser scroll bars remained active, allowing page scroll leaks.
*   **Resolution**: Exposed global `lockScroll()` and `unlockScroll()` controllers in [cinematic.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/cinematic.js) to pause Lenis and set `overflow: hidden` on the body, routing all overlay clicks through formal close event handlers.

### 2.3 Clerk Routing & Redirection Lockups
*   **Problem**: Clicking "Sign up" inside the mounted login modal triggered a redirect to Clerk's default external hosted URL (`thankful-corgi-98.accounts.dev`).
*   **Resolution**: Replaced `'virtual'` routing with `'hash'` routing (`signInUrl: '/#/sign-in'`, `signUpUrl: '/#/sign-up'`) and added a 50ms mount delay (`setTimeout`) to prevent location race conditions, keeping the authentication flow completely local to the modal.

### 2.4 Content Security Policy (CSP) Violations
*   **Problem**: Browser blocked Clerk from constructing background web workers from `blob:` URLs and reporting latency/event telemetry to `clerk-telemetry.com`.
*   **Resolution**: Updated Helmet CSP directives in [server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js) to whitelist `workerSrc: ["'self'", "blob:"]`, `childSrc: ["'self'", "blob:"]`, and added `https://clerk-telemetry.com` to `connectSrc`.

### 2.5 Bulletproof File Upload Security
*   **Problem**: Multer verified uploaded payment proofs using MIME types and file extensions, which are vulnerable to spoofing (e.g. uploading a script masquerading as `proof.png`).
*   **Resolution**: Implemented `verifyImageMagicBytes` in [payments.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/payments.js) to read the first 4 bytes of uploaded files synchronously and reject files that do not match genuine image signatures (PNG, JPEG, GIF, WEBP), unlinking them immediately.

### 2.6 Secure Post-Backup Script Execution
*   **Problem**: In [backup.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/backup.js), the optional post-backup upload script was executed using `child_process.exec()`, which spawns a system shell. This introduced a command injection vulnerability if any variables or paths contained shell metacharacters.
*   **Resolution**: Replaced `exec()` with `execFile()` to bypass shell parsing. Configured the helper to parse the command string into an executable and an array of arguments safely using double-quote awareness.

### 2.7 Cryptographically Secure Admin Session Tokens
*   **Problem**: In [admin.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/admin.js), admin session tokens were generated using UUIDv4. Because UUIDv4 implementations can fallback to predictable pseudorandom number generators (like `Math.random()`) when high-entropy system entropy providers are missing, session tokens could potentially be predicted.
*   **Resolution**: Swapped UUIDv4 with Node's native `crypto.randomBytes(32)` to generate strong 256-bit cryptographically secure session tokens, formatted as hex strings.

### 2.8 Protected Registration Lookup Endpoint & Cryptographically Secure IDs Across the App
*   **Problem**: In [registrations.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/registrations.js), the registration lookup endpoint `/registration/:refId` was completely unauthenticated and returned full registration details (names, emails, phones, college IDs, UTRs) to anyone who requested a valid reference ID. Additionally, Reference IDs, Payment IDs, and Ticket IDs were generated using predictable `Math.random()` methods, making them vulnerable to guess, spoof, and brute-force attacks.
*   **Resolution**: 
    1. **PII Masking & Auth Checking**: Overhauled the lookup endpoint to check the caller's identity (Admin or Owner user session). If a request is unauthenticated or belongs to a guest, all sensitive PII (emails, phone numbers, college IDs, payment UTRs) are completely hidden, and names and colleges are masked (e.g. `P*** O***`).
    2. **Cryptographically Secure Reference IDs**: Swapped `Math.random()` with Node's `crypto.randomBytes(4)` in `generateRefId()` inside [helpers.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/utils/helpers.js) to generate secure, unguessable, high-entropy 8-character alphanumeric reference IDs.
    3. **Secure Payment and Ticket IDs**: Replaced all occurrences of `Math.random()` in payment file-naming/submission inside [payments.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/payments.js) and support tickets inside [contacts.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/contacts.js) with secure `crypto.randomBytes()` generators.

### 2.9 Robust Custom-Header CSRF Protection
*   **Problem**: While CORS whitelists and Helmet header protections were active, the application lacked a dedicated defense-in-depth layer to protect state-changing REST API endpoints from CSRF (Cross-Site Request Forgery).
*   **Resolution**:
    1. **Custom Header Requirements**: Implemented validation middleware in [server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js) that blocks all state-changing requests (POST, PATCH, DELETE) that do not carry the custom `X-Requested-With: XMLHttpRequest` header.
    2. **Same-Origin Policy Enforcement**: Updated [config.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/config.js) to automatically attach this header on all AJAX/fetch calls. Since the browser's Same-Origin Policy prevents cross-origin websites from attaching custom request headers to cross-origin requests, CSRF attacks are mathematically blocked.
    3. **Preflight OPTIONS Alignment**: Configured the CORS middleware to formally allow preflight requests carrying `X-Requested-With` and `Authorization` headers.

### 2.10 Restricted CSP `unsafe-eval` in Production
*   **Problem**: The Content Security Policy (CSP) whitelisted `'unsafe-eval'` in the `script-src` directive globally. This completely bypassed modern browser protections against script execution injection, significantly increasing vulnerability to Cross-Site Scripting (XSS).
*   **Resolution**: Overhauled the Helmet CSP setup in [server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js) to conditionally omit `'unsafe-eval'` in production environments (`process.env.NODE_ENV === 'production'`) while allowing it in development mode for debugging.

### 2.11 Persistent Admin Lockout State
*   **Problem**: In [rateLimiter.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/middleware/rateLimiter.js), failed login attempts and temporary lockout states for the admin dashboard were tracked in-memory using JavaScript `Map` objects. This was easily bypassed by targeting different cluster instances under PM2, or by waiting for a process restart.
*   **Resolution**:
    1. **SQLite Persisted Storage**: Created the `admin_lockout` table in [database.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/database.js).
    2. **State-Saving rateLimiter**: Updated the `rateLimiter.js` middleware helpers (`recordFailedAdminLogin`, `clearFailedAdminLogins`, `getAdminLockStatus`) to query and persist lockout state in SQLite. This ensures persistent brute-force lockout states across server restarts and cluster processes.
    3. **Cleanup and Test Isolation**: Configured hourly background cleanup routines to sweep expired lockout entries, and updated the test database cleanup helper in [tests/helpers.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/tests/helpers.js) to purge `admin_lockout` between tests.

### 2.12 Secure User-ID-Based Payment Authorization
*   **Problem**: In [payments.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/payments.js), the payment submission ownership check previously compared email strings instead of user ID hashes. If a user updated their email on Clerk, they lost access to their registrations. Additionally, the payment details lookup endpoint `/payment/:refId` was open to any logged-in user, leaking payment statuses and UTRs to unauthorized callers.
*   **Resolution**:
    1. **Strict Payment Submission Check**: Updated `POST /api/payment/submit` to check `reg.userId !== req.user.id` as the primary authorization criteria (retaining case-insensitive email matching as a fallback for test data).
    2. **Secure Payment Lookup**: Overhauled `GET /api/payment/:refId` to enforce a strict registration-linked ownership check, preventing logged-in users from querying transaction details or UTRs belonging to other registrants.

### 2.13 Mitigated SQLite Concurrency Risks under PM2
*   **Problem**: The PM2 configuration [ecosystem.config.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/ecosystem.config.js) was configured to run the application using `instances: 'max'` in `exec_mode: 'cluster'`. Because SQLite does not support highly concurrent multi-process writes, clustering the server across multiple CPU cores poses a risk of `SQLITE_BUSY` transaction write lockups and potential database file corruption.
*   **Resolution**: Configured PM2 to use `instances: 1` and `exec_mode: 'fork'`. Since WAL mode handles read scaling natively, a single-instance architecture is highly recommended for SQLite and completely eliminates any multi-process lock conflict concerns.

### 2.14 Decoupled Database Initialization Side-Effects
*   **Problem**: The database driver module [database.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/database.js) executed database schema creation, table triggers, data migrations, and default admin seeding immediately upon import. This side-effectful behavior made tests and modules tightly coupled and hard to isolate.
*   **Resolution**: Wrapped all schema setup, triggers, migrations, and seeder logic inside a clean, callable `initDatabase()` function. Configured [server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js) to trigger `db.initDatabase()` explicitly on server boot before listening.

### 2.15 Enforced Transaction Isolation for Registration Status Updates
*   **Problem**: In [registrations.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/registrations.js), the endpoint `PATCH /registration/:refId/status` updated registration status using a non-atomic read-then-write sequence, creating a classic Time-of-Check to Time-of-Use (TOCTOU) race condition.
*   **Resolution**: Wrapped the status validation, row selection, and update execution inside an explicit database transaction (`db.transaction()`). This guarantees strict atomic isolation during status changes.

### 2.16 Resolved Undefined Database Reference in Health Check
*   **Problem**: In [server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js), the database connection `db` was imported at the bottom of the file (line 272), but the health check endpoint `/api/v1/health` (line 165) referenced `db` internally. While JavaScript's module loading allowed this to function since the handler wasn't executed until after load, this hoisting dependency was extremely fragile and confusing.
*   **Resolution**: Relocated the `const db = require('./database')` statement and the `db.initDatabase()` call to the top-level import block of `server.js` alongside all other core dependency declarations.

### 2.17 Standardized Multer Import
*   **Problem**: Inside the Express global error-handling middleware inside [server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js) (line 252), `multer` was dynamically required on every invocation of an unhandled exception. This created an inefficient dependency loading pattern inside a critical exception handler block.
*   **Resolution**: Cleaned up the error handler middleware and moved `const multer = require('multer')` to the top-level imports of `server.js`.

### 2.18 Central API Version Manager & Deprecation Strategy
*   **Problem**: The application routed endpoints under the `/api/v1/` prefix, but mounted individual route files directly onto the app object. There was no centralized router structure for managing multiple parallel API versions (e.g. `/v1` and `/v2` side-by-side) or gracefully sunsetting and deprecating legacy API endpoints.
*   **Resolution**:
    1. **Unified Version Manager**: Created [api.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/api.js) to bundle and namespace all endpoints. Consolidates routing into a single entry point mounted under `/api` inside `server.js`.
    2. **Graceful Deprecation Support**: Implemented a reusable, RFC 8594-compliant `deprecateVersion()` middleware utility that appends standardized HTTP deprecation headers (`Deprecation`, `Sunset`, and successor link headers) to response headers during version transitions.

### 2.19 Integrated Winston Logging in Auth Middleware
*   **Problem**: The authentication middleware [auth.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/middleware/auth.js) used standard `console.error` to dump Clerk session verification failures. This bypassed the global Winston transport log-rotation structure, meaning auth errors were not written to the file logs (`logs/error-*.log`).
*   **Resolution**: Imported the Winston `logger` module and replaced `console.error` with `logger.error()` in the exception handling block of `userAuth()`.

### 2.20 Implemented Resilient JSON Parsing for Registrations
*   **Problem**: Across multiple endpoints in [registrations.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/registrations.js) and [auth.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/auth.js), raw database strings representing sports arrays were parsed directly with `JSON.parse(regRow.sports)`. Any manual database modifications or database file corruption leading to invalid JSON would crash request flows with an unhandled parse exception.
*   **Resolution**:
    1. **Safe Parser Helper**: Added `safeParseJson()` to [helpers.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/utils/helpers.js) which executes JSON decoding inside a try-catch block and returns an empty array fallback on failure.
    2. **Standardized Parser Usage**: Replaced all occurrences of `JSON.parse` for database-derived registration columns across auth and registrations routes with `safeParseJson()`.

### 2.21 Database Indexes for Common Query Patterns
*   **Problem**: The SQLite database lacked index configurations for several properties that are frequently filtered or looked up. Specifically:
    - `contacts(status)` (used frequently in admin stats counts)
    - `payments(status)` (used frequently in admin dashboard status counts)
    - `registrations(email)` (used frequently during user login profile lookups and registrations)
    Without these indexes, the engine was forced to run full-table scans, which would degrade performance as the user count scales.
*   **Resolution**: Added `idx_contacts_status`, `idx_payments_status`, and `idx_registrations_email` database indexes to the schema initialization inside [database.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/database.js).

### 2.22 Consolidated Admin Stats Endpoint Queries
*   **Problem**: Inside [admin.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/routes/admin.js) (lines 33-57), the `/stats` endpoint executed 10 sequential database requests (`SELECT COUNT(*) ...`) to gather dashboard data, leading to substantial cold query overhead and thread blocking on SQLite.
*   **Resolution**: Consolidated the separate queries into 4 highly-optimized SQL aggregation calls using conditional `SUM(CASE WHEN...)` statements to compute group counts dynamically in the database engine, reducing query volume by 60%.

### 2.23 Optimized Film Grain Rendering Loops
*   **Problem**: In [main.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/main.js) (lines 248-259) and the 404 handler [404.html](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/404.html), the canvas-based film grain generators generated new `ImageData` frames on the fly. This invoked ~780,000 random number calculations (`Math.random()`) every second at 12fps, causing frame rendering jank and high CPU usage on client devices.
*   **Resolution**: Pre-generated a pool of 10 static grain frame buffers on page load and configured the rendering loops to cycle through them. This dropped the CPU calculation overhead to virtually 0% while maintaining the identical visual noise aesthetic.

### 2.24 Visibility-Aware Gallery Dot Animations
*   **Problem**: Inside [main.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/main.js) (lines 210-216), the active dot indicator loop for the gallery carousel was powered by an infinite `requestAnimationFrame` loop that fired indefinitely, even when the gallery section was off-screen or the browser tab was backgrounded. This caused unnecessary GPU context switching and wasted battery power.
*   **Resolution**: Wrapped the loop with an `IntersectionObserver` targeting the carousel track and coupled it with a window `visibilitychange` listener. The animation loop now dynamically halts when the carousel is off-screen or backgrounded, restarting only when visible.

### 2.25 Debounced DOM Mutation Observer for Keyboard Interactions
*   **Problem**: In [main.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/main.js) (lines 381-384), a `MutationObserver` observed `document.body` with `subtree: true` to dynamically wire keydown handlers to dynamic elements. It triggered query scans on *every* DOM modification (e.g. Clerk status overlays, scroll widgets, countdown tick renders), leading to frame rendering drops and interface jank.
*   **Resolution**: Debounced the `MutationObserver` callback handler by wrapping `setupKeyboardInteractions()` inside a `setTimeout` window combined with a non-blocking `requestIdleCallback` wrapper. Keyboard accessibility setup now runs asynchronously only during idle browser threads.

### 2.26 Resolved Clerk Auth Modal Loading Race Conditions
*   **Problem**: The custom Clerk login/register overlay in [auth.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/auth.js) occasionally suffered from mounting race conditions. If a user clicked login/register, the modal would render a blank container because the Clerk script wasn't fully loaded, or Clerk auto-redirected internally instead of rendering because the user already carried a valid active session.
*   **Resolution**:
    1. **Pre-load Await Integration**: Added a Promise-based dynamic load queue to ensure `Clerk.load()` completes fully before attempting mounting.
    2. **Immediate Sync Mount**: Replaced the fragile `setTimeout(..., 50)` delay with direct synchronous mounting via `mountClerkAuth()`.
    3. **Active Session Auto-Sync**: Added an explicit check (`window.Clerk.user`) to skip mounting entirely if the user has an active session, automatically synchronizing the user state into local storage, updating the header UI, and closing the modal.

### 2.27 Removed Dynamic Checkbox Inline Handlers for CSP Compliance
*   **Problem**: Dynamically generated checkboxes in both [auth.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/auth.js) and [registration.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/registration.js) utilized inline `onchange="window.updateAddSportsFee(...)"` and `onchange="updateLookupSportsFee(...)"` attributes. These inline script elements violated the strict, hardened Content Security Policy (CSP) when `'unsafe-inline'` was removed.
*   **Resolution**:
    1. **Decoupled Attributes**: Replaced the `onchange="..."` attributes in the dynamic HTML templates with `data-action="..."` and `data-accom="..."` HTML5 data attributes.
    2. **Container Event Delegation**: Added dedicated programmatic `change` event listeners on the static parent containers (`#p-sports-checkboxes` and `#lookup-sports-checkboxes`) inside [main.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/main.js) to intercept status changes and call recalculations cleanly.

### 2.28 Added JSON Parsing Error Boundary to API Calls
*   **Problem**: In [config.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/config.js) (lines 149-151), the `apiCall` wrapper called `res.json()` directly. If the server returned an HTML error response (e.g. Nginx 502/504 pages), `res.json()` would throw an unhandled `SyntaxError`, bypassing connection error messages.
*   **Resolution**: Wrapped `res.json()` in a `try/catch` block. If parsing fails, the client returns a graceful error response payload: `{ success: false, errors: ['Invalid server response. Please try again.'] }`, which triggers a toast notification to the user.

### 2.29 Fixed Auth Modal Tab Routing Parameters
*   **Problem**: In [auth.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/js/auth.js) (lines 251-253), both `authLogin()` and `authSignup()` legacy bridge functions invoked `openAuthModal()` without passing a target tab parameter. This resulted in the signup option incorrectly opening the default sign-in screen.
*   **Resolution**: Updated `authLogin()` to call `openAuthModal('login')` and `authSignup()` to call `openAuthModal('signup')`, ensuring proper modal tab initialization.

### 2.30 Restored Missing Registration Fields in User Status Endpoint
*   **Problem**: The dynamic player registration list in the profile modal was rendering blank college names and missing accommodation details. This occurred because the `/api/v1/auth/me` endpoint in [auth.js (route)](file:///c:/Users/laksh/./.gemini/antigravity/quasar2026/backend/routes/auth.js) only selected and returned a subset of registration columns (`refId`, `sports`, `fees`, and `status`), leaving out `college`, `accommodation`, and others.
*   **Resolution**: Expanded the registrations mapping block in `/auth/me` to fully select and return `name`, `college`, `collegeId`, `year`, `email`, `phone`, `accommodation`, and `registeredAt` properties, ensuring a complete synchronization of registration records in the frontend profile card.

### 2.31 Reinforced Docker Secrets Security
*   **Problem**: The Docker build environment risked leaking secret variables (stored in `.env` or `.env.production`) or database files if built without strict pattern exclusion rules, making sensitive credentials extractable from compiled images.
*   **Resolution**: Hardened [.dockerignore](file:///c:/Users/laksh/./.gemini/antigravity/quasar2026/.dockerignore) to explicitly ignore `.env.*` wildcards, database directories via `*.db*`, local backups (`backend/backups/`), runtime uploads/logs (`backend/uploads/`, `backend/logs/`), and test/coverage assets (`tests/`, `coverage/`), ensuring that sensitive assets are injected at container run-time only.

### 2.32 Integrated Container Health Checks
*   **Problem**: The Docker image ran without a health monitoring policy, meaning container orchestration engines (like Docker Swarm, Kubernetes, or ECS) could not automatically detect if the server became unresponsive, hung, or crashed internally.
*   **Resolution**: Added a `HEALTHCHECK` directive inside [Dockerfile](file:///c:/Users/laksh/./.gemini/antigravity/quasar2026/Dockerfile) that queries the `/api/v1/health` check endpoint every 30 seconds using Node's native HTTP library, enabling automated container self-healing.

### 2.33 Added CSRF Request Headers to Admin Panel Fetches
*   **Problem**: While the main player frontend utilizing `config.js` properly attached the `'X-Requested-With': 'XMLHttpRequest'` header to prevent CSRF attacks, the admin dashboard panel [admin.html](file:///c:/Users/laksh/./.gemini/antigravity/quasar2026/public/admin.html) performed direct `fetch()` calls. Consequently, all non-GET admin actions (including login, updating verification status, editing, and deleting registrations) failed with a `403 Forbidden` error payload: `"CSRF protection: missing or invalid custom header"`.
*   **Resolution**: Added the `'X-Requested-With': 'XMLHttpRequest'` header configuration parameter to all fetch endpoints inside [admin.html](file:///c:/Users/laksh/./.gemini/antigravity/quasar2026/public/admin.html), aligning them with the backend CSRF verification rules.

---

## 3. Future Security & Performance Recommendations

The following items are recommended for the next phase of development:

### 3.1 Persistent IP-Based Rate Limiting
*   **Current State**: General IP-based endpoint rate limiters are tracked in-memory.
*   **Weakness**: PM2 restarts wipe IP-based rate limiting counters.
*   **Recommendation**: Transition the general API express-rate-limit middleware to use a Redis store or SQLite store for absolute IP tracking.

### 3.2 Google Sheets Webhook Queue
*   **Current State**: Pushing registered players to the Google Sheets webhook is fire-and-forget.
*   **Weakness**: If the Google Script URL is slow, temporarily down, or rate-limited by Google, registration data is lost from the Sheet without warning.
*   **Recommendation**: Implement a background job queue (e.g., using a local SQLite table acting as a queue) that logs failed synchronization requests and retries them automatically.

### 3.3 Strict Admin Password Enforcements
*   **Current State**: The backend seeds and allows admin passwords without a minimum complexity check.
*   **Weakness**: Administrators could set weak, dictionary-guessable passwords.
*   **Recommendation**: Add strict password strength validation (minimum length, special characters, uppercase, and digits) inside the admin registration Zod schema.

### 3.4 Docker Database Volume Mounting
*   **Current State**: In production mode, the SQLite database defaults to `~/.quasar/quasar.db` (isolating it outside the workspace directory).
*   **Weakness**: Running the compiled Docker image directly without a volume will result in database records being lost whenever the container is restarted.
*   **Recommendation**: When running the production container, mount the database directory to a host volume to ensure persistence:
    ```bash
    docker run -d -p 3000:3000 -v /data/quasar:/root/.quasar quasar2026
    ```
