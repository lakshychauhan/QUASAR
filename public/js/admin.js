// ── QUASAR 2026 Admin Dashboard ──────────────────────────
'use strict';

let TOKEN = '', regs = [], cons = [], pays = [];
const API = '/api/v1';

// ── CONFIRMATION MODAL HELPER ──────────────────────────────
let confirmCallback = null;

function showConfirm(title, message, onConfirm) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-message').textContent = message;
  confirmCallback = onConfirm;
  document.getElementById('confirm-modal').style.display = 'flex';
}

function closeConfirm() {
  document.getElementById('confirm-modal').style.display = 'none';
  confirmCallback = null;
}

// Bind confirmation buttons and initialize event listeners once script is parsed
document.addEventListener('DOMContentLoaded', () => {
  const yesBtn = document.getElementById('confirm-yes-btn');
  const noBtn = document.getElementById('confirm-no-btn');
  if (yesBtn) {
    yesBtn.addEventListener('click', () => {
      if (confirmCallback) confirmCallback();
      closeConfirm();
    });
  }
  if (noBtn) {
    noBtn.addEventListener('click', () => {
      closeConfirm();
    });
  }
  
  // Close confirmation modal on overlay click
  const confirmModal = document.getElementById('confirm-modal');
  if (confirmModal) {
    confirmModal.addEventListener('click', (e) => {
      if (e.target === confirmModal) closeConfirm();
    });
  }

  // Login form submit listener
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      doLogin();
    });
  }

  // Edit form submit listener
  const editForm = document.getElementById('edit-form');
  if (editForm) {
    editForm.addEventListener('submit', (e) => {
      e.preventDefault();
      saveRegistrationEdit();
    });
  }

  // Filter and search listeners
  const regSearch = document.getElementById('reg-search');
  if (regSearch) regSearch.addEventListener('input', renderRegs);
  const regSport = document.getElementById('reg-sport');
  if (regSport) regSport.addEventListener('change', renderRegs);
  const regStatus = document.getElementById('reg-status');
  if (regStatus) regStatus.addEventListener('change', renderRegs);

  const paySearch = document.getElementById('pay-search');
  if (paySearch) paySearch.addEventListener('input', renderPays);
  const payStatusFilter = document.getElementById('pay-status-filter');
  if (payStatusFilter) payStatusFilter.addEventListener('change', renderPays);

  const conSearch = document.getElementById('con-search');
  if (conSearch) conSearch.addEventListener('input', renderCons);

  // Global event delegation for clicks on elements with data-action
  document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.getAttribute('data-action');
    const refId = actionEl.getAttribute('data-refid');
    const status = actionEl.getAttribute('data-status');
    const tab = actionEl.getAttribute('data-tab');

    if (action === 'logout') {
      doLogout();
    } else if (action === 'switch-tab') {
      switchTab(tab);
    } else if (action === 'refresh') {
      loadAll();
    } else if (action === 'export-excel') {
      downloadExcel();
    } else if (action === 'close-edit-modal') {
      closeEditModal();
    } else if (action === 'update-status') {
      updateStatus(refId, status);
    } else if (action === 'open-edit-modal') {
      openEditModal(refId);
    } else if (action === 'delete-reg') {
      deleteReg(refId);
    } else if (action === 'view-screenshot') {
      viewScreenshot(refId);
    } else if (action === 'load-screenshot') {
      loadScreenshot(refId);
    } else if (action === 'verify-payment') {
      verifyPayment(refId, status);
    }
  });
});

// ── AUTH ─────────────────────────────────────────────────
async function doLogin() {
  const u = document.getElementById('l-user').value.trim();
  const p = document.getElementById('l-pass').value.trim();
  const err = document.getElementById('login-err');
  err.style.display = 'none';
  try {
    const r = await fetch(`${API}/admin/login`, {
      method:'POST', headers:{'Content-Type':'application/json', 'X-Requested-With':'XMLHttpRequest'},
      body: JSON.stringify({username:u, password:p})
    });
    const d = await r.json();
    if (!d.success) { 
      err.textContent = d.message || 'Invalid credentials. Try again.';
      err.style.display = 'block'; 
      return; 
    }
    TOKEN = d.token;
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('dashboard').style.display = 'block';
    loadAll();
  } catch(e) { err.textContent='Server error. Is the server running?'; err.style.display='block'; }
}

