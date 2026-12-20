/* Ledger reading behaviour shared by Dhruva and BaganGate. */
(function () {
  'use strict';

  var ledger = document.getElementById('ledger');
  if (!ledger) return;

  var points = Array.prototype.slice.call(document.querySelectorAll('.point'));
  var indices = points.map(function (p) { return p.querySelector('.point-index'); });
  var ruler = document.getElementById('ruler');
  var dialNum = document.getElementById('dialNum');
  var dialArc = document.getElementById('dialArc');
  var meridianTrack = document.querySelector('.meridian-track');
  var meridianFill = document.getElementById('meridianFill');
  var whisper = document.getElementById('whisper');
  var modeBtns = Array.prototype.slice.call(document.querySelectorAll('[data-set-mode]'));
  var prevPointBtn = document.getElementById('prevPointBtn');
  var nextPointBtn = document.getElementById('nextPointBtn');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var total = points.length;
  if (!total) return;
  var circumference = 2 * Math.PI * 15; // 94.2477
  var activeIdx = 0;
  var hasActivated = false;
  var dotCenters = [];

  // Ensure every ledger page has a top fade veil beneath the fixed header
  if (!document.querySelector('.veil-top')) {
    var veilTop = document.createElement('div');
    veilTop.className = 'veil-top';
    veilTop.setAttribute('aria-hidden', 'true');
    var veilBottom = document.querySelector('.veil-bottom');
    if (veilBottom && veilBottom.parentNode) {
      veilBottom.parentNode.insertBefore(veilTop, veilBottom);
    } else {
      document.body.appendChild(veilTop);
    }
  }

  function positionMeridian() {
    if (!meridianTrack || !meridianFill) return;
    var ledgerTop = ledger.getBoundingClientRect().top + window.scrollY;
    dotCenters = indices.map(function (el) {
      if (!el) return 0;
      var r = el.getBoundingClientRect();
      return (r.top + window.scrollY + r.height * 0.5) - ledgerTop;
    });
    if (dotCenters.length < 2) return;
    var start = dotCenters[0];
    var span = Math.max(1, dotCenters[dotCenters.length - 1] - start);
    meridianTrack.style.top = start.toFixed(1) + 'px';
    meridianTrack.style.height = span.toFixed(1) + 'px';
    meridianFill.style.top = start.toFixed(1) + 'px';
    meridianFill.style.height = span.toFixed(1) + 'px';
    updateMeridianFill();
  }

  function updateMeridianFill() {
    if (!meridianFill || dotCenters.length < 2) return;
    if (document.body.dataset.mode === 'all') {
      meridianFill.style.transform = 'scaleY(1)';
      return;
    }
    var start = dotCenters[0];
    var span = Math.max(1, dotCenters[dotCenters.length - 1] - start);
    var frac = (dotCenters[activeIdx] - start) / span;
    meridianFill.style.transform = 'scaleY(' + Math.max(0, Math.min(1, frac)).toFixed(4) + ')';
  }

  // Build the right-edge hairline ruler
  var ticks = ruler ? points.map(function (pt, idx) {
    var btn = document.createElement('button');
    var num = String(idx + 1).padStart(2, '0');
    btn.type = 'button';
    btn.className = 'tick' + (idx === 0 ? ' is-active' : '');
    btn.setAttribute('data-num', num);
    btn.setAttribute('aria-label', 'Go to point ' + (idx + 1));
    btn.innerHTML = '<span></span>';
    btn.addEventListener('click', function () { focusPoint(idx); });
    ruler.appendChild(btn);
    return btn;
  }) : [];

  function setActive(idx) {
    var clamped = Math.max(0, Math.min(total - 1, idx));
    var changed = clamped !== activeIdx;
    if (!changed && points[clamped].classList.contains('is-active')) return;
    activeIdx = clamped;
    points.forEach(function (p, i) { p.classList.toggle('is-active', i === activeIdx); });
    ticks.forEach(function (t, i) { t.classList.toggle('is-active', i === activeIdx); });
    if (dialNum) dialNum.textContent = String(activeIdx + 1).padStart(2, '0');
    if (dialArc) {
      var frac = (activeIdx + 1) / total;
      dialArc.style.strokeDashoffset = (circumference * (1 - frac)).toFixed(2);
    }
    if (prevPointBtn) prevPointBtn.disabled = activeIdx === 0;
    if (nextPointBtn) nextPointBtn.disabled = activeIdx === total - 1;
    updateMeridianFill();
    if (hasActivated && changed && window.Bloom && typeof window.Bloom.pulse === 'function') {
      window.Bloom.pulse((activeIdx + 1) / total);
    }
    hasActivated = true;
  }

  function focusPoint(idx) {
    var clamped = Math.max(0, Math.min(total - 1, idx));
    setActive(clamped);
    var pt = points[clamped];
    var rect = pt.getBoundingClientRect();
    var behavior = reduceMotion ? 'auto' : 'smooth';
    if (rect.height > window.innerHeight * 0.62) {
      var targetTop = Math.max(0, window.scrollY + rect.top - 112);
      window.scrollTo({ top: targetTop, behavior: behavior });
    } else {
      pt.scrollIntoView({ behavior: behavior, block: 'center' });
    }
  }

  if (prevPointBtn) {
    prevPointBtn.addEventListener('click', function () { focusPoint(activeIdx - 1); });
  }
  if (nextPointBtn) {
    nextPointBtn.addEventListener('click', function () { focusPoint(activeIdx + 1); });
  }

  // Click a dimmed statement in focus mode to bring it to the centre
  points.forEach(function (pt, idx) {
    pt.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('a')) return;
      if (document.body.dataset.mode === 'focus' && idx !== activeIdx) {
        focusPoint(idx);
      }
    });
  });

  // Scroll-driven optical-centre detection
  var rafId = null;
  function onScroll() {
    if (whisper && window.scrollY > 40) whisper.classList.add('is-hidden');
    if (rafId) return;
    rafId = requestAnimationFrame(function () {
      rafId = null;
      var targetY = window.innerHeight * 0.44;
      var bestIdx = 0;
      var bestDist = Infinity;
      points.forEach(function (pt, idx) {
        var rect = pt.getBoundingClientRect();
        var mid = rect.top + rect.height * 0.5;
        var dist = Math.abs(mid - targetY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });
      setActive(bestIdx);
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', function () {
    positionMeridian();
    onScroll();
  }, { passive: true });

  // Mode switch (Focus / All)
  function setMode(mode) {
    document.body.dataset.mode = mode;
    modeBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.setMode === mode));
    });
    requestAnimationFrame(function () {
      positionMeridian();
      if (mode === 'all') {
        if (whisper) whisper.classList.add('is-hidden');
      } else {
        onScroll();
      }
    });
  }

  modeBtns.forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.dataset.setMode); });
  });

  // Keyboard navigation
  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowDown' || e.key === 'j') {
      if (document.body.dataset.mode === 'focus') {
        e.preventDefault();
        focusPoint(activeIdx + 1);
      }
    } else if (e.key === 'ArrowUp' || e.key === 'k') {
      if (document.body.dataset.mode === 'focus') {
        e.preventDefault();
        focusPoint(activeIdx - 1);
      }
    } else if (e.key === 'f') {
      setMode(document.body.dataset.mode === 'focus' ? 'all' : 'focus');
    }
  });

  // Start cleanly at point 1, then re-measure once webfonts settle
  setActive(0);
  positionMeridian();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(positionMeridian);
  }
})();
