/* Indigo Bloom: generative night-garden backdrop.
   Layered petal whorls, silhouette blooms, star flowers and constellation
   hairlines, drawn from pre-rendered sprites on a 2D canvas. */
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

  var W = 0, H = 0, DPR = 1, S = 900;
  var theme = root.dataset.theme === 'light' ? 'light' : 'dark';
  var isRose = root.dataset.tone === 'rose' || body.dataset.tone === 'rose';
  var scene = null;
  var bgGrad = null;
  var vignette = null;

  var px = 0, py = 0, tx = 0, ty = 0;
  var t0 = performance.now();
  var pausedAt = 0;
  var rafId = 0;
  var running = false;

  /* ---------- helpers ---------- */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function leafProfile(u, blunt) {
    var s = Math.sin(Math.PI * Math.pow(u, 0.8));
    if (s <= 0) return 0;
    return Math.pow(s, blunt);
  }

  /* ---------- palettes ---------- */

  var PAL = {
    dark: {
      bg: [[0, '#0b1668'], [0.46, '#080f46'], [1, '#04061d']],
      petal: [
        { base: '#17248f', mid: '#2c44dc', tip: '#5f7dfa', vein: 'rgba(198,214,255,0.36)', rib: 'rgba(218,230,255,0.44)', shade: 'rgba(3,6,34,' },
        { base: '#1d2fa8', mid: '#3c5bf0', tip: '#7e9bff', vein: 'rgba(214,226,255,0.42)', rib: 'rgba(232,240,255,0.48)', shade: 'rgba(3,6,34,' },
        { base: '#263cbc', mid: '#5878fb', tip: '#a9c0ff', vein: 'rgba(230,238,255,0.50)', rib: 'rgba(242,247,255,0.56)', shade: 'rgba(3,6,34,' },
        { base: '#2d46cf', mid: '#6f8fff', tip: '#c6d6ff', vein: 'rgba(242,247,255,0.54)', rib: 'rgba(250,252,255,0.62)', shade: 'rgba(3,6,34,' }
      ],
      silhouette: { base: '#0c1660', tip: '#070b35', rim: 'rgba(124,150,255,0.24)' },
      silhouetteAlpha: 0.97,
      glow: ['rgba(58,90,244,0.42)', 'rgba(34,58,204,0.19)', 'rgba(10,20,90,0)'],
      star: { base: '#ffffff', tip: '#9cb6ff', glow: 'rgba(140,172,255,' },
      line: '164,186,255',
      veil: '4,6,28',
      vignette: 'rgba(3,5,20,0.52)',
      comp: 'lighter'
    },
    light: {
      bg: [[0, '#f7f9ff'], [0.5, '#e8edff'], [1, '#d5deff']],
      petal: [
        { base: '#93a6ee', mid: '#aebef8', tip: '#dde5ff', vein: 'rgba(255,255,255,0.62)', rib: 'rgba(44,64,156,0.22)', shade: 'rgba(28,44,130,' },
        { base: '#8197e8', mid: '#a1b4f4', tip: '#cdd9ff', vein: 'rgba(255,255,255,0.64)', rib: 'rgba(44,64,156,0.24)', shade: 'rgba(28,44,130,' },
        { base: '#7088e0', mid: '#93a8f0', tip: '#bfd0ff', vein: 'rgba(255,255,255,0.66)', rib: 'rgba(40,60,150,0.26)', shade: 'rgba(28,44,130,' },
        { base: '#607ad8', mid: '#849ceb', tip: '#b0c4fb', vein: 'rgba(255,255,255,0.68)', rib: 'rgba(38,58,148,0.28)', shade: 'rgba(28,44,130,' }
      ],
      silhouette: { base: '#a7b8f3', tip: '#bccbf9', rim: 'rgba(255,255,255,0.86)' },
      silhouetteAlpha: 0.66,
      glow: ['rgba(255,255,255,0.7)', 'rgba(255,255,255,0.26)', 'rgba(255,255,255,0)'],
      star: { base: '#ffffff', tip: '#5570dd', glow: 'rgba(255,255,255,' },
      line: '44,64,150',
      veil: '233,238,255',
      vignette: 'rgba(186,200,255,0.34)',
      comp: 'source-over'
    }
  };

  var PAL_ROSE = {
    dark: {
      bg: [[0, '#2a122a'], [0.46, '#1b0d21'], [1, '#110815']],
      petal: [
        { base: '#4a2138', mid: '#783b59', tip: '#b87693', vein: 'rgba(244,210,226,0.34)', rib: 'rgba(250,224,236,0.42)', shade: 'rgba(18,6,20,' },
        { base: '#5a2944', mid: '#8c4869', tip: '#ca8aa6', vein: 'rgba(248,218,232,0.40)', rib: 'rgba(252,232,241,0.46)', shade: 'rgba(18,6,20,' },
        { base: '#6e3453', mid: '#a45b7d', tip: '#dda5be', vein: 'rgba(250,228,238,0.46)', rib: 'rgba(254,238,245,0.52)', shade: 'rgba(18,6,20,' },
        { base: '#7f3e60', mid: '#b76e90', tip: '#ecc0d4', vein: 'rgba(252,236,243,0.50)', rib: 'rgba(255,244,249,0.58)', shade: 'rgba(18,6,20,' }
      ],
      silhouette: { base: '#2c142c', tip: '#180b1d', rim: 'rgba(232,182,206,0.22)' },
      silhouetteAlpha: 0.96,
      glow: ['rgba(188,108,146,0.34)', 'rgba(128,64,98,0.16)', 'rgba(42,16,36,0)'],
      star: { base: '#fff7fa', tip: '#e2b0c6', glow: 'rgba(238,186,210,' },
      line: '226,174,198',
      veil: '22,10,26',
      vignette: 'rgba(12,5,16,0.54)',
      comp: 'lighter'
    },
    light: {
      bg: [[0, '#fdf7fa'], [0.5, '#f6e9ef'], [1, '#ebdbe3']],
      petal: [
        { base: '#cf9fb4', mid: '#dfb8c8', tip: '#f3dfe8', vein: 'rgba(255,250,252,0.62)', rib: 'rgba(112,54,84,0.20)', shade: 'rgba(92,40,68,' },
        { base: '#c48ea6', mid: '#d6a9bd', tip: '#edd4df', vein: 'rgba(255,250,252,0.64)', rib: 'rgba(112,54,84,0.22)', shade: 'rgba(92,40,68,' },
        { base: '#b87e98', mid: '#cc9bb1', tip: '#e6c8d5', vein: 'rgba(255,250,252,0.66)', rib: 'rgba(104,48,78,0.24)', shade: 'rgba(92,40,68,' },
        { base: '#ab6e89', mid: '#c18ba4', tip: '#dfbccb', vein: 'rgba(255,250,252,0.68)', rib: 'rgba(98,44,72,0.26)', shade: 'rgba(92,40,68,' }
      ],
      silhouette: { base: '#d6b8c6', tip: '#e5ced9', rim: 'rgba(255,248,251,0.86)' },
      silhouetteAlpha: 0.64,
      glow: ['rgba(255,248,251,0.72)', 'rgba(255,244,249,0.28)', 'rgba(255,244,249,0)'],
      star: { base: '#fffcfd', tip: '#a6587b', glow: 'rgba(255,244,249,' },
      line: '112,54,84',
      veil: '247,236,241',
      vignette: 'rgba(218,186,201,0.34)',
      comp: 'source-over'
    }
  };

  function activePalette() {
    return (isRose ? PAL_ROSE : PAL)[theme];
  }

  /* ---------- sprite builders ---------- */

  function makePetal(col, seed, narrow) {
    var SW = 560, SH = 360, x0 = 20, L = SW - 44, cy = SH / 2;
    var c = document.createElement('canvas');
    c.width = SW; c.height = SH;
    var g = c.getContext('2d');
    var rnd = mulberry32(seed);
    var bend = (rnd() - 0.5) * 36;
    var belly = narrow ? 88 + rnd() * 10 : 116 + rnd() * 20;
    var N = 44;
    var top = [], bot = [];
    for (var i = 0; i <= N; i++) {
      var u = i / N;
      var x = x0 + u * L;
      var yc = cy + Math.sin(Math.PI * u) * bend;
      var w = belly * leafProfile(u, 1.07) * (1 + 0.03 * Math.sin(u * 7 + seed));
      top.push([x, yc - w]);
      bot.push([x, yc + w]);
    }
    function trace() {
      g.beginPath();
      g.moveTo(top[0][0], top[0][1]);
      for (var a = 1; a <= N; a++) g.lineTo(top[a][0], top[a][1]);
      for (var b = N; b >= 0; b--) g.lineTo(bot[b][0], bot[b][1]);
      g.closePath();
    }

    trace();
    var fill = g.createLinearGradient(x0, 0, x0 + L, 0);
    fill.addColorStop(0, col.base);
    fill.addColorStop(0.42, col.mid);
    fill.addColorStop(0.8, col.tip);
    fill.addColorStop(1, col.tip);
    g.fillStyle = fill;
    g.fill();

    g.save();
    trace();
    g.clip();

    var sh = g.createLinearGradient(x0, 0, x0 + L * 0.6, 0);
    sh.addColorStop(0, col.shade + '0.5)');
    sh.addColorStop(1, col.shade + '0)');
    g.fillStyle = sh;
    g.fillRect(0, 0, SW, SH);

    var fold = g.createLinearGradient(0, cy, 0, cy + belly + 24);
    fold.addColorStop(0.45, col.shade + '0)');
    fold.addColorStop(1, col.shade + '0.3)');
    g.fillStyle = fold;
    g.fillRect(0, 0, SW, SH);

    var hl = g.createRadialGradient(x0 + L * 0.7, cy - belly * 0.45, 4, x0 + L * 0.7, cy - belly * 0.45, belly * 2.3);
    hl.addColorStop(0, 'rgba(255,255,255,0.20)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hl;
    g.fillRect(0, 0, SW, SH);

    var veinCount = narrow ? 9 : 13;
    for (var k = 0; k < veinCount; k++) {
      var v = (k / (veinCount - 1)) * 1.72 - 0.86;
      g.beginPath();
      for (var s = 0; s <= 26; s++) {
        var u2 = 0.035 + (s / 26) * 0.93;
        var x2 = x0 + u2 * L;
        var yc2 = cy + Math.sin(Math.PI * u2) * bend;
        var w2 = belly * leafProfile(u2, 1.07) * 0.95;
        var y2 = yc2 + v * w2;
        if (s === 0) g.moveTo(x2, y2); else g.lineTo(x2, y2);
      }
      var rib = Math.abs(v) < 0.07;
      g.strokeStyle = rib ? col.rib : col.vein;
      g.globalAlpha = rib ? 0.6 : 0.15 + 0.26 * (1 - Math.abs(v));
      g.lineWidth = rib ? 2 : 1.15;
      g.stroke();
    }
    g.globalAlpha = 1;

    for (var d = 0; d < 1400; d++) {
      var gx = x0 + rnd() * L;
      var gy = cy - belly - 24 + rnd() * (belly * 2 + 48);
      var ds = 1 + rnd() * 1.5;
      g.fillStyle = rnd() > 0.45 ? 'rgba(255,255,255,0.10)' : col.shade + '0.15)';
      g.fillRect(gx, gy, ds, ds);
    }
    g.restore();

    trace();
    var rim = g.createLinearGradient(x0, 0, x0 + L, 0);
    rim.addColorStop(0, 'rgba(255,255,255,0)');
    rim.addColorStop(0.5, 'rgba(255,255,255,0.09)');
    rim.addColorStop(1, 'rgba(255,255,255,0.44)');
    g.strokeStyle = rim;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.stroke();

    return { canvas: c, H: SH, x0: x0, L: L };
  }

  function makeDarkFlower(pal, seed) {
    var size = 480, cx = size / 2, cy = size / 2;
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    var rnd = mulberry32(seed);
    var count = 6, L = 204, x0 = 8, N = 34;

    function petal(angle, len, belly) {
      g.save();
      g.translate(cx, cy);
      g.rotate(angle);
      var top = [], bot = [];
      for (var i = 0; i <= N; i++) {
        var u = i / N;
        var x = x0 + u * len;
        var w = belly * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.78)), 0.6);
        top.push([x, -w]);
        bot.push([x, w]);
      }
      g.beginPath();
      g.moveTo(top[0][0], top[0][1]);
      for (var a = 0; a < N; a++) g.lineTo(top[a + 1][0], top[a + 1][1]);
      for (var b = N; b >= 0; b--) g.lineTo(bot[b][0], bot[b][1]);
      g.closePath();
      var grad = g.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, pal.base);
      grad.addColorStop(1, pal.tip);
      g.fillStyle = grad;
      g.fill();
      g.strokeStyle = pal.rim;
      g.lineWidth = 1.5;
      g.stroke();
      g.restore();
    }

    for (var i = 0; i < count; i++) petal((i / count) * TAU + 0.35, L * (0.82 + rnd() * 0.08), 70);
    for (var j = 0; j < count; j++) petal((j / count) * TAU + (rnd() - 0.5) * 0.1, L * (0.95 + rnd() * 0.07), 78);

    g.save();
    g.globalCompositeOperation = 'source-atop';
    for (var d = 0; d < 1700; d++) {
      var ds = 1 + rnd() * 1.4;
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,2,20,0.10)';
      g.fillRect(rnd() * size, rnd() * size, ds, ds);
    }
    g.restore();

    g.beginPath();
    g.arc(cx, cy, 16, 0, TAU);
    g.fillStyle = pal.tip;
    g.fill();
    return { canvas: c, L: L, half: cx };
  }

  function makeStar(pal) {
    var size = 160, cx = 80, cy = 80;
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    var count = 8, L = 58, belly = 11, N = 16;
    for (var i = 0; i < count; i++) {
      g.save();
      g.translate(cx, cy);
      g.rotate((i / count) * TAU);
      var top = [], bot = [];
      for (var k = 0; k <= N; k++) {
        var u = k / N;
        var x = 4 + u * (L - 4);
        var w = belly * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.66);
        top.push([x, -w]);
        bot.push([x, w]);
      }
      g.beginPath();
      g.moveTo(top[0][0], top[0][1]);
      for (var a = 0; a < N; a++) g.lineTo(top[a + 1][0], top[a + 1][1]);
      for (var b = N; b >= 0; b--) g.lineTo(bot[b][0], bot[b][1]);
      g.closePath();
      var grad = g.createLinearGradient(4, 0, L, 0);
      grad.addColorStop(0, pal.tip);
      grad.addColorStop(1, pal.base);
      g.fillStyle = grad;
      g.fill();
      g.restore();
    }
    g.beginPath();
    g.arc(cx, cy, 7.5, 0, TAU);
    g.fillStyle = pal.base;
    g.fill();
    return { canvas: c, L: L };
  }

  /* ---------- scene ---------- */

  function buildScene() {
    var pal = activePalette();
    var rnd = mulberry32(20261218);

    var sprites = [];
    for (var i = 0; i < 4; i++) sprites.push(makePetal(pal.petal[i], 91 + i * 29, false));
    var narrow = [makePetal(pal.petal[1], 305, true), makePetal(pal.petal[2], 419, true)];

    var defs = [
      { x: 0.02, y: 0.30, r: 0.46, par: 0.55, dim: 1.00, rings: 3, glow: 0.95, seed: 11 },
      { x: 1.00, y: 0.06, r: 0.38, par: 0.90, dim: 0.97, rings: 3, glow: 0.85, seed: 23 },
      { x: 0.95, y: 0.90, r: 0.43, par: 0.65, dim: 1.00, rings: 3, glow: 0.90, seed: 37 },
      { x: 0.33, y: 1.06, r: 0.34, par: 1.05, dim: 0.95, rings: 2, glow: 0.75, seed: 41 },
      { x: 0.61, y: -0.07, r: 0.28, par: 0.40, dim: 0.90, rings: 2, glow: 0.70, seed: 53 },
      { x: 0.04, y: 0.73, r: 0.22, par: 0.30, dim: 0.68, rings: 2, glow: 0.55, seed: 67 },
      { x: 0.83, y: 0.43, r: 0.16, par: 0.20, dim: 0.62, rings: 2, glow: 0.50, seed: 79 }
    ];

    var clusters = defs.map(function (d) {
      var cr = mulberry32(d.seed * 7 + 3);
      var tiers = d.rings === 3 ? [
        { n: 11, len: 1.00, speed: 0.0085, lo: 0.70, hi: 0.88, pool: [0, 0, 1, 1, 2] },
        { n: 8, len: 0.74, speed: -0.012, lo: 0.78, hi: 0.93, pool: [1, 1, 2, 2, 3] },
        { n: 6, len: 0.50, speed: 0.017, lo: 0.84, hi: 0.96, pool: [2, 3, 3, 2] }
      ] : [
        { n: 10, len: 1.00, speed: 0.009, lo: 0.70, hi: 0.88, pool: [0, 0, 1, 1, 2] },
        { n: 7, len: 0.64, speed: -0.014, lo: 0.80, hi: 0.95, pool: [1, 2, 2, 3] }
      ];
      var rings = tiers.map(function (tier, ti) {
        var petals = [];
        for (var k = 0; k < tier.n; k++) {
          var useNarrow = cr() < 0.2;
          var si = tier.pool[Math.floor(cr() * tier.pool.length)];
          petals.push({
            ang: (k / tier.n) * TAU + (cr() - 0.5) * 0.1,
            sprite: useNarrow ? narrow[si % 2] : sprites[si],
            len: tier.len * (0.92 + cr() * 0.18),
            alpha: tier.lo + cr() * (tier.hi - tier.lo),
            phase: cr() * TAU
          });
        }
        return { petals: petals, off: ti * 0.42 + cr() * 0.25, speed: tier.speed, phase: cr() * TAU };
      });
      return { def: d, rings: rings, rot: cr() * TAU, phase: cr() * TAU };
    }).sort(function (a, b) { return a.def.par - b.def.par; });

    var starSprite = makeStar(pal.star);
    var starDefs = [
      [0.13, 0.14, 1.0], [0.83, 0.25, 0.9], [0.75, 0.70, 0.8], [0.085, 0.60, 0.85],
      [0.47, 0.93, 0.75], [0.95, 0.48, 0.8], [0.29, 0.35, 0.62], [0.65, 0.11, 0.7],
      [0.53, 0.80, 0.6], [0.04, 0.93, 0.7]
    ];
    var sr = mulberry32(4441);
    var stars = starDefs.map(function (d) {
      return {
        x: d[0], y: d[1], size: 15 * d[2],
        par: 0.9 + sr() * 0.9, phase: sr() * TAU, sp: 0.5 + sr() * 0.7, rot: sr() * TAU
      };
    });

    var linePairs = [[0, 1], [1, 6], [6, 3], [3, 0], [1, 5], [5, 2], [2, 4], [4, 3], [7, 1], [6, 2], [5, 8], [8, 2]];
    var lr = mulberry32(5150);
    var lines = linePairs.map(function (p, idx) {
      return {
        a: stars[p[0]], b: stars[p[1]],
        bow: (idx % 2 ? 1 : -1) * (0.10 + lr() * 0.10),
        ph: lr() * TAU,
        alpha: 0.11 + lr() * 0.10
      };
    });

    var arcs = [];
    var ar = mulberry32(777);
    for (var ai = 0; ai < 3; ai++) {
      arcs.push({
        x1: ar(), y1: ar(), x2: ar(), y2: ar(),
        cx: ar(), cy: ar(),
        ph: ar() * TAU, alpha: 0.08 + ar() * 0.07
      });
    }

    var darkSprite = makeDarkFlower(pal.silhouette, 73);
    var flowerDefs = [
      [0.72, 0.26, 0.125, 0.012, 1.15],
      [0.21, 0.88, 0.105, -0.016, 1.25],
      [0.93, 0.62, 0.085, 0.018, 1.05],
      [0.63, 0.63, 0.06, -0.02, 0.8]
    ];
    var flowers = flowerDefs.map(function (d, idx) {
      return { x: d[0], y: d[1], size: d[2], speed: d[3], par: d[4], rot: idx * 1.15 + 0.4, phase: idx * 2.1 };
    });

    var dr = mulberry32(9001);
    var drifters = [];
    var driftDefs = [
      [0.82, 0.44, 0.105], [0.91, 0.21, 0.075], [0.69, 0.74, 0.085], [0.56, 0.95, 0.065]
    ];
    for (var di = 0; di < driftDefs.length; di++) {
      var dd = driftDefs[di];
      drifters.push({
        x: dd[0], y: dd[1], len: dd[2],
        rot: dr() * TAU, sp: (dr() - 0.5) * 0.03, ph: dr() * TAU,
        par: 1.35 + dr() * 0.3, sprite: sprites[2 + (di % 2)]
      });
    }

    return {
      pal: pal, clusters: clusters, stars: stars, starSprite: starSprite,
      lines: lines, arcs: arcs, flowers: flowers, darkSprite: darkSprite, drifters: drifters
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

    vignette = ctx.createRadialGradient(W * 0.5, H * 0.46, Math.min(W, H) * 0.24, W * 0.5, H * 0.46, Math.max(W, H) * 0.78);
    vignette.addColorStop(0, 'rgba(' + pal.veil + ',0)');
    vignette.addColorStop(1, pal.vignette);
  }

  /* ---------- projection ---------- */

  function project(d, scrollP) {
    return {
      x: d.x * W + px * 26 * d.par,
      y: d.y * H + py * 16 * d.par - scrollP * H * 0.055 * d.par,
      R: d.r * S
    };
  }

  function starPos(s, scrollP) {
    return {
      x: s.x * W + px * 24 * s.par,
      y: s.y * H + py * 14 * s.par - scrollP * H * 0.055 * s.par
    };
  }

  /* ---------- frame ---------- */

  function drawCluster(cl, t, scrollP) {
    var d = cl.def;
    var pr = project(d, scrollP);
    var R = pr.R * (1 + 0.02 * Math.sin(t * 0.16 + cl.phase));
    var baseRot = cl.rot + Math.sin(t * 0.09 + cl.phase) * 0.05 + px * 0.05 * d.par;

    for (var ri = 0; ri < cl.rings.length; ri++) {
      var ring = cl.rings[ri];
      var rot = baseRot + ring.off + t * ring.speed + Math.sin(t * 0.11 + ring.phase) * 0.025;
      for (var k = 0; k < ring.petals.length; k++) {
        var p = ring.petals[k];
        var a = rot + p.ang + Math.sin(t * 0.19 + p.phase) * 0.018;
        var breathe = 1 + 0.022 * Math.sin(t * 0.26 + p.phase);
        var s = (R * p.len * breathe) / p.sprite.L;
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate(a);
        ctx.scale(s, s);
        ctx.globalAlpha = p.alpha * d.dim;
        ctx.drawImage(p.sprite.canvas, -p.sprite.x0, -p.sprite.H / 2);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  function render(now) {
    if (!scene) return;
    var t = reduce ? 0 : Math.max(0, (now - t0) / 1000);
    if (!reduce) {
      px += (tx - px) * 0.05;
      py += (ty - py) * 0.05;
    } else {
      px = 0; py = 0;
    }

    var scn = scene;
    var pal = scn.pal;
    var scrollP = reduce ? 0 : Math.min(1.8, Math.max(0, (window.scrollY || 0) / Math.max(1, H)));
    var sc = Math.min(1, scrollP);
    var zoom = 1.045 + Math.min(scrollP, 1.5) * 0.038;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2 - scrollP * H * 0.018);

    /* glow beds */
    ctx.globalCompositeOperation = pal.comp;
    var i, pr, gr, lg;
    for (i = 0; i < scn.clusters.length; i++) {
      var gc = scn.clusters[i];
      pr = project(gc.def, scrollP);
      gr = pr.R * 1.55;
      lg = ctx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, gr);
      lg.addColorStop(0, pal.glow[0]);
      lg.addColorStop(0.42, pal.glow[1]);
      lg.addColorStop(1, pal.glow[2]);
      ctx.fillStyle = lg;
      ctx.globalAlpha = gc.def.glow;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, gr, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    /* constellation hairlines */
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(' + pal.line + ',1)';
    for (i = 0; i < scn.lines.length; i++) {
      var ln = scn.lines[i];
      var a = starPos(ln.a, scrollP);
      var b = starPos(ln.b, scrollP);
      var bow = ln.bow * (1 + 0.22 * Math.sin(t * 0.12 + ln.ph));
      var cx = (a.x + b.x) / 2 - (b.y - a.y) * bow;
      var cy = (a.y + b.y) / 2 + (b.x - a.x) * bow;
      ctx.globalAlpha = ln.alpha * (0.85 + 0.15 * Math.sin(t * 0.2 + ln.ph));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(cx, cy, b.x, b.y);
      ctx.stroke();
    }
    for (i = 0; i < scn.arcs.length; i++) {
      var arc = scn.arcs[i];
      var ax1 = arc.x1 * W + px * 12, ay1 = arc.y1 * H + py * 8;
      var ax2 = arc.x2 * W + px * 12, ay2 = arc.y2 * H + py * 8;
      var acx = arc.cx * W + Math.sin(t * 0.1 + arc.ph) * 40;
      var acy = arc.cy * H + Math.cos(t * 0.08 + arc.ph) * 30;
      ctx.globalAlpha = arc.alpha * (0.8 + 0.2 * Math.sin(t * 0.15 + arc.ph));
      ctx.beginPath();
      ctx.moveTo(ax1, ay1);
      ctx.quadraticCurveTo(acx, acy, ax2, ay2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    /* petal whorls */
    for (i = 0; i < scn.clusters.length; i++) drawCluster(scn.clusters[i], t, scrollP);

    /* silhouette flowers */
    for (i = 0; i < scn.flowers.length; i++) {
      var f = scn.flowers[i];
      var fx = f.x * W + px * 34 * f.par;
      var fy = f.y * H + py * 20 * f.par - scrollP * H * 0.07 * f.par;
      var fl = f.size * S * (1 + 0.015 * Math.sin(t * 0.21 + f.phase));
      var fs = fl / scn.darkSprite.L;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(f.rot + t * f.speed + Math.sin(t * 0.13 + f.phase) * 0.06);
      ctx.scale(fs, fs);
      ctx.globalAlpha = pal.silhouetteAlpha;
      ctx.drawImage(scn.darkSprite.canvas, -scn.darkSprite.half, -scn.darkSprite.half);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    /* star flowers */
    ctx.globalCompositeOperation = pal.comp;
    for (i = 0; i < scn.stars.length; i++) {
      var s = scn.stars[i];
      var sp = starPos(s, scrollP);
      var tw = 0.76 + 0.24 * Math.sin(t * s.sp + s.phase);
      var sz = s.size * (1 + 0.1 * Math.sin(t * s.sp * 0.8 + s.phase));
      var sgr = sz * 3.4;
      var sg = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, sgr);
      sg.addColorStop(0, pal.star.glow + (0.36 * tw).toFixed(3) + ')');
      sg.addColorStop(0.5, pal.star.glow + (0.1 * tw).toFixed(3) + ')');
      sg.addColorStop(1, pal.star.glow + '0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sgr, 0, TAU);
      ctx.fill();
      var ss = sz / scn.starSprite.L;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(s.rot + t * 0.06);
      ctx.scale(ss, ss);
      ctx.globalAlpha = 0.7 + 0.3 * tw;
      ctx.drawImage(scn.starSprite.canvas, -80, -80);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    /* foreground drifting petals */
    for (i = 0; i < scn.drifters.length; i++) {
      var dr = scn.drifters[i];
      var dxp = dr.x * W + Math.sin(t * 0.14 + dr.ph) * 26 + px * 44 * dr.par;
      var dyp = dr.y * H + Math.cos(t * 0.11 + dr.ph) * 18 + py * 26 * dr.par - scrollP * H * 0.085 * dr.par;
      var drs = (dr.len * S) / dr.sprite.L;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.translate(dxp, dyp);
      ctx.rotate(dr.rot + t * dr.sp + Math.sin(t * 0.17 + dr.ph) * 0.25);
      ctx.scale(drs, drs);
      ctx.drawImage(dr.sprite.canvas, -dr.sprite.x0, -dr.sprite.H / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    /* vignette + reading veil */
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    var veilA;
    if (pageMode === 'ledger') veilA = 0.06 + sc * 0.05;
    else if (pageMode === 'article') veilA = 0.08 + sc * 0.10;
    else veilA = sc * 0.30;
    ctx.fillStyle = 'rgba(' + pal.veil + ',' + veilA.toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }

  /* ---------- loop ---------- */

  function frame(now) {
    if (!running) return;
    render(now);
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (reduce || document.hidden) {
      running = false;
      cancelAnimationFrame(rafId);
      if (reduce) render(0);
      return;
    }
    if (running) return;
    running = true;
    if (pausedAt) {
      t0 += performance.now() - pausedAt;
      pausedAt = 0;
    }
    rafId = requestAnimationFrame(frame);
  }

  function rebuild() {
    theme = root.dataset.theme === 'light' ? 'light' : 'dark';
    isRose = root.dataset.tone === 'rose' || body.dataset.tone === 'rose';
    scene = buildScene();
    layout();
    if (reduce || document.hidden) render(0);
  }

  /* ---------- events ---------- */

  window.addEventListener('resize', function () {
    layout();
    if (reduce) render(0);
  }, { passive: true });

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    tx = (e.clientX / W - 0.5) * 2;
    ty = (e.clientY / H - 0.5) * 2;
  }, { passive: true });

  document.documentElement.addEventListener('pointerleave', function () {
    tx = 0; ty = 0;
  });
  window.addEventListener('blur', function () { tx = 0; ty = 0; });

  window.addEventListener('themechange', function () {
    rebuild();
    if (!reduce) start();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (running) pausedAt = performance.now();
      running = false;
      cancelAnimationFrame(rafId);
    } else if (!reduce) {
      start();
    }
  });

  var onReduceChange = function () {
    reduce = reduceQuery.matches;
    if (reduce) {
      running = false;
      cancelAnimationFrame(rafId);
      render(0);
    } else {
      start();
    }
  };
  if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onReduceChange);
  else if (reduceQuery.addListener) reduceQuery.addListener(onReduceChange);

  rebuild();
  start();

  window.Bloom = { refresh: function () { rebuild(); if (!reduce) start(); } };
})();
