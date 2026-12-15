/* =========================================================================
   Key2Nest — Careers page (careers.html)
   Role pre-fill, validation, resume upload, and submission to the CAREERS
   Apps Script (separate from the contact-form pipeline on purpose — see
   careers-apps-script.gs). Unlike the contact forms, this POST reads the
   server's real response: an application must never silently vanish.
   ========================================================================= */
(function () {
  'use strict';

  /* Paste the /exec URL of the deployed careers Apps Script here.
     Until it is set, submissions show the failure message with the
     email fallback instead of pretending to succeed. */
  // Read from <meta name="k2n-careers-endpoint"> in careers.html (single source).
  const CAREERS_ENDPOINT = document.querySelector('meta[name="k2n-careers-endpoint"]')?.content || '';

  /* Health check: GET the web app's doGet(). If it does not answer
     {"ok":true}, tell visitors before they fill in a form — with the email
     route — instead of only after they press Send. Submitting stays possible
     (a slow or flaky check must never lock anyone out). Runs once, lazily. */
  let healthPromise = null;
  const checkEndpoint = () => {
    if (healthPromise) return healthPromise;
    healthPromise = (async () => {
      if (!CAREERS_ENDPOINT) return false;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      try {
        const res = await fetch(CAREERS_ENDPOINT, { method: 'GET', signal: ctrl.signal });
        const out = await res.json();
        return !!(out && out.ok === true);
      } catch (e) {
        return false;
      } finally {
        clearTimeout(timer);
      }
    })().then((ok) => {
      document.querySelectorAll('.careers-endpoint-notice').forEach((n) => { n.hidden = ok; });
      return ok;
    });
    return healthPromise;
  };
  window.K2NCareersHealth = checkEndpoint;
  const interestForm = document.getElementById('careers-interest-form');
  interestForm?.addEventListener('focusin', checkEndpoint, { once: true });


  const TURNSTILE_SITE_KEY = '0x4AAAAAADvDb65eLmlL1DhS';
  const MAX_RESUME_BYTES = 5 * 1024 * 1024;
  const RESUME_EXTS = ['.pdf', '.doc', '.docx'];

  // Same rules as the contact forms in main.js (kept in step by tests/).
  // Names: letters in any script, spaces, hyphens, apostrophes, periods.
  const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]{1,79}$/u;
  const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
  const isValidPhone = (v) => {
    if (!/^[\d\s().+-]+$/.test(v)) return false;
    let d = v.replace(/\D/g, '');
    if (d.length === 11 && d[0] === '1') d = d.slice(1);
    return d.length === 10 && /^[2-9]\d{2}[2-9]\d{6}$/.test(d);
  };

  const form = document.getElementById('careers-form');
  if (!form) return;

  /* ---------- Role "Apply" buttons → open the form inline under that role ----------
     There is no standalone form with a dropdown. Each role card (and the
     general-application link) carries a mount point; clicking Apply relocates
     the single apply panel into that mount, locked to the role, which closes it
     wherever it was before — so only one form is ever open, always under the
     role being applied to, and the role recorded in the sheet + email matches. */
  const applyPanel = document.getElementById('apply-panel');
  const roleInput = document.getElementById('c-role');
  const roleNameEls = ['apply-role-name', 'apply-role-locked'].map((id) => document.getElementById(id));
  let formRevealed = false;

  /* Turnstile can't survive being reparented (moving an iframe reloads it), so
     the widget is removed before each move and re-rendered in the new location. */
  function resetTurnstile() {
    if (tsWidget !== null && window.turnstile) {
      try { window.turnstile.remove(tsWidget); } catch (e) { /* already gone */ }
    }
    tsWidget = null;
    tsToken = '';
  }

  function revealApply(btn) {
    const role = btn.getAttribute('data-role-apply');
    const mount = btn.parentElement.querySelector('.role-apply-mount');
    if (!mount || !applyPanel) return;
    resetTurnstile();
    mount.appendChild(applyPanel); // relocate under this role; any previous mount is left empty
    roleInput.value = role;
    roleInput.setAttribute('value', role); // keep the role through form.reset()
    roleNameEls.forEach((el) => { if (el) el.textContent = role; });
    applyPanel.querySelectorAll('.form-success, .form-failure, .form-duplicate').forEach((b) => { b.hidden = true; });
    applyPanel.hidden = false;
    checkEndpoint();
    formRevealed = true;
    if (window.__k2nTs && window.__k2nTs.ready) window.__k2nTsRender();
    applyPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const first = document.getElementById('c-name');
    if (first) first.focus({ preventScroll: true });
  }

  document.querySelectorAll('[data-role-apply]').forEach((btn) => {
    btn.addEventListener('click', () => revealApply(btn));
  });

  const closeBtn = document.getElementById('apply-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      applyPanel.hidden = true;
      resetTurnstile();
    });
  }

  /* ---------- Turnstile (explicit render, theme-aware) ---------- */
  let tsToken = '';
  let tsWidget = null;
  window.__k2nTsRender = function () {
    if (!formRevealed) return; // don't render Turnstile into the still-hidden form
    const slot = document.getElementById('turnstile-careers');
    if (!slot || tsWidget !== null || !window.turnstile) return;
    tsWidget = window.turnstile.render(slot, {
      sitekey: TURNSTILE_SITE_KEY,
      action: 'careers-application',
      theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
      size: 'flexible',
      'refresh-expired': 'auto',
      callback: (t) => { tsToken = t; setErr('turnstile', ''); },
      'expired-callback': () => { tsToken = ''; },
      'error-callback': () => { tsToken = ''; }
    });
  };
  if (window.__k2nTs && window.__k2nTs.ready) window.__k2nTsRender();

  /* ---------- Inline errors ---------- */
  function setErr(key, msg) {
    const el = form.querySelector('[data-error-for="' + key + '"]');
    if (el) el.textContent = msg;
    const input = { name: 'c-name', email: 'c-email', phone: 'c-phone', location: 'c-location', resume: 'c-resume' }[key];
    if (input) {
      const node = document.getElementById(input);
      if (node) {
        node.classList.toggle('is-invalid', !!msg);
        node.setAttribute('aria-invalid', msg ? 'true' : 'false');
      }
    }
  }

  function resumeError(file) {
    if (!file) return 'Please attach your resume.';
    const dot = file.name.lastIndexOf('.');
    const ext = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
    if (!RESUME_EXTS.includes(ext)) return 'Please attach a PDF or Word document (.pdf, .doc, .docx).';
    if (file.size > MAX_RESUME_BYTES) return 'That file is over 5 MB — please attach a smaller version.';
    return '';
  }

  function validate() {
    let ok = true;
    const name = form.name.value.trim();
    const email = form.email.value.trim();
    const phone = form.phone.value.trim();
    const location = form.location.value.trim();
    const file = form.resume.files[0];

    if (!NAME_RE.test(name)) { setErr('name', 'Please enter your name (letters only).'); ok = false; } else setErr('name', '');
    if (!EMAIL_RE.test(email)) { setErr('email', 'Please enter a valid email address.'); ok = false; } else setErr('email', '');
    if (!isValidPhone(phone)) { setErr('phone', 'Please enter a valid 10-digit US phone number.'); ok = false; } else setErr('phone', '');
    if (location.length < 2) { setErr('location', 'Please tell us your city and state.'); ok = false; } else setErr('location', '');
    const rErr = resumeError(file);
    if (rErr) { setErr('resume', rErr); ok = false; } else setErr('resume', '');
    if (!tsToken && !(window.__k2nTs && window.__k2nTs.failed)) {
      setErr('turnstile', 'Please complete the security check above.'); ok = false;
    } else setErr('turnstile', '');
    return ok;
  }

  ['c-name', 'c-email', 'c-phone', 'c-location'].forEach((id) => {
    const node = document.getElementById(id);
    node.addEventListener('blur', () => {
      const v = node.value.trim();
      if (!v) return;
      if (id === 'c-name' && !NAME_RE.test(v)) setErr('name', 'Please enter your name (letters only).');
      if (id === 'c-email' && !EMAIL_RE.test(v)) setErr('email', 'Please enter a valid email address.');
      if (id === 'c-phone' && !isValidPhone(v)) setErr('phone', 'Please enter a valid 10-digit US phone number.');
    });
    node.addEventListener('input', () => setErr(id.replace('c-', ''), ''));
  });
  document.getElementById('c-resume').addEventListener('change', () => setErr('resume', ''));

  /* ---------- File → base64 ---------- */
  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  }

  /* ---------- Submit ---------- */
  const submitBtn = form.querySelector('.form-submit');
  const successBox = form.querySelector('.form-success');
  const failureBox = form.querySelector('.form-failure');
  const duplicateBox = form.querySelector('.form-duplicate');
  let sending = false;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    successBox.hidden = true;
    failureBox.hidden = true;
    if (duplicateBox) duplicateBox.hidden = true;
    if (!validate()) {
      const firstBad = form.querySelector('.is-invalid');
      if (firstBad) firstBad.focus();
      return;
    }

    sending = true;
    form.classList.add('is-sending');
    submitBtn.disabled = true;

    try {
      if (!CAREERS_ENDPOINT) throw new Error('endpoint-not-configured');
      const file = form.resume.files[0];
      const payload = {
        source: 'Careers page',
        role: form.role.value,
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        phone: form.phone.value.trim(),
        location: form.location.value.trim(),
        nmls: form.nmls.value.trim(),
        message: form.message.value.trim(),
        turnstileToken: tsToken,
        resumeName: file.name,
        resumeType: file.type || 'application/octet-stream',
        resumeData: await fileToBase64(file)
      };

      /* text/plain avoids a CORS preflight, which Apps Script cannot answer;
         the final response still carries CORS headers, so unlike the contact
         forms we can read the real verdict here. */
      // A résumé upload can be slow, but must not spin forever: give up after
      // 90s and show the failure message with the direct email address.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 90000);
      let out;
      try {
        const res = await fetch(CAREERS_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          signal: ctrl.signal
        });
        out = await res.json();
      } finally {
        clearTimeout(timer);
      }
      if (out && out.code === 'duplicate') {
        if (duplicateBox) {
          const roleSpan = duplicateBox.querySelector('.dup-role');
          if (roleSpan) roleSpan.textContent = roleInput.value ? ('the ' + roleInput.value + ' role') : 'this role';
          duplicateBox.hidden = false;
          duplicateBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return; // not a failure — the applicant already applied to this role
      }
      if (!out || out.ok !== true) throw new Error((out && out.error) || 'server-rejected');

      form.reset();
      successBox.hidden = false;
      if (window.gtag) gtag('event', 'submit_application', { role: payload.role });
      successBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      failureBox.hidden = false;
      failureBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } finally {
      sending = false;
      form.classList.remove('is-sending');
      submitBtn.disabled = false;
      tsToken = '';
      if (tsWidget !== null && window.turnstile) window.turnstile.reset(tsWidget);
    }
  });
})();