function doLogout() {
  TOKEN = ''; regs = []; cons = [];
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('dashboard').style.display = 'none';
  document.getElementById('l-pass').value = '';
}

// ── DATA LOADING ──────────────────────────────────────────
async function api(endpoint) {
  const r = await fetch(API + endpoint, { headers:{'x-admin-token':TOKEN, 'X-Requested-With':'XMLHttpRequest'} });
  return r.json();
}

async function loadAll() {
  try {
    const [sData, rData, cData, pData] = await Promise.all([
      api('/stats'), api('/registrations'), api('/contacts'), api('/payments')
    ]);
    if (sData.success) updateStats(sData.stats);
    if (rData.success) { regs = rData.registrations; renderRegs(); }
    if (cData.success) { cons = cData.contacts; renderCons(); }
    if (pData.success) { pays = pData.payments || []; renderPays(); }
    document.getElementById('last-refresh').textContent =
      'Last refresh: ' + new Date().toLocaleTimeString('en-IN');
    toast('Data refreshed', 's');
  } catch(e) { toast('Failed to load data', 'e'); }
}

function updateStats(s) {
  document.getElementById('s-total').textContent = s.totalRegistrations;
  document.getElementById('s-conf').textContent = s.confirmed;
  document.getElementById('s-pend').textContent = s.pendingPayment;
  document.getElementById('s-accom').textContent = s.withAccommodation;
  document.getElementById('s-rev').textContent = '₹' + s.totalRevenue.toLocaleString('en-IN');
  document.getElementById('s-tickets').textContent = s.openTickets;
  document.getElementById('s-pay-verified').textContent = s.verifiedPayments || 0;
  document.getElementById('s-pay-pending').textContent = s.pendingVerification || 0;
}

// ── TABS ──────────────────────────────────────────────────
function switchTab(t) {
  document.getElementById('panel-reg').style.display = t==='reg'?'block':'none';
  document.getElementById('panel-pay').style.display = t==='pay'?'block':'none';
  document.getElementById('panel-con').style.display = t==='con'?'block':'none';
  document.getElementById('tab-reg').classList.toggle('active', t==='reg');
  document.getElementById('tab-pay').classList.toggle('active', t==='pay');
  document.getElementById('tab-con').classList.toggle('active', t==='con');
}

