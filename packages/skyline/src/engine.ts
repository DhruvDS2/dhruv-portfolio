// @ts-nocheck
/**
 * SkylineEngine: animated pixel-art NYC skyline on a <canvas>.
 *
 * Ported from the design-canvas prototype. Framework-agnostic: give it a
 * canvas and a function that returns the current config; it reads the config
 * every frame, so changing night/day or speed takes effect immediately.
 *
 * Rendering pipeline per frame (~25 fps, skipped entirely under
 * prefers-reduced-motion except for one static frame):
 *   1. dithered sky (palette lerped between day and night)
 *   2. stars / moon (night only)
 *   3. drifting dithered haze
 *   4. city layers back -> front, each pre-rendered once to an offscreen
 *      canvas (day and night versions crossfaded by `n`), with mouse parallax
 *   5. per-layer overlays: flickering windows, antenna beacons, lit crowns
 *   6. river: shoreline lights, FDR traffic, mirrored reflection, ripples
 *
 * Typing is intentionally loose here (see TASKS.md: "Type the skyline engine").
 */
export class SkylineEngine {
  constructor(canvas, getConfig) {
    this._cv = canvas;
    this._getConfig = getConfig;
    this._alive = false;
  }
  _cfg() { return this._getConfig(); }
  /** Returns the landmark name under a click (canvas-relative CSS px), or null. */
  hitTest(x, y) {
    var hits = this._hits || {}, ox = this._lmOx || 0;
    for (var k in hits) { var b = hits[k]; if (x >= b.x0 + ox && x <= b.x1 + ox && y >= b.y0 && y <= b.y1) return k; }
    return null;
  }
  /** Sends one plane across the sky (Konami code easter egg). */
  flyPlane() { this._planeStart = this._t || 0; }
  start() {
    if (this._alive) return;
    var self = this;
    this._alive = true; this._mx = 0; this._smx = 0;
    this._onMove = function (e) { self._mx = (e.clientX / (window.innerWidth || 1)) - 0.5; };
    window.addEventListener('pointermove', this._onMove);
    this._run();
  }
  stop() {
    this._alive = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    window.removeEventListener('pointermove', this._onMove);
  }
  _hash(x, y) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  _noise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = this._hash(xi, yi), b = this._hash(xi + 1, yi), c = this._hash(xi, yi + 1), d = this._hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  _fbm(x, y) {
    var s = 0, amp = 0.5, f = 1;
    for (var o = 0; o < 3; o++) { s += amp * this._noise(x * f, y * f); f *= 2.03; amp *= 0.5; }
    return s / 0.875;
  }
  _rgba(c) {
    if (c.charAt(0) === '#') { var v = parseInt(c.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255, 1]; }
    var m = c.match(/[\d.]+/g); return [+m[0], +m[1], +m[2], m[3] == null ? 1 : +m[3]];
  }
  _mix(a, b, t) {
    var A = this._rgba(a), B = this._rgba(b);
    return 'rgba(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' + Math.round(A[1] + (B[1] - A[1]) * t) + ',' + Math.round(A[2] + (B[2] - A[2]) * t) + ',' + (A[3] + (B[3] - A[3]) * t).toFixed(3) + ')';
  }
  _build(W, H, cell, cfg) {
    var cols = Math.ceil(W / cell), rows = Math.ceil(H / cell), pad = 24;
    var specs = [
      { seed: 11, base: 0.36, vary: 0.30, body: cfg.bodies[0], win: 0.12, par: 3 },
      { seed: 23, base: 0.25, vary: 0.30, body: cfg.bodies[1], win: 0.45, par: 8 },
      { seed: 37, base: 0.12, vary: 0.22, body: cfg.bodies[2], win: 0.9, par: 16 }
    ];
    var out = { layers: [], flick: [], beacons: [], pad: pad };
    var inset = cell > 3 ? 1 : 0;
    for (var L = 0; L < specs.length; L++) {
      var s = specs[L], total = cols + pad * 2;
      var cv = document.createElement('canvas'); cv.width = total * cell; cv.height = H;
      var g = cv.getContext('2d');
      var x = 0, id = 0;
      while (x < total) {
        var r1 = this._hash(id + s.seed * 101, 1), r2 = this._hash(id + s.seed * 101, 2), r3 = this._hash(id + s.seed * 101, 3);
        var bw = 4 + Math.floor(r1 * (L === 2 ? 12 : 10));
        var bh = Math.floor(rows * (s.base + Math.pow(r2, 1.6) * s.vary) * cfg.height);
        var style = r3 < 0.55 ? 0 : r3 < 0.78 ? 1 : r3 < 0.92 ? 2 : 3;
        if (style >= 2) bh += Math.floor(rows * 0.08 * cfg.height);
        for (var k = 0; k < bw; k++) {
          var colH = bh, edge = Math.min(k, bw - 1 - k);
          if (style === 1 && edge < 1) colH -= Math.floor(bh * 0.12);
          if (style === 2) { if (edge < 1) colH -= Math.floor(bh * 0.18); else if (edge < 2) colH -= Math.floor(bh * 0.08); }
          if (style === 3) colH -= Math.floor((k / bw) * bh * 0.14);
          var gx = (x + k) * cell;
          g.fillStyle = s.body; g.fillRect(gx, H - colH * cell, cell, colH * cell);
          if (k % 2 === 1 && edge >= 1) {
            for (var j = 3; j < colH - 2; j += 2) {
              var wr = this._hash((x + k) * 7 + s.seed, j * 13 + L);
              if (cfg._day) { g.fillStyle = wr < 0.55 ? 'rgba(40,58,82,0.20)' : 'rgba(255,255,255,0.16)'; g.fillRect(gx, H - (j + 1) * cell, cell - inset, cell - inset); continue; }
              if (wr < cfg.lights * s.win * 1.6) {
                var warm = this._hash(x + k, j + 99) > 0.3;
                g.fillStyle = warm ? 'rgba(220,200,150,' + (0.22 + 0.6 * s.win * (0.4 + wr * 2)) + ')' : 'rgba(190,200,212,' + (0.16 + 0.45 * s.win) + ')';
                g.fillRect(gx, H - (j + 1) * cell, cell - inset, cell - inset);
              } else if (L > 0 && wr > 0.982) {
                out.flick.push({ L: L, x: gx, y: H - (j + 1) * cell, ph: wr * 97, a: 0.3 + 0.6 * s.win });
              }
            }
          }
        }
        if (style === 2 && L < 2) {
          var ax = (x + Math.floor(bw / 2)) * cell, ah = Math.max(3, Math.floor(rows * 0.06));
          g.fillStyle = s.body; g.fillRect(ax, H - (bh + ah) * cell, cell, ah * cell);
          out.beacons.push({ L: L, x: ax, y: H - (bh + ah + 1) * cell, ph: r1 * 6 });
        }
        x += bw + (L === 0 ? 0 : (r2 > 0.7 ? 1 : 0));
        id++;
      }
      out.layers.push({ cv: cv, par: s.par });
    }
    out.glows = [];
    if (cfg.landmarks) {
      var lm = this._landmarks(W, H, cell, cfg, pad);
      for (var q = 0; q < out.flick.length; q++) if (out.flick[q].L >= 1) out.flick[q].L++;
      for (q = 0; q < out.beacons.length; q++) if (out.beacons[q].L >= 1) out.beacons[q].L++;
      out.layers.splice(1, 0, { cv: lm.cv, par: lm.par });
      out.hits = lm.hits;
      for (q = 0; q < lm.beacons.length; q++) { lm.beacons[q].L = 1; out.beacons.push(lm.beacons[q]); }
      for (q = 0; q < lm.glows.length; q++) { lm.glows[q].L = 1; out.glows.push(lm.glows[q]); }
    }
    return out;
  }
  _landmarks(W, H, cell, cfg, pad) {
    var self = this;
    var cols = Math.ceil(W / cell), rows = Math.ceil(H / cell), total = cols + pad * 2;
    var cv = document.createElement('canvas'); cv.width = total * cell; cv.height = H;
    var g = cv.getContext('2d');
    var s = (rows / 200) * (cfg.lmScale || 0.9);
    var u = function (n) { return Math.max(1, Math.round(n * s)); };
    var inset = cell > 3 ? 1 : 0;
    var res = { cv: cv, par: 6, beacons: [], glows: [], hits: {} };
    var lightK = (cfg.lights || 0.25) / 0.25;
    var fill = function (c, r, col) { g.fillStyle = col; g.fillRect(c * cell, H - (r + 1) * cell, cell, cell); };
    var lits = [];
    var lit = function (c, r, p, seed) {
      if (cfg._day) { lits.push([c * cell, H - (r + 1) * cell, self._hash(c, r + seed) > 0.5 ? 'rgba(40,58,82,0.24)' : 'rgba(255,255,255,0.2)']); return; }
      var floorOn = self._hash(r * 3 + seed, seed * 5 + 1) > 0.94;
      var hv = self._hash(c * 13 + seed, r * 7 + seed);
      if (hv < (floorOn ? 0.8 : p)) {
        lits.push([c * cell, H - (r + 1) * cell, self._hash(c, r + seed) > 0.25 ? 'rgba(232,206,150,' + Math.min(0.95, 0.5 + hv) + ')' : 'rgba(205,216,228,0.6)']);
      }
    };
    var box = function (cx, r0, w, h, o) {
      o = o || {};
      var left = cx - Math.floor(w / 2);
      for (var k = 0; k < w; k++) {
        var c = left + k, isL = k < w / 2;
        var col = isL ? (o.l || '#454C54') : (o.r || '#31363D');
        if (o.piers && k % 2 === 0) col = isL ? (o.pl || '#525A63') : (o.pr || '#3A4047');
        if (k === 0 && !o.noEdge) col = o.edge || '#59616A';
        g.fillStyle = col; g.fillRect(c * cell, H - (r0 + h) * cell, cell, h * cell);
        if (o.win !== 0 && k > 0 && k < w - 1 && k % 2 === 1) {
          for (var r = r0 + 1; r < r0 + h - 1; r += 2) lit(c, r, (o.win || 0.22) * lightK, o.seed || 1);
        }
      }
      return r0 + h;
    };
    var at = function (f) { return pad + Math.round(cols * f); };

    var wtc = function (f) {
      var cx = at(f), r = 0;
      r = box(cx, r, u(24), u(16), { seed: 11, piers: true, l: '#30353A', r: '#262A2F', pl: '#3C4248', pr: '#30353A', win: 0.06 });
      var w0 = u(24), w1 = u(13), th = u(116);
      for (var i = 0; i < th; i++) {
        var p = i / th, w = Math.round(w0 + (w1 - w0) * p), left = cx - Math.floor(w / 2), half = w / 2;
        for (var k = 0; k < w; k++) {
          var dx = Math.abs(k + 0.5 - half);
          var front = dx < half * (1 - p) + 0.6;
          var isL = k < half;
          var col = front ? (isL ? '#5C6670' : '#4B535C') : (isL ? '#3F464E' : '#2F343A');
          if (k % 3 === 1) col = front ? (isL ? '#66707A' : '#555D66') : (isL ? '#465058' : '#363B42');
          fill(left + k, r + i, col);
          if (i % 2 === 0 && k % 3 !== 1 && k > 0 && k < w - 1) lit(left + k, r + i, 0.1 * lightK, 12);
        }
      }
      r += th;
      r = box(cx, r, w1, u(3), { win: 0, l: '#2A2E33', r: '#22262A', noEdge: true });
      var sb = r;
      r = box(cx, r, 2, u(8), { win: 0, noEdge: true, l: '#8A9097', r: '#6A7077' });
      r = box(cx, r, 1, u(30), { win: 0, noEdge: true, l: '#A2A8AE' });
      res.glows.push({ x: (cx - 1) * cell, y: H - r * cell, w: 2 * cell, h: (r - sb) * cell, c: 'spire', a: 0.35, pulse: 1, ph: 0.5, sp: 0.8 });
      res.beacons.push({ x: cx * cell, y: H - (r + 1) * cell, ph: 0.2 });
    };

    var p432 = function (f) {
      var cx = at(f), w = Math.max(5, u(9)), h = u(130), left = cx - Math.floor(w / 2);
      for (var i = 0; i < h; i++) for (var k = 0; k < w; k++) {
        var frame = (i % 3 === 0) || (k % 3 === 0) || k === w - 1;
        fill(left + k, i, frame ? (k < w / 2 ? '#6C737B' : '#575D65') : '#1C2024');
        if (!frame) lit(left + k, i, 0.28 * lightK, 41);
      }
      res.beacons.push({ x: cx * cell, y: H - (h + 1) * cell, ph: 1.1 });
    };

    var chrysler = function (f) {
      var cx = at(f), r = 0;
      r = box(cx, r, u(20), u(16), { seed: 21 });
      r = box(cx, r, u(15), u(10), { seed: 22 });
      r = box(cx, r, u(12), u(44), { seed: 23, piers: true });
      var step = Math.max(1, u(2));
      for (var t = 0; t < 6; t++) {
        var w = Math.max(2, u(12) - t * step), hh = Math.max(2, u(3));
        box(cx, r, w, hh, { win: 0, l: '#70757A', r: '#575B60', edge: '#7C8186' });
        var left = cx - Math.floor(w / 2), mid = (w - 1) / 2 || 1;
        for (var k = 1; k < w - 1; k++) {
          var arch = Math.abs(k - (w - 1) / 2) / mid;
          var rr = r + Math.round((1 - arch) * (hh - 1));
          res.glows.push({ x: (left + k) * cell, y: H - (rr + 1) * cell, w: cell - inset, h: cell - inset, c: 'crown', a: 0.9, pulse: 0 });
        }
        r += hh;
      }
      r = box(cx, r, 1, u(18), { win: 0, noEdge: true, l: '#9AA0A6' });
      res.beacons.push({ x: cx * cell, y: H - (r + 1) * cell, ph: 2.3 });
    };

    var esb = function (f) {
      var cx = at(f), r = 0;
      r = box(cx, r, u(30), u(10), { seed: 3 });
      r = box(cx, r, u(24), u(12), { seed: 4 });
      r = box(cx, r, u(18), u(66), { seed: 5, piers: true });
      r = box(cx, r, u(13), u(7), { seed: 6, piers: true });
      r = box(cx, r, u(10), u(5), { seed: 7 });
      res.hits.esb = { x0: (cx - u(15)) * cell, x1: (cx + u(15)) * cell, y0: H - (r + u(40)) * cell, y1: H };
      var c0 = r, cw = [u(8), u(6), u(4)];
      res.glows.push({ x: (cx - u(9)) * cell, y: H - (c0 + u(16)) * cell, w: u(18) * cell, h: u(16) * cell, c: 'esb', a: 0.07, pulse: 1, ph: 0, sp: 0.5 });
      for (var i = 0; i < 3; i++) {
        var hh = Math.max(2, u(3));
        box(cx, r, cw[i], hh, { win: 0, l: '#5E6266', r: '#4A4E53' });
        res.glows.push({ x: (cx - Math.floor(cw[i] / 2)) * cell, y: H - (r + hh) * cell, w: cw[i] * cell, h: hh * cell, c: 'esb', tier: i, a: 0.78 - i * 0.06, pulse: 0 });
        r += hh;
      }
      var m0 = r;
      r = box(cx, r, 2, u(9), { win: 0, noEdge: true, l: '#8A8F95', r: '#6D7278' });
      r = box(cx, r, 1, u(12), { win: 0, noEdge: true, l: '#A2A8AE' });
      res.glows.push({ x: (cx - 1) * cell, y: H - (m0 + u(9)) * cell, w: 2 * cell, h: u(9) * cell, c: 'esbMast', a: 0.9, pulse: 0 });
      res.glows.push({ x: cx * cell, y: H - r * cell, w: cell, h: u(12) * cell, c: 'esbMast', a: 0.6, pulse: 0 });
      res.beacons.push({ x: cx * cell, y: H - (r + 1) * cell, ph: 0.9 });
    };

    var jpm = function (f) {
      var cx = at(f), bw = u(22), base = u(14), left = cx - Math.floor(bw / 2);
      var fanW = Math.max(4, Math.round(bw / 3));
      for (var i = 0; i < base; i++) for (var k = 0; k < bw; k++) {
        var kk = k % fanW, ctr = (fanW - 1) / 2;
        var strut = Math.abs(Math.abs(kk - ctr) - ctr * (i / base)) < 0.7 || i === base - 1;
        fill(left + k, i, strut ? (k < bw / 2 ? '#646B73' : '#50565D') : '#14171A');
      }
      if (cfg.jpmLit) {
        for (var bi2 = 0; bi2 < base; bi2++) for (var bk = 0; bk < bw; bk++) {
          var kk2 = bk % fanW, ct2 = (fanW - 1) / 2;
          if (Math.abs(Math.abs(kk2 - ct2) - ct2 * (bi2 / base)) < 0.7) res.glows.push({ x: (left + bk) * cell, y: H - (bi2 + 1) * cell, w: cell, h: cell, c: 'jpm', a: 0.75, pulse: 0 });
        }
      }
      var fins = function (fcx, r0, fw, fh, a) {
        if (!cfg.jpmLit) return;
        var fl = fcx - Math.floor(fw / 2), lw = Math.max(1, Math.round(cell / 2));
        for (var fk = 0; fk < fw; fk += 2) res.glows.push({ x: (fl + fk) * cell, y: H - (r0 + fh) * cell, w: lw, h: fh * cell, c: 'jpm', a: a * (fk < fw / 2 ? 1 : 0.7), pulse: 1, ph: fk * 0.3, sp: 0.35 });
        res.glows.push({ x: fl * cell, y: H - (r0 + fh) * cell, w: fw * cell, h: cell, c: 'jpm', a: 0.85, pulse: 0 });
      };
      var r = base, r0;
      r0 = r; r = box(cx, r, bw, u(80), { seed: 31, piers: true }); fins(cx, r0, bw, r - r0, 0.22);
      r0 = r; r = box(cx - u(1), r, u(18), u(10), { seed: 32, piers: true }); fins(cx - u(1), r0, u(18), r - r0, 0.38);
      r0 = r; r = box(cx - u(2), r, u(14), u(10), { seed: 33, piers: true }); fins(cx - u(2), r0, u(14), r - r0, 0.5);
      r0 = r; r = box(cx - u(3), r, u(9), u(7), { seed: 34 }); fins(cx - u(3), r0, u(9), r - r0, 0.65);
      var m1 = box(cx - u(6), r, 1, u(7), { win: 0, noEdge: true, l: '#8A8F95' });
      var m = box(cx - u(1), r, 1, u(11), { win: 0, noEdge: true, l: '#8A8F95' });
      if (cfg.jpmLit) {
        res.glows.push({ x: (cx - u(6)) * cell, y: H - m1 * cell, w: cell, h: u(7) * cell, c: 'jpm', a: 0.7, pulse: 0 });
        res.glows.push({ x: (cx - u(1)) * cell, y: H - m * cell, w: cell, h: u(11) * cell, c: 'jpm', a: 0.8, pulse: 0 });
        res.glows.push({ x: (cx - u(13)) * cell, y: H - (m + u(4)) * cell, w: u(24) * cell, h: (m - base + u(4)) * cell, c: 'jpm', a: 0.04, pulse: 1, ph: 0, sp: 0.4 });
      }
      res.beacons.push({ x: (cx - u(1)) * cell, y: H - (m + 1) * cell, ph: 1.7 });
    };

    var tsq = function (f) {
      var cx = at(f), w = u(20), h = u(58), left = cx - Math.floor(w / 2);
      box(cx, 0, w, h, { seed: 51, win: 0.08 });
      box(cx, h, u(12), u(6), { seed: 52 });
      res.glows.push({ x: (left - u(4)) * cell, y: H - (h + u(6)) * cell, w: (w + u(8)) * cell, h: (h + u(6)) * cell, c: 'warm', a: 0.06, pulse: 1, ph: 1, sp: 0.7 });
      var boards = [[0, 4, 1, 8], [0, 14, 0.6, 10], [0.6, 14, 0.4, 10], [0.06, 26, 0.88, 12], [0, 40, 1, 7], [0.1, 49, 0.8, 6]];
      for (var i = 0; i < boards.length; i++) {
        var b = boards[i], bx = Math.round(b[0] * w), bwid = Math.max(1, Math.round(b[2] * w));
        res.glows.push({ x: (left + bx) * cell, y: H - (u(b[1]) + u(b[3])) * cell, w: bwid * cell - inset, h: u(b[3]) * cell - inset, c: 'board', i: i, a: 0.62, pulse: 1, ph: i * 1.7, sp: 0.6 + i * 0.13 });
      }
    };

    var vand = function (f) {
      var cx = at(f), r = 0;
      var tiers = [[22, 34], [18, 28], [15, 24], [11, 18]];
      for (var i = 0; i < tiers.length; i++) r = box(cx + Math.round(i * 0.6), r, u(tiers[i][0]), u(tiers[i][1]), { seed: 61 + i, piers: true });
      var ch = u(18), w0 = u(10);
      for (var j = 0; j < ch; j++) {
        var w = Math.max(1, Math.round(w0 * (1 - j / ch))), left = cx + 2 - Math.floor(w / 2);
        for (var k = 0; k < w; k++) fill(left + k, r + j, k < w / 2 ? '#4A5059' : '#383D44');
        res.glows.push({ x: left * cell, y: H - (r + j + 1) * cell, w: w * cell, h: cell, c: 'vand', a: 0.55 + 0.4 * (j / ch), pulse: 0 });
      }
      r += ch;
      var sp = box(cx + 2, r, 1, u(14), { win: 0, noEdge: true, l: '#A2A8AE' });
      res.glows.push({ x: (cx + 2) * cell, y: H - sp * cell, w: cell, h: u(14) * cell, c: 'vand', a: 0.5, pulse: 0 });
      res.beacons.push({ x: (cx + 2) * cell, y: H - (sp + 1) * cell, ph: 2.9 });
    };


    var sfTower = function (f) {
      var cx = at(f), h = u(150), w0 = u(17), r0 = 0;
      for (var i = 0; i < h; i++) {
        var p = i / h, w = Math.round(w0 * (1 - p * 0.18));
        var top = h - i;
        if (top < u(16)) w = Math.max(2, Math.round(w * Math.sqrt(Math.max(0, 1 - Math.pow(1 - top / u(16), 2)))));
        var left = cx - Math.floor(w / 2);
        for (var k = 0; k < w; k++) {
          fill(left + k, i, k === 0 ? '#5E6670' : (k < w / 2 ? (k % 2 ? '#4C545D' : '#454C54') : (k % 2 ? '#353A41' : '#31363D')));
          if (top > u(18) && i % 2 === 1 && k > 0 && k < w - 1 && k % 2 === 1) lit(left + k, i, 0.2 * lightK, 71);
        }
        if (top <= u(16) && top > 1) res.glows.push({ x: left * cell, y: H - (i + 1) * cell, w: w * cell, h: cell, c: 'sfCrown', a: 0.35 + 0.5 * (1 - top / u(16)), pulse: 1, ph: i * 0.2, sp: 0.6 });
      }
      res.beacons.push({ x: cx * cell, y: H - (h + 1) * cell, ph: 0.4 });
    };
    var transam = function (f) {
      var cx = at(f), h = u(118), w0 = u(19);
      for (var i = 0; i < h; i++) {
        var p = i / h, w = Math.max(1, Math.round(w0 * (1 - p)));
        var left = cx - Math.floor(w / 2);
        for (var k = 0; k < w; k++) {
          fill(left + k, i, k < w / 2 ? '#5A6168' : '#3F454C');
          if (i % 2 === 0 && k % 2 === 1 && k > 0 && k < w - 1 && p < 0.8) lit(left + k, i, 0.22 * lightK, 72);
        }
        if (p > 0.55 && p < 0.72) {
          fill(left - 1, i, '#4A5057'); fill(left - 2, i, '#4A5057');
          fill(left + w, i, '#343A40'); fill(left + w + 1, i, '#343A40');
        }
      }
      var sp = box(cx, h, 1, u(16), { win: 0, noEdge: true, l: '#A2A8AE' });
      res.glows.push({ x: cx * cell, y: H - sp * cell, w: cell, h: u(16) * cell, c: 'warm', a: 0.7, pulse: 0 });
      res.beacons.push({ x: cx * cell, y: H - (sp + 1) * cell, ph: 1.3 });
    };
    var ca555 = function (f) {
      var cx = at(f);
      box(cx, 0, u(20), u(102), { seed: 73, piers: true, l: '#2F3339', r: '#25292E', pl: '#3A3F46', pr: '#2D3136', win: 0.12 });
    };
    var bayBridge = function (f0, f1) {
      var x0 = at(f0), x1 = at(f1), deckY = u(7), towerH = u(46);
      var t1 = Math.round(x0 + (x1 - x0) * 0.3), t2 = Math.round(x0 + (x1 - x0) * 0.72);
      for (var x = x0; x <= x1; x++) { fill(x, deckY, '#2A2F36'); fill(x, deckY - 1, '#1F2329'); }
      for (var x2 = x0; x2 <= x1; x2 += Math.max(3, u(8))) for (var y2 = 0; y2 < deckY - 1; y2++) fill(x2, y2, '#22262C');
      [t1, t2].forEach(function (tx) {
        for (var y = deckY; y < deckY + towerH; y++) { fill(tx - 1, y, '#3A4048'); fill(tx + 1, y, '#3A4048'); if ((y - deckY) % 9 === 0) fill(tx, y, '#3A4048'); }
        res.beacons.push({ x: tx * cell, y: H - (deckY + towerH + 1) * cell, ph: tx * 0.1 });
      });
      var cable = function (a, b, sag, anchorA, anchorB) {
        for (var x = a; x <= b; x++) {
          var q = (x - a) / Math.max(1, b - a);
          var y = Math.round(anchorA + (anchorB - anchorA) * q - sag * 4 * q * (1 - q));
          fill(x, y, '#4A515A');
          if (x % 3 === 0) res.glows.push({ x: x * cell, y: H - (y + 1) * cell, w: cell, h: cell, c: 'bridge', a: 0.9, pulse: 1, ph: x * 0.37, sp: 1.6 });
          if (x % 4 === 0) for (var yy = deckY + 1; yy < y; yy += 1) if ((yy + x) % 2 === 0) fill(x, yy, 'rgba(74,81,90,0.5)');
        }
      };
      var top = deckY + towerH - 1;
      cable(x0, t1, 6, deckY + 1, top);
      cable(t1, t2, towerH * 0.42, top, top);
      cable(t2, x1, 6, top, deckY + 1);
      for (var x3 = x0; x3 <= x1; x3 += 2) res.glows.push({ x: x3 * cell, y: H - (deckY + 1) * cell, w: cell, h: cell, c: 'warm', a: 0.55, pulse: 0 });
    };
    var L0 = cfg.lmLayout || { wtc: 0.12, p432: 0.33, chrysler: 0.47, esb: 0.63, jpm: 0.79, tsq: 0.93 };
    if (L0.wtc != null) wtc(L0.wtc);
    if (L0.p432 != null) p432(L0.p432);
    if (L0.esb != null) esb(L0.esb);
    if (L0.vand != null) vand(L0.vand);
    if (L0.chrysler != null) chrysler(L0.chrysler);
    if (L0.jpm != null) jpm(L0.jpm);
    if (L0.tsq != null) tsq(L0.tsq);
    if (L0.ca555 != null) ca555(L0.ca555);
    if (L0.transam != null) transam(L0.transam);
    if (L0.sfTower != null) sfTower(L0.sfTower);
    if (L0.bayBridge0 != null) bayBridge(L0.bayBridge0, L0.bayBridge1);
    if (cfg.lmTint) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = cfg.lmTint; g.fillRect(0, 0, cv.width, H); g.globalCompositeOperation = 'source-over'; }
    for (var li = 0; li < lits.length; li++) { g.fillStyle = lits[li][2]; g.fillRect(lits[li][0], lits[li][1], cell - inset, cell - inset); }
    return res;
  }
  _run() {
    var self = this;
    var bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var last = 0, t0 = performance.now(), city = null, cityD = null;
    var frame = function (now) {
      if (!self._alive) return;
      if (!reduce) self._raf = requestAnimationFrame(frame);
      if (!reduce && now - last < 40) return;
      last = now;
      var cv = self._cv; if (!cv) return;
      var w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      var cfg = self._cfg();
      var cell = Math.max(2, Math.round(cfg.cell));
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      var Hc = cfg.water ? Math.floor(h * (1 - cfg.water) / cell) * cell : h;
      var key = [w, h, Hc, cell, cfg.lights, cfg.height, cfg.bodies.join(), JSON.stringify(cfg.lmLayout || 0)].join('|');
      var dn = !!cfg.skyDay;
      if (dn) {
        var tgt = cfg.night ? 1 : 0;
        if (self._n == null) self._n = tgt;
        self._n += (tgt - self._n) * 0.07; if (Math.abs(tgt - self._n) < 0.003) self._n = tgt;
      }
      var n = dn ? self._n : 1;
      if (!city || city.key !== key) {
        city = self._build(w, Hc, cell, cfg); city.key = key;
        cityD = dn ? self._build(w, Hc, cell, Object.assign({}, cfg, { _day: true, bodies: cfg.dayBodies, lmTint: cfg.lmTintDay })) : null;
      }
      var skyP = cfg.sky;
      if (dn) { skyP = []; for (var sk0 = 0; sk0 < cfg.sky.length; sk0++) skyP.push(self._mix(cfg.skyDay[sk0], cfg.sky[sk0], n)); }
      var ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = false;
      var t = ((now - t0) / 1000) * cfg.speed;
      self._t = t;
      self._smx += (self._mx - self._smx) * 0.06;
      var inset = cell > 3 ? 1 : 0;

      if (cfg.skyDither) {
        var sc = cell * 2, sn = skyP.length - 1, scols = Math.ceil(w / sc), srows = Math.ceil(Hc / sc);
        for (var sj = 0; sj < srows; sj++) {
          var sv = Math.min(0.999, (sj * sc) / Hc) * sn, sidx = Math.floor(sv), sfr = sv - sidx;
          for (var sx = 0; sx < scols; sx++) {
            var sb = (bayer[(sj & 3) * 4 + (sx & 3)] + 0.5) / 16;
            ctx.fillStyle = skyP[Math.min(sn, sfr > sb ? sidx + 1 : sidx)];
            ctx.fillRect(sx * sc, sj * sc, sc, sc);
          }
        }
        if (Hc < h) { ctx.fillStyle = skyP[sn]; ctx.fillRect(0, Hc, w, h - Hc); }
      } else {
        var g = ctx.createLinearGradient(0, 0, 0, h);
        for (var si = 0; si < skyP.length; si++) g.addColorStop(si / (skyP.length - 1), skyP[si]);
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }

      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.globalAlpha = n;
      for (var st = 0; st < (cfg.stars == null ? 110 : cfg.stars); st++) {
        if (self._hash(st, Math.floor(t * 0.5 + st)) < 0.12) continue;
        ctx.fillRect(Math.floor(self._hash(st, 3) * w / cell) * cell, Math.floor(self._hash(st, 4) * h * 0.5 / cell) * cell, 1, 1);
      }

      ctx.globalAlpha = 1;
      if (cfg.moon) {
        var mr = Math.round(30 / cell) + 2, mcx = Math.floor(w * cfg.moon[0] / cell), mcy = Math.floor(h * cfg.moon[1] / cell);
        for (var my = -mr; my <= mr; my++) for (var mx = -mr; mx <= mr; mx++) {
          var d = Math.sqrt(mx * mx + my * my) / mr; if (d > 1) continue;
          var bd0 = (bayer[((my + 64) & 3) * 4 + ((mx + 64) & 3)] + 0.5) / 16;
          if (d < 0.82 || bd0 > (d - 0.82) * 5.5) {
            ctx.fillStyle = self._noise(mx * 0.45 + 3, my * 0.45) > 0.62 ? 'rgba(178,176,168,0.5)' : 'rgba(222,220,212,0.55)';
            ctx.fillRect((mcx + mx) * cell, (mcy + my) * cell, cell, cell);
          }
        }
      }

      var hc = cell * 2, hcols = Math.ceil(w / hc), hrows = Math.ceil(Hc * 0.9 / hc);
      for (var hj = 0; hj < hrows; hj++) {
        var vy = hj / hrows;
        for (var hi = 0; hi < hcols; hi++) {
          var hn = self._fbm(hi * hc / 380 + t * 0.022, hj * hc / 240);
          var hz = (hn - 0.6 + vy * cfg.haze) * 2.2;
          var bd = (bayer[(hj & 3) * 4 + (hi & 3)] + 0.5) / 16;
          if (hz > bd) { ctx.fillStyle = 'rgba(' + (cfg.hazeRGB || '160,166,174') + ',' + (hz > 0.9 ? 0.15 : 0.08) + ')'; ctx.fillRect(hi * hc, hj * hc, hc - 1, hc - 1); }
        }
      }

      var oneShot = self._planeStart != null && t - self._planeStart < 34;
      if (cfg.plane || oneShot) {
        var pPer = 34, pt = oneShot ? (t - self._planeStart) / pPer : (t % pPer) / pPer;
        var shape = ['#...............', '##..............', '###.............', '################', '.###############', '.......####.....', '........##......'];
        var pw = shape[0].length * cell;
        var pxp = Math.floor((-pw - 200 + pt * (w + pw + 400)) / cell) * cell;
        var pyp = Math.floor((Hc * (0.34 - pt * 0.2)) / cell) * cell;
        for (var tr = 1; tr < 90; tr++) {
          var ta = 0.16 * (1 - tr / 90);
          if (ta <= 0 || self._hash(tr, Math.floor(t * 3)) > 0.85) continue;
          ctx.fillStyle = 'rgba(200,214,235,' + ta + ')';
          ctx.fillRect(pxp - tr * cell, pyp + 3 * cell + Math.round(tr * 0.07) * cell, cell, cell);
        }
        for (var sr = 0; sr < shape.length; sr++) for (var sc2 = 0; sc2 < shape[sr].length; sc2++) {
          if (shape[sr][sc2] !== '#') continue;
          ctx.fillStyle = sr === 3 && sc2 % 2 === 0 && sc2 > 3 && sc2 < 14 ? 'rgba(236,222,180,0.7)' : '#1B2335';
          ctx.fillRect(pxp + sc2 * cell, pyp + sr * cell, cell, cell);
        }
        if (Math.floor(t * 2) % 2 === 0) { ctx.fillStyle = '#E8473B'; ctx.fillRect(pxp + 9 * cell, pyp + 5 * cell, cell, cell); }
        if ((t * 1.3) % 1 < 0.15) { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(pxp, pyp, cell, cell); }
        ctx.fillStyle = 'rgba(255,248,220,0.9)'; ctx.fillRect(pxp + 15 * cell, pyp + 4 * cell, cell, cell);
      }

      var beaconOn = cfg.accentOn ? cfg.accent : '#A6463A';
      for (var L = 0; L < city.layers.length; L++) {
        var ly = city.layers[L];
        var ox = -city.pad * cell - Math.round(self._smx * ly.par) * cell;
        if (cfg.landmarks && L === 1) { self._lmOx = ox; self._hits = city.hits; }
        if (cityD && n < 1) {
          ctx.drawImage(cityD.layers[L].cv, ox, 0);
          if (n > 0) { ctx.globalAlpha = n; ctx.drawImage(ly.cv, ox, 0); ctx.globalAlpha = 1; }
        } else ctx.drawImage(ly.cv, ox, 0);
        for (var fi = 0; fi < city.flick.length; fi++) {
          var f = city.flick[fi]; if (f.L !== L) continue;
          if (self._hash(Math.floor(f.ph * 7), Math.floor(t * 0.3 + f.ph)) > 0.5) {
            ctx.fillStyle = 'rgba(224,206,158,' + (f.a * n) + ')';
            ctx.fillRect(f.x + ox, f.y, cell - inset, cell - inset);
          }
        }
        for (var bi = 0; bi < city.beacons.length; bi++) {
          var b = city.beacons[bi]; if (b.L !== L) continue;
          if (n > 0.15 && ((t * 0.9 + b.ph) % 1.8) < 0.55) { ctx.fillStyle = beaconOn; ctx.fillRect(b.x + ox, b.y, cell, cell); }
        }
        var gl = city.glows || [];
        for (var gi = 0; gi < gl.length; gi++) {
          var G = gl[gi]; if (G.L !== L) continue;
          var col;
          if (G.c === 'esb') col = (cfg.esbTiers && G.tier != null) ? cfg.esbTiers[G.tier] : (cfg.esbTiers ? cfg.esbTiers[0] : (cfg.esb || '#F3E3B5'));
          else if (G.c === 'esbMast') col = cfg.esbMast || cfg.esb || '#F3E3B5';
          else if (G.c === 'vand') col = cfg.vand || '#F08A3C';
          else if (G.c === 'jpm') col = cfg.jpm || '#D8E6F7';
          else if (G.c === 'sfCrown') col = '#EAF2FF';
          else if (G.c === 'bridge') col = '#F2F6FF';
          else if (G.c === 'crown') col = '#F4E7C2';
          else if (G.c === 'spire') col = '#E8ECF0';
          else if (G.c === 'warm') col = '#E9D9A8';
          else {
            var pal = cfg.accentOn ? ['#2F6DB5', '#D24B3E', '#E8B53A', '#E9E9E9', '#3FA36B', '#B33FA0', '#FF6319'] : ['#E4E4E4', '#9A9A9A', '#C8C8C8', '#777777', '#D8D8D8', '#B0B0B0'];
            col = pal[(G.i + Math.floor(t * 0.12 + G.ph)) % pal.length];
          }
          ctx.globalAlpha = G.a * (G.pulse ? 0.72 + 0.28 * Math.sin(t * (G.sp || 1) + (G.ph || 0)) : 1) * (dn ? (G.c === 'board' ? 0.35 + 0.65 * n : n) : 1);
          ctx.fillStyle = col; ctx.fillRect(G.x + ox, G.y, G.w, G.h);
          ctx.globalAlpha = 1;
        }
        if (L < city.layers.length - 1) {
          var fg = ctx.createLinearGradient(0, Hc * 0.45, 0, Hc);
          fg.addColorStop(0, 'rgba(20,22,25,0)'); fg.addColorStop(1, dn ? self._mix(cfg.fogDay, cfg.fog, n) : cfg.fog);
          ctx.fillStyle = fg; ctx.fillRect(0, Hc * 0.45, w, Hc * 0.55);
        }
      }

      if (cfg.fogBank) {
        var fc = cell, fy0 = Hc * cfg.fogBank[0], fy1 = Hc * cfg.fogBank[1];
        for (var fj = Math.floor(fy0 / fc); fj * fc < fy1; fj++) {
          var fv = (fj * fc - fy0) / Math.max(1, fy1 - fy0), fb = 1 - Math.abs(fv - 0.5) * 2;
          for (var fi = 0; fi * fc < w; fi++) {
            var fnz = self._fbm(fi * fc / 260 - t * 0.05, fj * fc / 90 + 11);
            var fd = (fnz - 0.5) * 2.2 * fb;
            var fbb = (bayer[(fj & 3) * 4 + (fi & 3)] + 0.5) / 16;
            if (fd > fbb) { ctx.fillStyle = 'rgba(' + (n > 0.5 ? '150,165,190' : '236,240,246') + ',' + (0.16 + 0.24 * Math.min(1, fd)) + ')'; ctx.fillRect(fi * fc, fj * fc, fc, fc); }
          }
        }
      }

      if (cfg.weather === 'rain' || cfg.weather === 'snow') {
        var snow = cfg.weather === 'snow', count = snow ? 140 : 220;
        ctx.fillStyle = snow ? 'rgba(245,248,255,0.85)' : (n > 0.5 ? 'rgba(170,190,220,0.45)' : 'rgba(90,110,140,0.4)');
        for (var pi = 0; pi < count; pi++) {
          var spd = snow ? 18 + self._hash(pi, 7) * 22 : 260 + self._hash(pi, 7) * 160;
          var px0 = self._hash(pi, 3) * (w + 200) - 100, py0 = self._hash(pi, 5) * h;
          var yy2 = (py0 + t * spd) % (h + 40) - 20;
          var xx2 = snow ? px0 + Math.sin(t * 0.8 + pi) * 14 : px0 - (yy2 * 0.18);
          var qx = Math.floor(xx2 / cell) * cell, qy = Math.floor(yy2 / cell) * cell;
          if (snow) ctx.fillRect(qx, qy, cell, cell);
          else { ctx.fillRect(qx, qy, Math.max(1, cell / 2), cell * 2); }
        }
      }

      if (cfg.water) {
        var wy = Hc, wh = h - Hc;
        ctx.fillStyle = '#04070D'; ctx.fillRect(0, wy - cell * 2, w, cell * 2);
        ctx.globalAlpha = dn ? 0.25 + 0.75 * n : 1;
        for (var sxp = 0; sxp < w; sxp += cell * 3) {
          if (self._hash(sxp, 7) > 0.45) { ctx.fillStyle = self._hash(sxp, 8) > 0.3 ? 'rgba(242,214,156,0.85)' : 'rgba(210,225,245,0.7)'; ctx.fillRect(sxp, wy - cell, cell - inset, cell - inset); }
        }
        for (var cq = 0; cq < 18; cq++) {
          var dir = cq % 2 ? 1 : -1, spd = 50 + self._hash(cq, 1) * 70;
          var xx = (((self._hash(cq, 2) * w + dir * t * spd) % w) + w) % w;
          ctx.fillStyle = dir > 0 ? 'rgba(255,240,205,0.95)' : 'rgba(235,72,58,0.9)';
          ctx.fillRect(Math.floor(xx / cell) * cell, wy - cell * 2, cell, cell);
        }
        ctx.globalAlpha = 1;
        for (var rj = 0; rj * cell < wh; rj++) {
          var sy = wy - cell * 2 - Math.floor(rj * 1.5 + 1) * cell;
          if (sy < 0) break;
          var off = Math.round(Math.sin(t * 1.4 + rj * 0.9) * (1 + rj * 0.06)) * cell;
          ctx.drawImage(cv, 0, Math.round(sy * dpr), cv.width, Math.round(cell * dpr), off, wy + rj * cell, w, cell);
        }
        var wg = ctx.createLinearGradient(0, wy, 0, h);
        var wT = cfg.waterTop || 'rgba(8,16,34,0.4)', wB = cfg.waterBottom || 'rgba(4,8,18,0.85)';
        if (dn) { wT = self._mix(cfg.waterTopDay, wT, n); wB = self._mix(cfg.waterBottomDay, wB, n); }
        wg.addColorStop(0, wT); wg.addColorStop(1, wB);
        ctx.fillStyle = wg; ctx.fillRect(0, wy, w, wh);
        for (var rr2 = 0; rr2 * cell < wh; rr2++) for (var ri = 0; ri < w / cell; ri += 3) {
          if (self._hash(ri, rr2 * 31 + Math.floor(t * 2.2)) > 0.965) { ctx.fillStyle = 'rgba(150,185,230,0.14)'; ctx.fillRect(ri * cell, wy + rr2 * cell, cell * 3, cell); }
        }
        if (cfg.railing) {
          var ry = Math.floor((wy + wh * 0.42) / cell) * cell;
          ctx.fillStyle = 'rgba(6,9,14,0.5)';
          for (var mj = ry + cell * 2; mj < h; mj += cell) for (var mi = 0; mi * cell < w; mi++) {
            var rjj = (mj - ry) / cell;
            if (((mi + rjj) % 4 === 0) || (((mi - rjj) % 4 + 4) % 4 === 0)) ctx.fillRect(mi * cell, mj, cell, cell);
          }
          ctx.fillStyle = '#06080C';
          ctx.fillRect(0, ry, w, cell * 2);
          ctx.fillRect(0, h - cell * 2, w, cell * 2);
          for (var pp = cell * 6; pp < w; pp += cell * 44) ctx.fillRect(pp, ry, cell * 2, h - ry);
          ctx.fillStyle = 'rgba(120,140,170,0.25)'; ctx.fillRect(0, ry, w, 1);
        }
      }

      if (cfg.train) {
        var ty = Math.floor(h * (1 - cfg.train) / cell) * cell;
        ctx.fillStyle = '#07080A';
        ctx.fillRect(0, ty, w, cell * 2);
        for (var px = 0; px < w; px += cell * 16) ctx.fillRect(px, ty + cell * 2, cell * 2, h - ty);
        var carW = 24 * cell, gap = cell, cars = 5, trainW = cars * (carW + gap);
        var span = w + trainW + 600;
        var tx = Math.floor((((t * 150) % span) - trainW) / cell) * cell;
        var carH = 5 * cell, cy = ty - carH;
        for (var c = 0; c < cars; c++) {
          var cx = tx + c * (carW + gap);
          if (cx > w || cx + carW < 0) continue;
          ctx.fillStyle = '#2A2E33'; ctx.fillRect(cx, cy, carW, carH);
          ctx.fillStyle = cfg.accentOn ? cfg.accent : '#5E646B'; ctx.fillRect(cx, cy + carH - cell, carW, cell);
          for (var wx = 2; wx < 24 - 1; wx += 3) {
            ctx.fillStyle = self._hash(c * 31 + wx, 5) > 0.15 ? 'rgba(236,222,180,0.85)' : 'rgba(120,124,130,0.6)';
            ctx.fillRect(cx + wx * cell, cy + cell, cell * 2 - inset, cell * 2 - inset);
          }
        }
        var head = tx + trainW - gap;
        if (head > 0 && head < w + 60) {
          ctx.fillStyle = 'rgba(240,232,200,0.9)'; ctx.fillRect(head, cy + cell * 3, cell, cell);
          ctx.fillStyle = 'rgba(240,232,200,0.12)'; ctx.fillRect(head + cell, cy + cell * 2, cell * 10, cell * 3);
        }
      }
    };
    this._raf = requestAnimationFrame(frame);
  }
}
