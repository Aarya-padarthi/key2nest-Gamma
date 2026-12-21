/* =========================================================================
   Key2Nest — Testimonials data + expand-drawer behavior.
   Loaded by /index.html (featured + three-card teaser) and /reviews.html
   (the full wall, rendered from this list). One source of truth.

   WHERE THE REVIEWS COME FROM
   1. Live from Google (preferred). When REVIEWS_FEED_URL below is set to the
      deployed reviews-apps-script.gs web app, the Reviews page, the rating
      and the review count are loaded from the Key2Nest Google Business
      Profile on every visit, so new Google reviews appear on their own.
   2. The built-in TESTIMONIALS list. Used as-is while REVIEWS_FEED_URL is
      empty, and as the fallback if the feed cannot be reached.

   When connected, both pages feature the newest written review. The
   homepage shows up to three more and /reviews shows the entire list.
   ========================================================================= */

(function () {
  'use strict';

  const GOOGLE_PROFILE_URL = 'https://maps.app.goo.gl/bovhtUGU9RqtTmoa8';

  // Paste the web-app URL of reviews-apps-script.gs here (ends in /exec).
  // Leave empty to show only the built-in list below.
  // A <meta name="k2n-reviews-feed" content="…/exec"> tag on the page, when
  // present, takes precedence, so the feed can be switched on per page.
  const REVIEWS_FEED_URL = ((document.querySelector('meta[name="k2n-reviews-feed"]') || {}).content || '').trim() || '';
  const FEED_TIMEOUT_MS = 8000;
  const FEED_CACHE_KEY = 'k2n-reviews-v2:' + REVIEWS_FEED_URL;
  const FEED_CACHE_MINUTES = 30;

  const TESTIMONIALS = [
    {
      stars: 5,
      id: 'manju-h',
      excerpt: "The entire team was professional, knowledgeable, and highly responsive throughout the process. They explained every step clearly and made sure I was comfortable with the decisions being made.",
      name: 'Manju H',
      badge: null,
      initial: 'M',
      date: '3 days ago',
      full: "I had an excellent experience working with Key2Nest Home Loans LLC. The entire team was professional, knowledgeable, and highly responsive throughout the process. They patiently answered all my questions, explained every step clearly, and made sure I was comfortable with the decisions being made. Their dedication and customer-focused approach made the loan process smooth and stress-free. Thank you.",
      response: "Thank you, Manju, for your kind words! We're so glad our team's guidance and clear communication helped you feel comfortable with each decision. We appreciate you trusting Key2Nest Home Loans and taking the time to share your experience. It was a pleasure working with you, and we're always here whenever you need us!",
    },
    {
      stars: 5,
      id: 'naveen',
      excerpt: "Working with Vivek made our entire mortgage experience smooth, seamless, and stress-free.",
      name: 'Naveen',
      badge: null,
      initial: 'N',
      date: '6 days ago',
      full: "We had an excellent experience working with Sai Vivek at Key2Nest Home Loans LLC. He was extremely patient, professional, and knowledgeable throughout the entire mortgage loan process. No matter how many questions we had, Vivek always took the time to explain everything clearly and made sure we felt comfortable and confident at every step.\n\nHis experience, dedication, and attention to detail truly stood out. He genuinely cared about understanding our needs and helping us make the best possible decisions. He was always responsive, transparent, and readily available whenever we needed guidance or had questions.\n\nWe truly appreciate Vivek's support and the excellent service provided by Key2Nest Home Loans LLC. If you are looking for a reliable, honest, and trustworthy mortgage loan officer, we highly recommend Sai Vivek and Key2Nest Home Loans LLC.\n\nWorking with Vivek made our entire mortgage experience smooth, seamless, and stress-free. Thank you for making the journey such a wonderful experience!",
      response: "Thank you so much, Naveen, for your thoughtful review and for trusting me and Key2Nest Home Loans with your mortgage journey. I'm glad I could answer your questions and help you feel comfortable and confident throughout the process. It was a pleasure working with you.",
    },
    {
      stars: 5,
      id: 'shravan',
      excerpt: "The process was smooth, quick, and hassle-free from start to finish. They kept me informed every step of the way and made sure everything went smoothly through closing.",
      name: 'shravan kumar Amjala',
      badge: 'Local Guide',
      initial: 'S',
      date: '2 days ago',
      full: "I recently refinanced my home with Key2Nest Home Loans, and the entire experience was excellent! The process was smooth, quick, and hassle-free from start to finish. The team was very professional, knowledgeable, and always available to answer my questions.\n\nThey kept me informed every step of the way and made sure everything went smoothly through closing. I really appreciate their transparency, dedication, and excellent customer service.\n\nI highly recommend Key2Nest Home Loans to anyone looking to refinance or purchase a home. Thank you for making the refinancing process so easy and stress-free!",
      response: "Thank you, Shravan, for your thoughtful review and for trusting Key2Nest Home Loans with your refinance! We're happy to hear that you felt informed and supported throughout the process. Your recognition of our team's transparency and dedication means a lot to us.",
    },
    {
      stars: 5,
      id: 'anik-das',
      excerpt: "The team was very responsive, professional, and easy to work with throughout the entire loan process. The loan process was quick and smooth, which made the whole experience much less stressful.",
      name: 'Anik Das',
      badge: null,
      initial: 'A',
      date: '1 week ago',
      full: "I had a great experience working with Key2Nest Home Loans for my home purchase. The team was very responsive, professional, and easy to work with throughout the entire loan process. They communicated clearly, answered all my questions, and took the time to explain everything in detail. The loan process was also very quick and smooth, which made the whole experience much less stressful. I would highly recommend Key2Nest Home Loans to anyone looking to finance a home.",
      response: "Thank you, Anik, for your kind words and recommendation! We're glad our team could make the home loan process clear and smooth. We appreciate you choosing Key2Nest Home Loans and wish you all the best in your new home!",
    },
    {
      stars: 5,
      id: 'amrth-ganapathy',
      excerpt: "Worked with RJ twice and both has been exceptional experience. Quick connect with reasonable solutions.",
      name: 'Amrth Ganapathy',
      badge: null,
      initial: 'A',
      date: '1 week ago',
      full: "Recommend mortgage lenders. Worked with Rj twice and both has been exceptional experience. Quick connect with reasonable solutions.",
      response: "Thank you, Amrth, for recommending Key2Nest Home Loans and for sharing your experience working with RJ. We're glad both of your experiences were exceptional and that our team could provide helpful, prompt service. We truly appreciate your trust and support!",
    },
    {
      stars: 5,
      id: 'amruth-reddy',
      excerpt: "They help you to understand every line item and walk you through all possible options. Love to recommend their services for anyone interested.",
      name: 'Amruth Reddy',
      badge: 'Local Guide',
      initial: 'A',
      date: '1 week ago',
      full: "I have used key2nest for my refinance and they are very good and help you to understand every line item and walk you through all possible options and make your finance/refinance process seem less. Love to recommend their services for anyone interested.",
      response: null, // this review has no owner reply on Google — drawer skips the block
    },
    {
      stars: 5,
      id: 'hemanth-mk',
      excerpt: "We were able to close on time without any issues. The team was extremely helpful, responsive, and supportive throughout the entire mortgage process.",
      name: 'Hemanth mk',
      badge: null,
      initial: 'H',
      date: '',
      full: "We had a great experience working with KEY2NEST HOME LOANS LLC! The team was extremely helpful, responsive, and supportive throughout the entire mortgage process. They patiently answered all our questions, kept us informed, and made sure everything went smoothly. Most importantly, we were able to close on time without any issues. We really appreciate their hard work and dedication. Thank you for making the entire process so easy and stress-free. Highly recommend!",
      response: "Thank you for your valuable feedback! Happy to help.",
    },
    {
      stars: 5,
      id: 'karthik-urubman',
      excerpt: "They took the time to answer all my questions, explain the options clearly, and worked hard to secure the best deal available for me at the time.",
      name: 'Karthik urubman',
      badge: null,
      initial: 'K',
      date: '',
      full: "I had a great experience working with this team on my recent mortgage refinance. They were extremely helpful, patient, and professional throughout the entire process. They took the time to answer all my questions, explain the options clearly, and make everything as smooth and stress-free as possible.\n\nMost importantly, they worked hard to secure the best deal available for me at the time. I truly appreciate their transparency, responsiveness, and dedication to getting things done right.\n\nI highly recommend them to anyone looking to refinance or purchase a home!",
      response: "Thank you, Karthik, for choosing Key2Nest Home Loans and sharing your experience. We're glad our team could walk you through your options, answer your questions, and help make your refinance smooth and stress-free. We truly appreciate your trust and recommendation!",
    },
    {
      stars: 5,
      id: 'anit-kumar-nayak',
      excerpt: "The entire mortgage process was smooth, transparent, and stress-free. Their responsiveness, dedication, and customer service truly stood out.",
      name: 'Anit Kumar Nayak',
      badge: "Local Guide",
      initial: 'A',
      date: '',
      full: "I had a great experience working with Key2Nest Home Loan LLC! The entire mortgage process was smooth, transparent, and stress-free. The team was professional, knowledgeable, and extremely helpful throughout every step.\n\nThey took the time to explain everything clearly, answered all my questions promptly, and ensured the loan process moved forward efficiently. Their responsiveness, dedication, and customer service truly stood out.\n\nI highly recommend Key2Nest Home Loan LLC to anyone looking for a reliable and trustworthy mortgage lender. Thank you for making the home financing experience so easy and hassle-free!",
      response: "Thank you, Anit, for your thoughtful review and recommendation. We're delighted to hear that your mortgage experience felt smooth, transparent, and stress-free. Your kind words about our team mean a lot, and we truly appreciate you choosing Key2Nest Home Loans. Wishing you all the best!",
    },
    {
      stars: 5,
      id: 'srinivas-reddy',
      excerpt: "They explained every step clearly, promptly addressed all my questions, and made the loan process smooth and stress-free.",
      name: 'srinivas reddy',
      badge: null,
      initial: 'S',
      date: '',
      full: "I had a wonderful experience working with the lending team. They were extremely professional, knowledgeable, and supportive throughout the entire process. They explained every step clearly, promptly addressed all my questions, and made the loan process smooth and stress-free. Their responsiveness, transparency, and commitment to customer satisfaction were truly appreciated. I highly recommend their services to anyone looking for a reliable and trustworthy lender.",
      response: "Thank you, Srinivas, for your kind words and for trusting the Key2Nest team. We're glad our team could make each step clear, answer your questions, and help the process feel smooth and stress-free. We truly appreciate your recommendation and wish you all the best!",
    },
  ];

  /* -------------------- Reviews page wall --------------------
     /reviews builds one card per entry above (except the featured one, which
     has its own large card). Add a review to TESTIMONIALS and it appears on
     the Reviews page automatically. `excerpt` is the short text on the card;
     leave it out and the first ~220 characters of `full` are used. */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const shorten = (text) => {
    const flat = String(text).replace(/\s+/g, ' ').trim();
    if (flat.length <= 230) return flat;
    const cut = flat.slice(0, 220);
    if (!cut.includes(' ')) return cut + '…';
    return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '') + '…';
  };
  const starString = (n) => {
    const v = Math.max(0, Math.min(5, Math.round(Number(n) || 5)));
    return '★★★★★'.slice(0, v) + '☆☆☆☆☆'.slice(0, 5 - v);
  };
  const wall = document.querySelector('[data-reviews-wall]');
  const renderWall = (wall) => {
    if (!wall) return;
    const skip = wall.getAttribute('data-reviews-skip');
    const invite = wall.querySelector('.reviews-invite');
    wall.querySelectorAll('.testimonial-card').forEach((c) => c.remove());
    const entries = TESTIMONIALS.filter((t) => t.id !== skip);
    (wall.hasAttribute("data-reviews-wall") ? entries : entries.slice(0,3)).forEach((t) => {
      const stars = t.stars;
      const card = document.createElement('div');
      card.className = 'testimonial-card';
      card.setAttribute('data-testimonial-id', t.id);
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.setAttribute('aria-haspopup', 'dialog');
      card.innerHTML =
        '<span class="testimonial-quote-mark" aria-hidden="true">&ldquo;</span>' +
        '<blockquote class="testimonial-quote font-display">' + esc(t.excerpt || shorten(t.full)) + '</blockquote>' +
        '<div class="testimonial-attribution">' +
          '<span class="testimonial-initial font-display" aria-hidden="true">' + esc(t.initial || t.name.charAt(0).toUpperCase()) + '</span>' +
          '<div class="testimonial-identity">' +
            '<p class="testimonial-name">' + esc(t.name) +
              (t.badge ? ' <span class="google-local-guide">· ' + esc(t.badge) + '</span>' : '') + '</p>' +
            '<p class="testimonial-meta">' + (stars ? '<span class="testimonial-stars" aria-label="' + stars + ' out of 5 stars">' + starString(stars) + '</span> ' : '') +
            '<span class="google-badge">via Google</span></p>' +
          '</div>' +
        '</div>' +
        // The card's accessible name is its own visible text (WCAG 2.5.3); this
        // adds what activating it does.
        '<span class="k2n-sr-only">Read the full review</span>';
      wall.insertBefore(card, invite);
    });
  };
  renderWall(wall);

  /* -------------------- Live Google feed --------------------
     Expected JSON (see reviews-apps-script.gs):
       { averageRating: 5, totalReviewCount: 42,
         reviews: [{ id, name, stars, date, text, reply }] }   // newest first */
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  const niceDate = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? '' : MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  };

  /* Validate the feed before anything on the page changes. Never invent a
     number: the count/rating shown in the HTML are only replaced by values
     the feed actually states, and a malformed feed changes nothing. */
  const isISODate = (v) => typeof v === 'string' && !isNaN(new Date(v)) && /^\d{4}-\d{2}-\d{2}/.test(v);
  const normalizeFeed = (feed) => {
    if (!feed || typeof feed !== 'object' || feed.error || !Array.isArray(feed.reviews)) return null;
    const reviews = feed.reviews.filter((r) => r && typeof r === 'object' &&
      typeof r.name === 'string' && r.name.trim() &&
      typeof r.text === 'string' && r.text.trim());
    const total = Number(feed.totalReviewCount);
    const avg = Number(feed.averageRating);
    return {
      // A count is trusted only if it is a whole number the feed states and it
      // is not smaller than the reviews it actually returned.
      totalReviewCount: Number.isInteger(total) && total > 0 && total >= reviews.length ? total : null,
      averageRating: isFinite(avg) && avg >= 1 && avg <= 5 ? avg : null,
      reviews: reviews.map((r) => ({
        id: r.id, name: r.name.trim(), text: r.text,
        stars: Number.isInteger(Number(r.stars)) && r.stars >= 1 && r.stars <= 5 ? Number(r.stars) : null,
        date: isISODate(r.date) ? r.date : '',   // no date rather than a guessed one
        reply: typeof r.reply === 'string' ? r.reply : null,
      })),
    };
  };

  function setStars(node, stars) {
    node.hidden = !stars;
    node.textContent = stars ? starString(stars) : '';
    if (stars) node.setAttribute('aria-label', stars + ' out of 5 stars');
    else node.removeAttribute('aria-label');
  }

  let pendingFeed;
  const applyFeed = (raw) => {
    const feed = normalizeFeed(raw);
    if (!feed || (!feed.reviews.length && !(feed.averageRating && feed.totalReviewCount))) return false;
    if (document.querySelector('.testimonial-drawer[aria-hidden="false"]')) {
      pendingFeed = raw;
      return true;
    }

    // Rating + count, on every page that shows them — only values the feed states.
    const total = feed.totalReviewCount;
    const avg = feed.averageRating;
    if (total && avg) document.querySelectorAll('[data-reviews-count]').forEach((el) => { el.textContent = String(total); });
    if (avg && total) {
      document.querySelectorAll('[data-reviews-score]').forEach((el) => { el.textContent = avg.toFixed(1); });
      document.querySelectorAll('[data-reviews-stars]').forEach((el) => { el.textContent = starString(avg); });
      document.querySelectorAll('[data-reviews-stars-label]').forEach((el) => { el.textContent = 'Rated ' + avg.toFixed(1) + ' out of 5 stars'; });
    }

    const grid = wall || document.querySelector('#testimonials .testimonials-grid');
    const feature = document.querySelector('.testimonial-featured');
    if (!grid || !feature || !feed.reviews.length) return !!(avg && total);
    // Names aren't unique. Rebuild from this snapshot only, including edits and deletions.
    const live = feed.reviews.map((r, i) => ({
      id: 'google-' + i, name: r.name, initial: r.name.charAt(0).toUpperCase(),
      stars: r.stars, date: niceDate(r.date), full: r.text.trim(), response: r.reply
    }));
    const first = live[0];
    feature.dataset.testimonialId = first.id;
    feature.querySelector('.testimonial-featured-name').textContent = first.name;
    feature.querySelector('.testimonial-initial').textContent = first.initial;
    feature.querySelector('blockquote').textContent = shorten(first.full);
    feature.querySelector('.testimonial-featured-sub')?.remove();
    setStars(feature.querySelector('.testimonial-stars'), first.stars);
    grid.dataset.reviewsSkip = first.id;
    TESTIMONIALS.splice(0, TESTIMONIALS.length, ...live);
    renderWall(grid);
    return true;
  };
  window.K2NReviewsFeed = { normalize: normalizeFeed, url: REVIEWS_FEED_URL };

  if (REVIEWS_FEED_URL) {
    let cached = null;
    try {
      const raw = JSON.parse(sessionStorage.getItem(FEED_CACHE_KEY) || 'null');
      if (raw && Date.now() - raw.at < FEED_CACHE_MINUTES * 60000) cached = raw.feed;
    } catch (e) { /* private mode */ }
    if (cached && applyFeed(cached)) {
      document.documentElement.setAttribute('data-reviews-source', 'feed-cache');
    } else {
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), FEED_TIMEOUT_MS) : 0;
      fetch(REVIEWS_FEED_URL, { redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
        .then((res) => (res.ok ? res.json() : null))
        .then((feed) => {
          if (!applyFeed(feed)) throw new Error('invalid feed');
          document.documentElement.setAttribute('data-reviews-source', 'feed');
          try { sessionStorage.setItem(FEED_CACHE_KEY, JSON.stringify({ at: Date.now(), feed })); } catch (e) { /* ignore */ }
        })
        .catch(() => {
          // Feed unreachable, slow or malformed — the built-in list and the
          // published figures stay exactly as they are in the HTML.
          document.documentElement.setAttribute('data-reviews-source', 'fallback');
        })
        .finally(() => clearTimeout(timer));
    }
  } else {
    document.documentElement.setAttribute('data-reviews-source', 'static');
  }

  /* -------------------- Drawer -------------------- */

  const drawer = document.getElementById('testimonial-drawer');
  if (!drawer) return; // page didn't include the drawer markup

  const panel      = drawer.querySelector('.testimonial-drawer-panel');
  const overlay    = drawer.querySelector('.testimonial-drawer-overlay');
  const initialEl  = drawer.querySelector('[data-td-initial]');
  const nameEl     = drawer.querySelector('[data-td-name]');
  const badgeEl    = drawer.querySelector('[data-td-badge]');
  const dateEl     = drawer.querySelector('[data-td-date]');
  const quoteEl    = drawer.querySelector('[data-td-quote]');
  const responseEl = drawer.querySelector('[data-td-response]');
  const responseWrap = drawer.querySelector('[data-td-response-wrap]');
  const linkEl     = drawer.querySelector('[data-td-link]');
  const countEl    = drawer.querySelector('[data-td-count]');
  const prevBtn    = drawer.querySelector('[data-td-prev]');
  const nextBtn    = drawer.querySelector('[data-td-next]');
  const closeBtns  = drawer.querySelectorAll('[data-td-close]');

  let currentIndex = 0;
  let lastFocused = null;

  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  // Preserve paragraph breaks in long reviews.
  const renderParagraphs = (text) =>
    text.split(/\n+/).map((p) => `<p>${escapeHtml(p.trim())}</p>`).join('');

  function render(index) {
    const t = TESTIMONIALS[index];
    if (!t) return;
    currentIndex = index;

    initialEl.textContent = t.initial || t.name.charAt(0).toUpperCase();
    nameEl.textContent = t.name;
    // "3 days ago" is only true on the day it was copied from Google. Show a
    // date only when it is an absolute one (the live feed supplies month + year).
    dateEl.textContent = t.date && !/\bago\s*$/i.test(t.date) ? t.date : '';
    const starsEl = drawer.querySelector('.testimonial-drawer-meta .testimonial-stars');
    if (starsEl) setStars(starsEl, t.stars);
    quoteEl.innerHTML = renderParagraphs(t.full);

    if (t.badge) {
      badgeEl.textContent = '· ' + t.badge;
      badgeEl.hidden = false;
    } else {
      badgeEl.hidden = true;
    }

    if (t.response) {
      responseEl.innerHTML = renderParagraphs(t.response);
      responseWrap.hidden = false;
    } else {
      responseWrap.hidden = true;
    }

    linkEl.href = GOOGLE_PROFILE_URL;
    countEl.textContent = (index + 1) + ' of ' + TESTIMONIALS.length;
  }

  function open(id, triggerEl) {
    const index = TESTIMONIALS.findIndex((t) => t.id === id);
    if (index < 0) return;
    lastFocused = triggerEl || document.activeElement;
    render(index);
    drawer.hidden = false;
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    // Next frame so the transition class applies
    requestAnimationFrame(() => drawer.classList.add('is-open'));
    // Focus the close button for keyboard users
    setTimeout(() => drawer.querySelector('.testimonial-drawer-close')?.focus(), 60);
  }

  function close() {
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    if (pendingFeed) {
      applyFeed(pendingFeed);
      pendingFeed = null;
      if (!lastFocused?.isConnected) lastFocused = document.querySelector('.testimonial-featured');
    }
    document.body.style.overflow = '';
    setTimeout(() => {
      drawer.hidden = true;
      if (lastFocused && lastFocused.focus) lastFocused.focus();
    }, 220);
  }

  function next() { render((currentIndex + 1) % TESTIMONIALS.length); }
  function prev() { render((currentIndex - 1 + TESTIMONIALS.length) % TESTIMONIALS.length); }

  // Wire up cards: event delegation so cards added later also work.
  document.addEventListener('click', (e) => {
    const card = e.target.closest('[data-testimonial-id]');
    if (!card) return;
    // Links inside the card (e.g. "via Google" might link out one day) still work normally
    if (e.target.closest('a')) return;
    e.preventDefault();
    open(card.getAttribute('data-testimonial-id'), card);
  });

  // Keyboard accessibility on cards (Enter / Space opens, since cards are role="button")
  document.addEventListener('keydown', (e) => {
    const card = e.target.closest('[data-testimonial-id]');
    if (card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      open(card.getAttribute('data-testimonial-id'), card);
    }
    if (!drawer.classList.contains('is-open')) return;
    if (e.key === 'Escape') { close(); }
    if (e.key === 'ArrowRight') { next(); }
    if (e.key === 'ArrowLeft') { prev(); }
  });

  closeBtns.forEach((b) => b.addEventListener('click', close));
  overlay?.addEventListener('click', close);
  nextBtn?.addEventListener('click', next);
  prevBtn?.addEventListener('click', prev);
})();
