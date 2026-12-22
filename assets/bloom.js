/* Indigo Bloom: living botanical night-garden & watercolor day-garden canvas.
   Layered veined silk petals, glowing stamen cores, translucent double-ring
   notched blossoms, jasmine star-blossoms, drifting water caustics, specular
   surface glints, contact halos, concentric pond ripples, constellation pulses,
   drifting petal stream, bioluminescent motes, interactive breeze & wakes, and
   calm scroll momentum. All sprites and radial glow textures are pre-rendered
   once per theme build; the render loop performs zero per-frame object, array,
   or canvas allocations. */
(function () {
  'use strict';

  var canvas = document.getElementById('bloom');
  if (!canvas) return;
  var ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  var root = document.documentElement;
  var body = document.body;
  var TAU = Math.PI * 2;
  var pageMode = body.getAttribute('data-bloom') || 'index';

  var reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduce = reduceQuery.matches;
  /* Keep flowers and water serenely motioned even when OS reduced-motion is set;
     dial back pace slightly instead of freezing to a static image. */
  var motionScale = reduce ? 0.78 : 1.0;

  var W = 0, H = 0, DPR = 1, S = 900;
  var theme = root.dataset.theme === 'light' ? 'light' : 'dark';
  var isRose = root.dataset.tone === 'rose' || body.dataset.tone === 'rose';
  var scene = null;
  var bgGrad = null;
  var vignette = null;

  /* Pointer & breeze state */
  var px = 0, py = 0, tx = 0, ty = 0;
  var mx = 0, my = 0, mtx = 0, mty = 0;
  var pvx = 0, pvy = 0;
  var prevMx = 0, prevMy = 0;
  var pointerActive = false;
  var auraAlpha = 0;
  var lastWakeX = -999;
  var lastWakeY = -999;
  var lastWakeTime = 0;

  /* Scroll momentum state */
  var scrollYSmooth = 0;
  var scrollVel = 0;
  var scrollRotOffset = 0;

  /* Ledger pulse state */
  var pulseEnergy = 0;
  var pulseAge = 0;
  var pulseOriginX = 0.5;
  var pulseOriginY = 0.5;

  /* Timing state */
  var t0 = performance.now();
  var lastFrame = t0;
  var elapsed = 0;
  var pausedAt = 0;
  var rafId = 0;
  var running = false;

  /* Pre-allocated projection scratch registers (zero per-frame allocations) */
  var _x = 0, _y = 0, _R = 0;
  var _ax = 0, _ay = 0, _bx = 0, _by = 0, _cx = 0, _cy = 0;

  /* ---------- helpers ---------- */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function easeOutCubic(u) {
    var inv = 1 - clamp(u, 0, 1);
    return 1 - inv * inv * inv;
  }

  function easeOutQuint(u) {
    var inv = 1 - clamp(u, 0, 1);
    return 1 - inv * inv * inv * inv * inv;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function leafProfile(u, blunt) {
    if (u <= 0 || u >= 1) return 0;
    var s = Math.sin(Math.PI * Math.pow(u, 0.78));
    if (s <= 0) return 0;
    return Math.pow(s, blunt);
  }

  /* Notched silk blossom petal half-width (cosmos/camellia/hibiscus feel) */
  function silkPetalWidth(u, belly) {
    if (u <= 0) return 0;
    var swell = Math.sin(Math.PI * Math.pow(Math.min(u, 0.96), 0.72));
    var flare = 0.68 + 0.52 * smoothstep(0.14, 0.72, u);
    var w = belly * Math.pow(Math.max(0, swell), 0.58) * flare;
    /* Gentle ruffled silk shoulder modulation */
    w *= 1 + 0.04 * Math.sin(u * Math.PI * 3.0);
    return Math.max(0, w);
  }

  /* ---------- palettes ---------- */

  var PAL = {
    dark: {
      isLight: false,
      bg: [[0, '#0a1562'], [0.46, '#070e42'], [1, '#030519']],
      petal: [
        { base: 'rgba(20,34,136,0.92)', mid: 'rgba(42,67,216,0.90)', tip: 'rgba(104,132,252,0.88)', sheen: 'rgba(188,208,255,0.34)', vein: 'rgba(206,222,255,0.38)', rib: 'rgba(232,240,255,0.50)', shade: 'rgba(3,5,28,', rim0: 'rgba(160,185,255,0)', rim1: 'rgba(214,228,255,0.54)', alphaMul: 1 },
        { base: 'rgba(26,46,164,0.90)', mid: 'rgba(60,92,242,0.88)', tip: 'rgba(136,162,255,0.86)', sheen: 'rgba(214,228,255,0.38)', vein: 'rgba(222,234,255,0.44)', rib: 'rgba(240,246,255,0.56)', shade: 'rgba(3,5,28,', rim0: 'rgba(176,198,255,0)', rim1: 'rgba(228,238,255,0.58)', alphaMul: 1 },
        { base: 'rgba(36,60,192,0.88)', mid: 'rgba(88,120,252,0.86)', tip: 'rgba(176,198,255,0.85)', sheen: 'rgba(232,242,255,0.42)', vein: 'rgba(234,242,255,0.50)', rib: 'rgba(248,251,255,0.62)', shade: 'rgba(3,5,28,', rim0: 'rgba(196,214,255,0)', rim1: 'rgba(240,246,255,0.64)', alphaMul: 1 },
        { base: 'rgba(46,74,212,0.86)', mid: 'rgba(112,144,255,0.84)', tip: 'rgba(206,222,255,0.86)', sheen: 'rgba(246,250,255,0.46)', vein: 'rgba(244,248,255,0.56)', rib: 'rgba(255,255,255,0.68)', shade: 'rgba(3,5,28,', rim0: 'rgba(218,230,255,0)', rim1: 'rgba(250,252,255,0.68)', alphaMul: 1 }
      ],
      core: {
        heart0: 'rgba(148,178,255,0.56)', heart1: 'rgba(58,90,238,0.18)', heart2: 'rgba(16,28,110,0)',
        filament: 'rgba(196,214,255,0.58)',
        anther: '#f2f6ff',
        antherGlow: 'rgba(156,188,255,',
        ring: 'rgba(222,234,255,0.72)'
      },
      layered: {
        outerBase: 'rgba(14,26,108,0.78)', outerTip: 'rgba(22,38,136,0.22)',
        innerBase: 'rgba(24,42,148,0.66)', innerTip: 'rgba(56,88,220,0.20)',
        rim: 'rgba(152,178,255,0.34)', rimInner: 'rgba(198,216,255,0.36)',
        vein: 'rgba(168,194,255,0.16)',
        heart: 'rgba(128,158,255,0.38)', heartCore: 'rgba(226,236,255,0.62)',
        stippleLight: 'rgba(220,234,255,0.06)', stippleDark: 'rgba(2,4,22,0.10)',
        alpha: 0.90
      },
      glow: ['rgba(62,96,248,0.44)', 'rgba(34,60,204,0.18)', 'rgba(10,20,90,0)'],
      star: {
        base: '#ffffff', mid: '#c8d8ff', tip: '#82a2ff',
        glow: 'rgba(146,178,255,', haloAlt: 'rgba(218,232,255,', core: '#ffffff'
      },
      mote: { glow: 'rgba(186,208,255,', core: 'rgba(244,248,255,' },
      bead: { glow: 'rgba(176,202,255,', core: 'rgba(255,255,255,' },
      aura: ['rgba(156,184,255,0.075)', 'rgba(92,126,246,0.028)', 'rgba(32,56,180,0)'],
      gust: ['rgba(174,198,255,0.13)', 'rgba(98,132,248,0.045)', 'rgba(16,28,110,0)'],
      water: {
        caustic: [132, 166, 255],
        causticAlpha: 0.19,
        ripple: 'rgba(156,186,255,',
        rippleHi: 'rgba(226,238,255,',
        glint: 'rgba(196,216,255,',
        contact: ['rgba(2,4,22,0.52)', 'rgba(6,12,56,0.22)', 'rgba(6,12,56,0)']
      },
      line: 'rgba(168,190,255,1)',
      veilHex: '#04061c',
      vignette: 'rgba(3,5,20,0.50)',
      comp: 'lighter',
      drifterAlpha: 0.86
    },
    light: {
      isLight: true,
      bg: [[0, '#f8faff'], [0.52, '#edf2ff'], [1, '#dde5ff']],
      petal: [
        { base: 'rgba(118,142,226,0.52)', mid: 'rgba(156,176,242,0.42)', tip: 'rgba(220,230,255,0.22)', sheen: 'rgba(255,255,255,0.52)', vein: 'rgba(255,255,255,0.68)', rib: 'rgba(66,88,184,0.28)', shade: 'rgba(42,62,158,', rim0: 'rgba(255,255,255,0.10)', rim1: 'rgba(255,255,255,0.78)', alphaMul: 0.92 },
        { base: 'rgba(104,130,222,0.50)', mid: 'rgba(144,166,238,0.40)', tip: 'rgba(210,222,254,0.20)', sheen: 'rgba(255,255,255,0.56)', vein: 'rgba(255,255,255,0.72)', rib: 'rgba(60,82,178,0.30)', shade: 'rgba(42,62,158,', rim0: 'rgba(255,255,255,0.12)', rim1: 'rgba(255,255,255,0.82)', alphaMul: 0.90 },
        { base: 'rgba(92,118,214,0.48)', mid: 'rgba(132,156,236,0.38)', tip: 'rgba(202,216,252,0.18)', sheen: 'rgba(255,255,255,0.60)', vein: 'rgba(255,255,255,0.76)', rib: 'rgba(54,76,170,0.32)', shade: 'rgba(38,56,148,', rim0: 'rgba(255,255,255,0.14)', rim1: 'rgba(255,255,255,0.84)', alphaMul: 0.88 },
        { base: 'rgba(84,110,208,0.46)', mid: 'rgba(122,148,232,0.36)', tip: 'rgba(196,212,252,0.16)', sheen: 'rgba(255,255,255,0.64)', vein: 'rgba(255,255,255,0.80)', rib: 'rgba(48,70,164,0.34)', shade: 'rgba(36,52,142,', rim0: 'rgba(255,255,255,0.16)', rim1: 'rgba(255,255,255,0.88)', alphaMul: 0.86 }
      ],
      core: {
        heart0: 'rgba(255,255,255,0.78)', heart1: 'rgba(164,186,250,0.28)', heart2: 'rgba(255,255,255,0)',
        filament: 'rgba(66,88,176,0.46)',
        anther: '#ffffff',
        antherGlow: 'rgba(94,122,226,',
        ring: 'rgba(72,96,184,0.42)'
      },
      layered: {
        /* Ultra-airy watercolor silk — zero thick pale-blue blobs */
        outerBase: 'rgba(126,150,232,0.28)', outerTip: 'rgba(208,220,255,0.06)',
        innerBase: 'rgba(146,168,240,0.24)', innerTip: 'rgba(244,248,255,0.08)',
        rim: 'rgba(96,120,210,0.24)', rimInner: 'rgba(255,255,255,0.72)',
        vein: 'rgba(84,108,198,0.16)',
        heart: 'rgba(104,128,218,0.20)', heartCore: 'rgba(255,255,255,0.84)',
        stippleLight: 'rgba(255,255,255,0.14)', stippleDark: 'rgba(54,76,168,0.05)',
        alpha: 0.84
      },
      glow: ['rgba(255,255,255,0.78)', 'rgba(218,228,255,0.26)', 'rgba(255,255,255,0)'],
      star: {
        base: '#ffffff', mid: '#88a2ee', tip: '#526fd8',
        glow: 'rgba(126,152,240,', haloAlt: 'rgba(255,255,255,', core: '#637fe2'
      },
      mote: { glow: 'rgba(102,130,224,', core: 'rgba(255,255,255,' },
      bead: { glow: 'rgba(88,116,214,', core: 'rgba(255,255,255,' },
      aura: ['rgba(255,255,255,0.22)', 'rgba(154,176,244,0.065)', 'rgba(154,176,244,0)'],
      gust: ['rgba(255,255,255,0.22)', 'rgba(148,172,244,0.055)', 'rgba(148,172,244,0)'],
      water: {
        caustic: [255, 255, 255],
        causticAlpha: 0.40,
        ripple: 'rgba(84,110,206,',
        rippleHi: 'rgba(255,255,255,',
        glint: 'rgba(255,255,255,',
        contact: ['rgba(58,82,174,0.18)', 'rgba(116,142,226,0.07)', 'rgba(116,142,226,0)']
      },
      line: 'rgba(58,80,170,1)',
      veilHex: '#ebf0ff',
      vignette: 'rgba(182,198,252,0.28)',
      comp: 'source-over',
      drifterAlpha: 0.78
    }
  };

  var PAL_ROSE = {
    dark: {
      isLight: false,
      bg: [[0, '#2c122b'], [0.46, '#1b0d21'], [1, '#100715']],
      petal: [
        { base: 'rgba(80,34,60,0.92)', mid: 'rgba(130,62,96,0.90)', tip: 'rgba(196,126,158,0.88)', sheen: 'rgba(248,214,228,0.34)', vein: 'rgba(248,216,230,0.36)', rib: 'rgba(254,234,242,0.48)', shade: 'rgba(20,6,22,', rim0: 'rgba(232,174,200,0)', rim1: 'rgba(252,226,238,0.52)', alphaMul: 1 },
        { base: 'rgba(98,42,72,0.90)', mid: 'rgba(150,76,112,0.88)', tip: 'rgba(214,148,178,0.86)', sheen: 'rgba(252,224,236,0.38)', vein: 'rgba(252,226,238,0.42)', rib: 'rgba(255,240,246,0.54)', shade: 'rgba(20,6,22,', rim0: 'rgba(240,190,214,0)', rim1: 'rgba(255,234,244,0.56)', alphaMul: 1 },
        { base: 'rgba(116,54,88,0.88)', mid: 'rgba(174,94,132,0.86)', tip: 'rgba(230,174,198,0.85)', sheen: 'rgba(255,236,244,0.42)', vein: 'rgba(254,234,243,0.48)', rib: 'rgba(255,246,250,0.60)', shade: 'rgba(20,6,22,', rim0: 'rgba(246,204,224,0)', rim1: 'rgba(255,242,248,0.62)', alphaMul: 1 },
        { base: 'rgba(132,64,100,0.86)', mid: 'rgba(192,114,150,0.84)', tip: 'rgba(242,198,218,0.86)', sheen: 'rgba(255,246,250,0.46)', vein: 'rgba(255,242,247,0.54)', rib: 'rgba(255,252,253,0.66)', shade: 'rgba(20,6,22,', rim0: 'rgba(252,218,234,0)', rim1: 'rgba(255,248,251,0.66)', alphaMul: 1 }
      ],
      core: {
        heart0: 'rgba(246,200,218,0.50)', heart1: 'rgba(168,84,122,0.18)', heart2: 'rgba(42,14,34,0)',
        filament: 'rgba(246,214,228,0.56)',
        anther: '#fff6f8',
        antherGlow: 'rgba(242,192,210,',
        ring: 'rgba(250,222,234,0.68)'
      },
      layered: {
        outerBase: 'rgba(54,22,48,0.78)', outerTip: 'rgba(84,36,68,0.22)',
        innerBase: 'rgba(78,34,64,0.66)', innerTip: 'rgba(154,84,118,0.20)',
        rim: 'rgba(232,178,204,0.32)', rimInner: 'rgba(248,212,228,0.34)',
        vein: 'rgba(236,186,210,0.16)',
        heart: 'rgba(222,162,190,0.36)', heartCore: 'rgba(255,240,246,0.60)',
        stippleLight: 'rgba(252,226,238,0.06)', stippleDark: 'rgba(14,4,16,0.10)',
        alpha: 0.90
      },
      glow: ['rgba(198,112,150,0.38)', 'rgba(130,62,98,0.16)', 'rgba(42,16,36,0)'],
      star: {
        base: '#fff8fa', mid: '#f0ccd9', tip: '#d496b2',
        glow: 'rgba(240,186,210,', haloAlt: 'rgba(255,232,224,', core: '#fff9fb'
      },
      mote: { glow: 'rgba(246,204,196,', core: 'rgba(255,248,244,' },
      bead: { glow: 'rgba(246,198,218,', core: 'rgba(255,250,252,' },
      aura: ['rgba(242,192,212,0.075)', 'rgba(182,102,140,0.028)', 'rgba(64,24,48,0)'],
      gust: ['rgba(246,200,218,0.12)', 'rgba(186,108,144,0.042)', 'rgba(46,18,38,0)'],
      water: {
        caustic: [244, 188, 214],
        causticAlpha: 0.18,
        ripple: 'rgba(238,184,210,',
        rippleHi: 'rgba(255,238,246,',
        glint: 'rgba(252,222,236,',
        contact: ['rgba(12,4,16,0.54)', 'rgba(38,14,34,0.22)', 'rgba(38,14,34,0)']
      },
      line: 'rgba(230,178,202,1)',
      veilHex: '#150a19',
      vignette: 'rgba(12,5,16,0.52)',
      comp: 'lighter',
      drifterAlpha: 0.86
    },
    light: {
      isLight: true,
      bg: [[0, '#fef9fb'], [0.52, '#f9edf2'], [1, '#efdce5']],
      petal: [
        { base: 'rgba(192,130,158,0.48)', mid: 'rgba(216,166,188,0.38)', tip: 'rgba(244,224,233,0.20)', sheen: 'rgba(255,252,253,0.54)', vein: 'rgba(255,252,253,0.70)', rib: 'rgba(130,62,96,0.26)', shade: 'rgba(104,44,74,', rim0: 'rgba(255,250,252,0.10)', rim1: 'rgba(255,252,253,0.78)', alphaMul: 0.90 },
        { base: 'rgba(182,116,146,0.46)', mid: 'rgba(208,154,178,0.36)', tip: 'rgba(240,216,227,0.18)', sheen: 'rgba(255,252,253,0.58)', vein: 'rgba(255,252,253,0.74)', rib: 'rgba(122,56,88,0.28)', shade: 'rgba(98,40,68,', rim0: 'rgba(255,250,252,0.12)', rim1: 'rgba(255,252,253,0.82)', alphaMul: 0.88 },
        { base: 'rgba(170,104,134,0.44)', mid: 'rgba(198,142,168,0.34)', tip: 'rgba(236,208,221,0.16)', sheen: 'rgba(255,252,253,0.62)', vein: 'rgba(255,252,253,0.78)', rib: 'rgba(116,50,82,0.30)', shade: 'rgba(92,36,64,', rim0: 'rgba(255,250,252,0.14)', rim1: 'rgba(255,252,253,0.86)', alphaMul: 0.86 },
        { base: 'rgba(160,92,122,0.42)', mid: 'rgba(190,130,158,0.32)', tip: 'rgba(232,202,216,0.14)', sheen: 'rgba(255,252,253,0.66)', vein: 'rgba(255,252,253,0.82)', rib: 'rgba(108,44,76,0.32)', shade: 'rgba(86,32,58,', rim0: 'rgba(255,250,252,0.16)', rim1: 'rgba(255,252,253,0.88)', alphaMul: 0.84 }
      ],
      core: {
        heart0: 'rgba(255,250,252,0.80)', heart1: 'rgba(222,168,192,0.28)', heart2: 'rgba(255,250,252,0)',
        filament: 'rgba(132,64,96,0.44)',
        anther: '#fffdf9',
        antherGlow: 'rgba(182,102,134,',
        ring: 'rgba(136,68,98,0.40)'
      },
      layered: {
        /* Ultra-airy blush watercolor silk — zero thick pale-pink blobs */
        outerBase: 'rgba(202,146,172,0.26)', outerTip: 'rgba(244,224,233,0.05)',
        innerBase: 'rgba(216,166,188,0.22)', innerTip: 'rgba(255,248,251,0.07)',
        rim: 'rgba(160,88,120,0.22)', rimInner: 'rgba(255,250,252,0.74)',
        vein: 'rgba(146,78,108,0.15)',
        heart: 'rgba(170,98,130,0.18)', heartCore: 'rgba(255,252,253,0.84)',
        stippleLight: 'rgba(255,252,253,0.14)', stippleDark: 'rgba(116,52,82,0.05)',
        alpha: 0.82
      },
      glow: ['rgba(255,250,252,0.80)', 'rgba(242,216,228,0.26)', 'rgba(255,248,251,0)'],
      star: {
        base: '#fffdfd', mid: '#c682a1', tip: '#9e5476',
        glow: 'rgba(212,148,176,', haloAlt: 'rgba(255,250,252,', core: '#a85a7e'
      },
      mote: { glow: 'rgba(208,132,150,', core: 'rgba(255,250,246,' },
      bead: { glow: 'rgba(166,86,120,', core: 'rgba(255,252,253,' },
      aura: ['rgba(255,250,252,0.24)', 'rgba(222,164,190,0.068)', 'rgba(222,164,190,0)'],
      gust: ['rgba(255,250,252,0.22)', 'rgba(218,158,184,0.055)', 'rgba(218,158,184,0)'],
      water: {
        caustic: [255, 252, 253],
        causticAlpha: 0.38,
        ripple: 'rgba(158,88,120,',
        rippleHi: 'rgba(255,252,253,',
        glint: 'rgba(255,252,253,',
        contact: ['rgba(122,56,88,0.16)', 'rgba(196,136,164,0.06)', 'rgba(196,136,164,0)']
      },
      line: 'rgba(118,56,86,1)',
      veilHex: '#f8ecf1',
      vignette: 'rgba(214,178,196,0.28)',
      comp: 'source-over',
      drifterAlpha: 0.76
    }
  };

  function activePalette() {
    return (isRose ? PAL_ROSE : PAL)[theme];
  }

  /* ---------- pre-rendered radial glow textures ---------- */

  function makeRadialSprite(size, stops) {
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    var r = size / 2;
    var gr = g.createRadialGradient(r, r, 0, r, r, r);
    for (var i = 0; i < stops.length; i++) {
      gr.addColorStop(stops[i][0], stops[i][1]);
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    return c;
  }

  /* Seamlessly tileable Voronoi-ridge water caustic web sprite (256x256).
     Uses toroidal F2-F1 cellular distance so edges wrap with zero seams. */
  function makeCausticSprite(rgb, seed) {
    var size = 256;
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    var img = g.createImageData(size, size);
    var data = img.data;
    var rnd = mulberry32(seed);
    var count = 18;
    var ptsX = [];
    var ptsY = [];
    var i, j, x, y, u, v, dx, dy, d2, min1, min2, diff, w, idx;

    for (i = 0; i < count; i++) {
      ptsX.push(rnd());
      ptsY.push(rnd());
    }

    var cr = rgb[0], cg = rgb[1], cb = rgb[2];
    for (y = 0; y < size; y++) {
      v = y / size;
      for (x = 0; x < size; x++) {
        u = x / size;
        min1 = 9;
        min2 = 9;
        for (j = 0; j < count; j++) {
          dx = Math.abs(u - ptsX[j]);
          if (dx > 0.5) dx = 1 - dx;
          dy = Math.abs(v - ptsY[j]);
          if (dy > 0.5) dy = 1 - dy;
          d2 = Math.sqrt(dx * dx + dy * dy);
          if (d2 < min1) {
            min2 = min1;
            min1 = d2;
          } else if (d2 < min2) {
            min2 = d2;
          }
        }
        diff = min2 - min1;
        /* Crisp silk-thin caustic web filament with soft outer falloff */
        w = 1 - clamp(diff / 0.115, 0, 1);
        w = w * w * (2.2 - 1.2 * w);
        var glow = 1 - clamp(diff / 0.24, 0, 1);
        var a = clamp(w * 0.88 + glow * glow * 0.20, 0, 1);
        idx = (y * size + x) * 4;
        data[idx] = cr;
        data[idx + 1] = cg;
        data[idx + 2] = cb;
        data[idx + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
    return { canvas: c, size: size };
  }

  /* ---------- botanical sprite builders ---------- */

  function makePetal(col, seed, narrow, isLight) {
    var SW = 560, SH = 360, x0 = 24, L = SW - 50, cy = SH / 2;
    var c = document.createElement('canvas');
    c.width = SW; c.height = SH;
    var g = c.getContext('2d');
    var rnd = mulberry32(seed);
    var bend = (rnd() - 0.5) * 44;
    var sWave = (rnd() - 0.5) * 14;
    var belly = narrow ? 84 + rnd() * 12 : 114 + rnd() * 20;
    var asym = (rnd() - 0.5) * 0.14;
    var N = 52;
    var topX = [], topY = [], botX = [], botY = [];

    for (var i = 0; i <= N; i++) {
      var u = i / N;
      var x = x0 + u * L;
      var yc = cy + Math.sin(Math.PI * u) * bend + Math.sin(TAU * u) * sWave * u;
      var baseW = belly * leafProfile(u, narrow ? 1.14 : 1.02);
      /* Gentle cupped botanical undulation and slight tip poise */
      var ripple = 1 + 0.032 * Math.sin(u * 8.2 + seed) + 0.018 * Math.sin(u * 13.5 + seed * 0.7);
      var wTop = baseW * ripple * (1 + asym * Math.sin(Math.PI * u));
      var wBot = baseW * ripple * (1 - asym * Math.sin(Math.PI * u));
      topX.push(x); topY.push(yc - wTop);
      botX.push(x); botY.push(yc + wBot);
    }

    function trace() {
      g.beginPath();
      g.moveTo(topX[0], topY[0]);
      for (var a = 1; a <= N; a++) g.lineTo(topX[a], topY[a]);
      for (var b = N; b >= 0; b--) g.lineTo(botX[b], botY[b]);
      g.closePath();
    }

    /* Base silk fill */
    trace();
    var fill = g.createLinearGradient(x0, cy - 20, x0 + L, cy + 20);
    fill.addColorStop(0, col.base);
    fill.addColorStop(0.46, col.mid);
    fill.addColorStop(0.84, col.tip);
    fill.addColorStop(1, col.tip);
    g.fillStyle = fill;
    g.fill();

    g.save();
    trace();
    g.clip();

    /* Soft basal throat shading */
    var basal = g.createRadialGradient(x0 - 10, cy, 4, x0 + L * 0.16, cy, L * 0.56);
    basal.addColorStop(0, col.shade + (isLight ? '0.26)' : '0.56)'));
    basal.addColorStop(0.55, col.shade + (isLight ? '0.08)' : '0.20)'));
    basal.addColorStop(1, col.shade + '0)');
    g.fillStyle = basal;
    g.fillRect(0, 0, SW, SH);

    /* Delicate folded lower-flank shading */
    var fold = g.createLinearGradient(0, cy - belly * 0.25, 0, cy + belly + 30);
    fold.addColorStop(0, col.shade + '0)');
    fold.addColorStop(0.52, col.shade + '0)');
    fold.addColorStop(1, col.shade + (isLight ? '0.18)' : '0.32)'));
    g.fillStyle = fold;
    g.fillRect(0, 0, SW, SH);

    /* Iridescent distal tip sheen */
    var sheen = g.createRadialGradient(x0 + L * 0.72, cy - belly * 0.34, 8, x0 + L * 0.68, cy - belly * 0.18, belly * 2.15);
    sheen.addColorStop(0, col.sheen);
    sheen.addColorStop(0.55, isLight ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sheen;
    g.fillRect(0, 0, SW, SH);

    /* Luminous inner radial veining following the petal's natural curve */
    var veinCount = narrow ? 11 : 15;
    for (var k = 0; k < veinCount; k++) {
      var v = (k / (veinCount - 1)) * 1.76 - 0.88;
      var rib = Math.abs(v) < 0.06;
      var major = Math.abs(k - (veinCount - 1) / 2) % 2 === 0;
      g.beginPath();
      var uEnd = 0.90 - Math.abs(v) * 0.10;
      for (var s = 0; s <= 28; s++) {
        var frac = s / 28;
        var u2 = 0.025 + frac * (uEnd - 0.025);
        var x2 = x0 + u2 * L;
        var yc2 = cy + Math.sin(Math.PI * u2) * bend + Math.sin(TAU * u2) * sWave * u2;
        var bw2 = belly * leafProfile(u2, narrow ? 1.14 : 1.02) * 0.94;
        var flare = v * bw2 * (1 + asym * Math.sin(Math.PI * u2) * (v < 0 ? 1 : -1));
        var y2 = yc2 + flare;
        if (s === 0) g.moveTo(x2, y2); else g.lineTo(x2, y2);
      }
      g.strokeStyle = rib ? col.rib : col.vein;
      g.globalAlpha = rib ? (isLight ? 0.56 : 0.70) : (major ? 0.28 : 0.14) * (1 - Math.abs(v) * 0.58);
      g.lineWidth = rib ? 2.1 : (major ? 1.2 : 0.85);
      g.stroke();
    }
    g.globalAlpha = 1;

    /* Subtle tip micro-glow band */
    var tipGlow = g.createLinearGradient(x0 + L * 0.65, 0, x0 + L, 0);
    tipGlow.addColorStop(0, 'rgba(255,255,255,0)');
    tipGlow.addColorStop(1, isLight ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.18)');
    g.fillStyle = tipGlow;
    g.fillRect(0, 0, SW, SH);

    /* Fine silk / cotton-paper stipple texture */
    var dots = isLight ? 760 : 1200;
    for (var d = 0; d < dots; d++) {
      var gx = x0 + rnd() * L;
      var gy = cy - belly - 26 + rnd() * (belly * 2 + 52);
      var ds = 0.9 + rnd() * 1.25;
      g.fillStyle = rnd() > 0.45
        ? (isLight ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.09)')
        : col.shade + (isLight ? '0.06)' : '0.13)');
      g.fillRect(gx, gy, ds, ds);
    }

    g.restore();

    /* Luminous silk edge rim */
    trace();
    var rim = g.createLinearGradient(x0, 0, x0 + L, 0);
    rim.addColorStop(0, col.rim0);
    rim.addColorStop(0.45, isLight ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.12)');
    rim.addColorStop(0.92, col.rim1);
    rim.addColorStop(1, col.rim1);
    g.strokeStyle = rim;
    g.lineWidth = isLight ? 1.8 : 2.1;
    g.lineJoin = 'round';
    g.stroke();

    return { canvas: c, H: SH, x0: x0, L: L };
  }

  /* Delicate radiating stamen filaments with softly glowing pearl anthers */
  function makeCore(corePal, seed, isLight) {
    var size = 260, cx = size / 2, cy = size / 2;
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    var rnd = mulberry32(seed);

    /* Soft inner receptacle bloom */
    var heart = g.createRadialGradient(cx, cy, 0, cx, cy, 94);
    heart.addColorStop(0, corePal.heart0);
    heart.addColorStop(0.36, corePal.heart1);
    heart.addColorStop(1, corePal.heart2);
    g.fillStyle = heart;
    g.beginPath();
    g.arc(cx, cy, 94, 0, TAU);
    g.fill();

    function drawStamenRing(count, rMin, rMax, curveAmp, antherR, lw) {
      for (var i = 0; i < count; i++) {
        var ang = (i / count) * TAU + (rnd() - 0.5) * 0.22;
        var len = rMin + rnd() * (rMax - rMin);
        var bend = (rnd() - 0.5) * curveAmp;
        var sx = cx + Math.cos(ang) * 7;
        var sy = cy + Math.sin(ang) * 7;
        var ex = cx + Math.cos(ang) * len;
        var ey = cy + Math.sin(ang) * len;
        var mxp = cx + Math.cos(ang) * (len * 0.55) - Math.sin(ang) * bend;
        var myp = cy + Math.sin(ang) * (len * 0.55) + Math.cos(ang) * bend;

        g.beginPath();
        g.moveTo(sx, sy);
        g.quadraticCurveTo(mxp, myp, ex, ey);
        g.strokeStyle = corePal.filament;
        g.lineWidth = lw;
        g.lineCap = 'round';
        g.stroke();

        /* Soft glowing halo around pollen anther */
        var gr = antherR * 4.4;
        var ag = g.createRadialGradient(ex, ey, 0, ex, ey, gr);
        ag.addColorStop(0, corePal.antherGlow + (isLight ? '0.46)' : '0.72)'));
        ag.addColorStop(0.42, corePal.antherGlow + (isLight ? '0.16)' : '0.24)'));
        ag.addColorStop(1, corePal.antherGlow + '0)');
        g.fillStyle = ag;
        g.beginPath();
        g.arc(ex, ey, gr, 0, TAU);
        g.fill();

        /* Pearl anther tip */
        g.save();
        g.translate(ex, ey);
        g.rotate(ang + Math.PI / 2);
        g.beginPath();
        g.ellipse(0, 0, antherR * 1.18, antherR * 0.85, 0, 0, TAU);
        g.fillStyle = corePal.anther;
        g.fill();
        g.restore();
      }
    }

    drawStamenRing(17, 54, 92, 16, 3.6, 1.25);
    drawStamenRing(11, 28, 52, 10, 2.7, 1.05);

    /* Delicate pistil center pearl ring */
    for (var p = 0; p < 7; p++) {
      var pa = (p / 7) * TAU + rnd() * 0.3;
      var pr = 9 + rnd() * 4;
      g.beginPath();
      g.arc(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr, 1.9, 0, TAU);
      g.fillStyle = corePal.ring;
      g.fill();
    }
    g.beginPath();
    g.arc(cx, cy, 4.4, 0, TAU);
    g.fillStyle = corePal.anther;
    g.fill();

    return { canvas: c, size: size, half: cx, radius: 92 };
  }

  /* Translucent double-ring notched silk blossom (replaces clunky makeDarkFlower) */
  function makeLayeredFlower(lp, seed, isLight) {
    var size = 520, cx = size / 2, cy = size / 2;
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    var rnd = mulberry32(seed);
    var count = 6, L = 212, x0 = 12, N = 38;

    function drawRing(offset, lenMul, belly, notch, gradBase, gradTip, rimColor, veinAlpha) {
      for (var i = 0; i < count; i++) {
        var ang = (i / count) * TAU + offset + (rnd() - 0.5) * 0.08;
        var len = L * lenMul * (0.94 + rnd() * 0.10);
        g.save();
        g.translate(cx, cy);
        g.rotate(ang);

        var tx = [], ty = [], bx = [], by = [];
        var uMax = 0.88;
        for (var k = 0; k <= N; k++) {
          var u = (k / N) * uMax;
          var x = x0 + u * len;
          var w = silkPetalWidth(u, belly);
          tx.push(x); ty.push(-w);
          bx.push(x); by.push(w);
        }

        function traceSilk() {
          var lobeX = tx[N];
          var lobeY = Math.abs(ty[N]);
          var notchX = x0 + len * (1 - 0.14 * notch);
          g.beginPath();
          g.moveTo(tx[0], ty[0]);
          for (var a = 1; a <= N; a++) g.lineTo(tx[a], ty[a]);
          /* Graceful rounded double-lobed silk tip with soft central notch */
          g.bezierCurveTo(
            lobeX + len * 0.10, -lobeY * 1.12,
            x0 + len * 1.02, -lobeY * 0.56,
            notchX, 0
          );
          g.bezierCurveTo(
            x0 + len * 1.02, lobeY * 0.56,
            lobeX + len * 0.10, lobeY * 1.12,
            bx[N], by[N]
          );
          for (var b = N - 1; b >= 0; b--) g.lineTo(bx[b], by[b]);
          g.closePath();
        }

        traceSilk();
        var grad = g.createLinearGradient(x0, 0, x0 + len, 0);
        grad.addColorStop(0, gradBase);
        grad.addColorStop(0.58, gradTip);
        grad.addColorStop(1, isLight ? 'rgba(255,255,255,0.02)' : gradTip);
        g.fillStyle = grad;
        g.fill();

        /* Delicate radial crease veins inside notched silk petal */
        g.save();
        traceSilk();
        g.clip();
        g.strokeStyle = lp.vein;
        g.lineWidth = 1.05;
        g.globalAlpha = veinAlpha;
        for (var vi = -2; vi <= 2; vi++) {
          g.beginPath();
          g.moveTo(x0 + 6, 0);
          g.quadraticCurveTo(
            x0 + len * 0.48, vi * belly * 0.28,
            x0 + len * 0.86, vi * belly * 0.34
          );
          g.stroke();
        }
        g.restore();

        /* Crisp whisper-thin luminous rim */
        traceSilk();
        var rGrad = g.createLinearGradient(x0, 0, x0 + len, 0);
        rGrad.addColorStop(0, 'rgba(255,255,255,0)');
        rGrad.addColorStop(0.42, rimColor);
        rGrad.addColorStop(1, isLight ? rimColor : lp.rimInner);
        g.strokeStyle = rGrad;
        g.lineWidth = isLight ? 1.15 : 1.45;
        g.stroke();

        g.restore();
      }
    }

    /* Outer ring, then offset inner silk ring */
    drawRing(0.0, 0.96, 82, 0.38, lp.outerBase, lp.outerTip, lp.rim, isLight ? 0.85 : 0.72);
    drawRing(TAU / (count * 2), 0.70, 68, 0.28, lp.innerBase, lp.innerTip, lp.rimInner, isLight ? 0.95 : 0.88);

    /* Subtle silk micro-texture */
    g.save();
    g.globalCompositeOperation = 'source-atop';
    var grain = isLight ? 520 : 900;
    for (var d = 0; d < grain; d++) {
      var ds = 0.9 + rnd() * 1.2;
      g.fillStyle = rnd() > 0.5 ? lp.stippleLight : lp.stippleDark;
      g.fillRect(rnd() * size, rnd() * size, ds, ds);
    }
    g.restore();

    /* Delicate luminous center instead of a heavy flat circle */
    var hg = g.createRadialGradient(cx, cy, 0, cx, cy, 38);
    hg.addColorStop(0, lp.heartCore);
    hg.addColorStop(0.45, lp.heart);
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hg;
    g.beginPath();
    g.arc(cx, cy, 38, 0, TAU);
    g.fill();

    for (var sp = 0; sp < 8; sp++) {
      var sa = (sp / 8) * TAU + 0.2;
      var sr = 16 + (sp % 2) * 5;
      g.beginPath();
      g.arc(cx + Math.cos(sa) * sr, cy + Math.sin(sa) * sr, 1.9, 0, TAU);
      g.fillStyle = lp.heartCore;
      g.fill();
    }

    return { canvas: c, L: L, half: cx };
  }

  /* Curved 4-petal & 8-petal night-jasmine star-blossoms */
  function makeStar(pal, variant, isLight) {
    var size = 180, cx = size / 2, cy = size / 2;
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    var count = variant === 4 ? 4 : 8;
    var L = 68, N = 22;

    function drawJasminePetal(angle, len, belly, curve) {
      g.save();
      g.translate(cx, cy);
      g.rotate(angle);
      var tx = [], ty = [], bx = [], by = [];
      for (var k = 0; k <= N; k++) {
        var u = k / N;
        var x = 4 + u * (len - 4);
        var yc = Math.sin(Math.PI * u) * curve;
        var w = belly * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.72))), 0.88);
        tx.push(x); ty.push(yc - w);
        bx.push(x); by.push(yc + w);
      }
      g.beginPath();
      g.moveTo(tx[0], ty[0]);
      for (var a = 1; a <= N; a++) g.lineTo(tx[a], ty[a]);
      for (var b = N; b >= 0; b--) g.lineTo(bx[b], by[b]);
      g.closePath();

      var grad = g.createLinearGradient(4, 0, len, 0);
      if (isLight) {
        grad.addColorStop(0, pal.tip);
        grad.addColorStop(0.55, pal.mid);
        grad.addColorStop(1, 'rgba(255,255,255,0.88)');
      } else {
        grad.addColorStop(0, pal.tip);
        grad.addColorStop(0.45, pal.mid);
        grad.addColorStop(1, pal.base);
      }
      g.fillStyle = grad;
      g.fill();

      /* Delicate central glint rib */
      g.beginPath();
      g.moveTo(6, 0);
      g.quadraticCurveTo(len * 0.5, curve, len * 0.86, 0);
      g.strokeStyle = isLight ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.55)';
      g.lineWidth = 0.9;
      g.stroke();
      g.restore();
    }

    if (variant === 4) {
      /* 4 faint diagonal secondary jasmine rays */
      for (var j = 0; j < 4; j++) {
        drawJasminePetal((j / 4) * TAU + TAU / 8, L * 0.56, 6.5, -4.5);
      }
      /* 4 graceful sweeping primary petals */
      for (var i = 0; i < 4; i++) {
        drawJasminePetal((i / 4) * TAU, L * 0.98, 13.5, 9.0);
      }
    } else {
      /* 8 alternating curved night-jasmine petals */
      for (var m = 0; m < count; m++) {
        var even = m % 2 === 0;
        drawJasminePetal(
          (m / count) * TAU,
          even ? L * 0.96 : L * 0.72,
          even ? 10.5 : 8.2,
          even ? 6.2 : -4.4
        );
      }
    }

    /* Glowing pearl heart */
    var hg = g.createRadialGradient(cx, cy, 0, cx, cy, 18);
    hg.addColorStop(0, isLight ? pal.core : '#ffffff');
    hg.addColorStop(0.45, pal.glow + (isLight ? '0.45)' : '0.68)'));
    hg.addColorStop(1, pal.glow + '0)');
    g.fillStyle = hg;
    g.beginPath();
    g.arc(cx, cy, 18, 0, TAU);
    g.fill();

    g.beginPath();
    g.arc(cx, cy, 5.2, 0, TAU);
    g.fillStyle = isLight ? '#ffffff' : pal.base;
    g.fill();

    return { canvas: c, L: L, half: cx };
  }

  /* ---------- scene builder ---------- */

  function buildScene() {
    var pal = activePalette();
    var isLight = pal.isLight;

    var sprites = [];
    for (var i = 0; i < 4; i++) sprites.push(makePetal(pal.petal[i], 91 + i * 29, false, isLight));
    var narrow = [
      makePetal(pal.petal[1], 305, true, isLight),
      makePetal(pal.petal[2], 419, true, isLight)
    ];

    var coreSprites = [
      makeCore(pal.core, 613, isLight),
      makeCore(pal.core, 829, isLight)
    ];

    var layeredSprites = [
      makeLayeredFlower(pal.layered, 73, isLight),
      makeLayeredFlower(pal.layered, 157, isLight)
    ];

    var starEight = makeStar(pal.star, 8, isLight);
    var starFour = makeStar(pal.star, 4, isLight);

    /* Pre-rendered radial glow textures (zero per-frame gradient allocation!) */
    var glowSprite = makeRadialSprite(256, [
      [0, pal.glow[0]],
      [0.42, pal.glow[1]],
      [1, pal.glow[2]]
    ]);
    var starHaloSprite = makeRadialSprite(160, [
      [0, pal.star.glow + (isLight ? '0.40)' : '0.48)')],
      [0.28, pal.star.haloAlt + (isLight ? '0.32)' : '0.22)')],
      [0.62, pal.star.glow + (isLight ? '0.10)' : '0.12)')],
      [1, pal.star.glow + '0)']
    ]);
    var moteSprite = makeRadialSprite(48, [
      [0, pal.mote.core + '0.96)'],
      [0.22, pal.mote.glow + (isLight ? '0.58)' : '0.72)')],
      [0.58, pal.mote.glow + (isLight ? '0.18)' : '0.20)')],
      [1, pal.mote.glow + '0)']
    ]);
    var beadSprite = makeRadialSprite(40, [
      [0, pal.bead.core + '1)'],
      [0.24, pal.bead.glow + (isLight ? '0.62)' : '0.80)')],
      [0.65, pal.bead.glow + '0.18)'],
      [1, pal.bead.glow + '0)']
    ]);
    var auraSprite = makeRadialSprite(320, [
      [0, pal.aura[0]],
      [0.46, pal.aura[1]],
      [1, pal.aura[2]]
    ]);
    var gustSprite = makeRadialSprite(256, [
      [0, pal.gust[0]],
      [0.46, pal.gust[1]],
      [1, pal.gust[2]]
    ]);
    var contactSprite = makeRadialSprite(256, [
      [0, pal.water.contact[0]],
      [0.48, pal.water.contact[1]],
      [1, pal.water.contact[2]]
    ]);
    var causticA = makeCausticSprite(pal.water.caustic, 3141);
    var causticB = makeCausticSprite(pal.water.caustic, 2718);

    /* Main flower clusters */
    var defs = [
      { x: 0.02, y: 0.30, r: 0.46, par: 0.55, dim: 1.00, rings: 3, glow: 0.96, seed: 11, delay: 0.00 },
      { x: 1.00, y: 0.06, r: 0.38, par: 0.90, dim: 0.97, rings: 3, glow: 0.86, seed: 23, delay: 0.14 },
      { x: 0.95, y: 0.90, r: 0.43, par: 0.65, dim: 1.00, rings: 3, glow: 0.92, seed: 37, delay: 0.20 },
      { x: 0.33, y: 1.06, r: 0.34, par: 1.05, dim: 0.95, rings: 2, glow: 0.78, seed: 41, delay: 0.26 },
      { x: 0.61, y: -0.07, r: 0.28, par: 0.40, dim: 0.90, rings: 2, glow: 0.72, seed: 53, delay: 0.18 },
      { x: 0.04, y: 0.73, r: 0.22, par: 0.30, dim: 0.70, rings: 2, glow: 0.56, seed: 67, delay: 0.32 },
      { x: 0.83, y: 0.43, r: 0.16, par: 0.20, dim: 0.64, rings: 2, glow: 0.52, seed: 79, delay: 0.36 }
    ];
    if (pageMode === 'projects') {
      /* The projects page carries three foreground blooms, so the garden
         canvas steps back to a few quiet corner flowers. */
      defs = [
        { x: -0.03, y: 0.14, r: 0.30, par: 0.55, dim: 0.74, rings: 3, glow: 0.58, seed: 11, delay: 0.00 },
        { x: 1.03, y: 0.80, r: 0.31, par: 0.68, dim: 0.70, rings: 3, glow: 0.54, seed: 37, delay: 0.16 },
        { x: 0.50, y: 1.08, r: 0.22, par: 0.82, dim: 0.52, rings: 2, glow: 0.42, seed: 41, delay: 0.24 }
      ];
    }

    var clusters = defs.map(function (d, idx) {
      var cr = mulberry32(d.seed * 7 + 3);
      /* Graceful, clearly visible counter-rotating whorl speeds (0.085..0.165 rad/s) */
      var tiers = d.rings === 3 ? [
        { n: 11, len: 1.00, speed: 0.085, lo: 0.72, hi: 0.90, pool: [0, 0, 1, 1, 2], delay: 0.00 },
        { n: 8,  len: 0.74, speed: -0.125, lo: 0.78, hi: 0.94, pool: [1, 1, 2, 2, 3], delay: 0.18 },
        { n: 6,  len: 0.50, speed: 0.165, lo: 0.85, hi: 0.98, pool: [2, 3, 3, 2], delay: 0.34 }
      ] : [
        { n: 10, len: 1.00, speed: 0.095, lo: 0.72, hi: 0.90, pool: [0, 0, 1, 1, 2], delay: 0.00 },
        { n: 7,  len: 0.64, speed: -0.140, lo: 0.80, hi: 0.95, pool: [1, 2, 2, 3], delay: 0.22 }
      ];
      var rings = tiers.map(function (tier, ti) {
        var petals = [];
        for (var k = 0; k < tier.n; k++) {
          var useNarrow = cr() < 0.22;
          var si = tier.pool[Math.floor(cr() * tier.pool.length)];
          petals.push({
            ang: (k / tier.n) * TAU + (cr() - 0.5) * 0.10,
            sprite: useNarrow ? narrow[si % 2] : sprites[si],
            len: tier.len * (0.92 + cr() * 0.16),
            alpha: tier.lo + cr() * (tier.hi - tier.lo),
            phase: cr() * TAU,
            idx: k
          });
        }
        return {
          petals: petals,
          off: ti * 0.42 + cr() * 0.25,
          speed: tier.speed,
          phase: cr() * TAU,
          delay: tier.delay,
          dir: ti % 2 === 0 ? 1 : -1
        };
      });
      return {
        def: d,
        rings: rings,
        core: coreSprites[idx % coreSprites.length],
        coreScale: d.rings === 3 ? 0.27 : 0.24,
        rot: cr() * TAU,
        phase: cr() * TAU,
        leanX: 0,
        leanY: 0,
        leanRot: 0,
        rippleTimer: 0.6 + cr() * 3.8,
        rippleInterval: 3.6 + cr() * 1.8
      };
    }).sort(function (a, b) { return a.def.par - b.def.par; });

    /* Jasmine star-blossoms */
    var starDefs = [
      [0.13, 0.14, 1.00, 8], [0.83, 0.25, 0.92, 4], [0.75, 0.70, 0.84, 8], [0.085, 0.60, 0.88, 4],
      [0.47, 0.93, 0.78, 8], [0.95, 0.48, 0.82, 4], [0.29, 0.35, 0.66, 4], [0.65, 0.11, 0.74, 8],
      [0.53, 0.80, 0.64, 4], [0.04, 0.93, 0.72, 8]
    ];
    var sr = mulberry32(4441);
    var stars = starDefs.map(function (d) {
      return {
        x: d[0], y: d[1], size: 17 * d[2],
        sprite: d[3] === 4 ? starFour : starEight,
        par: 0.9 + sr() * 0.9,
        phase: sr() * TAU,
        sp: 1.25 + sr() * 1.15,
        rot: sr() * TAU,
        rotSp: (sr() > 0.5 ? 1 : -1) * (0.12 + sr() * 0.09)
      };
    });

    /* Constellation hairlines */
    var linePairs = [[0, 1], [1, 6], [6, 3], [3, 0], [1, 5], [5, 2], [2, 4], [4, 3], [7, 1], [6, 2], [5, 8], [8, 2]];
    var lr = mulberry32(5150);
    var lines = linePairs.map(function (p, idx) {
      return {
        a: stars[p[0]], b: stars[p[1]],
        bow: (idx % 2 ? 1 : -1) * (0.10 + lr() * 0.10),
        ph: lr() * TAU,
        alpha: 0.12 + lr() * 0.11,
        delay: 0.18 + idx * 0.085
      };
    });

    /* Traveling starlight pulse beads along selected constellation hairlines */
    var pr = mulberry32(6262);
    var pulseIndices = [0, 2, 4, 6, 9, 10];
    var starPulses = pulseIndices.map(function (li, i) {
      return {
        lineIdx: li,
        u: pr(),
        speed: 0.24 + pr() * 0.14,
        dir: i % 2 === 0 ? 1 : -1,
        pause: pr() * 0.5,
        size: 18 + pr() * 11
      };
    });

    /* Soft long background arcs */
    var arcs = [];
    var ar = mulberry32(777);
    for (var ai = 0; ai < 3; ai++) {
      arcs.push({
        x1: ar(), y1: ar(), x2: ar(), y2: ar(),
        cx: ar(), cy: ar(),
        ph: ar() * TAU, alpha: 0.08 + ar() * 0.06,
        delay: 0.35 + ai * 0.18
      });
    }

    /* Translucent double-ring notched silk blossoms */
    var flowerDefs = pageMode === 'projects' ? [
      [0.91, 0.22, 0.086, 0.062, 1.15, 0],
      [0.09, 0.84, 0.078, -0.072, 1.20, 1]
    ] : [
      [0.72, 0.26, 0.128, 0.068, 1.15, 0],
      [0.21, 0.88, 0.108, -0.078, 1.25, 1],
      [0.93, 0.62, 0.088, 0.088, 1.05, 0],
      [0.63, 0.63, 0.066, -0.096, 0.82, 1]
    ];
    var fr = mulberry32(7247);
    var flowers = flowerDefs.map(function (d, idx) {
      return {
        x: d[0], y: d[1], size: d[2], speed: d[3], par: d[4],
        sprite: layeredSprites[d[5]],
        rot: idx * 1.15 + 0.4,
        phase: idx * 2.1,
        delay: 0.16 + idx * 0.10,
        rippleTimer: 0.4 + fr() * 2.8,
        rippleInterval: 3.1 + fr() * 1.5
      };
    });

    /* Continuous drifting petal stream (16 petals across depth layers 0.5..1.5) */
    var dr = mulberry32(9001);
    var drifters = [];
    var driftCount = pageMode === 'projects' ? 11 : 16;
    for (var di = 0; di < driftCount; di++) {
      var par = 0.50 + (di / (driftCount - 1)) * 1.00;
      var len = 0.038 + par * 0.044 + dr() * 0.016;
      var spIdx = Math.floor(dr() * 4);
      var useNar = dr() < 0.28;
      drifters.push({
        x: dr() * 1.24 - 0.12,
        y: dr() * 1.24 - 0.12,
        vx: 0.032 + par * 0.040 + dr() * 0.014,
        vy: 0.016 + par * 0.026 + dr() * 0.010,
        len: len,
        par: par,
        rot: dr() * TAU,
        rotSp: (dr() > 0.5 ? 1 : -1) * (0.28 + dr() * 0.36),
        swayPh: dr() * TAU,
        swaySp: 1.05 + dr() * 0.95,
        swayAmp: 0.022 + dr() * 0.022,
        tumblePh: dr() * TAU,
        tumbleSp: 1.05 + dr() * 0.80,
        baseAlpha: 0.46 + par * 0.34,
        sprite: useNar ? narrow[spIdx % 2] : sprites[spIdx]
      });
    }

    /* Bioluminescent pollen / firefly motes (38 motes) */
    var mr = mulberry32(1337);
    var motes = [];
    var moteCount = pageMode === 'projects' ? 28 : 38;
    for (var mi = 0; mi < moteCount; mi++) {
      var mPar = 0.42 + mr() * 0.96;
      motes.push({
        x: mr() * 1.12 - 0.06,
        y: mr() * 1.12 - 0.06,
        vx: 0.011 + mr() * 0.018,
        vy: -(0.018 + mr() * 0.026),
        par: mPar,
        size: 7.0 + mr() * 12.0 * mPar,
        twPh: mr() * TAU,
        twSp: 1.50 + mr() * 1.65,
        wobPh: mr() * TAU,
        wobSp: 0.90 + mr() * 1.05,
        alpha: 0.42 + mr() * 0.48
      });
    }

    /* Horizontal water surface specular glints (20 pre-allocated streaks) */
    var gr = mulberry32(8088);
    var glints = [];
    var glintCount = 20;
    for (var gi = 0; gi < glintCount; gi++) {
      glints.push({
        x: gr() * 1.18 - 0.09,
        y: gr() * 1.06 - 0.03,
        w: 38 + gr() * 82,
        vx: (0.007 + gr() * 0.013) * (gr() > 0.25 ? 1 : -1),
        par: 0.26 + gr() * 0.42,
        ph: gr() * TAU,
        sp: 0.78 + gr() * 0.92,
        wavePh: gr() * TAU,
        waveAmp: 1.8 + gr() * 2.8,
        alpha: 0.18 + gr() * 0.26
      });
    }

    /* Pre-allocated concentric ripple ring pool (40 slots, zero per-frame allocs) */
    var ripples = [];
    for (var rpi = 0; rpi < 40; rpi++) {
      ripples.push({
        active: false,
        x: 0,
        y: 0,
        r0: 0,
        rMax: 0,
        age: 0,
        life: 1,
        alpha: 0,
        lw: 1.1,
        delay: 0,
        hiArc: 0,
        hiDir: 1,
        squashY: 0.96,
        ambient: false
      });
    }

    return {
      pal: pal,
      clusters: clusters,
      stars: stars,
      lines: lines,
      starPulses: starPulses,
      arcs: arcs,
      flowers: flowers,
      drifters: drifters,
      motes: motes,
      glints: glints,
      ripples: ripples,
      glowSprite: glowSprite,
      starHaloSprite: starHaloSprite,
      moteSprite: moteSprite,
      beadSprite: beadSprite,
      auraSprite: auraSprite,
      gustSprite: gustSprite,
      contactSprite: contactSprite,
      causticA: causticA,
      causticB: causticB
    };
  }

  /* ---------- sizing ---------- */

  function layout() {
    var pal = activePalette();
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(W * DPR));
    canvas.height = Math.max(1, Math.round(H * DPR));
    S = Math.max(W * 0.64, H * 0.60);

    bgGrad = ctx.createLinearGradient(0, 0, W * 0.28, H);
    var b = pal.bg;
    for (var i = 0; i < b.length; i++) bgGrad.addColorStop(b[i][0], b[i][1]);

    vignette = ctx.createRadialGradient(
      W * 0.5, H * 0.46, Math.min(W, H) * 0.24,
      W * 0.5, H * 0.46, Math.max(W, H) * 0.78
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, pal.vignette);

    if (!pointerActive) {
      mx = mtx = prevMx = W * 0.5;
      my = mty = prevMy = H * 0.5;
    }
  }

  /* ---------- zero-alloc projection helpers ---------- */

  function projectCluster(d, scrollP, t, phase) {
    var swayX = Math.sin(t * 0.52 + phase) * 14 * d.par;
    var swayY = Math.cos(t * 0.41 + phase) * 9.5 * d.par;
    _x = d.x * W + px * 26 * d.par + swayX;
    _y = d.y * H + py * 16 * d.par - scrollP * H * 0.055 * d.par + swayY;
    _R = d.r * S;
  }

  function projectStar(s, scrollP) {
    _x = s.x * W + px * 24 * s.par;
    _y = s.y * H + py * 14 * s.par - scrollP * H * 0.055 * s.par;
  }

  function edgeFade(v, lo, hi, band) {
    var a = smoothstep(lo, lo + band, v);
    var b = 1 - smoothstep(hi - band, hi, v);
    return a * b;
  }

  /* ---------- water helpers (zero per-frame allocations) ---------- */

  function screenToWorldX(sx, zoom) {
    return (sx - W * 0.5) / zoom + W * 0.5;
  }

  function screenToWorldY(sy, zoom, spScroll) {
    return (sy - H * 0.5) / zoom + H * 0.5 + spScroll * H * 0.016;
  }

  function spawnRipple(x, y, r0, rMax, life, alpha, lw, delay, hiArc, ambient) {
    if (!scene) return;
    var pool = scene.ripples;
    var slot = null;
    var oldestAmbient = null;
    for (var i = 0; i < pool.length; i++) {
      var r = pool[i];
      if (!r.active) {
        slot = r;
        break;
      }
      if (r.ambient && (!oldestAmbient || r.age > oldestAmbient.age)) {
        oldestAmbient = r;
      }
    }
    if (!slot) {
      if (!ambient && oldestAmbient) slot = oldestAmbient;
      else return;
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.r0 = r0;
    slot.rMax = rMax;
    slot.age = 0;
    slot.life = life;
    slot.alpha = alpha;
    slot.lw = lw;
    slot.delay = delay || 0;
    slot.hiArc = hiArc;
    slot.hiDir = (Math.floor(x + y) & 1) ? 1 : -1;
    slot.squashY = 0.96;
    slot.ambient = !!ambient;
  }

  function drawCausticLayer(sprite, tile, ox, oy, alpha) {
    if (alpha <= 0.002) return;
    ctx.globalAlpha = alpha;
    var startX = ((ox % tile) + tile) % tile - tile;
    var startY = ((oy % tile) + tile) % tile - tile;
    var maxX = W + tile * 0.25;
    var maxY = H + tile * 0.25;
    for (var y = startY; y < maxY; y += tile) {
      for (var x = startX; x < maxX; x += tile) {
        ctx.drawImage(sprite.canvas, x, y, tile, tile);
      }
    }
  }

  function drawGlints(scn, t, spScroll) {
    var wp = scn.pal.water;
    var glints = scn.glints;
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = scn.pal.isLight ? 'source-over' : 'lighter';
    for (var i = 0; i < glints.length; i++) {
      var gl = glints[i];
      var gx = gl.x * W + px * 16 * gl.par;
      var gy = gl.y * H + py * 10 * gl.par - spScroll * H * 0.032 * gl.par;
      var shimmer = Math.pow(0.5 + 0.5 * Math.sin(t * gl.sp + gl.ph), 1.65);
      var fade = edgeFade(gl.x, -0.08, 1.08, 0.12) * edgeFade(gl.y, -0.02, 1.02, 0.08);
      var a = gl.alpha * shimmer * fade;
      if (a <= 0.008) continue;

      var halfW = gl.w * (0.72 + 0.28 * shimmer) * 0.5;
      var amp = Math.sin(t * 0.95 + gl.wavePh) * gl.waveAmp;

      /* Soft outer water-light sheen */
      ctx.strokeStyle = wp.glint + (a * 0.42).toFixed(3) + ')';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(gx - halfW, gy + amp * 0.35);
      ctx.quadraticCurveTo(gx, gy - amp, gx + halfW, gy + amp * 0.25);
      ctx.stroke();

      /* Crisp delicate specular core */
      ctx.strokeStyle = wp.glint + (a * 0.92).toFixed(3) + ')';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(gx - halfW * 0.72, gy + amp * 0.22);
      ctx.quadraticCurveTo(gx, gy - amp * 0.78, gx + halfW * 0.72, gy + amp * 0.16);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawRipples(scn) {
    var pool = scn.ripples;
    var wp = scn.pal.water;
    var isLight = scn.pal.isLight;
    ctx.lineCap = 'round';
    for (var i = 0; i < pool.length; i++) {
      var r = pool[i];
      if (!r.active || r.age < r.delay) continue;
      var u = (r.age - r.delay) / r.life;
      if (u >= 1) continue;
      var eased = easeOutCubic(u);
      var rad = r.r0 + (r.rMax - r.r0) * eased;
      var fade = smoothstep(0, 0.14, u) * Math.pow(1 - u, 1.25);
      var a = r.alpha * fade;
      if (a <= 0.004) continue;

      var ry = rad * r.squashY;
      ctx.strokeStyle = wp.ripple + a.toFixed(3) + ')';
      ctx.lineWidth = r.lw * (1 - u * 0.28);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad, ry, 0, 0, TAU);
      ctx.stroke();

      /* Faint inner specular highlight arc for liquid meniscus depth */
      var hiA = a * (isLight ? 0.78 : 0.62);
      if (hiA > 0.006 && rad > 10) {
        ctx.strokeStyle = wp.rippleHi + hiA.toFixed(3) + ')';
        ctx.lineWidth = Math.max(0.75, r.lw * 0.68);
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, rad * 0.965, ry * 0.965, 0, r.hiArc, r.hiArc + 1.15);
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(r.x, r.y, rad * 0.965, ry * 0.965, 0, r.hiArc + Math.PI, r.hiArc + Math.PI + 0.68);
        ctx.stroke();
      }
    }
  }

  /* ---------- frame drawing ---------- */

  function drawCluster(cl, t, scrollP, pulseBoost) {
    var d = cl.def;
    projectCluster(d, scrollP, t, cl.phase);
    var cxp = _x + cl.leanX;
    var cyp = _y + cl.leanY;

    /* Opening bloom unfurl (~2.2s staggered cubic ease-out) */
    var breathAll = 1 + 0.045 * Math.sin(t * 0.72 + cl.phase) + pulseBoost * 0.04;
    var R = _R * breathAll;
    var baseRot = cl.rot
      + Math.sin(t * 0.52 + cl.phase) * 0.14 + Math.cos(t * 0.31 + cl.phase * 1.3) * 0.06
      + px * 0.055 * d.par
      + cl.leanRot
      + scrollRotOffset * 0.45 * d.par;

    /* Draw layered counter-rotating petal whorls */
    for (var ri = 0; ri < cl.rings.length; ri++) {
      var ring = cl.rings[ri];
      var ru = easeOutCubic((t - d.delay - ring.delay) / 1.95);
      var rScale = 0.65 + 0.35 * ru;
      var rSpiral = (1 - ru) * 0.42 * ring.dir;
      var rFade = 0.24 + 0.76 * ru;
      var rot = baseRot
        + ring.off
        + t * ring.speed
        + Math.sin(t * 0.46 + ring.phase) * 0.075
        + rSpiral
        + scrollRotOffset * (ri % 2 === 0 ? 0.55 : -0.75);

      for (var k = 0; k < ring.petals.length; k++) {
        var p = ring.petals[k];
        /* Traveling ripple wave around the whorl */
        var wave = Math.sin(t * 1.45 + k * 0.72 + cl.phase);
        var a = rot + p.ang + wave * 0.075 + Math.sin(t * 0.68 + p.phase) * 0.032;
        var breathe = 1 + 0.082 * wave + 0.025 * Math.sin(t * 0.55 + p.phase) + pulseBoost * 0.03;
        var sc = (R * rScale * p.len * breathe) / p.sprite.L;
        ctx.save();
        ctx.translate(cxp, cyp);
        ctx.rotate(a);
        ctx.scale(sc, sc);
        ctx.globalAlpha = clamp(p.alpha * d.dim * rFade * (1 + pulseBoost * 0.08), 0, 1);
        ctx.drawImage(p.sprite.canvas, -p.sprite.x0, -p.sprite.H / 2);
        ctx.restore();
      }
    }

    /* Glowing stamen heart */
    var coreU = easeOutCubic((t - d.delay - 0.38) / 1.55);
    if (coreU > 0.01) {
      var coreR = R * cl.coreScale * (0.58 + 0.42 * coreU) * (1 + 0.048 * Math.sin(t * 0.85 + cl.phase) + pulseBoost * 0.08);
      var coreScale = coreR / cl.core.radius;
      ctx.save();
      ctx.translate(cxp, cyp);
      ctx.rotate(baseRot * -0.55 + Math.sin(t * 0.28 + cl.phase) * 0.08);
      ctx.scale(coreScale, coreScale);
      ctx.globalAlpha = clamp(coreU * d.dim * (0.86 + 0.14 * Math.sin(t * 0.75 + cl.phase) + pulseBoost * 0.12), 0, 1);
      ctx.drawImage(cl.core.canvas, -cl.core.half, -cl.core.half);
      ctx.restore();
    }
  }

  function updatePhysics(dt, scrollP, t) {
    /* Smooth pointer & velocity */
    px += (tx - px) * 0.06;
    py += (ty - py) * 0.06;

    prevMx = mx;
    prevMy = my;
    mx += (mtx - mx) * 0.11;
    my += (mty - my) * 0.11;

    var rawVx = (mx - prevMx) / Math.max(dt, 0.008);
    var rawVy = (my - prevMy) / Math.max(dt, 0.008);
    pvx += (clamp(rawVx, -900, 900) - pvx) * 0.12;
    pvy += (clamp(rawVy, -900, 900) - pvy) * 0.12;

    var targetAura = pointerActive ? 1 : 0;
    auraAlpha += (targetAura - auraAlpha) * 0.065;

    /* Spring-damped scroll momentum */
    var rawScroll = scrollP;
    var diff = rawScroll - scrollYSmooth;
    scrollVel += (diff * 9.0 - scrollVel * 5.6) * dt;
    scrollYSmooth += scrollVel * dt;
    scrollRotOffset += scrollVel * dt * 0.55;
    /* Gentle decay back to quiet poise */
    scrollRotOffset *= Math.pow(0.86, dt);

    /* Calm luminous pulse gust decay */
    if (pulseEnergy > 0.001) {
      pulseAge += dt;
      pulseEnergy *= Math.pow(0.28, dt);
      if (pulseEnergy < 0.002) pulseEnergy = 0;
    }

    var scn = scene;
    var gustBoost = pulseEnergy * 0.032;

    /* Update cluster pointer breeze lean */
    var radLimit = Math.max(W, H) * 0.42;
    for (var i = 0; i < scn.clusters.length; i++) {
      var cl = scn.clusters[i];
      var d = cl.def;
      var cx0 = d.x * W;
      var cy0 = d.y * H;
      var dx = cx0 - mx;
      var dy = cy0 - my;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var inf = (pointerActive && dist < radLimit) ? (1 - dist / radLimit) : 0;
      inf = inf * inf;
      var tLeanX = inf * (pvx * 0.022 + (dx / Math.max(40, dist)) * 10);
      var tLeanY = inf * (pvy * 0.018 + (dy / Math.max(40, dist)) * 7);
      var tLeanR = inf * clamp(pvx * 0.00018, -0.14, 0.14);
      cl.leanX += (tLeanX - cl.leanX) * 0.07;
      cl.leanY += (tLeanY - cl.leanY) * 0.07;
      cl.leanRot += (tLeanR - cl.leanRot) * 0.07;
    }

    /* Update continuous drifting petal stream */
    for (var di = 0; di < scn.drifters.length; di++) {
      var dr = scn.drifters[di];
      var bInf = 0;
      if (pointerActive) {
        var pdx = dr.x * W - mx;
        var pdy = dr.y * H - my;
        var pd = Math.sqrt(pdx * pdx + pdy * pdy);
        if (pd < 240) {
          bInf = (1 - pd / 240);
          bInf *= bInf;
        }
      }
      dr.x += (dr.vx + gustBoost * dr.par + Math.sin(t * dr.swaySp + dr.swayPh) * dr.swayAmp + pvx * bInf * 0.00018) * dt;
      dr.y += (dr.vy + gustBoost * 0.45 * dr.par + Math.cos(t * dr.swaySp * 0.78 + dr.swayPh) * dr.swayAmp * 0.72 + scrollVel * 0.04 * dr.par + pvy * bInf * 0.00018) * dt;
      dr.rot += (dr.rotSp + bInf * clamp(pvx * 0.0012, -0.8, 0.8) + gustBoost * 4.0) * dt;

      /* Seamless offscreen wrap */
      if (dr.x > 1.18) dr.x = -0.16;
      else if (dr.x < -0.18) dr.x = 1.16;
      if (dr.y > 1.18) dr.y = -0.16;
      else if (dr.y < -0.18) dr.y = 1.16;
    }

    /* Update bioluminescent pollen / firefly motes */
    for (var mi = 0; mi < scn.motes.length; mi++) {
      var mt = scn.motes[mi];
      var mInf = 0;
      if (pointerActive) {
        var mdx = mt.x * W - mx;
        var mdy = mt.y * H - my;
        var md = Math.sqrt(mdx * mdx + mdy * mdy);
        if (md < 190) {
          mInf = 1 - md / 190;
          mInf *= mInf;
        }
      }
      mt.x += (mt.vx + gustBoost * 0.7 * mt.par + Math.sin(t * mt.wobSp + mt.wobPh) * 0.009 + pvx * mInf * 0.00014) * dt;
      mt.y += (mt.vy - gustBoost * 0.35 + Math.cos(t * mt.wobSp * 0.8 + mt.wobPh) * 0.006 - scrollVel * 0.025 * mt.par + pvy * mInf * 0.00014) * dt;

      if (mt.x > 1.08) mt.x = -0.06;
      else if (mt.x < -0.08) mt.x = 1.06;
      if (mt.y < -0.08) mt.y = 1.06;
      else if (mt.y > 1.08) mt.y = -0.06;
    }

    /* Advance traveling starlight pulse beads */
    for (var pi = 0; pi < scn.starPulses.length; pi++) {
      var sp = scn.starPulses[pi];
      if (sp.pause > 0) {
        sp.pause -= dt;
      } else {
        sp.u += sp.speed * sp.dir * dt;
        if (sp.u > 1) {
          sp.u = 1;
          sp.dir = -1;
          sp.pause = 0.8 + (pi % 3) * 0.65;
        } else if (sp.u < 0) {
          sp.u = 0;
          sp.dir = 1;
          sp.pause = 0.8 + ((pi + 1) % 3) * 0.65;
        }
      }
    }

    /* Update horizontal water surface glints */
    for (var gi = 0; gi < scn.glints.length; gi++) {
      var gl = scn.glints[gi];
      gl.x += (gl.vx + gustBoost * 0.55 * gl.par) * dt;
      if (gl.x > 1.12) gl.x = -0.10;
      else if (gl.x < -0.12) gl.x = 1.10;
    }

    /* Advance concentric ripple pool */
    for (var rpi = 0; rpi < scn.ripples.length; rpi++) {
      var rp = scn.ripples[rpi];
      if (!rp.active) continue;
      rp.age += dt;
      if (rp.age >= rp.delay + rp.life) {
        rp.active = false;
      }
    }

    /* Continuous breathing lotus ripples radiating visibly past petal tips */
    var isLight = scn.pal.isLight;
    for (var cli = 0; cli < scn.clusters.length; cli++) {
      var rcl = scn.clusters[cli];
      rcl.rippleTimer -= dt;
      if (rcl.rippleTimer <= 0) {
        rcl.rippleTimer = rcl.rippleInterval;
        projectCluster(rcl.def, scrollYSmooth, t, rcl.phase);
        var rx = _x + rcl.leanX;
        var ry = _y + rcl.leanY;
        var rBase = _R * 0.56;
        var rOut = _R * 1.46;
        var baseA = isLight ? 0.28 : 0.34;
        spawnRipple(rx, ry, rBase, rOut, 4.6, baseA, 1.25, 0, rcl.phase, true);
        spawnRipple(rx, ry, rBase * 0.90, rOut * 1.24, 4.3, baseA * 0.72, 0.98, 0.58, rcl.phase + 0.9, true);
      }
    }

    /* Gentle ambient ripples around mid-ground silk blossoms in open water */
    for (var fli = 0; fli < scn.flowers.length; fli++) {
      var rf = scn.flowers[fli];
      rf.rippleTimer -= dt;
      if (rf.rippleTimer <= 0) {
        rf.rippleTimer = rf.rippleInterval;
        var rfx = rf.x * W + px * 34 * rf.par + Math.sin(t * 0.48 + rf.phase) * 14 * rf.par;
        var rfy = rf.y * H + py * 20 * rf.par - scrollYSmooth * H * 0.068 * rf.par + Math.cos(t * 0.36 + rf.phase) * 9.5 * rf.par;
        var rfl = rf.size * S;
        var fBaseA = isLight ? 0.24 : 0.28;
        spawnRipple(rfx, rfy, rfl * 0.52, rfl * 1.65, 3.8, fBaseA, 1.10, 0, rf.phase, true);
        spawnRipple(rfx, rfy, rfl * 0.44, rfl * 1.38, 3.5, fBaseA * 0.68, 0.88, 0.48, rf.phase + 1.1, true);
      }
    }
  }

  function render(now) {
    if (!scene) return;
    var rawDt = clamp((now - lastFrame) / 1000, 0, 0.05);
    var dt = rawDt * motionScale;
    lastFrame = now;
    elapsed += dt;
    var t = elapsed;
    var scrollP = clamp((window.scrollY || 0) / Math.max(1, H), 0, 1.8);

    updatePhysics(dt, scrollP, t);

    var scn = scene;
    var pal = scn.pal;
    var spScroll = scrollYSmooth;
    var sc = clamp(spScroll, 0, 1);
    var zoom = 1.045 + clamp(spScroll, 0, 1.5) * 0.036;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2 - spScroll * H * 0.016);

    /* 0a. Drifting water caustics (two opposite-angle translucent tileable webs) */
    var cBaseA = pal.water.causticAlpha;
    var cBreathA = cBaseA * (0.78 + 0.22 * Math.sin(t * 0.34));
    var cBreathB = cBaseA * 0.74 * (0.74 + 0.26 * Math.sin(t * 0.27 + 1.9));
    ctx.globalCompositeOperation = pal.isLight ? 'source-over' : 'lighter';
    drawCausticLayer(
      scn.causticA,
      Math.max(360, Math.min(540, S * 0.56)),
      t * 20 + px * 10,
      t * 13 + py * 7 - spScroll * H * 0.018,
      cBreathA
    );
    drawCausticLayer(
      scn.causticB,
      Math.max(440, Math.min(680, S * 0.72)),
      -t * 16 + px * 15,
      t * 18 + py * 10 - spScroll * H * 0.024,
      cBreathB
    );
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    /* 0b. Shimmering horizontal water surface glints */
    drawGlints(scn, t, spScroll);

    /* 0c. Soft water-seat contact halos beneath main lotus clusters */
    var i, gr, d, uFade;
    for (i = 0; i < scn.clusters.length; i++) {
      var hc = scn.clusters[i];
      d = hc.def;
      projectCluster(d, spScroll, t, hc.phase);
      uFade = easeOutCubic((t - d.delay) / 2.2);
      gr = _R * 0.86 * (0.78 + 0.22 * uFade);
      ctx.globalAlpha = clamp((pal.isLight ? 0.62 : 0.72) * d.dim * (0.35 + 0.65 * uFade), 0, 1);
      ctx.drawImage(scn.contactSprite, _x + hc.leanX - gr, _y + hc.leanY - gr * 0.94, gr * 2, gr * 1.88);
    }
    ctx.globalAlpha = 1;

    /* 1. Glow beds under main flower clusters (pre-rendered sprite) */
    ctx.globalCompositeOperation = pal.comp;
    for (i = 0; i < scn.clusters.length; i++) {
      var gc = scn.clusters[i];
      d = gc.def;
      projectCluster(d, spScroll, t, gc.phase);
      uFade = easeOutCubic((t - d.delay) / 2.2);
      gr = _R * 1.55 * (0.76 + 0.24 * uFade) * (1 + pulseEnergy * 0.14);
      ctx.globalAlpha = clamp(d.glow * (0.35 + 0.65 * uFade) * (1 + pulseEnergy * 0.16), 0, 1);
      ctx.drawImage(scn.glowSprite, _x - gr, _y - gr, gr * 2, gr * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    /* 1b. Concentric water ripples (lotus breathing, wakes, clicks, pulse) */
    drawRipples(scn);

    /* 2. Constellation hairlines (graceful opening trace-in) */
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.line;
    var lineU, bow, m1x, m1y, m2x, m2y, qx, qy;
    for (i = 0; i < scn.lines.length; i++) {
      var ln = scn.lines[i];
      lineU = easeOutQuint((t - ln.delay) / 1.55);
      if (lineU <= 0.01) continue;
      projectStar(ln.a, spScroll); _ax = _x; _ay = _y;
      projectStar(ln.b, spScroll); _bx = _x; _by = _y;
      bow = ln.bow * (1 + 0.22 * Math.sin(t * 0.26 + ln.ph));
      _cx = (_ax + _bx) * 0.5 - (_by - _ay) * bow;
      _cy = (_ay + _by) * 0.5 + (_bx - _ax) * bow;

      ctx.globalAlpha = ln.alpha * lineU * (0.84 + 0.16 * Math.sin(t * 0.38 + ln.ph) + pulseEnergy * 0.35);
      ctx.beginPath();
      ctx.moveTo(_ax, _ay);
      if (lineU >= 0.995) {
        ctx.quadraticCurveTo(_cx, _cy, _bx, _by);
      } else {
        /* De Casteljau quadratic subdivision — zero allocation trace-in */
        m1x = _ax + (_cx - _ax) * lineU;
        m1y = _ay + (_cy - _ay) * lineU;
        m2x = _cx + (_bx - _cx) * lineU;
        m2y = _cy + (_by - _cy) * lineU;
        qx = m1x + (m2x - m1x) * lineU;
        qy = m1y + (m2y - m1y) * lineU;
        ctx.quadraticCurveTo(m1x, m1y, qx, qy);
      }
      ctx.stroke();
    }

    /* Long faint sky arcs */
    for (i = 0; i < scn.arcs.length; i++) {
      var arc = scn.arcs[i];
      lineU = easeOutCubic((t - arc.delay) / 1.9);
      if (lineU <= 0.01) continue;
      _ax = arc.x1 * W + px * 12; _ay = arc.y1 * H + py * 8;
      _bx = arc.x2 * W + px * 12; _by = arc.y2 * H + py * 8;
      _cx = arc.cx * W + Math.sin(t * 0.16 + arc.ph) * 44;
      _cy = arc.cy * H + Math.cos(t * 0.14 + arc.ph) * 34;
      ctx.globalAlpha = arc.alpha * lineU * (0.82 + 0.18 * Math.sin(t * 0.24 + arc.ph));
      ctx.beginPath();
      ctx.moveTo(_ax, _ay);
      ctx.quadraticCurveTo(_cx, _cy, _bx, _by);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    /* 3. Traveling starlight pulse beads along constellation curves */
    if (t > 0.8) {
      var beadFade = smoothstep(0.8, 1.9, t);
      ctx.globalCompositeOperation = pal.comp;
      for (i = 0; i < scn.starPulses.length; i++) {
        var bp = scn.starPulses[i];
        var bl = scn.lines[bp.lineIdx];
        projectStar(bl.a, spScroll); _ax = _x; _ay = _y;
        projectStar(bl.b, spScroll); _bx = _x; _by = _y;
        bow = bl.bow * (1 + 0.22 * Math.sin(t * 0.26 + bl.ph));
        _cx = (_ax + _bx) * 0.5 - (_by - _ay) * bow;
        _cy = (_ay + _by) * 0.5 + (_bx - _ax) * bow;
        var u = bp.u;
        var inv = 1 - u;
        var pxb = inv * inv * _ax + 2 * inv * u * _cx + u * u * _bx;
        var pyb = inv * inv * _ay + 2 * inv * u * _cy + u * u * _by;
        var win = Math.sin(u * Math.PI);
        var bSize = bp.size * (0.75 + 0.25 * win) * (1 + pulseEnergy * 0.35);
        ctx.globalAlpha = clamp(win * beadFade * (pal.isLight ? 0.62 : 0.90), 0, 1);
        ctx.drawImage(scn.beadSprite, pxb - bSize, pyb - bSize, bSize * 2, bSize * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    /* 4. Main layered petal whorls + glowing stamen cores */
    for (i = 0; i < scn.clusters.length; i++) {
      var cl = scn.clusters[i];
      var waveDist = Math.abs(cl.def.x - pulseOriginX) + Math.abs(cl.def.y - pulseOriginY);
      var clPulse = pulseEnergy * Math.max(0, Math.cos((pulseAge * 1.4 - waveDist * 1.2) * 2.2)) * 0.85;
      drawCluster(cl, t, spScroll, clPulse);
    }
    ctx.globalAlpha = 1;

    /* 5. Translucent double-ring notched silk blossoms */
    for (i = 0; i < scn.flowers.length; i++) {
      var f = scn.flowers[i];
      var fU = easeOutCubic((t - f.delay) / 2.1);
      var fx = f.x * W + px * 34 * f.par + Math.sin(t * 0.48 + f.phase) * 14 * f.par;
      var fy = f.y * H + py * 20 * f.par - spScroll * H * 0.068 * f.par + Math.cos(t * 0.36 + f.phase) * 9.5 * f.par;
      var fl = f.size * S * (0.68 + 0.32 * fU) * (1 + 0.055 * Math.sin(t * 0.72 + f.phase) + pulseEnergy * 0.045);
      var fs = fl / f.sprite.L;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(f.rot + t * f.speed + Math.sin(t * 0.42 + f.phase) * 0.14 + scrollRotOffset * 0.5);
      ctx.scale(fs, fs);
      ctx.globalAlpha = pal.layered.alpha * (0.28 + 0.72 * fU);
      ctx.drawImage(f.sprite.canvas, -f.sprite.half, -f.sprite.half);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    /* 6. Curved night-jasmine star-blossoms with layered radial halos */
    ctx.globalCompositeOperation = pal.comp;
    for (i = 0; i < scn.stars.length; i++) {
      var s = scn.stars[i];
      projectStar(s, spScroll);
      var sU = easeOutCubic((t - 0.14 - i * 0.06) / 1.4);
      var tw = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * s.sp + s.phase));
      var sz = s.size * (0.65 + 0.35 * sU) * (1 + 0.14 * Math.sin(t * s.sp * 0.8 + s.phase) + pulseEnergy * 0.16);
      var sgr = sz * 3.8;
      ctx.globalAlpha = clamp(tw * sU * (pal.isLight ? 0.85 : 0.96), 0, 1);
      ctx.drawImage(scn.starHaloSprite, _x - sgr, _y - sgr, sgr * 2, sgr * 2);

      var ss = sz / s.sprite.L;
      ctx.save();
      ctx.translate(_x, _y);
      ctx.rotate(s.rot + t * s.rotSp);
      ctx.scale(ss, ss);
      ctx.globalAlpha = clamp((0.68 + 0.32 * tw) * sU, 0, 1);
      ctx.drawImage(s.sprite.canvas, -s.sprite.half, -s.sprite.half);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    /* 7. Bioluminescent pollen / firefly motes */
    ctx.globalCompositeOperation = pal.comp;
    var moteU = smoothstep(0.3, 1.8, t);
    for (i = 0; i < scn.motes.length; i++) {
      var mt = scn.motes[i];
      var mxx = mt.x * W + px * 22 * mt.par;
      var myy = mt.y * H + py * 14 * mt.par - spScroll * H * 0.045 * mt.par;
      var mFade = edgeFade(mt.x, -0.06, 1.06, 0.10) * edgeFade(mt.y, -0.06, 1.06, 0.10);
      var mTw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * mt.twSp + mt.twPh));
      var mSz = mt.size * (0.82 + 0.32 * mTw) * (1 + pulseEnergy * 0.24);
      ctx.globalAlpha = clamp(mt.alpha * mTw * mFade * moteU, 0, 1);
      ctx.drawImage(scn.moteSprite, mxx - mSz, myy - mSz, mSz * 2, mSz * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    /* 8. Continuous drifting petal stream with 2.5D tumbling foreshortening */
    var driftU = smoothstep(0.15, 1.5, t);
    for (i = 0; i < scn.drifters.length; i++) {
      var dr = scn.drifters[i];
      var dxp = dr.x * W + px * 42 * dr.par;
      var dyp = dr.y * H + py * 24 * dr.par - spScroll * H * 0.075 * dr.par;
      var dFade = edgeFade(dr.x, -0.14, 1.14, 0.16) * edgeFade(dr.y, -0.14, 1.14, 0.16);
      if (dFade <= 0.01) continue;
      var tumb = Math.cos(t * dr.tumbleSp + dr.tumblePh);
      /* Gentle signed foreshortening clamped softly off zero so petals never disappear hard */
      var scaleYFactor = tumb >= 0 ? (0.22 + 0.78 * tumb) : -(0.22 + 0.78 * (-tumb));
      var edgeDim = 0.65 + 0.35 * Math.abs(tumb);
      var drs = (dr.len * S) / dr.sprite.L;
      ctx.save();
      ctx.globalAlpha = clamp(dr.baseAlpha * pal.drifterAlpha * dFade * driftU * edgeDim, 0, 1);
      ctx.translate(dxp, dyp);
      ctx.rotate(dr.rot);
      ctx.scale(drs, drs * scaleYFactor);
      ctx.drawImage(dr.sprite.canvas, -dr.sprite.x0, -dr.sprite.H / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    /* 9. Subtle luminous ripple wash during ledger pulse */
    if (pulseEnergy > 0.005) {
      ctx.globalCompositeOperation = pal.comp;
      var gRad = Math.max(W, H) * (0.24 + pulseAge * 0.52);
      ctx.globalAlpha = clamp(pulseEnergy * 0.72, 0, 0.65);
      ctx.drawImage(
        scn.gustSprite,
        pulseOriginX * W - gRad,
        pulseOriginY * H - gRad,
        gRad * 2,
        gRad * 2
      );
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    /* 10. Ultra-subtle moonlight / rose-light cursor aura */
    if (auraAlpha > 0.005) {
      ctx.globalCompositeOperation = pal.comp;
      var aRad = Math.min(W, H) * 0.34;
      ctx.globalAlpha = auraAlpha;
      ctx.drawImage(scn.auraSprite, mx - aRad, my - aRad, aRad * 2, aRad * 2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    /* 11. Vignette + quiet reading veil */
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    var veilA;
    if (pageMode === 'ledger') veilA = 0.06 + sc * 0.05;
    else if (pageMode === 'article') veilA = 0.08 + sc * 0.10;
    else if (pageMode === 'projects') veilA = 0.03 + sc * 0.06;
    else veilA = sc * 0.28;
    if (veilA > 0.002) {
      ctx.globalAlpha = veilA;
      ctx.fillStyle = pal.veilHex;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  /* ---------- loop ---------- */

  function frame(now) {
    if (!running) return;
    render(now);
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(rafId);
      return;
    }
    if (running) return;
    running = true;
    var now = performance.now();
    if (pausedAt) {
      t0 += now - pausedAt;
      pausedAt = 0;
    }
    lastFrame = now;
    rafId = requestAnimationFrame(frame);
  }

  function rebuild() {
    theme = root.dataset.theme === 'light' ? 'light' : 'dark';
    isRose = root.dataset.tone === 'rose' || body.dataset.tone === 'rose';
    scene = buildScene();
    layout();
    if (document.hidden) render(performance.now());
  }

  function pulse(progress) {
    if (!scene) return;
    var p = typeof progress === 'number' ? clamp(progress, 0, 1) : 0.5;
    pulseEnergy = Math.max(pulseEnergy, 0.78);
    pulseAge = 0;
    pulseOriginX = 0.28 + p * 0.44;
    pulseOriginY = 0.24 + (1 - p) * 0.52;

    var ox = pulseOriginX * W;
    var oy = pulseOriginY * H;
    var span = Math.min(W, H);
    var isLight = scene.pal.isLight;
    var baseA = isLight ? 0.30 : 0.34;
    spawnRipple(ox, oy, 16, span * 0.34, 3.0, baseA, 1.35, 0.00, 0.4, false);
    spawnRipple(ox, oy, 12, span * 0.46, 3.5, baseA * 0.76, 1.10, 0.26, 2.1, false);
    spawnRipple(ox, oy, 8,  span * 0.58, 4.0, baseA * 0.54, 0.90, 0.56, 3.8, false);
  }

  /* ---------- events ---------- */

  window.addEventListener('resize', function () {
    layout();
  }, { passive: true });

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    tx = (e.clientX / Math.max(1, W) - 0.5) * 2;
    ty = (e.clientY / Math.max(1, H) - 0.5) * 2;
    mtx = e.clientX;
    mty = e.clientY;
    if (!pointerActive) {
      mx = prevMx = mtx;
      my = prevMy = mty;
      pointerActive = true;
    }

    /* Throttled trailing water wake ripple on pointer motion */
    if (scene) {
      var now = performance.now();
      var wdx = e.clientX - lastWakeX;
      var wdy = e.clientY - lastWakeY;
      if (now - lastWakeTime > 175 && (wdx * wdx + wdy * wdy) > 2304) {
        lastWakeTime = now;
        lastWakeX = e.clientX;
        lastWakeY = e.clientY;
        var zoom = 1.045 + clamp(scrollYSmooth, 0, 1.5) * 0.036;
        var wx = screenToWorldX(e.clientX, zoom);
        var wy = screenToWorldY(e.clientY, zoom, scrollYSmooth);
        var wakeA = scene.pal.isLight ? 0.24 : 0.28;
        spawnRipple(wx, wy, 7, 84, 2.2, wakeA, 1.05, 0, Math.atan2(wdy, wdx), false);
      }
    }
  }, { passive: true });

  window.addEventListener('pointerdown', function (e) {
    if (!scene) return;
    var zoom = 1.045 + clamp(scrollYSmooth, 0, 1.5) * 0.036;
    var wx = screenToWorldX(e.clientX, zoom);
    var wy = screenToWorldY(e.clientY, zoom, scrollYSmooth);
    var isLight = scene.pal.isLight;
    var baseA = isLight ? 0.34 : 0.38;
    spawnRipple(wx, wy, 8, 132, 2.6, baseA, 1.35, 0.00, 0.35, false);
    spawnRipple(wx, wy, 6, 180, 3.0, baseA * 0.72, 1.12, 0.22, 1.9, false);
    spawnRipple(wx, wy, 4, 232, 3.4, baseA * 0.50, 0.92, 0.46, 3.6, false);
  }, { passive: true });

  document.documentElement.addEventListener('pointerleave', function () {
    tx = 0; ty = 0;
    pointerActive = false;
  });

  window.addEventListener('blur', function () {
    tx = 0; ty = 0;
    pointerActive = false;
  });

  window.addEventListener('themechange', function () {
    rebuild();
    start();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (running) pausedAt = performance.now();
      running = false;
      cancelAnimationFrame(rafId);
    } else {
      start();
    }
  });

  var onReduceChange = function () {
    reduce = reduceQuery.matches;
    motionScale = reduce ? 0.78 : 1.0;
    start();
  };
  if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onReduceChange);
  else if (reduceQuery.addListener) reduceQuery.addListener(onReduceChange);

  rebuild();
  start();

  window.Bloom = {
    refresh: function () { rebuild(); start(); },
    pulse: pulse
  };
})();
