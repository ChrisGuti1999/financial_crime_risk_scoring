// An obliquely viewed sheet of lights. Each strand travels through the same
// folds, so the points remain attached to the surface as it breathes.
(() => {
  'use strict';
  const field = document.getElementById('field');
  if (!field) return;
  const ctx = field.getContext('2d', { alpha: false });
  if (!ctx) return;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(pointer: fine)');
  const { sin, cos, abs, exp, PI } = Math;
  let w = 0, h = 0, dpr, cols, rows, points;
  let time = 0, last = 0, frame = 0, visible = false;
  let px = 0, py = 0, tx = 0, ty = 0;

  // Cache soft circles once, rather than applying a blur to the canvas.
  function light(rgb, stops) {
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 80;
    const c = sprite.getContext('2d');
    const glow = c.createRadialGradient(40, 40, 0, 40, 40, 40);
    for (const [at, opacity] of stops) glow.addColorStop(at, 'rgba(' + rgb + ',' + opacity + ')');
    c.fillStyle = glow;
    c.fillRect(0, 0, 80, 80);
    return sprite;
  }
  const ivory = '255,250,237';
  const lens = light(ivory, [[0,1],[.4,.82],[.65,.55],[1,0]]);
  const bloom = light(ivory, [[0,.95],[.1,.52],[.45,.1],[1,0]]);
  const amber = light('255,157,60', [[0,1],[.12,.82],[.3,.31],[.65,.07],[1,0]]);

  // Deterministic variation prevents popping on DPR changes and resizes.
  function seed(i) {
    let x = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }

  function resize() {
    w = field.clientWidth;
    h = field.clientHeight;
    if (!w || !h) return;
    dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4400000 / (w * h)));
    field.width = Math.round(w * dpr);
    field.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    const spacing = Math.max(5.6, w / 240);
    cols = Math.ceil(w / spacing);
    rows = Math.min(110, Math.round(h / 7));
    points = Float32Array.from({ length: (cols + 1) * rows }, (_, i) => seed(i + 73));
    draw();
    schedule();
  }

  function draw() {
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#090909';
    ctx.fillRect(0, 0, w, h);
    const small = w < 650;
    const breathe = sin(time * .27);
    const drift = .023 * sin(time * .18);
    const unit = Math.min(1.35, Math.max(.83, w / 1500));
    ctx.fillStyle = '#fffaf0';

    // Sparse distant dust above the main crests.
    for (let i = 1; i <= cols * 2; i++) {
      const u = seed(i), v = seed(i + 3401);
      const twinkle = .5 + .5 * sin(time * .65 + i);
      ctx.globalAlpha = abs(u - .5) * (.13 + .5 * twinkle);
      ctx.fillRect(u * w + 4 * sin(i + time * .13), v * h, 1.1, 1.1);
    }

    for (let j = 0; j < rows; j++) {
      const z = j / rows;
      const depth = z * (.56 + .44 * z);
      const perspective = 1.04 + .53 * depth;
      const lensBlur = Math.max(0, (z - .66) * 3.3);
      const wind = time * .2 + z * 6;
      const lateral = (.014 * sin(wind) + px * .012) * (z + .25);
      const wave = z * 9.6 + breathe * .3;
      for (let i = 0; i <= cols; i++) {
        const u = .5 + (i / cols - .5) * perspective + lateral;
        if (u < -.025 || u > 1.025) continue;
        const side = abs(2 * u - 1);
        const center = exp(-7.8 * (u - .5) ** 2);
        const phase = wave + 6.4 * u + .46 * sin(7 * u + wind * .3);
        const crest = sin(phase);
        const roll = sin(13 * u - 4.2 * z + drift * 14);
        const shape = .036 + .55 * center + .82 * depth
          + (.046 + .103 * side) * crest
          + .095 * roll + .04 * sin(21 * u + wave * .78 + drift * 10);
        const y = h * (shape + py * .014 * (z - .35));
        if (y < 0 || y > h + 12) continue;
        const x = u * w;
        const n = points[j * (cols + 1) + i];
        // Feather the sheet near the typography, with a wider mask on phones.
        const reveal = Math.min(1, Math.max(0,
          (side - (small ? .59 : .37)) * 2.5 + Math.max(0, shape - .58) * 4.4));
        const fade = (.045 + .955 * reveal) * Math.min(1, z * 5.5, (1 - shape) * 6, shape * 9);
        if (fade < .012) continue;
        const highlight = (1 - crest) * .5;
        const sheen = .12 + .65 * highlight ** 3 + .17 * (.5 + .5 * roll);
        const spark = n > .974 ? .55 + .45 * sin(2 * PI * n * 31 + time * 1.1) : 0;
        const a = Math.min(1, fade * (sheen * (.29 + .76 * n) + spark * .73));
        const size = unit * (.74 + .87 * depth + .54 * n + .62 * highlight + .94 * spark);
        ctx.globalAlpha = a;
        if (lensBlur > 0) {
          const r = size * (.78 + 2.3 * lensBlur ** 2);
          ctx.globalAlpha = a / (1 + lensBlur * 2.6);
          ctx.drawImage(lens, x - r, y - r, r * 2, r * 2);
        } else {
          ctx.fillRect(x - size / 2, y - size / 2, size, size);
          if (spark > .63 && a > .45) {
            const warm = n > .998;
            const r = size * (warm ? 6 : 3.6);
            ctx.globalAlpha = a * (warm ? .98 : .48);
            ctx.drawImage(warm ? amber : bloom, x - r, y - r, 2 * r, 2 * r);
          }
        }
      }
    }
  }

  function tick(now) {
    frame = 0;
    if (!last || now - last >= 32) {
      if (last) time += Math.min(.075, (now - last) / 1000);
      last = now;
      px += (tx - px) * .06;
      py += (ty - py) * .06;
      draw();
    }
    schedule();
  }
  let paused = false;
  const button = document.getElementById('motion');
  button.onclick = () => {
    paused = !paused;
    button.textContent = paused ? '▷' : 'Ⅱ';
    button.title = (paused ? 'Play' : 'Pause') + ' background motion';
    button.setAttribute('aria-label', button.title);
    schedule();
  };
  function schedule() {
    if (!paused && visible && w && h && !document.hidden && !motion.matches) {
      if (!frame) frame = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frame);
      frame = last = 0;
    }
  }
  window.addEventListener('pointermove', e => {
    if (!visible || !fine.matches || motion.matches) return;
    tx = e.clientX / innerWidth - .5;
    ty = e.clientY / innerHeight - .5;
  }, { passive: true });
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', schedule);
  new ResizeObserver(resize).observe(field);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(field);
  resize();
})();
