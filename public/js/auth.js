/* AUTHENTICATION & USER PROFILE MODULE */

import { esc, apiCall, toast, getVal } from './config.js';
import { checkPaymentVisibility, populatePaymentRefIds, showPaymentStatuses } from './payments.js';

export function isLoggedIn() {
  return !!sessionStorage.getItem('quasarToken');
}

export function getCurrentUser() {
  const u = sessionStorage.getItem('quasarUser');
  return u ? JSON.parse(u) : null;
}

export function setAuthSession(token, user) {
  sessionStorage.setItem('quasarToken', token);
  sessionStorage.setItem('quasarUser', JSON.stringify(user));
  updateAuthUI();
}

export function clearAuthSession() {
  sessionStorage.removeItem('quasarToken');
  sessionStorage.removeItem('quasarUser');
  sessionStorage.removeItem('quasarRegs');
  sessionStorage.removeItem('quasarPayments');
  updateAuthUI();
}

export function openAuthModal(tab) {
  const modal = document.getElementById('auth-modal');
  if (modal) {
    modal.classList.add('active');
    if(tab) switchAuthTab(tab);
    trapFocusInModal('auth-modal');
  }
}

export function closeAuthModal() {
  const modal = document.getElementById('auth-modal');
  if (modal) {
    modal.classList.remove('active');
    releaseFocusTrap();
    setTimeout(showLoginForm, 300);
  }
}

export function switchAuthTab(tab) {
  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');
  const formLogin = document.getElementById('form-login');
  const formSignup = document.getElementById('form-signup');
  const tabIndicator = document.getElementById('auth-tab-indicator');
  
  if (tabLogin) tabLogin.classList.toggle('active', tab==='login');
  if (tabSignup) tabSignup.classList.toggle('active', tab==='signup');
  if (formLogin) formLogin.classList.toggle('active', tab==='login');
  if (formSignup) formSignup.classList.toggle('active', tab==='signup');
  if (tabIndicator) tabIndicator.style.left = tab==='login' ? '0' : '50%';
}

export function handleRegisterClick() {
  if(isLoggedIn()) {
    if(window.smoothScrollTo) window.smoothScrollTo('register');
    closeMenu();
  } else {
    openAuthModal('login');
  }
}

function closeMenu() {
  const navLinks = document.getElementById('nav-links');
  const hamburger = document.querySelector('.hamburger');
  if (navLinks) navLinks.classList.remove('open');
  if (hamburger) {
    hamburger.setAttribute('aria-expanded', 'false');
  }
}

export async function authLogin() {
  const email = document.getElementById('auth-login-email').value.trim();
  const password = document.getElementById('auth-login-pass').value;
  if(!email||!password){toast('Please fill email and password','error');return;}

  const btn = document.getElementById('btn-login-submit');
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'LOGGING IN... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }

  const data = await apiCall('/auth/login','POST',{email,password});
  if(!data.success){
    if (data.code === 'PASSWORD_NOT_SET') {
      toast(data.message, 'info', 8000);
      window.resetPasswordEmail = email;
      
      const tabGroup = document.querySelector('.auth-tabs');
      if (tabGroup) tabGroup.style.display = 'none';
      
      const modalTitle = document.getElementById('auth-modal-title');
      const modalDesc = document.getElementById('auth-modal-desc');
      if (modalTitle) modalTitle.textContent = 'SET PASSWORD';
      if (modalDesc) modalDesc.textContent = 'Set a password for your account';
      
      const formLogin = document.getElementById('form-login');
      const formSignup = document.getElementById('form-signup');
      const formReset = document.getElementById('form-reset');
      if (formLogin) formLogin.classList.remove('active');
      if (formSignup) formSignup.classList.remove('active');
      if (formReset) {
        formReset.classList.add('active');
        formReset.style.display = 'block';
      }
      return;
    }
    toast(data.message||data.errors?.[0]||'Login failed','error');
    return;
  }

  setAuthSession(data.token, data.user);
  closeAuthModal();
  toast(`Welcome back, ${data.user.name}!`,'success');
  document.getElementById('auth-login-email').value='';
  document.getElementById('auth-login-pass').value='';
  refreshUserData();
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'LOGIN';
    btn.disabled = false;
  }
}

