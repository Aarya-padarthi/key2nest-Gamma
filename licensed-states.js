/* =========================================================================
   Key2Nest — Licensed states: ONE list drives the whole site.

   ┌───────────────────────────────────────────────────────────────────────┐
   │ WHEN A NEW STATE LICENSE IS APPROVED: add its two-letter code to      │
   │ LICENSED below. That is the only edit needed for:                     │
   │   • the map on the homepage (state lights up, count goes up)          │
   │   • the state badges and the big number beside the map                │
   │   • every "Licensed in …" line in page bodies and footers             │
   │   • the FAQ answer, the "sixteen states" wording, the Careers stat    │
   │                                                                       │
   │ Search engines read the page <title>/<meta> tags and the JSON-LD      │
   │ blocks without running scripts, so those are plain text in the HTML   │
   │ (index.html, careers.html, terms.html) and in cards/build.py — update │
   │ them in the same change so the two never disagree.                    │
   └───────────────────────────────────────────────────────────────────────┘
   ========================================================================= */

(function () {
  'use strict';

  var LICENSED = [
    'AL', 'AR', 'AZ', 'CA', 'CO', 'CT', 'FL', 'GA',
    'IL', 'IN', 'KS', 'NJ', 'OK', 'SC', 'TN', 'TX',
  ];

  var NAMES = {
    AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
    CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia',
    HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
    KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
    MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
    MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
    NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
    OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
    SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
    VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  };

  var WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
    'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four', 'twenty-five', 'twenty-six', 'twenty-seven',
    'twenty-eight', 'twenty-nine', 'thirty'];

  // Ignore typos / duplicates so one bad entry can never break the page.
  var seen = {};
  var codes = LICENSED
    .map(function (c) { return String(c).trim().toUpperCase(); })
    .filter(function (c) { if (!NAMES[c] || seen[c]) return false; seen[c] = true; return true; })
    .sort();
  var isLicensed = seen;
  var count = codes.length;

  var joinList = function (items, oxford) {
    if (items.length < 2) return items.join('');
    if (items.length === 2) return items.join(' and ');
    return items.slice(0, -1).join(', ') + (oxford ? ', and ' : ' and ') + items[items.length - 1];
  };
  var byName = codes.map(function (c) { return NAMES[c]; }).sort();

  var TEXT = {
    abbr: joinList(codes, false),                 // "AL, AR, … TN and TX"
    names: joinList(byName, true),                // "Alabama, Arizona, …, and Texas"
    count: String(count),                         // "16"
    'count-word': WORDS[count] || String(count),  // "sixteen"
  };

  /* -------------------- Text everywhere -------------------- */
  document.querySelectorAll('[data-k2n-states]').forEach(function (el) {
    var v = TEXT[el.getAttribute('data-k2n-states')];
    if (v != null && el.textContent !== v) el.textContent = v;
  });

  /* -------------------- Homepage map -------------------- */
  var mount = document.getElementById('states-map');
  var MAP = window.K2N_US_MAP;
  if (!mount || !MAP) return;

  var SVG = 'http://www.w3.org/2000/svg';
  var el = function (tag, attrs, text) {
    var n = document.createElementNS(SVG, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  };

  // Where the two-letter label sits when the shape's centre is a poor spot.
  var LABEL_AT = {
    CA: [72, 300], FL: [790, 525], ID: [205, 175], LA: [562, 468], MI: [688, 190], OK: [455, 388],
    KY: [705, 318], VA: [820, 300], WV: [772, 292], NY: [838, 162], MN: [525, 140], HI: [322, 578],
    AK: [112, 505], TN: [672, 356], NC: [815, 345], SC: [788, 388], MS: [610, 440], WA: [128, 62],
  };
  // States too small to hold a label get a call-out off the coast instead.
  var CALLOUT = {
    VT: [856, 70], NH: [940, 92], MA: [972, 142], RI: [980, 182],
    CT: [972, 222], NJ: [952, 262], DE: [938, 302], MD: [920, 342],
  };

  var svg = el('svg', {
    viewBox: '0 0 1010 620', role: 'img', class: 'states-map-svg',
    'aria-label': 'Map of the United States. Key2Nest Home Loans is licensed in ' + TEXT.names + '.',
  });
  svg.innerHTML =
    '<defs>' +
      '<linearGradient id="k2n-gold" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#F6D96A"/><stop offset="0.55" stop-color="#D4AF37"/><stop offset="1" stop-color="#B8860F"/>' +
      '</linearGradient>' +
      '<filter id="k2n-glow" x="-20%" y="-20%" width="140%" height="140%">' +
        '<feGaussianBlur stdDeviation="7" result="b"/>' +
        '<feColorMatrix in="b" values="0 0 0 0 0.83  0 0 0 0 0.69  0 0 0 0 0.22  0 0 0 0.55 0"/>' +
      '</filter>' +
    '</defs>';

  var gGlow = el('g', { class: 'states-map-glow', filter: 'url(#k2n-glow)', 'aria-hidden': 'true' });
  var gBase = el('g', { class: 'states-map-base' });
  var gOn = el('g', { class: 'states-map-on' });
  var gLabels = el('g', { class: 'states-map-labels', 'aria-hidden': 'true' });
  var shapes = {};
  var order = 0;

  Object.keys(MAP).forEach(function (code) {
    var st = MAP[code];
    var on = !!isLicensed[code];
    var path = el('path', {
      d: st.d, 'data-state': code,
      class: 'state-shape' + (on ? ' is-licensed' : ''),
    });
    shapes[code] = path;
    if (!on) { gBase.appendChild(path); return; }

    path.style.setProperty('--i', order++);
    gGlow.appendChild(el('path', { d: st.d }));
    gOn.appendChild(path);

    var call = CALLOUT[code];
    if (call) {
      gLabels.appendChild(el('line', { x1: st.c[0], y1: st.c[1], x2: call[0] - 23, y2: call[1], class: 'state-callout-line' }));
      gLabels.appendChild(el('circle', { cx: st.c[0], cy: st.c[1], r: 2.6, class: 'state-callout-dot' }));
      gLabels.appendChild(el('rect', { x: call[0] - 23, y: call[1] - 15, width: 46, height: 30, rx: 9, class: 'state-callout-pill' }));
      gLabels.appendChild(el('text', { x: call[0], y: call[1], class: 'state-label state-label-callout' }, code));
    } else {
      var at = LABEL_AT[code] || st.c;
      gLabels.appendChild(el('text', { x: at[0], y: at[1], class: 'state-label' }, code));
    }
  });

  svg.appendChild(gGlow);
  svg.appendChild(gBase);
  svg.appendChild(gOn);
  svg.appendChild(gLabels);
  mount.textContent = '';
  mount.appendChild(svg);

  /* -------------------- Badges -------------------- */
  var chipWrap = document.getElementById('states-chips');
  var chips = {};
  if (chipWrap) {
    chipWrap.textContent = '';
    codes.forEach(function (code) {
      var li = document.createElement('li');
      li.className = 'states-chip';
      li.setAttribute('data-state', code);
      li.innerHTML = '<abbr title="' + NAMES[code] + '">' + code + '</abbr>';
      chips[code] = li;
      chipWrap.appendChild(li);
    });
  }

  /* -------------------- Hover: tooltip + cross-highlight -------------------- */
  var tip = document.createElement('div');
  tip.className = 'states-map-tip';
  tip.hidden = true;
  mount.appendChild(tip);

  var active = null;
  var setActive = function (code) {
    if (active === code) return;
    if (active) {
      shapes[active] && shapes[active].classList.remove('is-active');
      chips[active] && chips[active].classList.remove('is-active');
    }
    active = code;
    if (code) {
      shapes[code] && shapes[code].classList.add('is-active');
      chips[code] && chips[code].classList.add('is-active');
    }
  };
  var showTip = function (code, x, y) {
    tip.innerHTML = '<strong>' + NAMES[code] + '</strong><span>' +
      (isLicensed[code] ? 'Licensed' : 'Not yet licensed') + '</span>';
    tip.classList.toggle('is-licensed', !!isLicensed[code]);
    tip.hidden = false;
    var r = mount.getBoundingClientRect();
    var tx = Math.min(Math.max(x - r.left, 70), r.width - 70);
    tip.style.left = tx + 'px';
    tip.style.top = (y - r.top) + 'px';
  };
  var hideTip = function () { tip.hidden = true; setActive(null); };

  svg.addEventListener('pointermove', function (e) {
    var code = e.target && e.target.getAttribute && e.target.getAttribute('data-state');
    if (!code) { hideTip(); return; }
    setActive(code);
    showTip(code, e.clientX, e.clientY);
  });
  svg.addEventListener('pointerleave', hideTip);
  // Touch: a tap shows the name; tapping elsewhere clears it.
  document.addEventListener('pointerdown', function (e) {
    if (!svg.contains(e.target)) hideTip();
  });

  if (chipWrap) {
    chipWrap.addEventListener('pointerover', function (e) {
      var li = e.target.closest && e.target.closest('.states-chip');
      if (li) setActive(li.getAttribute('data-state'));
    });
    chipWrap.addEventListener('pointerleave', function () { setActive(null); });
  }

  /* -------------------- Light the states up on scroll -------------------- */
  var section = document.getElementById('states');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var light = function () { section && section.classList.add('is-lit'); };
  if (!section || reduce || !('IntersectionObserver' in window)) { light(); return; }
  var io = new IntersectionObserver(function (entries) {
    if (entries.some(function (en) { return en.isIntersecting; })) { light(); io.disconnect(); }
  }, { threshold: 0.25 });
  io.observe(mount);
})();
