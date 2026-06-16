const nodemailer = require('nodemailer');
const logger = require('./logger');

// ── Transporter Setup ──
let transporter = null;
const useSMTP = !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

if (useSMTP) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: parseInt(process.env.SMTP_PORT || '587', 10) === 465, // true for 465, false for other ports
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

  // Verify transporter connection on startup
  transporter.verify((error, success) => {
    if (error) {
      logger.error(`[Email] SMTP Connection verification failed: ${error.message}`, { error });
    } else {
      logger.info('[Email] SMTP Connection verified successfully. Ready to send emails.');
    }
  });
} else {
  logger.info('[Email] SMTP credentials not fully configured. Email service will run in console log/simulation fallback mode.');
}

const fromAddress = process.env.SMTP_FROM || '"QUASAR 2026 Support" <no-reply@quasar2026.com>';

// ── HTML Email Layout Builder ──
function buildHtmlLayout(title, preheader, contentHtml) {
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${title}</title>
      <style>
        body {
          margin: 0;
          padding: 0;
          background-color: #02020a;
          color: #e8e0ff;
          font-family: 'Rajdhani', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        .wrapper {
          width: 100%;
          table-layout: fixed;
          background-color: #02020a;
          padding: 40px 0;
        }
        .container {
          max-width: 600px;
          margin: 0 auto;
          background: #0a0a1a;
          border: 1px solid rgba(61, 155, 255, 0.18);
          border-radius: 8px;
          overflow: hidden;
          box-shadow: 0 10px 40px rgba(0, 0, 0, 0.6);
        }
        .header {
          background: linear-gradient(135deg, #0a0a1a 0%, #1a0033 100%);
          padding: 30px;
          text-align: center;
          border-bottom: 2px solid #ffb300;
        }
        .header h1 {
          margin: 0;
          font-family: 'Bebas Neue', 'Arial Black', sans-serif;
          font-size: 36px;
          letter-spacing: 4px;
          color: #fff;
          text-shadow: 0 0 15px rgba(255, 179, 0, 0.4);
        }
        .header h1 span {
          color: #ffb300;
        }
        .content {
          padding: 40px 30px;
          line-height: 1.6;
          font-size: 16px;
        }
        .accent-text {
          color: #3dc8ff;
          font-weight: bold;
        }
        .highlight-box {
          background: rgba(61, 200, 255, 0.05);
          border: 1px dashed rgba(61, 200, 255, 0.3);
          border-radius: 4px;
          padding: 20px;
          margin: 25px 0;
          text-align: center;
          font-family: 'Space Mono', 'Courier New', Courier, monospace;
        }
        .ref-id {
          font-size: 24px;
          color: #ffb300;
          letter-spacing: 2px;
          font-weight: bold;
          margin: 10px 0;
        }
        .btn {
          display: inline-block;
          background: linear-gradient(135deg, #ffb300, #ff6400);
          color: #000 !important;
          font-weight: bold;
          text-transform: uppercase;
          letter-spacing: 2px;
          text-decoration: none;
          padding: 12px 30px;
          margin: 20px 0;
          border-radius: 4px;
          box-shadow: 0 4px 15px rgba(255, 100, 0, 0.3);
        }
        .table-details {
          width: 100%;
          border-collapse: collapse;
          margin: 20px 0;
        }
        .table-details th {
          text-align: left;
          font-family: 'Space Mono', 'Courier New', Courier, monospace;
          font-size: 12px;
          text-transform: uppercase;
          color: #3dc8ff;
          border-bottom: 1px solid rgba(61, 155, 255, 0.15);
          padding: 10px 5px;
        }
        .table-details td {
          padding: 12px 5px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          font-size: 15px;
        }
        .footer {
          background: #05050f;
          padding: 30px;
          text-align: center;
          font-size: 12px;
          color: rgba(255, 255, 255, 0.4);
          border-top: 1px solid rgba(61, 155, 255, 0.1);
        }
        .footer a {
          color: #3dc8ff;
          text-decoration: none;
        }
      </style>
    </head>
    <body>
      <div class="wrapper">
        <!-- Preheader text for inbox previews -->
        <div style="display: none; max-height: 0px; overflow: hidden;">
          ${preheader}
        </div>
        <div class="container">
          <div class="header">
            <h1>QUASAR<span>2026</span></h1>
          </div>
          <div class="content">
            ${contentHtml}
          </div>
          <div class="footer">
            <p>&copy; 2026 BKBIET Pilani &bull; Annual Inter-College Sports Extravaganza</p>
            <p>Need support? Contact us at <a href="mailto:quasar2026@bkbiet.ac.in">quasar2026@bkbiet.ac.in</a></p>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}

// ── Send Mail Wrapper ──
async function sendMail({ to, subject, preheader, contentHtml }) {
  const title = subject;
  const html = buildHtmlLayout(title, preheader, contentHtml);

  if (useSMTP && transporter) {
    try {
      const info = await transporter.sendMail({
        from: fromAddress,
        to,
        subject,
        html
      });
      logger.info(`[Email] Email sent successfully to ${to}. MessageId: ${info.messageId}`, { to, subject });
      return true;
    } catch (err) {
      logger.error(`[Email] Failed to send email to ${to}: ${err.message}`, { error: err, to, subject });
      return false;
    }
  } else {
    // Console log fallback for simulation mode
    logger.info(`
=========================================
[SIMULATED EMAIL SENT]
To: ${to}
Subject: ${subject}
Preheader: ${preheader}
Content:
${contentHtml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}
=========================================
    `);
    return true;
  }
}

// ── Email Templates ──

/**
 * 1. Welcome / Account Creation Email
 */
async function sendWelcomeEmail(user) {
  const subject = 'Welcome to QUASAR 2026!';
  const preheader = 'Your account has been created successfully. Welcome to the grid.';
  const contentHtml = `
    <p>Hi <span class="accent-text">${user.name}</span>,</p>
    <p>Your account has been successfully created for the <strong>QUASAR 2026</strong> Sports Fest portal!</p>
    <p>You can now register for sports events, manage your bookings, and upload your payment proofs.</p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="${process.env.ALLOWED_ORIGINS || 'http://localhost:3000'}" class="btn">Access Portal ➔</a>
    </div>

    <p>Looking forward to seeing you compete!</p>
    <p>Best regards,<br><strong>QUASAR 2026 Organizing Committee</strong></p>
  `;

  return sendMail({ to: user.email, subject, preheader, contentHtml });
}

/**
 * 2. Registration Submission Email
 */
async function sendRegistrationEmail(user, registration) {
  const subject = `QUASAR 2026 Registration Submitted: ${registration.refId}`;
  const preheader = `Reference ID: ${registration.refId}. Confirm your sports entry by completing the payment.`;

  const sportsList = registration.sports.join(', ');
  const accommodationStatus = registration.accommodation ? 'Yes' : 'No';

  const contentHtml = `
    <p>Hi <span class="accent-text">${registration.name}</span>,</p>
    <p>Thank you for registering for <strong>QUASAR 2026</strong>! Your registration details have been received successfully.</p>
    
    <div class="highlight-box">
      <div>YOUR REFERENCE ID</div>
      <div class="ref-id">${registration.refId}</div>
      <div style="font-size: 11px; color: rgba(255,255,255,.4)">Keep this ID safe. You will need it to upload payment proof or check your status.</div>
    </div>

    <h3>Registration Summary</h3>
    <table class="table-details">
      <thead>
        <tr>
          <th style="width: 40%">Detail</th>
          <th style="width: 60%">Value</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>College</strong></td>
          <td>${registration.college}</td>
        </tr>
        <tr>
          <td><strong>Registered Sports</strong></td>
          <td>${sportsList}</td>
        </tr>
        <tr>
          <td><strong>Accommodation</strong></td>
          <td>${accommodationStatus}</td>
        </tr>
        <tr>
          <td><strong>Registration Fee</strong></td>
          <td style="color: #ffb300; font-weight: bold;">₹${registration.fees.sportFee}</td>
        </tr>
        <tr>
          <td><strong>Accommodation Fee</strong></td>
          <td style="color: #ffb300; font-weight: bold;">₹${registration.fees.accomFee}</td>
        </tr>
        <tr>
          <td><strong>Total Payable</strong></td>
          <td style="color: #3dc8ff; font-weight: bold; font-size: 18px;">₹${registration.fees.total}</td>
        </tr>
      </tbody>
    </table>

    <h3>Payment Instructions</h3>
    <p>To finalize your entry, please make the payment using one of the modes below:</p>
    <ul>
      <li><strong>UPI ID / QR code:</strong> Pay to <code>quasar2026@upi</code></li>
      <li><strong>Bank Transfer:</strong> Account Number <code>1234567890</code>, IFSC <code>BARB0PILANI</code>, Bank of Baroda, Pilani Branch</li>
    </ul>
    
    <p>Once paid, log into the portal and upload your payment transaction receipt/screenshot using your Reference ID: <span class="accent-text">${registration.refId}</span>.</p>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${process.env.ALLOWED_ORIGINS || 'http://localhost:3000'}#payment" class="btn">Upload Payment Proof ➔</a>
    </div>

    <p>Best regards,<br><strong>QUASAR 2026 Organizing Committee</strong></p>
  `;

  return sendMail({ to: registration.email, subject, preheader, contentHtml });
}

/**
 * 3. Payment Confirmed / Registration Verified Email
 */
async function sendPaymentVerifiedEmail(user, payment) {
  const subject = `Payment Verified - QUASAR 2026 Confirmed [${payment.refId}]`;
  const preheader = `Your payment of ₹${payment.amount} has been verified. Welcome to QUASAR 2026!`;

  const contentHtml = `
    <p>Hi <span class="accent-text">${user.name}</span>,</p>
    <p>We are excited to inform you that your payment for Reference ID <strong>${payment.refId}</strong> has been successfully verified by our finance team!</p>
    
    <div class="highlight-box" style="border-color: #00ff88; background: rgba(0, 255, 136, 0.03);">
      <div style="color: #00ff88; font-weight: bold;">STATUS: CONFIRMED</div>
      <div class="ref-id" style="color: #00ff88;">${payment.refId}</div>
      <div style="font-size: 13px;">Amount Verified: ₹${payment.amount} (UTR: ${payment.utr})</div>
    </div>

    <p>Your spot in the registered events is now locked in. Official fixtures, matches schedule, and ground assignments will be published on our portal soon.</p>
    <p>If you booked accommodation, please head directly to the Registration Desk in BKBIET Campus upon arrival on October 4, 2026, with your college ID card.</p>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${process.env.ALLOWED_ORIGINS || 'http://localhost:3000'}#lookup" class="btn">View Status Details ➔</a>
    </div>

    <p>Get ready for 4 days of glory!</p>
    <p>Best regards,<br><strong>QUASAR 2026 Organizing Committee</strong></p>
  `;

  return sendMail({ to: user.email, subject, preheader, contentHtml });
}

/**
 * 4. Payment Rejected Email
 */
async function sendPaymentRejectedEmail(user, payment) {
  const subject = `Payment Verification Failed - Action Required [${payment.refId}]`;
  const preheader = `Your payment proof for ${payment.refId} could not be verified. Please submit correct proof.`;

  const contentHtml = `
    <p>Hi <span class="accent-text">${user.name}</span>,</p>
    <p>We were unable to verify your payment proof for Reference ID <strong>${payment.refId}</strong>.</p>
    
    <div class="highlight-box" style="border-color: #ff3366; background: rgba(255, 51, 102, 0.03);">
      <div style="color: #ff3366; font-weight: bold;">STATUS: VERIFICATION FAILED</div>
      <div class="ref-id" style="color: #ff3366;">${payment.refId}</div>
      <div style="font-size: 13px; color: rgba(255, 255, 255, 0.7)">Submitted UTR: ${payment.utr} | Submitted Amount: ₹${payment.amount}</div>
    </div>

    <p><strong>Reason:</strong> The uploaded receipt screenshot or UTR number does not match our bank statements. Please ensure the payment was fully processed and that the screenshot clearly displays the UTR/Transaction ID, sender, and recipient details.</p>
    <p><strong>Next Steps:</strong> Please re-upload your correct transaction screenshot and details using the Payment Portal on the website.</p>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${process.env.ALLOWED_ORIGINS || 'http://localhost:3000'}#payment" class="btn" style="background: linear-gradient(135deg, #ff3366, #ff0055);">Re-upload Proof ➔</a>
    </div>

    <p>If you believe this is an error, feel free to contact our support team at <a href="mailto:quasar2026@bkbiet.ac.in">quasar2026@bkbiet.ac.in</a>.</p>
    <p>Best regards,<br><strong>QUASAR 2026 Organizing Committee</strong></p>
  `;

  return sendMail({ to: user.email, subject, preheader, contentHtml });
}

/**
 * 5. Password Reset OTP Email
 */
async function sendResetOtpEmail(user, otp) {
  const subject = 'QUASAR 2026 Password Reset Verification Code';
  const preheader = `Your password reset verification code is ${otp}.`;
  const contentHtml = `
    <p>Hi <span class="accent-text">${user.name}</span>,</p>
    <p>We received a request to set or reset the password for your <strong>QUASAR 2026</strong> account.</p>
    <p>Please use the following 6-digit verification code (OTP) to complete the process:</p>
    
    <div class="highlight-box">
      <div>VERIFICATION CODE</div>
      <div class="ref-id" style="color: #ffb300; letter-spacing: 5px; font-size: 32px;">${otp}</div>
      <div style="font-size: 11px; color: rgba(255,255,255,.4)">This code is valid for 15 minutes. If you did not request this change, you can safely ignore this email.</div>
    </div>

    <p>Best regards,<br><strong>QUASAR 2026 Organizing Committee</strong></p>
  `;

  return sendMail({ to: user.email, subject, preheader, contentHtml });
}

module.exports = {
  sendWelcomeEmail,
  sendRegistrationEmail,
  sendPaymentVerifiedEmail,
  sendPaymentRejectedEmail,
  sendResetOtpEmail
};