export async function authSignup() {
  const name = document.getElementById('auth-signup-name').value.trim();
  const email = document.getElementById('auth-signup-email').value.trim();
  const phone = document.getElementById('auth-signup-phone').value.trim();
  const pass = document.getElementById('auth-signup-pass').value;
  const pass2 = document.getElementById('auth-signup-pass2').value;

  if(!name||!email||!phone||!pass){toast('Please fill all fields','error');return;}
  if(pass.length<6){toast('Password must be at least 6 characters','error');return;}
  if(pass!==pass2){toast('Passwords do not match','error');return;}

  const btn = document.getElementById('btn-signup-submit');
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'CREATING ACCOUNT... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }

  const data = await apiCall('/auth/signup','POST',{name,email,phone,password:pass});
  if(!data.success){(data.errors||[data.message||'Signup failed']).forEach(e=>toast(e,'error'));return;}

  setAuthSession(data.token, data.user);
  closeAuthModal();
  toast(`Welcome to QUASAR 2026, ${data.user.name}!`,'success');
  ['auth-signup-name','auth-signup-email','auth-signup-phone','auth-signup-pass','auth-signup-pass2'].forEach(id=>{
    const el = document.getElementById(id);
    if (el) el.value='';
  });
  refreshUserData();
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'CREATE ACCOUNT';
    btn.disabled = false;
  }
}

const GOOGLE_CLIENT_ID = window.QUASAR_CONFIG?.GOOGLE_CLIENT_ID || 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com';
const hasRealGoogleClientId = GOOGLE_CLIENT_ID && !GOOGLE_CLIENT_ID.startsWith('YOUR_');

export function googleSignIn() {
  if (!hasRealGoogleClientId) {
    demoGoogleSignIn();
    return;
  }
  if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
    try {
      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
        auto_select: false,
        cancel_on_tap_outside: true
      });
      google.accounts.id.prompt((notification) => {
        if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
          toast('Google popup was blocked. Try again.','error');
        }
      });
    } catch(e) {
      toast('Google Sign-In unavailable','error');
    }
  } else {
    toast('Google Sign-In library not loaded','error');
  }
}

export function handleGoogleCredential(response) {
  try {
    const payload = JSON.parse(atob(response.credential.split('.')[1]));
    const name = payload.name || payload.given_name || 'Google User';
    const email = payload.email;
    const googleId = payload.sub;
    processGoogleUser(name, email, googleId, response.credential);
  } catch(e) {
    toast('Failed to process Google sign-in','error');
  }
}

export function processGoogleUser(name, email, googleId, credential) {
  apiCall('/auth/google','POST',{name,email,googleId,credential}).then(data=>{
    if(!data.success){toast(data.message||'Google sign-in failed','error');return;}
    setAuthSession(data.token, data.user);
    closeAuthModal();
    toast(`Signed in with Google! Welcome, ${data.user.name}!`,'success');
    refreshUserData();
  });
}

export function demoGoogleSignIn() {
  const name = prompt('Demo Mode — Enter your name:') || 'Google User Test';
  const email = prompt('Enter your email:') || 'googlelogin@example.com';
  processGoogleUser(name, email, 'demo_google_'+Date.now());
}

