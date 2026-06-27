/* MAIN ENTRYPOINT MODULE */

import { esc, apiCall, toast, getVal, useSimulation } from './config.js';
import { 
  isLoggedIn, getCurrentUser, setAuthSession, clearAuthSession,
  openAuthModal, closeAuthModal, switchAuthTab, handleRegisterClick,
  authLogin, authSignup, googleSignIn, handleGoogleCredential,
  processGoogleUser, demoGoogleSignIn, updateAuthUI, logOut,
  refreshUserData, forgotPassword, showLoginForm, handleForgotSubmit,
  handleResetSubmit, trapFocusInModal, releaseFocusTrap, openProfileModal,
  closeProfileModal, switchProfileTab, renderUserRegistrations, saveUserProfile,
  openAddSports, updateAddSportsFee, backToRegsList, saveRegistrationSports,
  initClerk
} from './auth.js';
import {
  submitRegistration, resetRegForm, closeRegModal, addSportsFromSuccessModal,
  lookupRegistration, toggleLookupEdit, updateLookupSportsFee, saveLookupSports,
  onSportToggle, updateFee
} from './registration.js';
import {
  handleScreenshot, submitPayment, checkPaymentVisibility,
  populatePaymentRefIds, showPaymentStatuses
} from './payments.js';
import { sendContact } from './contacts.js';

// Bind imports to window so inline event handlers in HTML work correctly
window.authLogin = authLogin;
window.authSignup = authSignup;
window.googleSignIn = googleSignIn;
window.handleGoogleCredential = handleGoogleCredential;
window.processGoogleUser = processGoogleUser;
window.demoGoogleSignIn = demoGoogleSignIn;
window.openAuthModal = openAuthModal;
window.closeAuthModal = closeAuthModal;
window.switchAuthTab = switchAuthTab;
window.handleRegisterClick = handleRegisterClick;
window.logOut = logOut;
window.openProfileModal = openProfileModal;
window.closeProfileModal = closeProfileModal;
window.switchProfileTab = switchProfileTab;
window.saveUserProfile = saveUserProfile;
window.openAddSports = openAddSports;
window.updateAddSportsFee = updateAddSportsFee;
window.backToRegsList = backToRegsList;
window.saveRegistrationSports = saveRegistrationSports;
window.forgotPassword = forgotPassword;
window.showLoginForm = showLoginForm;
window.handleForgotSubmit = handleForgotSubmit;
window.handleResetSubmit = handleResetSubmit;
window.closeRegModal = closeRegModal;

window.submitRegistration = submitRegistration;
window.resetRegForm = resetRegForm;
window.addSportsFromSuccessModal = addSportsFromSuccessModal;
window.lookupRegistration = lookupRegistration;
window.toggleLookupEdit = toggleLookupEdit;
window.updateLookupSportsFee = updateLookupSportsFee;
window.saveLookupSports = saveLookupSports;
window.onSportToggle = onSportToggle;
window.updateFee = updateFee;

window.handleScreenshot = handleScreenshot;
window.submitPayment = submitPayment;

window.sendContact = sendContact;

// --- MOBILE MENU DRAWER ---
window.toggleMenu = function() {
  const navLinks = document.getElementById('nav-links');
  const hamburger = document.querySelector('.hamburger');
  if (navLinks) {
    const isOpen = navLinks.classList.toggle('open');
    if (hamburger) {
      hamburger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
  }
};

window.closeMenu = function() {
  const navLinks = document.getElementById('nav-links');
  const hamburger = document.querySelector('.hamburger');
  if (navLinks) navLinks.classList.remove('open');
  if (hamburger) {
    hamburger.setAttribute('aria-expanded', 'false');
  }
};

// Close mobile menu on outside clicks
document.addEventListener('click', function (event) {
  const navLinks = document.getElementById('nav-links');
  const hamburger = document.querySelector('.hamburger');
  if (navLinks && hamburger && navLinks.classList.contains('open') && 
      !hamburger.contains(event.target) && 
      !navLinks.contains(event.target)) {
    window.closeMenu();
  }
});

// --- PASSWORD VISIBILITY TOGGLE ---
window.togglePasswordVisibility = function(inputId, button) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const eye = button.querySelector('.eye-icon');
  const eyeSlash = button.querySelector('.eye-icon-slash');
  
  if (input.type === 'password') {
    input.type = 'text';
    if (eye) eye.style.display = 'none';
    if (eyeSlash) eyeSlash.style.display = 'block';
  } else {
    input.type = 'password';
    if (eye) eye.style.display = 'block';
    if (eyeSlash) eyeSlash.style.display = 'none';
  }
};

