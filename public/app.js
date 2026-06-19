/* ═══════════════════════════════════════════════════════════
   QUASAR 2026 — Main Application Logic
   Gallery carousel, Auth, Registration, Payment, Contact,
   Countdown, UI interactions, and Film Grain
   ═══════════════════════════════════════════════════════════ */

// ═══ GALLERY CAROUSEL ═══
(function(){
  var CARDS = [
    { img:'gallery1.webp', title:'Cricket • Football • Basketball', sub:'Team Sports Highlights' },
    { img:'gallery2.webp', title:'Badminton • Table Tennis', sub:'Racquet Sports Action' },
    { img:'gallery3.webp', title:'Athletics • Kabaddi', sub:'Track & Arena Battles' },
    { img:'gallery4.webp', title:'Volleyball • Basketball', sub:'Court Sport Intensity' },
    { img:'gallery5.webp', title:'Football • Cricket', sub:'Championship Moments' },
    { img:'gallery1.webp', title:'Opening Ceremony', sub:'QUASAR 2026 Inauguration' },
    { img:'gallery3.webp', title:'Prize Distribution', sub:'Champions of BKBIET' },
    { img:'gallery4.webp', title:'Closing Ceremony', sub:'Memories of Glory' },
  ];

  var RADIUS = 500;
  var track = document.getElementById('gallery-track');
  var dotsEl = document.getElementById('gallery-dots');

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
}());

// ═══ MAIN APPLICATION ═══
// --- HTML ESCAPER (XSS Prevention) ---
function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// --- CONFIG & API PATH ---
const isFileProtocol = window.location.protocol === 'file:';
const forceSimulation = window.QUASAR_CONFIG?.USE_SIMULATION === true;
const useSimulation = isFileProtocol || forceSimulation;
const API = useSimulation ? null : '/api';

let simulationPromise = null;
function loadDemoSimulation() {
  if (simulationPromise) return simulationPromise;
  simulationPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'app-demo.js';
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return simulationPromise;
}

