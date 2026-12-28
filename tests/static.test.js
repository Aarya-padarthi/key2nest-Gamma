'use strict';
/* Static consistency — no browser. Catches the kind of drift the production
   audit found: a state list updated in one place but not another, stale counts
   in copy, broken local links, internal files left publicly reachable. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PAGES = ['index.html', 'careers.html', 'reviews.html', 'team.html', 'privacy.html', 'terms.html',
  'accessibility.html', 'licensing-disclaimer.html', '404.html'];
// Location and program pages count as live pages once their draft banner is gone; every page check then applies to them.
['loans', 'locations/texas'].forEach((d) => {
  if (!fs.existsSync(path.join(ROOT, d))) return;
  fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.html')).map((f) => `${d}/${f}`)
    .filter((f) => !fs.readFileSync(path.join(ROOT, f), 'utf8').includes('program-draft-banner')).forEach((f) => PAGES.push(f));
});
const CARDS = fs.readdirSync(path.join(ROOT, 'cards'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, 'cards', d.name, 'index.html')))
  .map((d) => `cards/${d.name}/index.html`);

// ---- the single source of truth for licensed states -------------------------
const ls = read('licensed-states.js');
const LICENSED = ls.match(/var LICENSED = \[([\s\S]*?)\];/)[1].match(/[A-Z]{2}/g);
const NAMES = Object.fromEntries([...ls.match(/var NAMES = \{([\s\S]*?)\};/)[1].matchAll(/([A-Z]{2}): '([^']+)'/g)].map((m) => [m[1], m[2]]));
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const licensedNames = LICENSED.map((c) => NAMES[c]).sort();
const ALL_NAMES = Object.values(NAMES);
const namesIn = (text) => ALL_NAMES.filter((n) => new RegExp(`\\b${n}\\b`).test(text)
  // "Virginia" must not match inside "West Virginia"
  && !(n === 'Virginia' && !/(?<!West )Virginia/.test(text))).sort();
const jsonLd = (html) => [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const strip = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

test('licensed-states.js is well formed', () => {
  assert.ok(LICENSED.length > 0);
  assert.equal(new Set(LICENSED).size, LICENSED.length, 'no duplicate codes');
  LICENSED.forEach((c) => assert.ok(NAMES[c], `unknown state code ${c}`));
});

test('every static fallback for [data-k2n-states] matches the list', () => {
  const expected = {
    count: String(LICENSED.length),
    'count-word': WORDS[LICENSED.length],
  };
  for (const page of PAGES) {
    const html = read(page);
    for (const m of html.matchAll(/data-k2n-states="([a-z-]+)"[^>]*>([^<]*)</g)) {
      const [, kind, text] = m;
      if (kind === 'count' || kind === 'count-word') assert.equal(text.trim(), expected[kind], `${page}: ${kind}`);
      if (kind === 'names') assert.deepEqual(namesIn(text), licensedNames, `${page}: names fallback`);
      if (kind === 'abbr') assert.deepEqual(text.match(/[A-Z]{2}/g).sort(), [...LICENSED].sort(), `${page}: abbr fallback`);
    }
  }
});

test('no hard-coded state count survives in page copy', () => {
  const stale = WORDS.filter((w, i) => i >= 2 && i !== LICENSED.length).map((w) => `${w} states`);
  for (const page of PAGES) {
    const text = strip(read(page).replace(/<script[\s\S]*?<\/script>/g, '')).toLowerCase();
    stale.forEach((phrase) => assert.ok(!text.includes(phrase), `${page} still says "${phrase}"`));
    const digits = [...text.matchAll(/\b(\d{1,2}) states\b/g)].map((m) => +m[1]);
    digits.forEach((d) => assert.equal(d, LICENSED.length, `${page} says "${d} states"`));
  }
});

test('homepage <title>, meta description and JSON-LD areaServed agree with the list', () => {
  const html = read('index.html');
  const title = html.match(/<title>([^<]*)<\/title>/)[1];
  assert.ok(title.length <= 65, `title is ${title.length} chars`);
  const n = title.match(/(\d+) States/);
  if (n) assert.equal(+n[1], LICENSED.length, 'count in <title>');
  const desc = html.match(/<meta name="description" content="([^"]*)"/)[1];
  // The description either lists every licensed state or gives the count; a count must match the list,
  // and any state it names must be a licensed one.
  const dn = desc.match(/(?:licensed in|in) (\d+) (?:licensed )?states/i);
  if (dn) {
    assert.equal(+dn[1], LICENSED.length, 'count in meta description');
    namesIn(desc).forEach((s) => assert.ok(licensedNames.includes(s), `meta description names ${s}`));
  } else assert.deepEqual(namesIn(desc), licensedNames, 'meta description');
  for (const prop of ['og:title', 'twitter:title']) {
    const v = html.match(new RegExp(`(?:property|name)="${prop}" content="([^"]*)"`))[1];
    const codes = (v.split('Licensed in')[1] || '').match(/\b[A-Z]{2}\b/g) || [];
    if (codes.length) assert.deepEqual(codes.sort(), [...LICENSED].sort(), prop);
  }
  const org = jsonLd(html).find((j) => j.areaServed);
  assert.ok(org, 'organization JSON-LD with areaServed');
  const served = org.areaServed.map((a) => (typeof a === 'string' ? a : a.name)).sort();
  assert.deepEqual(served, licensedNames, 'JSON-LD areaServed');
});

test('careers meta description and JobPosting schema use the same list', () => {
  const html = read('careers.html');
  const desc = html.match(/<meta name="description" content="([^"]*)"/)[1];
  assert.deepEqual(namesIn(desc), licensedNames, 'careers meta description');
  const jobs = jsonLd(html).flat().filter((j) => j['@type'] === 'JobPosting');
  assert.ok(jobs.length >= 1);
  for (const job of jobs) {
    const req = [].concat(job.applicantLocationRequirements || []).map((s) => s.name).sort();
    if (req.length > 1) assert.deepEqual(req, licensedNames, `JobPosting "${job.title}"`);
    else req.forEach((s) => assert.ok(licensedNames.includes(s), `JobPosting "${job.title}" names unlicensed ${s}`));
  }
});

test('other pages and business cards never name a state that is not on the list', () => {
  for (const page of [...PAGES, ...CARDS]) {
    const html = read(page);
    for (const m of html.matchAll(/[Ll]icensed in ([^<".]{10,400})/g)) {
      const named = namesIn(m[1]);
      named.forEach((s) => assert.ok(licensedNames.includes(s), `${page}: "${s}" is not in LICENSED`));
      if (named.length > 3) assert.deepEqual(named, licensedNames, `${page}: partial state list "${m[1].slice(0, 60)}…"`);
    }
  }
});

test('FAQPage schema is exactly the visible FAQ', () => {
  const html = read('index.html');
  const faq = jsonLd(html).find((j) => j['@type'] === 'FAQPage');
  assert.ok(faq, 'FAQPage JSON-LD present');
  const section = html.slice(html.indexOf('<section id="faq"'), html.indexOf('<!-- CONTACT -->'));
  const visible = [...section.matchAll(/<span class="faq-q">([\s\S]*?)<\/span>[\s\S]*?<div class="faq-a">([\s\S]*?)<\/div>\s*<\/details>/g)]
    .map((m) => [strip(m[1]), strip(m[2])]);
  assert.equal(faq.mainEntity.length, visible.length);
  faq.mainEntity.forEach((q, i) => {
    assert.equal(q.name, visible[i][0], `question ${i + 1}`);
    assert.equal(q.acceptedAnswer.text, visible[i][1], `answer ${i + 1}`);
  });
});

test('all JSON-LD parses and every page has the basics', () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.doesNotThrow(() => jsonLd(html), `${page}: JSON-LD`);
    assert.match(html, /<html lang="en"/, `${page}: lang`);
    assert.match(html, /<title>[^<]{10,}<\/title>/, `${page}: title`);
    assert.match(html, /<meta name="description" content="[^"]{40,}"/, `${page}: description`);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${page}: exactly one h1`);
    if (page !== '404.html') {
      assert.match(html, /<link rel="canonical" href="https:\/\/www\.key2nesthomeloans\.com\//, `${page}: canonical`);
      assert.match(html, /property="og:image"/, `${page}: og:image`);
      assert.match(html, /property="og:title"/, `${page}: og:title`);
    } else {
      assert.match(html, /<meta name="robots" content="noindex"/, '404 is noindex');
    }
  }
});

test('every local link, script, stylesheet and image resolves to a file', () => {
  const redirects = read('_redirects');
  const exists = (p) => {
    const abs = path.join(ROOT, p);
    return [abs, abs + '.html', path.join(abs, 'index.html')].some((t) => fs.existsSync(t) && fs.statSync(t).isFile())
      || new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s`, 'm').test(redirects);
  };
  for (const page of [...PAGES, ...CARDS, 'cards/index.html']) {
    const html = read(page).replace(/<script(?![^>]*src=)[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '');
    const base = page === '404.html' ? '/' : '/' + path.dirname(page).replace(/^\.$/, '');
    const refs = [...html.matchAll(/\s(?:href|src)="([^"#?]+)[^"]*"/g)].map((m) => m[1])
      .concat([...html.matchAll(/srcset="([^"]+)"/g)].flatMap((m) => m[1].split(',').map((s) => s.trim().split(/\s+/)[0].split('?')[0])));
    for (const ref of refs) {
      if (/^(https?:|mailto:|tel:|sms:|data:|javascript:)/.test(ref) || ref.includes('${')) continue;
      const resolved = ref.startsWith('/') ? ref : path.posix.join(base, ref);
      assert.ok(resolved === '/' || exists(resolved), `${page}: ${ref} → ${resolved} does not exist`);
    }
    if (page === '404.html') {
      refs.filter((r) => !/^(https?:|mailto:|tel:|#)/.test(r)).forEach((r) => assert.ok(r.startsWith('/'), `404.html must use absolute paths (${r})`));
    }
  }
});

test('in-page anchors point at ids that exist', () => {
  const home = read('index.html');
  const ids = new Set([...home.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const page of PAGES) {
    const html = read(page);
    for (const m of html.matchAll(/href="(\/?)#([A-Za-z][\w-]*)"/g)) {
      const onHome = m[1] === '/' || page === 'index.html';
      if (onHome) assert.ok(ids.has(m[2]), `${page}: #${m[2]} is not an id on the homepage`);
      else assert.ok(new RegExp(`\\sid="${m[2]}"`).test(html), `${page}: #${m[2]} missing`);
    }
  }
});

test('working files are not published', () => {
  const rules = read('_redirects');
  const blocked = (p) => rules.split('\n').some((l) => {
    const [from, , code] = l.trim().split(/\s+/);
    if (code !== '404!') return false;
    return from.endsWith('/*') ? p.startsWith(from.slice(0, -1)) : from === p;
  });
  const mustBlock = [];
  const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach((d) => {
    if (d.name.startsWith('.') || d.name === 'node_modules') return;
    const rel = path.posix.join(dir, d.name);
    if (d.isDirectory()) return walk(rel);
    if (/\.(md|gs|py|lock)$/.test(d.name) || /^package(-lock)?\.json$/.test(d.name) || rel.startsWith('tests/') || rel.startsWith('brand/')) mustBlock.push('/' + rel);
  });
  walk('');
  ['/_redirects', '/_headers'].forEach((p) => mustBlock.push(p));
  assert.ok(mustBlock.length > 5);
  mustBlock.forEach((p) => assert.ok(blocked(p), `${p} would be publicly served — add a 404! rule to _redirects`));
});

test('KAGE-managed redirects are intact', () => {
  const rules = read('_redirects');
  ['accessibility', 'careers', 'licensing-disclaimer', 'privacy', 'reviews', 'team', 'terms'].forEach((p) => {
    assert.match(rules, new RegExp(`^/${p}\\.html\\s+/${p}\\s+301!`, 'm'), `${p}.html → /${p}`);
  });
  assert.match(rules, /^\/index\.html\s+\/\s+301!/m);
  CARDS.forEach((c) => {
    const slug = c.split('/')[1];
    assert.match(rules, new RegExp(`^/team/${slug}\\s+/cards/${slug}/index\\.html\\s+200`, 'm'), `/team/${slug}`);
  });
});

test('sitemap lists exactly the indexable pages; robots points at it', () => {
  const locs = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace('https://www.key2nesthomeloans.com', '') || '/').sort();
  const expected = [...PAGES.filter((p) => p !== '404.html').map((p) => (p === 'index.html' ? '/' : '/' + p.replace('.html', ''))),
    ...CARDS.map((c) => '/team/' + c.split('/')[1])].sort();   // each officer's profile page is indexable
  assert.deepEqual(locs, expected);
  assert.match(read('robots.txt'), /Sitemap: https:\/\/www\.key2nesthomeloans\.com\/sitemap\.xml/);
});

test('validation rules are the same in main.js and careers.js', () => {
  const grab = (src, name) => (src.match(new RegExp(`const ${name} = (/.*/u?);`)) || [])[1];
  const main = read('main.js'); const careers = read('careers.js');
  assert.equal(grab(main, 'EMAIL_RE'), grab(careers, 'EMAIL_RE'), 'EMAIL_RE');
  assert.ok(grab(main, 'NAME_RE') && grab(careers, 'NAME_RE'));
  const body = (src) => src.match(/const isValidPhone = \(v\) => \{([\s\S]*?)\n  \};/)[1].replace(/\s+/g, '');
  assert.equal(body(main), body(careers), 'isValidPhone');
});

test('team roster: each member has a unique NMLS ID and a contact card', () => {
  const html = read('team.html');
  const block = html.slice(html.indexOf('const members = ['), html.indexOf('// Sort A→Z'));
  const slugs = [...block.matchAll(/slug: '([^']+)'/g)].map((m) => m[1]);
  const nmls = [...block.matchAll(/nmls: '(\d+)'/g)].map((m) => m[1]);
  assert.equal(slugs.length, nmls.length, 'one NMLS per member');
  assert.equal(new Set(nmls).size, nmls.length, 'NMLS IDs are unique');
  slugs.forEach((s) => assert.ok(fs.existsSync(path.join(ROOT, 'cards', s, 'index.html')), `card page for ${s}`));
  // homepage founder cards use the same IDs
  const home = read('index.html');
  const homeIds = [...home.matchAll(/INDIVIDUAL\/(\d+)/g)].map((m) => m[1]);
  [...new Set(homeIds)].forEach((id) => assert.ok(nmls.includes(id), `homepage NMLS ${id} is on the team roster`));
});

test('team roster, structured data, cards, vCards and short links agree for all ten officers', () => {
  const html = read('team.html');
  const block = html.slice(html.indexOf('const members = ['), html.indexOf('// Sort A→Z'));
  const slugs = [...block.matchAll(/slug: '([^']+)'/g)].map((m) => m[1]);
  const nmls = [...block.matchAll(/nmls: '(\d+)'/g)].map((m) => m[1]);
  assert.equal(slugs.length, 10, 'ten officers on the team page');
  assert.ok(!/applyEnabled:\s*false/.test(block), 'every officer has a confirmed Apply destination');
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(ld.employee.map((e) => e.identifier.replace('NMLS #', '')).sort(), [...nmls].sort(), 'JSON-LD lists the same officers');
  const redirects = read('_redirects');
  slugs.forEach((slug, i) => {
    assert.match(redirects, new RegExp(`^/team/${slug}\\s+/cards/${slug}/index\\.html\\s+200$`, 'm'), `short link /team/${slug}`);
    const card = read(`cards/${slug}/index.html`);
    assert.ok(card.includes(`https://key2nesthomeloans.my1003app.com/${nmls[i]}/register`), `${slug}: card Apply link uses their NMLS`);
    assert.ok(card.includes('<link rel="canonical" href="https://www.key2nesthomeloans.com/team/' + slug + '"'), `${slug}: canonical on the served host`);
    const vcf = read(`cards/vcards/${slug}.vcf`);
    assert.ok(vcf.includes(`NOTE:NMLS #${nmls[i]} `), `${slug}: vCard NMLS`);
    assert.ok(!/^PHOTO;[^:]*TYPE=WEBP/m.test(vcf), `${slug}: vCard photo is not WebP`);
    assert.ok(!/\r\r/.test(vcf) && !/[^\r]\n/.test(vcf), `${slug}: vCard lines end in a single CRLF`);
    ['svg', 'png'].forEach((ext) => assert.ok(fs.existsSync(path.join(ROOT, 'cards', 'qr', `${slug}.${ext}`)), `${slug}: QR ${ext}`));
  });
  const m = block.slice(block.indexOf("slug: 'sreenatha'"));
  ["displayName: 'Sreenatha Reddy Middhi'", "title: 'Mortgage Loan Originator'", "nmls: '2798284'", "phone: '+19195253085'",
    "phoneDisplay: '+1 (919) 525-3085'", "email: 'middhis@key2nesthomeloans.com'"].forEach((f) => assert.ok(m.slice(0, m.indexOf('}')).includes(f), f));
});

