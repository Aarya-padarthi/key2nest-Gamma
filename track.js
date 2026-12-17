/* Contact and application-intent click measurement (GA4).
   One listener for every page. It reports which kind of link was used and where; it never sends the number, address,
   message or anything a visitor typed. A click is intent only: it is not a lead and not a completed application.
     contact_click    { method: phone | email | whatsapp, source }
     apply_now_click  { nmls, source }   only for Apply links that main.js / team.html do not already report */
(function () {
  'use strict';
  var seen = new WeakMap();
  function source() {
    var p = location.pathname;
    // A digital card is served at /team/<name> (the printed QR address) and at /cards/<name>/.
    if (p.indexOf('/cards/') === 0 || /^\/team\/[^/]+/.test(p)) return 'digital_card';
    if (p.indexOf('/team') === 0) return 'team_page';
    if (p === '/' || p === '/index.html') return 'home';
    return 'page';
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || typeof window.gtag !== 'function') return;
    var now = Date.now();
    if (now - (seen.get(a) || 0) < 1000) return;                 // a double tap is one click
    var href = a.getAttribute('href') || '';
    var method = href.indexOf('tel:') === 0 ? 'phone' : href.indexOf('mailto:') === 0 ? 'email'
      : /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href) ? 'whatsapp' : '';
    if (method) {
      seen.set(a, now);
      window.gtag('event', 'contact_click', { method: method, source: source() });
      return;
    }
    var apply = /^https:\/\/key2nesthomeloans\.my1003app\.com\/(\d+)\//.exec(href);
    // Team cards, the profile dialog and the team drawer report their own apply_now_click.
    if (apply && !a.onclick && !a.classList.contains('team-card-apply')) {
      seen.set(a, now);
      window.gtag('event', 'apply_now_click', { nmls: apply[1], source: source() });
    }
  }, true);
})();
