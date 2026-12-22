'use strict';
/* End-to-end regression suite. Each block is tied to a finding in the
   December 2026 production audit (ids K2N-0xx) so a failure says what regressed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, open, settle, axeSource, BROWSER } = require('./helpers');

let browser; let BASE;
test.before(async () => { ({ browser, BASE } = await start()); });
test.after(async () => { await stop(browser); });

const PAGES = ['/', '/team', '/careers', '/reviews', '/privacy', '/terms', '/accessibility', '/licensing-disclaimer'];
const CARD_SLUGS = ['vivek', 'naveen', 'sreedhar', 'lakshmi', 'rj', 'sindhura', 'sridhar', 'imaad', 'sreenatha', 'pradeep'];
const ANCHORS = ['programs', 'states', 'calculator', 'process', 'testimonials', 'founders', 'faq', 'contact'];
const num = (s) => parseFloat(String(s).replace(/[^\d.-]/g, ''));
const text = (page, sel) => page.locator(sel).first().textContent().then((t) => t.trim());

// ---------------------------------------------------------------------------
test('routes: every page loads clean (no script errors, no missing assets)', async () => {
  for (const p of [...PAGES, ...CARD_SLUGS.map((s) => `/team/${s}`)]) {
    const s = await open(browser);
    const res = await s.page.goto(BASE + p, { waitUntil: 'load' });
    assert.equal(res.status(), 200, `${p} status`);
    await settle(s.page);
    assert.deepEqual(s.state.log.errors, [], `${p} console/page errors`);
    assert.deepEqual(s.state.log.bad, [], `${p} failed same-origin requests`);
    assert.equal(await s.page.locator('h1').count(), 1, `${p} has one h1`);
    const broken = await s.page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map((i) => i.src));
    assert.deepEqual(broken, [], `${p} broken images`);
    assert.equal(await s.page.locator('img[src=""]').count(), 0, `${p} empty img src (K2N-027)`);
    await s.ctx.close();
  }
});

test('K2N-010 / K2N-009: branded 404, internal files not served, favicon present', async () => {
  const s = await open(browser);
  for (const p of ['/this-page-does-not-exist', '/deep/unknown/path']) {
    const res = await s.page.goto(BASE + p);
    assert.equal(res.status(), 404, `${p} status`);
    assert.match(await text(s.page, 'h1'), /couldn.t find that page/i);
    assert.ok(await s.page.locator('a[href="/"]').count() >= 1, 'link home');
    const styled = await s.page.evaluate(() => getComputedStyle(document.body).fontFamily);
    assert.match(styled, /Source Sans/, `${p}: stylesheet applied at any depth`);
  }
  for (const p of ['/HANDOFF.md', '/DESIGN-SYSTEM.md', '/apps-script.gs', '/careers-apps-script.gs', '/reviews-apps-script.gs',
    '/cards/build.py', '/cards/README.md', '/tests/e2e.test.js', '/tests/package.json', '/_redirects', '/brand/key2nest-logo-plaque.png']) {
    const res = await s.ctx.request.get(BASE + p, { maxRedirects: 0 });
    assert.equal(res.status(), 404, `${p} must not be public`);
    assert.doesNotMatch(await res.text(), /SpreadsheetApp|Read this file first|import argparse|node:test/, `${p} leaks source`);
  }
  assert.equal((await s.ctx.request.get(BASE + '/favicon.ico')).status(), 200, '/favicon.ico');
  assert.equal((await s.ctx.request.get(BASE + '/llms.txt')).status(), 200, '/llms.txt');
  const r = await s.ctx.request.get(BASE + '/careers.html', { maxRedirects: 0 });
  assert.equal(r.status(), 301); assert.equal(r.headers().location, '/careers');
  await s.ctx.close();
});

// ---------------------------------------------------------------------------
const landed = async (page, id) => page.evaluate((id) => {
  const el = document.getElementById(id);
  const top = el.getBoundingClientRect().top;
  const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const nav = document.getElementById('site-nav').getBoundingClientRect().bottom;
  const atBottom = Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 2;
  return { top: Math.round(top), pad, nav: Math.round(nav), atBottom, y: Math.round(window.scrollY) };
}, id);
// Waits until the page has stopped scrolling, so the landing assertions judge
// where a navigation ended, not how fast a slow engine got there. "Stopped"
// means the position held for at least 400 ms AND 12 consecutive animation
// frames: one long (main-thread-blocked) frame mid-scroll can last 400 ms+, so
// time alone could mistake a pause for the end. Gives up after `max` ms.
const scrollSettled = (page, max = 8000) => page.evaluate((max) => new Promise((resolve) => {
  const t0 = performance.now(); let last = scrollY; let since = t0; let frames = 0;
  const tick = (now) => {
    if (scrollY !== last) { last = scrollY; since = now; frames = 0; } else frames += 1;
    if ((now - since >= 400 && frames >= 12) || now - t0 >= max) resolve(Math.round(scrollY)); else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}), max);
const assertLanded = (r, label) => {
  assert.ok(r.top >= r.nav - 1, `${label}: heading hidden under the header (${JSON.stringify(r)})`);
  assert.ok(Math.abs(r.top - r.pad) <= 6 || (r.atBottom && r.top > r.pad), `${label}: landed off target (${JSON.stringify(r)})`);
};

test('K2N-003: deep links land on their section — cold load, desktop and mobile', async () => {
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    for (const id of ANCHORS) {
      const s = await open(browser, { viewport });
      await s.page.goto(`${BASE}/#${id}`, { waitUntil: 'load' });
      await s.page.waitForTimeout(3200);
      assertLanded(await landed(s.page, id), `cold /#${id} @${viewport.width}`);
      await s.ctx.close();
    }
  }
});

test('K2N-003: cross-page links to /#section land correctly with a warm cache', async () => {
  for (const from of ['/team', '/careers', '/reviews']) {
    const s = await open(browser);
    await s.page.goto(BASE + '/', { waitUntil: 'load' });       // warm the cache
    await settle(s.page);
    for (const id of ANCHORS) {
      await s.page.goto(BASE + from, { waitUntil: 'load' });
      const link = s.page.locator(`a[href="/#${id}"]`).first();
      if (!(await link.count())) continue;
      await link.evaluate((a) => a.click());
      await s.page.waitForURL(new RegExp(`/#${id}$`));
      await s.page.waitForLoadState('load');
      await s.page.waitForTimeout(3200);
      assertLanded(await landed(s.page, id), `${from} → /#${id}`);
    }
    await s.ctx.close();
  }
});

test('K2N-003: the visitor keeps control — scrolling during load is not undone; in-page links still work', async () => {
  const s = await open(browser);
  await s.page.goto(`${BASE}/#faq`, { waitUntil: 'load' });
  await s.page.mouse.wheel(0, -900);
  await s.page.waitForTimeout(3200);
  const r = await landed(s.page, 'faq');
  assert.ok(r.top > r.pad + 200, `page snapped back after the visitor scrolled (${JSON.stringify(r)})`);
  // same-page navigation, starting from the top. The reset is instant: with the
  // site's CSS smooth scrolling a plain scrollTo(0, 0) would start an animation
  // that the first click below interrupts, so the test would not start where
  // it says it does.
  await s.page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  assert.equal(await scrollSettled(s.page), 0, 'reset to the top');
  for (const id of ['calculator', 'faq', 'programs']) {
    await s.page.locator(`#site-nav nav[aria-label="Primary"] a[href="#${id}"]`).first().evaluate((a) => a.click());
    await s.page.waitForTimeout(300); // let the smooth scroll start
    await scrollSettled(s.page);
    assertLanded(await landed(s.page, id), `in-page #${id}`);
  }
  await s.ctx.close();
});

// ---------------------------------------------------------------------------
test('K2N-017 / K2N-027: header keyboard access — dropdowns, Escape, mobile menu', async () => {
  const s = await open(browser);
  await s.page.goto(BASE + '/', { waitUntil: 'load' });
  const trigger = s.page.locator('[data-dropdown-trigger]').first();
  const item = s.page.locator('.nav-item-dropdown').first();
  await trigger.focus();
  assert.equal(await item.getAttribute('data-open'), 'true', 'focus opens the dropdown');
  await s.page.keyboard.press('Tab');
  assert.ok(await s.page.evaluate(() => document.activeElement.classList.contains('nav-dropdown-link')), 'Tab reaches the first dropdown link');
  await s.page.keyboard.press('Escape');
  assert.equal(await item.getAttribute('data-open'), 'false', 'Escape closes');
  assert.ok(await trigger.evaluate((el) => el === document.activeElement), 'focus back on trigger');
  // hover-opened panel also closes on Escape
  await s.page.locator('body').click({ position: { x: 5, y: 500 } });
  await trigger.hover();
  await s.page.waitForTimeout(250);
  assert.equal(await item.getAttribute('data-open'), 'true');
  await s.page.keyboard.press('Escape');
  await s.page.waitForTimeout(250);
  assert.equal(await item.getAttribute('data-open'), 'false', 'Escape closes a hover-opened panel');
  // focus is visible on the call button
  await s.page.locator('.header-call-btn').focus();
  await s.page.keyboard.press('Shift+Tab'); await s.page.keyboard.press('Tab');
  const outline = await s.page.locator('.header-call-btn').evaluate((el) => getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).outlineWidth);
  assert.match(outline, /solid 2px/, 'call button shows a focus ring');
  await s.ctx.close();

  const m = await open(browser, { viewport: { width: 390, height: 844 } });
  await m.page.goto(BASE + '/', { waitUntil: 'load' });
  const toggle = m.page.locator('.nav-toggle');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await toggle.getAttribute('aria-label'), 'Close menu');
  assert.ok(await m.page.locator('#mobile-nav a[href^="tel:"]').isVisible(), 'call link in the mobile menu');
  await m.page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'Escape closes the mobile menu');
  assert.equal(await toggle.getAttribute('aria-label'), 'Open menu');
  assert.ok(await m.page.locator('#mobile-nav').isHidden());
  assert.ok(await toggle.evaluate((el) => el === document.activeElement), 'focus returns to the menu button');
  await m.ctx.close();
});

// ---------------------------------------------------------------------------
const calcPage = async (opts) => {
  const s = await open(browser, { reducedMotion: true, ...opts });   // reduced motion = no number tween, values are final at once
  await s.page.goto(BASE + '/', { waitUntil: 'load' });
  await s.page.locator('#calculator').scrollIntoViewIfNeeded();
  return s;
};
const setVal = async (page, id, v) => { await page.fill('#' + id, String(v)); };
const blur = (page, id) => page.locator('#' + id).evaluate((el) => el.blur());
const tab = async (page, name) => { await page.click(`#calc-tab-${name}`); };

test('calculators: default worked examples show the verified figures', async () => {
  const s = await calcPage();
  const p = s.page;
  assert.equal(await text(p, '#p-total'), '2,398');             // $400k @ 6% / 30y
  assert.equal(await text(p, '#p-loan-amount'), '$400,000');
  await tab(p, 'afford');
  assert.equal(await text(p, '#a-out-monthly'), '3,000');
  assert.equal(await text(p, '#a-out-loan'), '500,375');
  assert.equal(await text(p, '#a-out-price'), '560,375');
  await tab(p, 'refi');
  // $320k, 28y: 7.5% → $2,281.18, 6% → $1,968.40 (40-digit decimal reference)
  assert.equal(await text(p, '#r-out-old'), '2,281');
  assert.equal(await text(p, '#r-out-new'), '1,968');
  assert.equal(await text(p, '#r-out-savings'), '313');
  await tab(p, 'extra');
  assert.equal(await text(p, '#e-out-orig-monthly'), '2,098');
  assert.equal(await text(p, '#e-out-new-monthly'), '2,398');
  assert.equal(await text(p, '#e-out-months'), '97');
  assert.equal(await text(p, '#e-out-int-saved'), '126,428', 'K2N-004: exact interest saved (was 124,647)');
  assert.equal(await text(p, '#e-out-years'), '8.1');
  await s.ctx.close();
});

test('calculators in the page agree with calc-core for varied inputs', async () => {
  const Calc = require('../calc-core.js');
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const s = await calcPage();
  const p = s.page;
  for (const [price, pct, term, rate, tax, ins, hoa, pmi] of [[325000, 5, 30, 6.75, 410, 120, 0, 135], [1250000, 25, 15, 5.5, 0, 0, 0, 0], [80000, 0, 40, 13.95, 55, 40, 300, 60], [3000000, 60, 5, 0.5, 2500, 900, 0, 0]]) {
    await setVal(p, 'p-price', price); await setVal(p, 'p-down-pct', pct); await setVal(p, 'p-term', term); await setVal(p, 'p-rate', rate);
    await setVal(p, 'p-bp-tax', tax || ''); await setVal(p, 'p-bp-ins', ins || ''); await setVal(p, 'p-bp-hoa', hoa || ''); await setVal(p, 'p-bp-pmi', pmi || '');
    const ref = Calc.payment({ price, down: price * pct / 100, ratePct: rate, years: term, tax, ins, hoa, pmi });
    assert.equal(await text(p, '#p-total'), fmt(ref.total), `payment total ${price}/${pct}%/${term}y/${rate}%`);
    assert.equal(await text(p, '#p-bp-pi'), fmt(ref.pi));
    assert.equal(await text(p, '#p-bp-total'), fmt(ref.total));
    assert.equal(await text(p, '#p-loan-amount'), '$' + fmt(ref.loan));
    assert.equal(num(await p.inputValue('#p-down-dollar')), Math.round(price * pct / 100));
  }
  await tab(p, 'afford');
  for (const [income, debts, down, housing, rate, term] of [[85000, 450, 20000, '', 7, 30], [240000, 1500, 150000, 1400, 6.25, 15], [45000, 1300, 10000, 200, 6, 30]]) {
    await setVal(p, 'a-income', income); await setVal(p, 'a-debts', debts); await setVal(p, 'a-down', down); await setVal(p, 'a-housing', housing);
    await setVal(p, 'a-rate', rate); await setVal(p, 'a-term', term);
    const ref = Calc.affordability({ income, debts, down, housing: housing || 0, ratePct: rate, years: term });
    assert.equal(await text(p, '#a-out-price'), fmt(ref.maxPrice), `afford price ${income}`);
    assert.equal(await text(p, '#a-out-monthly'), fmt(ref.maxPI));
    assert.equal(await text(p, '#a-out-loan'), fmt(ref.maxLoan));
  }
  assert.match(await text(p, '#a-out-note'), /already reach the 36% ceiling/, 'explains a zero result');
  await tab(p, 'refi');
  for (const [bal, o, n, term] of [[450000, 6.875, 5.99, 27], [150000, 4, 6.5, 12], [999000, 14, 0.5, 40]]) {
    await setVal(p, 'r-balance', bal); await setVal(p, 'r-rate-old', o); await setVal(p, 'r-rate-new', n); await setVal(p, 'r-term', term);
    const ref = Calc.refinance({ balance: bal, rateOldPct: o, rateNewPct: n, years: term });
    assert.equal(await text(p, '#r-out-old'), fmt(ref.oldMonthly)); assert.equal(await text(p, '#r-out-new'), fmt(ref.newMonthly));
    assert.equal(await text(p, '#r-out-savings'), fmt(Math.max(0, ref.savings)));
    assert.equal(await text(p, '#r-out-lifetime'), fmt(Math.max(0, ref.lifetime)));
    if (ref.savings < 0) assert.match(await text(p, '#r-out-savings-note'), /higher/);
  }
  await tab(p, 'extra');
  for (const [bal, rate, term, extra] of [[200000, 4.5, 15, 500], [900000, 7.25, 30, 1000], [350000, 6, 30, 0], [320000, 6.9, 27, 20000]]) {
    await setVal(p, 'e-balance', bal); await setVal(p, 'e-rate', rate); await setVal(p, 'e-term', term); await setVal(p, 'e-extra', extra);
    const ref = Calc.extraPayment({ balance: bal, ratePct: rate, years: term, extra });
    assert.equal(await text(p, '#e-out-int-saved'), fmt(ref.interestSaved), `interest saved ${bal}+${extra}`);
    assert.equal(await text(p, '#e-out-months'), fmt(ref.monthsSaved));
    assert.equal(await text(p, '#e-out-new-monthly'), fmt(ref.newMonthly));
    const now = new Date(); const d = new Date(now.getFullYear(), now.getMonth() + ref.newMonths, 1);
    assert.equal(await text(p, '#e-out-payoff-date'), d.toLocaleString('en-US', { month: 'long' }) + ' ' + d.getFullYear());
  }
  await s.ctx.close();
});

test('K2N-012 / K2N-013 / K2N-024: out-of-range input is never used silently', async () => {
  const s = await calcPage();
  const p = s.page;
  const note = (id) => p.locator('#' + id).evaluate((el) => (el.__k2nNote && !el.__k2nNote.hidden ? el.__k2nNote.textContent : ''));

  // negative down payment (was: loan larger than the price)
  await setVal(p, 'p-down-dollar', -50000);
  assert.equal(await text(p, '#p-loan-amount'), '$500,000');
  assert.match(await text(p, '#p-down-error'), /can.t be negative/);
  await blur(p, 'p-down-dollar');
  assert.equal(await p.inputValue('#p-down-dollar'), '0', 'field shows the value that was used');

  // down payment above the price
  await setVal(p, 'p-down-dollar', 900000);
  assert.equal(await text(p, '#p-loan-amount'), '$0');
  assert.match(await text(p, '#p-down-error'), /can.t exceed the home price/);
  await blur(p, 'p-down-dollar');
  assert.equal(await p.inputValue('#p-down-dollar'), '500000');

  // a typed dollar amount survives a price change (was: recomputed from the %)
  await setVal(p, 'p-down-dollar', 80000);
  await setVal(p, 'p-price', 640000);
  assert.equal(await p.inputValue('#p-down-dollar'), '80000');
  assert.equal(await p.inputValue('#p-down-pct'), '12.5');
  assert.equal(await text(p, '#p-loan-amount'), '$560,000');

  // down % above the maximum
  await setVal(p, 'p-down-pct', 150);
  assert.match(await note('p-down-pct'), /can.t be above 60%/);
  assert.equal(await text(p, '#p-loan-amount'), '$256,000');   // 640k × 40%
  await blur(p, 'p-down-pct');
  assert.equal(await p.inputValue('#p-down-pct'), '60');

  // term: fractional, zero and too long
  await setVal(p, 'p-term', 12.5);
  assert.match(await note('p-term'), /whole years.*13 years/);
  await blur(p, 'p-term');
  assert.equal(await p.inputValue('#p-term'), '13', 'shown = used (was: 12.5 shown, 12 used)');
  await setVal(p, 'p-term', 0);
  assert.match(await note('p-term'), /can.t be below 5 years/, 'term 0 is reported (was: silently 30)');
  await blur(p, 'p-term');
  assert.equal(await p.inputValue('#p-term'), '5');
  await setVal(p, 'p-term', 99); await blur(p, 'p-term');
  assert.equal(await p.inputValue('#p-term'), '40');

  // rate: zero and too high
  await setVal(p, 'p-rate', 0);
  assert.match(await note('p-rate'), /can.t be below 0.5%/, 'rate 0 is reported (was: silently 0.01%)');
  await setVal(p, 'p-rate', 25);
  assert.match(await note('p-rate'), /can.t be above 14%/, 'rate 25 is reported (was: silently 14%)');
  await blur(p, 'p-rate');
  assert.equal(await p.inputValue('#p-rate'), '14');
  assert.equal(await note('p-rate'), '');

  // price: one limit for the field and the formula (was 3M vs 5M)
  await setVal(p, 'p-price', 9999999);
  assert.match(await note('p-price'), /can.t be above \$3,000,000/);
  await blur(p, 'p-price');
  assert.equal(await p.inputValue('#p-price'), '3000000');

  // negative add-on
  await setVal(p, 'p-bp-tax', -200);
  assert.match(await note('p-bp-tax'), /can.t be below \$0/);
  await blur(p, 'p-bp-tax');
  assert.equal(await p.inputValue('#p-bp-tax'), '0');

  // clearing a field empties the result and it stays empty (stale-tween race)
  await setVal(p, 'p-rate', 6.5); await setVal(p, 'p-rate', '');
  await p.waitForTimeout(900);
  assert.equal(await text(p, '#p-total'), '—');
  assert.equal(await text(p, '#p-bp-total'), '—');
  assert.ok(await p.locator('#calc-panel-payment.is-calc-empty').count());

  // reset restores the worked example
  await p.click('#calc-panel-payment [data-calc-reset]');
  assert.equal(await p.inputValue('#p-price'), '500000');
  assert.equal(await p.inputValue('#p-down-pct'), '20');
  assert.equal(await text(p, '#p-total'), '2,398');
  assert.equal(await p.locator('#calc-panel-payment .calc-field-note:not([hidden])').count(), 0);
  await s.ctx.close();
});

test('calculators: stale figures never repaint with animations on (tween race)', async () => {
  const s = await open(browser);                 // animations enabled
  await s.page.goto(BASE + '/', { waitUntil: 'load' });
  await s.page.locator('#calculator').scrollIntoViewIfNeeded();
  await s.page.waitForTimeout(1200);
  for (const v of [3, 4, 5, 6.5, 7, 9.25]) await setVal(s.page, 'p-rate', v);
  await s.page.waitForTimeout(1200);
  const Calc = require('../calc-core.js');
  assert.equal(await text(s.page, '#p-total'), Math.round(Calc.monthlyPI(400000, 9.25, 30)).toLocaleString('en-US'));
  await setVal(s.page, 'p-rate', 5); await setVal(s.page, 'p-rate', '');
  await s.page.waitForTimeout(1200);
  assert.equal(await text(s.page, '#p-total'), '—');
  assert.equal(await text(s.page, '#p-donut-total'), '—');
  await s.ctx.close();
});

test('K2N-014 / K2N-005: mortgage insurance and housing costs are user-entered, never assumed', async () => {
  const s = await calcPage();
  const p = s.page;
  assert.ok(await p.locator('#p-pmi-hint').isHidden(), 'no PMI note at 20% down');
  await setVal(p, 'p-down-pct', 10);
  assert.ok(await p.locator('#p-pmi-hint').isVisible(), 'PMI note under 20% down');
  const before = num(await text(p, '#p-total'));
  await setVal(p, 'p-bp-pmi', 150);
  assert.equal(num(await text(p, '#p-total')), before + 150);
  assert.ok(await p.locator('#p-pmi-hint').isHidden(), 'note goes once PMI is entered');
  assert.doesNotMatch(await text(p, '#calculator .section-lede'), /same math your lender uses/i);
  await tab(p, 'afford');
  const price0 = num(await text(p, '#a-out-price'));
  await setVal(p, 'a-housing', 900);
  assert.equal(await text(p, '#a-out-monthly'), '2,100');
  assert.ok(num(await text(p, '#a-out-price')) < price0);
  assert.match(await text(p, '#a-out-note'), /before any taxes, insurance or HOA you have not entered/);
  await s.ctx.close();
});

test('K2N-008: calculator tabs follow the ARIA tabs pattern and results are announced', async () => {
  const s = await calcPage();
  const p = s.page;
  const selected = () => p.locator('.calc-tab[aria-selected="true"]').getAttribute('data-calc-tab');
  for (const name of ['payment', 'afford', 'refi', 'extra']) {
    assert.equal(await p.getAttribute(`#calc-panel-${name}`, 'aria-labelledby'), `calc-tab-${name}`);
    assert.equal(await p.getAttribute(`#calc-tab-${name}`, 'aria-controls'), `calc-panel-${name}`);
  }
  await p.locator('#calc-tab-payment').focus();
  await p.keyboard.press('ArrowRight');
  assert.equal(await selected(), 'afford');
  assert.ok(await p.locator('#calc-panel-afford').isVisible());
  assert.ok(await p.locator('#calc-tab-afford').evaluate((el) => el === document.activeElement));
  await p.keyboard.press('End'); assert.equal(await selected(), 'extra');
  await p.keyboard.press('ArrowRight'); assert.equal(await selected(), 'payment', 'wraps');
  await p.keyboard.press('ArrowLeft'); assert.equal(await selected(), 'extra');
  await p.keyboard.press('Home'); assert.equal(await selected(), 'payment');
  assert.equal(await p.locator('.calc-tab[tabindex="0"]').count(), 1, 'one tab stop');
  await setVal(p, 'p-rate', 7);
  await p.waitForTimeout(1000);
  const status = p.locator('#calc-status');
  assert.equal(await status.getAttribute('role'), 'status');
  assert.match(await status.textContent(), /Estimated total monthly payment \$2,661/);
  await s.ctx.close();
});

// ---------------------------------------------------------------------------
const fillContact = async (p, over = {}) => {
  await p.fill('#f-name', over.name ?? 'QA Regression Test');
  await p.fill('#f-email', over.email ?? 'qa-regression@example.com');
  await p.fill('#f-phone', over.phone ?? '(469) 555-0100');
};
const contactErrors = (p) => p.$$eval('#contact-form .form-error', (es) => Object.fromEntries(es.filter((e) => e.textContent.trim()).map((e) => [e.dataset.errorFor, e.textContent.trim()])));

test('K2N-019: Turnstile loads only when a form is near, not on every page view', async () => {
  const s = await open(browser);
  await s.page.goto(BASE + '/', { waitUntil: 'load' });
  await s.page.waitForTimeout(1500);
  assert.equal(s.state.turnstileRequests, 0, 'nothing requested from challenges.cloudflare.com at load');
  await s.page.locator('#contact-form').scrollIntoViewIfNeeded();
  await s.page.waitForFunction(() => !!window.turnstile, null, { timeout: 5000 });
  assert.ok(s.state.turnstileRequests >= 1);
  await s.page.waitForSelector('#turnstile-contact div');
  await s.ctx.close();
});

test('contact form: validation, security gate, success, failure and timeout (endpoint mocked)', async () => {
  const s = await open(browser);
  const p = s.page;
  await p.goto(BASE + '/#contact', { waitUntil: 'load' });
  await p.waitForSelector('#turnstile-contact div');
  await p.click('#contact-form .form-submit');
  assert.deepEqual(Object.keys(await contactErrors(p)).sort(), ['email', 'name', 'phone']);
  assert.equal(await p.getAttribute('#f-name', 'aria-invalid'), 'true');
  assert.equal(s.state.posts.length, 0, 'nothing sent while invalid');

  // K2N-023 edge cases
  const check = async (id, field, good, bad) => {
    for (const v of good) { await p.fill('#' + id, v); await blur(p, id); assert.equal((await contactErrors(p))[field], undefined, `${field} should accept "${v}"`); }
    for (const v of bad) { await p.fill('#' + id, v); await blur(p, id); assert.ok((await contactErrors(p))[field], `${field} should reject "${v}"`); }
  };
  await check('f-name', 'name', ["Mary-Jane O'Neil", 'José Núñez', '张伟', 'محمد علي', 'Dr. John Smith Jr.', 'Zoë'], ['J', 'John3', '<script>alert(1)</script>', '12345']);
  await check('f-email', 'email', ['a.b+tag@sub.example.co', 'x@y.io'], ['abc', 'a@b', 'a@b..com', 'a@.com', 'a b@c.com', 'a@b.c']);
  await check('f-phone', 'phone', ['4694816216', '(469) 481-6216', '+1 469.481.6216', '1-877-380-5324'], ['0000000000', '469481621x6', '12345', '1234567890', '469-081-6216', '46948162166']);

  await fillContact(p);
  s.setEndpoint({ kind: 'json', body: { ok: true }, delay: 600 });
  await p.click('#contact-form .form-submit');
  await p.waitForTimeout(150);
  assert.ok(await p.locator('#contact-form .form-submit').isDisabled(), 'button disabled while sending');
  await p.waitForSelector('#contact-form .form-success:not([hidden])');
  assert.equal(s.state.posts.length, 1, 'exactly one POST (no double submit)');
  const sent = JSON.parse(s.state.posts[0].body);
  assert.equal(sent.name, 'QA Regression Test'); assert.equal(sent.email, 'qa-regression@example.com');
  assert.ok(sent.turnstileToken, 'token included');
  assert.equal(await p.inputValue('#f-name'), '', 'form cleared after success');

  for (const mode of [{ kind: 'json', body: { ok: false, error: 'rejected' } }, { kind: 'html' }, { kind: 'abort' }]) {
    s.setEndpoint(mode);
    await fillContact(p);
    await p.waitForTimeout(120);
    await p.click('#contact-form .form-submit');
    await p.waitForSelector('#contact-form .form-failure:not([hidden])');
    assert.ok(await p.locator('#contact-form .form-success').isHidden(), `no false success on ${mode.kind}`);
    assert.ok(!(await p.locator('#contact-form .form-submit').isDisabled()), 'button usable again');
  }
  await s.ctx.close();

  // a hung endpoint must end in the failure message, not an endless spinner
  const h = await open(browser);
  await h.page.clock.install();
  await h.page.goto(BASE + '/#contact', { waitUntil: 'load' });
  await h.page.clock.runFor(500);
  await h.page.waitForSelector('#turnstile-contact div');
  await h.page.clock.runFor(200);
  h.setEndpoint({ kind: 'hang' });
  await fillContact(h.page);
  await h.page.click('#contact-form .form-submit');
  await h.page.clock.runFor(10000);
  assert.ok(await h.page.locator('#contact-form .form-submit').isDisabled(), 'still sending at 10s');
  await h.page.clock.runFor(16000);
  await h.page.waitForSelector('#contact-form .form-failure:not([hidden])');
  assert.ok(!(await h.page.locator('#contact-form .form-submit').isDisabled()), 'K2N-023: timed out and recovered');
  await h.ctx.close();
});

test('mid-page inquiry form and program-card prefill', async () => {
  const s = await open(browser);
  const p = s.page;
  await p.goto(BASE + '/', { waitUntil: 'load' });
  await p.locator('#midcap-form').scrollIntoViewIfNeeded();
  await p.waitForSelector('#turnstile-midcap div');
  await p.click('#midcap-form button[type=submit]');
  assert.match(await text(p, '#midcap-form .midcap-error'), /Please enter your name/);
  await p.fill('#midcap-form [name=name]', 'QA Regression'); await p.fill('#midcap-form [name=contact]', '0000000000');
  await p.click('#midcap-form button[type=submit]');
  assert.match(await text(p, '#midcap-form .midcap-error'), /valid email address or 10-digit phone/);
  await p.locator('#midcap-form [name=contact]').focus();
  const ring = await p.locator('#midcap-form [name=contact]').evaluate((el) => getComputedStyle(el).outlineStyle);
  assert.equal(ring, 'solid', 'K2N-017: focus ring on the mid-page inputs');
  s.setEndpoint({ kind: 'json', body: { ok: true } });
  await p.fill('#midcap-form [name=contact]', 'qa-regression@example.com');
  await p.click('#midcap-form button[type=submit]');
  await p.waitForSelector('#midcap-form .midcap-success:not([hidden])');
  assert.equal(JSON.parse(s.state.posts[0].body).email, 'qa-regression@example.com');

  const cards = p.locator('.program-card:has([data-program-cta])');
  const n = await cards.count();
  assert.ok(n >= 5);
  for (let i = 0; i < n; i++) {
    await p.selectOption('#f-loan', { index: 0 });
    const title = (await cards.nth(i).locator('.program-title').textContent()).trim();
    await cards.nth(i).locator('[data-program-cta]').evaluate((a) => a.click());
    const chosen = await p.inputValue('#f-loan');
    assert.ok(chosen && (chosen.toLowerCase().includes(title.toLowerCase()) || title.toLowerCase().includes(chosen.toLowerCase())), `program "${title}" prefilled (got "${chosen}")`);
  }
  await s.ctx.close();
});

test('K2N-015: careers interest form names the field that is wrong', async () => {
  const s = await open(browser);
  const p = s.page;
  await p.goto(BASE + '/careers', { waitUntil: 'load' });
  await p.waitForSelector('#turnstile-careers-interest div');
  const errs = () => p.$$eval('#careers-interest-form .form-error', (es) => Object.fromEntries(es.filter((e) => e.textContent.trim()).map((e) => [e.dataset.errorFor, e.textContent.trim()])));
  await p.click('.careers-interest-submit');
  assert.deepEqual(Object.keys(await errs()).sort(), ['email', 'name']);
  assert.ok(await p.locator('.careers-interest-failure').isHidden(), 'no "Couldn\'t send that" for a validation problem');
  assert.ok(await p.locator('#qi-name').evaluate((el) => el === document.activeElement), 'focus on first invalid field');
  await p.fill('#qi-name', 'QA Regression'); await p.fill('#qi-email', 'nope@'); await p.fill('#qi-phone', '123');
  await p.click('.careers-interest-submit');
  assert.deepEqual(Object.keys(await errs()).sort(), ['email', 'phone']);
  assert.equal(s.state.posts.length, 0);
  s.setEndpoint({ kind: 'json', body: { ok: true } });
  await p.fill('#qi-email', 'qa-regression@example.com'); await p.fill('#qi-phone', '');
  await p.click('.careers-interest-submit');
  await p.waitForSelector('.careers-interest-success:not([hidden])');
  const sent = JSON.parse(s.state.posts[0].body);
  assert.equal(sent.submissionType, 'interest');
  s.setEndpoint({ kind: 'abort' });
  await p.fill('#qi-name', 'QA Regression'); await p.fill('#qi-email', 'qa-regression@example.com');
  await p.waitForTimeout(120);
  await p.click('.careers-interest-submit');
  await p.waitForSelector('.careers-interest-failure:not([hidden])');
  await s.ctx.close();
});

// Submits the careers form once any scroll has finished. A failed submit
// focuses the first invalid field, which smooth-scrolls the page; clicking
// during that scroll can land on whatever is passing under the pointer.
const submitCareers = async (p) => { await scrollSettled(p); await p.click('#careers-form [type=submit]'); };

test('careers application: role panel, résumé rules, success / duplicate / failure (endpoint mocked)', async () => {
  const s = await open(browser);
  const p = s.page;
  await p.goto(BASE + '/careers', { waitUntil: 'load' });
  const roles = await p.$$eval('.role-apply-btn', (bs) => bs.map((b) => b.dataset.roleApply));
  assert.equal(roles.length, 5);
  await p.locator('details.role-card').nth(1).locator('summary').click();   // expand the role, as a visitor does
  await p.locator('.role-apply-btn').nth(1).click();
  await p.waitForSelector('#careers-form');
  assert.equal(await p.inputValue('#c-role'), roles[1]);
  await p.waitForSelector('#turnstile-careers div');
  await submitCareers(p);
  assert.equal(s.state.posts.length, 0, 'empty application is not sent');
  await p.fill('#c-name', 'QA Regression'); await p.fill('#c-email', 'qa-regression@example.com');
  await p.fill('#c-phone', '(469) 555-0100'); await p.fill('#c-location', 'Dallas, TX');
  await p.setInputFiles('#c-resume', { name: 'malware.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await submitCareers(p);
  assert.match(await text(p, '#careers-form [data-error-for="resume"]'), /PDF|Word/i);
  assert.equal(s.state.posts.length, 0);
  const pdf = { name: 'resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') };
  for (const [mode, sel] of [[{ kind: 'json', body: { ok: false, code: 'duplicate' } }, '.form-duplicate'], [{ kind: 'abort' }, '.form-failure'], [{ kind: 'json', body: { ok: true } }, '.form-success']]) {
    s.setEndpoint(mode);
    await p.setInputFiles('#c-resume', pdf);
    await p.waitForTimeout(150);
    await submitCareers(p);
    await p.waitForSelector(`#careers-form ${sel}:not([hidden])`);
  }
  const sent = JSON.parse(s.state.posts[s.state.posts.length - 1].body);
  assert.equal(sent.role, roles[1]); assert.equal(sent.resumeName, 'resume.pdf'); assert.ok(sent.resumeData.length > 4);
  assert.match(await text(p, '#careers-form .form-failure'), /admin@key2nesthomeloans\.com/, 'failure message gives a direct route');
  await s.ctx.close();
});

// ---------------------------------------------------------------------------
test('K2N-016: all ten officers — A→Z roster, contacts, NMLS links and verified Apply links', async () => {
  const s = await open(browser);
  const p = s.page;
  await p.goto(BASE + '/#founders', { waitUntil: 'load' });
  const home = await p.$$eval('.team-card', (cards) => cards.map((c) => ({
    nmls: (c.querySelector('.team-nmls').textContent.match(/\d{5,}/) || [])[0],
    href: c.querySelector('.team-card-apply')?.href, label: c.querySelector('.team-card-apply')?.textContent,
  })));
  assert.equal(home.length, 5);
  home.forEach((c) => { assert.equal(c.href, `https://key2nesthomeloans.my1003app.com/${c.nmls}/register`); assert.match(c.label, /^Apply with \S+/); });

  await p.goto(BASE + '/team', { waitUntil: 'load' });
  const roster = await p.evaluate(() => [...document.querySelectorAll('.member-card')].map((c) => c.dataset.slug));
  // Sorted by last name: Boddu, Cheedhalla, Ghouri, Jandhyam, Jasti, Kodakandla, Middhi, Purumandla, Sannidhi, Seelam.
  assert.deepEqual(roster, ['vivek', 'naveen', 'imaad', 'rj', 'lakshmi', 'pradeep', 'sreenatha', 'sindhura', 'sridhar', 'sreedhar'], 'roster is alphabetical by last name');
  const seen = new Set();
  for (const slug of roster) {
    await p.locator(`.member-card[data-slug="${slug}"]`).click();
    await p.waitForSelector('#member-drawer:not([hidden])');
    const nmls = (await text(p, '[data-drawer-nmls]')).match(/\d{5,}/)[0];
    assert.equal(await p.locator('[data-drawer-nmls] a').getAttribute('href'), `https://www.nmlsconsumeraccess.org/EntityDetails.aspx/INDIVIDUAL/${nmls}`, `${slug}: NMLS Consumer Access link`);
    const apply = p.locator('[data-drawer-apply]');
    assert.ok(await apply.isVisible(), `${slug}: Apply link shown`);
    assert.equal(await apply.getAttribute('href'), `https://key2nesthomeloans.my1003app.com/${nmls}/register`, `${slug}: Apply link uses their own NMLS`);
    assert.equal(await apply.getAttribute('target'), '_blank'); assert.match(await apply.getAttribute('rel'), /noopener/);
    assert.match(await apply.textContent(), /^Apply with \S+/);
    assert.ok(await p.locator('#member-drawer a[href^="tel:+1"]').first().isVisible(), `${slug}: click-to-call`);
    assert.ok(await p.locator('#member-drawer a[href$="@key2nesthomeloans.com"][href^="mailto:"]').first().isVisible(), `${slug}: email`);
    const photoUrl = await p.locator(`.member-card[data-slug="${slug}"] img`).evaluate(i => i.src);
    await p.waitForFunction(src => {
      const img = document.querySelector('[data-drawer-photo]');
      return img.src === src && img.complete && img.currentSrc === src;
    }, photoUrl, { timeout: 15000 });
    assert.ok(await p.locator('[data-drawer-photo]').evaluate((i) => i.naturalWidth > 0), `${slug}: portrait loads`);
    if (slug === 'sreenatha') {
      assert.equal(nmls, '2798284');
      assert.equal(await p.locator('[data-drawer-bio] p:visible').count(), 2);
      assert.match(await text(p, '[data-drawer-bio]'), /known as Sree/);
      assert.ok(await p.locator('#member-drawer a[href="https://wa.me/19195253085"]').isVisible());
      assert.match(await text(p, '#member-drawer'), /Sreenatha Reddy Middhi[\s\S]*Mortgage Loan Originator/);
      assert.ok(await p.locator('#member-drawer a[href="tel:+19195253085"]').isVisible());
      assert.match(await text(p, '#member-drawer a[href="tel:+19195253085"]'), /\+1 \(919\) 525-3085/);
      assert.ok(await p.locator('#member-drawer a[href="mailto:middhis@key2nesthomeloans.com"]').isVisible());
      assert.equal(await apply.textContent(), 'Apply with Sreenatha');
    }
    if (slug === 'pradeep') {
      assert.equal(nmls, '2903483');
      assert.match(await text(p, '[data-drawer-bio]'), /licensed in Florida/);
      for (const href of ['https://wa.me/16098204162','tel:+16098204162','mailto:pkodakandla@key2nesthomeloans.com']) {
        assert.ok(await p.locator('#member-drawer a[href="'+href+'"]').isVisible());
      }
    }
    seen.add(nmls);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#member-drawer', { state: 'hidden' });
  }
  assert.equal(seen.size, 10, 'ten distinct NMLS IDs');
  await s.ctx.close();
});

test('digital business cards: every officer — contacts, vCard download, QR code, Apply link', async () => {
  const s = await open(browser);
  const p = s.page;
  const nmlsSeen = new Set();
  for (const slug of CARD_SLUGS) {
    const res = await p.goto(BASE + `/team/${slug}`, { waitUntil: 'load' });
    assert.equal(res.status(), 200, `/team/${slug}`);
    const name = await text(p, 'h1');
    const ld = JSON.parse(await p.locator('script[type="application/ld+json"]').first().textContent());
    assert.equal(ld.name, name, `${slug}: structured data names the officer`);
    const nmls = ld.identifier.match(/\d{5,}/)[0]; nmlsSeen.add(nmls);
    assert.equal(await p.locator('a.apply-primary').getAttribute('href'), `https://key2nesthomeloans.my1003app.com/${nmls}/register`, `${slug}: card Apply link`);
    assert.equal(await p.locator('a[href^="tel:"]').first().getAttribute('href'), 'tel:' + ld.telephone, `${slug}: call`);
    assert.equal(await p.locator('a[href^="mailto:"]').first().getAttribute('href'), 'mailto:' + ld.email, `${slug}: email`);
    assert.ok(await p.locator('img').first().evaluate((i) => i.complete && i.naturalWidth > 0), `${slug}: portrait loads`);
    if (slug === 'sreenatha') {
      assert.ok(await p.locator('a[href="https://wa.me/19195253085"]').isVisible());
    }
    const vcfHref = await p.locator('a.save').getAttribute('href');
    assert.equal(vcfHref, `/cards/vcards/${slug}.vcf`);
    const vcf = await (await p.request.get(BASE + vcfHref)).text();
    assert.match(vcf, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n/, `${slug}: vCard 3.0 with CRLF lines`);
    assert.match(vcf, /END:VCARD\r\n$/);
    assert.ok(vcf.includes(`FN:${name}\r\n`), `${slug}: vCard name`);
    assert.ok(vcf.includes(`TEL;TYPE=CELL,VOICE:${ld.telephone}\r\n`), `${slug}: vCard phone`);
    assert.ok(vcf.includes(`EMAIL;TYPE=WORK,INTERNET:${ld.email}\r\n`), `${slug}: vCard email`);
    assert.ok(vcf.includes(`URL:https://key2nesthomeloans.com/team/${slug}\r\n`), `${slug}: vCard links back to the card`);
    assert.ok(vcf.includes(`NOTE:NMLS #${nmls} `), `${slug}: vCard NMLS`);
    const photo = vcf.match(/^PHOTO;ENCODING=b;TYPE=([A-Z]+):/m);
    if (photo) assert.ok(['JPEG', 'PNG'].includes(photo[1]), `${slug}: vCard photo is JPEG/PNG, which contact apps accept`);
    for (const ext of ['svg', 'png']) {
      const qr = await p.request.get(BASE + `/cards/qr/${slug}.${ext}`);
      assert.equal(qr.status(), 200, `${slug}: QR ${ext}`);
    }
  }
  assert.equal(nmlsSeen.size, CARD_SLUGS.length, 'each card carries its own NMLS ID');
  // The QR sheet and the card index list every officer.
  await p.goto(BASE + '/cards/qr-sheet.html', { waitUntil: 'load' });
  const urls = await p.$$eval('.qr-url', (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual([...urls].sort(), CARD_SLUGS.map((x) => `https://key2nesthomeloans.com/team/${x}`).sort());
  await p.goto(BASE + '/cards/', { waitUntil: 'load' });
  const listed = await p.$$eval('a[href^="./"] code', (els) => els.map((e) => e.textContent.trim().replace('/', '')));
  assert.deepEqual([...listed].sort(), [...CARD_SLUGS].sort());
  await s.ctx.close();
});

test('licensing disclosures fit mobile and work without JavaScript', async () => {
  const s = await open(browser, {js:false,viewport:{width:360,height:740}});
  const p = s.page;
  await p.goto(BASE + '/licensing-disclaimer');
  assert.equal(await p.locator('.licenses .record:visible').count(),18);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await text(p,'#license-pa .license-number'),'124402');
  assert.equal(await text(p,'#license-ky .license-number'),'MB958232');
  assert.ok(await p.locator('#license-az .az-branch').isVisible());
  await s.ctx.close();
});

test('licensing directory: 18 states, search by name or code, permanently visible disclosures', async () => {
  const s = await open(browser);
  const p = s.page;
  await p.goto(BASE + '/licensing-disclaimer', { waitUntil: 'load' });
  const visible = () => p.$$eval('.licenses article', (ds) => ds.filter((d) => !d.hidden).map((d) => d.dataset.state));
  const status = () => text(p, '#lookup output');
  assert.ok(await p.locator('#lookup').isVisible(), 'search is offered when JavaScript runs');
  assert.equal((await visible()).length, 18); assert.equal(await status(), '18 states');
  assert.ok((await visible()).includes('IL'), 'Illinois is listed');
  assert.equal(await p.locator('label[for="state-search"]').count(), 1, 'search field is labelled');
  await p.fill('#state-search', 'ky');
  assert.deepEqual(await visible(), ['KY']);
  await p.fill('#state-search', 'tx');
  assert.deepEqual(await visible(), ['TX'], 'exact code'); assert.equal(await status(), '1 state');
  await p.fill('#state-search', 'in');
  assert.deepEqual(await visible(), ['IN'], 'a code wins over a name fragment');
  await p.fill('#state-search', 'carolina');
  assert.deepEqual(await visible(), ['SC'], 'name fragment');
  await p.fill('#state-search', 'ARIZONA');
  assert.deepEqual(await visible(), ['AZ'], 'case-insensitive');
  await p.fill('#state-search', 'zz');
  assert.deepEqual(await visible(), []); assert.match(await status(), /No match/);
  await p.fill('#state-search', '');
  assert.equal((await visible()).length, 18, 'clearing the search restores every state');
  assert.equal(await p.locator('.licenses details, .licenses summary').count(), 0);
  assert.equal(await p.locator('.licenses .record:visible').count(), 18);
  await p.fill('#state-search','pa');
  assert.deepEqual(await visible(), ['PA']);
  assert.equal(await text(p,'#license-pa .license-number'),'124402');
  await p.fill('#state-search','');
  const socials = p.locator('.footer-socials a');
  assert.equal(await socials.count(), 2);
  assert.ok(await socials.evaluateAll(links => links.every(link =>
    link.clientWidth >= 44 && link.clientHeight >= 44 && link.querySelector('svg').clientWidth >= 22)));
  const az = p.locator('#license-az');
  assert.ok(await az.locator('.record').isVisible());
  assert.match(await text(p, '#license-az .record'), /BK-2018389[\s\S]*2120 Prairie Dr, #903, Prosper, TX 75078/);
  assert.deepEqual(await az.locator('.az-branch p').allInnerTexts(), ['BK-BR-2018390', '21610 W Hillcrest Blvd, Buckeye, AZ 85396']);
  const records = await p.$$eval('.licenses .record', rows => rows.map(row => ({
    address: row.querySelector('.company-fields > div:last-of-type p').textContent,
    regulator: row.lastElementChild.textContent.trim().replace(/\s+/g, ' '),
    name: row.lastElementChild.querySelector('a[href^="https://"]').textContent,
  })));
  assert.equal(records.length, 18);
  for (const row of records) {
    assert.equal(row.address, '2120 Prairie Dr, #903, Prosper, TX 75078');
    assert.equal(row.regulator, 'Regulator ' + row.name);
  }
  await s.ctx.close();
});

test('homepage interactions: FAQ, testimonial drawer, founder profile, states map, office map', async () => {
  const s = await open(browser);
  const p = s.page;
  await p.goto(BASE + '/', { waitUntil: 'load' });
  await settle(p);
  const faqs = p.locator('#faq details.faq-item');
  assert.equal(await faqs.count(), 6);
  for (let i = 0; i < 6; i++) { await faqs.nth(i).locator('summary').click(); assert.ok(await faqs.nth(i).evaluate((d) => d.open)); }
  assert.match(await faqs.first().textContent(), /eighteen states/);
  assert.equal(await p.locator('[data-k2n-states="count"]').first().textContent(), '18');
  assert.deepEqual(await p.locator('.states-legend-item').allTextContents(), ['Licensed']);
  assert.equal(await p.locator('.states-legend-swatch.is-on').count(), 1);
  assert.equal(await p.locator('#states .state-shape.is-licensed').count(),18);
  assert.equal(await p.locator('#states .state-shape.is-licensed[data-state="KY"]').count(),1);
  assert.equal(await p.locator('.states-chip abbr[title="Kentucky"]').count(),1);
  assert.equal(await p.locator('.states-chip abbr[title="Pennsylvania"]').count(),1);
  assert.ok(await p.locator('#states svg path, #states svg g').count() > 20, 'state map drawn');
  await p.locator('.testimonial-card').first().click();
  await p.waitForSelector('.testimonial-drawer.is-open');
  assert.doesNotMatch(await p.locator('.testimonial-drawer [data-td-date]').textContent(), /ago/, 'K2N-018: no stale relative dates');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('.testimonial-drawer.is-open'));
  await p.locator('.team-card .team-card-hint').first().click();
  await p.waitForSelector('#team-modal.is-open');
  assert.match(await p.locator('#tm-apply').getAttribute('href'), /my1003app\.com\/\d+\/register$/);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#team-modal', { state: 'hidden' });
  assert.match(await p.locator('.contact-map-frame').getAttribute('src'), /google\.com\/maps/);
  assert.match(await p.locator('.contact-map-link').getAttribute('href'), /google\.com\/maps\/dir/);
  await s.ctx.close();
});

// ---------------------------------------------------------------------------
test('K2N-011: no horizontal scrolling and the menu button stays on screen, 320px to 1920px, both themes', async () => {
  const widths = [[320, 640], [360, 740], [390, 844], [768, 1024], [1024, 768], [1366, 900], [1920, 1080], [844, 390]];
  for (const theme of ['dark', 'light']) {
    for (const [width, height] of widths) {
      const s = await open(browser, { viewport: { width, height }, theme });
      for (const path of ['/', '/team', '/careers', '/reviews', '/privacy', '/team/rj', '/no-such-page']) {
        await s.page.goto(BASE + path, { waitUntil: 'load' });
        await settle(s.page);
        const r = await s.page.evaluate(() => {
          const t = document.querySelector('.nav-toggle');
          const b = t && getComputedStyle(t).display !== 'none' ? t.getBoundingClientRect() : null;
          return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, toggleRight: b ? b.right : null, theme: document.documentElement.dataset.theme };
        });
        assert.ok(r.sw <= r.cw, `${path} @${width} ${theme}: page is ${r.sw - r.cw}px wider than the screen`);
        if (r.toggleRight !== null) assert.ok(r.toggleRight <= r.cw, `${path} @${width}: menu button cut off`);
        if (!path.startsWith('/team/')) assert.equal(r.theme, theme, `${path}: theme applied`);
      }
      await s.ctx.close();
    }
  }
});

test('K2N-017: axe finds no WCAG A/AA violations, both themes', { skip: !axeSource() && 'axe-core not installed' }, async () => {
  const src = axeSource();
  for (const theme of ['dark', 'light']) {
    for (const path of [...PAGES, '/team/vivek', '/no-such-page']) {
      const s = await open(browser, { theme, reducedMotion: true });
      await s.page.goto(BASE + path, { waitUntil: 'load' });
      await settle(s.page);
      await s.page.evaluate(src);
      const res = await s.page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }));
      const v = res.violations.map((x) => `${x.id} ×${x.nodes.length}: ${x.nodes[0].target.join(' ')}`);
      assert.deepEqual(v, [], `${path} (${theme})`);
      await s.ctx.close();
    }
  }
});

test('K2N-017: small print meets 4.5:1 in the light theme', async () => {
  const s = await open(browser, { theme: 'light', reducedMotion: true });
  await s.page.goto(BASE + '/', { waitUntil: 'load' });
  await settle(s.page);
  const ratios = await s.page.evaluate(() => {
    const parse = (c) => c.match(/[\d.]+/g).map(Number);
    const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] > 0.95) return c; } return [255, 255, 255]; };
    return ['.calc-disclaimer-global', '.footer-disclosure', '.contact-card-label'].map((sel) => {
      const el = document.querySelector(sel); const bg = bgOf(el); const fg = parse(getComputedStyle(el).color);
      const a = fg.length > 3 ? fg[3] : 1; const mix = fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
      const [l1, l2] = [lum(mix), lum(bg)].sort((x, y) => y - x);
      return [sel, +((l1 + 0.05) / (l2 + 0.05)).toFixed(2)];
    });
  });
  ratios.forEach(([sel, r]) => assert.ok(r >= 4.5, `${sel} contrast ${r}:1`));
  await s.ctx.close();
});

// ---------------------------------------------------------------------------
test('K2N-020: content is visible without JavaScript, and when main.js or the CDN fails', async () => {
  const visible = (page) => page.evaluate(() => {
    const els = [...document.querySelectorAll('[data-reveal], .hero-line-inner')];
    return { total: els.length, hidden: els.filter((el) => el.closest('[hidden]') === null && parseFloat(getComputedStyle(el).opacity) < 0.99).length };
  });
  const nojs = await open(browser, { js: false });
  for (const path of ['/', '/team', '/reviews']) {
    await nojs.page.goto(BASE + path, { waitUntil: 'load' });
    const r = await visible(nojs.page);
    assert.equal(r.hidden, 0, `${path} without JS: ${r.hidden}/${r.total} blocks invisible`);
  }
  assert.match(await nojs.page.locator('body').textContent(), /Google reviews/);
  await nojs.ctx.close();

  const blocked = await open(browser, { block: [/\/main\.js/] });
  await blocked.page.goto(BASE + '/', { waitUntil: 'load' });
  await blocked.page.waitForTimeout(4600);
  const r = await visible(blocked.page);
  assert.ok(r.total > 40);
  assert.equal(r.hidden, 0, `main.js blocked: ${r.hidden}/${r.total} blocks still invisible after the failsafe`);
  await blocked.ctx.close();

  const noCdn = await open(browser, { block: [/cdn\.jsdelivr\.net/] });
  await noCdn.page.goto(BASE + '/', { waitUntil: 'load' });
  await noCdn.page.waitForTimeout(2000);
  const c = await visible(noCdn.page);
  assert.equal(c.hidden, 0, `GSAP CDN blocked: ${c.hidden}/${c.total} blocks invisible`);
  assert.equal(await text(noCdn.page, '#p-total'), '2,398', 'calculators work without the CDN');
  await noCdn.ctx.close();

  const ts = await open(browser, { turnstile: 'block' });
  await ts.page.goto(BASE + '/#contact', { waitUntil: 'load' });
  // Precondition, not a sleep: the (blocked) Turnstile script has actually failed.
  await ts.page.waitForFunction(() => window.__k2nTs && window.__k2nTs.failed === true, null, { timeout: 15000 });
  await fillContact(ts.page);
  assert.deepEqual(await ts.page.$$eval('#f-name, #f-email, #f-phone', (els) => els.map((e) => e.value.length > 0)), [true, true, true], 'contact fields filled');
  await ts.page.click('#contact-form .form-submit');
  await ts.page.waitForFunction(() => (document.querySelector('#contact-form [data-error-for="turnstile"]')?.textContent || '').trim().length > 0
    || document.querySelector('#contact-form .is-invalid'), null, { timeout: 5000 }).catch(() => {});
  assert.deepEqual(await contactErrors(ts.page), { turnstile: await text(ts.page, '#contact-form [data-error-for="turnstile"]') }, 'only the security-check error is shown');
  assert.match(await text(ts.page, '#contact-form [data-error-for="turnstile"]'), /security check could not load/i);
  assert.equal(ts.state.posts.length, 0);
  await ts.ctx.close();
});

test('reduced motion: nothing animates, everything is shown', async () => {
  const s = await open(browser, { reducedMotion: true });
  await s.page.goto(BASE + '/', { waitUntil: 'load' });
  await s.page.waitForTimeout(600);
  const hidden = await s.page.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((el) => !el.closest('[hidden]') && parseFloat(getComputedStyle(el).opacity) < 0.99).length);
  assert.equal(hidden, 0);
  assert.equal(await s.page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
  await s.ctx.close();
});

test('theme: toggle switches, persists across pages and reloads', async () => {
  const s = await open(browser);
  await s.page.goto(BASE + '/', { waitUntil: 'load' });
  const before = await s.page.evaluate(() => document.documentElement.dataset.theme);
  await s.page.click('.theme-toggle');
  const after = await s.page.evaluate(() => document.documentElement.dataset.theme);
  assert.notEqual(after, before);
  for (const path of ['/team', '/careers', '/privacy', '/']) {
    await s.page.goto(BASE + path, { waitUntil: 'load' });
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.theme), after, `${path} keeps the chosen theme`);
  }
  await s.ctx.close();
});

test('careers: endpoint health check shows a fallback notice only when the endpoint is down', async () => {
  for (const [mode, expectVisible] of [[{ kind: 'abort' }, true], [{ kind: 'html' }, true], [{ kind: 'json', body: { ok: false } }, true], [{ kind: 'json', body: { ok: true, service: 'key2nest-careers' } }, false]]) {
    const s = await open(browser, {});
    s.state.endpoint = mode;
    await s.page.goto(BASE + '/careers', { waitUntil: 'domcontentloaded' });
    const ok = await s.page.evaluate(() => window.K2NCareersHealth());
    assert.equal(ok, !expectVisible, `health result for ${JSON.stringify(mode)}`);
    const shown = await s.page.$$eval('.careers-endpoint-notice', (els) => els.map((e) => !e.hidden));
    assert.ok(shown.length >= 2, 'notice present in both careers forms');
    assert.ok(shown.every((v) => v === expectVisible), `notice visibility for ${JSON.stringify(mode)}`);
    assert.equal(s.state.gets.length, 1, 'exactly one health GET');
    assert.equal(s.state.posts.length, 0, 'no POST');
    await s.ctx.close();
  }
});

test('live Google reviews update featured card, rating, text and drawer on both pages', async () => {
  for (const path of ['/', '/reviews']) {
    const s = await open(browser);
    const p = s.page;
    s.state.endpoint = {kind:'json',body:{averageRating:3.8,totalReviewCount:9,
      reviews:Array.from({length:6},(_,i)=>({name:'Same Name',text:'Updated <b>review</b> '+i,stars:i===0?2:4,reply:'Reply '+i}))}};
    await s.ctx.route(BASE + path, async r => {
      const res = await r.fetch();
      return r.fulfill({response:res,body:(await res.text()).replace('</head>',
        '<meta name="k2n-reviews-feed" content="https://script.google.com/macros/s/TEST_FEED/exec"></head>')});
    });
    await p.goto(BASE+path);
    await p.waitForSelector('html[data-reviews-source="feed"]');
    assert.equal(await text(p,'[data-reviews-score]'),'3.8');
    assert.equal(await text(p,'[data-reviews-count]'),'9');
    assert.equal(await text(p,'.testimonial-featured blockquote'),'Updated <b>review</b> 0');
    assert.equal(await text(p,'.testimonial-featured .testimonial-stars'),'★★☆☆☆');
    assert.equal(await p.locator('.testimonial-card').count(),path==='/'?3:5);
    await p.locator('.testimonial-card').first().click();
    assert.equal(await text(p,'[data-td-response]'),'Reply 1');
    await s.ctx.close();
  }
});

test('reviews feed: success, failure, malformed and partial feeds never fabricate figures', async () => {
  const FEED = 'https://script.google.com/macros/s/TEST_FEED/exec';
  const cases = [
    ['valid', { kind: 'json', body: { averageRating: 4.9, totalReviewCount: 57, reviews: [
      { id: 'a', name: 'Test Reviewer', stars: 5, date: '2026-11-02T10:00:00Z', text: 'Feed review text one.', reply: null },
      { id: 'b', name: 'Second Reviewer', stars: 4, date: 'yesterday', text: 'Feed review text two.' }] } },
      { count: '57', score: '4.9', source: 'feed', wallHas: 'Feed review text one.' }],
    ['unreachable', { kind: 'abort' }, { count: '42', score: '5.0', source: 'fallback', wallHas: null }],
    ['server error', { kind: 'html' }, { count: '42', score: '5.0', source: 'fallback', wallHas: null }],
    ['malformed', { kind: 'json', body: { reviews: 'nope', totalReviewCount: 'lots' } }, { count: '42', score: '5.0', source: 'fallback', wallHas: null }],
    ['no stated count', { kind: 'json', body: { reviews: [{ name: 'Only One', text: 'Just one review.' }] } },
      { count: '42', score: '5.0', source: 'feed', wallHas: 'Just one review.' }],
    ['count below returned reviews', { kind: 'json', body: { totalReviewCount: 1, averageRating: 9, reviews: [{ name: 'A', text: 'x' }, { name: 'B', text: 'y' }] } },
      { count: '42', score: '5.0', source: 'feed', wallHas: null }],
  ];
  for (const [label, mode, want] of cases) {
    const s = await open(browser, {});
    s.state.endpoint = mode;
    await s.ctx.route(new RegExp('/reviews$'), async (r) => {
      const res = await r.fetch();
      const body = (await res.text()).replace('</head>', `<meta name="k2n-reviews-feed" content="${FEED}"></head>`);
      return r.fulfill({ response: res, body });
    });
    await s.page.goto(BASE + '/reviews', { waitUntil: 'load' });
    await s.page.waitForFunction(() => /^(feed|fallback)$/.test(document.documentElement.getAttribute('data-reviews-source') || ''), null, { timeout: 15000 });
    const got = await s.page.evaluate(() => ({
      count: document.querySelector('[data-reviews-count]').textContent.trim(),
      score: document.querySelector('[data-reviews-score]').textContent.trim(),
      source: document.documentElement.getAttribute('data-reviews-source'),
      wall: document.querySelector('#reviews').textContent,
      cards: document.querySelectorAll('#reviews [data-testimonial-id]').length,
    }));
    assert.equal(got.count, want.count, `${label}: count`);
    assert.equal(got.score, want.score, `${label}: score`);
    assert.equal(got.source, want.source, `${label}: source`);
    if (want.wallHas) assert.ok(got.wall.includes(want.wallHas), `${label}: live review rendered`);
    assert.ok(got.cards >= 1, `${label}: wall never empty`);
    assert.ok(!/ago\b/.test(got.wall), `${label}: no relative dates`);
    await s.ctx.close();
  }
  // No feed configured (production default): static list, figures untouched, no request made.
  const s = await open(browser, {});
  await s.page.goto(BASE + '/reviews', { waitUntil: 'load' });
  assert.equal(await s.page.getAttribute('html', 'data-reviews-source'), 'static');
  assert.equal(s.state.gets.length + s.state.posts.length, 0, 'no feed request when unconfigured');
  await s.ctx.close();
});

test('hover effects never crash the renderer (team photos, licence map)', async () => {
  // Regression: animating filter + transform together on the team photos
  // crashed WebKit within 1–2 hovers.
  for (const [path, sel] of [['/team', '.member-card'], ['/#states', '.state-shape.is-licensed'], ['/#founders', '.team-card']]) {
    const s = await open(browser);
    let crashed = false;
    s.page.on('crash', () => { crashed = true; });
    await s.page.goto(BASE + path, { waitUntil: 'load' });
    await s.page.waitForSelector(sel, { state: 'attached' });
    const els = await s.page.$$(sel);
    assert.ok(els.length > 0, `${path}: ${sel} present`);
    for (let round = 0; round < 2 && !crashed; round++) {
      for (const el of els.slice(0, 16)) {
        if (crashed) break;
        await el.hover({ timeout: 5000, force: true }).catch(() => {});
        await s.page.waitForTimeout(120);
      }
    }
    assert.equal(crashed, false, `${path}: renderer crashed while hovering ${sel}`);
    assert.ok(await s.page.evaluate(() => document.readyState === 'complete'), `${path}: page alive`);
    await s.ctx.close();
  }
});

test(`engine under test: ${BROWSER}`, () => {});

// ---------------------------------------------------------------------------
test('measurement: contact and Apply clicks are reported once, by kind, with no contact detail', async () => {
  const events = (page) => page.evaluate(() => (window.dataLayer || []).filter((a) => a[0] === 'event').map((a) => [a[1], a[2]]));
  const click = (page, sel, times = 1) => page.evaluate(([q, n]) => {
    const a = document.querySelector(q);
    if (!a) return false;
    a.addEventListener('click', (e) => e.preventDefault());      // measure the click without leaving the page
    for (let i = 0; i < n; i += 1) a.click();
    return true;
  }, [sel, times]);

  let s = await open(browser);
  await s.page.goto(`${BASE}/team/vivek`, { waitUntil: 'load' });                    // the address behind the printed QR codes
  for (const sel of ['a[href^="tel:"]', 'a[href^="mailto:"]', 'a[href^="https://wa.me/"]']) assert.ok(await click(s.page, sel), `card has ${sel}`);
  assert.ok(await click(s.page, 'a[href*="my1003app.com"]', 2), 'card has an Apply link');           // a double tap
  let got = await events(s.page);
  assert.deepEqual(got, [
    ['contact_click', { method: 'phone', source: 'digital_card' }],
    ['contact_click', { method: 'email', source: 'digital_card' }],
    ['contact_click', { method: 'whatsapp', source: 'digital_card' }],
    ['apply_now_click', { nmls: '2331676', source: 'digital_card' }],
  ]);
  assert.doesNotMatch(JSON.stringify(got), /@|\+?\d{10,}/, 'no address or phone number is sent');
  assert.deepEqual(s.state.log.errors, []);
  await s.ctx.close();

  for (const [path, source] of [['/cards/vivek/', 'digital_card'], ['/team', 'team_page']]) {
    s = await open(browser);
    await s.page.goto(BASE + path, { waitUntil: 'load' });
    assert.ok(await click(s.page, 'a[href^="tel:"]'), `${path} has a phone link`);
    assert.deepEqual((await events(s.page)).filter((e) => e[0] === 'contact_click'), [['contact_click', { method: 'phone', source }]], path);
    await s.ctx.close();
  }

  s = await open(browser);
  await s.page.goto(`${BASE}/`, { waitUntil: 'load' });
  await settle(s.page);
  assert.ok(await click(s.page, 'a[href^="tel:"]'));
  assert.ok(await click(s.page, 'a.team-card-apply'), 'home has a team-card Apply link');
  got = await events(s.page);
  assert.deepEqual(got.filter((e) => e[0] === 'contact_click'), [['contact_click', { method: 'phone', source: 'home' }]]);
  const applies = got.filter((e) => e[0] === 'apply_now_click');
  assert.equal(applies.length, 1, 'a team-card Apply click is reported once, by its own handler');
  assert.equal(applies[0][1].source, 'team_card');
  assert.equal(got.filter((e) => e[0] === 'generate_lead').length, 0, 'a click is never reported as a lead');
  await s.ctx.close();
});
