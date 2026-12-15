/* =========================================================================
   Key2Nest V3 — Interactions, animations, calculators, donut, forms
   ========================================================================= */

(() => {
  'use strict';

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = window.matchMedia('(max-width: 767px)').matches;
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const saveData = !!(conn && (conn.saveData || /(2g|slow-2g)/.test(conn.effectiveType || '')));

  const SHEETS_ENDPOINT = 'https://script.google.com/macros/s/AKfycbysqolgKHBm0Vh70-s-kx7_zVsa1__9DXfuGLwpjX4RJdW56RMZfHvJE2W7rLnQ_Oma/exec';

  /* Scroll-reveal content is hidden by CSS only under html.k2n-js, a class the
     inline bootstrap in <head> adds and then removes again after 4s unless this
     script has started. So with JS disabled, or this file blocked or failed,
     every [data-reveal] block is visible. If this script arrives after that
     failsafe has already shown the page (slow network), keep it shown instead
     of hiding it again just to animate it. */
  const lateStart = window.__k2nRevealGuard !== undefined && !document.documentElement.classList.contains('k2n-js');
  clearTimeout(window.__k2nRevealGuard);

  const yearEl = document.getElementById('footer-year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ------------------- Theme system: system-auto default + manual override -------------------
     First visit follows the OS (prefers-color-scheme) and keeps following it live.
     Clicking the toggle stores a manual choice, which wins from then on. */
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const setTheme = (t, persist) => {
    const changed = document.documentElement.dataset.theme !== t;
    document.documentElement.dataset.theme = t;
    if (persist) { try { localStorage.setItem('k2n-theme', t); } catch (e) { /* private mode */ } }
    if (themeMeta) themeMeta.setAttribute('content', t === 'light' ? '#F4EFE3' : '#0B1A2E');
    if (changed && window.__k2nReskinTs) window.__k2nReskinTs(); // Turnstile widgets re-render to match
  };
  setTheme(document.documentElement.dataset.theme || 'dark', false); // sync meta with bootstrapped theme — never persists
  document.querySelector('.theme-toggle')?.addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true);
  });
  // Follow live OS changes only while the visitor has made no manual choice
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', (e) => {
    let stored = null;
    try { stored = localStorage.getItem('k2n-theme'); } catch (err) { /* private mode */ }
    if (!stored) setTheme(e.matches ? 'light' : 'dark', false);
  });

  /* ------------------- Shared field validation ------------------- */
  // Names: letters (incl. accents), spaces, hyphens, apostrophes, periods — no digits
  // Names: letters in any script (incl. accents and combining marks), spaces,
  // hyphens, apostrophes, periods — no digits.
  const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]+$/u;
  // No empty labels ("a@b..com") and a real top-level domain.
  const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
  // US numbers: only digits and phone punctuation, 10 digits (or 11 with a
  // leading 1), and a dialable area code and exchange (neither starts 0 or 1).
  const isValidPhone = (v) => {
    if (!/^[\d\s().+-]+$/.test(v)) return false;
    let d = v.replace(/\D/g, '');
    if (d.length === 11 && d[0] === '1') d = d.slice(1);
    return d.length === 10 && /^[2-9]\d{2}[2-9]\d{6}$/.test(d);
  };
  window.K2NValidate = { NAME_RE, EMAIL_RE, isValidPhone };

  // fetch() has no timeout of its own — without one a stalled request leaves the
  // button spinning forever. Abort after 25s so the visitor gets the failure
  // message and the phone number.
  const postJSON = async (url, payload, ms = 25000) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      /* text/plain avoids a CORS preflight (Apps Script can't answer OPTIONS);
         the real POST still returns CORS headers, so we read the JSON verdict
         and show the truth instead of pretending every submit succeeded. */
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  };

  /* ------------------- Program card → contact form pre-fill ------------------- */
  document.querySelectorAll('[data-program-cta]').forEach((link) => {
    link.addEventListener('click', () => {
      const card = link.closest('.program-card');
      const title = card?.querySelector('.program-title')?.textContent.trim();
      const select = document.getElementById('f-loan');
      if (!title || !select) return;
      const t = title.toLowerCase();
      const match = Array.from(select.options).find((o) => o.value.toLowerCase() === t)
        || Array.from(select.options).find((o) => o.value.toLowerCase().includes(t) || t.includes(o.value.toLowerCase()));
      if (match) {
        select.value = match.value;
        // Brief visual pulse so user sees the pre-fill happen. Colour comes from
        // the --prefill-pulse token (Rev10 rule: no literal hexes in components);
        // kept inline so it still wins over the theme's field background.
        select.style.transition = 'background-color 600ms ease';
        select.style.backgroundColor = 'var(--prefill-pulse)';
        setTimeout(() => { select.style.backgroundColor = ''; }, 1400);
      }
    });
  });

  /* ------------------- Mobile nav ------------------- */
  const navToggle = document.querySelector('.nav-toggle');
  const mobileNav = document.getElementById('mobile-nav');
  const setMobileNav = (open) => {
    if (!navToggle || !mobileNav) return;
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    mobileNav.hidden = !open;
  };
  navToggle?.addEventListener('click', () => setMobileNav(navToggle.getAttribute('aria-expanded') !== 'true'));
  mobileNav?.querySelectorAll('a').forEach((a) => {
    a.addEventListener('click', () => setMobileNav(false));
  });
  // Escape closes the menu and hands focus back to the button that opened it.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !mobileNav || mobileNav.hidden) return;
    setMobileNav(false);
    navToggle.focus();
  });
  // Tap or click outside the header closes it.
  document.addEventListener('click', (e) => {
    if (!mobileNav || mobileNav.hidden) return;
    if (!e.target.closest('#site-nav')) setMobileNav(false);
  });

  /* ------------------- Nav dropdowns (How it works, Company) -------------------
     Desktop mouse: hover-open with a small close delay so cursor can travel
     from the trigger into the panel without it vanishing. Click on the
     trigger still navigates to /team (the parent is a real link).
     Keyboard: Enter on the trigger follows the link; Down Arrow opens the
     panel and moves focus to the first item (so keyboard users have a
     non-hover way in); Escape closes and restores focus to the trigger.
     aria-expanded on the trigger stays in sync for assistive tech. */
  document.querySelectorAll('.nav-item-dropdown').forEach((item) => {
    const trigger = item.querySelector('[data-dropdown-trigger]');
    const panel = item.querySelector('[data-dropdown-panel]');
    if (!trigger || !panel) return;
    const items = Array.from(panel.querySelectorAll('a'));
    let closeTimer = null;

    const open = () => {
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      item.dataset.open = 'true';
      trigger.setAttribute('aria-expanded', 'true');
    };
    const close = () => {
      item.dataset.open = 'false';
      trigger.setAttribute('aria-expanded', 'false');
    };
    const closeSoon = () => {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(close, 160); // forgiving window for cursor travel
    };

    // Mouse (desktop) — these events don't fire on touch
    item.addEventListener('mouseenter', open);
    item.addEventListener('mouseleave', closeSoon);

    // Keyboard — Down Arrow on the trigger opens the panel + focuses first item.
    // Enter is NOT hijacked — the trigger is a real <a>, so Enter navigates to /team.
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        open();
        items[0]?.focus();
      }
    });

    // Arrow keys within the panel cycle through items
    items.forEach((link, i) => {
      link.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      });
    });

    // Tab reaches the panel too: it opens while focus is anywhere in the item
    // and closes when focus moves on, so the links are never hover-only.
    let escaping = false;
    item.addEventListener('focusin', () => { if (!escaping) open(); });
    item.addEventListener('focusout', (e) => {
      if (!item.contains(e.relatedTarget)) close();
    });

    // Escape closes — whether the panel was opened by keyboard or by hover —
    // and returns focus to the trigger if focus was inside the panel.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || item.dataset.open !== 'true') return;
      const hadFocus = item.contains(document.activeElement);
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      close();
      if (hadFocus) {
        e.preventDefault();
        escaping = true;
        trigger.focus();
        escaping = false;
      }
    });

    // Click-outside closes
    document.addEventListener('click', (e) => {
      if (!item.contains(e.target) && item.dataset.open === 'true') close();
    });
  });

  /* ------------------- Mobile Team submenu (tap-expand) -------------------
     The parent 'Team' is a <button>, not an <a>, so it does NOT trigger the
     mobile-nav auto-close above (which only runs on <a> clicks). It just
     toggles the submenu panel. The actual <a> children still auto-close
     the mobile nav on tap. */
  document.querySelectorAll('[data-mobile-dropdown-trigger]').forEach((btn) => {
    const panel = document.getElementById(btn.getAttribute('aria-controls'));
    if (!panel) return;
    btn.addEventListener('click', () => {
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!expanded));
      panel.hidden = expanded;
    });
  });

  /* ------------------- Nav scroll state ------------------- */
  const nav = document.getElementById('site-nav');
  const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 24);
  if (nav) {
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ------------------- Deep links (/#faq, /#contact …) -------------------
     Two things used to pull a hash navigation off target: ScrollTrigger.refresh()
     resets and restores the scroll position, which the CSS smooth-scroll turned
     into a visible animation that could be interrupted part-way; and content
     above the target (lazy images, web fonts, the licensed-states map) changes
     height after the browser has already jumped. So smooth scrolling is
     suspended during every refresh, and until the page has settled or the
     visitor scrolls, the hash target is re-aligned without animation. */
  const rootEl = document.documentElement;
  const hashTarget = () => {
    let id = '';
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch (e) { /* malformed escape */ }
    return id ? document.getElementById(id) : null;
  };
  const navEntry = performance.getEntriesByType?.('navigation')[0];
  // On reload / back-forward the browser restores the visitor's own position — leave it alone.
  let settling = !!hashTarget() && (!navEntry || navEntry.type === 'navigate');
  const alignHash = () => {
    if (!settling) return;
    const target = hashTarget();
    if (!target) return;
    const prev = rootEl.style.scrollBehavior;
    rootEl.style.scrollBehavior = 'auto';
    target.scrollIntoView({ block: 'start' });
    rootEl.style.scrollBehavior = prev;
  };
  if (settling) {
    const stop = () => { settling = false; };
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((type) => {
      window.addEventListener(type, stop, { once: true, passive: true });
    });
    alignHash();
    window.addEventListener('load', () => {
      alignHash();
      [150, 500, 1200, 2500].forEach((ms) => setTimeout(alignHash, ms));
      setTimeout(stop, 2600);
    });
    document.fonts?.ready?.then(alignHash);
  }
  window.addEventListener('hashchange', () => { settling = false; });

  /* ------------------- Hero video ------------------- */
  const video = document.getElementById('hero-video');
  if (video && !reduced && !isMobile && !saveData) {
    // The 6 MB video starts downloading only after the page has loaded, so it
    // never competes with fonts, scripts and the still hero image (which
    // stays visible underneath until the video can play).
    const startVideo = () => {
      const source = document.createElement('source');
      source.src = 'assets/home_hero.mp4';
      source.type = 'video/mp4';
      video.appendChild(source);
      video.load();
      video.addEventListener('canplay', () => {
        video.play().then(() => video.classList.add('is-ready')).catch(() => {});
      }, { once: true });
    };
    if (document.readyState === 'complete') setTimeout(startVideo, 0);
    else window.addEventListener('load', () => setTimeout(startVideo, 0), { once: true });
  }

  /* ------------------- GSAP animations -------------------
     Bulletproof: [data-reveal] elements start at opacity:0 in CSS, so if the
     animation system never runs, content would be invisible. This guarantees
     content ALWAYS shows — even if the GSAP CDN is blocked, slow, or down. */

  // Instantly reveal everything, no animation (reduced-motion / GSAP unavailable).
  const revealAllStatic = () => {
    document.body.classList.add('no-anim');
    document.querySelectorAll('[data-reveal]').forEach((el) => { el.style.opacity = '1'; el.style.transform = 'none'; });
    document.querySelectorAll('.hero-line-inner').forEach((el) => { el.style.opacity = '1'; el.style.transform = 'none'; });
    document.querySelectorAll('[data-count-to]').forEach((el) => { el.textContent = el.dataset.countTo; });
  };

  const runGsapAnimations = () => {
    const { gsap } = window;
    if (window.ScrollTrigger) {
      gsap.registerPlugin(window.ScrollTrigger);
      // See "Deep links" above: no smooth scrolling while ScrollTrigger measures.
      let prevBehavior = '';
      window.ScrollTrigger.addEventListener('refreshInit', () => {
        prevBehavior = rootEl.style.scrollBehavior;
        rootEl.style.scrollBehavior = 'auto';
      });
      window.ScrollTrigger.addEventListener('refresh', () => {
        rootEl.style.scrollBehavior = prevBehavior;
        alignHash();
      });
    }

    // The hero intro only exists on the homepage — on other pages there is
    // nothing to animate (and GSAP would log "target not found" for each line).
    // Each step runs only if its element is on the page — GSAP otherwise logs
    // "target not found" (e.g. this homepage hero has no .hero-eyebrow).
    const heroTL = gsap.timeline({ defaults: { ease: 'power3.out' } });
    const step = (sel, vars, pos) => { if (document.querySelector(sel)) heroTL.to(sel, vars, pos); };
    step('.hero-eyebrow', { opacity: 1, y: 0, duration: 0.8, delay: 0.2 });
    step('.hero-line-inner', { y: '0%', opacity: 1, duration: 1.1, stagger: 0.14, ease: 'expo.out' }, heroTL.getChildren().length ? '-=0.4' : 0.2);
    step('.hero-sub', { opacity: 1, y: 0, duration: 0.9 }, '-=0.7');
    step('.hero-ctas', { opacity: 1, y: 0, duration: 0.8 }, '-=0.6');

    if (window.ScrollTrigger) {
      gsap.utils.toArray('[data-reveal]').forEach((el) => {
        if (el.classList.contains('hero-eyebrow') || el.classList.contains('hero-sub') || el.classList.contains('hero-ctas') || el.dataset.reveal === 'split') return;
        gsap.to(el, {
          opacity: 1, y: 0, duration: 0.9, ease: 'power3.out',
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        });
      });
      // Hero parallax — scrub:0.5 smooths frame-to-frame jitter; gentler yPercent reduces GPU work
      if (!isMobile && document.querySelector('.hero-media')) {
        gsap.to('.hero-media', {
          yPercent: 8, ease: 'none',
          scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.5, invalidateOnRefresh: true },
        });
      }
      document.querySelectorAll('[data-count-to]').forEach((el) => {
        const target = parseInt(el.dataset.countTo, 10);
        const obj = { v: 0 };
        el.textContent = '0'; // static HTML holds the real number for no-JS / reduced-motion; reset to 0 only when we actually animate
        gsap.to(obj, {
          v: target, duration: 1.6, ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
          onUpdate: () => { el.textContent = Math.round(obj.v); },
          onComplete: () => { el.textContent = target; }, // guarantee the exact final number
        });
      });
    } else {
      // Core GSAP present but ScrollTrigger missing — keep the hero intro, reveal the rest statically.
      document.querySelectorAll('[data-reveal]').forEach((el) => {
        if (el.classList.contains('hero-eyebrow') || el.classList.contains('hero-sub') || el.classList.contains('hero-ctas') || el.dataset.reveal === 'split') return;
        el.style.opacity = '1'; el.style.transform = 'none';
      });
      document.querySelectorAll('[data-count-to]').forEach((el) => { el.textContent = el.dataset.countTo; });
    }

    if (!isMobile) {
      document.querySelectorAll('.btn-primary').forEach((btn) => {
        let raf = 0;
        btn.addEventListener('mousemove', (e) => {
          const r = btn.getBoundingClientRect();
          const x = (e.clientX - r.left - r.width / 2) * 0.18;
          const y = (e.clientY - r.top - r.height / 2) * 0.18;
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(() => {
            gsap.to(btn, { x, y, duration: 0.4, ease: 'power3.out' });
          });
        });
        btn.addEventListener('mouseleave', () => {
          gsap.to(btn, { x: 0, y: 0, duration: 0.6, ease: 'elastic.out(1, 0.5)' });
        });
      });
    }
  };

  // Choose a path — content is NEVER left hidden.
  if (reduced || lateStart) {
    revealAllStatic();
  } else if (window.gsap) {
    runGsapAnimations();
  } else {
    // GSAP not ready when main.js ran (deferred CDN still loading, or blocked).
    // Wait for it, but guarantee a reveal so the page can't stay blank.
    let settled = false;
    const decide = () => {
      if (settled) return;
      settled = true;
      if (window.gsap) runGsapAnimations(); else revealAllStatic();
    };
    window.addEventListener('load', decide);   // fires after deferred scripts + assets
    setTimeout(decide, 1200);                  // hard failsafe if 'load' is delayed
  }

  /* =========================================================================
     CALCULATOR INFRASTRUCTURE
     The maths lives in calc-core.js (window.K2NCalc) so the regression suite
     can check it against an independent reference. This block only reads
     inputs, reports any value it had to adjust, and renders results.
     ========================================================================= */

  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const Calc = window.K2NCalc;

  /* Every calculator opens pre-filled with realistic starting values (set as
     `value` attributes in the HTML) so visitors see a worked example and can
     drag either way. If a visitor clears a field the panel falls back to the
     empty state — nothing is computed until every input the formula needs is
     present. */
  const EMPTY = '—';
  const isBlank = (el) => !el || String(el.value).trim() === '';
  const anyBlank = (els) => els.some(isBlank);
  const killTween = (el) => { if (el && el.__k2nTween) { el.__k2nTween.kill(); el.__k2nTween = null; } };
  const blankOut = (els) => els.forEach((el) => {
    if (!el) return;
    killTween(el);
    el.textContent = EMPTY;
  });
  const setText = (el, text) => { if (!el) return; killTween(el); el.textContent = text; };
  const setPanelEmpty = (panelId, empty) => {
    document.getElementById(panelId)?.classList.toggle('is-calc-empty', empty);
  };

  const setRangeFill = (range) => {
    const min = parseFloat(range.min);
    const max = parseFloat(range.max);
    const val = parseFloat(range.value);
    const pct = ((val - min) / (max - min)) * 100;
    range.style.setProperty('--calc-fill', `${pct}%`);
  };

  /* ---- One rule for every number field -------------------------------------
     used(el) returns the value the formula will actually use: the typed number
     held inside the field's own min/max (whole years for terms). Whenever that
     differs from what is on screen the field says so, and on blur the field is
     rewritten to the used value — the result never silently disagrees with the
     inputs beside it. */
  const fieldLabel = (el) => (el.getAttribute('aria-label') || 'This value').replace(/ (percent|dollar amount|in years)$/i, '');
  const describe = (el, v) => {
    if (el.dataset.unit === 'usd') return '$' + fmt(v);
    if (el.dataset.unit === 'pct') return `${+v.toFixed(2)}%`;
    if (el.dataset.unit === 'yrs') return `${v} ${v === 1 ? 'year' : 'years'}`;
    return String(v);
  };
  const setNote = (el, msg) => {
    let note = el.__k2nNote;
    if (!note) {
      if (!msg) return;
      const host = el.closest('.calc-field') || el.closest('.bp-rows');
      if (!host) return;
      note = document.createElement('p');
      note.className = 'calc-field-error calc-field-note';
      note.setAttribute('role', 'status');
      host.appendChild(note);
      el.__k2nNote = note;
    }
    note.textContent = msg || '';
    note.hidden = !msg;
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  };
  const used = (el, opts = {}) => {
    const min = el.min === '' ? 0 : parseFloat(el.min);
    const max = opts.max !== undefined ? opts.max : (el.max === '' ? Infinity : parseFloat(el.max));
    const raw = parseFloat(el.value);
    if (!Number.isFinite(raw)) { setNote(el, ''); return opts.blank !== undefined ? opts.blank : min; }
    let v = clamp(raw, min, max);
    if (el.dataset.unit === 'yrs') v = clamp(Math.round(v), min, max);
    if (v !== raw && !opts.quiet) {
      const why = el.dataset.unit === 'yrs' && raw >= min && raw <= max
        ? 'uses whole years'
        : (raw < min ? `can't be below ${describe(el, min)}` : `can't be above ${describe(el, max)}`);
      setNote(el, `${fieldLabel(el)} ${why} — calculated with ${describe(el, v)}.`);
    } else if (!opts.quiet) {
      setNote(el, '');
    }
    return v;
  };
  // On blur: show the value that was actually used. A blank field stays blank.
  const settle = (el, opts) => {
    if (isBlank(el)) { setNote(el, ''); return; }
    const v = used(el, { ...opts, quiet: true });
    if (String(v) !== el.value) el.value = v;
    setNote(el, '');
  };

  const syncPair = (numberEl, rangeEl, onChange) => {
    const toRange = () => {
      if (isBlank(numberEl)) { rangeEl.value = rangeEl.min; setRangeFill(rangeEl); return; }
      rangeEl.value = clamp(used(numberEl, { quiet: true }), parseFloat(rangeEl.min), parseFloat(rangeEl.max));
      setRangeFill(rangeEl);
    };
    setRangeFill(rangeEl);
    rangeEl.addEventListener('input', () => {
      numberEl.value = rangeEl.value;
      setRangeFill(rangeEl);
      onChange('input');
    });
    numberEl.addEventListener('input', () => { toRange(); onChange('input'); });
    numberEl.addEventListener('blur', () => { settle(numberEl); toRange(); onChange('blur'); });
    numberEl.__k2nToRange = toRange;
  };
  // Stand-alone number fields (no slider): recalculate on input, settle on blur.
  const bindField = (el, onChange) => {
    el.addEventListener('input', () => onChange('input'));
    el.addEventListener('blur', () => { settle(el); onChange('blur'); });
  };

  const tweenNumber = (el, target, format = fmt) => {
    if (!el) return;
    killTween(el); // never leave an older tween running — it would repaint a stale number
    if (window.gsap && !reduced) {
      const prev = parseFloat((el.textContent || '0').replace(/[^\d.-]/g, '')) || 0;
      const obj = { v: prev };
      el.__k2nTween = window.gsap.to(obj, {
        v: target, duration: 0.6, ease: 'power2.out',
        onUpdate: () => { el.textContent = format(obj.v); },
        onComplete: () => { el.textContent = format(target); el.__k2nTween = null; },
      });
    } else {
      el.textContent = format(target);
    }
  };

  /* Screen-reader summary. The animated figures are not a live region (they
     would announce every frame); one polite sentence is published once the
     visitor pauses. */
  const statusEl = $('calc-status');
  let statusTimer = 0;
  const announce = (msg) => {
    if (!statusEl) return;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusEl.textContent = msg; }, 700);
  };

  /* ------------------- Tabs ------------------- */

  const tabs = Array.from(document.querySelectorAll('.calc-tab'));
  const panels = document.querySelectorAll('.calc-panel');
  const recalc = (id) => {
    if (id === 'afford') aCalc();
    else if (id === 'refi') rCalc();
    else if (id === 'extra') eCalc();
    else pCalc();
  };
  const selectTab = (tab, focus) => {
    const id = tab.dataset.calcTab;
    tabs.forEach((t) => {
      t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      t.tabIndex = t === tab ? 0 : -1;
    });
    panels.forEach((p) => { p.hidden = p.id !== `calc-panel-${id}`; });
    const active = document.getElementById(`calc-panel-${id}`);
    // A panel that was display:none when the scroll-reveal ran never gets
    // its fade-in, so it would open invisible. Force it visible on switch.
    if (active) {
      if (window.gsap) window.gsap.killTweensOf(active);
      active.style.opacity = '1';
      active.style.transform = 'none';
    }
    active?.querySelectorAll('.calc-range').forEach(setRangeFill);
    if (focus) tab.focus();
    recalc(id);
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab, false));
    // WAI-ARIA tabs pattern: one tab stop, arrows move between tabs.
    tab.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (!next) return;
      e.preventDefault();
      selectTab(next, true);
    });
  });

  /* ------------------- Panel 1: Mortgage Payment ------------------- */

  const P = {
    price: $('p-price'), priceR: $('p-price-range'),
    downD: $('p-down-dollar'), downP: $('p-down-pct'), downR: $('p-down-range'),
    term: $('p-term'), termR: $('p-term-range'),
    rate: $('p-rate'), rateR: $('p-rate-range'),
    bpTax: $('p-bp-tax'), bpIns: $('p-bp-ins'), bpHoa: $('p-bp-hoa'), bpPmi: $('p-bp-pmi'),
    outTotal: $('p-total'),
    outDonutTotal: $('p-donut-total'),
    outLoan: $('p-loan-amount'),
    outPiOnly: $('p-pi-only'),
    bpPi: $('p-bp-pi'), bpTotal: $('p-bp-total'),
    segPi: $('d-seg-pi'), segTax: $('d-seg-tax'), segIns: $('d-seg-ins'), segHoa: $('d-seg-hoa'), segPmi: $('d-seg-pmi'),
    downError: $('p-down-error'), pmiHint: $('p-pmi-hint'),
  };

  const DONUT_CIRC = 2 * Math.PI * 50;
  const setDonutSeg = (el, valuePct, accumulatedPct) => {
    if (!el) return;
    const seg = (valuePct / 100) * DONUT_CIRC;
    const gap = DONUT_CIRC - seg;
    el.setAttribute('stroke-dasharray', `${seg} ${gap}`);
    el.setAttribute('stroke-dashoffset', `${-(accumulatedPct / 100) * DONUT_CIRC}`);
  };

  // Which down-payment field the visitor last typed in. It stays put when the
  // price changes, so a typed dollar amount is never rewritten behind their back.
  let pDownLock = 'pct';

  // Down payment is satisfied by EITHER the dollar or the percent field.
  const pIsEmpty = () => anyBlank([P.price, P.term, P.rate]) || (isBlank(P.downD) && isBlank(P.downP));
  const pRenderEmpty = () => {
    blankOut([P.outTotal, P.outDonutTotal, P.outLoan, P.outPiOnly, P.bpPi, P.bpTotal]);
    [P.segPi, P.segTax, P.segIns, P.segHoa, P.segPmi].forEach((seg) => setDonutSeg(seg, 0, 0));
    P.downError.textContent = '';
    if (P.pmiHint) P.pmiHint.hidden = true;
    setPanelEmpty('calc-panel-payment', true);
    announce('Mortgage payment: enter a home price, down payment, term and rate to see an estimate.');
  };

  const pCalc = () => {
    if (!P.priceR) return;
    if (pIsEmpty()) { pRenderEmpty(); return; }
    setPanelEmpty('calc-panel-payment', false);

    const price = used(P.price);

    // Derive from whichever down-payment field the visitor actually filled.
    if (pDownLock === 'dollar' && isBlank(P.downD)) pDownLock = 'pct';
    if (pDownLock === 'pct' && isBlank(P.downP)) pDownLock = 'dollar';

    let downD;
    let downPct;
    if (pDownLock === 'dollar') {
      const raw = parseFloat(P.downD.value) || 0;
      downD = clamp(raw, 0, price);
      if (raw > price) P.downError.textContent = `Down payment can't exceed the home price — calculated with $${fmt(downD)} (100%).`;
      else if (raw < 0) P.downError.textContent = "Down payment can't be negative — calculated with $0.";
      else P.downError.textContent = '';
      downPct = price > 0 ? (downD / price) * 100 : 0;
      P.downP.value = (Math.round(downPct * 10) / 10).toFixed(1);
      setNote(P.downP, '');
    } else {
      P.downError.textContent = '';
      downPct = used(P.downP);
      downD = price * (downPct / 100);
      P.downD.value = Math.round(downD);
    }
    P.downR.value = clamp(downPct, 0, parseFloat(P.downR.max));
    setRangeFill(P.downR);

    const term = used(P.term);
    const rate = used(P.rate);
    const tax = used(P.bpTax, { blank: 0 });
    const ins = used(P.bpIns, { blank: 0 });
    const hoa = used(P.bpHoa, { blank: 0 });
    const pmi = P.bpPmi ? used(P.bpPmi, { blank: 0 }) : 0;

    const { loan, pi, total } = Calc.payment({ price, down: downD, ratePct: rate, years: term, tax, ins, hoa, pmi });

    tweenNumber(P.outTotal, total);
    tweenNumber(P.outDonutTotal, total);
    setText(P.outLoan, '$' + fmt(loan));
    setText(P.outPiOnly, '$' + fmt(pi));
    setText(P.bpPi, fmt(pi));
    tweenNumber(P.bpTotal, total);

    // Mortgage insurance is never assumed. Below 20% down, say that it is not
    // in the figure unless the visitor has entered an amount.
    if (P.pmiHint) P.pmiHint.hidden = !(loan > 0 && downPct < 20 && pmi === 0);

    const share = (v) => (total > 0 ? (v / total) * 100 : 0);
    setDonutSeg(P.segPi, share(pi), 0);
    setDonutSeg(P.segTax, share(tax), share(pi));
    setDonutSeg(P.segIns, share(ins), share(pi + tax));
    setDonutSeg(P.segHoa, share(hoa), share(pi + tax + ins));
    setDonutSeg(P.segPmi, share(pmi), share(pi + tax + ins + hoa));

    announce(`Estimated total monthly payment $${fmt(total)}, including $${fmt(pi)} principal and interest on a $${fmt(loan)} loan.`);
  };

  // Everything below this line (calculators, Turnstile, the two inquiry forms) exists only on the
  // homepage. On pages without the calculator (team, careers, legal) stop here quietly: before this
  // guard the next line threw "Cannot read properties of null (reading 'min')" on those pages.
  if (!P.priceR || !Calc) return;

  syncPair(P.price, P.priceR, pCalc);
  P.downD.addEventListener('input', () => { pDownLock = 'dollar'; pCalc(); });
  P.downD.addEventListener('blur', () => {
    // Show the amount that was used (0 … home price), then drop the notice.
    if (pDownLock === 'dollar' && !isBlank(P.downD) && !isBlank(P.price)) {
      const v = clamp(parseFloat(P.downD.value) || 0, 0, used(P.price, { quiet: true }));
      if (String(v) !== P.downD.value) P.downD.value = v;
    }
    pCalc();
  });
  syncPair(P.downP, P.downR, (type) => { if (type === 'input') pDownLock = 'pct'; pCalc(); });
  syncPair(P.term, P.termR, pCalc);
  syncPair(P.rate, P.rateR, pCalc);
  [P.bpTax, P.bpIns, P.bpHoa, P.bpPmi].forEach((el) => { if (el) bindField(el, pCalc); });
  pCalc();

  /* ------------------- Panel 2: Affordability ------------------- */

  const A = {
    income: $('a-income'), incomeR: $('a-income-range'),
    debts: $('a-debts'), down: $('a-down'), housing: $('a-housing'),
    rate: $('a-rate'), rateR: $('a-rate-range'),
    term: $('a-term'), termR: $('a-term-range'),
    outPrice: $('a-out-price'), outMonthly: $('a-out-monthly'), outLoan: $('a-out-loan'),
    outNote: $('a-out-note'),
  };
  const A_NOTE = A.outNote ? A.outNote.textContent : '';

  const aCalc = () => {
    if (anyBlank([A.income, A.debts, A.down, A.rate, A.term])) {
      blankOut([A.outPrice, A.outMonthly, A.outLoan]);
      setPanelEmpty('calc-panel-afford', true);
      announce('Affordability: enter income, debts, down payment, rate and term to see an estimate.');
      return;
    }
    setPanelEmpty('calc-panel-afford', false);

    const income = used(A.income);
    const debts = used(A.debts);
    const down = used(A.down);
    const housing = A.housing ? used(A.housing, { blank: 0 }) : 0;
    const rate = used(A.rate);
    const term = used(A.term);

    const out = Calc.affordability({ income, debts, down, ratePct: rate, years: term, housing });

    tweenNumber(A.outPrice, out.maxPrice);
    tweenNumber(A.outMonthly, out.maxPI);
    tweenNumber(A.outLoan, out.maxLoan);
    if (A.outNote) {
      A.outNote.textContent = out.maxPI > 0
        ? A_NOTE
        : 'At this income, the debts and housing costs entered already reach the 36% ceiling — nothing is left for a loan payment.';
    }
    announce(out.maxPI > 0
      ? `Estimated home price up to $${fmt(out.maxPrice)}, with a principal and interest payment of $${fmt(out.maxPI)} a month and a loan of $${fmt(out.maxLoan)}.`
      : 'The debts and housing costs entered already reach the 36% debt-to-income ceiling.');
  };
  syncPair(A.income, A.incomeR, aCalc);
  [A.debts, A.down, A.housing].forEach((el) => { if (el) bindField(el, aCalc); });
  syncPair(A.rate, A.rateR, aCalc);
  syncPair(A.term, A.termR, aCalc);
  aCalc();

  /* ------------------- Panel 3: Refinance ------------------- */

  const R = {
    bal: $('r-balance'), balR: $('r-balance-range'),
    rateOld: $('r-rate-old'), rateOldR: $('r-rate-old-range'),
    rateNew: $('r-rate-new'), rateNewR: $('r-rate-new-range'),
    term: $('r-term'), termR: $('r-term-range'),
    outSavings: $('r-out-savings'), outSavingsNote: $('r-out-savings-note'),
    outNew: $('r-out-new'), outOld: $('r-out-old'),
    outLifetime: $('r-out-lifetime'),
  };
  const rCalc = () => {
    if (anyBlank([R.bal, R.rateOld, R.rateNew, R.term])) {
      blankOut([R.outSavings, R.outNew, R.outOld, R.outLifetime]);
      R.outSavingsNote.textContent = 'Enter your loan details to compare rates';
      setPanelEmpty('calc-panel-refi', true);
      announce('Refinance: enter your balance, both rates and the remaining term to compare.');
      return;
    }
    setPanelEmpty('calc-panel-refi', false);

    const out = Calc.refinance({
      balance: used(R.bal), rateOldPct: used(R.rateOld), rateNewPct: used(R.rateNew), years: used(R.term),
    });
    const { savings } = out;

    tweenNumber(R.outOld, out.oldMonthly);
    tweenNumber(R.outNew, out.newMonthly);
    tweenNumber(R.outSavings, Math.max(0, savings));
    tweenNumber(R.outLifetime, Math.max(0, out.lifetime));

    if (Math.round(savings) > 0) {
      R.outSavingsNote.textContent = `$${fmt(savings)} less every month at the new rate.`;
    } else if (Math.round(savings) < 0) {
      R.outSavingsNote.textContent = `Your new payment would be $${fmt(-savings)} higher — refinance may not pay off.`;
    } else {
      R.outSavingsNote.textContent = 'No monthly change at this rate.';
    }
    announce(`New monthly payment $${fmt(out.newMonthly)} against $${fmt(out.oldMonthly)} now. ${R.outSavingsNote.textContent}`);
  };
  syncPair(R.bal, R.balR, rCalc);
  syncPair(R.rateOld, R.rateOldR, rCalc);
  syncPair(R.rateNew, R.rateNewR, rCalc);
  syncPair(R.term, R.termR, rCalc);
  rCalc();

  /* ------------------- Panel 4: Extra Payment ------------------- */

  const E = {
    bal: $('e-balance'), balR: $('e-balance-range'),
    rate: $('e-rate'), rateR: $('e-rate-range'),
    term: $('e-term'), termR: $('e-term-range'),
    extra: $('e-extra'), extraR: $('e-extra-range'),
    outYears: $('e-out-years'), outPayoffDate: $('e-out-payoff-date'),
    outIntSaved: $('e-out-int-saved'), outNewMonthly: $('e-out-new-monthly'),
    outOrigMonthly: $('e-out-orig-monthly'), outMonths: $('e-out-months'),
  };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const eCalc = () => {
    if (anyBlank([E.bal, E.rate, E.term, E.extra])) {
      blankOut([E.outYears, E.outMonths, E.outIntSaved, E.outNewMonthly, E.outOrigMonthly, E.outPayoffDate]);
      setPanelEmpty('calc-panel-extra', true);
      announce('Extra payment: enter your balance, rate, remaining term and extra amount to see the payoff.');
      return;
    }
    setPanelEmpty('calc-panel-extra', false);

    const out = Calc.extraPayment({
      balance: used(E.bal), ratePct: used(E.rate), years: used(E.term), extra: used(E.extra),
    });
    // "Years early" is shown to one decimal so 11 months saved does not read as 0.
    const yearsSaved = Math.round((out.monthsSaved / 12) * 10) / 10;

    tweenNumber(E.outYears, yearsSaved, (v) => (Math.round(v * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 }));
    tweenNumber(E.outMonths, out.monthsSaved);
    tweenNumber(E.outIntSaved, out.interestSaved);
    tweenNumber(E.outNewMonthly, out.newMonthly);
    tweenNumber(E.outOrigMonthly, out.origMonthly);

    // First payment is taken as next month, so the last of N payments falls N months from now.
    const now = new Date();
    const payoff = new Date(now.getFullYear(), now.getMonth() + out.newMonths, 1);
    setText(E.outPayoffDate, `${MONTHS[payoff.getMonth()]} ${payoff.getFullYear()}`);

    announce(`Paid off ${out.monthsSaved} months early, around ${E.outPayoffDate.textContent}, saving about $${fmt(out.interestSaved)} in interest.`);
  };
  syncPair(E.bal, E.balR, eCalc);
  syncPair(E.rate, E.rateR, eCalc);
  syncPair(E.term, E.termR, eCalc);
  syncPair(E.extra, E.extraR, eCalc);
  eCalc();

  /* ------------------- Reset to the worked example ------------------- */
  document.querySelectorAll('[data-calc-reset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const panel = btn.closest('.calc-panel');
      if (!panel) return;
      panel.querySelectorAll('input').forEach((el) => {
        el.value = el.defaultValue;
        setNote(el, '');
        if (el.type === 'range') setRangeFill(el);
      });
      if (panel.id === 'calc-panel-payment') pDownLock = 'pct';
      recalc(panel.id.replace('calc-panel-', ''));
    });
  });

  /* =========================================================================
     CLOUDFLARE TURNSTILE — bot protection for both inquiry forms.
     Tokens are single-use: reset after every submission attempt. Expired
     tokens auto-refresh ('refresh-expired': 'auto'), so a form left open
     stays submittable without user action.
     ========================================================================= */

  const TURNSTILE_SITE_KEY = '0x4AAAAAADvDb65eLmlL1DhS';
  const tsTokens = { contact: '', midcap: '' };
  const tsWidgets = { contact: null, midcap: null };

  const clearTsError = (key) => {
    if (key === 'contact') {
      const el = document.querySelector('#contact-form [data-error-for="turnstile"]');
      if (el) el.textContent = '';
    } else {
      const el = document.querySelector('#midcap-form .midcap-error');
      if (el && el.dataset.tsError === '1') { el.hidden = true; el.dataset.tsError = ''; }
    }
  };

  const renderTurnstile = () => {
    if (!window.turnstile) return;
    [['contact', 'turnstile-contact', 'contact-form'], ['midcap', 'turnstile-midcap', 'midcap-form']].forEach(([key, slotId, action]) => {
      const slot = document.getElementById(slotId);
      if (!slot || tsWidgets[key] !== null) return;
      tsWidgets[key] = window.turnstile.render(slot, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
        size: 'flexible',
        action,
        'refresh-expired': 'auto',
        callback: (token) => { tsTokens[key] = token; clearTsError(key); },
        'expired-callback': () => { tsTokens[key] = ''; },
        'error-callback': () => { tsTokens[key] = ''; },
      });
    });
  };

  const resetTurnstile = (key) => {
    tsTokens[key] = '';
    if (window.turnstile && tsWidgets[key] !== null) window.turnstile.reset(tsWidgets[key]);
  };

  // Widget theme is fixed at render time — on a theme switch, tear down and
  // re-render both widgets so they match the new surface. Exposed on window
  // because setTheme is declared earlier in the file.
  window.__k2nReskinTs = () => {
    if (!window.turnstile) return;
    ['contact', 'midcap'].forEach((key) => {
      if (tsWidgets[key] !== null) {
        window.turnstile.remove(tsWidgets[key]);
        tsWidgets[key] = null;
        tsTokens[key] = '';
      }
    });
    renderTurnstile();
  };

  const tsMessage = () =>
    (window.__k2nTs && window.__k2nTs.failed) || !window.turnstile
      ? 'Our security check could not load. Please refresh the page — or call +1 469 481 6216 and we’ll take care of you directly.'
      : 'One moment — please complete the security check above, then send again.';

  if (window.__k2nTs && window.__k2nTs.ready) renderTurnstile();
  else if (window.__k2nTs) window.__k2nTs.queue.push(renderTurnstile);

  /* The Turnstile script and its two widgets are heavy and only matter at the
     forms, so they load when a form is about to scroll into view (or is
     focused) instead of on every page view. */
  const loadTurnstile = () => {
    if (!window.__k2nTs || window.__k2nTs.loading || window.turnstile) return;
    window.__k2nTs.loading = true;
    const sc = document.createElement('script');
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=k2nTurnstileInit&render=explicit';
    sc.async = true;
    sc.onerror = () => { window.__k2nTs.failed = true; };
    document.head.appendChild(sc);
  };
  const tsHosts = [document.getElementById('midcap-form'), document.getElementById('contact-form')].filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((en) => en.isIntersecting)) { io.disconnect(); loadTurnstile(); }
    }, { rootMargin: '900px 0px' });
    tsHosts.forEach((el) => io.observe(el));
  } else {
    loadTurnstile();
  }
  tsHosts.forEach((el) => el.addEventListener('focusin', loadTurnstile, { once: true }));

  /* =========================================================================
     CONTACT FORM
     ========================================================================= */

  const form = document.getElementById('contact-form');
  const submitBtn = form.querySelector('.form-submit');
  const successEl = form.querySelector('.form-success');
  const failEl = form.querySelector('.form-failure');

  const setFieldError = (name, msg) => {
    const el = form.querySelector(`[name="${name}"]`);
    const err = form.querySelector(`[data-error-for="${name}"]`);
    if (el) {
      el.classList.toggle('is-invalid', !!msg);
      // The red ring alone is a visual-only signal. aria-invalid exposes the
      // state, and aria-describedby in the markup ties the field to this
      // message so a screen reader reads the reason, not just "invalid".
      if (msg) el.setAttribute('aria-invalid', 'true');
      else el.removeAttribute('aria-invalid');
    }
    if (err) err.textContent = msg || '';
  };

  const fieldChecks = {
    name: (v) => {
      if (!v) return 'Please enter your name.';
      if (!NAME_RE.test(v)) return 'Names can only contain letters, spaces, hyphens, and apostrophes.';
      return '';
    },
    email: (v) => {
      if (!v) return 'Please enter your email address.';
      if (!EMAIL_RE.test(v)) return 'Please enter a valid email address (e.g. name@example.com).';
      return '';
    },
    phone: (v) => {
      if (!v) return 'Please enter your phone number.';
      if (!isValidPhone(v)) return 'Please enter a valid 10-digit US phone number.';
      return '';
    },
  };

  const validate = () => {
    let ok = true;
    const data = new FormData(form);
    Object.keys(fieldChecks).forEach((field) => {
      const msg = fieldChecks[field]((data.get(field) || '').toString().trim());
      setFieldError(field, msg);
      if (msg) ok = false;
    });
    return ok;
  };

  // Validate each field as the user leaves it — catch mistakes before submit
  Object.keys(fieldChecks).forEach((field) => {
    const el = form.querySelector(`[name="${field}"]`);
    el?.addEventListener('blur', () => {
      if (el.value.trim()) setFieldError(field, fieldChecks[field](el.value.trim()));
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    successEl.hidden = true;
    failEl.hidden = true;
    clearTsError('contact');
    if (!validate()) {
      form.querySelector('.is-invalid')?.focus();
      return;
    }

    // Turnstile gate — never send without a completed verification token
    if (!tsTokens.contact) {
      const tErr = form.querySelector('[data-error-for="turnstile"]');
      if (tErr) tErr.textContent = tsMessage();
      document.getElementById('turnstile-contact')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      return;
    }

    submitBtn.classList.add('is-loading');
    submitBtn.disabled = true;

    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    payload.timestamp = new Date().toISOString();
    payload.source = 'Website V3';
    payload.turnstileToken = tsTokens.contact;
    // Fold preferred call time into message body so it lands in the sheet
    if (payload.callTime) {
      payload.message = `${payload.message || ''}\n\n[Preferred call time: ${payload.callTime}]`.trim();
      delete payload.callTime;
    }

    try {
      const out = await postJSON(SHEETS_ENDPOINT, payload);
      if (!out || out.ok !== true) throw new Error((out && out.error) || 'server-rejected');
      form.reset();
      successEl.hidden = false;
      if (window.gtag) gtag('event', 'generate_lead', { form: 'contact' });
      successEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    } catch (err) {
      console.error('Form submit failed:', err);
      failEl.hidden = false;
      failEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    } finally {
      submitBtn.classList.remove('is-loading');
      submitBtn.disabled = false;
      resetTurnstile('contact'); // token consumed — fresh one for any follow-up send
    }
  });

  form.querySelectorAll('input, textarea').forEach((el) => {
    el.addEventListener('input', () => {
      if (el.classList.contains('is-invalid')) setFieldError(el.name, '');
    });
  });

  /* =========================================================================
     MID-PAGE CAPTURE FORM
     ========================================================================= */

  const midForm = document.getElementById('midcap-form');
  if (midForm) {
    const midSuccess = midForm.querySelector('.midcap-success');
    const nameInput = midForm.querySelector('[name="name"]');
    const contactInput = midForm.querySelector('[name="contact"]');
    const submitBtn = midForm.querySelector('button[type="submit"]');

    // Inline error element — inserted before success
    let midError = midForm.querySelector('.midcap-error');
    if (!midError) {
      midError = document.createElement('p');
      midError.className = 'midcap-error';
      midError.setAttribute('role', 'alert');
      midError.hidden = true;
      midSuccess.insertAdjacentElement('beforebegin', midError);
    }
    // Both fields share this single message element, so both point at it.
    if (!midError.id) midError.id = 'midcap-error-msg';
    [nameInput, contactInput].forEach((el) => el.setAttribute('aria-describedby', midError.id));

    const setInvalid = (el, invalid) => {
      el.classList.toggle('is-invalid', invalid);
      if (invalid) el.setAttribute('aria-invalid', 'true');
      else el.removeAttribute('aria-invalid');
    };

    // Clear invalid styling and any error message as user types
    [nameInput, contactInput].forEach((el) => {
      el.addEventListener('input', () => {
        setInvalid(el, false);
        midError.hidden = true;
      });
    });

    // Flag bad formats as soon as the user leaves the field
    nameInput.addEventListener('blur', () => {
      const v = nameInput.value.trim();
      if (v) setInvalid(nameInput, !NAME_RE.test(v));
    });
    contactInput.addEventListener('blur', () => {
      const v = contactInput.value.trim();
      if (v) setInvalid(contactInput, !EMAIL_RE.test(v) && !isValidPhone(v));
    });

    midForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      midSuccess.hidden = true;
      midError.hidden = true;

      const name = nameInput.value.trim();
      const contact = contactInput.value.trim();
      const contactIsEmail = EMAIL_RE.test(contact);
      const contactIsPhone = isValidPhone(contact);

      setInvalid(nameInput, false);
      setInvalid(contactInput, false);

      const problems = [];
      if (!name) {
        setInvalid(nameInput, true);
        problems.push('your name');
      } else if (!NAME_RE.test(name)) {
        setInvalid(nameInput, true);
        problems.push('a valid name (letters only)');
      }
      if (!contact || (!contactIsEmail && !contactIsPhone)) {
        setInvalid(contactInput, true);
        problems.push('a valid email address or 10-digit phone number');
      }

      if (problems.length) {
        midError.textContent = `Please enter ${problems.join(' and ')} so we can reach out.`;
        midError.hidden = false;
        midForm.querySelector('.is-invalid')?.focus();
        return;
      }

      // Turnstile gate — never send without a completed verification token
      if (!tsTokens.midcap) {
        midError.textContent = tsMessage();
        midError.dataset.tsError = '1';
        midError.hidden = false;
        return;
      }

      submitBtn.disabled = true;
      submitBtn.classList.add('is-loading');

      const payload = {
        name,
        email: contactIsEmail ? contact : '',
        phone: contactIsEmail ? '' : contact,
        loanType: 'Mid-page inquiry',
        message: 'Quick inquiry via mid-page form. Borrower wants to know what they qualify for.',
        timestamp: new Date().toISOString(),
        source: 'Website V3 — Mid-page',
        turnstileToken: tsTokens.midcap,
      };

      try {
        const out = await postJSON(SHEETS_ENDPOINT, payload);
        if (!out || out.ok !== true) throw new Error((out && out.error) || 'server-rejected');
        midForm.reset();
        midSuccess.hidden = false;
        if (window.gtag) gtag('event', 'generate_lead', { form: 'midcap' });
        midSuccess.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
      } catch (err) {
        console.error('Mid-page submit failed:', err);
        midError.innerHTML = 'Something went wrong sending your inquiry. Please call <a href="tel:+14694816216" class="link-brass">+1 469 · 481 · 6216</a> or use the full form below.';
        midError.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.classList.remove('is-loading');
        resetTurnstile('midcap'); // token consumed — fresh one for any follow-up send
      }
    });
  }
})();

