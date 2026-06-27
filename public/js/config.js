/* CONFIG & HELPER UTILITIES */

export function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export const isFileProtocol = window.location.protocol === 'file:';
export const forceSimulation = window.QUASAR_CONFIG?.USE_SIMULATION === true;
export const useSimulation = isFileProtocol || forceSimulation;
export const API = useSimulation ? null : '/api/v1';

let simulationPromise = null;
export function loadDemoSimulation() {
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

let loadingCount = 0;
let loadingTimeout = null;
let loadingProgress = 0;
let progressInterval = null;

export function startTopLoading() {
  loadingCount++;
  const bar = document.getElementById('top-loading-bar');
  if (!bar) return;

  bar.classList.add('active');
  bar.style.opacity = '1';

  if (loadingCount === 1) {
    loadingProgress = 10;
    bar.style.width = loadingProgress + '%';

    clearInterval(progressInterval);
    progressInterval = setInterval(() => {
      if (loadingProgress < 85) {
        loadingProgress += Math.random() * 5 + 2;
        bar.style.width = loadingProgress + '%';
      }
    }, 200);
  }
}

export function stopTopLoading() {
  loadingCount = Math.max(0, loadingCount - 1);
  const bar = document.getElementById('top-loading-bar');
  if (!bar) return;

  if (loadingCount === 0) {
    clearInterval(progressInterval);
    loadingProgress = 100;
    bar.style.width = '100%';
    
    clearTimeout(loadingTimeout);
    loadingTimeout = setTimeout(() => {
      bar.style.opacity = '0';
      setTimeout(() => {
        if (loadingCount === 0) {
          bar.style.width = '0%';
        }
      }, 300);
    }, 400);
  }
}

export async function apiCall(endpoint, method='GET', body=null) {
  if (!useSimulation && !navigator.onLine) {
    return { success: false, errors: ['You are currently offline. Please check your internet connection and try again.'] };
  }

  startTopLoading();

  if (useSimulation) {
    if (typeof window.simulateAPI === 'undefined') {
      try {
        await loadDemoSimulation();
      } catch (err) {
        stopTopLoading();
        return { success: false, errors: ['Failed to load local simulation layer.'] };
      }
    }
    // Simulate natural latency
    await new Promise(resolve => setTimeout(resolve, 400));
    const res = window.simulateAPI(endpoint, method, body);
    stopTopLoading();
    return res;
  }

  const opts = { 
    method, 
    headers: {
      'X-Requested-With': 'XMLHttpRequest'
    } 
  };
  const token = sessionStorage.getItem('quasarToken');
  if (token) opts.headers['x-user-token'] = token;
  
  if (window.Clerk && window.Clerk.session) {
    try {
      const clerkToken = await window.Clerk.session.getToken();
      if (clerkToken) {
        opts.headers['Authorization'] = `Bearer ${clerkToken}`;
      }
    } catch (err) {
      console.error('Failed to retrieve Clerk token:', err);
    }
  }
  
  if (body) {
    if (body instanceof FormData) {
      opts.body = body;
    } else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }

  const isIdempotent = method === 'GET' || method === 'PUT' || method === 'PATCH';
  const maxRetries = isIdempotent ? 3 : 1;
  const backoffDelay = 1000;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      if (!navigator.onLine) {
        throw new Error('Offline');
      }
      
      const res = await fetch(API + endpoint, opts);

      // Handle transient server errors (502, 503, 504) for idempotent methods
      if (isIdempotent && res.status >= 502 && res.status <= 504 && attempt < maxRetries) {
        await new Promise(r => setTimeout(r, backoffDelay * attempt));
        continue;
      }

      let result;
      try {
        result = await res.json();
      } catch (parseError) {
        stopTopLoading();
        return { success: false, errors: ['Invalid server response. Please try again.'] };
      }
      stopTopLoading();
      return result;
    } catch(e) {
      if (attempt === maxRetries) {
        stopTopLoading();
        const errorMsg = e.message === 'Offline' || !navigator.onLine
          ? 'Network disconnected. Please check your connection and try again.'
          : 'Server connection failed. Please try again.';
        return { success: false, errors: [errorMsg] };
      }
      // Wait before retrying
      await new Promise(r => setTimeout(r, backoffDelay * attempt));
    }
  }
}

export function toast(msg, type='info', duration=5000) {
  const tc = document.getElementById('toast-container');
  if (!tc) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  el.onclick = () => el.remove();
  tc.appendChild(el);
  setTimeout(() => { el.style.animation='toastOut .3s ease forwards'; setTimeout(()=>el.remove(),300); }, duration);
}

export function getVal(id) { return document.getElementById(id)?.value?.trim() || ''; }
