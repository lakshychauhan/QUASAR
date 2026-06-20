/* CONTACTS MODULE */

import { getVal, apiCall, toast } from './config.js';

export async function sendContact() {
  const name = getVal('ct-name');
  const email = getVal('ct-email');
  const queryType = document.getElementById('ct-type').value;
  const message = getVal('ct-msg');

  if(!name || !email || !message){toast('Please fill in all required fields','error');return;}

  const btn = document.getElementById('contact-btn');
  if (btn) {
    btn.classList.add('btn-loading');
    btn.innerHTML = 'SENDING... <span class="btn-spinner"></span>';
    btn.disabled = true;
  }

  const data = await apiCall('/contact','POST',{name,email,queryType,message});
  
  if (btn) {
    btn.classList.remove('btn-loading');
    btn.innerHTML = 'SEND MESSAGE ➔';
    btn.disabled = false;
  }

  if(!data.success){(data.errors||['Failed to send']).forEach(e=>toast(e,'error'));return;}

  toast(`  Message sent! Ticket ID: ${data.ticketId}. We'll reply within 24 hours.`,'success',8000);
  
  const ctName = document.getElementById('ct-name');
  const ctEmail = document.getElementById('ct-email');
  const ctType = document.getElementById('ct-type');
  const ctMsg = document.getElementById('ct-msg');
  if (ctName) ctName.value = '';
  if (ctEmail) ctEmail.value = '';
  if (ctType) ctType.value = '';
  if (ctMsg) ctMsg.value = '';
}