/* ============================================================
   TEAM CARD — split profile modal (photo left · details right)
   Card shows contact lines + "View profile"; the photo and the
   View-profile button open the full profile. Bio lives in the modal.
   ============================================================ */
(() => {
  // Inject modal shell once — horizontal split: rectangular photo left, info right
  document.body.insertAdjacentHTML('beforeend', `
    <div id="team-modal" class="team-modal-overlay" hidden role="dialog" aria-modal="true" aria-labelledby="tm-name">
      <div class="team-modal-card team-modal-card-split">
        <button class="team-modal-close" aria-label="Close profile">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        <div id="tm-photo" class="team-modal-photo-lg"></div>
        <div class="team-modal-info">
          <h3 class="team-modal-name font-display" id="tm-name"></h3>
          <p class="team-modal-title" id="tm-title"></p>
          <div class="team-modal-nmls" id="tm-nmls"></div>
          <div class="team-modal-divider"></div>
          <p class="team-modal-bio" id="tm-bio"></p>
          <div class="team-modal-contact" id="tm-contact"></div>
          <a id="tm-apply" class="btn btn-primary team-modal-apply" href="#" target="_blank" rel="noopener" hidden>Apply Now</a>
        </div>
      </div>
    </div>`);

  const overlay  = document.getElementById('team-modal');
  const closeBtn = overlay.querySelector('.team-modal-close');
  const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';
  let lockY = 0;
  let lastTrigger = null; // control that opened the dialog — focus returns here
  let closing = false;

  const openModal = (card, trigger) => {
    const photo    = card.querySelector('.team-photo');
    const initials = card.querySelector('.team-initials');
    const photoEl  = document.getElementById('tm-photo');

    if (photo) {
      photoEl.innerHTML = `<img src="${photo.src}" alt="${photo.alt}" />`;
    } else {
      photoEl.innerHTML = `<span class="team-modal-initials-lg">${initials ? initials.textContent : ''}</span>`;
    }

    document.getElementById('tm-name').textContent  = card.querySelector('.team-name')?.textContent || '';
    document.getElementById('tm-title').textContent = card.querySelector('.team-title')?.textContent || '';
    document.getElementById('tm-nmls').innerHTML    = card.querySelector('.team-nmls')?.innerHTML || '';
    document.getElementById('tm-bio').textContent   = card.querySelector('.team-bio')?.textContent || '';
    // Clone the card's contact lines (phone / email / WhatsApp) into the modal
    document.getElementById('tm-contact').innerHTML = card.querySelector('.team-contact')?.innerHTML || '';

    /* Wire the personalized "Apply Now" CTA. The NMLS number is the last
       token of the card's .team-nmls text (e.g. "NMLS #2331676"). If we
       can't parse a number, hide the button rather than sending applicants
       to a broken /register URL. */
    const applyBtn = document.getElementById('tm-apply');
    const nmlsText = card.querySelector('.team-nmls')?.textContent || '';
    const nmlsMatch = nmlsText.match(/\d{5,}/);
    if (applyBtn && nmlsMatch) {
      const nmls = nmlsMatch[0];
      const advisorName = card.querySelector('.team-name')?.textContent.trim() || '';
      const firstName = card.dataset.firstName || '';
      applyBtn.href = `https://key2nesthomeloans.my1003app.com/${nmls}/register`;
      applyBtn.textContent = firstName ? `Apply with ${firstName}` : 'Apply Now';
      applyBtn.hidden = false;
      applyBtn.onclick = () => {
        if (window.gtag) gtag('event', 'apply_now_click', { mlo: advisorName, nmls, source: 'team_modal' });
      };
    } else if (applyBtn) {
      applyBtn.hidden = true;
    }

    lastTrigger = trigger || document.activeElement;
    lockY = window.scrollY;
    document.body.style.cssText += `position:fixed;top:-${lockY}px;width:100%;overflow:hidden;`;
    overlay.hidden = false;
    requestAnimationFrame(() => overlay.classList.add('is-open'));
    closeBtn.focus();
  };

  const finishClose = () => {
    if (!closing) return;               // idempotent — transitionend or failsafe, whichever lands first
    closing = false;
    overlay.removeEventListener('transitionend', onTransitionEnd);
    overlay.hidden = true;
    document.body.style.position = '';
    document.body.style.top      = '';
    document.body.style.width    = '';
    document.body.style.overflow = '';
    window.scrollTo({ top: lockY, behavior: 'instant' });
    // Focus returns to the button that opened the dialog, so keyboard users
    // resume where they left off instead of at the top of the document.
    if (lastTrigger && document.contains(lastTrigger)) lastTrigger.focus();
    lastTrigger = null;
  };

  // Only the overlay's own transition counts — the inner card also transitions
  // and its event bubbles up here, which would otherwise close early.
  function onTransitionEnd(e) { if (e.target === overlay) finishClose(); }

  const closeModal = () => {
    if (closing || overlay.hidden) return;
    closing = true;
    overlay.classList.remove('is-open');
    overlay.addEventListener('transitionend', onTransitionEnd);
    // Failsafe: reduced-motion collapses transitions to 0.001ms and a browser
    // may skip the event entirely — never leave the dialog stuck open.
    setTimeout(finishClose, 400);
  };

  closeBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });

  // Escape to close + focus trap. aria-modal alone does not stop the Tab key,
  // so focus is cycled inside the dialog while it is open (WCAG 2.1.2).
  document.addEventListener('keydown', (e) => {
    if (overlay.hidden) return;
    if (e.key === 'Escape') { closeModal(); return; }
    if (e.key !== 'Tab') return;

    const nodes = Array.from(overlay.querySelectorAll(FOCUSABLE))
      .filter((n) => n.offsetWidth || n.offsetHeight || n.getClientRects().length);
    if (!nodes.length) return;

    const first = nodes[0];
    const last  = nodes[nodes.length - 1];
    if (!overlay.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // Wire up each card.
  //
  // The card is deliberately left as a plain <article>: no role, no tabindex,
  // no aria-label. A role="button" wrapper would have collapsed the whole card
  // into a single control named "View profile", hiding the advisor's name,
  // title, NMLS and bio from assistive tech, and it nested real links and a
  // real button inside a button. Instead the injected "View profile" button is
  // the one exposed control, and the card content is announced as ordinary
  // structured text. The whole-card click survives as a mouse-only nicety.
  document.querySelectorAll('.team-card').forEach((card) => {
    const advisor = card.querySelector('.team-name')?.textContent.trim() || 'this advisor';

    /* Personalized Apply CTA — sits above View Profile so the primary
       revenue action is the first thing a decided visitor can click.
       Only inject when we have both a first name and a parseable NMLS;
       a missing MLO shouldn't yield a broken /register URL. */
    const firstName = card.dataset.firstName || '';
    const nmlsMatch = (card.querySelector('.team-nmls')?.textContent || '').match(/\d{5,}/);
    if (firstName && nmlsMatch) {
      const nmls = nmlsMatch[0];
      const apply = document.createElement('a');
      apply.className = 'team-card-apply';
      apply.href = `https://key2nesthomeloans.my1003app.com/${nmls}/register`;
      apply.target = '_blank';
      apply.rel = 'noopener';
      apply.setAttribute('aria-label', `Apply with ${firstName} — opens loan application in a new tab`);
      apply.textContent = `Apply with ${firstName}`;
      // Card has a whole-card click handler that opens the profile — Apply
      // must not also open the modal.
      apply.addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.gtag) gtag('event', 'apply_now_click', { mlo: advisor, nmls, source: 'team_card' });
      });
      card.appendChild(apply);
    }

    // The single accessible trigger. Its name starts with the visible label so
    // "click View profile" still matches for speech-input users (WCAG 2.5.3),
    // and carries the advisor's name so the 5 buttons are distinguishable.
    const hint = document.createElement('button');
    hint.type = 'button';
    hint.className = 'team-card-hint';
    hint.setAttribute('aria-haspopup', 'dialog');
    hint.setAttribute('aria-label', `View profile — ${advisor}`);
    hint.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>View profile`;
    // Handled directly rather than by bubbling, so the card handler below
    // cannot open the same dialog a second time.
    hint.addEventListener('click', (e) => { e.stopPropagation(); openModal(card, hint); });
    card.appendChild(hint);

    // Mouse convenience: clicking anywhere on the card opens the profile. Not
    // exposed to assistive tech, so it adds no role/name/nested-control issue.
    card.addEventListener('click', () => openModal(card, hint));

    // Contact links (phone / email / WhatsApp) act normally — stop the click from opening the modal
    card.querySelectorAll('.team-contact-line').forEach((link) => {
      link.addEventListener('click', (e) => e.stopPropagation());
    });

    // 3D tilt on hover (visual only)
    card.addEventListener('mousemove', (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width  - 0.5;
      const y = (e.clientY - r.top)  / r.height - 0.5;
      card.style.transform = `perspective(700px) rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 4).toFixed(2)}deg) scale(1.01)`;
    });
    card.addEventListener('mouseleave', () => { card.style.transform = ''; });
  });
})();

/* ==========================================================================
   Header call-us dropdown — icon-only trigger reveals two phone numbers.
   One listener per instance; click-outside and Escape close the menu;
   following a tel: link also closes it. Fully keyboard-reachable because
   the trigger is a real <button> and the options are real <a> tags.
   ========================================================================== */
(function () {
  'use strict';
  const roots = document.querySelectorAll('[data-header-call]');
  if (!roots.length) return;

  const closeAll = function (except) {
    roots.forEach(function (root) {
      if (root === except) return;
      const btn = root.querySelector('.header-call-btn');
      const menu = root.querySelector('.header-call-menu');
      if (btn && menu) {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
      }
    });
  };

  roots.forEach(function (root) {
    const btn = root.querySelector('.header-call-btn');
    const menu = root.querySelector('.header-call-menu');
    if (!btn || !menu) return;

    const setOpen = function (open) {
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const willOpen = menu.hidden;
      closeAll(root);
      setOpen(willOpen);
    });

    menu.querySelectorAll('.header-call-option').forEach(function (a) {
      a.addEventListener('click', function () { setOpen(false); });
    });
  });

  document.addEventListener('click', function (e) {
    for (const root of roots) {
      if (root.contains(e.target)) return;
    }
    closeAll(null);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      let returnFocus = null;
      roots.forEach(function (root) {
        const btn = root.querySelector('.header-call-btn');
        const menu = root.querySelector('.header-call-menu');
        if (btn && menu && !menu.hidden) returnFocus = btn;
      });
      closeAll(null);
      if (returnFocus) returnFocus.focus();
    }
  });
})();
