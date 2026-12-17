(function () {
  'use strict';

  // Theme toggle (shared key with the summary pages, so the choice carries across the site)
  var themeBtn = document.getElementById('themeBtn');
  var themeLabel = themeBtn ? themeBtn.querySelector('.theme-label') : null;

  function syncThemeUI(theme) {
    var isDark = theme === 'dark';
    document.documentElement.dataset.theme = theme;
    if (!themeBtn) return;
    themeBtn.setAttribute('aria-pressed', String(isDark));
    themeBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    if (themeLabel) themeLabel.textContent = isDark ? 'Light' : 'Dark';
  }

  syncThemeUI(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('theme_preference', next); } catch (_) {}
      syncThemeUI(next);
    });
  }

  // Skip link: move focus into <main>
  var skipLink = document.querySelector('.skip-link');
  var main = document.getElementById('main');
  if (skipLink && main) {
    skipLink.addEventListener('click', function () {
      if (!main.hasAttribute('tabindex')) {
        main.setAttribute('tabindex', '-1');
      }
      main.focus();
    });
  }
})();