export function updateAuthUI() {
  const area = document.getElementById('nav-auth-area');
  const guard = document.getElementById('reg-auth-guard');
  const paymentSection = document.getElementById('payment');

  if (!area) return;

  if(isLoggedIn()) {
    const user = getCurrentUser();
    const initial = user.name.charAt(0).toUpperCase();
    area.innerHTML = `
      <div class="nav-user-badge">
        <div class="nav-user-avatar" onclick="openProfileModal()" style="cursor:pointer" title="View Profile">${esc(initial)}</div>
        <span class="nav-user-name" onclick="openProfileModal()" style="cursor:pointer" title="View Profile">${esc(user.name.split(' ')[0])}</span>
        <button class="btn-profile-edit" onclick="openProfileModal()">EDIT</button>
        <button class="btn-logout" onclick="logOut()">LOGOUT</button>
      </div>`;
    if(guard) guard.classList.add('hidden');
    const regEmail = document.getElementById('reg-email');
    const regPhone = document.getElementById('reg-phone');
    const regName = document.getElementById('reg-name');
    if(regEmail && !regEmail.value) regEmail.value = user.email || '';
    if(regPhone && !regPhone.value && user.phone) regPhone.value = user.phone;
    if(regName && !regName.value) regName.value = user.name || '';
    checkPaymentVisibility();
  } else {
    area.innerHTML = '<button class="nav-cta" id="nav-cta-btn" onclick="handleRegisterClick()">Login / Register</button>';
    if(guard) guard.classList.remove('hidden');
    if(paymentSection) paymentSection.classList.remove('visible');
    const payNavLink = document.getElementById('nav-pay-link');
    if(payNavLink) payNavLink.classList.remove('visible');
  }
}

export function logOut() {
  clearAuthSession();
  toast('Logged out successfully','info');
}

export async function refreshUserData() {
  if(!isLoggedIn()) return;
  const data = await apiCall('/auth/me','GET');
  if(data.success) {
    if(data.registrations) {
      sessionStorage.setItem('quasarRegs', JSON.stringify(data.registrations));
    }
    if(data.payments) {
      sessionStorage.setItem('quasarPayments', JSON.stringify(data.payments));
    }
    checkPaymentVisibility();
    populatePaymentRefIds(data.registrations, data.payments);
    showPaymentStatuses(data.registrations, data.payments);
  }
}

export function forgotPassword() {
  const tabs = document.querySelector('.auth-tabs');
  const title = document.getElementById('auth-modal-title');
  const desc = document.getElementById('auth-modal-desc');
  const formLogin = document.getElementById('form-login');
  const formSignup = document.getElementById('form-signup');
  const formForgot = document.getElementById('form-forgot');
  const formReset = document.getElementById('form-reset');

  if (tabs) tabs.style.display = 'none';
  if (title) title.textContent = 'RESET PASSWORD';
  if (desc) desc.textContent = 'Recover your account password';
  
  if (formLogin) formLogin.classList.remove('active');
  if (formSignup) formSignup.classList.remove('active');
  
  if (formForgot) {
    formForgot.classList.add('active');
    formForgot.style.display = 'block';
  }
  if (formReset) {
    formReset.classList.remove('active');
    formReset.style.display = 'none';
  }
}

export function showLoginForm() {
  const tabs = document.querySelector('.auth-tabs');
  const title = document.getElementById('auth-modal-title');
  const desc = document.getElementById('auth-modal-desc');
  const formForgot = document.getElementById('form-forgot');
  const formReset = document.getElementById('form-reset');

  if (tabs) tabs.style.display = '';
  if (title) title.textContent = 'QUASAR 2026';
  if (desc) desc.textContent = 'Login to register for sports events';
  
  if (formForgot) {
    formForgot.classList.remove('active');
    formForgot.style.display = 'none';
  }
  if (formReset) {
    formReset.classList.remove('active');
    formReset.style.display = 'none';
  }
  
  switchAuthTab('login');
}

