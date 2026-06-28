/* AUTHENTICATION & USER PROFILE MODULE */

import { esc, apiCall, toast, getVal } from './config.js';
import { checkPaymentVisibility, populatePaymentRefIds, showPaymentStatuses } from './payments.js';

export function isLoggedIn() {
  return window.Clerk ? window.Clerk.user !== null : !!sessionStorage.getItem('quasarToken');
}

export function getCurrentUser() {
  if (window.Clerk && window.Clerk.user) {
    const user = window.Clerk.user;
    return {
      id: user.id,
      name: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'User',
      email: user.primaryEmailAddress?.emailAddress || '',
      phone: user.primaryPhoneNumber?.phoneNumber || '',
      provider: 'clerk'
    };
  }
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

const CLERK_APPEARANCE = {
  theme: {
    variables: {
      colorPrimary: '#ffb300',
      colorBackground: '#0a0a1a',
      colorText: '#e8e0ff',
      colorTextSecondary: 'rgba(255,255,255,0.7)',
      colorTextOnPrimaryBackground: '#02020a',
      colorInputBackground: '#02020a',
      colorInputText: '#e8e0ff',
      colorDanger: '#ff3366',
      colorSuccess: '#00ff88',
      borderRadius: '4px',
      fontFamily: 'Rajdhani, sans-serif'
    }
  },
  variables: {
    colorPrimary: '#ffb300',
    colorBackground: '#0a0a1a',
    colorText: '#e8e0ff',
    colorTextSecondary: 'rgba(255,255,255,0.7)',
    colorTextOnPrimaryBackground: '#02020a',
    colorInputBackground: '#02020a',
    colorInputText: '#e8e0ff',
    colorDanger: '#ff3366',
    colorSuccess: '#00ff88',
    borderRadius: '4px',
    fontFamily: 'Rajdhani, sans-serif'
  }
};

let currentAuthTab = 'login';
let clerkInitPromise = null;
let clerkMountedComponent = null; // 'signIn' | 'signUp' | null

export async function initClerk() {
  // Coalesce concurrent calls: if already initializing, return the same promise
  if (clerkInitPromise) return clerkInitPromise;

  // Already loaded — nothing to do
  if (window.Clerk && window.Clerk.loaded) return Promise.resolve();

  clerkInitPromise = _doInitClerk();
  try {
    await clerkInitPromise;
  } finally {
    clerkInitPromise = null;
  }
}

async function _doInitClerk() {
  try {
    const res = await fetch('/api/v1/auth/clerk-key');
    const { publishableKey } = await res.json();
    if (!publishableKey) {
      console.error('Clerk publishable key not configured.');
      return;
    }

    if (window.Clerk && window.Clerk.loaded) return;

    // If script not loaded yet, load it dynamically with key
    if (!window.Clerk) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/@clerk/clerk-js@5/dist/clerk.browser.js';
        script.async = true;
        script.setAttribute('data-clerk-publishable-key', publishableKey);
        script.onload = () => {
          if (window.Clerk) resolve();
          else reject(new Error('Clerk global object not found after script load'));
        };
        script.onerror = () => reject(new Error('Failed to load Clerk script'));
        document.body.appendChild(script);
      });
    }

    await window.Clerk.load({
      publishableKey
    });

    // Auto-mount if the modal is currently open and container exists
    const modal = document.getElementById('auth-modal');
    const container = document.getElementById('clerk-auth-container');
    if (modal && modal.classList.contains('active') && container) {
      mountClerkAuth(container);
    }

    window.Clerk.addListener(({ user, session }) => {
      if (user && session) {
        const localUser = {
          id: user.id,
          name: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'User',
          email: user.primaryEmailAddress?.emailAddress || '',
          phone: user.primaryPhoneNumber?.phoneNumber || '',
          provider: 'clerk'
        };
        sessionStorage.setItem('quasarToken', session.id);
        sessionStorage.setItem('quasarUser', JSON.stringify(localUser));
        updateAuthUI();
        refreshUserData();
        closeAuthModal();
      } else {
        clearAuthSession();
      }
    });
  } catch (err) {
    console.error('Failed to load/initialize Clerk:', err);
  }
}

