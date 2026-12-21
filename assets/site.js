/* Shared site behaviour: theme switch, opening sequence, scroll reveals, top bar. */
(function () {
  'use strict';

  var root = document.documentElement;
  var themeBtn = document.getElementById('themeBtn');
  var topbar = document.querySelector('.topbar');

  /* ---------- theme ---------- */

  function currentTheme() {
    return root.dataset.theme === 'light' ? 'light' : 'dark';
  }

  function syncThemeUI(theme) {
    var isDark = theme !== 'light';
    var isRose = root.dataset.tone === 'rose' || (document.body && document.body.dataset.tone === 'rose');
    root.dataset.theme = isDark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isRose ? (isDark ? '#140b18' : '#f6eaef') : (isDark ? '#05071f' : '#e9eeff'));
    }
    if (!themeBtn) return;
    themeBtn.setAttribute('aria-label', isDark ? 'Switch to day mode' : 'Switch to night mode');
  }

  syncThemeUI(currentTheme());

  if (themeBtn) {
    var spinTimer = 0;
    themeBtn.addEventListener('click', function () {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('theme_preference', next); } catch (_) {}
      themeBtn.classList.remove('is-switching');
      void themeBtn.offsetWidth;
      themeBtn.classList.add('is-switching');
      if (spinTimer) window.clearTimeout(spinTimer);
      spinTimer = window.setTimeout(function () {
        themeBtn.classList.remove('is-switching');
        spinTimer = 0;
      }, 540);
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
      span.textContent = ch === ' ' ? '\u00a0' : ch;
      span.style.setProperty('--i', letterIndex++);
      el.appendChild(span);
    });
  });

  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ready() {
    if (calm) {
      root.classList.add('is-ready');
      return;
    }
    requestAnimationFrame(function () { root.classList.add('is-ready'); });
  }

  if (calm) {
    ready();
  } else if (document.fonts && document.fonts.ready) {
    var settled = false;
    var go = function () {
      if (settled) return;
      settled = true;
      ready();
    };
    document.fonts.ready.then(go);
    window.setTimeout(go, 650);
  } else {
    ready();
  }
  window.setTimeout(function () { root.classList.add('is-ready'); }, 1600);

  /* ---------- reveal on scroll ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  if (revealEls.length) {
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

  /* ---------- mobile menu ---------- */

  var navToggle = document.getElementById('navToggle');
  var primaryNav = document.getElementById('primaryNav');
  if (topbar && navToggle && primaryNav) {
    var setNavOpen = function (open) {
      topbar.classList.toggle('nav-open', open);
      navToggle.setAttribute('aria-expanded', String(open));
      navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    navToggle.addEventListener('click', function (e) {
      var open = !topbar.classList.contains('nav-open');
      setNavOpen(open);
      if (open && e.detail === 0) {
        var first = primaryNav.querySelector('a');
        if (first) first.focus();
      }
    });
    navToggle.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab' || e.shiftKey || !topbar.classList.contains('nav-open')) return;
      var first = primaryNav.querySelector('a');
      if (!first) return;
      e.preventDefault();
      first.focus();
    });
    primaryNav.addEventListener('click', function (e) {
      var link = e.target.closest('a');
      if (!link) return;
      setNavOpen(false);
      if ((link.getAttribute('href') || '').charAt(0) === '#') navToggle.focus();
    });
    document.addEventListener('click', function (e) {
      if (topbar.classList.contains('nav-open') && !topbar.contains(e.target)) setNavOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && topbar.classList.contains('nav-open')) {
        setNavOpen(false);
        navToggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 900) setNavOpen(false);
    }, { passive: true });
  }

  /* ---------- top bar & nav scroll-spy ---------- */

  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav a[href^="#"]'))
    .map(function (link) {
      var id = link.getAttribute('href').slice(1);
      var target = id ? document.getElementById(id) : null;
      return target ? { link: link, target: target } : null;
    })
    .filter(Boolean);

  function updateNavSpy(y) {
    if (!navLinks.length) return;
    var threshold = window.innerHeight * 0.36;
    var nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 24;
    var active = null;
    if (nearBottom) {
      active = navLinks[navLinks.length - 1];
    } else {
      for (var i = 0; i < navLinks.length; i++) {
        if (navLinks[i].target.getBoundingClientRect().top <= threshold) {
          active = navLinks[i];
        }
      }
    }
    navLinks.forEach(function (item) {
      var current = item === active;
      item.link.classList.toggle('is-current', current);
      if (current) item.link.setAttribute('aria-current', 'location');
      else item.link.removeAttribute('aria-current');
    });
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      var p = maxScroll > 0 ? Math.min(1, Math.max(0, y / maxScroll)) : 0;
      root.style.setProperty('--scroll-p', p.toFixed(4));
      if (topbar) topbar.classList.toggle('is-scrolled', y > 28);
      if (document.body.dataset.bloom === 'index') {
        document.body.classList.toggle('is-reading', y > window.innerHeight * 0.52);
      }
      updateNavSpy(y);
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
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
