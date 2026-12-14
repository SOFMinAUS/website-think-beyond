# Think Beyond website

The source of [think-beyond.com.au](https://think-beyond.com.au): plain HTML templates and a few
content files, built into a static website by a small script and published by Netlify. Nothing runs
on a server, there is no database, and the build uses no third-party packages.

## What's where

| Folder or file | What it holds |
| --- | --- |
| `content/` | The parts editors change in the CMS: `team.json`, `contact.json` and one file per case study in `case-studies/` |
| `src/pages/` | One HTML file per page. The comment at the top sets its title, description and menu item |
| `src/layout.html` | The header, footer and `<head>` shared by every page |
| `src/redirects.txt` | Old addresses and where they now point (becomes Netlify's `_redirects`) |
| `src/headers.txt` | Security headers (becomes Netlify's `_headers`) |
| `public/` | Copied to the site as it is: `css/`, `js/`, `fonts/`, `images/` and the CMS in `admin/` |
| `build.mjs` | The build script. Uses only Node.js itself |
| `netlify.toml` | Tells Netlify to run `node build.mjs` and publish `_site/` |
| `.github/workflows/publish.yml` | Publishes the site when an editor selects Publish Changes in the CMS |

`_site/` is the built website. Netlify makes it on every change; it is never committed.

## Editing content

Editors sign in at `/admin/` with their GitHub account (they need write access to this repository).
The CMS edits the files in `content/`:

- **Executive team** – the team cards on the About Us page.
- **Case studies** – listed on the home page (the first three by *Order*) and the Clients page, each with
  its own page at `/case-studies/<name>/`.
- **Contact details** – the phone, email, LinkedIn link and offices in every page's footer.

Every save is a commit to `main`, but saving doesn't publish the site. Each publish is one Netlify
deploy (15 credits), however many saves it includes, so changes are published only on request:

- **Save without Publishing** (the default) saves the change for the next publish.
- **Save and Publish** saves the change and publishes everything saved so far.
- **Publish Changes** in the CMS account menu publishes everything saved so far. It runs the
  *Publish website* workflow (`.github/workflows/publish.yml`), which you can also run from the
  repository's Actions tab on GitHub.
- **Trigger deploy → Deploy project** in Netlify's Deploys page does the same, for whoever has the
  Netlify login.

Deleting an entry or an image publishes straight away. A commit pushed from GitHub Desktop or the
GitHub website also publishes everything saved so far, unless its message contains `[skip ci]`.

How it works: `skip_ci: true` in `public/admin/config.yml` makes the CMS start each commit message
with `[skip ci]`, and Netlify doesn't build commits marked that way.

### One-time setup for Publish Changes

1. In Netlify: **Project configuration → Developer settings → Continuous deployment → Build hooks →
   Add build hook**. Name it `Publish Changes`, choose the `main` branch, save, and copy the URL.
2. In GitHub: this repository's **Settings → Secrets and variables → Actions → New repository secret**.
   Name it `NETLIFY_BUILD_HOOK` and paste the URL.

Anyone with the URL can make Netlify publish the site, so keep it only in that secret (and 1Password).

## Changing pages, layout and styles

- Page text and structure: edit the file in `src/pages/`. These are ordinary HTML; links use the clean
  addresses (`/services/`, not `services.html`).
- Header, footer and the menu items: `src/layout.html` and the `NAV` list near the top of `build.mjs`.
- Styles: `public/css/style.css`.
- Two markers pull in CMS content: `<!-- include: team -->` and `<!-- include: case-cards -->`
  (add `limit=3` to show only the first three).

## Previewing on your computer

Install [Node.js](https://nodejs.org/) (the LTS version), then in this folder run:

```
node build.mjs --serve
```

and open <http://localhost:8080/>. Run it again after each change. The pages need this preview (or
Netlify): opening the HTML files directly from disk won't load the styles and images.

The build lists any broken links, missing images and images over 500 KB.

## Security

- **No server-side code, database or login page on the website.** Visitors only get static files.
- **No third-party build packages.** `build.mjs` uses Node.js alone, so there is nothing to audit or
  update, and no package can change what gets published.
- **Content Security Policy.** Every page only allows scripts, styles, fonts and images from this site
  (set in `src/layout.html`). The CMS has its own policy in `public/admin/index.html`.
- **Fonts are served from this site**, not Google Fonts (`public/fonts/`, SIL Open Font License).
- **Everything from the CMS is escaped** when the pages are built, and links from the CMS must be ordinary
  web, email or phone links.
- **The CMS is a fixed copy** of Sveltia CMS kept in `public/admin/`, not loaded from a CDN, so it only
  changes when someone updates it on purpose. It signs in with GitHub through Netlify and asks only for
  access to public repositories and the editor's profile (`auth_scope: public_repo` in `public/admin/config.yml`).
- Until the site is on think-beyond.com.au, every page asks search engines not to index it. This switches
  off by itself at go-live (the build reads Netlify's `URL` setting).

## Upkeep

There are no packages to patch. Two things need attention occasionally:

**Node.js version.** `netlify.toml` asks Netlify for Node.js 24, which is supported until April 2028.
Before then, change `NODE_VERSION` to the current LTS version and check the build still passes.

**Updating the CMS.** The copy in `public/admin/` is Sveltia CMS **5.7.5**
(`sveltia-cms.js` SHA-256 `84bb459270eb1004207c830f55efa6129559e74e65b564a42d866f0a7ab3dbc8`).
To hear about new versions, watch [sveltia/sveltia-cms](https://github.com/sveltia/sveltia-cms) on GitHub
(Watch → Custom → Releases), and check its
[security advisories](https://github.com/sveltia/sveltia-cms/security/advisories) now and then. To update:

1. Download the new version: `npm pack @sveltia/cms@<version>` (or the package from
   [npmjs.com](https://www.npmjs.com/package/@sveltia/cms)), and extract it.
2. Replace `public/admin/sveltia-cms.js` and `public/admin/chunks/` with `package/dist/sveltia-cms.js`
   and `package/dist/chunks/` (the `.map` files aren't needed).
3. Update the version in the comment in `public/admin/index.html` and in this README.
4. Preview `/admin/`, check it loads without errors in the browser console, then commit.

## Going live

Nothing in the code changes. After think-beyond.com.au is added in Netlify, trigger a new deploy: the build
then allows search engines, sets the canonical addresses and sitemap to the live domain, and redirects the
netlify.app address to it.