// --- SCHEDULE ACCORDION ---
window.toggleDay = function(h) {
  const c=h.nextElementSibling, t=h.querySelector('.day-toggle'), isOpen=c.classList.contains('open');
  document.querySelectorAll('.day-content').forEach(x=>x.classList.remove('open'));
  document.querySelectorAll('.day-toggle').forEach(x=>x.classList.remove('open'));
  document.querySelectorAll('.day-header').forEach(x=>x.setAttribute('aria-expanded', 'false'));
  if(!isOpen){
    c.classList.add('open');
    t.classList.add('open');
    h.setAttribute('aria-expanded', 'true');
  }
};

// --- COLLEGE OTHER DETECTOR ---
window.handleCollegeChange = function(input) {
  const otherInput = document.getElementById('reg-college-other');
  if (!otherInput) return;
  if(input.value === 'Other (Academy / Club)') {
    otherInput.style.display = 'block';
    otherInput.required = true;
    otherInput.focus();
  } else {
    otherInput.style.display = 'none';
    otherInput.value = '';
    otherInput.required = false;
  }
};

// --- COUNTDOWN TIMER ---
function updateCD() {
  const t = new Date('2026-10-04T08:00:00+05:30'), now=new Date();
  let d=Math.max(0,t-now);
  const days=Math.floor(d/86400000), hrs=Math.floor((d%86400000)/3600000),
        mins=Math.floor((d%3600000)/60000), secs=Math.floor((d%60000)/1000);
  
  const dDays = document.getElementById('cd-days');
  const dHrs = document.getElementById('cd-hours');
  const dMins = document.getElementById('cd-mins');
  const dSecs = document.getElementById('cd-secs');

  if (dDays) dDays.textContent=String(days).padStart(3,'0');
  if (dHrs) dHrs.textContent=String(hrs).padStart(2,'0');
  if (dMins) dMins.textContent=String(mins).padStart(2,'0');
  if (dSecs) dSecs.textContent=String(secs).padStart(2,'0');
}

// ═══ GALLERY CAROUSEL INITIALIZATION ═══
function initGalleryCarousel() {
  const CARDS = [
    { img:'gallery1.webp', title:'Cricket • Football • Basketball', sub:'Team Sports Highlights' },
    { img:'gallery2.webp', title:'Badminton • Table Tennis', sub:'Racquet Sports Action' },
    { img:'gallery3.webp', title:'Athletics • Kabaddi', sub:'Track & Arena Battles' },
    { img:'gallery4.webp', title:'Volleyball • Basketball', sub:'Court Sport Intensity' },
    { img:'gallery5.webp', title:'Football • Cricket', sub:'Championship Moments' },
    { img:'gallery1.webp', title:'Opening Ceremony', sub:'QUASAR 2026 Inauguration' },
    { img:'gallery3.webp', title:'Prize Distribution', sub:'Champions of BKBIET' },
    { img:'gallery4.webp', title:'Closing Ceremony', sub:'Memories of Glory' },
  ];

  const RADIUS = 500;
  const track = document.getElementById('gallery-track');
  const dotsEl = document.getElementById('gallery-dots');

  if (!track || !dotsEl) return;

  // Build cards
  CARDS.forEach(function(c, i){
    var angle = (360 / CARDS.length) * i;
    var div = document.createElement('div');
    div.className = 'gal-card';
    div.style.transform = 'rotateY('+angle+'deg) translateZ('+RADIUS+'px)';
    div.innerHTML =
      '<img src="'+c.img+'" alt="'+c.title+'" loading="lazy">'+
      '<div class="gal-card-overlay">'+
        '<span class="gal-card-title">'+c.title+'</span>'+
        '<span class="gal-card-sub">'+c.sub+'</span>'+
      '</div>';
    track.appendChild(div);

    var dot = document.createElement('span');
    dot.className = 'gdot'+(i===0?' active':'');
    dot.setAttribute('data-idx', i);
    dotsEl.appendChild(dot);
  });

  // Pause on hover
  track.addEventListener('mouseenter', function(){ track.classList.add('paused'); });
  track.addEventListener('mouseleave', function(){ track.classList.remove('paused'); });

  // Active dot tracking
  var dotEls = dotsEl.querySelectorAll('.gdot');
  var startTime = performance.now();
  var totalDuration = 28000;
  function updateDots(){
    var elapsed = (performance.now() - startTime) % totalDuration;
    var idx = Math.floor((elapsed / totalDuration) * CARDS.length) % CARDS.length;
    dotEls.forEach(function(d,i){ d.classList.toggle('active', i===idx); });
    requestAnimationFrame(updateDots);
  }
  updateDots();
}