export async function handleForgotSubmit() {
  const email = document.getElementById('auth-forgot-email').value.trim();
  if (!email) { toast('Please enter your email', 'error'); return; }
  
  const btn = document.getElementById('btn-forgot-send');
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'SENDING... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }
  
  const data = await apiCall('/auth/forgot-password', 'POST', { email });
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'SEND OTP';
    btn.disabled = false;
  }
  
  if (!data.success) {
    toast(data.message || 'Failed to send OTP', 'error');
    return;
  }
  
  toast(data.message, 'success');
  
  const formForgot = document.getElementById('form-forgot');
  const formReset = document.getElementById('form-reset');
  if (formForgot) {
    formForgot.classList.remove('active');
    formForgot.style.display = 'none';
  }
  if (formReset) {
    formReset.classList.add('active');
    formReset.style.display = 'block';
  }
  
  window.resetPasswordEmail = email;
}

export async function handleResetSubmit() {
  const email = window.resetPasswordEmail;
  const otp = document.getElementById('auth-reset-otp').value.trim();
  const password = document.getElementById('auth-reset-pass').value;
  
  if (!otp) { toast('Please enter the OTP code', 'error'); return; }
  if (otp.length !== 6) { toast('OTP must be 6 digits', 'error'); return; }
  if (!password || password.length < 6) { toast('Password must be at least 6 characters', 'error'); return; }
  
  const btn = document.getElementById('btn-reset-save');
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'SAVING... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }
  
  const data = await apiCall('/auth/reset-password', 'POST', { email, otp, password });
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'SAVE PASSWORD';
    btn.disabled = false;
  }
  
  if (!data.success) {
    (data.errors || [data.message || 'Verification failed']).forEach(e => toast(e, 'error'));
    return;
  }
  
  toast(data.message, 'success');
  showLoginForm();
}

let activeFocusTrap = null;
let lastFocusedElementBeforeModal = null;

export function trapFocusInModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  lastFocusedElementBeforeModal = document.activeElement;

  const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
  let focusableElements = Array.from(modal.querySelectorAll(focusableSelector))
    .filter(el => el.offsetParent !== null && !el.disabled && el.getAttribute('tabindex') !== '-1');

  if (focusableElements.length > 0) {
    const closeBtn = modal.querySelector('.auth-close') || modal.querySelector('button');
    if (closeBtn && focusableElements.includes(closeBtn)) {
      closeBtn.focus();
    } else {
      focusableElements[0].focus();
    }
  }

  if (activeFocusTrap) {
    document.removeEventListener('keydown', activeFocusTrap);
  }

  activeFocusTrap = function(e) {
    if (!modal.classList.contains('active')) {
      document.removeEventListener('keydown', activeFocusTrap);
      activeFocusTrap = null;
      return;
    }

    if (e.key === 'Escape') {
      if (modalId === 'auth-modal') closeAuthModal();
      if (modalId === 'reg-modal') window.closeRegModal();
      if (modalId === 'profile-modal') closeProfileModal();
      return;
    }

    if (e.key === 'Tab') {
      focusableElements = Array.from(modal.querySelectorAll(focusableSelector))
        .filter(el => el.offsetParent !== null && !el.disabled && el.getAttribute('tabindex') !== '-1');

      if (focusableElements.length === 0) return;

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === firstElement) {
          lastElement.focus();
          e.preventDefault();
        }
      } else {
        if (document.activeElement === lastElement) {
          firstElement.focus();
          e.preventDefault();
        }
      }
    }
  };

  document.addEventListener('keydown', activeFocusTrap);
}

export function releaseFocusTrap() {
  if (activeFocusTrap) {
    document.removeEventListener('keydown', activeFocusTrap);
    activeFocusTrap = null;
  }
  if (lastFocusedElementBeforeModal) {
    lastFocusedElementBeforeModal.focus();
    lastFocusedElementBeforeModal = null;
  }
}

