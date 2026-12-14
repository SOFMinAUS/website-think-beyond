#!/usr/bin/env node
// Think Beyond website build
// ---------------------------------------------------------------------------
// Turns the page templates in src/ and the editable content in content/ into
// the finished website in _site/, which Netlify publishes.
//
// It uses only what comes with Node.js: there are no third-party packages to
// install, audit or keep up to date.
//
//   node build.mjs           build the site into _site/
//   node build.mjs --serve   build it, then preview it at http://localhost:8080
// ---------------------------------------------------------------------------

import { readFile, writeFile, readdir, mkdir, rm, cp, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, '_site');
const PORT = 8080;

// Netlify sets URL to the site's main address: think-beyond.netlify.app until the
// custom domain is added, then the custom domain. Until the site is on
// think-beyond.com.au, every page asks search engines not to index it.
const SITE_URL = (process.env.URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const LIVE = /(^|\.)think-beyond\.com\.au$/i.test(new URL(SITE_URL).hostname);
const NETLIFY_HOST = process.env.SITE_NAME ? `${process.env.SITE_NAME}.netlify.app` : '';
const YEAR = String(new Date().getFullYear());
const BIG_IMAGE_KB = 500; // images larger than this get a warning

// The main menu, in order. "key" matches the "nav:" line at the top of each page.
const NAV = [
  { key: 'about-us', href: '/about-us/', label: 'About Us' },
  { key: 'services', href: '/services/', label: '<span class="d-only">Services</span><span class="m-only">Our Services</span>' },
  { key: 'clients', href: '/clients/', label: 'Clients' },
  { key: 'partners', href: '/partners/', label: 'Partners' },
  { key: 'careers', href: '/careers/', label: 'Careers' },
];

const warnings = [];

// ---- Helpers ----------------------------------------------------------------

/** Escape text for HTML. Everything that comes from content/ goes through this. */
const esc = (value) => String(value ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Text with blank lines between paragraphs -> <p> elements. */
const paragraphs = (text) => String(text ?? '').trim().split(/\n\s*\n/)
  .filter((p) => p.trim())
  .map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');

/** Multi-line text such as an address -> lines separated by <br>. */
const lines = (text) => String(text ?? '').trim().split('\n').map((l) => esc(l.trim())).join('<br>');

/** Allow only ordinary links from content/: web, email, phone and on-site addresses. */
const link = (url) => {
  const u = String(url ?? '').trim();
  return /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(u) ? esc(u) : '#';
};

/** "03 9448 2364" -> "+61394482364" for the tel: link. */
const telLink = (phone) => {
  const digits = String(phone).replace(/[^\d+]/g, '');
  return digits.startsWith('+') ? digits : digits.replace(/^0/, '+61');
};

const exists = async (file) => { try { return await stat(file); } catch { return null; } };

const readJson = async (file) => {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (err) { throw new Error(`Could not read ${path.relative(ROOT, file)}: ${err.message}`); }
};

const need = (obj, fields, where) => {
  for (const f of fields) {
    if (obj?.[f] === undefined || obj[f] === null || String(obj[f]).trim() === '') throw new Error(`${where}: "${f}" is missing`);
  }
};

// ---- Content (edited in the CMS) ---------------------------------------------

async function loadContent() {
  const team = await readJson(path.join(ROOT, 'content', 'team.json'));
  team.members = team.members || [];
  team.members.forEach((m, i) => need(m, ['name', 'photo', 'bio'], `content/team.json, team member ${i + 1}`));

  const contact = await readJson(path.join(ROOT, 'content', 'contact.json'));
  need(contact, ['phone', 'email'], 'content/contact.json');

  const dir = path.join(ROOT, 'content', 'case-studies');
  const caseStudies = [];
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.json'))) {
    const cs = await readJson(path.join(dir, file));
    need(cs, ['client', 'title', 'tag', 'image'], `content/case-studies/${file}`);
    cs.slug = file.replace(/\.json$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    cs.url = `/case-studies/${cs.slug}/`;
    caseStudies.push(cs);
  }
  // Lower "order" first; case studies without one go last.
  const order = (cs) => (cs.order === undefined || cs.order === null || cs.order === '' || Number.isNaN(Number(cs.order)) ? 999 : Number(cs.order));
  caseStudies.sort((a, b) => order(a) - order(b) || a.client.localeCompare(b.client));
  return { team, contact, caseStudies };
}

// ---- Page parts --------------------------------------------------------------

const nav = (current) => NAV.map((n) =>
  `<li><a href="${n.href}"${n.key === current ? ' class="active" aria-current="page"' : ''}>${n.label}</a></li>`).join('');

const contactLinks = (c) => [
  c.phone && `<p><a href="tel:${esc(telLink(c.phone))}">${esc(c.phone)}</a></p>`,
  c.email && `<p><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></p>`,
  c.linkedin && `<p><a href="${link(c.linkedin)}" rel="noopener">LinkedIn</a></p>`,
].filter(Boolean).join('\n          ');

const offices = (c) => (c.offices || []).map((o) =>
  `<h3>${esc(o.city)}</h3>\n          <p>${lines(o.address)}</p>`).join('\n          ');

const teamCard = (m) => `<article class="team-card"><div class="team-photo"><img src="${link(m.photo)}" alt="${esc(m.name)}" loading="lazy"></div>`
  + `<h3>${esc(m.name)}</h3><p>${esc(m.bio)}</p>`
  + (m.linkedin ? `<a class="arrow-link" href="${link(m.linkedin)}" target="_blank" rel="noopener">Read bio</a>` : '')
  + '</article>';

const caseCard = (cs) => `<article class="case-card">
  <a class="case-img" href="${cs.url}"><img src="${link(cs.image)}" alt="${esc(cs.client)}: ${esc(cs.title)}" loading="lazy"><span class="tag">${esc(cs.tag)}</span></a>
  <h3><a href="${cs.url}">${esc(cs.client)}: ${esc(cs.title)}</a></h3>
  <a class="btn btn-outline-yellow" href="${cs.url}">Read Article</a>
</article>`;

const points = (items) => (items?.length
  ? `<ul class="bullets">${items.map((p) => `<li><b>${esc(p.heading)}:</b> ${esc(p.detail)}</li>`).join('')}</ul>` : '');

const section = (heading, body) => (body ? `<h2>${heading}</h2>${body}` : '');

function caseStudyMain(cs, all) {
  const others = all.filter((o) => o !== cs);
  const intro = (text) => (text ? `<p>${esc(text)}</p>` : '');
  return `<section class="section case-study"><div class="wrap case-layout">
  <aside class="case-side">
    <p><a class="arrow-link back" href="/clients/#case-studies">Back to all Case Studies</a></p>
    <div class="case-side-img"><img src="${link(cs.image)}" alt="${esc(cs.client)}" loading="lazy"></div>
    <h2 class="side-h">Key Capabilities Demonstrated</h2>
    <ul class="cap-list">${(cs.capabilities || []).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    ${cs.highlight ? `<p class="highlight">${esc(cs.highlight)}</p>` : ''}
  </aside>
  <article class="case-body"><h1 class="h-page">${esc(cs.client)}:<br>${esc(cs.title)}</h1>`
    + section('Overview', paragraphs(cs.overview))
    + section('Challenge', intro(cs.challenge_intro) + points(cs.challenges))
    + section('Partner Value', intro(cs.value_intro) + points(cs.value))
    + section('Results', paragraphs(cs.results))
    + `</article>
</div></section>`
    + (others.length ? `
<section class="section alt"><div class="wrap"><h2>More Case Studies</h2><div class="card-grid">${others.map(caseCard).join('')}</div></div></section>` : '');
}

// ---- Templates ----------------------------------------------------------------

/** Each file in src/pages starts with a settings comment (title, description, body, nav). */
function parsePage(source, file) {
  const m = source.match(/^\s*<!--([\s\S]*?)-->[ \t]*\r?\n?/);
  if (!m) throw new Error(`${file}: the settings comment at the top is missing`);
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  need(meta, ['title', 'description'], file);
  return { meta, body: source.slice(m[0].length).replace(/\s+$/, '') };
}

/** <!-- include: team --> and <!-- include: case-cards limit=3 --> markers. */
function applyIncludes(body, content, file) {
  return body.replace(/<!--\s*include:\s*([\w-]+)([^>]*?)-->/g, (marker, name, args) => {
    const opts = Object.fromEntries([...args.matchAll(/(\w+)=([\w-]+)/g)].map((a) => [a[1], a[2]]));
    if (name === 'team') return content.team.members.map(teamCard).join('');
    if (name === 'case-cards') return content.caseStudies.slice(0, opts.limit ? Number(opts.limit) : undefined).map(caseCard).join('');
    throw new Error(`${file}: unknown include "${name}"`);
  });
}

/** Fill the {{placeholders}} in src/layout.html. */
const render = (layout, vars) => layout.replace(/\{\{(\w+)\}\}/g, (marker, key) => {
  if (!(key in vars)) throw new Error(`src/layout.html: unknown placeholder ${marker}`);
  return vars[key];
});

// ---- Build ----------------------------------------------------------------------

async function build() {
  const started = Date.now();
  const content = await loadContent();
  const layout = await readFile(path.join(ROOT, 'src', 'layout.html'), 'utf8');

  await rm(OUT, { recursive: true, force: true });
  await cp(path.join(ROOT, 'public'), OUT, {
    recursive: true,
    filter: (src) => !/(^|[\\/])(\.gitkeep|desktop\.ini|Thumbs\.db|\.DS_Store)$/i.test(src),
  });

  const shared = {
    robots: LIVE ? '' : '<meta name="robots" content="noindex">\n',
    contactLinks: contactLinks(content.contact),
    offices: offices(content.contact),
    year: YEAR,
  };
  const pages = [];
  const write = async (url, meta, main) => {
    const html = render(layout, {
      ...shared,
      title: esc(meta.title),
      description: esc(meta.description),
      bodyClass: esc(meta.body || 'no-hero'),
      canonical: esc(SITE_URL + url),
      nav: nav(meta.nav),
      content: main,
    });
    const file = url.endsWith('/') ? path.join(OUT, url, 'index.html') : path.join(OUT, url);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, html);
    pages.push({ url, file });
  };

  // The pages in src/pages: index.html -> /, about-us.html -> /about-us/, 404.html -> /404.html
  const pageDir = path.join(ROOT, 'src', 'pages');
  for (const name of (await readdir(pageDir)).filter((f) => f.endsWith('.html')).sort()) {
    const where = `src/pages/${name}`;
    const { meta, body } = parsePage(await readFile(path.join(pageDir, name), 'utf8'), where);
    const slug = name.replace(/\.html$/, '');
    const url = slug === 'index' ? '/' : slug === '404' ? '/404.html' : `/${slug}/`;
    await write(url, meta, applyIncludes(body, content, where));
  }

  // One page per case study: content/case-studies/psa-products.json -> /case-studies/psa-products/
  for (const cs of content.caseStudies) {
    await write(cs.url, {
      title: `${cs.client}: ${cs.title} - Think Beyond`,
      description: `${cs.client}: ${cs.title}`,
      body: 'no-hero',
      nav: 'clients',
    }, caseStudyMain(cs, content.caseStudies));
  }

  // Sitemap, robots.txt, redirects and headers
  const listed = pages.filter((p) => p.url !== '/404.html').map((p) => p.url);
  await writeFile(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + listed.map((u) => `  <url><loc>${esc(SITE_URL + u)}</loc></url>`).join('\n') + '\n</urlset>\n');
  await writeFile(path.join(OUT, 'robots.txt'), LIVE
    ? `User-agent: *\nDisallow: /admin/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n');

  let redirects = await readFile(path.join(ROOT, 'src', 'redirects.txt'), 'utf8');
  if (LIVE && NETLIFY_HOST) {
    redirects = `# Send visitors on the netlify.app address to the real one\nhttps://${NETLIFY_HOST}/*  ${SITE_URL}/:splat  301!\n\n${redirects}`;
  }
  await writeFile(path.join(OUT, '_redirects'), redirects);

  const headers = (await readFile(path.join(ROOT, 'src', 'headers.txt'), 'utf8'))
    .replace(/^[ \t]*\{\{noindex\}\}[ \t]*\r?\n/m, LIVE ? '' : '  X-Robots-Tag: noindex\n');
  await writeFile(path.join(OUT, '_headers'), headers);

  await checkLinks(pages);

  console.log(`Built ${pages.length} pages into _site/ in ${Date.now() - started} ms for ${SITE_URL}`);
  console.log(LIVE ? 'Search engines: allowed.' : 'Search engines: kept out (not on think-beyond.com.au yet).');
  for (const w of warnings) console.warn(`Warning: ${w}`);
}

/** Warn about links and images that point at files that don't exist, and about large images. */
async function checkLinks(pages) {
  const seen = new Set();
  for (const { file } of pages) {
    const html = await readFile(file, 'utf8');
    for (const [, url] of html.matchAll(/\s(?:src|href)="(\/(?!\/)[^"#?]*)/g)) {
      if (seen.has(url)) continue;
      seen.add(url);
      const target = path.join(OUT, decodeURI(url), url.endsWith('/') ? 'index.html' : '');
      const info = await exists(target);
      if (!info) warnings.push(`${url} does not exist (linked from ${path.relative(OUT, file).replace(/\\/g, '/')})`);
      else if (/\.(png|jpe?g|webp|avif|gif)$/i.test(url) && info.size > BIG_IMAGE_KB * 1024) {
        warnings.push(`${url} is ${Math.round(info.size / 1024)} KB. Images under ${BIG_IMAGE_KB} KB load faster and use fewer Netlify credits.`);
      }
    }
  }
}

// ---- Local preview (node build.mjs --serve) ------------------------------------

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.yml': 'text/yaml; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

function serve() {
  createServer(async (req, res) => {
    let urlPath;
    try { urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
    let file = path.join(OUT, urlPath);
    if (file !== OUT && !file.startsWith(OUT + path.sep)) { res.writeHead(403).end(); return; }
    let info = await exists(file);
    if (info?.isDirectory()) {
      if (!urlPath.endsWith('/')) { res.writeHead(301, { Location: `${urlPath}/` }).end(); return; }
      file = path.join(file, 'index.html');
      info = await exists(file);
    }
    if (!info) { file = path.join(OUT, '404.html'); res.statusCode = 404; }
    res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
    createReadStream(file).pipe(res);
  }).listen(PORT, '127.0.0.1', () => console.log(`\nPreview: http://localhost:${PORT}/  (press Ctrl+C to stop)`));
}

build()
  .then(() => { if (process.argv.includes('--serve')) serve(); })
  .catch((err) => { console.error(`\nBuild failed: ${err.message}`); process.exit(1); });
