// Inlines dist/snapreport/browser into one self-contained dist/SnapReport.html (Node built-ins only).
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';

const root = join(import.meta.dirname, '..');
const browser = join(root, 'dist', 'snapreport', 'browser');
const out = join(root, 'dist', 'SnapReport.html');

const MIME = { '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const fail = (m) => { console.error(`build-single: ${m}`); process.exit(1); };

function dataUri(file) {
  const p = join(browser, file);
  if (!existsSync(p)) fail(`asset not found: ${file}`);
  const mime = MIME[extname(p).toLowerCase()] ?? 'application/octet-stream';
  return `data:${mime};base64,${readFileSync(p).toString('base64')}`;
}
const read = (f) => readFileSync(join(browser, f), 'utf8');
const escScript = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const escStyle = (s) => s.replace(/<\/(style)/gi, '<\\/$1');

let html = read('index.html');

// Stylesheets
html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
  const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
  if (!href) fail(`stylesheet link without href: ${tag}`);
  let css = read(href);
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, _q, u) => {
    if (/^(data:|#|https?:|\/\/)/.test(u)) return m;
    const rel = join(dirname(href), u.split(/[?#]/)[0]);
    return `url("${dataUri(rel)}")`;
  });
  return `<style>${escStyle(css)}</style>`;
});

// Preload hints for scripts are unnecessary once inlined.
html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>\s*/gi, '');

// Scripts, in document order
html = html.replace(/<script\b([^>]*)\ssrc=["']([^"']+)["']([^>]*)><\/script>/gi, (_m, a, src, b) => {
  const attrs = `${a} ${b}`.replace(/\s(defer|async)\b/gi, '').trim();
  const type = /type=["']([^"']+)["']/i.exec(attrs)?.[1] ?? 'module';
  let js = read(src);
  js = js.replace(/["']assets\/sample-screenshot\.svg["']/g, () => JSON.stringify(dataUri('assets/sample-screenshot.svg')));
  return `<script type="${type}">${escScript(js)}</script>`;
});

// Base href and favicon
html = html.replace(/(<link\b[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=)["']([^"']+)["']/i, (_m, pre, href) => `${pre}"${dataUri(href)}"`);

// Remaining external references
const leftovers = [];
for (const m of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/gi)) {
  if (!/^(data:|#|https?:)/.test(m[1]) && m[1] !== './') leftovers.push(m[1]);
}
if (leftovers.length) fail(`external references remain: ${leftovers.join(', ')}`);
if (/\bimport\s*\(\s*["']\.?\.?\/[^"']+["']/.test(html) || /\bfrom\s*["']\.\/[^"']+\.js["']/.test(html) || /\bimport\s*["']\.\/[^"']+\.js["']/.test(html)) {
  fail('external chunk imports remain (lazy chunks or shared chunks); make sure all routes are eager');
}

writeFileSync(out, html);
console.log(`build-single: wrote ${out} (${(statSync(out).size / 1024).toFixed(1)} KiB)`);
