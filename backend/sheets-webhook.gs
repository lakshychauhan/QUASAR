// ═══════════════════════════════════════════════════════════
//  QUASAR 2026 — Google Sheets Webhook
//  Paste this entire file into script.google.com
//  Deploy → Web App → Execute as: Me, Access: Anyone
// ═══════════════════════════════════════════════════════════

// ── Column headers ──────────────────────────────────────────
const REG_HEADERS = [
  'Timestamp', 'Ref ID', 'Name', 'College ID', 'College',
  'Year', 'Email', 'Phone', 'Sports', 'Accommodation',
  'Sport Fee (₹)', 'Accom Fee (₹)', 'Total Fee (₹)', 'Status'
];

const CONTACT_HEADERS = [
  'Timestamp', 'Ticket ID', 'Name', 'Email',
  'Query Type', 'Message', 'Status'
];

// ── GET handler (health check — browsers hit this when visiting the URL) ──
function doGet(e) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'QUASAR 2026 Sheets Webhook', status: 'running' }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ── Entry point ─────────────────────────────────────────────
function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (payload.type === 'registration') {
      const sheet = getOrCreateSheet(ss, 'Registrations', REG_HEADERS);
      sheet.appendRow([
        payload.timestamp,
        payload.refId,
        payload.name,
        payload.collegeId,
        payload.college,
        payload.year,
        payload.email,
        payload.phone,
        payload.sports,
        payload.accommodation,
        payload.sportFee,
        payload.accomFee,
        payload.totalFee,
        payload.status
      ]);
    } else if (payload.type === 'contact') {
      const sheet = getOrCreateSheet(ss, 'Contacts', CONTACT_HEADERS);
      sheet.appendRow([
        payload.timestamp,
        payload.ticketId,
        payload.name,
        payload.email,
        payload.queryType,
        payload.message,
        payload.status
      ]);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── Helper: get sheet by name, create with headers if missing ─
function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    // Bold header row
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#1a1a2e');
    headerRange.setFontColor('#00e5ff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// ── Test function (run manually in Apps Script editor to verify) ─
function testRegistration() {
  const mock = {
    postData: {
      contents: JSON.stringify({
        type: 'registration',
        timestamp: new Date().toISOString(),
        refId: 'QSR-TEST01',
        name: 'Test Student',
        collegeId: 'TST001',
        college: 'Test College',
        year: '2nd Year',
        email: 'test@example.com',
        phone: '+91 99999 00000',
        sports: 'Football, Cricket',
        accommodation: 'Yes',
        sportFee: 1600,
        accomFee: 500,
        totalFee: 2100,
        status: 'pending_payment'
      })
    }
  };
  const result = doPost(mock);
  Logger.log(result.getContent());
}
