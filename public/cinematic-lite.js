/**
 * QUASAR 2026 — ULTRA-OPTIMIZED CINEMATIC EFFECTS
 * Lightweight, fast-loading animations
 */

const CINEMATIC = {
  enabled: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  isLowEnd: (navigator.deviceMemory || 4) <= 4,
};

// Only initialize if animations are enabled
if (!CINEMATIC.enabled) {
  console.log('✓ Reduced motion - animations disabled');
  document.documentElement.classList.add('reduced-motion');
} else {
  initCinematic();
}

function initCinematic() {
  // Fast initialization - no library loading needed
  addScrollProgress();
  add3DTilt();
  addMicroInteractions();
  addVignette();
  
  // Defer heavy animations
  if (!CINEMATIC.isLowEnd) {
    setTimeout(() => addTextAnimations(), 500);
    setTimeout(() => addParallax(), 800);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. SCROLL PROGRESS BAR (Ultra-lightweight)
// ═══════════════════════════════════════════════════════════════════════════

function addScrollProgress() {
  const bar = document.createElement('div');
  bar.style.cssText = `
    position:fixed;top:0;left:0;height:3px;background:linear-gradient(90deg,#ff8c00,#ffb700,#3d9bff);
    z-index:999;width:0;transform-origin:left;will-change:width;
    box-shadow:0 0 10px rgba(255,140,0,0.6)
  `;
  document.body.appendChild(bar);

  let ticking = false;
  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        const scrollPct = (window.scrollY / (document.documentElement.scrollHeight - window.innerHeight)) * 100;
        bar.style.width = scrollPct + '%';
        ticking = false;
      });
      ticking = true;
    }
  }, { passive: true });
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. 3D TILT (Optimized - no heavy RAF loop)
// ═══════════════════════════════════════════════════════════════════════════

function add3DTilt() {
  const elements = document.querySelectorAll('.sport-card, .price-card, .hero-content, .contact-info-block');
  
  elements.forEach(el => {
    el.style.perspective = '1000px';
    el.addEventListener('mousemove', throttle((e) => {
      const rect = el.getBoundingClientRect();
      const x = (e.clientX - rect.left - rect.width / 2) / (rect.width / 2);
      const y = (e.clientY - rect.top - rect.height / 2) / (rect.height / 2);
      
      el.style.transform = `rotateX(${-y * 5}deg) rotateY(${x * 5}deg) scale(1.02)`;
    }, 16));

    el.addEventListener('mouseleave', () => {
      el.style.transition = 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)';
      el.style.transform = 'rotateX(0) rotateY(0) scale(1)';
      setTimeout(() => el.style.transition = '', 400);
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. MICRO-INTERACTIONS (Button effects)
// ═══════════════════════════════════════════════════════════════════════════

function addMicroInteractions() {
  const buttons = document.querySelectorAll('.btn-primary, .btn-outline, .btn-lookup, .btn-submit');

  buttons.forEach(btn => {
    btn.style.cursor = 'pointer';
    btn.style.transition = 'all 0.2s ease';

    btn.addEventListener('mouseenter', () => {
      btn.style.transform = 'translateY(-2px)';
      btn.style.boxShadow = `0 0 25px rgba(255,140,0,0.5)`;
    });

    btn.addEventListener('mouseleave', () => {
      btn.style.transform = 'translateY(0)';
      btn.style.boxShadow = '';
    });

    btn.addEventListener('mousedown', () => {
      btn.style.transform = 'scale(0.98)';
    });

    btn.addEventListener('mouseup', () => {
      btn.style.transform = 'translateY(-2px)';
    });
  });

  // Form inputs glow
  const inputs = document.querySelectorAll('.form-input, .form-select, .form-textarea');
  inputs.forEach(input => {
    input.addEventListener('focus', () => {
      input.style.boxShadow = '0 0 15px rgba(61,155,255,0.4)';
    });
    input.addEventListener('blur', () => {
      input.style.boxShadow = '';
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. VIGNETTE (Fixed opacity)
// ═══════════════════════════════════════════════════════════════════════════

function addVignette() {
  const vig = document.createElement('div');
  vig.style.cssText = `
    position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:997;
    box-shadow:inset 0 0 80px rgba(0,0,0,0.4);opacity:0.5
  `;
  document.body.appendChild(vig);
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. TEXT ANIMATIONS (Scroll-triggered, CSS-based)
// ═══════════════════════════════════════════════════════════════════════════

function addTextAnimations() {
  const titles = document.querySelectorAll('.section-title');
  
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.animation = 'titleBlur 0.8s ease forwards';
      }
    });
  }, { threshold: 0.5 });

  titles.forEach(title => observer.observe(title));

  // Add animation keyframes
  const style = document.createElement('style');
  style.textContent = `
    @keyframes titleBlur {
      from { filter: blur(8px); opacity: 0.3; }
      to { filter: blur(0); opacity: 1; }
    }
    @keyframes cardSlide {
      from { transform: translateY(30px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }
  `;
  document.head.appendChild(style);

  // Stagger cards
  document.querySelectorAll('.sport-card').forEach((card, i) => {
    card.style.animation = `cardSlide 0.6s ease ${i * 0.05}s both`;
  });

  document.querySelectorAll('.price-card').forEach((card, i) => {
    card.style.animation = `cardSlide 0.6s ease ${i * 0.08}s both`;
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// 6. LIGHT PARALLAX (Scroll-based, minimal overhead)
// ═══════════════════════════════════════════════════════════════════════════

function addParallax() {
  const hero = document.getElementById('hero');
  const heroBg = document.querySelector('.hero-bg-img');
  
  if (!hero || !heroBg) return;

  let ticking = false;
  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        const scrollY = window.scrollY;
        const heroHeight = hero.offsetHeight;
        
        if (scrollY < heroHeight) {
          heroBg.style.transform = `translateY(${scrollY * 0.3}px) scale(${1 + (scrollY / heroHeight) * 0.2})`;
        }
        ticking = false;
      });
      ticking = true;
    }
  }, { passive: true });
}

// ═══════════════════════════════════════════════════════════════════════════
// UTILITY: Simple throttle function
// ═══════════════════════════════════════════════════════════════════════════

function throttle(fn, delay) {
  let lastCall = 0;
  return function(...args) {
    const now = Date.now();
    if (now - lastCall >= delay) {
      lastCall = now;
      fn.apply(this, args);
    }
  };
}

console.log('✨ QUASAR Cinematic System loaded (optimized)');
