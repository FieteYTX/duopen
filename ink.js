// Shared pen engine: the same stroke is graphite on paper and digital ink on the tablet.
(function () {
  'use strict';

  // Handwritten "Duopen" on a 1000 x 460 sheet. The seam sits at x = 500.
  const WORD = [
    'M 92 92 C 88 160 84 235 80 318',
    'M 42 104 C 128 62 250 104 246 206 C 243 292 142 336 58 314',
    'M 286 212 C 280 258 276 318 316 318 C 350 318 366 262 370 212 C 367 260 364 306 388 320',
    'M 462 214 C 416 206 396 250 402 284 C 409 326 466 326 480 278 C 490 238 470 212 440 216',
    'M 548 212 C 547 280 544 352 539 420',
    'M 547 252 C 560 204 634 198 640 256 C 645 316 580 332 546 300',
    'M 684 268 C 718 268 764 256 756 230 C 747 202 690 204 684 262 C 680 318 738 330 776 294',
    'M 818 212 C 819 248 817 284 815 320',
    'M 817 262 C 828 214 890 194 893 252 C 894 278 890 304 902 318 C 909 325 922 320 932 308'
  ];

  const SIZE = 256;

  function seeded(seed) {
    let s = seed;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  }

  // Paper tooth: graphite only catches on the raised fibres, so the grain stays fixed to the sheet.
  function grain(density, color, seed) {
    const random = seeded(seed);
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const x = c.getContext('2d');
    const img = x.createImageData(SIZE, SIZE);
    const raw = new Float32Array(SIZE * SIZE).map(random);
    const at = (i, j) => raw[((j + SIZE) % SIZE) * SIZE + ((i + SIZE) % SIZE)];
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const soft = (at(i, j) * 2 + at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1)) / 6;
        const a = Math.max(0, Math.min(1, (soft - (1 - density)) * 5 + 0.5));
        const k = (j * SIZE + i) * 4;
        img.data[k] = color[0];
        img.data[k + 1] = color[1];
        img.data[k + 2] = color[2];
        img.data[k + 3] = a * 235;
      }
    }
    x.putImageData(img, 0, 0);
    return c;
  }

  let soft, dense;
  function tiles() {
    if (!soft) {
      soft = grain(0.46, [84, 85, 90], 11);
      dense = grain(0.6, [54, 55, 60], 47);
    }
  }

  function trace(ctx, a, b, c) {
    ctx.beginPath();
    ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
    ctx.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2);
    ctx.stroke();
  }

  function clip(ctx, area) {
    ctx.beginPath();
    ctx.roundRect(area.x, area.y, area.w, area.h, area.r || 0);
    ctx.clip();
  }

  // Draws points[from..] of one stroke: graphite inside areas.paper, ink inside areas.screen.
  function draw(ctx, points, from, areas, width, inkColor) {
    if (!points.length) return;
    tiles();
    const short = points.length < 3;
    const end = points[points.length - 1];
    // A tap has no length, and canvas skips zero-length lines. The tiny offset turns it into a dot.
    const list = short ? [points[0], points[0], { x: end.x + 0.5, y: end.y, f: end.f }] : points;
    const start = short ? 1 : Math.max(1, from);
    ctx.lineCap = ctx.lineJoin = 'round';

    if (areas.paper) {
      const layers = [[ctx.createPattern(soft, 'repeat'), 1.12], [ctx.createPattern(dense, 'repeat'), 0.72]];
      ctx.save();
      clip(ctx, areas.paper);
      for (let i = start; i < list.length - 1; i++) {
        for (const [pattern, spread] of layers) {
          ctx.strokeStyle = pattern;
          ctx.lineWidth = width * spread * (list[i].f || 1);
          trace(ctx, list[i - 1], list[i], list[i + 1]);
        }
      }
      ctx.restore();
    }

    if (areas.screen) {
      ctx.save();
      clip(ctx, areas.screen);
      ctx.strokeStyle = inkColor;
      for (let i = start; i < list.length - 1; i++) {
        ctx.lineWidth = width * (list[i].f || 1);
        trace(ctx, list[i - 1], list[i], list[i + 1]);
      }
      ctx.restore();
    }
  }

  // Samples the word into point lists. "Duo" ends at paperEdge, "pen" starts at screenEdge (both in px).
  function word(k, paperEdge, screenEdge, dy) {
    return WORD.map((d, index) => {
      const dx = index < 4 ? paperEdge - 498 * k : screenEdge - 526 * k;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      const len = path.getTotalLength(), n = Math.max(3, Math.round(len / 5));
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = path.getPointAtLength(len * t);
        // Pressure eases in and out, like a real hand.
        const f = 0.8 + 0.28 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.05 * Math.sin(t * 19);
        pts.push({ x: p.x * k + dx, y: p.y * k + dy, f });
      }
      return pts;
    });
  }

  window.Ink = { draw, word };
})();