// --- API HELPER ---
async function apiCall(endpoint, method='GET', body=null) {
  if (useSimulation) {
    if (typeof simulateAPI === 'undefined') {
      try {
        await loadDemoSimulation();
      } catch (err) {
        return { success: false, errors: ['Failed to load local simulation layer.'] };
      }
    }
    return simulateAPI(endpoint, method, body);
  }

  try {
    const opts = { method, headers: {} };
    const token = sessionStorage.getItem('quasarToken');
    if (token) opts.headers['x-user-token'] = token;
    
    if (body) {
      if (body instanceof FormData) {
        opts.body = body;
      } else {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
    }
    const res = await fetch(API + endpoint, opts);
    return await res.json();
  } catch(e) {
    return { success: false, errors: ['Server connection failed.'] };
  }
}

// Local simulation code has been extracted to public/app-demo.js and is loaded dynamically in demo mode.

// --- COUNTDOWN ---
function updateCD() {
  const t = new Date('2026-10-04T08:00:00+05:30'), now=new Date();
  let d=Math.max(0,t-now);
  const days=Math.floor(d/86400000), hrs=Math.floor((d%86400000)/3600000),
        mins=Math.floor((d%3600000)/60000), secs=Math.floor((d%60000)/1000);
  document.getElementById('cd-days').textContent=String(days).padStart(3,'0');
  document.getElementById('cd-hours').textContent=String(hrs).padStart(2,'0');
  document.getElementById('cd-mins').textContent=String(mins).padStart(2,'0');
  document.getElementById('cd-secs').textContent=String(secs).padStart(2,'0');
}
updateCD(); setInterval(updateCD,1000);

// --- MOBILE MENU ---
function toggleMenu() {
  const navLinks = document.getElementById('nav-links');
  const hamburger = document.querySelector('.hamburger');
  const isOpen = navLinks.classList.toggle('open');
  if (hamburger) {
    hamburger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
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
function toggleDay(h) {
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
document.querySelector('.day-header').click();

// --- SPORT TOGGLE ---
function onSportToggle(cb) {
  cb.closest('.sport-check-item').classList.toggle('selected', cb.checked);
  updateFee();
}

// --- FEE CALCULATOR ---
function updateFee() {
  const count = document.querySelectorAll('#sports-checkboxes input:checked').length;
  const accom = document.getElementById('reg-accom').value === 'yes' ? 500 : 0;
  const total = count*800 + accom;
  document.getElementById('fee-sports-count').textContent = `${count} sport(s)`;
  document.getElementById('fee-sports-amt').textContent = `₹${(count*800).toLocaleString('en-IN')}`;
  document.getElementById('fee-accom-amt').textContent = `₹${accom}`;
  document.getElementById('fee-total').textContent = `₹${total.toLocaleString('en-IN')}`;
}

// --- TOAST SYSTEM ---
function toast(msg, type='info', duration=5000) {
  const tc = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  el.onclick = () => el.remove();
  tc.appendChild(el);
  setTimeout(() => { el.style.animation='toastOut .3s ease forwards'; setTimeout(()=>el.remove(),300); }, duration);
}

// --- FORM VALIDATION HELPERS ---
function getVal(id) { return document.getElementById(id)?.value?.trim() || ''; }
function setError(id, msg) {
  const el = document.getElementById(id);
  if(el) {
    el.classList.add('error');
    el.setAttribute('aria-invalid', 'true');
  }
  if(msg) toast(msg,'error',4000);
}
function clearErrors() {
  document.querySelectorAll('.form-input,.form-select').forEach(el => {
    el.classList.remove('error');
    el.removeAttribute('aria-invalid');
  });
}

// --- REGISTRATION ---
async function submitRegistration() {
  clearErrors();
  const name=getVal('reg-name'), collegeId=getVal('reg-id');
  let college=getVal('reg-college');
  // Handle "Other (Academy / Club)" — use the custom field value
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
  btn.classList.add('btn-loading'); btn.textContent='SUBMITTING...';

  const data = await apiCall('/register','POST',{name,collegeId,college,year,email,phone,sports,accommodation});
  btn.classList.remove('btn-loading'); btn.textContent='CONFIRM REGISTRATION';

  if(!data.success) {
    (data.errors||['Registration failed']).forEach(e=>toast(e,'error',6000));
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
  toast(`Registration successful! Ref: ${data.refId}`, 'success', 8000);
  resetRegForm();
  window.lastRegistrationRefId = data.refId;
  window.lastRegistrationTotal = data.fees.total;
  refreshUserData();
  // After a delay, suggest payment
  setTimeout(() => {
    toast('Complete your payment to confirm registration →', 'info', 10000);
  }, 3000);
}

function resetRegForm() {
  ['reg-name','reg-id','reg-college','reg-college-other','reg-email','reg-phone'].forEach(id=>{const el=document.getElementById(id);if(el){el.value='';el.style.display=id==='reg-college-other'?'none':'';}});
  document.getElementById('reg-year').value='';
  document.getElementById('reg-accom').value='no';
  document.querySelectorAll('#sports-checkboxes input').forEach(cb=>{cb.checked=false;});
  document.querySelectorAll('.sport-check-item').forEach(el=>el.classList.remove('selected'));
  updateFee();
}

function closeRegModal(skipScroll = false) {
  document.getElementById('reg-modal').classList.remove('active');
  releaseFocusTrap();
  if (skipScroll) return;
  // Scroll to payment section if it's visible
  setTimeout(() => {
    const paySection = document.getElementById('payment');
    if(paySection && paySection.classList.contains('visible')) {
      smoothScrollTo(paySection);
    }
  }, 300);
}

async function addSportsFromSuccessModal() {
  const refId = document.getElementById('modal-refid').textContent.trim();
  closeRegModal(true);
  
  // Wait to ensure user data (registrations) has updated
  await refreshUserData();
  
  // Scroll to lookup section
  smoothScrollTo('lookup');
  
  // Fill the lookup input and trigger search
  document.getElementById('lookup-refid').value = refId;
  await lookupRegistration();
  
  // Automatically expand the edit form if it can be edited
  const triggerBtn = document.getElementById('btn-lookup-edit-trigger');
  if (triggerBtn) {
    toggleLookupEdit(refId);
  }
}

// --- LOOKUP ---
async function lookupRegistration() {
  const refId = document.getElementById('lookup-refid').value.trim().toUpperCase();
  if(!refId){toast('Enter your Reference ID first','error');return;}

  const btn=document.getElementById('lookup-btn');
  btn.textContent='SEARCHING...'; btn.style.opacity='.7'; btn.style.pointerEvents='none';

  const data = await apiCall(`/registration/${refId}`,'GET');
  btn.textContent='LOOK UP ➔'; btn.style.opacity='1'; btn.style.pointerEvents='auto';

  const resultEl = document.getElementById('lookup-result');
  const contentEl = document.getElementById('lookup-content');

  if(!data.success){
    toast(data.message||'Registration not found','error');
    resultEl.classList.remove('show'); return;
  }

  const r = data.registration;
  window.currentLookupReg = r;

  // Determine status label based on all possible statuses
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
        <button class="btn-profile-edit" id="btn-lookup-edit-trigger" onclick="toggleLookupEdit('${r.refId}')" style="width:100%">Add Sports to this Registration</button>
        <div id="lookup-edit-form-wrap" style="display:none; margin-top: 1rem; text-align: left;">
          <h4 style="font-family:var(--font-m);font-size:.75rem;color:var(--q-gold);margin-bottom:1rem;text-transform:uppercase">// Select sports to add:</h4>
          <div style="display:grid;grid-template-columns: 1fr 1fr;gap:.8rem;margin-bottom:1.5rem;" id="lookup-sports-checkboxes"></div>
          <div class="fee-display" style="margin-bottom:1.5rem;padding:1rem;background:rgba(255,255,255,0.02);border:1px solid rgba(0,229,255,0.1)">
            <div class="fee-row"><span class="fee-item">Total Sports Selected</span><span class="fee-val" id="lookup-edit-sports-count">0</span></div>
            <div class="fee-row"><span class="fee-item">Recalculated Fee</span><span class="fee-val" id="lookup-edit-sports-fee" style="color:var(--q-accent)">₹0</span></div>
          </div>
          <button class="btn-auth-submit" id="btn-lookup-edit-save" onclick="saveLookupSports('${r.refId}')" style="width:100%">CONFIRM & SAVE SPORTS</button>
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

function toggleLookupEdit(refId) {
  if(!isLoggedIn()) {
    toast('Please login to edit your registration', 'error');
    openAuthModal('login');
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
          <input type="checkbox" value="${sport}" ${isRegistered ? 'checked disabled' : ''} onchange="updateLookupSportsFee('${r.accommodation ? 'yes' : 'no'}')">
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

function updateLookupSportsFee(accommodation) {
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

async function saveLookupSports(refId) {
  if(!isLoggedIn()) {
    toast('Please login to edit your registration', 'error');
    openAuthModal('login');
    return;
  }

  const checkboxes = document.querySelectorAll('#lookup-sports-checkboxes input[type="checkbox"]:checked');
  const sports = [...checkboxes].map(cb => cb.value);

  if(sports.length === 0) {
    toast('Please select at least one sport', 'error');
    return;
  }

  const btn = document.getElementById('btn-lookup-edit-save');
  btn.textContent = 'SAVING...'; btn.disabled = true;

  const data = await apiCall(`/registration/${refId}/edit`, 'PATCH', { sports });
  btn.textContent = 'CONFIRM & SAVE SPORTS'; btn.disabled = false;

  if(!data.success) {
    (data.errors || [data.message || 'Failed to update sports']).forEach(e => toast(e, 'error'));
    return;
  }

  toast('Sports added successfully!', 'success');

  // Re-trigger lookup to refresh the lookup view
  document.getElementById('lookup-refid').value = refId;
  await lookupRegistration();

  // Refresh user data (for notifications, payment dropdown, etc)
  refreshUserData();
}

// --- CONTACT ---
async function sendContact() {
  const name=getVal('ct-name'), email=getVal('ct-email');
  const queryType=document.getElementById('ct-type').value, message=getVal('ct-msg');

  if(!name||!email||!message){toast('Please fill in all required fields','error');return;}

  const btn=document.getElementById('contact-btn');
  btn.textContent='SENDING...'; btn.style.opacity='.7'; btn.style.pointerEvents='none';

  const data = await apiCall('/contact','POST',{name,email,queryType,message});
  btn.textContent='SEND MESSAGE ➔'; btn.style.opacity='1'; btn.style.pointerEvents='auto';

  if(!data.success){(data.errors||['Failed to send']).forEach(e=>toast(e,'error'));return;}

  toast(` Message sent! Ticket ID: ${data.ticketId}. We'll reply within 24 hours.`,'success',8000);
  document.getElementById('ct-name').value='';
  document.getElementById('ct-email').value='';
  document.getElementById('ct-type').value='';
  document.getElementById('ct-msg').value='';
}

// --- SCROLL REVEAL ---
const obs = new IntersectionObserver(entries => entries.forEach(e=>{if(e.isIntersecting)e.target.classList.add('visible');}),{threshold:.1,rootMargin:'0px 0px -50px 0px'});
document.querySelectorAll('.reveal').forEach(el=>obs.observe(el));

// --- MODAL CLOSE ON OVERLAY ---
document.querySelectorAll('.modal-overlay').forEach(o=>o.addEventListener('click',e=>{if(e.target===o)o.classList.remove('active');}));

// --- SPORT CARD -> SCROLL TO REGISTER ---
document.querySelectorAll('.sport-card').forEach(card=>{
  card.addEventListener('click',()=>{
    if(!isLoggedIn()){openAuthModal();return;}
    const sportName=card.querySelector('.sport-name').textContent.trim();
    smoothScrollTo('register');
    setTimeout(()=>{
      const cb=[...document.querySelectorAll('#sports-checkboxes input')].find(c=>c.value===sportName);
      if(cb&&!cb.checked){cb.click();}
      toast(`${sportName} added to your selection!`,'info',3000);
    },600);
  });
});

// PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP
//  AUTH SYSTEM
// PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP
function isLoggedIn() {
  return !!sessionStorage.getItem('quasarToken');
}
function getCurrentUser() {
  const u = sessionStorage.getItem('quasarUser');
  return u ? JSON.parse(u) : null;
}
function setAuthSession(token, user) {
  sessionStorage.setItem('quasarToken', token);
  sessionStorage.setItem('quasarUser', JSON.stringify(user));
  updateAuthUI();
}
function clearAuthSession() {
  sessionStorage.removeItem('quasarToken');
  sessionStorage.removeItem('quasarUser');
  sessionStorage.removeItem('quasarRegs');
  sessionStorage.removeItem('quasarPayments');
  updateAuthUI();
}

// Auth Modal
function openAuthModal(tab) {
  document.getElementById('auth-modal').classList.add('active');
  if(tab) switchAuthTab(tab);
  trapFocusInModal('auth-modal');
}
function closeAuthModal() {
  document.getElementById('auth-modal').classList.remove('active');
  releaseFocusTrap();
  setTimeout(showLoginForm, 300); // Reset back to login tab after animation
}
function switchAuthTab(tab) {
  document.getElementById('tab-login').classList.toggle('active', tab==='login');
  document.getElementById('tab-signup').classList.toggle('active', tab==='signup');
  document.getElementById('form-login').classList.toggle('active', tab==='login');
  document.getElementById('form-signup').classList.toggle('active', tab==='signup');
  document.getElementById('auth-tab-indicator').style.left = tab==='login' ? '0' : '50%';
}

// Handle Register Click (nav CTA / hero buttons)
function handleRegisterClick() {
  if(isLoggedIn()) {
    smoothScrollTo('register');
    closeMenu();
  } else {
    openAuthModal('login');
  }
}

// Login
async function authLogin() {
  const email = document.getElementById('auth-login-email').value.trim();
  const password = document.getElementById('auth-login-pass').value;
  if(!email||!password){toast('Please fill email and password','error');return;}

  const data = await apiCall('/auth/login','POST',{email,password});
  if(!data.success){
    if (data.code === 'PASSWORD_NOT_SET') {
      toast(data.message, 'info', 8000);
      window.resetPasswordEmail = email;
      
      // Hide login/signup tabs
      document.querySelector('.auth-tabs').style.display = 'none';
      document.getElementById('auth-modal-title').textContent = 'SET PASSWORD';
      document.getElementById('auth-modal-desc').textContent = 'Set a password for your account';
      
      // Hide login/signup forms
      document.getElementById('form-login').classList.remove('active');
      document.getElementById('form-signup').classList.remove('active');
      
      // Show reset password form
      document.getElementById('form-reset').classList.add('active');
      document.getElementById('form-reset').style.display = 'block';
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
}

// Signup
async function authSignup() {
  const name = document.getElementById('auth-signup-name').value.trim();
  const email = document.getElementById('auth-signup-email').value.trim();
  const phone = document.getElementById('auth-signup-phone').value.trim();
  const pass = document.getElementById('auth-signup-pass').value;
  const pass2 = document.getElementById('auth-signup-pass2').value;

  if(!name||!email||!phone||!pass){toast('Please fill all fields','error');return;}
  if(pass.length<6){toast('Password must be at least 6 characters','error');return;}
  if(pass!==pass2){toast('Passwords do not match','error');return;}

  const data = await apiCall('/auth/signup','POST',{name,email,phone,password:pass});
  if(!data.success){(data.errors||[data.message||'Signup failed']).forEach(e=>toast(e,'error'));return;}

  setAuthSession(data.token, data.user);
  closeAuthModal();
  toast(`Welcome to QUASAR 2026, ${data.user.name}!`,'success');
  ['auth-signup-name','auth-signup-email','auth-signup-phone','auth-signup-pass','auth-signup-pass2'].forEach(id=>{document.getElementById(id).value='';});
  refreshUserData();
}

// Google Sign-In (Google Identity Services API)
const GOOGLE_CLIENT_ID = window.QUASAR_CONFIG?.GOOGLE_CLIENT_ID || 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com';
const hasRealGoogleClientId = GOOGLE_CLIENT_ID && !GOOGLE_CLIENT_ID.startsWith('YOUR_');

if (hasRealGoogleClientId) {
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
}

function googleSignIn() {
  if (!hasRealGoogleClientId) {
    // No real Client ID configured — use demo mode
    demoGoogleSignIn();
    return;
  }
  // Real Client ID configured — use Google Identity Services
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

// Handle Google credential response (JWT decode)
function handleGoogleCredential(response) {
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

function processGoogleUser(name, email, googleId, credential) {
  apiCall('/auth/google','POST',{name,email,googleId,credential}).then(data=>{
    if(!data.success){toast(data.message||'Google sign-in failed','error');return;}
    setAuthSession(data.token, data.user);
    closeAuthModal();
    toast(`Signed in with Google! Welcome, ${data.user.name}!`,'success');
    refreshUserData();
  });
}

// Demo Google Sign-In (used when no real Client ID is configured)
function demoGoogleSignIn() {
  const name = prompt('Demo Mode — Enter your name:') || 'Google User Test';
  const email = prompt('Enter your email:') || 'googlelogin@example.com';
  processGoogleUser(name, email, 'demo_google_'+Date.now());
}

// Update Nav UI
function updateAuthUI() {
  const area = document.getElementById('nav-auth-area');
  const guard = document.getElementById('reg-auth-guard');
  const paymentSection = document.getElementById('payment');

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
    // Auto-fill email and phone from user data
    const regEmail = document.getElementById('reg-email');
    const regPhone = document.getElementById('reg-phone');
    const regName = document.getElementById('reg-name');
    if(regEmail && !regEmail.value) regEmail.value = user.email || '';
    if(regPhone && !regPhone.value && user.phone) regPhone.value = user.phone;
    if(regName && !regName.value) regName.value = user.name || '';
    // Show payment if user has registrations
    checkPaymentVisibility();
  } else {
    area.innerHTML = '<button class="nav-cta" id="nav-cta-btn" onclick="handleRegisterClick()">Login / Register</button>';
    if(guard) guard.classList.remove('hidden');
    if(paymentSection) paymentSection.classList.remove('visible');
    const payNavLink = document.getElementById('nav-pay-link');
    if(payNavLink) payNavLink.classList.remove('visible');
  }
}

function logOut() {
  clearAuthSession();
  toast('Logged out successfully','info');
}

// Refresh user data (registrations/payments)
async function refreshUserData() {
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

function checkPaymentVisibility() {
  const paymentSection = document.getElementById('payment');
  const payNavLink = document.getElementById('nav-pay-link');
  if(!paymentSection) return;
  const regs = JSON.parse(sessionStorage.getItem('quasarRegs') || '[]');
  if(isLoggedIn() && regs.length > 0) {
    paymentSection.classList.add('visible');
    if(payNavLink) payNavLink.classList.add('visible');
  } else {
    paymentSection.classList.remove('visible');
    if(payNavLink) payNavLink.classList.remove('visible');
  }
}

function populatePaymentRefIds(regs, payments) {
  const sel = document.getElementById('pay-refid');
  if(!sel) return;
  sel.innerHTML = '<option value="">Select your registration</option>';
  const paymentsList = payments || JSON.parse(sessionStorage.getItem('quasarPayments') || '[]');
  (regs||[]).forEach(r => {
    // Check if payment already submitted for this reg
    const existingPayment = paymentsList.find(p => p.refId === r.refId);
    const opt = document.createElement('option');
    opt.value = r.refId;
    if(existingPayment) {
      const statusLabel = existingPayment.status === 'verified' ? '  VERIFIED' : 
                          existingPayment.status === 'rejected' ? '❌ REJECTED' : '⏳ PENDING';
      opt.textContent = `${r.refId} • ${r.sports.join(', ')} • ${statusLabel}`;
      if(existingPayment.status === 'verified') opt.disabled = true;
    } else {
      const regStatus = r.status === 'confirmed' ? ' [ADMIN CONFIRMED]' : '';
      opt.textContent = `${r.refId} • ${r.sports.join(', ')} • ₹${r.fees.total}${regStatus}`;
    }
    sel.appendChild(opt);
  });

  // Pre-select and auto-fill the newly registered ID and amount
  if (window.lastRegistrationRefId) {
    sel.value = window.lastRegistrationRefId;
    const payAmtInput = document.getElementById('pay-amount');
    if (payAmtInput && window.lastRegistrationTotal) {
      payAmtInput.value = window.lastRegistrationTotal;
    }
    // Clear so we don't pre-fill on subsequent refreshUserData calls
    window.lastRegistrationRefId = null;
    window.lastRegistrationTotal = null;
  }
}

// Show payment verification statuses for all registrations
function showPaymentStatuses(regs, payments) {
  const statusBox = document.getElementById('payment-status-box');
  if(!statusBox) return;
  const paymentsList = payments || JSON.parse(sessionStorage.getItem('quasarPayments') || '[]');
  if(paymentsList.length === 0) {
    statusBox.classList.remove('visible');
    return;
  }

  let html = '';
  paymentsList.forEach(p => {
    const reg = (regs||[]).find(r => r.refId === p.refId);
    const sportsList = reg ? reg.sports.join(', ') : p.refId;
    const escSports = esc(sportsList);
    const escRef = esc(p.refId);
    if(p.status === 'verified') {
      html += `<div style="margin-bottom:.8rem"><span class="status-icon">✔</span><span class="status-text" style="color:#00ff88">${escRef} • VERIFIED by Admin</span><br><span style="font-size:.7rem;color:rgba(255,255,255,.4)">${escSports}</span></div>`;
    } else if(p.status === 'rejected') {
      html += `<div style="margin-bottom:.8rem"><span class="status-icon">❌</span><span class="status-text" style="color:#ff3366">${escRef} • REJECTED</span><br><span style="font-size:.7rem;color:rgba(255,255,255,.4)">${escSports} — Please contact support</span></div>`;
    } else {
      html += `<div style="margin-bottom:.8rem"><span class="status-icon">⏳</span><span class="status-text" style="color:#ffb300">${escRef} • Pending Verification</span><br><span style="font-size:.7rem;color:rgba(255,255,255,.4)">${escSports} — Usually verified within 24-48 hours</span></div>`;
    }
  });

  statusBox.innerHTML = html;
  // Apply correct visual class
  const hasVerified = paymentsList.some(p => p.status === 'verified');
  const allPending = paymentsList.every(p => p.status === 'pending_verification');
  statusBox.classList.remove('pending','verified');
  statusBox.classList.add('visible', hasVerified ? 'verified' : 'pending');
}

// Handle college "Other" selection
function handleCollegeChange(input) {
  const otherInput = document.getElementById('reg-college-other');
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

// PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP
//  PAYMENT SYSTEM
// PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP
let paymentScreenshotData = null;
let paymentScreenshotFile = null;

function handleScreenshot(input) {
  const file = input.files[0];
  if(!file) return;
  if(file.size > 5*1024*1024){toast('Screenshot must be under 5MB','error');return;}
  paymentScreenshotFile = file;

  const reader = new FileReader();
  reader.onload = function(e) {
    paymentScreenshotData = e.target.result;
    document.getElementById('screenshot-preview').src = paymentScreenshotData;
    document.getElementById('screenshot-preview').style.display = 'block';
    document.getElementById('screenshot-text').textContent = file.name;
    document.getElementById('screenshot-upload').classList.add('has-file');
  };
  reader.readAsDataURL(file);
}

async function submitPayment() {
  const refId = document.getElementById('pay-refid').value;
  const amount = document.getElementById('pay-amount').value;
  const utr = document.getElementById('pay-utr').value.trim();
  const mode = document.getElementById('pay-mode').value;
  const paymentDate = document.getElementById('pay-date').value;

  if(!refId){toast('Select your registration','error');return;}
  if(!amount||Number(amount)<=0){toast('Enter valid payment amount','error');return;}
  if(!utr){toast('Enter UTR/Transaction ID','error');return;}
  if(!mode){toast('Select payment mode','error');return;}
  if(!paymentDate){toast('Select payment date','error');return;}
  if(!useSimulation && !paymentScreenshotFile){toast('Payment screenshot is MANDATORY. Please upload.','error');return;}
  if(useSimulation && !paymentScreenshotData){toast('Payment screenshot is MANDATORY. Please upload.','error');return;}

  const btn = document.getElementById('pay-submit-btn');
  btn.textContent='SUBMITTING...'; btn.classList.add('btn-loading');

  let data;
  if (useSimulation) {
    data = await apiCall('/payment/submit','POST',{refId,amount,utr,mode,paymentDate,screenshotData:paymentScreenshotData});
  } else {
    const fd = new FormData();
    fd.append('refId', refId);
    fd.append('amount', amount);
    fd.append('utr', utr);
    fd.append('mode', mode);
    fd.append('paymentDate', paymentDate);
    fd.append('screenshot', paymentScreenshotFile);
    data = await apiCall('/payment/submit','POST',fd);
  }
  btn.textContent='SUBMIT PAYMENT DETAILS'; btn.classList.remove('btn-loading');

  if(!data.success){
    (data.errors||[data.message||'Payment submission failed']).forEach(e=>toast(e,'error',6000));
    return;
  }

  toast(data.message||'Payment submitted!','success',8000);
  // Show status
  const statusBox = document.getElementById('payment-status-box');
  statusBox.classList.add('visible','pending');
  document.getElementById('pay-status-icon').textContent = '⏳';
  document.getElementById('pay-status-text').textContent = `Payment ${data.paymentId} • Pending Verification`;

  // Reset form
  document.getElementById('pay-amount').value='';
  document.getElementById('pay-utr').value='';
  document.getElementById('pay-mode').value='';
  document.getElementById('pay-date').value='';
  paymentScreenshotData = null;
  paymentScreenshotFile = null;
  document.getElementById('screenshot-preview').style.display='none';
  document.getElementById('screenshot-text').textContent='Click to upload payment screenshot';
  document.getElementById('screenshot-upload').classList.remove('has-file');
  document.getElementById('pay-screenshot').value='';
}

// Legacy local simulation extended overrides have been consolidated into public/app-demo.js.

// PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP
//  INIT AUTH STATE ON LOAD
// PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP
updateAuthUI();
if(isLoggedIn()) refreshUserData();

// Auth modal close on overlay click
document.getElementById('auth-modal').addEventListener('click',e=>{if(e.target.id==='auth-modal')closeAuthModal();});

// Override hero CTA buttons
document.querySelectorAll('a[href="#register"]').forEach(a=>{
  a.addEventListener('click',e=>{
    if(!isLoggedIn()){e.preventDefault();openAuthModal('login');}
  });
});

// ═══ FILM GRAIN GENERATOR (optimized: ~12fps, visibility-aware, skipped on mobile) ═══
(function(){
  var c = document.getElementById('film-grain-canvas');
  if (!c) return;

  // Skip on mobile/tablet — grain is hidden via CSS but JS still wastes cycles
  if (window.innerWidth < 768 || 'ontouchstart' in window) return;

  var ctx = c.getContext('2d');
  var W = 256, H = 256;
  c.width = W; c.height = H;
  c.style.width = '100%'; c.style.height = '100%';

  var FRAME_INTERVAL = 1000 / 12; // ~12fps is plenty for grain
  var lastFrame = 0;
  var grainId = null;
  var isVisible = true;
  var isTabActive = true;

  // Pause when canvas scrolls out of view
  var obs = new IntersectionObserver(function(entries) {
    isVisible = entries[0].isIntersecting;
    isVisible && isTabActive ? start() : stop();
  }, { threshold: 0.01 });
  obs.observe(c);

  // Pause when tab is hidden
  document.addEventListener('visibilitychange', function() {
    isTabActive = !document.hidden;
    isVisible && isTabActive ? start() : stop();
  });

  function grain(now) {
    grainId = requestAnimationFrame(grain);
    if (now - lastFrame < FRAME_INTERVAL) return; // Throttle to ~12fps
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
}());

/* Password visibility toggle handler */
function togglePasswordVisibility(inputId, button) {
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
}

/* Forgot password handler & forms toggle */
function forgotPassword() {
  // Hide tabs
  document.querySelector('.auth-tabs').style.display = 'none';
  document.getElementById('auth-modal-title').textContent = 'RESET PASSWORD';
  document.getElementById('auth-modal-desc').textContent = 'Recover your account password';
  
  // Hide login/signup
  document.getElementById('form-login').classList.remove('active');
  document.getElementById('form-signup').classList.remove('active');
  
  // Show forgot form
  document.getElementById('form-forgot').classList.add('active');
  document.getElementById('form-forgot').style.display = 'block';
  
  // Hide reset form (just in case)
  document.getElementById('form-reset').classList.remove('active');
  document.getElementById('form-reset').style.display = 'none';
}

function showLoginForm() {
  document.querySelector('.auth-tabs').style.display = '';
  document.getElementById('auth-modal-title').textContent = 'QUASAR 2026';
  document.getElementById('auth-modal-desc').textContent = 'Login to register for sports events';
  
  document.getElementById('form-forgot').classList.remove('active');
  document.getElementById('form-forgot').style.display = 'none';
  document.getElementById('form-reset').classList.remove('active');
  document.getElementById('form-reset').style.display = 'none';
  
  switchAuthTab('login');
}

async function handleForgotSubmit() {
  const email = document.getElementById('auth-forgot-email').value.trim();
  if (!email) { toast('Please enter your email', 'error'); return; }
  
  const btn = document.getElementById('btn-forgot-send');
  btn.textContent = 'SENDING...'; btn.disabled = true;
  
  const data = await apiCall('/auth/forgot-password', 'POST', { email });
  btn.textContent = 'SEND OTP'; btn.disabled = false;
  
  if (!data.success) {
    toast(data.message || 'Failed to send OTP', 'error');
    return;
  }
  
  toast(data.message, 'success');
  
  // Move to Reset password form
  document.getElementById('form-forgot').classList.remove('active');
  document.getElementById('form-forgot').style.display = 'none';
  
  document.getElementById('form-reset').classList.add('active');
  document.getElementById('form-reset').style.display = 'block';
  
  // Store email globally to use during reset phase
  window.resetPasswordEmail = email;
}

async function handleResetSubmit() {
  const email = window.resetPasswordEmail;
  const otp = document.getElementById('auth-reset-otp').value.trim();
  const password = document.getElementById('auth-reset-pass').value;
  
  if (!otp) { toast('Please enter the OTP code', 'error'); return; }
  if (otp.length !== 6) { toast('OTP must be 6 digits', 'error'); return; }
  if (!password || password.length < 6) { toast('Password must be at least 6 characters', 'error'); return; }
  
  const btn = document.getElementById('btn-reset-save');
  btn.textContent = 'SAVING...'; btn.disabled = true;
  
  const data = await apiCall('/auth/reset-password', 'POST', { email, otp, password });
  btn.textContent = 'SAVE PASSWORD'; btn.disabled = false;
  
  if (!data.success) {
    (data.errors || [data.message || 'Verification failed']).forEach(e => toast(e, 'error'));
    return;
  }
  
  toast(data.message, 'success');
  showLoginForm();
}

/* Focus trapping system for modals */
let activeFocusTrap = null;
let lastFocusedElementBeforeModal = null;

function trapFocusInModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  // Save active element to restore later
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
      if (modalId === 'reg-modal') closeRegModal();
      if (modalId === 'profile-modal') closeProfileModal();
      return;
    }

    if (e.key === 'Tab') {
      focusableElements = Array.from(modal.querySelectorAll(focusableSelector))
        .filter(el => el.offsetParent !== null && !el.disabled && el.getAttribute('tabindex') !== '-1');

      if (focusableElements.length === 0) return;

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (e.shiftKey) { // Shift + Tab
        if (document.activeElement === firstElement) {
          lastElement.focus();
          e.preventDefault();
        }
      } else { // Tab
        if (document.activeElement === lastElement) {
          firstElement.focus();
          e.preventDefault();
        }
      }
    }
  };

  document.addEventListener('keydown', activeFocusTrap);
}

function releaseFocusTrap() {
  if (activeFocusTrap) {
    document.removeEventListener('keydown', activeFocusTrap);
    activeFocusTrap = null;
  }
  if (lastFocusedElementBeforeModal) {
    lastFocusedElementBeforeModal.focus();
    lastFocusedElementBeforeModal = null;
  }
}

// Keyboard support for custom interactive elements (buttons, links, etc. with onclick)
document.addEventListener('DOMContentLoaded', () => {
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

  // Re-run setup on dynamic updates (e.g. auth UI changes or DOM structure adjustments)
  const observer = new MutationObserver(() => {
    setupKeyboardInteractions();
  });
  observer.observe(document.body, { childList: true, subtree: true });
});

/* ── USER PROFILE & REGISTRATION EDIT MODAL LOGIC ── */
function openProfileModal() {
  if(!isLoggedIn()) return;
  const user = getCurrentUser();
  
  document.getElementById('p-email').value = user.email || '';
  document.getElementById('p-provider').value = user.provider || 'email';
  document.getElementById('p-name').value = user.name || '';
  document.getElementById('p-phone').value = user.phone || '';

  // Render registrations tab
  renderUserRegistrations();

  // Reset tab active state
  switchProfileTab('details');

  document.getElementById('profile-modal').classList.add('active');
  trapFocusInModal('profile-modal');
}

function closeProfileModal() {
  document.getElementById('profile-modal').classList.remove('active');
  releaseFocusTrap();
}

function switchProfileTab(tab) {
  // Hide add sports if shown
  document.getElementById('p-content-add-sports').style.display = 'none';

  document.getElementById('p-tab-details').classList.toggle('active', tab === 'details');
  document.getElementById('p-tab-regs').classList.toggle('active', tab === 'registrations');
  
  document.getElementById('p-content-details').style.display = tab === 'details' ? 'block' : 'none';
  document.getElementById('p-content-registrations').style.display = tab === 'registrations' ? 'block' : 'none';
  
  document.getElementById('profile-tab-indicator').style.left = tab === 'details' ? '0' : '50%';
}

function renderUserRegistrations() {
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
    
    // Check if sports can be edited (only if status is pending_payment or payment_rejected)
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

async function saveUserProfile() {
  const name = document.getElementById('p-name').value.trim();
  const phone = document.getElementById('p-phone').value.trim();

  if(!name || !phone) {
    toast('Name and phone number are required', 'error');
    return;
  }

  const btn = document.getElementById('btn-profile-save');
  btn.textContent = 'SAVING...'; btn.disabled = true;

  const data = await apiCall('/user/profile', 'PATCH', { name, phone });
  btn.textContent = 'SAVE DETAILS'; btn.disabled = false;

  if(!data.success) {
    (data.errors || [data.message || 'Failed to update profile']).forEach(e => toast(e, 'error'));
    return;
  }

  // Update session storage
  sessionStorage.setItem('quasarUser', JSON.stringify(data.user));
  updateAuthUI();
  toast('Profile updated successfully!', 'success');
}

const ALLOWED_SPORTS = ["Cricket", "Football", "Volleyball", "Basketball", "Kabaddi", "Badminton", "Athletics", "Table Tennis"];

function openAddSports(refId) {
  const regs = JSON.parse(sessionStorage.getItem('quasarRegs') || '[]');
  const r = regs.find(reg => reg.refId === refId);
  if(!r) return;

  document.getElementById('p-add-sports-refid').value = r.refId;
  document.getElementById('p-add-sports-ref').textContent = `Ref ID: ${r.refId}`;
  
  // Hide details and registrations, show add-sports subview
  document.getElementById('p-content-details').style.display = 'none';
  document.getElementById('p-content-registrations').style.display = 'none';
  document.getElementById('p-content-add-sports').style.display = 'block';

  const container = document.getElementById('p-sports-checkboxes');
  if(container) {
    container.innerHTML = ALLOWED_SPORTS.map(sport => {
      const isRegistered = r.sports.includes(sport);
      return `
        <label style="display:flex;align-items:center;gap:.5rem;font-size:.85rem;color:${isRegistered ? 'rgba(255,255,255,.4)' : '#fff'};cursor:pointer">
          <input type="checkbox" value="${sport}" ${isRegistered ? 'checked disabled' : ''} onchange="updateAddSportsFee('${r.accommodation ? 'yes' : 'no'}')">
          ${sport}
        </label>
      `;
    }).join('');
  }
  updateAddSportsFee(r.accommodation ? 'yes' : 'no');
}

function updateAddSportsFee(accommodation) {
  const checkboxes = document.querySelectorAll('#p-sports-checkboxes input[type="checkbox"]');
  let selectedCount = 0;
  checkboxes.forEach(cb => {
    if(cb.checked) selectedCount++;
  });
  const accomFee = accommodation === 'yes' ? 500 : 0;
  const newTotal = selectedCount * 800 + accomFee;
  document.getElementById('p-add-sports-count').textContent = selectedCount;
  document.getElementById('p-add-sports-fee').textContent = `₹${newTotal.toLocaleString('en-IN')}`;
}

function backToRegsList() {
  document.getElementById('p-content-add-sports').style.display = 'none';
  document.getElementById('p-content-registrations').style.display = 'block';
  renderUserRegistrations();
}

async function saveRegistrationSports() {
  const refId = document.getElementById('p-add-sports-refid').value;
  const checkboxes = document.querySelectorAll('#p-sports-checkboxes input[type="checkbox"]:checked');
  const sports = [...checkboxes].map(cb => cb.value);

  if(sports.length === 0) {
    toast('Please select at least one sport', 'error');
    return;
  }

  const btn = document.getElementById('btn-add-sports-save');
  btn.textContent = 'SAVING...'; btn.disabled = true;

  const data = await apiCall(`/registration/${refId}/edit`, 'PATCH', { sports });
  btn.textContent = 'CONFIRM & SAVE SPORTS'; btn.disabled = false;

  if(!data.success) {
    (data.errors || [data.message || 'Failed to update sports']).forEach(e => toast(e, 'error'));
    return;
  }

  toast('Sports updated successfully!', 'success');
  // Refresh and go back
  await refreshUserData();
  backToRegsList();
}


