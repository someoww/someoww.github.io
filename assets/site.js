/* Shared site behaviour: theme switch, opening sequence, scroll reveals, top bar. */
(function () {
  'use strict';

  var root = document.documentElement;
  var themeBtn = document.getElementById('themeBtn');

  /* ---------- theme ---------- */

  function currentTheme() {
    return root.dataset.theme === 'light' ? 'light' : 'dark';
  }

  function syncThemeUI(theme) {
    var isDark = theme !== 'light';
    root.dataset.theme = isDark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#05071f' : '#e9eeff');
    if (!themeBtn) return;
    themeBtn.setAttribute('aria-pressed', String(isDark));
    themeBtn.setAttribute('aria-label', isDark ? 'Switch to day mode' : 'Switch to night mode');
  }

  syncThemeUI(currentTheme());

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('theme_preference', next); } catch (_) {}
      syncThemeUI(next);
      try {
        window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: next } }));
      } catch (_) {}
    });
  }

  /* ---------- opening sequence ---------- */

  var splitEls = document.querySelectorAll('[data-split]');
  var letterIndex = 0;
  Array.prototype.forEach.call(splitEls, function (el) {
    var text = el.textContent;
    el.textContent = '';
    Array.prototype.forEach.call(text, function (ch) {
      var span = document.createElement('span');
      span.className = 'ch';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = ch;
      span.style.setProperty('--i', letterIndex++);
      el.appendChild(span);
    });
  });

  function ready() {
    requestAnimationFrame(function () { root.classList.add('is-ready'); });
  }

  if (document.fonts && document.fonts.ready) {
    var settled = false;
    var go = function () {
      if (settled) return;
      settled = true;
      ready();
    };
    document.fonts.ready.then(go);
    window.setTimeout(go, 1100);
  } else {
    ready();
  }

  /* ---------- reveal on scroll ---------- */

  var revealEls = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  if (revealEls.length) {
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm || !('IntersectionObserver' in window)) {
      revealEls.forEach(function (el) { el.classList.add('in'); });
    } else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
      revealEls.forEach(function (el) { io.observe(el); });
    }
  }

  /* ---------- top bar state ---------- */

  var topbar = document.querySelector('.topbar');
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      if (topbar) topbar.classList.toggle('is-scrolled', y > 28);
      if (document.body.dataset.bloom === 'index') {
        document.body.classList.toggle('is-reading', y > window.innerHeight * 0.52);
      }
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- skip link ---------- */

  var skipLink = document.querySelector('.skip-link');
  var main = document.getElementById('main');
  if (skipLink && main) {
    skipLink.addEventListener('click', function () {
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      main.focus();
    });
  }
})();
