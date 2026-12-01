/* sky.js — a pixelated, slowly moving Van Gogh night sky.
   Painted once into a low-res buffer (deterministic, seeded) so the pixels
   stay chunky, then a few stars twinkle and warm currents drift.
   Landscape and portrait get their own composition.
   Respects prefers-reduced-motion: one static frame, no loop. */
(function () {
  let W = 480, H = 300, U = 1, BLOCK = 0;

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // ---- palette ------------------------------------------------------------
  const BANDS = [
    { y: 0.00, c: [7, 11, 34] },
    { y: 0.14, c: [13, 26, 70] },
    { y: 0.30, c: [20, 46, 112] },
    { y: 0.46, c: [26, 68, 146] },
    { y: 0.58, c: [34, 96, 178] },
    { y: 0.66, c: [56, 128, 196] },
    { y: 0.72, c: [92, 148, 186] },
    { y: 0.80, c: [36, 58, 104] },
    { y: 1.00, c: [11, 17, 36] }
  ];
  const LIGHTS = [[92, 168, 226], [136, 200, 240], [176, 226, 248], [64, 132, 200], [44, 108, 172]];
  const WARMS = [[252, 200, 66], [250, 178, 44], [255, 238, 168], [244, 158, 32]];

  function bandColor(t) {
    for (let i = 0; i < BANDS.length - 1; i++) {
      const a = BANDS[i], b = BANDS[i + 1];
      if (t >= a.y && t <= b.y) {
        const k = (t - a.y) / Math.max(1e-6, b.y - a.y);
        return [a.c[0] + (b.c[0] - a.c[0]) * k, a.c[1] + (b.c[1] - a.c[1]) * k, a.c[2] + (b.c[2] - a.c[2]) * k];
      }
    }
    return BANDS[BANDS.length - 1].c;
  }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function rgb(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')'; }

  // ---- flow field ---------------------------------------------------------
  let SWIRLS = [];
  function buildSwirls(portrait) {
    SWIRLS = portrait
      ? [
        { x: .48 * W, y: .15 * H, r: .26 * W, s: 2.1 },
        { x: .78 * W, y: .06 * H, r: .17 * W, s: 2.5 },
        { x: .20 * W, y: .36 * H, r: .19 * W, s: -1.6 },
        { x: .70 * W, y: .44 * H, r: .17 * W, s: 1.8 }
      ]
      : [
        { x: .55 * W, y: .30 * H, r: .16 * H, s: 2.2 },
        { x: .81 * W, y: .16 * H, r: .10 * H, s: 2.6 },
        { x: .24 * W, y: .56 * H, r: .12 * H, s: -1.7 }
      ];
  }

  function dirAt(x, y) {
    const w = Math.sin(x * 0.013 + y * 0.008) * 1.95 + Math.sin(x * 0.031 - y * 0.012) * 0.7;
    let vx = Math.cos(w);
    let vy = Math.sin(w) * 0.5;
    vy += Math.cos(y * 0.021 - x * 0.007) * 0.5;
    for (let i = 0; i < SWIRLS.length; i++) {
      const s = SWIRLS[i];
      const dx = x - s.x, dy = y - s.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const w = s.s * Math.exp(-(d * d) / (2 * s.r * s.r));
      vx += -dy / d * w;
      vy += dx / d * w;
    }
    const m = Math.hypot(vx, vy) || 1;
    return [vx / m, vy / m];
  }

  // ---- the static painting ------------------------------------------------
  function paint(base, rnd, portrait) {
    const g = base.getContext('2d');
    g.clearRect(0, 0, W, H);

    // 1. banded ground, one row at a time (the grain pass breaks it up)
    for (let y = 0; y < H; y++) {
      const c = bandColor(y / H);
      const j = (rnd() - 0.5) * 10;
      g.fillStyle = rgb([c[0] + j, c[1] + j, c[2] + j], 1);
      g.fillRect(0, y, W, 1);
    }

    // 2. brush strokes following the field — the body of the sky
    const strokeCount = Math.round((portrait ? 4800 : 6400) * (W * H) / (400 * 250));
    for (let i = 0; i < strokeCount; i++) {
      let x = rnd() * W, y = rnd() * H * 0.985;
      if (y > H * 0.80 && rnd() < 0.7) continue;         // village gets its own treatment
      const steps = 2 + ((rnd() * 5) | 0);
      const pts = [[x, y]];
      for (let s = 0; s < steps; s++) {
        const d = dirAt(x, y);
        x += d[0] * 2.6; y += d[1] * 2.6;
        pts.push([x, y]);
      }
      const c = bandColor(y / H);
      const r = rnd();
      let col;
      if (r < 0.34) col = mix(c, LIGHTS[(rnd() * LIGHTS.length) | 0], 0.22 + rnd() * 0.5);
      else if (r < 0.93) col = mix(c, [255, 255, 255], -0.22 + rnd() * 0.3);
      else col = mix(WARMS[(rnd() * WARMS.length) | 0], c, 0.2 + rnd() * 0.35);
      g.strokeStyle = rgb(col, 0.44 + rnd() * 0.46);
      g.lineWidth = rnd() < 0.2 ? 2 : 1;
      g.beginPath();
      g.moveTo(pts[0][0] | 0, pts[0][1] | 0);
      for (let k = 1; k < pts.length; k++) g.lineTo(Math.round(pts[k][0]), Math.round(pts[k][1]));
      g.stroke();
    }

    // 3. curls: uneven arcs sweeping around each vortex, never full rings
    for (let i = 0; i < SWIRLS.length; i++) {
      const s = SWIRLS[i];
      const sq = 0.62 + rnd() * 0.5;                    // each vortex is squashed differently
      for (let j = 0; j < 64; j++) {
        const rad = s.r * (0.45 + Math.pow(rnd(), 0.5) * 1.9);
        const a0 = rnd() * Math.PI * 2;
        const span = (0.18 + rnd() * 0.7) * (s.s > 0 ? 1 : -1);
        const steps = 4 + ((rnd() * 9) | 0);
        g.strokeStyle = rgb(mix(LIGHTS[(rnd() * LIGHTS.length) | 0], bandColor(s.y / H), 0.15 + rnd() * 0.55), 0.10 + rnd() * 0.2);
        g.lineWidth = 1;
        g.beginPath();
        for (let k = 0; k <= steps; k++) {
          const a = a0 + span * (k / steps);
          const rr = rad * (1 + (rnd() - 0.5) * 0.2);
          const x = s.x + Math.cos(a) * rr, y = s.y + Math.sin(a) * rr * sq;
          k ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.stroke();
      }
    }

    // 4. hills, textured
    const hillTop = portrait ? 0.795 : 0.775;
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass ? 'rgb(14,21,38)' : 'rgb(21,32,54)';
      g.beginPath();
      g.moveTo(0, H);
      for (let x = 0; x <= W; x += 3) {
        const y = H * (hillTop - pass * 0.035) + Math.sin(x * 0.023 + pass * 2.1) * H * 0.022 + Math.sin(x * 0.008 + 1) * H * 0.016;
        g.lineTo(x, y);
      }
      g.lineTo(W, H); g.closePath(); g.fill();
    }
    for (let i = 0; i < 700; i++) {           // hill texture
      const y = H * (hillTop + rnd() * (1 - hillTop));
      const x = rnd() * W;
      g.fillStyle = rgb(mix([18, 28, 48], rnd() < 0.3 ? WARMS[1] : LIGHTS[0], rnd() * 0.5), 0.1 + rnd() * 0.28);
      g.fillRect(x | 0, y | 0, 1 + ((rnd() * 3) | 0), 1);
    }

    // 5. village: houses, roofs, lit windows, one church
    const groundY = H * (hillTop + 0.02);
    const clusterX = W * 0.5;
    for (let i = 0; i < 88; i++) {
      const hw = (5 + rnd() * 15) * U, hh = (4 + rnd() * 10) * U;
      // cluster the houses, then let a few outliers spread
      const spread = rnd() < 0.72
        ? (rnd() + rnd() + rnd() - 1.5) * W * 0.30
        : (rnd() - 0.5) * W * 0.95;
      const hx = Math.min(W - hw - 4, Math.max(4, clusterX + spread - hw / 2));
      const hy = groundY + rnd() * (H - groundY - hh - 2);
      g.fillStyle = 'rgb(' + (9 + rnd() * 7 | 0) + ',14,25)';
      g.fillRect(hx, hy, hw, hh);
      const roofH = (3 + rnd() * 5) * U;
      g.beginPath();
      g.moveTo(hx - 2, hy); g.lineTo(hx + hw / 2, hy - roofH); g.lineTo(hx + hw + 2, hy);
      g.closePath(); g.fillStyle = 'rgb(7,11,20)'; g.fill();
      // moonlit roof edge so the silhouettes separate from the hill
      g.strokeStyle = rgb(mix([120, 150, 175], WARMS[1], rnd() * 0.45), 0.18 + rnd() * 0.22);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(hx - 1, hy); g.lineTo(hx + hw / 2, hy - roofH); g.lineTo(hx + hw + 1, hy);
      g.stroke();
      if (rnd() < 0.75) {
        const wx = hx + 1 + rnd() * Math.max(1, hw - 3), wy = hy + 1 + rnd() * Math.max(1, hh - 3);
        g.fillStyle = rgb(WARMS[(rnd() * 3) | 0], 0.92);
        g.fillRect(wx | 0, wy | 0, 2, 2);
      }
    }
    // cypress-ish trees among the houses and one line of warm road
    for (let i = 0; i < 16; i++) {
      const tx = rnd() * W, ty = groundY + 2 + rnd() * (H - groundY - 8);
      const th = (5 + rnd() * 9) * U;
      g.fillStyle = 'rgb(8,13,17)';
      g.beginPath();
      g.moveTo(tx, ty - th); g.lineTo(tx + (2 + rnd() * 2) * U, ty); g.lineTo(tx - (2 + rnd() * 2) * U, ty);
      g.closePath(); g.fill();
    }
    for (let i = 0; i < 40; i++) {
      const rx = rnd() * W, ry = groundY + rnd() * (H - groundY);
      g.fillStyle = rgb(mix(WARMS[1], [20, 30, 50], 0.35 + rnd() * 0.5), 0.18 + rnd() * 0.3);
      g.fillRect(rx | 0, ry | 0, 1 + ((rnd() * 4) | 0), 1);
    }

    // church, off-centre so it does not sit like a bullseye
    const cx = W * (portrait ? 0.62 : 0.47), cy = H * (hillTop + 0.055);
    g.fillStyle = 'rgb(9,13,24)';
    g.fillRect(cx - 8 * U, cy - 9 * U, 16 * U, 15 * U);
    g.beginPath();
    g.moveTo(cx - 11 * U, cy - 9 * U); g.lineTo(cx, cy - 27 * U); g.lineTo(cx + 11 * U, cy - 9 * U);
    g.closePath(); g.fill();
    g.fillRect(cx - 0.8, cy - 40 * U, 1.6, 14 * U);
    g.fillRect(cx - 2.6, cy - 37 * U, 5.5, 1.4);
    g.fillStyle = rgb(WARMS[1], 0.8);
    g.fillRect(cx - 2 * U, cy - 6 * U, 2 * U, 3 * U);

    // 6. cypress: two ragged flames, textured inside, cool rim on the sky side
    function flame(cx, top, bot, half, lean) {
      const outline = [];
      const n = 54;
      const lobeL = (t) => 1 + 0.5 * Math.sin(t * 7.9 + 0.4) + 0.26 * Math.sin(t * 17.3 + 2.2) + 0.14 * Math.sin(t * 29.1);
      const lobeR = (t) => 1 + 0.44 * Math.sin(t * 6.2 + 2.9) + 0.22 * Math.sin(t * 14.8) + 0.1 * Math.sin(t * 33.4);
      for (let i = 0; i <= n; i++) {                   // up the left edge
        const t = i / n;
        const y = bot - t * (bot - top);
        const w = Math.pow(1 - t, 0.9) * half * lobeL(t) + 2;
        outline.push([cx - w + lean * t * t + 4 * Math.sin(t * 4.7), y]);
      }
      for (let i = n; i >= 0; i--) {                   // down the right edge
        const t = i / n;
        const y = bot - t * (bot - top);
        const w = Math.pow(1 - t, 0.9) * half * lobeR(t) + 2;
        outline.push([cx + w + lean * t * t + 5 * Math.sin(t * 3.9 + 1.2), y]);
      }
      g.save();
      g.beginPath();
      outline.forEach((pt, k) => k ? g.lineTo(pt[0], pt[1]) : g.moveTo(pt[0], pt[1]));
      g.closePath();
      g.fillStyle = 'rgb(8,12,15)';
      g.fill();
      g.clip();
      for (let i = 0; i < 1300; i++) {
        const t = rnd();
        const y = bot - t * (bot - top);
        const w = Math.pow(1 - t, 0.9) * half;
        const x = cx + (rnd() - 0.5) * 2 * w + lean * t * t;
        const rel = (x - cx - lean * t * t) / (w || 1);   // -1 left, +1 sky side
        let col;
        if (rel > 0.62 && rnd() < 0.42) col = mix([54, 78, 104], [110, 140, 160], rnd() * 0.7);
        else if (rel < -0.55) col = mix([7, 10, 13], [26, 36, 30], rnd());
        else col = rnd() < 0.14 ? mix([44, 62, 44], [96, 120, 70], rnd() * 0.8) : mix([9, 14, 17], [38, 52, 38], rnd());
        g.strokeStyle = rgb(col, 0.3 + rnd() * 0.55);
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rnd() - 0.5) * 2.5, y - 2 - rnd() * 6);
        g.stroke();
      }
      // warm flecks low down, catching the village windows
      for (let i = 0; i < 26; i++) {
        const t = Math.pow(rnd(), 1.6);
        const y = bot - t * (bot - top) * 0.32;
        const w = half * 0.9;
        g.fillStyle = rgb(WARMS[1], 0.12 + rnd() * 0.2);
        g.fillRect((cx + (rnd() - 0.5) * 2 * w) | 0, y | 0, 1, 1);
      }
      g.restore();
    }
    const cyp = portrait
      ? { cx: W * 0.19, top: H * 0.24, bot: H * 1.03, half: W * 0.10 }
      : { cx: W * 0.10, top: H * 0.20, bot: H * 1.03, half: H * 0.088 };
    flame(cyp.cx + cyp.half * 0.55, cyp.top + H * 0.13, cyp.bot, cyp.half * 0.7, 6);
    flame(cyp.cx, cyp.top, cyp.bot, cyp.half, -4);

    // 7. grain, so no area reads as a smooth digital gradient
    for (let i = 0; i < (W * H) * 0.45; i++) {
      const x = (rnd() * W) | 0, y = (rnd() * H) | 0;
      g.fillStyle = rnd() < 0.5 ? 'rgba(4,8,18,0.10)' : 'rgba(200,220,245,0.055)';
      g.fillRect(x, y, 1, 1);
    }
    for (let i = 0; i < 90; i++) {                       // a few dark paint patches
      const x = (rnd() * W) | 0, y = (rnd() * H * 0.72) | 0;
      g.fillStyle = 'rgba(6,12,26,' + (0.05 + rnd() * 0.09) + ')';
      g.fillRect(x, y, 2 + ((rnd() * 7) | 0), 1 + ((rnd() * 2) | 0));
    }

    // 8. vignette
    const vg = g.createRadialGradient(W * 0.5, H * 0.42, Math.min(W, H) * 0.3, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(3,6,14,0.5)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    // 9. push the colour: saturation and a touch of contrast, painted back over
    try {
      const vivid = document.createElement('canvas');
      vivid.width = W; vivid.height = H;
      const vg2 = vivid.getContext('2d');
      vg2.filter = 'saturate(1.34) contrast(1.07) brightness(1.04)';
      vg2.drawImage(base, 0, 0);
      g.filter = 'none';
      g.drawImage(vivid, 0, 0);
    } catch (e) { /* filter unsupported: the palette already carries it */ }
  }

  // ---- stars and moon, drawn every frame so they can breathe --------------
  let STARS = [];
  function buildStars(portrait) {
    const L = [
      [.13, .15], [.27, .10], [.38, .24], [.47, .11], [.58, .18],
      [.68, .08], [.74, .30], [.86, .34], [.92, .14], [.20, .38],
      [.41, .44], [.63, .50], [.88, .52], [.08, .29], [.55, .33],
      [.33, .58], [.79, .62], [.16, .66]
    ];
    STARS = L.map((p, i) => [p[0] * W, p[1] * H, 0.7 + ((i * 37) % 5) * 0.075]);
    if (portrait) STARS = STARS.filter((s, i) => i % 2 === 0 || s[1] < H * 0.7);
  }

  // a star is a small hot core, a few short arms, and a dithered halo of
  // loose warm pixels — not a smooth glowing disc
  function star(g, x, y, s, t, seed) {
    const pulse = 0.45 + 0.55 * Math.sin(t * 0.0011 + seed * 2.1);
    const R = 5.6 * s * U;
    const dots = Math.round(54 * Math.max(1, (U * U) * 1.15));
    for (let i = 0; i < dots; i++) {
      const rr = R * (0.3 + Math.pow(Math.random(), 0.62) * 1.5);
      const a = Math.random() * Math.PI * 2;
      const px = Math.round(x + Math.cos(a) * rr), py = Math.round(y + Math.sin(a) * rr);
      const fade = 1 - Math.min(1, rr / (R * 1.85));
      g.fillStyle = rgb(WARMS[Math.random() < 0.3 ? 2 : 1], (0.16 + 0.56 * fade) * (0.6 + 0.4 * pulse));
      g.fillRect(px, py, 1, 1);
    }
    const cr = s * U > 1.05 ? 1 : 0;                    // core
    g.fillStyle = rgb([255, 250, 226], 0.72 + 0.28 * pulse);
    g.fillRect(Math.round(x) - cr, Math.round(y) - cr, 1 + 2 * cr, 1 + 2 * cr);
    const arm = Math.round(1.6 + 1.6 * s * U);          // four short arms
    g.fillStyle = rgb(WARMS[1], 0.34 + 0.3 * pulse);
    g.fillRect(Math.round(x) - arm, Math.round(y), 2 * arm + 1, 1);
    g.fillRect(Math.round(x), Math.round(y) - arm, 1, 2 * arm + 1);
  }

  // The crescent is built once in its own buffer: a warm disc with an offset
  // disc erased from it. (Even-odd filling two full circles paints both
  // exclusive areas, which is what turns a crescent into a donut.)
  let MOON = null, MOON_R = 0, MOON_X = 0, MOON_Y = 0;
  function buildMoon() {
    MOON_R = Math.min(W, H) * 0.042;
    MOON_X = W * (W < H ? 0.78 : 0.845);
    MOON_Y = H * (W < H ? 0.075 : 0.145);
    const pad = 3;
    const size = Math.ceil(MOON_R * 2) + pad * 2;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const m = c.getContext('2d');
    m.fillStyle = 'rgb(253, 243, 194)';
    m.beginPath(); m.arc(size / 2, size / 2, MOON_R, 0, Math.PI * 2); m.fill();
    m.globalCompositeOperation = 'destination-out';
    m.beginPath();
    m.arc(size / 2 + MOON_R * 0.62, size / 2 - MOON_R * 0.16, MOON_R * 1.02, 0, Math.PI * 2);
    m.fill();
    m.globalCompositeOperation = 'source-over';
    // a couple of hot pixels on the lit edge, baked in
    m.fillStyle = 'rgb(255,253,238)';
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * (0.82 + i * 0.14);
      m.fillRect(Math.round(size / 2 + Math.cos(a) * (MOON_R - 1.4)),
                 Math.round(size / 2 + Math.sin(a) * (MOON_R - 1.4)), 1, 1);
    }
    MOON = c;
  }

  function moon(g, t) {
    const x = MOON_X, y = MOON_Y, r = MOON_R;
    // wide soft glow first, then loose dust well away from the disc
    const gd = g.createRadialGradient(x, y, r * 0.8, x, y, r * 7.5);
    gd.addColorStop(0, 'rgba(255,222,120,0.30)');
    gd.addColorStop(0.18, 'rgba(252,198,86,0.16)');
    gd.addColorStop(0.55, 'rgba(238,196,96,0.04)');
    gd.addColorStop(1, 'rgba(238,196,96,0)');
    g.fillStyle = gd;
    g.fillRect(x - r * 7.5, y - r * 7.5, r * 15, r * 15);
    for (let i = 0; i < 130; i++) {
      const rr = r * (1.9 + Math.pow(Math.random(), 0.65) * 5.2);
      const a = Math.random() * Math.PI * 2;
      const wob = 1 + 0.14 * Math.sin(a * 5 + t * 0.0004) + 0.07 * Math.sin(a * 11);
      g.fillStyle = rgb(WARMS[1], 0.05 + 0.09 * (1 - rr / (r * 7.2)));
      g.fillRect(Math.round(x + Math.cos(a) * rr * wob), Math.round(y + Math.sin(a) * rr * wob * 0.94), 1, 1);
    }
    // warm arcs orbiting the crescent, so it sits in the sky rather than on it
    for (let i = 0; i < 26; i++) {
      const rad = r * (1.9 + Math.random() * 3.4);
      const a0 = Math.random() * Math.PI * 2;
      const span = 0.5 + Math.random() * 1.3;
      g.strokeStyle = rgb(WARMS[Math.random() < 0.3 ? 2 : 1], 0.06 + Math.random() * 0.14);
      g.lineWidth = 1;
      g.beginPath();
      for (let k = 0; k <= 6; k++) {
        const a = a0 + span * (k / 6);
        const rr = rad * (1 + (Math.random() - 0.5) * 0.1);
        const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.9;
        k ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      g.stroke();
    }
    if (!MOON) buildMoon();
    g.drawImage(MOON, Math.round(x - MOON.width / 2), Math.round(y - MOON.height / 2));
  }

  // ---- drifting warm currents --------------------------------------------
  let MOTES = [], rndM = mulberry32(11);
  function buildMotes() {
    MOTES = [];
    for (let i = 0; i < 90; i++) {
      MOTES.push({ x: rndM() * W, y: rndM() * H * 0.72, life: rndM() * 400, sp: 0.22 + rndM() * 0.5 });
    }
  }
  function motes(g) {
    for (let i = 0; i < MOTES.length; i++) {
      const m = MOTES[i];
      const d = dirAt(m.x, m.y);
      m.x += d[0] * m.sp; m.y += d[1] * m.sp * 0.6;
      m.life -= 1;
      if (m.life < 0 || m.x < -2 || m.x > W + 2 || m.y < -2 || m.y > H * 0.85) {
        m.x = rndM() * W; m.y = rndM() * H * 0.7; m.life = 120 + rndM() * 400;
      }
      g.fillStyle = rgb(WARMS[i % 2 ? 1 : 2], 0.25 + 0.3 * Math.abs(Math.sin((m.life + i) * 0.02)));
      g.fillRect(m.x | 0, m.y | 0, 1, 1);
    }
  }

  // ---- mount --------------------------------------------------------------
  function mount(canvas, opts) {
    opts = opts || {};
    const host = canvas.parentElement;
    const base = document.createElement('canvas');
    let portrait = null, ctx = canvas.getContext('2d');

    function build() {
      const vw = host.clientWidth || window.innerWidth;
      const vh = host.clientHeight || window.innerHeight;
      const want = vh > vw * 1.08;
      portrait = want;
      const ov = window.SKY_RES;
      BLOCK = ov ? 0 : 3;
      W = ov ? ov[0] : Math.round(vw / BLOCK);
      H = ov ? ov[1] : Math.round(vh / BLOCK);
      U = Math.min(W, H) / 300;
      canvas.width = W; canvas.height = H;
      base.width = W; base.height = H;
      buildSwirls(want); buildStars(want); buildMotes();
      const t0 = performance.now();
      if (window.CrayonPaint) { window.CrayonPaint(base, W, H, want, opts); }
      if (window.CrayonDim && opts.dim) window.CrayonDim(base.getContext('2d'), W, H, opts.dim[0], opts.dim[1]);
      else { buildMoon(); paint(base, mulberry32(opts.seed || 20261201), want); }
      window.__paintMs = Math.round(performance.now() - t0);
      fit();
    }

    function fit() {
      const vw = host.clientWidth || window.innerWidth;
      const vh = host.clientHeight || window.innerHeight;
      const scale = BLOCK || Math.max(vw / W, vh / H);
      canvas.style.width = Math.round(W * scale) + 'px';
      canvas.style.height = Math.round(H * scale) + 'px';
      canvas.style.left = Math.round((vw - W * scale) / 2) + 'px';
      canvas.style.top = Math.round((vh - H * scale) / 2) + 'px';
      if (opts.onPaint) opts.onPaint({ W: W, H: H, canvas: canvas, portrait: portrait });
    }

    function frame(t) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(base, 0, 0);
      if (window.CrayonTwinkle) { window.CrayonTwinkle(ctx, t, W, H, U); }
      else {
        moon(ctx, t);
        for (let i = 0; i < STARS.length; i++) star(ctx, STARS[i][0], STARS[i][1], STARS[i][2], t, i);
      }
      if (!opts.sheet) motes(ctx);   // on a sheet the motes would drift off the paper
    }

    build();
    let lastPortrait = portrait;
    let lastW = host.clientWidth;
    let rt;
    window.addEventListener('resize', function () {
      clearTimeout(rt);
      rt = setTimeout(function () {
        const vw = host.clientWidth, vh = host.clientHeight;
        const want = vh > vw * 1.08;
        if (want !== lastPortrait || Math.abs((host.clientWidth || 0) - lastW) > 40) {
          lastPortrait = want; lastW = host.clientWidth; build(); frame(0);
        } else fit();
      }, 250);
    });

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    frame(0);
    if (!reduce) {
      let last = 0;
      const loop = function (ts) {
        if (ts - last > 60) { last = ts; frame(ts); }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
    canvas.redraw = function () { build(); frame(performance.now()); };
    return canvas;
  }

  window.PixelSky = { mount: mount };
})();