// ═══ FILM GRAIN GENERATOR ═══
function initFilmGrain() {
  var c = document.getElementById('film-grain-canvas');
  if (!c) return;

  if (window.innerWidth < 768 || 'ontouchstart' in window) return;

  var ctx = c.getContext('2d');
  var W = 256, H = 256;
  c.width = W; c.height = H;
  c.style.width = '100%'; c.style.height = '100%';

  var FRAME_INTERVAL = 1000 / 12;
  var lastFrame = 0;
  var grainId = null;
  var isVisible = true;
  var isTabActive = true;

  var obs = new IntersectionObserver(function(entries) {
    isVisible = entries[0].isIntersecting;
    isVisible && isTabActive ? start() : stop();
  }, { threshold: 0.01 });
  obs.observe(c);

  document.addEventListener('visibilitychange', function() {
    isTabActive = !document.hidden;
    isVisible && isTabActive ? start() : stop();
  });

  function grain(now) {
    grainId = requestAnimationFrame(grain);
    if (now - lastFrame < FRAME_INTERVAL) return;
    lastFrame = now;

    var id = ctx.createImageData(W, H);
    var d = id.data;
    for (var i = 0; i < d.length; i += 4) {
      var v = Math.random() * 255 | 0;
      d[i] = v; d[i+1] = v; d[i+2] = v; d[i+3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  }

  function start() {
    if (grainId) return;
    grainId = requestAnimationFrame(grain);
  }

  function stop() {
    if (grainId) { cancelAnimationFrame(grainId); grainId = null; }
  }

  start();
}

// --- SETUP LISTENERS ---
function initEventListeners() {
  // Scroll reveal
  const obs = new IntersectionObserver(entries => entries.forEach(e=>{if(e.isIntersecting)e.target.classList.add('visible');}),{threshold:.1,rootMargin:'0px 0px -50px 0px'});
  document.querySelectorAll('.reveal').forEach(el=>obs.observe(el));

  // Close modals on overlay click
  document.querySelectorAll('.modal-overlay').forEach(o=>o.addEventListener('click',e=>{
    if(e.target===o) {
      if (typeof window.closeRegModal === 'function') {
        window.closeRegModal();
      } else {
        o.classList.remove('active');
        if (window.unlockScroll) window.unlockScroll();
      }
    }
  }));

  // Sport card clicks scroll to register and auto-check
  document.querySelectorAll('.sport-card').forEach(card=>{
    card.addEventListener('click',()=>{
      if(!isLoggedIn()){openAuthModal('signup');return;}
      const sportName=card.querySelector('.sport-name').textContent.trim();
      if (window.smoothScrollTo) window.smoothScrollTo('register');
      setTimeout(()=>{
        const cb=[...document.querySelectorAll('#sports-checkboxes input')].find(c=>c.value===sportName);
        if(cb&&!cb.checked){cb.click();}
        toast(`${sportName} added to your selection!`,'info',3000);
      },600);
    });
  });

  // Auth and profile modal close on overlay click
  document.querySelectorAll('.auth-overlay').forEach(o=>o.addEventListener('click',e=>{
    if(e.target===o) {
      if(o.id==='auth-modal') {
        if (typeof window.closeAuthModal === 'function') window.closeAuthModal();
      } else if(o.id==='profile-modal') {
        if (typeof window.closeProfileModal === 'function') window.closeProfileModal();
      }
    }
  }));

  // Override hero CTA buttons to open auth if not logged in
  document.querySelectorAll('a[href="#register"]').forEach(a=>{
    a.addEventListener('click',e=>{
      if(!isLoggedIn()){e.preventDefault();openAuthModal('signup');}
    });
  });

  // Keyboard interactions setup
  const setupKeyboardInteractions = () => {
    document.querySelectorAll('a[onclick], span[onclick], div[onclick], .sport-card').forEach(el => {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
      
      el.removeEventListener('keydown', handleElementKeydown);
      el.addEventListener('keydown', handleElementKeydown);
    });
  };

  function handleElementKeydown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.click();
    }
  }

  setupKeyboardInteractions();

  const mutationObserver = new MutationObserver(() => {
    setupKeyboardInteractions();
  });
  mutationObserver.observe(document.body, { childList: true, subtree: true });
}

// --- INITIALIZE EVERYTHING ON DOM CONTENT LOADED ---
document.addEventListener('DOMContentLoaded', () => {
  // Initialize Clerk SDK
  initClerk();

  // Initial auth check and UI load
  updateAuthUI();
  if(isLoggedIn()) refreshUserData();

  // Schedule accordion first item auto-click
  const firstDayHeader = document.querySelector('.day-header');
  if (firstDayHeader) firstDayHeader.click();

  // Initial countdown run and interval setup
  updateCD();
  setInterval(updateCD, 1000);

  // Gallery
  initGalleryCarousel();

  // Film Grain
  initFilmGrain();

  // Observers and event listeners
  initEventListeners();

  // Real-time network connectivity listeners
  window.addEventListener('online', () => {
    toast('Internet connection restored.', 'success', 4000);
  });
  window.addEventListener('offline', () => {
    toast('You are offline. Please check your connection.', 'error', 6000);
  });
});