export function openProfileModal() {
  if(!isLoggedIn()) return;
  const user = getCurrentUser();
  
  const pEmail = document.getElementById('p-email');
  const pProvider = document.getElementById('p-provider');
  const pName = document.getElementById('p-name');
  const pPhone = document.getElementById('p-phone');

  if (pEmail) pEmail.value = user.email || '';
  if (pProvider) pProvider.value = user.provider || 'email';
  if (pName) pName.value = user.name || '';
  if (pPhone) pPhone.value = user.phone || '';

  renderUserRegistrations();
  switchProfileTab('details');

  const modal = document.getElementById('profile-modal');
  if (modal) {
    modal.classList.add('active');
    trapFocusInModal('profile-modal');
  }
}

export function closeProfileModal() {
  const modal = document.getElementById('profile-modal');
  if (modal) {
    modal.classList.remove('active');
    releaseFocusTrap();
  }
}

export function switchProfileTab(tab) {
  const addSports = document.getElementById('p-content-add-sports');
  const tabDetails = document.getElementById('p-tab-details');
  const tabRegs = document.getElementById('p-tab-regs');
  const contentDetails = document.getElementById('p-content-details');
  const contentRegs = document.getElementById('p-content-registrations');
  const profileTabIndicator = document.getElementById('profile-tab-indicator');

  if (addSports) addSports.style.display = 'none';

  if (tabDetails) tabDetails.classList.toggle('active', tab === 'details');
  if (tabRegs) tabRegs.classList.toggle('active', tab === 'registrations');
  
  if (contentDetails) contentDetails.style.display = tab === 'details' ? 'block' : 'none';
  if (contentRegs) contentRegs.style.display = tab === 'registrations' ? 'block' : 'none';
  
  if (profileTabIndicator) profileTabIndicator.style.left = tab === 'details' ? '0' : '50%';
}

export function renderUserRegistrations() {
  const regs = JSON.parse(sessionStorage.getItem('quasarRegs') || '[]');
  const listEl = document.getElementById('p-regs-list');
  if(!listEl) return;
  if(regs.length === 0) {
    listEl.innerHTML = '<div style="font-family:var(--font-m);font-size:.75rem;color:rgba(255,255,255,.3);text-align:center;padding:2rem 0;">No registrations found. Go to Register section to submit a new entry.</div>';
    return;
  }
  listEl.innerHTML = regs.map(r => {
    let statusClass = 'status-pending';
    let statusLabel = 'Pending';
    if(r.status === 'confirmed') { statusClass = 'status-confirmed'; statusLabel = 'Confirmed'; }
    else if(r.status === 'payment_submitted') { statusClass = 'status-pending'; statusLabel = 'Pay Submitted'; }
    else if(r.status === 'payment_rejected') { statusClass = ''; statusLabel = 'Rejected'; }
    
    const canEdit = (r.status !== 'confirmed' && r.status !== 'payment_submitted');
    const editBtn = canEdit ? `<button class="btn-profile-edit" onclick="openAddSports('${esc(r.refId)}')" style="margin-top:.5rem;width:100%">Add Sports</button>` : '';

    return `
      <div class="p-reg-card">
        <div class="p-reg-card-header">
          <span style="font-family:var(--font-m);font-size:.75rem;color:var(--q-gold);font-weight:bold">${esc(r.refId)}</span>
          <span class="status-badge ${statusClass}" style="padding:.1rem .4rem;font-size:.55rem">${statusLabel}</span>
        </div>
        <div style="font-size:.8rem;color:rgba(255,255,255,.7)">
          <div>College: <strong>${esc(r.college)}</strong></div>
          <div>Sports: <strong>${esc(r.sports.join(', '))}</strong></div>
          <div>Accommodation: <strong>${r.accommodation ? 'Yes' : 'No'}</strong></div>
          <div style="color:var(--q-accent);margin-top:.3rem;font-family:var(--font-m)">Fee Paid/Payable: ₹${r.fees.total}</div>
        </div>
        ${editBtn}
      </div>
    `;
  }).join('');
}