test('state disclosures match the licensed footprint and corporate address', () => {
  const page = read('licensing-disclaimer.html');
  const records = [...page.matchAll(/<article [^>]*data-state="([A-Z]{2})">([\s\S]*?)<\/article>/g)];
  assert.deepEqual(records.map(m => m[1]).sort(), [...LICENSED].sort());
  // Company records from the December 14, 2026 NMLS Consumer Access report.
  const expected = {
    AL: "2819804",
    AZ: "BK-2018389",
    AR: "2819804",
    CA: "60DBO-221739",
    CO: null,
    CT: "ML-2819804",
    FL: "MLD2814",
    GA: "2819804",
    IL: "MB.6850401",
    IN: "2819804",
    KS: "MC.0027797",
    KY: "MB958232", // Kentucky NMLS approval, December 22, 2026
    NJ: null,
    OK: "MB018486",
    PA: "124402",
    SC: null,
    TN: "2819804",
    TX: null,
  };
  for (const [, code, record] of records) {
    assert.ok(Object.hasOwn(expected, code));
    const number = expected[code];
    const display = number || 'No separate number listed in NMLS.';
    if (code === 'KY') {
      assert.ok(record.includes('Kentucky Mortgage Broker License'));
      assert.ok(record.includes('Kentucky Department of Financial Institutions'));
    }
    assert.ok(record.includes('<p class="license-number">' + display + '</p>'), code);
    assert.ok(record.includes('<p>Key2Nest Home Loans LLC</p>'));
    assert.ok(record.includes('<b>' + NAMES[code] + '</b>'));
    assert.ok(record.includes('2120 Prairie Dr, #903, Prosper, TX 75078'));
    assert.doesNotMatch(record, /tel:|Fax|Company NMLS/);
    if (code === 'AZ') {
      assert.match(record, /Mortgage Banker Branch License[\s\S]*BK-BR-2018390[\s\S]*Arizona branch address[\s\S]*21610 W Hillcrest Blvd, Buckeye, AZ 85396/);
    } else {
      assert.doesNotMatch(record, /branch address|BK-BR-2018390|21610 W Hillcrest/i);
    }
    assert.equal((record.match(/<h3>/g) || []).length, code === 'AZ' ? 6 : 4);
  }
});