/**
 * Replaces the clerk-auth-container with a fresh empty div.
 * This avoids calling Clerk.unmountSignIn/unmountSignUp which triggers
 * a React internal NotFoundError (removeChild) that permanently corrupts
 * the Clerk SDK instance and prevents any subsequent mounts from rendering.
 */
function resetClerkContainer() {
  const old = document.getElementById('clerk-auth-container');
  if (!old) return null;
  const fresh = document.createElement('div');
  fresh.id = 'clerk-auth-container';
  fresh.style.cssText = old.style.cssText;
  old.parentNode.replaceChild(fresh, old);
  clerkMountedComponent = null;
  return fresh;
}

function mountClerkAuth(container) {
  if (!window.Clerk || !window.Clerk.loaded) return;

  // Explicit check: if user session is already active, skip mounting, update UI and close modal
  if (window.Clerk.user) {
    const user = window.Clerk.user;
    const localUser = {
      id: user.id,
      name: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'User',
      email: user.primaryEmailAddress?.emailAddress || '',
      phone: user.primaryPhoneNumber?.phoneNumber || '',
      provider: 'clerk'
    };
    sessionStorage.setItem('quasarToken', window.Clerk.session?.id || 'clerk_session');
    sessionStorage.setItem('quasarUser', JSON.stringify(localUser));
    updateAuthUI();
    refreshUserData();
    closeAuthModal();
    return;
  }

  // Replace old container with a fresh one so Clerk gets a clean DOM node
  const freshContainer = resetClerkContainer();
  const mountTarget = freshContainer || container;

  if (currentAuthTab === 'signup') {
    window.Clerk.mountSignUp(mountTarget, {
      appearance: CLERK_APPEARANCE,
      routing: 'virtual'
    });
    clerkMountedComponent = 'signUp';
  } else {
    window.Clerk.mountSignIn(mountTarget, {
      appearance: CLERK_APPEARANCE,
      routing: 'virtual'
    });
    clerkMountedComponent = 'signIn';
  }
}

