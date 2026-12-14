(function () {
  var body = document.body;
  var header = document.querySelector('.site-header');
  var btn = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');

  // ---- Mobile menu ----
  function setMenu(open) {
    nav.classList.toggle('open', open);
    body.classList.toggle('nav-open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
  }
  if (btn && nav) {
    btn.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
    // close the menu when a link in it is used (e.g. "Contact" jumps to the footer)
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); btn.focus(); }
    });
    var wide = window.matchMedia('(min-width: 901px)');
    var onWide = function () { if (wide.matches) setMenu(false); };
    if (wide.addEventListener) wide.addEventListener('change', onWide); else wide.addListener(onWide);
  }

  // ---- Sticky header ----
  // Once the normal header has scrolled off the screen it is fixed to the top of the
  // window and slides down on a light background (see .is-stuck in style.css).
  // It goes back to normal when you return to the top of the page.
  if (header) {
    var stuck = false, queued = false;
    var update = function () {
      queued = false;
      var y = window.pageYOffset || document.documentElement.scrollTop;
      var next = stuck ? y > 8 : y > header.offsetHeight;
      if (next !== stuck) {
        stuck = next;
        header.classList.toggle('is-stuck', stuck);
      }
    };
    window.addEventListener('scroll', function () {
      if (!queued) { queued = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  // ---- Missing images ----
  // If an image file is missing, show its expected path instead of a broken icon.
  function missing(img) {
    var el;
    if (img.dataset.fallback === 'text') {
      el = document.createElement('span');
      el.className = ('logo-text ' + img.className).trim();
      el.textContent = img.alt;
    } else {
      el = document.createElement('div');
      el.className = ('img-missing ' + img.className).trim();
      el.textContent = img.getAttribute('src');
    }
    img.replaceWith(el);
  }
  document.querySelectorAll('img').forEach(function (img) {
    if (img.complete && img.naturalWidth === 0) missing(img);
    else img.addEventListener('error', function () { missing(img); });
  });
})();

// ---- Home page: rotating BOLD / CREATIVE / ADAPTABLE / TRANSPARENT / IMPACTFUL ----
(function () {
  var list = document.querySelector('.ticker-list');
  if (!list) return;
  var SCROLL_MS = 800, PAUSE_MS = 1700;   // time to slide up one word, then time to rest on it
  function mark(centre) {
    Array.prototype.forEach.call(list.children, function (li, i) { li.classList.toggle('is-middle', i === centre); });
  }
  mark(2);
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  function step() {
    list.appendChild(list.firstElementChild.cloneNode(true));   // top word re-appears at the bottom
    list.style.transition = 'transform ' + SCROLL_MS + 'ms ease-in-out';
    list.style.transform = 'translateY(calc(var(--row) * -1))';
    mark(3);
    setTimeout(function () {
      list.style.transition = 'none';
      list.removeChild(list.firstElementChild);
      list.style.transform = 'translateY(0)';
      void list.offsetHeight;
      setTimeout(step, PAUSE_MS);
    }, SCROLL_MS + 40);
  }
  setTimeout(step, PAUSE_MS);
})();
