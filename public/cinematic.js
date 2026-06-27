/*
 * QUASAR 2026 - cinematic motion layer
 * Adds scroll-driven depth, slow-motion hero drift, magnetic hover, tilt,
 * cursor glow, text reveal, particles, and progress feedback without
 * changing the page structure, colors, or layout.
 */

(function () {
  "use strict";

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const hasFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const SELECTORS = {
    tilt: ".sport-card, .price-card, .hero-content",
    magnetic: ".btn-primary, .btn-outline, .btn-submit, .btn-lookup, .nav-cta, button",
    button: ".btn-primary, .btn-outline, .btn-submit, .btn-lookup, .nav-cta, button",
    sections: "section",
    cards: ".sport-card, .price-card",
    titles: ".section-title",
  };

  const state = {
    gsapReady: false,
    lenis: null,
    mouse: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
    glow: { x: window.innerWidth / 2, y: window.innerHeight / 2, intensity: 0.35, hue: "blue" },
    scroll: { y: window.scrollY, lastY: window.scrollY, velocity: 0, blur: 0 },
  };

  document.addEventListener("DOMContentLoaded", start);

  // Expose targeted smooth scroll helper globally
  window.smoothScrollTo = function (target, offset = -80) {
    const el = typeof target === "string" ? (target.startsWith("#") ? document.querySelector(target) : document.getElementById(target)) : target;
    if (!el) return;
    if (state.lenis) {
      state.lenis.scrollTo(el, { offset, duration: 1.6 });
    } else {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  window.lockScroll = function () {
    document.body.classList.add("modal-open");
    if (state.lenis) {
      state.lenis.stop();
    }
  };

  window.unlockScroll = function () {
    const activeModals = document.querySelectorAll(".modal-overlay.active, .auth-overlay.active");
    if (activeModals.length === 0) {
      document.body.classList.remove("modal-open");
      if (state.lenis) {
        state.lenis.start();
      }
    }
  };

  function start() {
    injectCinematicCss();
    createProgressBar();
    createVignette();

    if (prefersReducedMotion) {
      document.documentElement.classList.add("cinematic-reduced-motion");
      return;
    }

    setupPointerTracking();
    setupCursorGlow();
    setupSlowParticles();
    setupMotionVelocityLoop();
    loadMotionLibraries().then(() => {
      state.gsapReady = true;
      initSmoothScroll();
      initScrollProgress();
      initHeroDepth();
      initSceneTransitions();
      initTextReveals();
      initStaggerSequences();
      initTiltAndParallaxCards();
      initMagneticControls();
      initButtonSweeps();
      optimizeAnimatedElements();
      window.ScrollTrigger && window.ScrollTrigger.refresh();
    });
  }

  function loadMotionLibraries() {
    // If already pre-loaded via <script> tags, register plugin immediately
    if (window.gsap && window.ScrollTrigger) {
      window.gsap.registerPlugin(window.ScrollTrigger);
    }

    return loadScriptOnce("gsap-core", "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js")
      .then(() => loadScriptOnce("gsap-scrolltrigger", "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js"))
      .then(() => {
        if (window.gsap && window.ScrollTrigger) {
          window.gsap.registerPlugin(window.ScrollTrigger);
        }
      })
      .then(() => loadScriptOnce("lenis", "https://unpkg.com/lenis@1.1.14/dist/lenis.min.js").catch(() => null))
      .catch((error) => {
        console.warn("Cinematic libraries could not load; using native fallbacks.", error);
      });
  }

  function loadScriptOnce(id, src) {
    if (document.getElementById(id)) return Promise.resolve();
    if (src.includes("gsap") && window.gsap && id === "gsap-core") return Promise.resolve();
    if (id === "gsap-scrolltrigger" && window.ScrollTrigger) return Promise.resolve();
    if (id === "lenis" && window.Lenis) return Promise.resolve();

    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.id = id;
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function injectCinematicCss() {
    const style = document.createElement("style");
    style.id = "quasar-cinematic-css";
    style.textContent = `
      html.lenis, html.lenis body { height: auto; }
      .lenis.lenis-smooth { scroll-behavior: auto !important; }
      .lenis.lenis-smooth [data-lenis-prevent] { overscroll-behavior: contain; }
      #scroll-progress-bar {
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 3px;
        z-index: 1001;
        transform: scaleX(0);
        transform-origin: 0 50%;
        background: linear-gradient(90deg, var(--q-amber), var(--q-gold), var(--q-elec), var(--q-amber));
        background-size: 220% 100%;
        box-shadow: 0 0 18px rgba(255, 140, 0, .55), 0 0 28px rgba(61, 155, 255, .3);
        pointer-events: none;
        will-change: transform;
        animation: quasarProgressShift 3s linear infinite;
      }
      #cursor-glow-canvas {
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 40;
        mix-blend-mode: screen;
        opacity: .86;
      }
      #scroll-vignette {
        position: fixed;
        inset: 0;
        z-index: 39;
        pointer-events: none;
        opacity: .25;
        box-shadow: inset 0 0 120px rgba(0, 0, 0, .52), inset 0 0 280px rgba(0, 0, 0, .28);
        transition: opacity .3s ease;
        will-change: opacity;
      }
      #motion-blur-veil {
        position: fixed;
        inset: 0;
        z-index: 38;
        pointer-events: none;
        opacity: 0;
        backdrop-filter: blur(0px);
        background: linear-gradient(180deg, rgba(61,155,255,.03), rgba(255,140,0,.025));
        will-change: opacity, backdrop-filter;
      }
      #slow-motion-particles {
        position: fixed;
        inset: 0;
        z-index: 6;
        pointer-events: none;
        overflow: hidden;
      }
      .cinematic-particle {
        position: absolute;
        top: -14px;
        border-radius: 999px;
        opacity: 0;
        transform: translate3d(0, 0, 0);
        will-change: transform, opacity;
      }
      .cinematic-tilt {
        transform-style: preserve-3d;
        will-change: transform, box-shadow;
      }
      .cinematic-tilt > * {
        transform: translateZ(18px);
        will-change: transform;
      }
      .cinematic-title-char {
        display: inline-block;
        will-change: transform, opacity, filter;
      }
      .hero-title .cinematic-title-space {
        width: .22em;
      }
      .cinematic-sweep {
        position: relative;
        overflow: hidden;
        isolation: isolate;
      }
      .cinematic-sweep::after {
        content: "";
        position: absolute;
        inset: -40% -70%;
        z-index: -1;
        background: linear-gradient(105deg, transparent 38%, rgba(255,255,255,.32) 50%, transparent 62%);
        transform: translateX(-70%) skewX(-10deg);
        opacity: 0;
        pointer-events: none;
      }
      .cinematic-sweep:hover::after {
        animation: cinematicLightSweep .88s cubic-bezier(.2,.8,.2,1);
      }
      .scene-depth {
        transform-origin: center center;
        will-change: transform, opacity, filter;
      }
      @keyframes cinematicLightSweep {
        0% { opacity: 0; transform: translateX(-70%) skewX(-10deg); }
        18% { opacity: .9; }
        100% { opacity: 0; transform: translateX(70%) skewX(-10deg); }
      }
      @keyframes quasarProgressShift {
        to { background-position: 220% 0; }
      }
      .cinematic-reduced-motion #cursor-glow-canvas,
      .cinematic-reduced-motion #slow-motion-particles,
      .cinematic-reduced-motion #motion-blur-veil {
        display: none;
      }
    `;
    document.head.appendChild(style);
  }

  function createProgressBar() {
    if (document.getElementById("scroll-progress-bar")) return;
    document.body.appendChild(Object.assign(document.createElement("div"), { id: "scroll-progress-bar" }));
  }

  function createVignette() {
    if (!document.getElementById("scroll-vignette")) {
      document.body.appendChild(Object.assign(document.createElement("div"), { id: "scroll-vignette" }));
    }
    if (!document.getElementById("motion-blur-veil")) {
      document.body.appendChild(Object.assign(document.createElement("div"), { id: "motion-blur-veil" }));
    }
  }

  function setupPointerTracking() {
    window.addEventListener("pointermove", (event) => {
      state.mouse.x = event.clientX;
      state.mouse.y = event.clientY;
    }, { passive: true });
  }

  function setupCursorGlow() {
    if (isCoarsePointer) return;

    const canvas = document.createElement("canvas");
    canvas.id = "cursor-glow-canvas";
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d", { alpha: true });

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * ratio);
      canvas.height = Math.floor(window.innerHeight * ratio);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize, { passive: true });

    document.querySelectorAll("a, button, input, select, textarea, .sport-card, .price-card").forEach((el) => {
      el.addEventListener("mouseenter", () => {
        state.glow.intensity = 0.95;
        state.glow.hue = el.classList.contains("btn-primary") || el.classList.contains("btn-submit") ? "orange" : "blue";
      });
      el.addEventListener("mouseleave", () => {
        state.glow.intensity = 0.35;
      });
    });

    const render = () => {
      state.glow.x += (state.mouse.x - state.glow.x) * 0.13;
      state.glow.y += (state.mouse.y - state.glow.y) * 0.13;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const blue = state.glow.hue === "blue" ? 1 : 0.72;
      const orange = state.glow.hue === "orange" ? 1 : 0.62;
      const boost = state.glow.intensity + Math.min(Math.abs(state.scroll.velocity) / 1800, 0.35);

      drawGlow(ctx, state.glow.x, state.glow.y, 260, `rgba(61,155,255,${0.16 * boost * blue})`);
      drawGlow(ctx, state.glow.x - 28, state.glow.y + 18, 170, `rgba(255,140,0,${0.13 * boost * orange})`);
      drawGlow(ctx, state.glow.x, state.glow.y, 38, `rgba(255,255,255,${0.06 * boost})`);

      requestAnimationFrame(render);
    };
    render();
  }

  function drawGlow(ctx, x, y, radius, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.42, color.replace(/[\d.]+\)$/g, "0.035)"));
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function setupSlowParticles() {
    const container = document.createElement("div");
    container.id = "slow-motion-particles";
    document.body.appendChild(container);

    const createParticle = () => {
      if (document.hidden || window.scrollY > window.innerHeight * 1.65) return;
      const particle = document.createElement("span");
      particle.className = "cinematic-particle";
      const size = Math.random() * 3.5 + 1.2;
      const amber = Math.random() > 0.5;
      particle.style.width = `${size}px`;
      particle.style.height = `${size}px`;
      particle.style.left = `${Math.random() * 100}%`;
      particle.style.background = amber ? "rgba(255, 180, 0, .55)" : "rgba(61, 155, 255, .52)";
      particle.style.boxShadow = amber ? "0 0 14px rgba(255, 140, 0, .48)" : "0 0 14px rgba(61, 155, 255, .45)";
      container.appendChild(particle);

      if (window.gsap) {
        window.gsap.fromTo(particle,
          { y: -30, x: (Math.random() - 0.5) * 80, opacity: 0 },
          {
            y: window.innerHeight + 80,
            x: (Math.random() - 0.5) * 180,
            opacity: 0.9,
            duration: 10 + Math.random() * 12,
            ease: "none",
            onComplete: () => particle.remove(),
          }
        );
      } else {
        particle.animate([
          { transform: "translate3d(0,-30px,0)", opacity: 0 },
          { opacity: 0.8, offset: 0.18 },
          { transform: `translate3d(${(Math.random() - 0.5) * 180}px, ${window.innerHeight + 80}px, 0)`, opacity: 0 },
        ], { duration: 12000 + Math.random() * 7000, easing: "linear" }).onfinish = () => particle.remove();
      }
    };

    for (let i = 0; i < 18; i += 1) window.setTimeout(createParticle, i * 160);
    window.setInterval(createParticle, 260);
  }

  function setupMotionVelocityLoop() {
    const veil = document.getElementById("motion-blur-veil");
    const vignette = document.getElementById("scroll-vignette");

    const tick = () => {
      const currentY = window.scrollY;
      state.scroll.velocity = currentY - state.scroll.lastY;
      state.scroll.lastY = currentY;
      state.scroll.y += (currentY - state.scroll.y) * 0.16;
      state.scroll.blur += (Math.min(Math.abs(state.scroll.velocity) / 58, 5) - state.scroll.blur) * 0.16;

      const blurOpacity = Math.min(state.scroll.blur / 8, 0.33);
      if (veil) {
        veil.style.opacity = blurOpacity.toFixed(3);
        veil.style.backdropFilter = `blur(${(state.scroll.blur * 0.75).toFixed(2)}px)`;
      }
      if (vignette) {
        const active = Math.min(Math.abs(state.scroll.velocity) / 520, 0.22);
        vignette.style.opacity = (0.25 + active).toFixed(3);
      }

      requestAnimationFrame(tick);
    };
    tick();
  }

  function initSmoothScroll() {
    if (!window.Lenis) return;
    state.lenis = new window.Lenis({
      duration: 1.45,
      smoothWheel: true,
      syncTouch: false,
      wheelMultiplier: 0.82,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    });

    if (window.ScrollTrigger) {
      state.lenis.on("scroll", window.ScrollTrigger.update);
      window.gsap.ticker.add((time) => state.lenis.raf(time * 1000));
      window.gsap.ticker.lagSmoothing(0);
    } else {
      const raf = (time) => {
        state.lenis.raf(time);
        requestAnimationFrame(raf);
      };
      requestAnimationFrame(raf);
    }

    // Make anchor links work with Lenis smooth scroll
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
      anchor.addEventListener("click", (e) => {
        const targetId = anchor.getAttribute("href");
        if (!targetId || targetId === "#") return;
        const target = document.querySelector(targetId);
        if (target) {
          e.preventDefault();
          state.lenis.scrollTo(target, { offset: -80, duration: 1.6 });
        }
      });
    });


  }

  function initScrollProgress() {
    const bar = document.getElementById("scroll-progress-bar");
    if (!bar) return;
    const update = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / max));
      window.gsap.to(bar, { scaleX: progress, duration: 0.35, ease: "power3.out", overwrite: true });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  function initHeroDepth() {
    const hero = document.getElementById("hero");
    const bg = document.querySelector(".hero-bg-img");
    const overlay = document.querySelector(".hero-overlay");
    const grid = document.querySelector(".hero-grid-bg");
    const scan = document.querySelector(".hero-scanline");
    const content = document.querySelector(".hero-content");
    if (!hero || !window.gsap || !window.ScrollTrigger) return;

    window.gsap.timeline({
      scrollTrigger: {
        trigger: hero,
        start: "top top",
        end: "bottom top",
        scrub: 1.25,
      },
    })
      .to(bg, { scale: 1.22, yPercent: 16, ease: "none" }, 0)
      .to(overlay, { yPercent: 8, opacity: 0.92, ease: "none" }, 0)
      .to(grid, { yPercent: 24, xPercent: -3, opacity: 0.68, ease: "none" }, 0)
      .to(scan, { opacity: 0.5, ease: "none" }, 0)
      .to(content, { y: 135, opacity: 0, ease: "none" }, 0);
  }

  function initSceneTransitions() {
    if (!window.gsap || !window.ScrollTrigger) return;

    document.querySelectorAll(SELECTORS.sections).forEach((section) => {
      section.classList.add("scene-depth");
      window.gsap.fromTo(section,
        { opacity: 0.6, y: 40, filter: "brightness(.85)" },
        {
          opacity: 1,
          y: 0,
          filter: "brightness(1)",
          ease: "none",
          scrollTrigger: {
            trigger: section,
            start: "top 92%",
            end: "top 55%",
            scrub: 1.15,
          },
        }
      );
    });

    document.querySelectorAll(".section-header").forEach((header) => {
      window.gsap.fromTo(header,
        { y: 52, opacity: 0.35, filter: "blur(10px)" },
        {
          y: 0,
          opacity: 1,
          filter: "blur(0px)",
          ease: "none",
          scrollTrigger: {
            trigger: header,
            start: "top 88%",
            end: "top 45%",
            scrub: 0.9,
          },
        }
      );
    });
  }

  function initTextReveals() {
    if (!window.gsap) return;

    const heroTitle = document.querySelector(".hero-title");
    if (heroTitle && !heroTitle.dataset.cinematicSplit) {
      heroTitle.dataset.cinematicSplit = "true";
      splitTextNodes(heroTitle);
      const chars = heroTitle.querySelectorAll(".cinematic-title-char");
      window.gsap.fromTo(chars,
        { opacity: 0, y: 46, scaleY: 1.18, filter: "blur(12px)", textShadow: "0 0 0 rgba(255,255,255,0)" },
        {
          opacity: 1,
          y: 0,
          scaleY: 1,
          filter: "blur(0px)",
          textShadow: "0 0 24px rgba(255,255,255,.32)",
          duration: 1.55,
          stagger: { each: 0.026, from: "center" },
          ease: "expo.out",
        }
      );
      window.gsap.to(chars, {
        x: () => (Math.random() - 0.5) * 3,
        filter: "drop-shadow(0 0 8px rgba(61,155,255,.45))",
        duration: 0.08,
        repeat: 3,
        yoyo: true,
        delay: 1.7,
        stagger: { each: 0.01, from: "random" },
        ease: "steps(1)",
        onComplete: () => window.gsap.set(chars, { x: 0 }),
      });
    }

    document.querySelectorAll(SELECTORS.titles).forEach((title) => {
      window.gsap.fromTo(title,
        { opacity: 0.35, filter: "blur(14px)", letterSpacing: "12px", y: 24 },
        {
          opacity: 1,
          filter: "blur(0px)",
          letterSpacing: "4px",
          y: 0,
          ease: "none",
          scrollTrigger: {
            trigger: title,
            start: "top 88%",
            end: "top 55%",
            scrub: 1,
          },
        }
      );
    });
  }

  function splitTextNodes(root) {
    Array.from(root.childNodes).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const fragment = document.createDocumentFragment();
        node.textContent.split("").forEach((char) => {
          const span = document.createElement("span");
          span.className = char === " " ? "cinematic-title-char cinematic-title-space" : "cinematic-title-char";
          span.innerHTML = char === " " ? "&nbsp;" : escapeHtml(char);
          fragment.appendChild(span);
        });
        node.replaceWith(fragment);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        splitTextNodes(node);
      }
    });
  }

  function escapeHtml(char) {
    return char.replace(/[&<>"']/g, (match) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#039;",
    }[match]));
  }

  function initStaggerSequences() {
    if (!window.gsap || !window.ScrollTrigger) return;

    animateGroup(".sports-grid", ".sport-card", {
      y: 50,
      scale: 0.92,
      stagger: 0.1,
    });
    animateGroup(".pricing-grid", ".price-card", {
      y: 60,
      scale: 0.94,
      stagger: 0.12,
    });
    animateGroup(".schedule-grid", ".schedule-day", {
      y: 30,
      stagger: 0.1,
    });
    animateGroup(".contact-grid", ".contact-info-block, .contact-form-block", {
      y: 40,
      scale: 0.97,
      stagger: 0.12,
    });
  }

  function animateGroup(triggerSelector, childSelector, vars) {
    document.querySelectorAll(triggerSelector).forEach((group) => {
      const children = group.querySelectorAll(childSelector);
      if (!children.length) return;
      window.gsap.fromTo(children,
        {
          opacity: 0,
          x: vars.x || 0,
          y: vars.y || 0,
          scale: vars.scale || 1,
          filter: "blur(3px)",
        },
        {
          opacity: 1,
          x: 0,
          y: 0,
          scale: 1,
          filter: "blur(0px)",
          stagger: vars.stagger,
          ease: "none",
          scrollTrigger: {
            trigger: group,
            start: "top 88%",
            end: "top 40%",
            scrub: 1.1,
          },
        }
      );
    });
  }

  function initTiltAndParallaxCards() {
    if (!hasFinePointer || !window.gsap) return;

    document.querySelectorAll(SELECTORS.tilt).forEach((el) => {
      el.classList.add("cinematic-tilt");
      let hovering = false;
      let targetRx = 0;
      let targetRy = 0;
      let rx = 0;
      let ry = 0;

      el.addEventListener("pointerenter", () => {
        hovering = true;
        state.glow.intensity = 0.95;
      });

      el.addEventListener("pointermove", (event) => {
        const rect = el.getBoundingClientRect();
        const px = (event.clientX - rect.left) / rect.width - 0.5;
        const py = (event.clientY - rect.top) / rect.height - 0.5;
        targetRx = py * -10;
        targetRy = px * 12;
        el.style.setProperty("--mx", `${(px + 0.5) * 100}%`);
        el.style.setProperty("--my", `${(py + 0.5) * 100}%`);
      });

      el.addEventListener("pointerleave", () => {
        hovering = false;
        targetRx = 0;
        targetRy = 0;
        state.glow.intensity = 0.35;
        window.gsap.to(el.children, { x: 0, y: 0, z: 0, duration: 0.75, ease: "elastic.out(1, .65)", overwrite: true });
      });

      const animate = () => {
        rx += (targetRx - rx) * 0.12;
        ry += (targetRy - ry) * 0.12;
        const z = hovering ? 28 : 0;
        window.gsap.set(el, {
          transformPerspective: 1100,
          rotationX: rx,
          rotationY: ry,
          z,
        });
        if (hovering) {
          window.gsap.set(el.children, { x: ry * -0.75, y: rx * 0.75, z: 18 });
        }
        requestAnimationFrame(animate);
      };
      animate();
    });
  }

  function initMagneticControls() {
    if (!hasFinePointer || !window.gsap) return;

    document.querySelectorAll(SELECTORS.magnetic).forEach((el) => {
      el.addEventListener("pointermove", (event) => {
        const rect = el.getBoundingClientRect();
        const dx = event.clientX - (rect.left + rect.width / 2);
        const dy = event.clientY - (rect.top + rect.height / 2);
        const distance = Math.hypot(dx, dy);
        const pull = Math.max(0, 1 - distance / Math.max(rect.width, rect.height) / 1.35);

        window.gsap.to(el, {
          x: dx * 0.22 * pull,
          y: dy * 0.22 * pull,
          scale: 1 + 0.035 * pull,
          duration: 0.48,
          ease: "power3.out",
          overwrite: true,
        });
      });

      el.addEventListener("pointerleave", () => {
        window.gsap.to(el, {
          x: 0,
          y: 0,
          scale: 1,
          duration: 0.8,
          ease: "elastic.out(1, .55)",
          overwrite: true,
        });
      });
    });
  }

  function initButtonSweeps() {
    document.querySelectorAll(SELECTORS.button).forEach((btn) => {
      btn.classList.add("cinematic-sweep");
      if (!window.gsap) return;
      btn.addEventListener("pointerenter", () => {
        window.gsap.to(btn, {
          boxShadow: "0 0 36px rgba(255,140,0,.48), 0 0 46px rgba(61,155,255,.18)",
          duration: 0.32,
          ease: "power2.out",
          overwrite: true,
        });
      });
      btn.addEventListener("pointerleave", () => {
        window.gsap.to(btn, {
          boxShadow: "",
          duration: 0.55,
          ease: "power2.out",
          overwrite: true,
        });
      });
    });
  }

  function optimizeAnimatedElements() {
    document.querySelectorAll([
      ".hero-bg-img",
      ".hero-overlay",
      ".hero-grid-bg",
      ".hero-content",
      ".section-header",
      ".section-title",
      ".sport-card",
      ".price-card",
      ".schedule-day",
      "button",
      "a",
    ].join(",")).forEach((el) => {
      el.style.willChange = "transform, opacity, filter";
      el.style.backfaceVisibility = "hidden";
    });
  }
})();
