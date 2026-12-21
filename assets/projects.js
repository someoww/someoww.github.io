/* Projects in bloom: chip index, gentle heliotropism, and flower pulses. */
(function () {
  'use strict';

  var reduceQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var calm = !!(reduceQuery && reduceQuery.matches);

  var specimens = Array.prototype.slice.call(document.querySelectorAll('.specimen[data-specimen]'));
  var chips = Array.prototype.slice.call(document.querySelectorAll('.bloom-chip[data-chip]'));
  if (!specimens.length) return;

  var chipFor = {};
  chips.forEach(function (chip) {
    chipFor[chip.getAttribute('data-chip')] = chip;
  });

  var pulseTimers = {};
  var pulseProgress = { dhruva: 0.24, bagangate: 0.5, data: 0.76 };

  function pulse(name) {
    var specimen = document.querySelector('.specimen[data-specimen="' + name + '"]');
    if (!specimen) return;
    specimen.classList.remove('is-pulsing');
    void specimen.offsetWidth;
    specimen.classList.add('is-pulsing');
    if (pulseTimers[name]) window.clearTimeout(pulseTimers[name]);
    pulseTimers[name] = window.setTimeout(function () {
      specimen.classList.remove('is-pulsing');
      pulseTimers[name] = 0;
    }, 1800);
    if (window.Bloom && typeof window.Bloom.pulse === 'function') {
      window.Bloom.pulse(pulseProgress[name] || 0.5);
    }
  }

  /* ---------- chip state ---------- */

  var narrow = window.matchMedia ? window.matchMedia('(max-width: 1000px)') : { matches: false };
  var hoveredName = null;
  var pinnedName = null;

  function setCurrent(name, announce) {
    chips.forEach(function (chip) {
      var on = chip.getAttribute('data-chip') === name;
      chip.classList.toggle('is-current', on);
      if (on && announce) chip.setAttribute('aria-current', 'location');
      else chip.removeAttribute('aria-current');
    });
  }

  function scrollActiveName() {
    if (!narrow.matches) return null;
    var threshold = window.innerHeight * 0.44;
    var active = null;
    specimens.forEach(function (specimen) {
      var top = specimen.getBoundingClientRect().top;
      if (top <= threshold) active = specimen.getAttribute('data-specimen');
    });
    return active;
  }

  function syncChips() {
    if (hoveredName) {
      setCurrent(hoveredName, false);
      return;
    }
    var name = narrow.matches ? scrollActiveName() : pinnedName;
    setCurrent(name, true);
  }

  specimens.forEach(function (specimen) {
    var name = specimen.getAttribute('data-specimen');
    var chip = chipFor[name];
    if (!chip) return;
    chip.addEventListener('pointerenter', function (e) {
      if (e.pointerType === 'touch') return;
      hoveredName = name;
      setCurrent(name, false);
    });
    chip.addEventListener('pointerleave', function () {
      if (hoveredName === name) hoveredName = null;
      syncChips();
    });
    chip.addEventListener('focus', function () {
      hoveredName = name;
      setCurrent(name, false);
    });
    chip.addEventListener('blur', function () {
      if (hoveredName === name) hoveredName = null;
      syncChips();
    });
  });

  chips.forEach(function (chip) {
    var name = chip.getAttribute('data-chip');
    chip.addEventListener('click', function () {
      pinnedName = name;
      setCurrent(name, true);
      pulse(name);
    });
  });

  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      if (!hoveredName) syncChips();
    });
  }, { passive: true });

  window.addEventListener('resize', function () {
    if (!hoveredName) syncChips();
  }, { passive: true });

  /* ---------- heliotropism: the bloom head leans toward the pointer ---------- */

  if (!calm && window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    specimens.forEach(function (specimen) {
      var stage = specimen.querySelector('.bloom-stage');
      if (!stage) return;
      var frame = 0;
      var next = null;

      function apply() {
        frame = 0;
        if (!next) return;
        specimen.style.setProperty('--lean-x', next.x.toFixed(2) + 'px');
        specimen.style.setProperty('--lean-y', next.y.toFixed(2) + 'px');
        specimen.style.setProperty('--lean-rot', next.rot.toFixed(2) + 'deg');
      }

      stage.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch') return;
        var rect = stage.getBoundingClientRect();
        var dx = (e.clientX - rect.left - rect.width / 2) / (rect.width / 2);
        var dy = (e.clientY - rect.top - rect.height * 0.42) / (rect.height / 2);
        dx = Math.max(-1, Math.min(1, dx));
        dy = Math.max(-1, Math.min(1, dy));
        next = {
          x: dx * 7.5,
          y: dy * 5.5 - 2,
          rot: dx * 2.4
        };
        if (!frame) frame = requestAnimationFrame(apply);
      }, { passive: true });

      stage.addEventListener('pointerleave', function () {
        next = { x: 0, y: 0, rot: 0 };
        if (!frame) frame = requestAnimationFrame(apply);
      }, { passive: true });
    });
  }

  /* ---------- deep link pulses ---------- */

  function pulseFromHash() {
    var id = (window.location.hash || '').replace('#', '');
    if (!id) return;
    var target = document.getElementById(id);
    if (!target || !target.classList.contains('specimen')) return;
    pinnedName = id;
    setCurrent(id, true);
    window.setTimeout(function () { pulse(id); }, 380);
  }

  if (document.readyState === 'complete') pulseFromHash();
  else window.addEventListener('load', pulseFromHash, { once: true });
  window.addEventListener('hashchange', pulseFromHash);

  if (calm) {
    setCurrent(null, true);
    pinnedName = null;
  } else {
    syncChips();
  }
})();
