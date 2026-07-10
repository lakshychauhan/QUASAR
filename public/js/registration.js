/* REGISTRATION MODULE */

import { esc, apiCall, toast, getVal } from './config.js';
import { isLoggedIn, getCurrentUser, refreshUserData, trapFocusInModal, releaseFocusTrap } from './auth.js';

export function setError(id, msg) {
  const el = document.getElementById(id);
  if(el) {
    el.classList.add('error');
    el.setAttribute('aria-invalid', 'true');
  }
  if(msg) toast(msg,'error',4000);
}

export function clearErrors() {
  document.querySelectorAll('.form-input,.form-select').forEach(el => {
    el.classList.remove('error');
    el.removeAttribute('aria-invalid');
  });
}

export async function submitRegistration() {
  clearErrors();

  // Ensure user is authenticated before submitting
  if (!isLoggedIn()) {
    toast('Please login or create an account before registering', 'error', 6000);
    if (window.openAuthModal) window.openAuthModal('login');
    return;
  }

  // Refresh Clerk token to avoid stale session
  if (window.Clerk && window.Clerk.session) {
    try {
      await window.Clerk.session.getToken({ skipCache: true });
    } catch (e) {
      toast('Your session has expired. Please login again.', 'error', 6000);
      if (window.openAuthModal) window.openAuthModal('login');
      return;
    }
  }

  const name=getVal('reg-name'), collegeId=getVal('reg-id');
  let college=getVal('reg-college');
  if(college === 'Other (Academy / Club)') {
    college = getVal('reg-college-other');
    if(!college){setError('reg-college-other','Please enter your academy / club name');return;}
  }
  const year=getVal('reg-year'), email=getVal('reg-email'), phone=getVal('reg-phone');
  const sports=[...document.querySelectorAll('#sports-checkboxes input:checked')].map(c=>c.value);
  const accommodation=document.getElementById('reg-accom').value;

  let hasError=false;
  if(!name){setError('reg-name');hasError=true;}
  if(!collegeId){setError('reg-id');hasError=true;}
  if(!college){setError('reg-college');hasError=true;}
  if(!year){setError('reg-year');hasError=true;}
  if(!email){setError('reg-email');hasError=true;}
  if(!phone){setError('reg-phone');hasError=true;}
  if(hasError){toast('Please fill in all required fields','error');return;}
  if(!sports.length){toast('Please select at least one sport','error');return;}

  const btn=document.getElementById('submit-btn');
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'SUBMITTING... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }

  const data = await apiCall('/register','POST',{name,collegeId,college,year,email,phone,sports,accommodation});
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'CONFIRM REGISTRATION';
    btn.disabled = false;
  }

  if(!data.success) {
    // Handle auth errors specifically
    if (data.message && (data.message.includes('login') || data.message.includes('session') || data.message.includes('expired'))) {
      toast('Your session has expired. Please login again.', 'error', 6000);
      if (window.openAuthModal) window.openAuthModal('login');
      return;
    }
    (data.errors||[data.message||'Registration failed']).forEach(e=>toast(e,'error',6000));
    return;
  }

  // Show success modal
  document.getElementById('modal-refid').textContent = data.refId;
  document.getElementById('modal-details').innerHTML = 
    `Name: <strong>${esc(data.name)}</strong><br>` +
    `Sports: <strong>${esc(data.sports.join(', '))}</strong><br>` +
    `Reg Fee: ₹${data.fees.sportFee.toLocaleString('en-IN')}<br>` +
    `Accommodation: ₹${data.fees.accomFee}<br>` +
    `Total: <strong>₹${data.fees.total.toLocaleString('en-IN')}</strong>`;
  document.getElementById('reg-modal').classList.add('active');
  trapFocusInModal('reg-modal');
  if (window.lockScroll) window.lockScroll();
  toast(`Registration successful! Ref: ${data.refId}`, 'success', 8000);
  resetRegForm();
  window.lastRegistrationRefId = data.refId;
  window.lastRegistrationTotal = data.fees.total;
  refreshUserData();
  setTimeout(() => {
    toast('Complete your payment to confirm registration →', 'info', 10000);
  }, 3000);
}

