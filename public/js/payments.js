/* PAYMENT MODULE */

import { esc, apiCall, toast, useSimulation } from './config.js';

let paymentScreenshotData = null;
let paymentScreenshotFile = null;

export function handleScreenshot(input) {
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

export async function submitPayment() {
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
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'SUBMITTING... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }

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
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'SUBMIT PAYMENT DETAILS';
    btn.disabled = false;
  }

  if(!data.success){
    (data.errors||[data.message||'Payment submission failed']).forEach(e=>toast(e,'error',6000));
    return;
  }

  toast(data.message||'Payment submitted!','success',8000);
  
  // Show status
  const statusBox = document.getElementById('payment-status-box');
  if(statusBox) {
    statusBox.classList.add('visible','pending');
    const statusIcon = document.getElementById('pay-status-icon');
    const statusTxt = document.getElementById('pay-status-text');
    if (statusIcon) statusIcon.textContent = '⏳';
    if (statusTxt) statusTxt.textContent = `Payment ${data.paymentId} • Pending Verification`;
  }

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

export function checkPaymentVisibility() {
  const paymentSection = document.getElementById('payment');
  const payNavLink = document.getElementById('nav-pay-link');
  if(!paymentSection) return;
  const regs = JSON.parse(sessionStorage.getItem('quasarRegs') || '[]');
  const token = sessionStorage.getItem('quasarToken');
  if(token && regs.length > 0) {
    paymentSection.classList.add('visible');
    if(payNavLink) payNavLink.classList.add('visible');
  } else {
    paymentSection.classList.remove('visible');
    if(payNavLink) payNavLink.classList.remove('visible');
  }
}

export function populatePaymentRefIds(regs, payments) {
  const sel = document.getElementById('pay-refid');
  if(!sel) return;
  sel.innerHTML = '<option value="">Select your registration</option>';
  const paymentsList = payments || JSON.parse(sessionStorage.getItem('quasarPayments') || '[]');
  (regs||[]).forEach(r => {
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

  if (window.lastRegistrationRefId) {
    sel.value = window.lastRegistrationRefId;
    const payAmtInput = document.getElementById('pay-amount');
    if (payAmtInput && window.lastRegistrationTotal) {
      payAmtInput.value = window.lastRegistrationTotal;
    }
    window.lastRegistrationRefId = null;
    window.lastRegistrationTotal = null;
  }
}

export function showPaymentStatuses(regs, payments) {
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
  const hasVerified = paymentsList.some(p => p.status === 'verified');
  statusBox.classList.remove('pending','verified');
  statusBox.classList.add('visible', hasVerified ? 'verified' : 'pending');
}
