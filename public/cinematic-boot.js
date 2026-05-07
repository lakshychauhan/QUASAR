/*
 * QUASAR 2026 — Boot Sequence Engine
 * Renders a cinematic terminal boot overlay on page load,
 * then dissolves into the main site with a flash transition.
 */
(function () {
  'use strict';

  const LINES = [
    { t: '  ██████╗ ██╗   ██╗ █████╗ ███████╗ █████╗ ██████╗  ', cls: 'asc' },
    { t: '  ██╔═══██╗██║   ██║██╔══██╗██╔════╝██╔══██╗██╔══██╗ ', cls: 'asc' },
    { t: '  ██║   ██║██║   ██║███████║███████╗███████║██████╔╝ ', cls: 'asc' },
    { t: '  ██║▄▄ ██║██║   ██║██╔══██║╚════██║██╔══██║██╔══██╗ ', cls: 'asc' },
    { t: '  ╚██████╔╝╚██████╔╝██║  ██║███████║██║  ██║██║  ██║ ', cls: 'asc' },
    { t: '   ╚══▀▀═╝  ╚═════╝ ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝', cls: 'asc' },
    { t: '', cls: '' },
    { t: '  BKBIET PILANI  •  ANNUAL SPORTS EXTRAVAGANZA  •  2026', cls: 'sub' },
    { t: '', cls: '' },
    { t: '──────────────────────────────────────────────────────', cls: 'dim' },
    { t: '> QUASAR ENGINE v2.0 INITIALIZING...', cls: 'cmd' },
    { t: '  [  OK  ]  Sports event database — 12 events indexed', cls: 'ok' },
    { t: '  [  OK  ]  Registration portal online', cls: 'ok' },
    { t: '  [  OK  ]  Countdown synchronized — Oct 4-7 2026', cls: 'ok' },
    { t: '  [  OK  ]  Cinematic render engine deployed', cls: 'ok' },
    { t: '──────────────────────────────────────────────────────', cls: 'dim' },
    { t: '', cls: '' },
    { t: '  LOADING  [████████████████████████████████]  100%', cls: 'bar' },
    { t: '', cls: '' },
    { t: '  ◈  SYSTEM READY. WELCOME TO QUASAR 2026.  ◈', cls: 'ready' },
  ];

  const LINE_SPEED  = 10;  // ms per character
  const LINE_GAP    = 30;  // ms between lines

  const callbacks = [];
  window.QuasarBoot = { onComplete: function (cb) { callbacks.push(cb); } };

  // ── CSS ──────────────────────────────────────────────────
  const css = `
    #qb-overlay {
      position: fixed; inset: 0; z-index: 9999;
      background: #02020a;
      display: flex; align-items: center; justify-content: center;
      overflow: hidden;
      transition: opacity 0.7s ease, filter 0.7s ease;
    }
    #qb-overlay.dissolve { opacity: 0; filter: brightness(4) blur(10px); pointer-events: none; }
    #qb-scan {
      position: absolute; inset: 0; pointer-events: none;
      background: repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(61,200,255,.025) 2px, rgba(61,200,255,.025) 4px);
    }
    #qb-box {
      font-family: 'Space Mono', 'Courier New', monospace;
      font-size: clamp(8px, 1.25vw, 12px);
      line-height: 1.75;
      color: #3dc8ff;
      max-width: 700px; width: 92%;
      padding: 2rem 2.2rem;
      border: 1px solid rgba(61,200,255,.18);
      background: rgba(2,2,10,.85);
      box-shadow: 0 0 80px rgba(61,200,255,.1), inset 0 0 40px rgba(0,0,0,.7);
      position: relative; z-index: 1;
      white-space: pre;
    }
    #qb-lines .asc   { color: #ffb300; text-shadow: 0 0 18px rgba(255,180,0,.5); }
    #qb-lines .sub   { color: rgba(255,180,0,.7); letter-spacing: 2px; }
    #qb-lines .cmd   { color: #3dc8ff; }
    #qb-lines .ok    { color: #00ff88; }
    #qb-lines .bar   { color: #00ff88; text-shadow: 0 0 12px rgba(0,255,136,.4); }
    #qb-lines .dim   { color: rgba(61,200,255,.3); }
    #qb-lines .ready { color: #fff; letter-spacing: 3px; text-shadow: 0 0 25px rgba(255,255,255,.4); }
    #qb-cursor {
      display: inline-block; width: 8px; height: 1.1em;
      background: #3dc8ff; vertical-align: text-bottom;
      animation: qbBlink .65s step-end infinite;
      box-shadow: 0 0 8px #3dc8ff;
    }
    @keyframes qbBlink { 50% { opacity: 0; } }
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  // ── HTML ─────────────────────────────────────────────────
  const overlay = document.createElement('div');
  overlay.id = 'qb-overlay';
  overlay.innerHTML = '<div id="qb-scan"></div><div id="qb-box"><div id="qb-lines"></div><span id="qb-cursor"></span></div>';

  // ── TYPEWRITER ───────────────────────────────────────────
  function typewriterLine(container, line) {
    return new Promise(resolve => {
      const div = document.createElement('div');
      if (line.cls) div.className = line.cls;
      container.appendChild(div);
      if (!line.t) { resolve(); return; }

      let i = 0;
      // Non-decorative lines typed char by char; ASCII art appears instantly
      if (line.cls === 'asc' || line.cls === 'dim' || line.cls === 'bar') {
        div.textContent = line.t;
        resolve();
      } else {
        const id = setInterval(() => {
          div.textContent += line.t[i++];
          if (i >= line.t.length) { clearInterval(id); resolve(); }
        }, LINE_SPEED);
      }
    });
  }

  async function run() {
    const linesEl = document.getElementById('qb-lines');
    for (const line of LINES) {
      await typewriterLine(linesEl, line);
      await new Promise(r => setTimeout(r, LINE_GAP));
    }
    await new Promise(r => setTimeout(r, 500));

    // Flash dissolve
    overlay.classList.add('dissolve');
    await new Promise(r => setTimeout(r, 750));
    overlay.remove();
    styleEl.remove();
    document.body.style.overflow = '';

    callbacks.forEach(cb => { try { cb(); } catch (_) {} });
  }

  // ── INIT ─────────────────────────────────────────────────
  function init() {
    document.body.style.overflow = 'hidden';
    document.body.appendChild(overlay);
    setTimeout(run, 200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}());