export function resetRegForm() {
  ['reg-name','reg-id','reg-college','reg-college-other','reg-email','reg-phone'].forEach(id=>{const el=document.getElementById(id);if(el){el.value='';el.style.display=id==='reg-college-other'?'none':'';}});
  document.getElementById('reg-year').value='';
  document.getElementById('reg-accom').value='no';
  document.querySelectorAll('#sports-checkboxes input').forEach(cb=>{cb.checked=false;});
  document.querySelectorAll('.sport-check-item').forEach(el=>el.classList.remove('selected'));
  updateFee();
}

export function closeRegModal(skipScroll = false) {
  document.getElementById('reg-modal').classList.remove('active');
  releaseFocusTrap();
  if (window.unlockScroll) window.unlockScroll();
  if (skipScroll) return;
  setTimeout(() => {
    const paySection = document.getElementById('payment');
    if(paySection && paySection.classList.contains('visible') && window.smoothScrollTo) {
      window.smoothScrollTo(paySection);
    }
  }, 300);
}

export async function addSportsFromSuccessModal() {
  const refId = document.getElementById('modal-refid').textContent.trim();
  closeRegModal(true);
  await refreshUserData();
  if(window.smoothScrollTo) window.smoothScrollTo('lookup');
  document.getElementById('lookup-refid').value = refId;
  await lookupRegistration();
  const triggerBtn = document.getElementById('btn-lookup-edit-trigger');
  if (triggerBtn) {
    toggleLookupEdit(refId);
  }
}