export async function saveUserProfile() {
  const name = document.getElementById('p-name').value.trim();
  const phone = document.getElementById('p-phone').value.trim();

  if(!name || !phone) {
    toast('Name and phone number are required', 'error');
    return;
  }

  const btn = document.getElementById('btn-profile-save');
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'SAVING... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }

  const data = await apiCall('/user/profile', 'PATCH', { name, phone });
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'SAVE DETAILS';
    btn.disabled = false;
  }

  if(!data.success) {
    (data.errors || [data.message || 'Failed to update profile']).forEach(e => toast(e, 'error'));
    return;
  }

  sessionStorage.setItem('quasarUser', JSON.stringify(data.user));
  updateAuthUI();
  toast('Profile updated successfully!', 'success');
}

const ALLOWED_SPORTS = ["Cricket", "Football", "Volleyball", "Basketball", "Kabaddi", "Badminton", "Athletics", "Table Tennis"];

export function openAddSports(refId) {
  const regs = JSON.parse(sessionStorage.getItem('quasarRegs') || '[]');
  const r = regs.find(reg => reg.refId === refId);
  if(!r) return;

  const pAddSportsRefId = document.getElementById('p-add-sports-refid');
  const pAddSportsRef = document.getElementById('p-add-sports-ref');

  if (pAddSportsRefId) pAddSportsRefId.value = r.refId;
  if (pAddSportsRef) pAddSportsRef.textContent = `Ref ID: ${r.refId}`;
  
  const contentDetails = document.getElementById('p-content-details');
  const contentRegs = document.getElementById('p-content-registrations');
  const contentAddSports = document.getElementById('p-content-add-sports');

  if (contentDetails) contentDetails.style.display = 'none';
  if (contentRegs) contentRegs.style.display = 'none';
  if (contentAddSports) contentAddSports.style.display = 'block';

  const container = document.getElementById('p-sports-checkboxes');
  if(container) {
    container.innerHTML = ALLOWED_SPORTS.map(sport => {
      const isRegistered = r.sports.includes(sport);
      return `
        <label style="display:flex;align-items:center;gap:.5rem;font-size:.85rem;color:${isRegistered ? 'rgba(255,255,255,.4)' : '#fff'};cursor:pointer">
          <input type="checkbox" value="${sport}" ${isRegistered ? 'checked disabled' : ''} onchange="window.updateAddSportsFee('${r.accommodation ? 'yes' : 'no'}')">
          ${sport}
        </label>
      `;
    }).join('');
  }
  updateAddSportsFee(r.accommodation ? 'yes' : 'no');
}

export function updateAddSportsFee(accommodation) {
  const checkboxes = document.querySelectorAll('#p-sports-checkboxes input[type="checkbox"]');
  let selectedCount = 0;
  checkboxes.forEach(cb => {
    if(cb.checked) selectedCount++;
  });
  const accomFee = accommodation === 'yes' ? 500 : 0;
  const newTotal = selectedCount * 800 + accomFee;
  
  const addSportsCount = document.getElementById('p-add-sports-count');
  const addSportsFee = document.getElementById('p-add-sports-fee');
  if (addSportsCount) addSportsCount.textContent = selectedCount;
  if (addSportsFee) addSportsFee.textContent = `₹${newTotal.toLocaleString('en-IN')}`;
}

export function backToRegsList() {
  const addSports = document.getElementById('p-content-add-sports');
  const regs = document.getElementById('p-content-registrations');
  if (addSports) addSports.style.display = 'none';
  if (regs) regs.style.display = 'block';
  renderUserRegistrations();
}

export async function saveRegistrationSports() {
  const refId = document.getElementById('p-add-sports-refid').value;
  const checkboxes = document.querySelectorAll('#p-sports-checkboxes input[type="checkbox"]:checked');
  const sports = [...checkboxes].map(cb => cb.value);

  if(sports.length === 0) {
    toast('Please select at least one sport', 'error');
    return;
  }

  const btn = document.getElementById('btn-add-sports-save');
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

  toast('Sports updated successfully!', 'success');
  await refreshUserData();
  backToRegsList();
}
