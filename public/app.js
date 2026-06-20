/*
   QUASAR 2026 — Monolithic Frontend Logic (app.js)
   
   DEPRECATED & MODULARIZED:
   The contents of this file have been split into discrete ES modules under the public/js/ directory:
   - js/config.js (XSS escape, API helpers, toast system)
   - js/auth.js (Login, signup, resets, user profiles)
   - js/registration.js (Forms validation, fee calculator, sports lookup/edit)
   - js/payments.js (Screenshot handling, UTR submitting, payment status)
   - js/contacts.js (Support form submission)
   - js/main.js (Entrypoint, UI events, bindings, film grain, countdown, carousel)

   Loaded via index.html as:
   <script type="module" src="js/main.js"></script>
*/
console.log("QUASAR: Running in modularized mode.");
