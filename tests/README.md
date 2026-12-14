# Key2Nest regression tests

Nothing in this folder is published: `_redirects` answers `/tests/*` with the 404 page.

```bash
cd tests
npm install                 # playwright + axe-core (then: npx playwright install chromium)
npm test                    # everything
npm run test:unit           # calculator maths + static consistency only (no browser)
npm run test:e2e            # browser tests against a local copy of the site
BASE=https://deploy-preview-123--example.netlify.app npm run test:e2e   # or against any deployed copy
BROWSER=firefox npm run test:e2e                                        # chromium (default) | firefox | webkit
```

| File | What it proves |
| --- | --- |
| `calc.unit.test.js` | `calc-core.js` against an independent reference (month-by-month schedule in integer micro-dollars) and hand-checked textbook values |
| `static.test.js` | Licensed-state lists agree everywhere (script, meta, JSON-LD, careers, vCards), FAQ schema equals the visible FAQ, every local link/asset resolves, internal files are blocked |
| `e2e.test.js` | Routes, 404, deep links (cold and warm cache), keyboard navigation, the four calculators in the page, forms, apply links, responsive overflow, axe, no-JavaScript rendering |

Safety: the browser tests never reach production services. Requests to `script.google.com`
(the form endpoints) are intercepted and answered locally, Google Analytics is blocked, and
Cloudflare Turnstile is replaced by a stub — so no lead, application or email is ever created.
`server.js` is a small static server that applies `_redirects` the way Netlify does.