export function openAuthModal(tab) {
  if (tab) {
    currentAuthTab = tab;
  } else {
    currentAuthTab = 'login';
  }

  const modal = document.getElementById('auth-modal');
  if (modal) {
    modal.classList.add('active');
    trapFocusInModal('auth-modal');
    if (window.lockScroll) window.lockScroll();
  }

  const container = document.getElementById('clerk-auth-container');
  if (container) {
    if (window.Clerk && window.Clerk.loaded) {
      mountClerkAuth(container);
    } else {
      container.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.2rem;color:#ffb300;font-family:Rajdhani,sans-serif;font-weight:600;font-size:1rem;letter-spacing:1px;text-align:center;">
          <style>
            @keyframes modalSpin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
          </style>
          <div style="width:30px;height:30px;border:3px solid rgba(255,179,0,0.15);border-top-color:#ffb300;border-radius:50%;animation:modalSpin 0.8s linear infinite;"></div>
          <span>INITIALIZING SECURE SESSION...</span>
        </div>`;
      // Load and mount once ready to prevent race condition
      initClerk().then(() => {
        if (window.Clerk && window.Clerk.loaded) {
          const activeContainer = document.getElementById('clerk-auth-container');
          const activeModal = document.getElementById('auth-modal');
          if (activeModal && activeModal.classList.contains('active') && activeContainer) {
            mountClerkAuth(activeContainer);
          }
        }
      });
    }
  }
}

export function closeAuthModal() {
  const modal = document.getElementById('auth-modal');
  if (!modal) return;

  // Replace the container with a fresh empty one — this destroys Clerk's
  // mounted React tree cleanly without calling unmount (which crashes).
  resetClerkContainer();

  modal.classList.remove('active');
  releaseFocusTrap();
  if (window.unlockScroll) window.unlockScroll();
}

export function switchAuthTab(tab) {
  // Legacy / No-op
}

export function handleRegisterClick() {
  if (isLoggedIn()) {
    if (window.smoothScrollTo) window.smoothScrollTo('register');
    closeMenu();
  } else {
    openAuthModal('signup');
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

export async function authLogin() { openAuthModal('login'); }
export async function authSignup() { openAuthModal('signup'); }
export function googleSignIn() { openAuthModal('login'); }
export function handleGoogleCredential() {}
export function processGoogleUser() {}
export function demoGoogleSignIn() {}

export function updateAuthUI() {
  const area = document.getElementById('nav-auth-area');
  const guard = document.getElementById('reg-auth-guard');
  const paymentSection = document.getElementById('payment');

  if (!area) return;

  if (isLoggedIn()) {
    const user = getCurrentUser();
    if (!user) return;
    const initial = user.name.charAt(0).toUpperCase();
    area.innerHTML = `
      <div class="nav-user-badge">
        <div class="nav-user-avatar" data-action="open-profile-modal" style="cursor:pointer" title="View Profile">${esc(initial)}</div>
        <span class="nav-user-name" data-action="open-profile-modal" style="cursor:pointer" title="View Profile">${esc(user.name.split(' ')[0])}</span>
        <button class="btn-profile-edit" data-action="open-profile-modal">EDIT</button>
        <button class="btn-logout" data-action="logout">LOGOUT</button>
      </div>`;
    if (guard) guard.classList.add('hidden');
    const regEmail = document.getElementById('reg-email');
    const regPhone = document.getElementById('reg-phone');
    const regName = document.getElementById('reg-name');
    if (regEmail && !regEmail.value) regEmail.value = user.email || '';
    if (regPhone && !regPhone.value && user.phone) regPhone.value = user.phone;
    if (regName && !regName.value) regName.value = user.name || '';
    checkPaymentVisibility();
  } else {
    area.innerHTML = '<button class="nav-cta" id="nav-cta-btn" data-action="register-click">Login / Register</button>';
    if (guard) guard.classList.remove('hidden');
    if (paymentSection) paymentSection.classList.remove('visible');
    const payNavLink = document.getElementById('nav-pay-link');
    if (payNavLink) payNavLink.classList.remove('visible');
  }
}

export async function logOut() {
  if (window.Clerk) {
    await window.Clerk.signOut();
  } else {
    clearAuthSession();
  }
  toast('Logged out successfully', 'info');
}

export async function refreshUserData() {
  if (!isLoggedIn()) return;
  const data = await apiCall('/auth/me', 'GET');
  if (data.success) {
    if (data.registrations) {
      sessionStorage.setItem('quasarRegs', JSON.stringify(data.registrations));
    }
    if (data.payments) {
      sessionStorage.setItem('quasarPayments', JSON.stringify(data.payments));
    }
    checkPaymentVisibility();
    populatePaymentRefIds(data.registrations, data.payments);
    showPaymentStatuses(data.registrations, data.payments);
  }
}

export function forgotPassword() {}
export function showLoginForm() {}
export async function handleForgotSubmit() {}
export async function handleResetSubmit() {}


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
    if (window.lockScroll) window.lockScroll();
  }
}

export function closeProfileModal() {
  const modal = document.getElementById('profile-modal');
  if (modal) {
    modal.classList.remove('active');
    releaseFocusTrap();
    if (window.unlockScroll) window.unlockScroll();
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
    const editBtn = canEdit ? `<button class="btn-profile-edit" data-action="open-add-sports" data-refid="${esc(r.refId)}" style="margin-top:.5rem;width:100%">Add Sports</button>` : '';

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
          <input type="checkbox" value="${sport}" ${isRegistered ? 'checked disabled' : ''} data-accom="${r.accommodation ? 'yes' : 'no'}" data-action="update-add-sports-fee">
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