// ── REGISTRATIONS ─────────────────────────────────────────
function renderRegs() {
  const q = document.getElementById('reg-search').value.toLowerCase();
  const sport = document.getElementById('reg-sport').value;
  const status = document.getElementById('reg-status').value;

  let filtered = regs.filter(r => {
    const matchQ = !q || r.name.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) || r.refId.toLowerCase().includes(q) ||
      r.college.toLowerCase().includes(q);
    const matchSport = !sport || r.sports.includes(sport);
    const matchStatus = !status || r.status === status;
    return matchQ && matchSport && matchStatus;
  });

  document.getElementById('reg-count').textContent = `${filtered.length} of ${regs.length} records`;

  const tbody = document.getElementById('reg-body');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="12" class="empty">No registrations found</td></tr>';
    return;
  }
  tbody.innerHTML = filtered.map(r => {
    let badgeClass = 'badge-pending';
    let badgeLabel = 'Pending';
    if(r.status==='confirmed') { badgeClass='badge-confirmed'; badgeLabel='Confirmed'; }
    else if(r.status==='payment_submitted') { badgeClass='badge-pending'; badgeLabel='Payment Submitted'; }
    else if(r.status==='payment_rejected') { badgeClass=''; badgeLabel='Pay Rejected'; }
    return `
    <tr>
      <td data-label="Ref ID"><span class="refid">${esc(r.refId)}</span></td>
      <td data-label="Name / ID"><strong>${esc(r.name)}</strong><br><span style="font-size:.75rem;color:rgba(255,255,255,.4)">${esc(r.collegeId)}</span></td>
      <td data-label="College">${esc(r.college)}</td>
      <td data-label="Year">${r.year}</td>
      <td data-label="Email" style="font-size:.8rem">${esc(r.email)}</td>
      <td data-label="Phone" style="font-size:.8rem">${esc(r.phone)}</td>
      <td data-label="Sports" style="font-size:.8rem">${r.sports.map(s => esc(s)).join(' · ')}</td>
      <td data-label="Accom.">${r.accommodation?'<span style="color:var(--green)">Yes</span>':'No'}</td>
      <td data-label="Total Fee" style="color:var(--accent);font-family:var(--font-m)">₹${r.fees.total.toLocaleString('en-IN')}</td>
      <td data-label="Status"><span class="badge ${badgeClass}" style="${r.status==='payment_rejected'?'background:rgba(255,51,102,.1);color:var(--red);border:1px solid rgba(255,51,102,.3)':''}">${badgeLabel}</span></td>
      <td data-label="Date" style="font-size:.75rem;color:rgba(255,255,255,.4)">${new Date(r.registeredAt).toLocaleDateString('en-IN')}</td>
      <td data-label="Actions">
        <div class="actions">
          ${r.status!=='confirmed'?`<button class="btn-confirm" data-action="update-status" data-refid="${esc(r.refId)}" data-status="confirmed">✓ Confirm</button>`:''}
          ${r.status==='confirmed'?`<button class="btn-confirm" style="color:#ffaa00;border-color:rgba(255,165,0,.3);background:rgba(255,165,0,.1)" data-action="update-status" data-refid="${esc(r.refId)}" data-status="pending_payment">↩ Pending</button>`:''}
          <button class="btn-confirm" style="color:var(--accent);border-color:rgba(0,229,255,.3);background:rgba(0,229,255,.05)" data-action="open-edit-modal" data-refid="${esc(r.refId)}">✎ Edit</button>
          <button class="btn-del" data-action="delete-reg" data-refid="${esc(r.refId)}">✕ Del</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

async function updateStatus(refId, status) {
  const statusLabel = status === 'confirmed' ? 'Confirmed' : 'Pending';
  showConfirm('Update Status', `Mark registration ${refId} as ${statusLabel}?`, async () => {
    try {
      const r = await fetch(`${API}/registration/${refId}/status`, {
        method:'PATCH', headers:{'Content-Type':'application/json','x-admin-token':TOKEN, 'X-Requested-With':'XMLHttpRequest'},
        body: JSON.stringify({status})
      });
      const d = await r.json();
      if (d.success) {
        const idx = regs.findIndex(r=>r.refId===refId);
        if (idx>-1) regs[idx].status = status;
        renderRegs();
        const sData = await api('/stats');
        if(sData.success) updateStats(sData.stats);
        toast(`${refId} marked as ${statusLabel}`, 's');
      }
    } catch(e) { toast('Update failed','e'); }
  });
}

async function deleteReg(refId) {
  showConfirm('Delete Registration', `Delete registration ${refId}? This cannot be undone.`, async () => {
    try {
      const r = await fetch(`${API}/registration/${refId}`, {
        method:'DELETE', headers:{'x-admin-token':TOKEN, 'X-Requested-With':'XMLHttpRequest'}
      });
      const d = await r.json();
      if (d.success) {
        regs = regs.filter(r=>r.refId!==refId);
        renderRegs();
        toast(`${refId} deleted`, 's');
      }
    } catch(e) { toast('Delete failed','e'); }
  });
}

// ── EDIT REGISTRATION ─────────────────────────────────────
function openEditModal(refId) {
  const r = regs.find(reg => reg.refId === refId);
  if (!r) { toast('Registration not found', 'e'); return; }

  document.getElementById('e-refid').value = r.refId;
  document.getElementById('e-name').value = r.name;
  document.getElementById('e-collegeId').value = r.collegeId;
  document.getElementById('e-college').value = r.college;
  
  // Format year options
  const yearOptions = ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year", "Post Graduate"];
  const yearSelect = document.getElementById('e-year');
  if (yearOptions.includes(r.year)) {
    yearSelect.value = r.year;
  } else {
    yearSelect.value = r.year + " Year"; 
  }

  document.getElementById('e-email').value = r.email;
  document.getElementById('e-phone').value = r.phone;

  // Set sports checkboxes
  const checkboxes = document.querySelectorAll('#e-sports-checkboxes input');
  checkboxes.forEach(cb => {
    cb.checked = r.sports.includes(cb.value);
  });

  // Set accommodation
  document.getElementById('e-accommodation').value = r.accommodation ? 'yes' : 'no';

  document.getElementById('edit-modal').style.display = 'flex';
}

function closeEditModal() {
  document.getElementById('edit-modal').style.display = 'none';
}

async function saveRegistrationEdit() {
  const refId = document.getElementById('e-refid').value;
  const name = document.getElementById('e-name').value.trim();
  const collegeId = document.getElementById('e-collegeId').value.trim();
  const college = document.getElementById('e-college').value.trim();
  const year = document.getElementById('e-year').value;
  const email = document.getElementById('e-email').value.trim();
  const phone = document.getElementById('e-phone').value.trim();

  const sports = [...document.querySelectorAll('#e-sports-checkboxes input:checked')].map(cb => cb.value);
  const accommodation = document.getElementById('e-accommodation').value;

  if (sports.length === 0) {
    toast('Select at least one sport', 'e');
    return;
  }

  const btn = document.getElementById('btn-edit-save');
  btn.textContent = 'SAVING...'; btn.disabled = true;

  try {
    const r = await fetch(`${API}/registration/${refId}/edit`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': TOKEN,
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify({
        name, collegeId, college, year, email, phone, sports, accommodation
      })
    });
    const d = await r.json();
    btn.textContent = 'SAVE CHANGES'; btn.disabled = false;

    if (d.success) {
      toast('Registration updated successfully!', 's');
      closeEditModal();
      loadAll(); // Reload everything to refresh UI tables and stats
    } else {
      (d.errors || [d.message || 'Failed to update']).forEach(e => toast(e, 'e'));
    }
  } catch (err) {
    btn.textContent = 'SAVE CHANGES'; btn.disabled = false;
    toast('Failed to save changes: ' + err.message, 'e');
  }
}

// ── PAYMENTS ──────────────────────────────────────────────
function renderPays() {
  const q = (document.getElementById('pay-search')?.value || '').toLowerCase();
  const statusFilter = document.getElementById('pay-status-filter')?.value || '';

  let filtered = pays.filter(p => {
    // Find the registration for this payment to get the name
    const reg = regs.find(r => r.refId === p.refId);
    const regName = reg ? reg.name.toLowerCase() : '';
    const matchQ = !q || p.refId.toLowerCase().includes(q) ||
      (p.utr && p.utr.toLowerCase().includes(q)) || regName.includes(q);
    const matchStatus = !statusFilter || p.status === statusFilter;
    return matchQ && matchStatus;
  });

  const countEl = document.getElementById('pay-count');
  if(countEl) countEl.textContent = `${filtered.length} of ${pays.length} payments`;

  const tbody = document.getElementById('pay-body');
  if (!tbody) return;
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="empty">No payments found</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(p => {
    const reg = regs.find(r => r.refId === p.refId);
    const name = reg ? esc(reg.name) : '<em>Unknown</em>';
    let badgeClass = 'badge-pending';
    let badgeLabel = 'Pending';
    if(p.status === 'verified') { badgeClass='badge-confirmed'; badgeLabel='Verified'; }
    else if(p.status === 'rejected') { badgeClass=''; badgeLabel='Rejected'; }

    return `
    <tr>
      <td data-label="Ref ID"><span class="refid">${esc(p.refId)}</span></td>
      <td data-label="Name"><strong>${name}</strong></td>
      <td data-label="UTR" style="font-family:var(--font-m);font-size:.75rem;color:var(--gold)">${esc(p.utr)}</td>
      <td data-label="Amount" style="color:var(--accent);font-family:var(--font-m)">₹${Number(p.amount).toLocaleString('en-IN')}</td>
      <td data-label="Mode" style="font-size:.8rem">${esc(p.mode)}</td>
      <td data-label="Date" style="font-size:.8rem">${esc(p.paymentDate) || '—'}</td>
      <td data-label="Screenshot">${p.screenshotData && p.screenshotData !== '[screenshot attached]' ?
        `<button class="btn-confirm" data-action="view-screenshot" data-refid="${esc(p.refId)}">👁 View</button>` :
        (p.screenshotData === '[screenshot attached]' ?
          `<button class="btn-confirm" data-action="load-screenshot" data-refid="${esc(p.refId)}">📷 Load</button>` : '—')
      }</td>
      <td data-label="Status"><span class="badge ${badgeClass}" style="${p.status==='rejected'?'background:rgba(255,51,102,.1);color:var(--red);border:1px solid rgba(255,51,102,.3)':''}">${badgeLabel}</span></td>
      <td data-label="Submitted" style="font-size:.75rem;color:rgba(255,255,255,.4)">${p.submittedAt ? new Date(p.submittedAt).toLocaleDateString('en-IN') : '—'}</td>
      <td data-label="Actions">
        <div class="actions">
          ${p.status !== 'verified' ? `<button class="btn-confirm" data-action="verify-payment" data-refid="${esc(p.refId)}" data-status="verified">✓ Verify</button>` : ''}
          ${p.status !== 'rejected' ? `<button class="btn-del" data-action="verify-payment" data-refid="${esc(p.refId)}" data-status="rejected">✕ Reject</button>` : ''}
          ${p.status === 'rejected' ? `<button class="btn-confirm" data-action="verify-payment" data-refid="${esc(p.refId)}" data-status="verified">✓ Verify</button>` : ''}
        </div>
      </td>
    </tr>`;
  }).join('');
}

async function verifyPayment(refId, status) {
  const action = status === 'verified' ? 'Verify' : 'Reject';
  showConfirm(`${action} Payment`, `${action} payment for ${refId}?`, async () => {
    try {
      const r = await fetch(`${API}/payment/${refId}/verify`, {
        method:'PATCH', headers:{'Content-Type':'application/json','x-admin-token':TOKEN, 'X-Requested-With':'XMLHttpRequest'},
        body: JSON.stringify({status})
      });
      const d = await r.json();
      if (d.success) {
        toast(`Payment ${refId} ${status}!`, 's');
        loadAll(); // Reload everything to get updated statuses
      } else {
        toast(d.message || 'Failed', 'e');
      }
    } catch(e) { toast('Verification failed','e'); }
  });
}

async function loadScreenshot(refId) {
  try {
    const r = await fetch(`${API}/payment/${refId}/screenshot`, {
      headers:{'x-admin-token':TOKEN, 'X-Requested-With':'XMLHttpRequest'}
    });
    if (r.ok) {
      const blob = await r.blob();
      const blobUrl = URL.createObjectURL(blob);
      // Update local data
      const pay = pays.find(p => p.refId === refId);
      if(pay) pay.screenshotData = blobUrl;
      viewScreenshot(refId);
    } else {
      const d = await r.json().catch(() => ({}));
      toast(d.message || 'Screenshot not found', 'e');
    }
  } catch(e) { toast('Failed to load screenshot','e'); }
}

function viewScreenshot(refId) {
  const pay = pays.find(p => p.refId === refId);
  if (!pay || !pay.screenshotData || pay.screenshotData === '[screenshot attached]') {
    loadScreenshot(refId);
    return;
  }
  // Open screenshot in a modal/popup
  const win = window.open('', 'Screenshot - ' + refId, 'width=600,height=700,scrollbars=yes');
  win.document.write(`
    <html><head><title>Payment Screenshot - ${refId}</title>
    <style>body{margin:0;background:#0a0a14;display:flex;align-items:center;justify-content:center;min-height:100vh}
    img{max-width:100%;max-height:95vh;object-fit:contain}
    h3{position:fixed;top:10px;left:10px;color:#00e5ff;font-family:monospace;font-size:12px;background:rgba(0,0,0,.8);padding:5px 10px}</style></head>
    <body><h3>${refId}</h3><img src="${pay.screenshotData}"></body></html>`);
}

// ── CONTACTS ─────────────────────────────────────────────
function renderCons() {
  const q = document.getElementById('con-search').value.toLowerCase();
  let filtered = cons.filter(c =>
    !q || c.name.toLowerCase().includes(q) ||
    c.email.toLowerCase().includes(q) ||
    c.ticketId.toLowerCase().includes(q)
  );
  document.getElementById('con-count').textContent = `${filtered.length} of ${cons.length} records`;
  const tbody = document.getElementById('con-body');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty">No messages found</td></tr>';
    return;
  }
  tbody.innerHTML = filtered.map(c => `
    <tr>
      <td data-label="Ticket ID"><span class="refid" style="color:var(--purple)">${esc(c.ticketId)}</span></td>
      <td data-label="Name"><strong>${esc(c.name)}</strong></td>
      <td data-label="Email" style="font-size:.8rem">${esc(c.email)}</td>
      <td data-label="Type" style="font-size:.8rem;color:var(--accent)">${esc(c.queryType)}</td>
      <td data-label="Message" style="font-size:.85rem;max-width:300px">${esc(c.message)}</td>
      <td data-label="Status"><span class="badge ${c.status==='open'?'badge-pending':'badge-confirmed'}">${esc(c.status)}</span></td>
      <td data-label="Date" style="font-size:.75rem;color:rgba(255,255,255,.4)">${new Date(c.submittedAt).toLocaleDateString('en-IN')}</td>
    </tr>`).join('');
}

// ── HELPERS ───────────────────────────────────────────────
function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function toast(msg, type='s') {
  const c = document.getElementById('toast-c');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  el.setAttribute('role', type === 'e' ? 'alert' : 'status');
  el.setAttribute('aria-live', type === 'e' ? 'assertive' : 'polite');
  el.addEventListener('click', () => el.remove());
  c.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ── EXCEL EXPORT ─────────────────────────────────────────
function loadSheetJS() {
  return new Promise((resolve, reject) => {
    if (window.XLSX) { resolve(); return; }
    const urls = [
      'https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
    ];
    let idx = 0;
    function tryNext() {
      if (idx >= urls.length) { reject(new Error('Could not load SheetJS from any CDN')); return; }
      const s = document.createElement('script');
      s.src = urls[idx++];
      s.onload = () => { if (window.XLSX) resolve(); else tryNext(); };
      s.onerror = tryNext;
      document.head.appendChild(s);
    }
    tryNext();
  });
}

async function downloadExcel() {
  const btn = document.getElementById('btn-export');
  const confirmed = regs.filter(r => r.status === 'confirmed');
  if (!confirmed.length) { toast('No confirmed registrations to export', 'e'); return; }

  btn.textContent = '⏳ GENERATING...';
  btn.style.pointerEvents = 'none';

  try {
    // Ensure SheetJS is loaded
    if (!window.XLSX) {
      btn.textContent = '⏳ LOADING LIBRARY...';
      await loadSheetJS();
    }

    // Build data rows
    const headers = ['Ref ID','Name','College ID','College','Year','Email','Phone',
                     'Sports','Sports Count','Accommodation','Sport Fee (₹)',
                     'Accommodation Fee (₹)','Total Fee (₹)','Status','Registered At'];

    const rows = confirmed.map(r => [
      r.refId, r.name, r.collegeId, r.college, r.year,
      r.email, r.phone,
      r.sports.join(' | '), r.sports.length,
      r.accommodation ? 'Yes' : 'No',
      r.fees.sportFee, r.fees.accomFee, r.fees.total,
      r.status,
      new Date(r.registeredAt).toLocaleString('en-IN')
    ]);

    const wb = XLSX.utils.book_new();
    const wsData = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Column widths
    ws['!cols'] = [10,22,14,24,10,26,14,30,8,12,12,14,12,14,20].map(w => ({wch:w}));

    XLSX.utils.book_append_sheet(wb, ws, 'Confirmed Registrations');

    // Summary sheet
    const summaryData = [
      ['QUASAR 2026 — Confirmed Registrations Export'],
      ['Generated', new Date().toLocaleString('en-IN')],
      ['Total Confirmed', confirmed.length],
      ['Total Revenue (₹)', confirmed.reduce((s,r) => s + r.fees.total, 0)],
      ['With Accommodation', confirmed.filter(r => r.accommodation).length],
      [],
      ['Sport', 'Count'],
      ...(() => {
        const m = {};
        confirmed.forEach(r => r.sports.forEach(s => { m[s]=(m[s]||0)+1; }));
        return Object.entries(m).sort((a,b) => b[1]-a[1]);
      })()
    ];
    const ws2 = XLSX.utils.aoa_to_sheet(summaryData);
    ws2['!cols'] = [{wch:30},{wch:12}];
    XLSX.utils.book_append_sheet(wb, ws2, 'Summary');

    XLSX.writeFile(wb, `QUASAR2026_Confirmed_${new Date().toISOString().slice(0,10)}.xlsx`);
    toast(`Exported ${confirmed.length} confirmed registration(s) as Excel (.xlsx)`, 's');
  } catch(e) {
    console.error('Excel export error:', e);
    // Fallback: CSV download
    try {
      const headers = ['Ref ID','Name','College ID','College','Year','Email','Phone',
                       'Sports','Accommodation','Sport Fee','Accom Fee','Total Fee','Status','Registered At'];
      const rows = confirmed.map(r => [
        r.refId, r.name, r.collegeId, r.college, r.year,
        r.email, r.phone,
        r.sports.join(' | '),
        r.accommodation ? 'Yes' : 'No',
        r.fees.sportFee, r.fees.accomFee, r.fees.total,
        r.status,
        new Date(r.registeredAt).toLocaleString('en-IN')
      ]);
      const csvRows = [headers, ...rows].map(r =>
        r.map(v => '"' + String(v).replace(/"/g,'""') + '"').join(','));
      const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `QUASAR2026_Confirmed_${new Date().toISOString().slice(0,10)}.csv`;
      a.click(); URL.revokeObjectURL(url);
      toast(`Exported as CSV (Excel library unavailable). Open in Excel to convert.`, 's');
    } catch(csvErr) {
      toast('Export failed: ' + csvErr.message, 'e');
    }
  } finally {
    btn.textContent = '⬇ EXPORT EXCEL';
    btn.style.pointerEvents = 'auto';
  }
}

// Auto-refresh every 60 seconds
setInterval(() => { if(TOKEN) loadAll(); }, 60000);

// Enter key on login
document.getElementById('l-user').addEventListener('keydown', e => { if(e.key==='Enter') document.getElementById('l-pass').focus(); });

// Real-time network connectivity listeners
window.addEventListener('online', () => {
  toast('Internet connection restored', 's');
});
window.addEventListener('offline', () => {
  toast('You are offline. Please check your connection.', 'e');
});
