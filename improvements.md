# QUASAR 2026 — Improvement & Security Suggestions

This document outlines recommended improvements for the QUASAR 2026 platform. These suggestions cover security enhancements, database indexing, API optimizations, UX improvements, and operational additions to make the application production-ready.

---

## 1. Security & Authentication

### 1.1 Cryptographically Secure Session Tokens
*   **Location:** [backend/server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js#L175-L177)
*   **Current State:**
    ```javascript
    function generateUserToken(email) {
      return Buffer.from(`user:${email}:${Date.now()}`).toString('base64');
    }
    ```
*   **Risk:** The generated tokens are predictable. An attacker who knows a user's email and can guess the approximate time of signup or login (within a few thousand milliseconds) can easily forge a token and hijack the session.
*   **Recommendation:** Use a cryptographically secure random token generation strategy or JSON Web Tokens (JWT).
*   **Example Implementation:**
    ```javascript
    const crypto = require('crypto');
    function generateUserToken() {
      return crypto.randomBytes(32).toString('hex');
    }
    ```

### 1.2 Validate Google Sign-In on the Backend
*   **Location:** [backend/server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js#L279)
*   **Current State:** The client POSTs `name`, `email`, and `googleId` directly from the browser context, and the backend creates/retrieves the user based on those values without verifying their authenticity.
*   **Risk:** Anyone can send an arbitrary POST request to `/api/auth/google` claiming a victim's email and any `googleId` to gain unauthorized access to their profile and registrations.
*   **Recommendation:** Install `google-auth-library` on the backend and pass the Google ID Token (`credential`) from the frontend for verification.
*   **Example Implementation:**
    ```javascript
    const { OAuth2Client } = require('google-auth-library');
    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

    app.post('/api/auth/google', async (req, res) => {
      const { credential } = req.body;
      try {
        const ticket = await client.verifyIdToken({
          idToken: credential,
          audience: process.env.GOOGLE_CLIENT_ID,
        });
        const payload = ticket.getPayload();
        const { name, email, sub: googleId } = payload;
        // Proceed to retrieve or insert user in SQLite
      } catch (err) {
        return res.status(401).json({ success: false, errors: ['Invalid Google token'] });
      }
    });
    ```

---

## 2. Database Integrity & Performance

### 2.1 Add Indexes on Foreign Keys and Query Targets
*   **Location:** [backend/database.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/database.js#L14-L89)
*   **Current State:** Foreign keys are defined (e.g. `userId` in `registrations` and `payments` tables) but indexes are not created. 
*   **Risk:** Lookups on registered sports, query statuses, and deleting users (cascade deletes) require full-table scans. With thousands of registrations, dashboard requests and query speeds will significantly slow down.
*   **Recommendation:** Add indices to query-heavy foreign and lookup columns:
    ```sql
    CREATE INDEX IF NOT EXISTS idx_registrations_user_id ON registrations(userId);
    CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(userId);
    CREATE INDEX IF NOT EXISTS idx_payments_ref_id ON payments(refId);
    CREATE INDEX IF NOT EXISTS idx_registrations_status ON registrations(status);
    ```

### 2.2 Wrap Check-and-Insert Logic in Transactions
*   **Location:** [backend/server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js#L359-L436) (and other endpoints)
*   **Current State:** The server checks for duplicates via a `SELECT` query and then inserts new records using `INSERT` queries separately.
*   **Risk:** Under high concurrent load (when registration opens), multiple requests can run matching select checks simultaneously and write duplicate registrations or payments.
*   **Recommendation:** Use SQLite transaction support in `better-sqlite3`:
    ```javascript
    const insertRegistration = db.transaction((regData) => {
      const existing = db.prepare('SELECT 1 FROM registrations WHERE email = ?').get(regData.email);
      if (existing) throw new Error('Duplicate registration');
      db.prepare('INSERT INTO registrations ...').run(...);
    });
    ```

---

## 3. API Design & File Handling

### 3.1 Avoid Base64 Payload for Screenshots
*   **Location:** [backend/server.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/server.js#L546) and [validation.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/backend/validation.js#L88)
*   **Current State:** Screenshot images are converted to base64 strings on the frontend and sent inside JSON payloads.
*   **Risk:** Base64 increases the size by ~33%. Decoding large base64 buffers in standard JSON parsing blocks the single-threaded Node.js event loop, which can freeze the server for other concurrent users.
*   **Recommendation:** Use a multipart form parser like `multer` to handle files as binary uploads instead of JSON string attributes.
*   **Example Implementation:**
    ```javascript
    const multer = require('multer');
    const upload = multer({ dest: 'backend/uploads/', limits: { fileSize: 5 * 1024 * 1024 } });

    app.post('/api/payment/submit', upload.single('screenshot'), (req, res) => {
      const screenshotFile = req.file; // Accessible details on disk
      const { refId, utr, amount, mode, paymentDate } = req.body;
      // Store in SQLite database
    });
    ```

---

## 4. User Experience (UX)

### 4.1 Auto-fill Reference ID on Payment
*   **Location:** [public/app.js](file:///c:/Users/laksh/.gemini/antigravity/quasar2026/public/app.js)
*   **Recommendation:** When a player registers successfully, auto-populate the reference ID and calculated total fee into the Payment Portal, and direct the user there dynamically rather than requiring them to copy, scroll, and select.

---

## 5. Operations & DevOps

### 5.1 Add Automated Email Notifications
*   **Current State:** Data is forwarded to Google Sheets via Apps Script webhooks, but players don't receive direct confirmation emails.
*   **Recommendation:** Use `nodemailer` or an API provider (such as SendGrid, Mailgun, or Amazon SES) to send automated confirmation emails on:
    1. Account creation / signup verification.
    2. Registration submission (containing the Reference ID and payment instructions).
    3. Payment status confirmation or rejection alerts.
