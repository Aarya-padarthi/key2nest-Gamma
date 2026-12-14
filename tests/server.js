/* Zero-dependency static server that mimics the parts of Netlify this site
   relies on: _redirects (301 / 200 rewrites / forced 404), extensionless
   ("pretty") URLs, and the branded 404.html with a real 404 status.
   Usage: node tests/server.js [port]   (default 4173) */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.vcf': 'text/vcard', '.webmanifest': 'application/manifest+json',
  '.gs': 'text/plain; charset=utf-8', '.py': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};

const loadRules = () => {
  const file = path.join(ROOT, '_redirects');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n')
    .map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const [from, to, code = '301'] = l.split(/\s+/);
      return { from, to, status: parseInt(code, 10), force: code.endsWith('!') };
    });
};
const match = (rule, pathname) => {
  if (rule.from.endsWith('/*')) {
    const base = rule.from.slice(0, -1);
    return pathname.startsWith(base) || pathname === base.slice(0, -1);
  }
  return pathname === rule.from;
};
const fileFor = (pathname) => {
  const clean = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const abs = path.join(ROOT, clean);
  if (!abs.startsWith(ROOT)) return null;
  const tries = [abs, abs + '.html', path.join(abs, 'index.html')];
  for (const t of tries) {
    if (fs.existsSync(t) && fs.statSync(t).isFile()) return t;
  }
  return null;
};
const send = (res, status, file, extra = {}) => {
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'public, max-age=0, must-revalidate', ...extra });
  fs.createReadStream(file).pipe(res);
};

const create = () => http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const rules = loadRules();
  const existing = fileFor(pathname);
  const notFound = () => {
    const page = path.join(ROOT, '404.html');
    if (fs.existsSync(page)) return send(res, 404, page);
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found');
  };
  for (const rule of rules) {
    if (!match(rule, pathname)) continue;
    if (existing && !rule.force) break;            // Netlify: files shadow un-forced rules
    if (rule.status >= 300 && rule.status < 400) {
      res.writeHead(rule.status, { Location: rule.to + url.search }); return res.end();
    }
    if (rule.status === 404) return notFound();
    const target = fileFor(rule.to);
    if (target) return send(res, rule.status, target);
    return notFound();
  }
  if (existing) return send(res, 200, existing);
  return notFound();
});

if (require.main === module) {
  const port = parseInt(process.argv[2] || process.env.PORT || '4173', 10);
  create().listen(port, () => console.log(`Key2Nest test server on http://localhost:${port}`));
}
module.exports = { create, ROOT };
