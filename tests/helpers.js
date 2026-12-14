'use strict';
/* Shared browser-test plumbing. SAFETY: every context created here intercepts
   the Google Apps Script form endpoints, blocks analytics and (by default)
   swaps Cloudflare Turnstile for a stub — the tests can never create a lead,
   an application or an email, whichever site BASE points at. */
const path = require('path');
const playwright = require('playwright');

const BROWSER = process.env.BROWSER || 'chromium';
let server = null;
let BASE = process.env.BASE ? process.env.BASE.replace(/\/$/, '') : null;

const TS_STUB = `window.turnstile={_n:0,_c:{},render(s,o){const id='w'+(++this._n);this._c[id]=o;const d=document.createElement('div');d.textContent='[turnstile stub]';(typeof s==='string'?document.querySelector(s):s).appendChild(d);setTimeout(()=>o.callback&&o.callback('STUB_TOKEN_'+id),30);return id},reset(id){const o=this._c[id];o&&setTimeout(()=>o.callback&&o.callback('STUB_TOKEN_R_'+id),30)},remove(id){delete this._c[id]},getResponse(){return 'STUB'}};window.k2nTurnstileInit&&window.k2nTurnstileInit();`;

const start = async () => {
  if (!BASE) {
    const { create } = require('./server.js');
    server = create();
    await new Promise((res) => server.listen(0, '127.0.0.1', res));
    BASE = `http://127.0.0.1:${server.address().port}`;
  }
  const browser = await playwright[BROWSER].launch();
  return { browser, BASE };
};
const stop = async (browser) => {
  await browser?.close();
  if (server) await new Promise((res) => server.close(res));
};

/* opts: viewport, theme ('dark'|'light'), js (false = JavaScript disabled),
   turnstile ('stub' | 'block' | 'real'), block (array of URL regexes to abort) */
const open = async (browser, opts = {}) => {
  const ctx = await browser.newContext({
    viewport: opts.viewport || { width: 1366, height: 900 },
    javaScriptEnabled: opts.js !== false,
    reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference',
    colorScheme: opts.theme === 'light' ? 'light' : 'dark',
    // Firefox and WebKit keep their own certificate stores and do not trust a
    // TLS-intercepting egress proxy's CA (sandboxed CI). Only in that case,
    // accept the proxy's certificate so CDN scripts load as they do for users.
    ignoreHTTPSErrors: BROWSER !== 'chromium' && !!(process.env.HTTPS_PROXY || process.env.https_proxy),
  });
  const state = { posts: [], gets: [], endpoint: { kind: 'abort' }, turnstileRequests: 0, log: { errors: [], failed: [], bad: [] } };
  await ctx.route(/google-analytics\.com|googletagmanager\.com/, (r) => r.abort());
  await ctx.route(/script\.google\.com|script\.googleusercontent\.com/, async (r) => {
    const req = { url: r.request().url(), method: r.request().method(), body: r.request().postData() };
    // Submissions (POST) and health checks / feeds (GET) are recorded apart.
    (req.method === 'GET' ? state.gets : state.posts).push(req);
    const m = state.endpoint;
    if (m.kind === 'abort') return r.abort();
    if (m.kind === 'hang') return; // never answered
    if (m.delay) await new Promise((res) => setTimeout(res, m.delay));
    if (m.kind === 'html') return r.fulfill({ status: 500, contentType: 'text/html', body: '<html>error</html>' });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(m.body) });
  });
  await ctx.route(/challenges\.cloudflare\.com/, (r) => {
    state.turnstileRequests += 1;
    if (opts.turnstile === 'real') return r.continue();
    if (opts.turnstile === 'block') return r.abort();
    return r.fulfill({ status: 200, contentType: 'application/javascript', body: TS_STUB });
  });
  for (const re of opts.block || []) await ctx.route(re, (r) => r.abort());
  const page = await ctx.newPage();
  // Remote targets (a deploy preview, production) are reached over the internet:
  // allow slow page loads there without hiding a real failure locally.
  if (!server) { page.setDefaultNavigationTimeout(90000); page.setDefaultTimeout(45000); }
  const ignorable = /google-analytics|googletagmanager|ERR_FAILED|ERR_ABORTED|ERR_BLOCKED|favicon|maps\.g|google\.com\/maps|gstatic|Failed to load resource/;
  page.on('pageerror', (e) => state.log.errors.push('pageerror: ' + String(e).slice(0, 300)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !ignorable.test(m.text() + (m.location().url || ''))) state.log.errors.push('console: ' + m.text().slice(0, 300));
    if (m.type() === 'warning' && /GSAP|not found/i.test(m.text())) state.log.errors.push('warning: ' + m.text().slice(0, 200));
  });
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(BASE)) state.log.bad.push(`${r.status()} ${r.url().replace(BASE, '')}`); });
  if (opts.theme) await page.addInitScript((t) => { try { localStorage.setItem('k2n-theme', t); } catch (e) {} }, opts.theme);
  return { ctx, page, state, setEndpoint: (m) => { state.endpoint = m; } };
};

/* Scroll through the page so lazy images load and scroll-reveals fire. */
const settle = async (page) => {
  await page.evaluate(async () => {
    const root = document.documentElement; const prev = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); }
    window.scrollTo(0, 0);
    root.style.scrollBehavior = prev;
  });
  await page.waitForTimeout(900);
};

const axeSource = () => {
  try { return require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { return null; }
};

module.exports = { start, stop, open, settle, axeSource, ROOT: path.resolve(__dirname, '..'), BROWSER };
