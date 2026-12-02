/* crayon.js — the same night sky, drawn like a child would draw it.
   Flat colour bands, thick wobbly outlines, chunky five-point stars, a moon
   painted by covering one circle with the sky colour.
   No gradients, no halos: the charm is in the wobble and the uneven crayon.
   Exposes window.CrayonPaint(canvas, W, H, portrait) and
   window.CrayonTwinkle(ctx, t, W, H, U). */

// Dim the sheet toward the left, where the text sits. Done per pixel column
// inside the buffer, so every block stays one flat colour - no gradient overlay
// (browsers dither gradients, which is what turns pixel art to mush).
window.CrayonDim = function (g, w, h, left, right) {
  for (let x = 0; x < w; x++) {
    const t = x / (w - 1);
    const a = left + (right - left) * (t * t * (3 - 2 * t));
    g.fillStyle = 'rgba(11,20,49,' + a.toFixed(3) + ')';
    g.fillRect(x, 0, 1, h);
  }
};

(function () {
  let stars = [], W = 400, H = 250;

  const C = {
    night: [22, 52, 118],
    blue: [32, 76, 162],
    mid: [48, 104, 196],
    light: [84, 144, 220],
    pale: [112, 168, 222],
    yellow: [255, 209, 61],
    orange: [246, 158, 38],
    cream: [255, 246, 208],
    hill: [38, 92, 74],
    hillDark: [24, 62, 54],
    green: [30, 78, 62],
    navy: [26, 34, 66],
    plum: [62, 46, 84],
    snow: [240, 244, 252],
    rock: [96, 118, 158],
    rockDark: [58, 76, 116],
    outline: [18, 28, 58]
  };
  const rgb = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')';
  const jit = (n) => (Math.random() - 0.5) * 2 * n;

  function wobble(pts, amp) {
    return pts.map((p, i) => {
      if (i === 0 || i === pts.length - 1) return [p[0] + jit(amp * 0.6), p[1] + jit(amp * 0.6)];
      return [p[0] + jit(amp), p[1] + jit(amp)];
    });
  }

  function line(g, pts, col, w, a) {
    g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.strokeStyle = rgb(col, a === undefined ? 1 : a);
    g.lineWidth = w; g.lineJoin = 'round'; g.lineCap = 'round';
    g.stroke();
  }

  // a crayon band: flat fill, then scratches of a neighbouring colour
  function band(g, y0, y1, col, blend, seedCount) {
    g.beginPath();
    g.moveTo(0, y1);
    // walk the seam all the way to both edges, or the right edge gets a notch
    for (let x = 0; x < W + 7; x += 7) g.lineTo(Math.min(x, W + 2), y0 + jit(2.2));
    g.lineTo(W + 2, y1);
    for (let x = W + 2; x > -7; x -= 7) g.lineTo(Math.max(x, -2), y1 + jit(2.2));
    g.closePath();
    g.fillStyle = rgb(col, 1); g.fill();
    for (let i = 0; i < seedCount; i++) {
      const y = y0 + Math.random() * (y1 - y0);
      const x = Math.random() * W;
      const len = 3 + Math.random() * 9;
      g.strokeStyle = rgb(blend, 0.18 + Math.random() * 0.3);
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + len, y + jit(2));
      g.stroke();
    }
  }

  // soften the join between two bands: a dithered ramp instead of a drawn line,
  // so the eye reads the colour changing rather than a border
  function softenSeam(g, y0, top, bottom) {
    const h = 10;
    for (let x = 0; x < W; x++) {
      const yc = y0 + Math.sin(x / W * 6.3 + 1.1) * 2.4 + jit(0.7);
      for (let d = -h / 2; d < h / 2; d++) {
        const p = (d + h / 2) / h;
        const col = Math.random() < p ? bottom : top;
        g.fillStyle = rgb(col, 1);
        g.fillRect(x, Math.round(yc + d), 1, 1);
      }
    }
  }

  // the Himalaya: Everest and neighbours, drawn as crayon triangles with snow
  function himalaya(g, baseY, topY, cx, halfW, U, tall) {
    const peaks = 5;
    for (let i = 0; i < peaks; i++) {
      const t = i / (peaks - 1);
      const px = cx - halfW + t * halfW * 2;
      const isMain = tall && i === Math.floor(peaks / 2);
      const hgt = (isMain ? topY : topY * (0.62 + Math.random() * 0.22));
      const wd = (isMain ? 46 : 32 + Math.random() * 14) * U;
      const summit = px + jit(4 * U);
      const y = baseY - hgt;
      // rock body
      g.beginPath();
      g.moveTo(px - wd, baseY);
      g.lineTo(summit, y);
      g.lineTo(px + wd, baseY);
      g.closePath();
      g.fillStyle = rgb(C.rockDark, 1); g.fill();
      g.strokeStyle = rgb(C.outline, 0.55); g.lineWidth = 1.6; g.stroke();
      // lit face
      g.beginPath();
      g.moveTo(summit, y);
      g.lineTo(px + wd, baseY);
      g.lineTo(px + wd * 0.18, baseY);
      g.closePath();
      g.fillStyle = rgb(C.rock, 0.75); g.fill();
      // snow cap, a ragged horizon line across the top third
      const snowY = y + hgt * 0.34;
      g.beginPath();
      g.moveTo(summit, y);
      g.lineTo(summit + wd * 0.30, snowY + jit(2));
      g.lineTo(summit + wd * 0.12, snowY - 2 + jit(2));
      g.lineTo(summit - wd * 0.06, snowY + 1 + jit(2));
      g.lineTo(summit - wd * 0.30, snowY - 2 + jit(2));
      g.closePath();
      g.fillStyle = rgb(C.snow, 1); g.fill();
      // a couple of snow streaks down the ridges
      for (let k = 0; k < 2; k++) {
        const sx = summit + jit(wd * 0.18);
        line(g, [[sx, snowY], [sx + jit(wd * 0.12), snowY + hgt * (0.18 + Math.random() * 0.2)]], C.snow, 1.6, 0.75);
      }
    }
  }

  // the sky as one continuous dithered ramp: no seam, no drawn border, just
  // a halftone transition between neighbouring tones
  function skyGradient(g, stops, yTop, yBot) {
    const bay = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    const B = 2;                                    // matches the final pixel block
    for (let y = yTop; y < yBot; y += B) {
      const t = (y - yTop) / (yBot - yTop);
      let i = 0;
      while (i < stops.length - 2 && t > stops[i + 1].y) i++;
      const a = stops[i], b = stops[i + 1], f = b.y > a.y ? Math.min(1, Math.max(0, (t - a.y) / (b.y - a.y))) : 0;
      for (let x = 0; x < W; x += B) {
        const th = (bay[(y / B) & 3][(x / B) & 3] + 0.5) / 16;
        g.fillStyle = rgb(f > th ? b.col : a.col, 1);
        g.fillRect(x, y, B, B);
      }
    }
  }

  function spiral(g, cx, cy, r0, r1, turns, col, w, a) {
    const pts = [];
    const steps = 42;
    const start = Math.random() * Math.PI * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = start + t * turns * Math.PI * 2;
      const r = r0 + (r1 - r0) * t;
      pts.push([cx + Math.cos(ang) * r + jit(0.9), cy + Math.sin(ang) * r * 0.82 + jit(0.9)]);
    }
    line(g, pts, col, w, a);
  }

  function bigStar(g, cx, cy, r, rot, col, edge) {
    const n = 4 + Math.floor(Math.random() * 4);        // 4-7 points, never the same twice
    const inner = 0.38 + Math.random() * 0.22;
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const rad = (i % 2 ? r * inner : r) * (0.86 + Math.random() * 0.3);
      const ang = rot + i * Math.PI / n + jit(0.09);
      pts.push([cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad * (0.9 + Math.random() * 0.2)]);
    }
    g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.closePath();
    g.fillStyle = rgb(col, 1); g.fill();
    g.strokeStyle = rgb(edge, 0.95); g.lineWidth = 2.8; g.lineJoin = 'round'; g.stroke();
    g.save(); g.translate(1.2, -1);
    g.strokeStyle = rgb(edge, 0.4); g.lineWidth = 1.2; g.stroke();
    g.restore();
    if (Math.random() < 0.65) {                         // a few flicked rays
      for (let k = 0; k < 3 + Math.floor(Math.random() * 3); k++) {
        const a = Math.random() * 6.28;
        line(g, [[cx + Math.cos(a) * r * 1.25, cy + Math.sin(a) * r * 1.25],
                 [cx + Math.cos(a) * r * 1.75, cy + Math.sin(a) * r * 1.75]], edge, 1.8, 0.7);
      }
    }
  }

  function smallStar(g, x, y, r, col) {
    line(g, [[x - r, y], [x + r, y]], col, 1.6, 1);
    line(g, [[x, y - r], [x, y + r]], col, 1.6, 1);
    line(g, [[x - r * 0.6, y - r * 0.6], [x + r * 0.6, y + r * 0.6]], col, 1.1, 0.75);
    line(g, [[x - r * 0.6, y + r * 0.6], [x + r * 0.6, y - r * 0.6]], col, 1.1, 0.75);
  }

  function crescent(g, cx, cy, r, bandCol) {
    // kid's moon: a yellow disc, then a bite taken out with the sky colour
    g.beginPath(); g.arc(cx, cy, r, 0, 6.2832);
    g.fillStyle = rgb(C.yellow, 1); g.fill();
    g.strokeStyle = rgb(C.orange, 0.95); g.lineWidth = 3.4; g.stroke();

    const bx = cx + r * 0.54, by = cy - r * 0.20, br = r * 0.94;
    g.beginPath(); g.arc(bx, by, br, 0, 6.2832);
    g.fillStyle = rgb(bandCol, 1); g.fill();
    for (let i = 0; i < 16; i++) {                    // the bite keeps the crayon grain
      const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * br * 0.95;
      const x = bx + Math.cos(a) * d, y = by + Math.sin(a) * d;
      g.strokeStyle = rgb(Math.random() < 0.5 ? C.light : C.mid, 0.25 + Math.random() * 0.3);
      g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3 + Math.random() * 4, y + jit(1.5)); g.stroke();
    }
    // crescent edge, drawn back over the bite
    g.beginPath(); g.arc(cx, cy, r, 0.55, 3.45);
    g.strokeStyle = rgb(C.orange, 0.92); g.lineWidth = 2.8; g.lineCap = 'round'; g.stroke();

    for (let i = 0; i < 6; i++) {                     // flicked warm dashes
      const a = 0.5 + Math.random() * 3.2;
      const x0 = cx + Math.cos(a) * (r + 4), y0 = cy + Math.sin(a) * (r + 4);
      line(g, [[x0, y0], [x0 + Math.cos(a) * (4 + Math.random() * 5), y0 + Math.sin(a) * (4 + Math.random() * 5)]], C.orange, 1.9, 0.8);
    }
  }

  function house(g, x, baseY, w, h, roofCol) {
    const wall = Math.random() < 0.5 ? C.navy : C.plum;
    g.save();
    g.translate(x + w / 2, baseY);
    g.rotate(jit(0.05));
    g.translate(-(x + w / 2), -baseY);
    g.beginPath();
    const pts = wobble([[x, baseY], [x, baseY - h], [x + w, baseY - h], [x + w, baseY]], 1.6);
    pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.closePath();
    g.fillStyle = rgb(wall, 1); g.fill();
    g.strokeStyle = rgb(C.outline, 0.9); g.lineWidth = 2.4; g.lineJoin = 'round'; g.stroke();

    const style = Math.random();
    let roof;
    if (style < 0.55) roof = [[x - 2, baseY - h], [x + w / 2 + jit(2), baseY - h - 5 - Math.random() * 5], [x + w + 2, baseY - h]];
    else if (style < 0.8) roof = [[x - 1, baseY - h], [x + w * 0.35 + jit(1), baseY - h - 5], [x + w * 0.65 + jit(1), baseY - h - 5], [x + w + 1, baseY - h]];
    else roof = [[x - 1, baseY - h], [x + w + 1, baseY - h - 2 - Math.random() * 4]];
    g.beginPath();
    roof.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    if (style >= 0.8) g.lineTo(x + w + 1, baseY - h); else g.closePath();
    g.fillStyle = rgb(roofCol, 1); g.fill();
    g.strokeStyle = rgb(C.outline, 0.9); g.lineWidth = 2.4; g.stroke();
    if (Math.random() < 0.3) {
      g.fillStyle = rgb(roofCol, 1); g.strokeStyle = rgb(C.outline, 0.85); g.lineWidth = 1.6;
      g.fillRect(x + w * 0.6, baseY - h - 8, 2.4, 5); g.strokeRect(x + w * 0.6, baseY - h - 8, 2.4, 5);
    }
    if (Math.random() < 0.85) {
      const wy = baseY - h + 2 + Math.random() * 2;
      g.fillStyle = rgb(C.yellow, 0.95);
      g.fillRect(Math.round(x + w * 0.28), Math.round(wy), 2, 2);
      if (Math.random() < 0.5) g.fillRect(Math.round(x + w * 0.62), Math.round(wy), 2, 2);
    }
    g.restore();
  }

  function cypress(g, cx, top, bot, half) {
    const left = [], right = [];
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const y = bot - t * (bot - top);
      const w = Math.pow(1 - t, 1.25) * half * (0.9 + Math.random() * 0.3);
      left.push([cx - w, y + jit(1.6)]);
      right.push([cx + w * (0.85 + Math.random() * 0.3), y + jit(1.6)]);
    }
    const pts = left.concat(right.reverse());
    g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.closePath();
    g.fillStyle = rgb(C.green, 1); g.fill();
    g.strokeStyle = rgb(C.outline, 0.95); g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
    // scribbled branch flicks
    for (let i = 0; i < 26; i++) {
      const t = Math.random();
      const y = bot - t * (bot - top);
      const w = Math.pow(1 - t, 1.25) * half * 0.9;
      const x = cx + (Math.random() - 0.5) * 2 * w;
      line(g, [[x, y], [x + jit(3) + (x < cx ? -3 : 3), y - 2 - Math.random() * 4]], C.hill, 1.2, 0.5);
    }
  }

  const stone = [242, 233, 214];   // whitewashed temple / stupa plaster
  const gold  = [236, 178, 64];    // gilded roofs, harmika, finials
  const brick = [138, 74, 58];     // terracotta plinth
  const wood  = [74, 52, 42];      // carved timber of a pagoda

  function poly(g, pts, fill, ow, a) {
    g.beginPath();
    const wp = wobble(pts, 1.4);
    wp.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]));
    g.closePath();
    g.fillStyle = rgb(fill, 1); g.fill();
    if (ow) { g.strokeStyle = rgb(C.outline, a === undefined ? 0.92 : a); g.lineWidth = ow; g.lineJoin = 'round'; g.stroke(); }
  }

  // Janaki Temple, Janakpur: wide whitewashed block, arcade of arches,
  // a tall centre dome flanked by smaller ones, finial and pennant
  function janakiTemple(g, cx, baseY, w, h, U) {
    const x0 = cx - w / 2;
    poly(g, [[x0, baseY], [x0, baseY - h * 0.16], [x0 + w, baseY - h * 0.16], [x0 + w, baseY]], brick, 2 * U);
    const bw = w * 0.9, bx = cx - bw / 2, by = baseY - h * 0.16, bh = h * 0.5;
    poly(g, [[bx, by], [bx, by - bh], [bx + bw, by - bh], [bx + bw, by]], stone, 2.2 * U);
    for (let i = 0; i < 5; i++) {                       // arcade
      const ax = bx + bw * (0.1 + i * 0.2);
      g.beginPath();
      g.moveTo(ax, by - 1.5 * U);
      g.lineTo(ax, by - bh * 0.45);
      g.arc(ax + bw * 0.05, by - bh * 0.45, bw * 0.05, Math.PI, 0);
      g.lineTo(ax + bw * 0.1, by - 1.5 * U);
      g.fillStyle = rgb(C.navy, 0.55); g.fill();
    }
    // side pavilions
    [-1, 1].forEach((sx) => {
      const px = cx + sx * bw * 0.42, pw = bw * 0.17;
      poly(g, [[px - pw / 2, by - bh], [px - pw / 2, by - bh - h * 0.16], [px + pw / 2, by - bh - h * 0.16], [px + pw / 2, by - bh]], stone, 1.8 * U);
      dome(g, px, by - bh - h * 0.16, pw * 0.62, h * 0.13, stone, U);
    });
    dome(g, cx, by - bh, bw * 0.3, h * 0.26, stone, U);
    [-1, 1].forEach((sx) => dome(g, cx + sx * bw * 0.2, by - bh, bw * 0.13, h * 0.17, stone, U));
    const ty = by - bh - h * 0.26;
    line(g, [[cx, ty], [cx, ty - 5 * U]], gold, 1.6 * U, 0.95);
    poly(g, [[cx, ty - 5 * U], [cx + 4 * U, ty - 3.4 * U], [cx, ty - 1.8 * U]], C.orange, 1.2 * U, 0.9);
  }

  function dome(g, cx, baseY, rx, ry, col, U) {
    g.beginPath();
    g.ellipse(cx, baseY, rx, ry, 0, Math.PI, 0);
    g.closePath();
    g.fillStyle = rgb(col, 1); g.fill();
    g.strokeStyle = rgb(C.outline, 0.9); g.lineWidth = 1.8 * U; g.stroke();
    line(g, [[cx, baseY - ry], [cx, baseY - ry - 1.6 * U]], gold, 1.2 * U, 0.9);
  }

  // Boudhanath: stepped plinth, white dome, gilded harmika with painted eyes,
  // tapering spire, prayer flags off the top
  function stupa(g, cx, baseY, w, h, U) {
    poly(g, [[cx - w / 2, baseY], [cx - w / 2, baseY - h * 0.12], [cx + w / 2, baseY - h * 0.12], [cx + w / 2, baseY]], stone, 2 * U);
    poly(g, [[cx - w * 0.42, baseY - h * 0.12], [cx - w * 0.42, baseY - h * 0.2], [cx + w * 0.42, baseY - h * 0.2], [cx + w * 0.42, baseY - h * 0.12]], stone, 1.8 * U);
    dome(g, cx, baseY - h * 0.2, w * 0.4, h * 0.26, stone, U);
    const hy = baseY - h * 0.46, hs = w * 0.2;
    poly(g, [[cx - hs / 2, hy], [cx - hs / 2, hy - hs], [cx + hs / 2, hy - hs], [cx + hs / 2, hy]], gold, 1.6 * U);
    g.fillStyle = rgb(C.outline, 0.95);
    g.fillRect(cx - hs * 0.3, hy - hs * 0.72, hs * 0.16, hs * 0.2);
    g.fillRect(cx + hs * 0.14, hy - hs * 0.72, hs * 0.16, hs * 0.2);
    // spire
    const sy = hy - hs;
    poly(g, [[cx - hs * 0.42, sy], [cx, sy - h * 0.2], [cx + hs * 0.42, sy]], gold, 1.5 * U);
    for (let i = 0; i < 3; i++) line(g, [[cx - hs * 0.3 + i * 2, sy - i * 3 * U], [cx + hs * 0.3 - i * 2, sy - i * 3 * U]], C.outline, 0.9 * U, 0.7);
    flags(g, cx, sy - h * 0.19, cx - w * 0.85, sy + 2 * U, 7, U);
    flags(g, cx, sy - h * 0.19, cx + w * 0.85, sy + 2 * U, 7, U);
  }

  // Nyatapola-style five-tier pagoda on a stepped plinth
  function pagoda(g, cx, baseY, w, h, U, tiers) {
    tiers = tiers || 4;
    poly(g, [[cx - w / 2, baseY], [cx - w / 2, baseY - h * 0.1], [cx + w / 2, baseY - h * 0.1], [cx + w / 2, baseY]], brick, 2 * U);
    let y = baseY - h * 0.1, ww = w * 0.74;
    for (let i = 0; i < tiers; i++) {
      const bh = h * 0.11;
      poly(g, [[cx - ww / 2, y], [cx - ww / 2, y - bh], [cx + ww / 2, y - bh], [cx + ww / 2, y]], wood, 1.6 * U);
      const rw = ww * 0.72;
      poly(g, [[cx - rw, y - bh], [cx - rw * 0.86, y - bh - h * 0.075], [cx + rw * 0.86, y - bh - h * 0.075], [cx + rw, y - bh]], gold, 1.7 * U);
      line(g, [[cx - rw, y - bh], [cx - rw - 2 * U, y - bh - 2 * U]], gold, 1.4 * U, 0.95);
      line(g, [[cx + rw, y - bh], [cx + rw + 2 * U, y - bh - 2 * U]], gold, 1.4 * U, 0.95);
      y -= bh + h * 0.075;
      ww *= 0.82;
    }
    line(g, [[cx, y], [cx, y - 4 * U]], gold, 1.4 * U, 0.95);
  }

  // Dharahara: the tall white shaft with its balcony and cap
  function tower(g, cx, baseY, w, h, U) {
    poly(g, [[cx - w / 2, baseY], [cx - w / 2, baseY - h], [cx + w / 2, baseY - h], [cx + w / 2, baseY]], stone, 1.9 * U);
    poly(g, [[cx - w * 0.82, baseY - h * 0.68], [cx - w * 0.82, baseY - h * 0.74], [cx + w * 0.82, baseY - h * 0.74], [cx + w * 0.82, baseY - h * 0.68]], brick, 1.5 * U);
    poly(g, [[cx - w * 0.6, baseY - h * 0.86], [cx - w * 0.6, baseY - h * 0.9], [cx + w * 0.6, baseY - h * 0.9], [cx + w * 0.6, baseY - h * 0.86]], brick, 1.4 * U);
    dome(g, cx, baseY - h, w * 0.42, h * 0.06, gold, U);
    line(g, [[cx, baseY - h * 1.06], [cx, baseY - h * 1.16]], gold, 1.2 * U, 0.95);
  }

  // a slack string of five-colour prayer flags
  function flags(g, x0, y0, x1, y1, n, U) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * 4 * U]);
    }
    line(g, pts, C.outline, 1 * U, 0.8);
    const cols = [C.blue, C.cream, C.orange, C.hill, C.yellow];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      poly(g, [[a[0], a[1]], [b[0], b[1]], [mx, my + 3.4 * U]], cols[i % 5], 0.8 * U, 0.75);
    }
  }

  // the drawing as a sheet: a coloured-in rectangle with ragged, uneven edges,
  // the way a crayon stops short of (or runs past) the edge of the paper
  function sheetPath(g, inset) {
    const pts = [];
    const step = 5;
    for (let x = inset; x <= W - inset; x += step) pts.push([x, inset + jit(1.3)]);
    for (let y = inset; y <= H - inset; y += step) pts.push([W - inset + jit(1.3), y]);
    for (let x = W - inset; x >= inset; x -= step) pts.push([x, H - inset + jit(1.3)]);
    for (let y = H - inset; y >= inset; y -= step) pts.push([inset + jit(1.3), y]);
    g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.closePath();
  }

  // ---------- cinema night: the town gets a picture house ----------
  function circlePts(cx, cy, r, n, amp) {
    var pts = [];
    for (var i = 0; i <= n; i++) {
      var a = i / n * 6.283;
      pts.push([cx + Math.cos(a) * r + jit(amp || 0.9), cy + Math.sin(a) * r + jit(amp || 0.9)]);
    }
    return pts;
  }

  function cinemaHall(g, x, baseY, w, h, U) {
    var left = x - w / 2, top = baseY - h;
    // body, drawn as a wobbly filled polygon so the edge is a crayon edge
    poly(g, [[left + jit(1), baseY], [left + jit(1), top + h * 0.30],
             [x + jit(1), top], [left + w + jit(1), top + h * 0.30],
             [left + w + jit(1), baseY]], C.plum, 3, 1);
    // marquee: a fat cream band with a hand-drawn edge
    var my = top + h * 0.34, mh = h * 0.17;
    poly(g, [[left + w * 0.06, my], [left + w * 0.94, my],
             [left + w * 0.94, my + mh], [left + w * 0.06, my + mh]], C.cream, 2.5, 0.94);
    // bulbs: short crayon dabs, unevenly spaced like a child's dots
    var n = Math.max(5, Math.round(w / (6 * U)));
    for (var i = 0; i < n; i++) {
      var bx = left + w * 0.10 + (i / (n - 1)) * w * 0.80 + jit(1.2);
      g.fillStyle = rgb(C.yellow, 0.6 + Math.random() * 0.35);
      g.fillRect(bx, my - 2.8 * U, (1.5 + Math.random() * 0.8) * U, (1.5 + Math.random() * 0.8) * U);
      g.fillRect(bx + jit(0.8), my + mh + 0.7 * U, (1.4 + Math.random() * 0.8) * U, (1.4 + Math.random() * 0.8) * U);
    }
    // door and two warm windows
    g.fillStyle = rgb(C.night, 0.95);
    g.fillRect(x - w * 0.13, baseY - h * 0.22, w * 0.26, h * 0.22);
    g.fillStyle = rgb(C.orange, 0.5);
    g.fillRect(left + w * 0.16 + jit(0.8), baseY - h * 0.20, w * 0.12, h * 0.10);
    g.fillRect(left + w * 0.72 + jit(0.8), baseY - h * 0.20, w * 0.12, h * 0.10);
    // projector beam: dashed haze, no clean cone
    var px = x + w * 0.30, py = top + h * 0.16;
    for (var k = 0; k < 26; k++) {
      var t = k / 25;
      var ex = px + (12 + t * 150) * U + jit(3), ey = py - (4 + t * 74) * U + jit(3);
      line(g, [[px + jit(1), py + jit(1)], [ex, ey]], [255, 246, 214], 2 + Math.random(), 0.16 * (1 - t) + 0.02);
    }
  }

  function reel(g, cx, cy, r, U) {
    line(g, circlePts(cx, cy, r, 26, 1.1), C.cream, 2.6, 0.6);
    line(g, circlePts(cx, cy, r * 1.02, 22, 1.3), C.cream, 1.4, 0.28);
    line(g, circlePts(cx, cy, r * 0.30, 14, 0.8), C.cream, 2.2, 0.55);
    for (var i = 0; i < 5; i++) {
      var a = i / 5 * 6.283 - 0.4;
      line(g, circlePts(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, r * 0.19, 10, 0.7), C.cream, 1.8, 0.42);
    }
  }

  function filmStrip(g, y, h, U) {
    var top = [], bot = [];
    for (var x = -4; x <= W + 8; x += 7) { top.push([x, y + jit(1.6)]); bot.push([x, y + h + jit(1.4)]); }
    g.beginPath();
    g.moveTo(0, H); top.forEach(function (p) { g.lineTo(p[0], p[1]); });
    bot.forEach(function (p) { g.lineTo(p[0], p[1]); });
    g.lineTo(W, H); g.closePath();
    g.fillStyle = rgb(C.night, 0.75); g.fill();
    line(g, top, C.cream, 1.8, 0.22);
    line(g, bot, C.cream, 1.8, 0.20);
    var step = 6.4 * U;
    for (var sx = step; sx < W; sx += step + jit(0.7)) {
      var a = 0.10 + Math.random() * 0.12;
      g.fillStyle = rgb(C.cream, a);
      g.fillRect(sx, y + h * 0.20 + jit(0.9), step * 0.30, h * 0.24);
      g.fillRect(sx + jit(0.9), y + h * 0.56 + jit(0.9), step * 0.30, h * 0.24);
    }
  }

  window.CrayonPaint = function (canvas, w, h, portrait, opts) {
    W = w; H = h;
    opts = opts || {};
    const g = canvas.getContext('2d');
    const U = Math.min(W, H) / 300 * 1.15;
    g.clearRect(0, 0, W, H);
    const objs = { stars: [], houses: [], moon: null, tree: null, church: null };
    window.CrayonObjects = objs;
    const inset = opts.sheet ? 4 : 0;
    if (opts.sheet) { g.save(); sheetPath(g, inset); g.clip(); }

    // 1. one dithered sky — the tones change, nothing draws a line between them
    const seam = [0, 0.20, 0.40, 0.56, 0.68, 0.80, 1];
    const cols = [C.night, C.blue, C.mid, C.light, C.pale, C.pale];
    const stops = cols.map((c, i) => ({ y: seam[i] / 0.845, col: c }));
    skyGradient(g, stops, 0, H * 0.845);
    // a few flat crayon patches inside the ramp keep the hand-drawn feel
    for (let i = 0; i < 5; i++) {
      const y0 = (0.02 + Math.random() * 0.7) * H;
      g.fillStyle = rgb(cols[Math.min(cols.length - 1, i % cols.length)], 0.10);
      g.fillRect(0, y0, W, 6 + Math.random() * 10);
    }
    // 2. one big swirl and two smaller ones, drawn as continuous wobbly lines
    spiral(g, W * 0.40, H * 0.34, 4 * U, 30 * U, 2.1, C.pale, 3.6, 0.9);
    spiral(g, W * 0.40, H * 0.34, 3 * U, 20 * U, 1.7, C.cream, 2.2, 0.5);
    spiral(g, W * 0.74, H * 0.20, 3 * U, 17 * U, 1.6, C.pale, 3, 0.75);
    spiral(g, W * 0.16, H * 0.52, 3 * U, 13 * U, 1.4, C.cream, 2.4, 0.45);

    // 3. stars: a few big crayon stars, a scatter of small ones
    stars = [];
    const big = portrait
      ? [[0.24, 0.15, 13], [0.70, 0.28, 11], [0.30, 0.42, 10], [0.58, 0.50, 9]]
      : [[0.17, 0.21, 14], [0.33, 0.12, 11], [0.50, 0.25, 13], [0.62, 0.11, 10], [0.70, 0.43, 11], [0.22, 0.45, 10], [0.86, 0.35, 9]];
    big.forEach((s) => {
      const cx = s[0] * W, cy = s[1] * H, r = s[2] * U;
      bigStar(g, cx, cy, r, Math.random() * 6.28, C.yellow, C.orange);
      stars.push([cx, cy, r]);
      objs.stars.push({ x: cx, y: cy, r: r });
    });
    for (let i = 0; i < 16; i++) {
      smallStar(g, Math.random() * W, Math.random() * H * 0.62, (1.6 + Math.random() * 2.2) * U, C.cream);
    }

    // 4. moon
    // the bite is painted in the colour of the band the moon sits in, so it
    // reads as a missing piece rather than a second, lighter disc
    const my = H * 0.14, mi = Math.max(0, seam.findIndex((s) => s * H > my) - 1);
    const mx = W * (portrait ? 0.74 : 0.85), mr = 16 * U;
    crescent(g, mx, my, mr, cols[mi]);
    objs.moon = { x: mx, y: my, r: mr };

    // 4b. the Himalaya behind the horizon — Everest tallest, snow catching the moon
    himalaya(g, H * 0.845, H * (portrait ? 0.30 : 0.26), W * (portrait ? 0.52 : 0.44), W * 0.46, U, true);

    // 5. hills
    const hb = H * 0.83;
    const hillPts = [];
    for (let x = -4; x < W + 12; x += 8) hillPts.push([x, hb - Math.sin(x / W * 3.1) * 7 * U + jit(1.4)]);
    g.beginPath();
    g.moveTo(0, H); hillPts.forEach((p) => g.lineTo(p[0], p[1])); g.lineTo(W, H); g.closePath();
    g.fillStyle = rgb(C.hill, 1); g.fill();
    g.strokeStyle = rgb(C.outline, 0.92); g.lineWidth = 3; g.stroke();

    const frontPts = [];
    for (let x = -4; x < W + 12; x += 8) frontPts.push([x, H * 0.92 - Math.sin(x / W * 2.3 + 1) * 6 * U + jit(1.2)]);
    g.beginPath();
    g.moveTo(0, H); frontPts.forEach((p) => g.lineTo(p[0], p[1])); g.lineTo(W, H); g.closePath();
    g.fillStyle = rgb(C.hillDark, 1); g.fill();
    g.strokeStyle = rgb(C.outline, 0.92); g.lineWidth = 3; g.stroke();

    // 6. Nepal on the horizon: Janaki Temple, a pagoda, Boudhanath, Dharahara
    const groundY = H * 0.935;
    if (portrait) {
      janakiTemple(g, W * 0.24, groundY, W * 0.34, H * 0.13, U);
      pagoda(g, W * 0.53, groundY, W * 0.11, H * 0.155, U, 3);
      stupa(g, W * 0.82, groundY, W * 0.28, H * 0.18, U);
    } else {
      janakiTemple(g, W * 0.115, groundY, W * 0.17, H * 0.15, U);
      pagoda(g, W * 0.285, groundY, W * 0.105, H * 0.16, U, 4);
      if (opts.scene === 'cinema') {
        cinemaHall(g, W * 0.60, groundY, W * 0.20, H * 0.20, U);
      } else {
        pagoda(g, W * 0.60, groundY, W * 0.085, H * 0.125, U, 3);   // Patan-style triple roof
      }
      stupa(g, W * 0.885, groundY, W * 0.15, H * 0.19, U);
      tower(g, W * 0.965, groundY, W * 0.026, H * 0.21, U);
    }

    // a few small houses so the town is lived in, kept low and out of the way
    const houses = portrait ? 5 : 9;
    for (let i = 0; i < houses; i++) {
      const t = (i + 0.5) / houses;
      const x = W * (0.30 + t * 0.40) + jit(4);
      const w = (4 + Math.random() * 5) * U;
      const hh = (4 + Math.random() * 6) * U;
      const baseY = groundY + Math.random() * 3;
      house(g, x, baseY, w, hh, Math.random() < 0.5 ? C.plum : C.navy);
      objs.houses.push({ x: x - 2, y: baseY - hh - 10, w: w + 4, h: hh + 10 });
    }

    // 6c. a film strip runs along the very bottom, and two reels hang in the sky
    if (opts.scene === 'cinema') {
      reel(g, W * 0.455, H * 0.085, 9 * U, U);
      reel(g, W * 0.392, H * 0.155, 6.4 * U, U);
      filmStrip(g, H - Math.max(9, H * 0.030), Math.max(9, H * 0.030), U);
    }

    // 6b. grass tufts so the ground is not a flat field
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * W, y = H * (0.9 + Math.random() * 0.1);
      line(g, [[x, y], [x + jit(2), y - 3 - Math.random() * 4]], Math.random() < 0.5 ? C.hill : C.hillDark, 1.6, 0.55);
    }

    objs.tree = null;

    // 8a. wax skipping: short cream gaps where the crayon misses the tooth
    // kept sparse: too much grain turns the flat bands into mosaic noise
    for (let i = 0; i < Math.round(W * H * 0.012); i++) {
      const x = Math.random() * W, y = Math.random() * H;
      const a = Math.random() * 0.5 - 0.25;
      const len = 2 + Math.random() * 5;
      g.strokeStyle = rgb([255, 246, 222], 0.04 + Math.random() * 0.1);
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    }
    // 8b. drag marks: the direction of a hand pushing wax
    for (let i = 0; i < Math.round(W * H * 0.006); i++) {
      const x = Math.random() * W, y = Math.random() * H;
      g.strokeStyle = rgb(Math.random() < 0.7 ? [12, 22, 48] : [255, 236, 190], 0.05 + Math.random() * 0.1);
      g.lineWidth = 2 + Math.random() * 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + Math.random() * 8, y + jit(2)); g.stroke();
    }
    // 8c. grain over the whole sheet
    for (let i = 0; i < Math.round(W * H * 0.003); i++) {
      const x = Math.random() * W, y = Math.random() * H;
      g.strokeStyle = rgb(Math.random() < 0.5 ? C.cream : C.night, 0.05 + Math.random() * 0.09);
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2 + Math.random() * 3, y + jit(1)); g.stroke();
    }

    if (opts.sheet) {
      g.restore();
      // a child colours past the line now and then: short strokes over the top edge
      for (let i = 0; i < W / 9; i++) {
        const x = inset + Math.random() * (W - inset * 2), y = inset + 1;
        line(g, [[x, y], [x + jit(2), y - 1.5 - Math.random() * 2.5]], C.night, 1.6, 0.55 + Math.random() * 0.35);
      }
      for (let i = 0; i < W / 12; i++) {
        const x = inset + Math.random() * (W - inset * 2), y = H - inset - 1;
        line(g, [[x, y], [x + jit(2), y + 1.5 + Math.random() * 2]], C.hillDark, 1.6, 0.5 + Math.random() * 0.4);
      }
    }
  };

  window.CrayonTwinkle = function (g, t, w, h, U) {
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const p = 0.5 + 0.5 * Math.sin(t * 0.0009 + i * 2.1);
      g.globalAlpha = 0.25 + 0.45 * p;
      g.strokeStyle = 'rgb(255,229,140)';
      g.lineWidth = 2;
      g.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const a = k * 1.5708 + i * 0.7;
        const r0 = s[2] * 1.3, r1 = s[2] * (1.5 + 0.4 * p);
        g.beginPath();
        g.moveTo(s[0] + Math.cos(a) * r0, s[1] + Math.sin(a) * r0);
        g.lineTo(s[0] + Math.cos(a) * r1, s[1] + Math.sin(a) * r1);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  };
})();
