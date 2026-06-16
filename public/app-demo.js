/* ═══════════════════════════════════════════════════════════
   QUASAR 2026 — Local API Simulation Layer (Demo Mode)
   ═══════════════════════════════════════════════════════════ */

const _store = { registrations: [], contacts: [], users: [], payments: [] };

function simulateAPI(endpoint, method, body) {
  return new Promise(resolve => setTimeout(() => {
    // REGISTER
    if (endpoint === '/register' && method === 'POST') {
      const { name, collegeId, college, year, email, phone, sports, accommodation } = body;
      const errors = [];
      if (!name?.trim()) errors.push('Full name is required');
      if (!collegeId?.trim()) errors.push('College ID is required');
      if (!college?.trim()) errors.push('College name is required');
      if (!year) errors.push('Year of study is required');
      if (!email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) errors.push('Valid email is required');
      if (!phone || phone.trim().length < 7) errors.push('Valid phone number is required');
      if (!sports?.length) errors.push('Select at least one sport');
      if (errors.length) return resolve({ success: false, errors });

      const dup = _store.registrations.find(r => r.email === email.toLowerCase());
      if (dup) return resolve({ success: false, errors: [`Already registered! Ref ID: ${dup.refId}`] });

      const refId = 'QSR-' + Math.random().toString(36).toUpperCase().substr(2,8);
      const sportFee = sports.length * 800;
      const accomFee = accommodation === 'yes' ? 500 : 0;
      const total = sportFee + accomFee;
      
      const reg = { refId, name:name.trim(), collegeId:collegeId.trim(), college:college.trim(), year, email:email.toLowerCase(), phone:phone.trim(), sports, accommodation:accommodation==='yes', fees:{sportFee,accomFee,total}, status:'pending_payment', registeredAt: new Date().toISOString() };
      _store.registrations.push(reg);
      resolve({ success:true, refId, name:reg.name, sports, fees:{sportFee,accomFee,total} });
    }
    // LOOKUP
    else if (endpoint.startsWith('/registration/') && method === 'GET') {
      const refId = endpoint.split('/').pop().toUpperCase();
      const reg = _store.registrations.find(r => r.refId === refId);
      if (!reg) return resolve({ success:false, message:'Registration not found. Check your Ref ID.' });
      resolve({ success:true, registration: reg });
    }
    // CONTACT
    else if (endpoint === '/contact' && method === 'POST') {
      const { name, email, message } = body;
      const errors = [];
      if (!name?.trim()) errors.push('Name is required');
      if (!email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) errors.push('Valid email is required');
      if (!message?.trim()) errors.push('Message cannot be empty');
      if (errors.length) return resolve({ success:false, errors });
      
      const ticketId = 'TKT-' + Math.random().toString(36).toUpperCase().substr(2,6);
      _store.contacts.push({ ticketId, ...body, status:'open', submittedAt: new Date().toISOString() });
      resolve({ success:true, ticketId, message:`Message received! Ticket ID: ${ticketId}. We'll reply within 24 hours.` });
    }
    // AUTH SIGNUP
    else if (endpoint==='/auth/signup' && method==='POST') {
      const {name,email,phone,password} = body;
      const errors=[];
      if(!name?.trim()) errors.push('Full name is required');
      if(!email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) errors.push('Valid email is required');
      if(!password||password.length<6) errors.push('Password must be at least 6 characters');
      if(errors.length) return resolve({success:false,errors});
      const existing = _store.users.find(u=>u.email===email.toLowerCase());
      if(existing) return resolve({success:false,errors:['Email already registered. Please login.']});
      const token = 'demo_'+btoa(email+Date.now());
      const user = {id:'U'+Date.now(),name:name.trim(),email:email.toLowerCase(),phone:phone||'',password,token,provider:'email'};
      _store.users.push(user);
      resolve({success:true,token,user:{id:user.id,name:user.name,email:user.email,phone:user.phone,provider:'email'}});
    }
    // AUTH LOGIN
    else if (endpoint==='/auth/login' && method==='POST') {
      const {email,password} = body;
      const user = _store.users.find(u=>u.email===email?.toLowerCase());
      if(!user) return resolve({success:false,message:'Invalid email or password'});
      
      if(user.password === null && user.provider === 'google') {
        user.resetToken = '123456';
        user.resetTokenExpires = Date.now() + 15 * 60 * 1000;
        return resolve({
          success: false,
          code: 'PASSWORD_NOT_SET',
          message: 'This account was registered via Google. An OTP (123456) has been sent to your email to set a login password.'
        });
      }
      
      if(user.password !== password) return resolve({success:false,message:'Invalid email or password'});
      
      user.token = 'demo_'+btoa(email+Date.now());
      resolve({success:true,token:user.token,user:{id:user.id,name:user.name,email:user.email,phone:user.phone,provider:user.provider}});
    }
    // AUTH GOOGLE
    else if (endpoint==='/auth/google' && method==='POST') {
      const {name,email} = body;
      let user = _store.users.find(u=>u.email===email?.toLowerCase());
      const token = 'demo_'+btoa(email+Date.now());
      if(user){user.token=token;}
      else{user={id:'U'+Date.now(),name,email:email.toLowerCase(),phone:'',password:null,token,provider:'google'};_store.users.push(user);}
      resolve({success:true,token,user:{id:user.id,name:user.name,email:user.email,phone:user.phone,provider:'google'}});
    }
    // AUTH ME
    else if (endpoint==='/auth/me' && method==='GET') {
      const token = sessionStorage.getItem('quasarToken');
      const user = _store.users.find(u=>u.token===token);
      if(!user) return resolve({success:false,message:'Not authenticated'});
      const regs = _store.registrations.filter(r=>r.email===user.email);
      const payments = _store.payments.filter(p=>regs.some(r=>r.refId===p.refId));
      resolve({success:true,user:{id:user.id,name:user.name,email:user.email,phone:user.phone},registrations:regs.map(r=>({refId:r.refId,sports:r.sports,fees:r.fees,status:r.status})),payments});
    }
    // PAYMENT SUBMIT
    else if (endpoint==='/payment/submit' && method==='POST') {
      const {refId,utr,amount,mode,paymentDate,screenshotData} = body;
      const errors=[];
      if(!refId) errors.push('Ref ID required');
      if(!utr) errors.push('UTR required');
      if(!amount) errors.push('Amount required');
      if(!mode) errors.push('Mode required');
      if(!screenshotData) errors.push('Screenshot is mandatory');
      if(errors.length) return resolve({success:false,errors});
      const existing = _store.payments.find(p=>p.refId===refId.toUpperCase());
      if(existing) return resolve({success:false,message:'Payment already submitted for this registration'});
      const paymentId = 'PAY-'+Math.random().toString(36).toUpperCase().substr(2,8);
      _store.payments.push({paymentId,refId:refId.toUpperCase(),utr,amount:Number(amount),mode,paymentDate,status:'pending_verification'});
      const reg = _store.registrations.find(r=>r.refId===refId.toUpperCase());
      if(reg) reg.status='payment_submitted';
      resolve({success:true,paymentId,status:'pending_verification',message:'Payment details submitted! Verification in 24-48 hours.'});
    }
    // FORGOT PASSWORD
    else if (endpoint==='/auth/forgot-password' && method==='POST') {
      const {email} = body;
      const user = _store.users.find(u=>u.email===email?.toLowerCase());
      if(!user) return resolve({success:true,message:'If the email exists, an OTP verification code has been sent.'});
      user.resetToken = '123456';
      user.resetTokenExpires = Date.now() + 15 * 60 * 1000;
      resolve({success:true,message:'An OTP verification code (123456) has been sent to your email.'});
    }
    // RESET PASSWORD
    else if (endpoint==='/auth/reset-password' && method==='POST') {
      const {email,otp,password} = body;
      const user = _store.users.find(u=>u.email===email?.toLowerCase());
      if(!user) return resolve({success:false,errors:['User not found']});
      if(!user.resetToken || user.resetToken !== otp || Date.now() > user.resetTokenExpires) {
        return resolve({success:false,errors:['Invalid or expired verification code']});
      }
      user.password = password;
      user.resetToken = null;
      user.resetTokenExpires = null;
      resolve({success:true,message:'Password updated successfully! You can now log in.'});
    }
    // REGISTRATION EDIT
    else if (endpoint.startsWith('/registration/') && endpoint.endsWith('/edit') && method==='PATCH') {
      const parts = endpoint.split('/');
      const refId = parts[2].toUpperCase();
      const { sports } = body;
      const reg = _store.registrations.find(r=>r.refId===refId);
      if(!reg) return resolve({success:false,message:'Registration not found'});
      reg.sports = sports;
      const sportFee = sports.length * 800;
      const accomFee = reg.fees.accomFee;
      reg.fees.sportFee = sportFee;
      reg.fees.total = sportFee + accomFee;
      resolve({success:true,registration:reg,message:'Sports updated successfully!'});
    }
    else resolve({ success:false, message:'Unknown endpoint' });
  }, 800));
}

window.simulateAPI = simulateAPI;