test('business entity: hours and map link in structured data match the visible contact section', () => {
  const html = read('index.html');
  const org = jsonLd(html).find((d) => d['@id'] === 'https://www.key2nesthomeloans.com/#organization');
  assert.ok(org, 'organization entity present');
  assert.match(org.hasMap, /^https:\/\/maps\.app\.goo\.gl\//);
  assert.deepEqual(org.openingHoursSpecification.map((h) => [h.dayOfWeek.join(','), h.opens, h.closes]), [['Monday,Tuesday,Wednesday,Thursday,Friday', '09:00', '17:00']]);
  assert.ok(strip(html).includes('Monday–Friday, 9 AM–5 PM Central. Closed Saturday and Sunday.'), 'the same hours are shown to visitors');
  assert.equal(org.aggregateRating, undefined, 'no self-serving review rating markup');
  assert.ok(org.founder.sameAs[0].includes('/INDIVIDUAL/2331676'), 'the founder licence record is attached to the person');
  assert.ok(!org.sameAs.some((u) => u.includes('/INDIVIDUAL/')), 'a person\'s licence record is not listed as the company');
});

test('team page: every officer has a plain link to their profile page, matching the roster', () => {
  const html = read('team.html');
  const roster = [...html.matchAll(/slug: '([a-z]+)',[\s\S]*?displayName: (?:'([^']+)'|"([^"]+)"),[\s\S]*?nmls: '(\d+)'/g)].map((m) => [m[1], m[2] || m[3], m[4]]);
  assert.equal(roster.length, CARDS.length);
  const nav = html.match(/<nav class="member-links"[\s\S]*?<\/nav>/)[0];
  const links = [...nav.matchAll(/<a class="link-brass" href="\/team\/([a-z]+)">([^<]+)<\/a> <span class="member-links-nmls">NMLS&nbsp;#(\d+)<\/span>/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual([...links].sort(), [...roster].sort());
  links.forEach(([slug, , nmls]) => assert.ok(read(`cards/${slug}/index.html`).includes(`/INDIVIDUAL/${nmls}`), `${slug}: same NMLS ID on the profile page`));
});

test('homepage: each team card links to that officer\'s profile page', () => {
  const cards = [...read('index.html').matchAll(/<article class="team-card"[\s\S]*?<\/article>/g)].map((m) => m[0]);
  assert.equal(cards.length, 5);
  cards.forEach((c) => {
    const slug = c.match(/href="\/team\/([a-z]+)" class="team-contact-line"/);
    assert.ok(slug, 'profile link present');
    const nmls = c.match(/NMLS #(\d+)/)[1];
    assert.ok(read(`cards/${slug[1]}/index.html`).includes(`/INDIVIDUAL/${nmls}`), `${slug[1]}: the link goes to the same officer`);
  });
});

test('measurement: every page that loads analytics loads track.js, and it sends no contact detail', () => {
  [...PAGES, ...CARDS].filter((f) => read(f).includes("gtag('config'")).forEach((f) => {
    assert.equal((read(f).match(/<script src="\/track\.js\?v=rev\d+" defer><\/script>/g) || []).length, 1, `${f} loads track.js once`);
  });
  const src = read('track.js');
  assert.doesNotMatch(src, /href\s*[,}]|textContent|innerText|\.value\b/, 'track.js never forwards a link target or typed text');
  assert.doesNotMatch(src, /generate_lead/, 'a click is not a lead');
});

test('draft pages stay out of search: noindex, not in the sitemap, not linked from any live page', () => {
  const drafts = ['loans', 'locations/texas'].flatMap((d) => (fs.existsSync(path.join(ROOT, d)) ? fs.readdirSync(path.join(ROOT, d)) : [])
    .filter((f) => f.endsWith('.html')).map((f) => `${d}/${f}`)).filter((f) => read(f).includes('program-draft-banner'));
  drafts.forEach((f) => {
    const url = `/${f.replace(/\.html$/, '')}`;
    assert.match(read(f), /<meta name="robots" content="noindex, nofollow" \/>/, `${f} is noindex`);
    assert.ok(!read('sitemap.xml').includes(url), `${url} is not in the sitemap`);
    [...PAGES, ...CARDS].forEach((p) => assert.ok(!read(p).includes(`"${url}`), `${p} does not link to ${url}`));
  });
  // a location page never claims an office anywhere but the real one
  [...drafts, ...PAGES].filter((f) => f.startsWith('locations/')).forEach((f) => {
    const offices = read(f).match(/\d{3,5} [A-Z][a-z]+ (?:Dr|St|Rd|Ave|Blvd|Pkwy|Ln)\b[^<]{0,40}/g) || [];
    offices.forEach((o) => assert.match(o, /^2120 Prairie Dr/, `${f}: unexpected street address "${o}"`));
  });
});
