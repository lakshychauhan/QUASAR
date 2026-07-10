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



// --- MOBILE MENU DRAWER ---
export function toggleMenu() {
  const navLinks = document.getElementById('nav-links');
  const hamburger = document.querySelector('.hamburger');
  if (navLinks) {
    const isOpen = navLinks.classList.toggle('open');
    if (hamburger) {
      hamburger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
  }
}

export function closeMenu() {
  const navLinks = document.getElementById('nav-links');
  const hamburger = document.querySelector('.hamburger');
  if (navLinks) navLinks.classList.remove('open');
  if (hamburger) {
    hamburger.setAttribute('aria-expanded', 'false');
  }
}

// Close mobile menu on outside clicks
document.addEventListener('click', function (event) {
  const navLinks = document.getElementById('nav-links');
  const hamburger = document.querySelector('.hamburger');
  if (navLinks && hamburger && navLinks.classList.contains('open') && 
      !hamburger.contains(event.target) && 
      !navLinks.contains(event.target)) {
    closeMenu();
  }
});

// --- SCHEDULE ACCORDION ---
export function toggleDay(h) {
  const c=h.nextElementSibling, t=h.querySelector('.day-toggle'), isOpen=c.classList.contains('open');
  document.querySelectorAll('.day-content').forEach(x=>x.classList.remove('open'));
  document.querySelectorAll('.day-toggle').forEach(x=>x.classList.remove('open'));
  document.querySelectorAll('.day-header').forEach(x=>x.setAttribute('aria-expanded', 'false'));
  if(!isOpen){
    c.classList.add('open');
    t.classList.add('open');
    h.setAttribute('aria-expanded', 'true');
  }
}

// --- COLLEGE OTHER DETECTOR ---
export function handleCollegeChange(input) {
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
}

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
  var rAFId = null;
  var isCarouselVisible = true;
  var isTabActive = true;

  function updateDots(){
    rAFId = requestAnimationFrame(updateDots);
    var elapsed = (performance.now() - startTime) % totalDuration;
    var idx = Math.floor((elapsed / totalDuration) * CARDS.length) % CARDS.length;
    dotEls.forEach(function(d,i){ d.classList.toggle('active', i===idx); });
  }

  function startLoop() {
    if (rAFId) return;
    rAFId = requestAnimationFrame(updateDots);
  }

  function stopLoop() {
    if (rAFId) {
      cancelAnimationFrame(rAFId);
      rAFId = null;
    }
  }

  var obs = new IntersectionObserver(function(entries) {
    isCarouselVisible = entries[0].isIntersecting;
    isCarouselVisible && isTabActive ? startLoop() : stopLoop();
  }, { threshold: 0.01 });
  obs.observe(track);

  document.addEventListener('visibilitychange', function() {
    isTabActive = !document.hidden;
    isCarouselVisible && isTabActive ? startLoop() : stopLoop();
  });

  startLoop();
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

  // Pre-generate 10 frames of grain data to save CPU cycles
  var grainFrames = [];
  var NUM_FRAMES = 10;
  for (var f = 0; f < NUM_FRAMES; f++) {
    var id = ctx.createImageData(W, H);
    var d = id.data;
    for (var i = 0; i < d.length; i += 4) {
      var v = (Math.random() * 255) | 0;
      d[i] = v; d[i+1] = v; d[i+2] = v; d[i+3] = 255;
    }
    grainFrames.push(id);
  }
  var currentFrameIndex = 0;

  function grain(now) {
    grainId = requestAnimationFrame(grain);
    if (now - lastFrame < FRAME_INTERVAL) return;
    lastFrame = now;

    ctx.putImageData(grainFrames[currentFrameIndex], 0, 0);
    currentFrameIndex = (currentFrameIndex + 1) % NUM_FRAMES;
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
      closeRegModal();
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
        closeAuthModal();
      } else if(o.id==='profile-modal') {
        closeProfileModal();
      }
    }
  }));

  // Override hero CTA buttons to open auth if not logged in
  document.querySelectorAll('a[href="#register"]').forEach(a=>{
    a.addEventListener('click',e=>{
      if(!isLoggedIn()){e.preventDefault();openAuthModal('signup');}
    });
  });

  // Day headers click to accordion toggle
  document.querySelectorAll('.day-header').forEach(header => {
    header.addEventListener('click', () => {
      toggleDay(header);
    });
  });

  // College change change/input listeners
  const collegeInput = document.getElementById('reg-college');
  if (collegeInput) {
    const handleCollegeChangeLocal = () => handleCollegeChange(collegeInput);
    collegeInput.addEventListener('change', handleCollegeChangeLocal);
    collegeInput.addEventListener('input', handleCollegeChangeLocal);
  }

  // Payment screenshot file input change listener
  const payScreenshotInput = document.getElementById('pay-screenshot');
  if (payScreenshotInput) {
    payScreenshotInput.addEventListener('change', (e) => {
      handleScreenshot(e.target);
    });
  }

  // Registration sports checkboxes change listeners (main form)
  const regSportsContainer = document.getElementById('sports-checkboxes');
  if (regSportsContainer) {
    regSportsContainer.addEventListener('change', (e) => {
      const cb = e.target.closest('input[type="checkbox"]');
      if (cb) {
        onSportToggle(cb);
      }
    });
  }

  // Accommodation select change listener
  const regAccom = document.getElementById('reg-accom');
  if (regAccom) {
    regAccom.addEventListener('change', () => {
      updateFee();
    });
  }

  // Dynamic sports checkboxes change listeners (profile add sports & lookup edit sports)
  const pSportsContainer = document.getElementById('p-sports-checkboxes');
  if (pSportsContainer) {
    pSportsContainer.addEventListener('change', (e) => {
      const cb = e.target.closest('input[type="checkbox"]');
      if (cb) {
        const accom = cb.getAttribute('data-accom');
        updateAddSportsFee(accom);
      }
    });
  }

  const lookupSportsContainer = document.getElementById('lookup-sports-checkboxes');
  if (lookupSportsContainer) {
    lookupSportsContainer.addEventListener('change', (e) => {
      const cb = e.target.closest('input[type="checkbox"]');
      if (cb) {
        const accom = cb.getAttribute('data-accom');
        updateLookupSportsFee(accom);
      }
    });
  }

  // Submit forms listeners
  const registrationForm = document.getElementById('registration-form');
  if (registrationForm) {
    registrationForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitRegistration();
    });
  }

  const paymentForm = document.getElementById('payment-form');
  if (paymentForm) {
    paymentForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitPayment();
    });
  }

  const lookupForm = document.getElementById('lookup-form');
  if (lookupForm) {
    lookupForm.addEventListener('submit', (e) => {
      e.preventDefault();
      lookupRegistration();
    });
  }

  const profileDetailsForm = document.getElementById('profile-details-form');
  if (profileDetailsForm) {
    profileDetailsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      saveUserProfile();
    });
  }

  const addSportsForm = document.getElementById('p-add-sports-form');
  if (addSportsForm) {
    addSportsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      saveRegistrationSports();
    });
  }

  const contactForm = document.getElementById('contact-form');
  if (contactForm) {
    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendContact();
    });
  }

  // Global event delegation for clicks on elements with data-action
  document.addEventListener('click', e => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-action');
    const target = actionEl.getAttribute('data-target');
    const tab = actionEl.getAttribute('data-tab');
    const refId = actionEl.getAttribute('data-refid');

    if (action === 'close-menu') {
      closeMenu();
    } else if (action === 'toggle-menu') {
      toggleMenu();
    } else if (action === 'scroll-to') {
      if (window.smoothScrollTo) window.smoothScrollTo(target);
    } else if (action === 'register-click') {
      handleRegisterClick();
    } else if (action === 'open-auth-modal') {
      openAuthModal(tab || 'login');
    } else if (action === 'close-auth-modal') {
      closeAuthModal();
    } else if (action === 'close-profile-modal') {
      closeProfileModal();
    } else if (action === 'switch-profile-tab') {
      switchProfileTab(tab);
    } else if (action === 'logout') {
      logOut();
    } else if (action === 'open-profile-modal') {
      openProfileModal();
    } else if (action === 'close-reg-modal') {
      closeRegModal();
    } else if (action === 'add-sports-success') {
      addSportsFromSuccessModal();
    } else if (action === 'back-to-regs') {
      backToRegsList();
    } else if (action === 'open-add-sports') {
      openAddSports(refId);
    } else if (action === 'toggle-lookup-edit') {
      toggleLookupEdit(refId);
    } else if (action === 'save-lookup-sports') {
      saveLookupSports(refId);
    } else if (action === 'trigger-screenshot') {
      const input = document.getElementById('pay-screenshot');
      if (input) input.click();
    }
  });

  // Keyboard interactions setup
  const setupKeyboardInteractions = () => {
    document.querySelectorAll('a[data-action], span[data-action], div[data-action], .sport-card').forEach(el => {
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

  let keyboardTimeout = null;
  const mutationObserver = new MutationObserver(() => {
    if (keyboardTimeout) clearTimeout(keyboardTimeout);
    keyboardTimeout = setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => setupKeyboardInteractions());
      } else {
        setupKeyboardInteractions();
      }
    }, 250);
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