export async function lookupRegistration() {
  const refId = document.getElementById('lookup-refid').value.trim().toUpperCase();
  if(!refId){toast('Enter your Reference ID first','error');return;}

  const btn=document.getElementById('lookup-btn');
  if (btn) {
    btn.innerHTML = 'SEARCHING... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }

  const resultEl = document.getElementById('lookup-result');
  const contentEl = document.getElementById('lookup-content');

  if (resultEl && contentEl) {
    resultEl.classList.add('show');
    contentEl.innerHTML = `
      <div class="result-grid skeleton-pulse" style="grid-column: 1/-1; width: 100%;">
        <div class="result-item"><span class="skeleton-line short"></span><span class="skeleton-line long"></span></div>
        <div class="result-item"><span class="skeleton-line short"></span><span class="skeleton-line medium"></span></div>
        <div class="result-item"><span class="skeleton-line short"></span><span class="skeleton-line long"></span></div>
        <div class="result-item"><span class="skeleton-line short"></span><span class="skeleton-line medium"></span></div>
        <div class="result-item full" style="grid-column:1/-1"><span class="skeleton-line short"></span><span class="skeleton-line long"></span></div>
      </div>
    `;
  }

  const data = await apiCall(`/registration/${refId}`,'GET');
  if (btn) {
    btn.innerHTML = 'LOOK UP ➔';
    btn.disabled = false;
  }

  if(!data.success){
    toast(data.message||'Registration not found','error');
    resultEl.classList.remove('show'); return;
  }

  const r = data.registration;
  window.currentLookupReg = r;

  let statusClass = 'status-pending';
  let statusLabel = '⏳ Pending';
  if(r.status === 'confirmed') { statusClass = 'status-confirmed'; statusLabel = '  Confirmed & Verified'; }
  else if(r.status === 'payment_submitted') { statusClass = 'status-pending'; statusLabel = '⏳ Payment Submitted — Awaiting Verification'; }
  else if(r.status === 'payment_rejected') { statusClass = 'status-pending'; statusLabel = '❌ Payment Rejected — Contact Support'; }
  else { statusLabel = '⏳ Pending Payment'; }

  const canEdit = (r.status !== 'confirmed' && r.status !== 'payment_submitted');
  let editHtml = '';
  if (canEdit) {
    editHtml = `
      <div class="lookup-edit-section" style="grid-column: 1/-1; margin-top: 1.5rem; padding-top: 1.5rem; border-top: 1px dashed rgba(0,229,255,.2)">
        <button class="btn-profile-edit" id="btn-lookup-edit-trigger" data-action="toggle-lookup-edit" data-refid="${r.refId}" style="width:100%">Add Sports to this Registration</button>
        <div id="lookup-edit-form-wrap" style="display:none; margin-top: 1rem; text-align: left;">
          <h4 style="font-family:var(--font-m);font-size:.75rem;color:var(--q-gold);margin-bottom:1rem;text-transform:uppercase">// Select sports to add:</h4>
          <div style="display:grid;grid-template-columns: 1fr 1fr;gap:.8rem;margin-bottom:1.5rem;" id="lookup-sports-checkboxes"></div>
          <div class="fee-display" style="margin-bottom:1.5rem;padding:1rem;background:rgba(255,255,255,0.02);border:1px solid rgba(0,229,255,0.1)">
            <div class="fee-row"><span class="fee-item">Total Sports Selected</span><span class="fee-val" id="lookup-edit-sports-count">0</span></div>
            <div class="fee-row"><span class="fee-item">Recalculated Fee</span><span class="fee-val" id="lookup-edit-sports-fee" style="color:var(--q-accent)">₹0</span></div>
          </div>
          <button class="btn-auth-submit" id="btn-lookup-edit-save" data-action="save-lookup-sports" data-refid="${r.refId}" style="width:100%">CONFIRM & SAVE SPORTS</button>
        </div>
      </div>
    `;
  }

  contentEl.innerHTML = `
    <div class="result-item"><span class="result-key">Reference ID</span><span class="result-val" style="color:var(--q-gold)">${esc(r.refId)}</span></div>
    <div class="result-item"><span class="result-key">Status</span><span class="result-val"><span class="status-badge ${statusClass}">${statusLabel}</span></span></div>
    <div class="result-item"><span class="result-key">Name</span><span class="result-val">${esc(r.name)}</span></div>
    <div class="result-item"><span class="result-key">College</span><span class="result-val">${esc(r.college)}</span></div>
    <div class="result-item"><span class="result-key">College ID</span><span class="result-val">${esc(r.collegeId)}</span></div>
    <div class="result-item"><span class="result-key">Year</span><span class="result-val">${esc(r.year)}</span></div>
    <div class="result-item full" style="grid-column:1/-1"><span class="result-key">Sports Registered</span><span class="result-val">${esc(r.sports.join(' • '))}</span></div>
    <div class="result-item"><span class="result-key">Accommodation</span><span class="result-val">${r.accommodation?'  Yes (₹500)':'No'}</span></div>
    <div class="result-item"><span class="result-key">Total Fee</span><span class="result-val" style="color:var(--q-accent)">₹${r.fees.total.toLocaleString('en-IN')}</span></div>
    <div class="result-item" style="grid-column:1/-1"><span class="result-key">Registered At</span><span class="result-val" style="font-size:.85rem;color:rgba(255,255,255,.5)">${esc(new Date(r.registeredAt).toLocaleString('en-IN'))}</span></div>
    ${editHtml}
  `;
  resultEl.classList.add('show');
  toast(`Found: ${r.name} • ${r.sports.length} sport(s) registered`,'success');
}

export function toggleLookupEdit(refId) {
  if(!isLoggedIn()) {
    toast('Please login to edit your registration', 'error');
    window.openAuthModal('login');
    return;
  }

  const user = getCurrentUser();
  const r = window.currentLookupReg;

  if (!r) return;
  if (r.email.toLowerCase() !== user.email.toLowerCase()) {
    toast('This registration does not belong to you. You can only edit your own registrations.', 'error');
    return;
  }

  const formWrap = document.getElementById('lookup-edit-form-wrap');
  const triggerBtn = document.getElementById('btn-lookup-edit-trigger');

  if (formWrap.style.display === 'none') {
    formWrap.style.display = 'block';
    triggerBtn.textContent = 'Cancel Edit';
    triggerBtn.style.background = 'rgba(255,51,102,0.1)';
    triggerBtn.style.color = '#ff3366';
    triggerBtn.style.borderColor = 'rgba(255,51,102,0.3)';

    const container = document.getElementById('lookup-sports-checkboxes');
    const ALLOWED_SPORTS = ["Cricket", "Football", "Volleyball", "Basketball", "Kabaddi", "Badminton", "Athletics", "Table Tennis"];

    container.innerHTML = ALLOWED_SPORTS.map(sport => {
      const isRegistered = r.sports.includes(sport);
      return `
        <label style="display:flex;align-items:center;gap:.5rem;font-size:.85rem;color:${isRegistered ? 'rgba(255,255,255,.4)' : '#fff'};cursor:pointer">
          <input type="checkbox" value="${sport}" ${isRegistered ? 'checked disabled' : ''} data-accom="${r.accommodation ? 'yes' : 'no'}" data-action="update-lookup-sports-fee">
          ${sport}
        </label>
      `;
    }).join('');

    updateLookupSportsFee(r.accommodation ? 'yes' : 'no');
  } else {
    formWrap.style.display = 'none';
    triggerBtn.textContent = 'Add Sports to this Registration';
    triggerBtn.style.background = '';
    triggerBtn.style.color = '';
    triggerBtn.style.borderColor = '';
  }
}

export function updateLookupSportsFee(accommodation) {
  const checkboxes = document.querySelectorAll('#lookup-sports-checkboxes input[type="checkbox"]');
  let selectedCount = 0;
  checkboxes.forEach(cb => {
    if(cb.checked) selectedCount++;
  });
  const accomFee = accommodation === 'yes' ? 500 : 0;
  const newTotal = selectedCount * 800 + accomFee;
  document.getElementById('lookup-edit-sports-count').textContent = selectedCount;
  document.getElementById('lookup-edit-sports-fee').textContent = `₹${newTotal.toLocaleString('en-IN')}`;
}

export async function saveLookupSports(refId) {
  if(!isLoggedIn()) {
    toast('Please login to edit your registration', 'error');
    window.openAuthModal('login');
    return;
  }

  const checkboxes = document.querySelectorAll('#lookup-sports-checkboxes input[type="checkbox"]:checked');
  const sports = [...checkboxes].map(cb => cb.value);

  if(sports.length === 0) {
    toast('Please select at least one sport', 'error');
    return;
  }

  const btn = document.getElementById('btn-lookup-edit-save');
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'SAVING... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }

  const data = await apiCall(`/registration/${refId}/edit`, 'PATCH', { sports });
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'CONFIRM & SAVE SPORTS';
    btn.disabled = false;
  }

  if(!data.success) {
    (data.errors || [data.message || 'Failed to update sports']).forEach(e => toast(e, 'error'));
    return;
  }

  toast('Sports added successfully!', 'success');
  document.getElementById('lookup-refid').value = refId;
  await lookupRegistration();
  refreshUserData();
}

export function onSportToggle(cb) {
  cb.closest('.sport-check-item').classList.toggle('selected', cb.checked);
  updateFee();
}

export function updateFee() {
  const count = document.querySelectorAll('#sports-checkboxes input:checked').length;
  const accom = document.getElementById('reg-accom').value === 'yes' ? 500 : 0;
  const total = count*800 + accom;
  document.getElementById('fee-sports-count').textContent = `${count} sport(s)`;
  document.getElementById('fee-sports-amt').textContent = `₹${(count*800).toLocaleString('en-IN')}`;
  document.getElementById('fee-accom-amt').textContent = `₹${accom}`;
  document.getElementById('fee-total').textContent = `₹${total.toLocaleString('en-IN')}`;
}
