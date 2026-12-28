(function () {
  'use strict';

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Hero: write across paper and tablet ---------- */
  const band = document.querySelector('.band');
  const canvas = band.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const pen = band.querySelector('.pen');
  const sheet = band.querySelector('.sheet');
  const screen = band.querySelector('.screen');
  const bar = band.querySelector('.toolbar');

  let areas, dpr, thickness, rest;
  let inkColor = '#ff4600';
  let strokes = [];       // drawn by the visitor, x measured from the centre so a resize keeps them in place
  let wordDone = 0;       // finished strokes of the name
  let wordPoints = [];
  let erased = false;
  let writing = 0;

  function box(el) {
    const a = band.getBoundingClientRect(), b = el.getBoundingClientRect();
    return { x: (b.left - a.left) * dpr, y: (b.top - a.top) * dpr, w: b.width * dpr, h: b.height * dpr };
  }

  function measure() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(band.clientWidth * dpr);
    canvas.height = Math.round(band.clientHeight * dpr);
    const paper = box(sheet), glass = box(screen), top = bar.offsetHeight * dpr;
    glass.y += top;
    glass.h -= top;
    areas = { paper, screen: glass };

    // Narrow screens have no room beside the word, so the pen comes to rest lying below it.
    const lying = band.clientWidth < 1200;
    const k = Math.min((paper.w - 14 * dpr) / 470, (glass.w - 14 * dpr) / 420, (glass.h * (lying ? 0.62 : 0.9)) / 372);
    const dy = glass.y + (glass.h - 372 * k) * (lying ? 0.14 : 0.5) - 58 * k;
    thickness = Math.max(3.4 * dpr, 12.5 * k);
    wordPoints = Ink.word(k, paper.x + paper.w - 8 * dpr, glass.x + 8 * dpr, dy);
    const last = wordPoints[wordPoints.length - 1];
    const length = Math.round(Math.max(250, 640 * k / dpr));
    band.style.setProperty('--pen', length + 'px');
    rest = lying ? { x: canvas.width / 2 - length * 0.46 * dpr, y: canvas.height * 0.88, lean: -9 } : last[last.length - 1];
  }

  function movePen(x, y, lean) {
    pen.style.transform = `translate(${x / dpr}px, ${y / dpr}px) rotate(${lean || -37}deg)`;
  }

  function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!erased) for (let i = 0; i < wordDone; i++) Ink.draw(ctx, wordPoints[i], 1, areas, thickness, '#ff4600');
    const mid = canvas.width / 2;
    for (const s of strokes) {
      const pts = s.points.map((p) => ({ x: p.x * dpr + mid, y: p.y * dpr, f: p.f }));
      Ink.draw(ctx, pts, 1, areas, thickness * 0.8, s.color);
    }
  }

  function finishWord() {
    cancelAnimationFrame(writing);
    writing = 0;
    pen.classList.remove('writing');
    wordDone = wordPoints.length;
    redraw();
    movePen(rest.x, rest.y, rest.lean);
  }

  function writeWord() {
    pen.classList.add('writing');
    let stroke = 0, index = 0, pause = 0, previous = performance.now(), lifted = null;
    const total = wordPoints.reduce((n, s) => n + s.length, 0);
    const speed = total / 2300; // points per millisecond
    function frame(now) {
      const dt = Math.min(120, now - previous);
      previous = now;
      if (pause > 0) {
        pause -= dt;
        const t = 1 - Math.max(0, pause) / 110, to = wordPoints[stroke][0];
        movePen(lifted.x + (to.x - lifted.x) * t, lifted.y + (to.y - lifted.y) * t - Math.sin(Math.PI * t) * 14 * dpr);
      } else {
        const pts = wordPoints[stroke], from = Math.floor(index);
        index = Math.min(pts.length, index + speed * dt);
        const to = Math.floor(index);
        if (to > from) Ink.draw(ctx, pts.slice(0, to), Math.max(1, from - 1), areas, thickness, '#ff4600');
        const tip = pts[Math.max(0, to - 1)];
        movePen(tip.x, tip.y);
        if (to >= pts.length) {
          stroke++;
          wordDone = stroke;
          index = 0;
          lifted = tip;
          pause = 110;
          if (stroke === wordPoints.length) { finishWord(); return; }
        }
      }
      writing = requestAnimationFrame(frame);
    }
    writing = requestAnimationFrame(frame);
  }

  let active = null, last = null;

  function local(e) {
    const r = band.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp };
  }

  function addPoint(e) {
    const p = local(e);
    const gap = last ? Math.hypot(p.x - last.x, p.y - last.y) : 0;
    if (last && gap < 1.5) return;
    const pace = last ? gap / Math.max(1, p.t - last.t) : 0;
    const target = e.pointerType === 'pen' && e.pressure ? 0.6 + e.pressure * 0.8 : Math.max(0.72, 1.12 - pace * 0.16);
    p.f = last ? last.f + (target - last.f) * 0.3 : 0.9;
    active.points.push({ x: p.x - band.clientWidth / 2, y: p.y, f: p.f });
    last = p;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    if (writing) finishWord();
    active = { color: inkColor, points: [] };
    last = null;
    strokes.push(active);
    canvas.setPointerCapture(e.pointerId);
    band.classList.add('touched');
    addPoint(e);
    movePen(last.x * dpr, last.y * dpr);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (writing) return;
    const p = local(e);
    if (e.pointerType !== 'touch' || active) {
      pen.classList.add('live');
      movePen(p.x * dpr, p.y * dpr);
    }
    if (!active) return;
    const before = active.points.length;
    (e.getCoalescedEvents ? e.getCoalescedEvents() : [e]).forEach(addPoint);
    if (active.points.length === before) return;
    const mid = canvas.width / 2;
    const pts = active.points.map((q) => ({ x: q.x * dpr + mid, y: q.y * dpr, f: q.f }));
    Ink.draw(ctx, pts, Math.max(1, before - 1), areas, thickness * 0.8, active.color);
  });

  function lift() {
    if (active && active.points.length === 1) redraw();
    active = null;
  }
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('pointerleave', () => {
    if (active || writing) return;
    pen.classList.remove('live');
    movePen(rest.x, rest.y, rest.lean);
  });

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.color) {
      inkColor = b.dataset.color;
      bar.querySelectorAll('[data-color]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      return;
    }
    if (writing) finishWord();
    strokes = [];
    erased = true;
    redraw();
  });

  measure();
  movePen(wordPoints[0][0].x, wordPoints[0][0].y);
  pen.hidden = false;
  if (calm) finishWord(); else setTimeout(writeWord, 350);

  let width = band.clientWidth;
  new ResizeObserver(() => {
    if (band.clientWidth === width && Math.abs(canvas.height / dpr - band.clientHeight) < 2) return;
    width = band.clientWidth;
    measure();
    if (writing) finishWord(); else redraw();
    movePen(rest.x, rest.y, rest.lean);
  }).observe(band);

  /* ---------- Exploded pen ---------- */
  const stage = document.querySelector('.stage');
  const slider = document.querySelector('#open');
  slider.addEventListener('input', () => stage.style.setProperty('--open', slider.value / 100));

  /* ---------- Survey: tally marks in the same graphite ---------- */
  function tally(el) {
    const count = Number(el.dataset.count), c = document.createElement('canvas');
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const small = innerWidth < 640, h = small ? 44 : 64, gap = small ? 11 : 17, group = gap * 4 + (small ? 22 : 34);
    const groups = Math.ceil(count / 5), w = groups * group;
    c.width = w * scale;
    c.height = h * scale;
    c.style.width = w + 'px';
    c.style.height = h + 'px';
    const x = c.getContext('2d'), area = { paper: { x: 0, y: 0, w: c.width, h: c.height } };
    for (let i = 0; i < count; i++) {
      const g = Math.floor(i / 5), n = i % 5, ox = g * group + 6, wob = Math.sin(i * 7.3 + count) * 2;
      const a = n < 4 ? [ox + n * gap + 7 + wob, 7 + wob] : [ox - 3, h - 15 + wob];
      const b = n < 4 ? [ox + n * gap + 4 - wob * 0.6, h - 8 - wob] : [ox + gap * 3 + 15, 14 - wob];
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12, bow = Math.sin(Math.PI * t) * (n < 4 ? 1.6 : -2);
        pts.push({ x: (a[0] + (b[0] - a[0]) * t + bow) * scale, y: (a[1] + (b[1] - a[1]) * t + bow * 0.5) * scale, f: 0.85 + 0.25 * Math.sin(Math.PI * t) });
      }
      Ink.draw(x, pts, 1, area, (small ? 3.4 : 4.6) * scale, '#000');
    }
    el.replaceChildren(c);
  }
  const tallies = document.querySelectorAll('.tally');
  tallies.forEach(tally);
  matchMedia('(max-width: 639px)').addEventListener('change', () => tallies.forEach(tally));
})();
