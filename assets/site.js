(function () {
  'use strict';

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
