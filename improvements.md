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

---

## 3. Future Security & Performance Recommendations

The following items are recommended for the next phase of development:

### 3.1 Persistent Rate Limiting
*   **Current State**: Rate limiting and admin lockout data are tracked in-memory using JavaScript `Map` objects.
*   **Weakness**: If the server crashes or restarts (e.g., PM2 cluster reloading), all rate limit counters and admin login lockout states are wiped.
*   **Recommendation**: Transition to a database-backed or Redis-backed store for IP-based rate limiting to prevent spam and persistent brute-force attacks across server restarts.

### 3.2 Google Sheets Webhook Queue
*   **Current State**: Pushing registered players to the Google Sheets webhook is fire-and-forget.
*   **Weakness**: If the Google Script URL is slow, temporarily down, or rate-limited by Google, registration data is lost from the Sheet without warning.
*   **Recommendation**: Implement a background job queue (e.g., using a local SQLite table acting as a queue) that logs failed synchronization requests and retries them automatically.

### 3.3 Strict Admin Password Enforcements
*   **Current State**: The backend seeds and allows admin passwords without a minimum complexity check.
*   **Weakness**: Administrators could set weak, dictionary-guessable passwords.
*   **Recommendation**: Add strict password strength validation (minimum length, special characters, uppercase, and digits) inside the admin registration Zod schema.

### 3.4 CSRF Protection for API Actions
*   **Current State**: While Helmet and CORS are active, state-changing non-GET API requests (like registration submission and profile updates) do not explicitly validate CSRF tokens.
*   **Weakness**: Potential risk of Cross-Site Request Forgery if a player is logged into another malicious tab.
*   **Recommendation**: Implement standard double-submit CSRF cookie checks or anti-CSRF token verification on state-changing REST endpoints.
