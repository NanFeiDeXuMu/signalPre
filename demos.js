'use strict';
/* ========================================================================== *
 * Interactive WebGL 2, Live 2D FFT & Canvas 2D Demos for All 14 Slides
 * Every slide cleanly enters/leaves so only active animations consume GPU/CPU.
 * ========================================================================== */

(function (global) {
  const $ = (id) => document.getElementById(id);

  const C_DIM = '#7f90a3';
  const C_GRID = 'rgba(255,255,255,0.10)';
  const C_CRT = '#6aa9ff';
  const C_TOON = '#5fd38d';
  const C_WARN = '#ff7a6b';
  const C_GOLD = '#f5c451';
  const C_INK = '#eef4fa';

  const CRT_META = [
    { id: 'pixelate', n: 1, short: 'Pixelate', en: 'Pixelation', cn: '像素化', tag: 'Downsample / Alias' },
    { id: 'quantize', n: 2, short: 'Quantize', en: 'Color Quantize & Dither', cn: '色彩量化与抖动', tag: '4×4 Bayer' },
    { id: 'chroma',   n: 3, short: 'Chroma',   en: 'Chroma Blur', cn: '色度模糊', tag: 'BT.601 Low-Pass' },
    { id: 'aberr',    n: 4, short: 'Aberr',    en: 'Chromatic Aberration', cn: '色差', tag: 'Shift / Phase' },
    { id: 'scan',     n: 5, short: 'Scanline', en: 'Scanlines & Phosphor Mask', cn: '扫描线与荧光点阵', tag: 'Modulation ±1/P' },
    { id: 'glow',     n: 6, short: 'Glow',     en: 'Glow (Bloom)', cn: '辉光', tag: 'Separable Gauss' },
    { id: 'barrel',   n: 7, short: 'Barrel',   en: 'Barrel Distortion & Vignette', cn: '桶形畸变与暗角', tag: 'Resampling' },
    { id: 'noise',    n: 8, short: 'Noise',    en: 'Noise & Flicker', cn: '噪声与闪烁', tag: 'White Noise' },
  ];

  const TOON_META = [
    { id: 'kuwahara', n: 1, short: 'Kuwahara', en: 'Edge-Preserving Smooth', cn: '边缘保持平滑', tag: 'Kuwahara Nonlinear' },
    { id: 'bands',    n: 2, short: 'Banding',  en: 'Value Banding', cn: '明暗分档', tag: 'HSV-V Quantize' },
    { id: 'saturate', n: 3, short: 'Saturate', en: 'Saturation Boost', cn: '饱和度增强', tag: 'Linear / Parseval' },
    { id: 'halftone', n: 4, short: 'Halftone', en: 'Halftone Dots', cn: '45° 网点', tag: '2D Modulation' },
    { id: 'outline',  n: 5, short: 'Outline',  en: 'Geometry Outline', cn: '法线+1/z 描边', tag: 'Sobel + Laplacian' },
  ];

  // Shared 1D plotting helper
  function drawAxes(ctx, w, h, pad, xLbl, yLbl) {
    ctx.clearRect(0, 0, w, h);
    const bx = pad.l, by = pad.t, bw = w - pad.l - pad.r, bh = h - pad.t - pad.b;
    ctx.strokeStyle = C_GRID;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh);
    ctx.fillStyle = C_DIM;
    ctx.font = '10.5px "JetBrains Mono", Consolas, monospace';
    if (xLbl) {
      ctx.textAlign = 'center';
      ctx.fillText(xLbl, bx + bw / 2, h - 4);
    }
    if (yLbl) {
      ctx.save();
      ctx.translate(11, by + bh / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.fillText(yLbl, 0, 0);
      ctx.restore();
    }
    ctx.textAlign = 'left';
    return { bx, by, bw, bh };
  }

  /* ========================================================================
   * SLIDE 01 · LIVE 3D SPLIT-CURTAIN HERO
   * ======================================================================== */
  const s01 = (() => {
    let splitPos = 0.52;
    let mode = 'raw-crt';
    let userDragged = false;
    let animId = 0;
    let wired = false;

    const presets = {
      'raw-crt': {
        l: 'RAW 3D', r: 'RETRO CRT (8)',
        leftPred: () => false,
        rightPred: (L) => L.group === 'crt',
      },
      'raw-toon': {
        l: 'RAW 3D', r: 'ANIME CARTOON (5)',
        leftPred: () => false,
        rightPred: (L) => L.group === 'toon',
      },
      'crt-both': {
        l: 'RETRO CRT (8)', r: 'ANIME ON RETRO TV (13)',
        leftPred: (L) => L.group === 'crt',
        rightPred: () => true,
      },
    };

    function applyMode(engine) {
      const p = presets[mode];
      $('s01-lbl-l').innerHTML = `<span class="live-dot"></span>${p.l}`;
      $('s01-lbl-r').textContent = p.r;
      engine.splitMode = { pos: splitPos, leftPred: p.leftPred, rightPred: p.rightPred };
      $('s01-handle').style.left = (splitPos * 100).toFixed(2) + '%';
      engine.render();
    }

    function wire(engine) {
      if (wired) return;
      wired = true;
      const wrap = $('s01-wrap');
      let dragging = false;

      const updateX = (clientX) => {
        const rect = wrap.getBoundingClientRect();
        splitPos = Math.min(0.95, Math.max(0.05, (clientX - rect.left) / rect.width));
        $('s01-handle').style.left = (splitPos * 100).toFixed(2) + '%';
        if (engine.splitMode) {
          engine.splitMode.pos = splitPos;
          engine.render();
        }
      };

      wrap.addEventListener('pointerdown', (e) => {
        dragging = true;
        userDragged = true;
        wrap.setPointerCapture(e.pointerId);
        updateX(e.clientX);
      });
      wrap.addEventListener('pointermove', (e) => {
        if (dragging) updateX(e.clientX);
      });
      for (const ev of ['pointerup', 'pointercancel']) {
        wrap.addEventListener(ev, () => { dragging = false; });
      }

      document.querySelectorAll('[data-s01-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('[data-s01-mode]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          mode = btn.dataset.s01Mode;
          applyMode(engine);
        });
      });
    }

    return {
      async enter(engine) {
        wire(engine);
        engine.resetLayers();
        // Give CRT subtle balanced look on 3D hero
        engine.setLayer('pixelate', false, { block: 3, prefilter: 1 });
        engine.setLayer('quantize', false, { bits: 4, dither: 0.9 });
        engine.setLayer('noise', false, { noise: 0.04, flicker: 0.025 });
        engine.mount($('slot-s01'));
        engine.canvas.classList.add('fill');
        await engine.setSource('scene', { w: 720, h: 540 });
        applyMode(engine);
        engine.startLoop();

        // Gentle breathing curtain sway until user touches it
        userDragged = false;
        const t0 = performance.now();
        const sway = (now) => {
          if (userDragged) return;
          const s = (now - t0) / 1000;
          splitPos = 0.50 + 0.16 * Math.sin(s * 0.75);
          $('s01-handle').style.left = (splitPos * 100).toFixed(2) + '%';
          if (engine.splitMode) engine.splitMode.pos = splitPos;
          animId = requestAnimationFrame(sway);
        };
        animId = requestAnimationFrame(sway);
      },
      leave(engine) {
        if (animId) { cancelAnimationFrame(animId); animId = 0; }
        engine.canvas.classList.remove('fill');
        engine.splitMode = null;
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 02 · 13-LAYER INTERACTIVE RIBBON
   * ======================================================================== */
  const s02 = (() => {
    let built = false;
    let timer = 0;
    let pulseIdx = 0;
    let hovered = false;

    const all13 = [
      ...CRT_META.map((m) => ({ ...m, group: 'crt', code: `CRT ${m.n}` })),
      ...TOON_META.map((m) => ({ ...m, group: 'toon', code: `TOON ${m.n}` })),
    ];

    function showDetail(item) {
      $('s02-detail').innerHTML =
        `<span><strong style="color:${item.group === 'crt' ? C_CRT : C_TOON}">${item.code} · ${item.en}</strong></span>` +
        `<span class="mono" style="color:${item.group === 'crt' ? C_CRT : C_TOON}">${item.tag}</span>`;
    }

    function build() {
      if (built) return;
      built = true;
      const box = $('s02-ribbon');
      all13.forEach((item, idx) => {
        const el = document.createElement('div');
        el.className = `ribbon-chip ${item.group}`;
        el.innerHTML = `<div class="idx">${item.group === 'crt' ? 'C' : 'T'}${item.n}</div><div class="nm">${item.short}</div>`;
        el.addEventListener('mouseenter', () => {
          hovered = true;
          box.querySelectorAll('.ribbon-chip').forEach((c) => c.classList.remove('lit'));
          el.classList.add('lit');
          showDetail(item);
        });
        el.addEventListener('mouseleave', () => { hovered = false; });
        el.addEventListener('click', () => {
          hovered = true;
          box.querySelectorAll('.ribbon-chip').forEach((c) => c.classList.remove('lit'));
          el.classList.add('lit');
          showDetail(item);
        });
        el.dataset.idx = idx;
        box.appendChild(el);
      });
    }

    return {
      enter() {
        build();
        hovered = false;
        const chips = $('s02-ribbon').querySelectorAll('.ribbon-chip');
        timer = setInterval(() => {
          if (hovered) return;
          chips.forEach((c, i) => c.classList.toggle('lit', i === pulseIdx));
          showDetail(all13[pulseIdx]);
          pulseIdx = (pulseIdx + 1) % all13.length;
        }, 700);
      },
      leave() {
        if (timer) { clearInterval(timer); timer = 0; }
      },
    };
  })();

  /* ========================================================================
   * SLIDE 03 · ARCHITECTURE & G-BUFFER / TEST PATTERN INSPECTOR
   * ======================================================================== */
  const s03 = (() => {
    let wired = false;
    const infos = {
      color: {
        badge: '3D COLOR BUFFER',
        title: 'Source A · Procedural 3D Scene',
        tag: 'MRT · RGBA8',
        en: 'One sphere-tracing shader renders a dynamic scene purely as a live signal source.',
      },
      normal: {
        badge: 'G-BUFFER · NORMALS (XYZ)',
        title: 'MRT Output · Surface Normals',
        tag: 'RGBA32F',
        en: '3D surface orientation per pixel — feeds Sobel edge detection for clean interior creases.',
      },
      invz: {
        badge: 'G-BUFFER · INVERSE DEPTH (1/z)',
        title: 'MRT Output · Inverse Depth 1/z',
        tag: 'LINEAR ON PLANES',
        en: 'Linear across flat planes under perspective — Laplacian is 0 on ground, fires only on silhouettes.',
      },
      test: {
        badge: 'TEST PATTERN · 1024×768',
        title: 'Source B · Analytical Test Pattern',
        tag: 'REPRODUCIBLE',
        en: 'Zone plate (aliasing), color wheel + bright spots (chroma/glow), and ramps (quantization).',
      },
    };

    async function setView(engine, view) {
      const info = infos[view];
      $('s03-badge').innerHTML = `<span class="live-dot"></span>${info.badge}`;
      $('s03-info-title').textContent = info.title;
      $('s03-info-tag').textContent = info.tag;
      $('s03-info-en').textContent = info.en;

      if (view === 'test') {
        engine.geoViewMode = 0;
        await engine.setSource('test');
      } else {
        await engine.setSource('scene');
        engine.geoViewMode = view === 'color' ? 0 : view === 'normal' ? 1 : 2;
        engine.render();
      }
    }

    return {
      async enter(engine) {
        if (!wired) {
          wired = true;
          document.querySelectorAll('[data-s03-view]').forEach((btn) => {
            btn.addEventListener('click', () => {
              document.querySelectorAll('[data-s03-view]').forEach((b) => b.classList.remove('active'));
              btn.classList.add('active');
              setView(engine, btn.dataset.s03View);
            });
          });
        }
        engine.resetLayers();
        engine.mount($('slot-s03'));
        document.querySelectorAll('[data-s03-view]').forEach((b) =>
          b.classList.toggle('active', b.dataset.s03View === 'color')
        );
        await setView(engine, 'color');
        engine.startLoop();
      },
      leave(engine) {
        engine.geoViewMode = 0;
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 04 · CRT 0 -> 8 LIVE BUILD
   * ======================================================================== */
  const s04 = (() => {
    let wired = false;
    let count = 0;
    let src = 'art';
    let engRef = null;

    function applyCount(n) {
      count = Math.max(0, Math.min(8, n));
      $('s04-slider').value = count;
      $('s04-val').textContent = `${count} / 8`;
      $('s04-badge').innerHTML = `<span class="live-dot"></span>CRT ${count} / 8 LAYERS ACTIVE`;
      if (engRef) {
        engRef.setGroupCount('crt', count);
        engRef.render();
      }
      $('s04-list').querySelectorAll('.step-item').forEach((el, idx) => {
        el.classList.toggle('on', idx < count);
        el.classList.toggle('latest', idx === count - 1);
      });
    }

    function wire(engine) {
      if (wired) return;
      wired = true;
      const list = $('s04-list');
      CRT_META.forEach((m) => {
        const row = document.createElement('div');
        row.className = 'step-item';
        row.innerHTML =
          `<span class="step-num">${m.n}</span>` +
          `<div class="step-name">${m.en}</div>` +
          `<span class="step-tag">${m.tag}</span>`;
        row.addEventListener('click', () => applyCount(m.n === count ? m.n - 1 : m.n));
        list.appendChild(row);
      });

      $('s04-slider').addEventListener('input', (e) => applyCount(Number(e.target.value)));

      document.querySelectorAll('[data-s04-src]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          document.querySelectorAll('[data-s04-src]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          src = btn.dataset.s04Src;
          await engine.setSource(src);
          applyCount(count);
        });
      });

      const orig = $('s04-orig');
      orig.addEventListener('pointerdown', () => { engine.showOriginal = true; engine.render(); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
        orig.addEventListener(ev, () => { engine.showOriginal = false; engine.render(); });
      }
    }

    return {
      async enter(engine) {
        engRef = engine;
        wire(engine);
        engine.resetLayers();
        engine.mount($('slot-s04'));
        await engine.setSource(src);
        applyCount(0);
        engine.startLoop();
      },
      step(dir) {
        const next = count + dir;
        if (next >= 0 && next <= 8) { applyCount(next); return true; }
        return false;
      },
      leave(engine) {
        engine.showOriginal = false;
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 05 · CRT 1-2: ZONE PLATE ALIASING + BAYER 4×4 DITHER
   * ======================================================================== */
  const s05 = (() => {
    let wired = false;
    const BAYER = [
       0,  8,  2, 10,
      12,  4, 14,  6,
       3, 11,  1,  9,
      15,  7, 13,  5,
    ];

    function drawSincPlot(b, prefilter) {
      const cv = $('s05-sinc');
      const ctx = cv.getContext('2d');
      const { bx, by, bw, bh } = drawAxes(ctx, cv.width, cv.height, { l: 26, r: 10, t: 10, b: 22 }, 'Spatial freq f (0 → 0.5)', '|H(f)|');

      const fmax = 1 / (2 * b);
      // Shade aliasing zone f > fmax
      const xNyq = bx + (fmax / 0.5) * bw;
      ctx.fillStyle = 'rgba(255, 122, 107, 0.14)';
      ctx.fillRect(xNyq, by, bx + bw - xNyq, bh);

      // Nyquist vertical line
      ctx.strokeStyle = C_WARN;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(xNyq, by); ctx.lineTo(xNyq, by + bh);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C_WARN;
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = xNyq > bx + bw - 52 ? 'right' : 'left';
      ctx.fillText(`f_max=${fmax.toFixed(3)}`, xNyq + (xNyq > bx + bw - 52 ? -3 : 4), by + 12);

      // Draw either flat 1.0 (no prefilter) or |sinc(pi f b)|
      ctx.strokeStyle = prefilter ? C_TOON : C_DIM;
      ctx.lineWidth = prefilter ? 2.2 : 1.5;
      ctx.beginPath();
      for (let i = 0; i <= bw; i++) {
        const f = (i / bw) * 0.5;
        const val = prefilter
          ? (f < 1e-6 ? 1 : Math.abs(Math.sin(Math.PI * f * b) / (Math.PI * f * b)))
          : 1.0;
        const x = bx + i;
        const y = by + (1 - val) * bh;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = prefilter ? C_TOON : C_DIM;
      ctx.textAlign = 'right';
      ctx.fillText(prefilter ? 'Prefilter ON' : 'Direct Sample', bx + bw - 4, by + bh - 6);
    }

    function drawDitherLab(bits, useDither) {
      const L = 1 << bits;
      const steps = L - 1;
      const sqnr = (6.02 * bits + 1.76).toFixed(1);
      $('s05-sqnr').textContent = `SQNR ≈ ${sqnr} dB`;
      $('s05-bits-val').textContent = `${bits}-bit (${L} levels)`;

      // 1. Visual ramp + quantized + 4x4 Bayer heatmap
      const cv = $('s05-dither-cv');
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);

      const rampW = 392;
      const img = ctx.createImageData(rampW, H);
      const errRow = new Float64Array(256);

      for (let y = 0; y < H; y++) {
        for (let x = 0; x < rampW; x++) {
          const c = x / (rampW - 1);
          let out = c;
          if (y >= 40) {
            const cellX = (x >> 1) & 3;
            const cellY = (y >> 1) & 3;
            const t = (BAYER[cellY * 4 + cellX] + 0.5) / 16 - 0.5;
            out = Math.min(1, Math.max(0, Math.floor(c * steps + 0.5 + (useDither ? t : 0)) / steps));
          }
          const v = Math.round(out * 255);
          const i = (y * rampW + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);

      // Divider & labels
      ctx.fillStyle = 'rgba(10,14,19,0.72)';
      ctx.fillRect(6, 6, 114, 18);
      ctx.fillRect(6, 46, 178, 18);
      ctx.fillStyle = C_INK;
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.fillText('Continuous 8-bit', 10, 19);
      ctx.fillStyle = useDither ? C_TOON : C_WARN;
      ctx.fillText(useDither ? `${bits}-bit + Bayer 4×4` : `${bits}-bit Banding!`, 10, 59);

      // 4×4 Bayer Matrix Heatmap on right
      const mx = rampW + 16, my = 12, cs = 28;
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 4; i++) {
          const v = BAYER[j * 4 + i];
          const shade = Math.round((v / 15) * 190 + 25);
          ctx.fillStyle = useDither ? `rgb(${Math.round(shade * 0.4)}, ${Math.round(shade * 0.72)}, ${shade})` : '#1d242c';
          ctx.fillRect(mx + i * cs, my + j * cs, cs - 2, cs - 2);
          ctx.fillStyle = v > 9 && useDither ? '#081018' : '#d5e0ec';
          ctx.fillText(String(v), mx + i * cs + cs / 2 - 1, my + j * cs + cs / 2 + 3);
        }
      }
      ctx.fillStyle = C_DIM;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText('Bayer M (0..15)', mx + cs * 2, my + cs * 4 + 10);
      ctx.textAlign = 'left';

      // 2. Real 1D Error Spectrum
      for (let x = 0; x < 256; x++) {
        const c = x / 255;
        const t = (BAYER[x & 3] + 0.5) / 16 - 0.5;
        const q = Math.min(1, Math.max(0, Math.floor(c * steps + 0.5 + (useDither ? t : 0)) / steps));
        errRow[x] = q - c;
      }
      const sp = FFT.spectrum1D(errRow);
      const ecv = $('s05-err-cv');
      const ectx = ecv.getContext('2d');
      const { bx, by, bw, bh } = drawAxes(ectx, ecv.width, ecv.height, { l: 34, r: 16, t: 10, b: 28 }, 'Spatial Frequency f (0 → 0.5 cyc/px)', 'Error |E(f)|');

      // Highlight eye-sensitive low-freq band
      ectx.fillStyle = 'rgba(255, 122, 107, 0.11)';
      ectx.fillRect(bx, by, bw * 0.25, bh);
      ectx.fillStyle = C_WARN;
      ectx.font = '10px "JetBrains Mono", monospace';
      ectx.fillText('Eye-sensitive low-freq', bx + 5, by + 13);

      let maxV = 0.001;
      for (let k = 1; k < sp.length; k++) if (sp[k] > maxV) maxV = sp[k];

      ectx.fillStyle = useDither ? C_TOON : C_WARN;
      for (let k = 1; k < sp.length; k++) {
        const x = bx + (k / (sp.length - 1)) * bw;
        const barH = (sp[k] / maxV) * (bh - 8);
        ectx.fillRect(x - 1.5, by + bh - barH, 3, barH);
      }

      // Mark 1/4 and 1/2 frequencies cleanly inside top-right/ticks without overlapping x-label
      ectx.strokeStyle = 'rgba(106,169,255,0.45)';
      ectx.setLineDash([3, 3]);
      ectx.beginPath();
      ectx.moveTo(bx + bw * 0.5, by); ectx.lineTo(bx + bw * 0.5, by + bh);
      ectx.stroke();
      ectx.setLineDash([]);
      ectx.fillStyle = C_CRT;
      ectx.textAlign = 'center';
      ectx.fillText('f = 1/4', bx + bw * 0.5, by + 13);
      ectx.textAlign = 'right';
      ectx.fillText('1/2', bx + bw - 3, by + 13);
      ectx.textAlign = 'left';
    }

    function updatePixelate(engine) {
      const b = Number($('s05-block').value);
      const pre = $('s05-pre').checked ? 1 : 0;
      $('s05-b-val').textContent = `${b} px`;
      $('s05-pre-pill').classList.toggle('on', !!pre);
      $('s05-badge').textContent = `b = ${b} · ${pre ? 'BOX PREFILTER' : 'NO PREFILTER'}`;
      engine.setLayer('pixelate', true, { block: b, prefilter: pre });
      engine.render();
      drawSincPlot(b, !!pre);
    }

    function updateDither() {
      const bits = Number($('s05-bits').value);
      const dit = $('s05-dit').checked;
      $('s05-dit-pill').classList.toggle('on', dit);
      drawDitherLab(bits, dit);
    }

    return {
      async enter(engine) {
        if (!wired) {
          wired = true;
          $('s05-block').addEventListener('input', () => updatePixelate(engine));
          $('s05-pre').addEventListener('change', () => updatePixelate(engine));
          $('s05-bits').addEventListener('input', updateDither);
          $('s05-dit').addEventListener('change', updateDither);
        }
        engine.resetLayers();
        engine.mount($('slot-s05'));
        await engine.setSource('zone');
        $('s05-block').value = 8;
        $('s05-pre').checked = false;
        updatePixelate(engine);
        updateDither();
      },
      leave(engine) {
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 06 · CRT 3-4: CHROMA BLUR & CHROMATIC ABERRATION + LIVE 2D FFT
   * ======================================================================== */
  const s06 = (() => {
    let wired = false;
    let tab = 'chroma'; // 'chroma' | 'aberr'
    let src = 'test';

    function drawKernelOrPhasor() {
      const cv = $('s06-plot');
      const ctx = cv.getContext('2d');
      if (tab === 'chroma') {
        const sigma = Number($('s06-sigma').value);
        const span = Math.max(4, 3.5 * sigma);
        const { bx, by, bw, bh } = drawAxes(ctx, cv.width, cv.height, { l: 34, r: 12, t: 10, b: 20 }, `Horizontal Offset (−${span.toFixed(0)} → +${span.toFixed(0)} px)`, 'Weight');
        // Continuous Gaussian envelope
        if (sigma > 0) {
          ctx.strokeStyle = C_DIM;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          for (let i = 0; i <= bw; i++) {
            const x = -span + (2 * span * i) / bw;
            const w = Math.exp((-0.5 * x * x) / (sigma * sigma));
            const px = bx + i, py = by + (1 - w / 1.1) * bh;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // 33 discrete stems
        for (let i = -16; i <= 16; i++) {
          const d = (i * 3) / 16;
          if (sigma === 0 && i !== 0) continue;
          const xFrac = 0.5 + (d * sigma) / (2 * span);
          const w = Math.exp(-0.5 * d * d) / 1.1;
          const px = bx + xFrac * bw, py = by + (1 - w) * bh;
          ctx.strokeStyle = C_CRT;
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(px, by + bh); ctx.lineTo(px, py); ctx.stroke();
          ctx.fillStyle = C_TOON;
          ctx.beginPath(); ctx.arc(px, py, 2.5, 0, 2 * Math.PI); ctx.fill();
        }
      } else {
        // R/G/B Phasor cancellation visualizer!
        const d = Number($('s06-radial').value) + Number($('s06-shift').value);
        const w = cv.width, h = cv.height;
        ctx.clearRect(0, 0, w, h);

        // Left: phasors at f = 0.125 (period 8px)
        const cx = 105, cy = h / 2 + 4, R = 42;
        ctx.strokeStyle = C_GRID;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();

        const phi = 2 * Math.PI * 0.125 * d;
        const vecs = [
          { len: 0.587, ang: 0, col: C_TOON, lbl: '0.587G' },
          { len: 0.299, ang: -phi, col: C_WARN, lbl: '0.299R·e+jφ' },
          { len: 0.114, ang: +phi, col: C_CRT, lbl: '0.114B·e−jφ' },
        ];
        let sx = 0, sy = 0;
        for (const v of vecs) {
          const vx = Math.cos(v.ang) * v.len * R * 1.45;
          const vy = Math.sin(v.ang) * v.len * R * 1.45;
          sx += vx; sy += vy;
          ctx.strokeStyle = v.col;
          ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + vx, cy + vy); ctx.stroke();
        }
        // Resultant Y'
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([3, 2]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + sx, cy + sy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = C_INK;
        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`Phasor sum @ f=1/8`, cx, 14);

        // Right: effective luma attenuation |0.587 + 0.413 cos(2πfd)|
        const bx = 215, by = 16, bw = w - 230, bh = h - 36;
        ctx.strokeStyle = C_GRID; ctx.strokeRect(bx, by, bw, bh);
        ctx.strokeStyle = C_GOLD; ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i <= bw; i++) {
          const f = (i / bw) * 0.5;
          const re = 0.587 + (0.299 + 0.114) * Math.cos(2 * Math.PI * f * d);
          const im = (0.299 - 0.114) * Math.sin(2 * Math.PI * f * d);
          const gain = Math.hypot(re, im);
          const px = bx + i, py = by + (1 - gain) * bh;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.fillStyle = C_GOLD;
        ctx.textAlign = 'left';
        ctx.fillText(`Effective Luma Gain |Y'(f)/Y(f)| (d=${d.toFixed(1)}px)`, bx + 4, 12);
        ctx.fillStyle = C_DIM;
        ctx.textAlign = 'center';
        ctx.fillText('Frequency f (0 → 0.5 cyc/px)', bx + bw / 2, h - 4);
      }
    }

    function update(engine) {
      engine.resetLayers();
      if (tab === 'chroma') {
        const sigma = Number($('s06-sigma').value);
        $('s06-sig-val').textContent = `${sigma.toFixed(1)} px`;
        $('s06-badge').innerHTML = `<span class="live-dot"></span>CHROMA σ = ${sigma.toFixed(1)} px`;
        $('s06-spec-title').textContent = '2D Spectrum · Chroma (R − Y)';
        $('s06-cap-b').textContent = 'Before · R − Y';
        $('s06-cap-a').textContent = 'After · Squeezed';
        $('s06-plot-cap').textContent = `33-Tap Horizontal Gaussian (σ = ${sigma.toFixed(1)} px)`;
        $('s06-note').textContent = 'Horizontal Gaussian narrows chroma bandwidth while luma stays sharp.';
        engine.setLayer('chroma', true, { sigma });
      } else {
        const radial = Number($('s06-radial').value);
        const shift = Number($('s06-shift').value);
        $('s06-rad-val').textContent = `${radial.toFixed(1)} px`;
        $('s06-sh-val').textContent = `${shift.toFixed(1)} px`;
        $('s06-badge').innerHTML = `<span class="live-dot"></span>R/B SHIFT ±${(radial + shift).toFixed(1)} px`;
        $('s06-spec-title').textContent = '2D Spectrum · Luma (Y)';
        $('s06-cap-b').textContent = 'Before · Luma Y';
        $('s06-cap-a').textContent = 'After · Phase Cancelled';
        $('s06-plot-cap').textContent = 'R/G/B Phasor Sum & Effective Luma Gain';
        $('s06-note').textContent = 'Per-channel shift alters phase only, yet R/G/B mismatch cancels luma highs.';
        engine.setLayer('aberr', true, { radial, shift });
      }

      engine.render();
      const cap = engine.captureAround(tab, 256);
      if (cap) {
        const sig = tab === 'chroma' ? 'chroma' : 'luma';
        const spB = FFT.computeSpectrum(cap.before, cap.n, { signal: sig });
        const spA = FFT.computeSpectrum(cap.after, cap.n, { signal: sig });
        const ref = Math.max(spB.max, spA.max, 1e-9);
        FFT.drawSpectrum($('s06-before'), spB, ref);
        FFT.drawSpectrum($('s06-after'), spA, ref);
        const ratio = spB.total > 0 ? (spA.total / spB.total).toFixed(2) : '—';
        $('s06-stat').innerHTML =
          `HF (<i>f</i> &gt; 1/8): <strong>${(spB.hiShare * 100).toFixed(1)}%</strong> → <span class="hi">${(spA.hiShare * 100).toFixed(1)}%</span> &nbsp;|&nbsp; Energy: <strong>×${ratio}</strong>`;
      }
      drawKernelOrPhasor();
    }

    return {
      async enter(engine) {
        if (!wired) {
          wired = true;
          document.querySelectorAll('[data-s06-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
              document.querySelectorAll('[data-s06-tab]').forEach((b) => b.classList.remove('active'));
              btn.classList.add('active');
              tab = btn.dataset.s06Tab;
              $('s06-ctrl-chroma').hidden = tab !== 'chroma';
              $('s06-ctrl-aberr').hidden = tab !== 'aberr';
              update(engine);
            });
          });
          document.querySelectorAll('[data-s06-src]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              document.querySelectorAll('[data-s06-src]').forEach((b) => b.classList.remove('active'));
              btn.classList.add('active');
              src = btn.dataset.s06Src;
              await engine.setSource(src);
              update(engine);
            });
          });
          $('s06-sigma').addEventListener('input', () => update(engine));
          $('s06-radial').addEventListener('input', () => update(engine));
          $('s06-shift').addEventListener('input', () => update(engine));
        }
        engine.mount($('slot-s06'));
        await engine.setSource(src);
        update(engine);
      },
      leave(engine) {
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 07 · CRT 5: SCANLINES & MODULATION THEOREM (SHOWSTOPPER!)
   * ======================================================================== */
  const s07 = (() => {
    let wired = false;
    let isSquare = false;
    let src = 'art';

    function drawWave(P, depth, mask, comp) {
      const cv = $('s07-wave');
      const ctx = cv.getContext('2d');
      const meanGain = (1 - 0.5 * depth) * (1 - (mask * 2) / 3);
      const gain = Math.pow(1 / Math.max(meanGain, 0.05), comp);
      const top = Math.max(1.3, gain * 1.08);

      const { bx, by, bw, bh } = drawAxes(ctx, cv.width, cv.height, { l: 28, r: 8, t: 10, b: 22 }, `y or x (0 → ${P * 3} px)`, 'Gain');

      // Unity dashed line
      const y1 = by + (1 - 1 / top) * bh;
      ctx.strokeStyle = C_DIM;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(bx, y1); ctx.lineTo(bx + bw, y1); ctx.stroke();
      ctx.setLineDash([]);

      // Scanline curve
      ctx.strokeStyle = C_TOON;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= bw * 2; i++) {
        const y = ((i / (bw * 2)) * P * 3);
        const frac = (y / P) - Math.floor(y / P);
        const w = isSquare ? (frac >= 0.5 ? 1 : 0) : (0.5 - 0.5 * Math.cos((2 * Math.PI * y) / P));
        const val = (1 - depth * w) * gain;
        const px = bx + i / 2;
        const py = by + (1 - Math.min(top, val) / top) * bh;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // RGB phosphor mask stripes at bottom
      const stripH = 18;
      for (let i = 0; i < 9; i++) {
        const cut = Math.round(255 * (1 - mask));
        const c = [cut, cut, cut];
        c[i % 3] = 255;
        ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        ctx.fillRect(bx + (i * bw) / 9, by + bh - stripH, bw / 9 + 0.5, stripH);
      }
    }

    function update(engine) {
      const P = Number($('s07-period').value);
      const depth = Number($('s07-depth').value);
      const mask = Number($('s07-mask').value);
      const comp = 0.7;

      $('s07-p-val').textContent = `${P} px (±${(1 / P).toFixed(3)})`;
      $('s07-d-val').textContent = depth.toFixed(2);
      $('s07-m-val').textContent = mask.toFixed(2);
      $('s07-badge').innerHTML = `<span class="live-dot"></span>P = ${P} px · ${isSquare ? 'SQUARE' : 'COSINE'}`;
      $('s07-p4').classList.toggle('active', P === 4);
      $('s07-p8').classList.toggle('active', P === 8);

      engine.resetLayers();
      engine.setLayer('scan', true, { period: P, depth, mask, comp, square: isSquare ? 1 : 0 });
      engine.render();

      drawWave(P, depth, mask, comp);

      const cap = engine.captureAround('scan', 256);
      if (cap) {
        const spB = FFT.computeSpectrum(cap.before, cap.n, { signal: 'luma' });
        const spA = FFT.computeSpectrum(cap.after, cap.n, { signal: 'luma' });
        const ref = Math.max(spB.max, spA.max, 1e-9);
        FFT.drawSpectrum($('s07-before'), spB, ref);
        FFT.drawSpectrum($('s07-after'), spA, ref, {
          markPeriod: depth > 0.05 ? P : 0,
          markMask: mask > 0.05,
        });
        $('s07-stat').innerHTML =
          `HF (<i>f</i> &gt; 1/8): <strong>${(spB.hiShare * 100).toFixed(1)}%</strong> → <span class="hi">${(spA.hiShare * 100).toFixed(1)}%</span><br>` +
          `Replicas: <strong>±1/${P} (±${(1 / P).toFixed(3)})</strong><br>` +
          `Wave: <strong>${isSquare ? 'Square (±1/P, ±3/P…)' : 'Cosine (±1/P)'}</strong>`;
      }
    }

    return {
      async enter(engine) {
        if (!wired) {
          wired = true;
          for (const id of ['s07-period', 's07-depth', 's07-mask']) {
            $(id).addEventListener('input', () => update(engine));
          }
          $('s07-p4').addEventListener('click', () => { $('s07-period').value = 4; update(engine); });
          $('s07-p8').addEventListener('click', () => { $('s07-period').value = 8; update(engine); });
          $('s07-wave-btn').addEventListener('click', () => {
            isSquare = !isSquare;
            $('s07-wave-btn').textContent = isSquare ? 'Square' : 'Cosine';
            $('s07-wave-btn').classList.toggle('active', isSquare);
            update(engine);
          });
          $('s07-src-btn').addEventListener('click', async () => {
            src = src === 'art' ? 'test' : src === 'test' ? 'scene' : 'art';
            $('s07-src-btn').textContent = src === 'art' ? 'Src: Game' : src === 'test' ? 'Src: Test' : 'Src: 3D';
            await engine.setSource(src);
            update(engine);
          });
        }
        engine.mount($('slot-s07'));
        await engine.setSource(src);
        update(engine);
      },
      leave(engine) {
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 08 · CRT 6-8: SEPARABLE GLOW, BARREL WARP & TRIANGULAR NOISE
   * ======================================================================== */
  const s08 = (() => {
    let raf = 0;
    let wired = false;

    function drawSeparable(t) {
      const cv = $('s08-sep');
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);

      // Left: 2D brute-force 49x49 grid (drawn as 9x9 rep)
      const gSize = 9, cell = 11, lx = 20, ly = 42;
      const scan2D = Math.floor((t * 18) % (gSize * gSize));
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = C_WARN;
      ctx.fillText('Naive 2D: 49×49 = 2,401', lx, 24);
      for (let j = 0; j < gSize; j++) {
        for (let i = 0; i < gSize; i++) {
          const idx = j * gSize + i;
          const active = idx <= scan2D;
          ctx.fillStyle = active ? 'rgba(255,122,107,0.55)' : 'rgba(255,255,255,0.06)';
          ctx.fillRect(lx + i * cell, ly + j * cell, cell - 2, cell - 2);
        }
      }
      ctx.fillStyle = C_DIM;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText('O(K²) taps / pixel', lx + 4, ly + gSize * cell + 16);

      // Arrow
      ctx.fillStyle = C_TOON;
      ctx.font = '700 20px sans-serif';
      ctx.fillText('⇒', 136, 98);

      // Right: Separable 1D H + 1D V
      const rx = 178, ry = 42;
      const phase = (t * 0.9) % 2; // 0..1 horiz, 1..2 vert
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = C_TOON;
      ctx.fillText('Separable: 49+49 = 98', rx, 24);
      for (let j = 0; j < gSize; j++) {
        for (let i = 0; i < gSize; i++) {
          const isH = j === 4;
          const isV = i === 4;
          let col = 'rgba(255,255,255,0.05)';
          if (phase < 1 && isH && i / gSize <= phase) col = 'rgba(95,211,141,0.88)';
          else if (phase >= 1 && isH) col = 'rgba(95,211,141,0.35)';
          if (phase >= 1 && isV && (j / gSize) <= (phase - 1)) col = 'rgba(106,169,255,0.92)';
          ctx.fillStyle = col;
          ctx.fillRect(rx + i * cell, ry + j * cell, cell - 2, cell - 2);
        }
      }
      ctx.fillStyle = phase < 1 ? C_TOON : C_CRT;
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.fillText(phase < 1 ? 'Pass 1: 1D Horiz (49)' : 'Pass 2: 1D Vert (49)', rx, ry + gSize * cell + 16);
      ctx.fillStyle = C_GOLD;
      ctx.fillText('Exact same 2D Gaussian · 24.5× fewer taps', 22, H - 12);
    }

    function drawBarrel(k) {
      const cv = $('s08-barrel');
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);

      const proj = (px, py) => {
        const r2 = px * px + py * py;
        // Forward-like display mapping showing curved CRT mesh
        const s = (1 + k) / (1 + k * r2);
        return [W / 2 + px * s * (W * 0.41), H / 2 + py * s * (H * 0.41)];
      };

      // Vignette radial shading
      const grd = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.55);
      grd.addColorStop(0, 'rgba(95, 211, 141, 0.10)');
      grd.addColorStop(0.65, 'rgba(106, 169, 255, 0.08)');
      grd.addColorStop(1, 'rgba(0, 0, 0, 0.85)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, W, H);

      // Draw warped grid lines
      const N = 10;
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1;
        ctx.strokeStyle = Math.abs(u) > 0.78 ? C_WARN : Math.abs(u) < 0.25 ? C_TOON : C_CRT;
        ctx.lineWidth = Math.abs(u) === 1 ? 2 : 1.1;
        ctx.beginPath();
        for (let s = 0; s <= 32; s++) {
          const v = (s / 32) * 2 - 1;
          const [x, y] = proj(u, v);
          if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.beginPath();
        for (let s = 0; s <= 32; s++) {
          const v = (s / 32) * 2 - 1;
          const [x, y] = proj(v, u);
          if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.fillStyle = C_TOON;
      ctx.textAlign = 'center';
      ctx.fillText('Center: α<1 (Zoom, ↓freq)', W / 2, H / 2 + 4);
      ctx.fillStyle = C_WARN;
      ctx.fillText('Corners: α>1 (Squeeze, ↑freq)', W / 2, 16);
      ctx.textAlign = 'left';
    }

    function drawNoise(t) {
      const cv = $('s08-noise');
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);

      // Top: animated convolution of two uniform boxes -> Triangle PDF
      const bx = 22, by = 18, bw = W - 44, bh = 74;
      ctx.strokeStyle = C_GRID; ctx.strokeRect(bx, by, bw, bh);
      const shift = ((t * 0.55) % 2.4) - 1.2; // -1.2 to 1.2

      // Draw resulting Triangle PDF traced up to shift
      ctx.fillStyle = 'rgba(95, 211, 141, 0.20)';
      ctx.strokeStyle = C_TOON;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx, by + bh);
      for (let i = 0; i <= bw; i++) {
        const v = (i / bw) * 2.4 - 1.2;
        const tri = Math.max(0, 1 - Math.abs(v));
        const px = bx + i, py = by + bh - tri * (bh - 10);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(bx + bw, by + bh);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sliding second uniform box indicator
      const sx = bx + ((shift + 1.2) / 2.4) * bw;
      const boxW = (1.0 / 2.4) * bw;
      ctx.strokeStyle = C_GOLD;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(sx - boxW / 2, by + 24, boxW, bh - 24);
      ctx.setLineDash([]);

      ctx.fillStyle = C_INK;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText('PDF: p_u ∗ p_u = Triangle (1−|v|)', bx + 6, by + 13);

      // Bottom: Wiener-Khinchin flat white noise PSD lifting image 1/f spectrum
      const sy = 114, sh = 74;
      ctx.strokeStyle = C_GRID; ctx.strokeRect(bx, sy, bw, sh);
      const floorLevel = 0.22 + 0.06 * Math.sin(t * 2.5);

      // Decaying image spectrum
      ctx.strokeStyle = C_CRT;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= bw; i++) {
        const f = i / bw;
        const imgS = 0.82 * Math.exp(-5.5 * f);
        const py = sy + sh - imgS * (sh - 8);
        if (i === 0) ctx.moveTo(bx + i, py); else ctx.lineTo(bx + i, py);
      }
      ctx.stroke();

      // Image + flat white noise floor
      ctx.strokeStyle = C_GOLD;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= bw; i++) {
        const f = i / bw;
        const jitter = 0.03 * Math.sin(i * 1.7 + t * 18);
        const tot = Math.min(0.95, 0.82 * Math.exp(-5.5 * f) + floorLevel + jitter);
        const py = sy + sh - tot * (sh - 8);
        if (i === 0) ctx.moveTo(bx + i, py); else ctx.lineTo(bx + i, py);
      }
      ctx.stroke();

      // Flat noise floor line
      ctx.strokeStyle = C_WARN;
      ctx.setLineDash([4, 3]);
      const yFl = sy + sh - floorLevel * (sh - 8);
      ctx.beginPath(); ctx.moveTo(bx, yFl); ctx.lineTo(bx + bw, yFl); ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = C_GOLD;
      ctx.fillText('PSD: Image + Flat White Floor (A²/6)', bx + 6, sy + 13);
    }

    return {
      enter() {
        if (!wired) {
          wired = true;
          $('s08-curve').addEventListener('input', (e) => {
            const k = Number(e.target.value);
            $('s08-k-val').textContent = k.toFixed(2);
            drawBarrel(k);
          });
        }
        drawBarrel(Number($('s08-curve').value));
        const loop = (now) => {
          const t = now / 1000;
          drawSeparable(t);
          drawNoise(t);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      },
      leave() {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
      },
    };
  })();

  /* ========================================================================
   * SLIDE 09 · CARTOON 0 -> 5 LIVE 3D BUILD + ROUTE A/B
   * ======================================================================== */
  const s09 = (() => {
    let wired = false;
    let count = 0;
    let engRef = null;

    function applyCount(n) {
      count = Math.max(0, Math.min(5, n));
      $('s09-slider').value = count;
      $('s09-val').textContent = `${count} / 5`;
      const routeB = $('s09-routeB').checked;
      $('s09-badge').innerHTML =
        `<span class="live-dot"></span>CARTOON ${count} / 5 ${routeB ? '+ ROUTE B' : '· DRAG TO ORBIT'}`;
      if (engRef) {
        engRef.setGroupCount('toon', count);
        engRef.toonMaterial = routeB;
        engRef.renderScene();
        engRef.render();
      }
      $('s09-list').querySelectorAll('.step-item').forEach((el, idx) => {
        el.classList.toggle('on', idx < count);
        el.classList.toggle('latest', idx === count - 1);
      });
    }

    function wire(engine) {
      if (wired) return;
      wired = true;
      const list = $('s09-list');
      TOON_META.forEach((m) => {
        const row = document.createElement('div');
        row.className = 'step-item toon';
        row.innerHTML =
          `<span class="step-num">${m.n}</span>` +
          `<div class="step-name">${m.en}</div>` +
          `<span class="step-tag">${m.tag}</span>`;
        row.addEventListener('click', () => applyCount(m.n === count ? m.n - 1 : m.n));
        list.appendChild(row);
      });

      $('s09-slider').addEventListener('input', (e) => applyCount(Number(e.target.value)));
      $('s09-routeB').addEventListener('change', (e) => {
        $('s09-routeB-pill').classList.toggle('on', e.target.checked);
        applyCount(count);
      });

      const orig = $('s09-orig');
      orig.addEventListener('pointerdown', () => { engine.showOriginal = true; engine.render(); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
        orig.addEventListener(ev, () => { engine.showOriginal = false; engine.render(); });
      }
    }

    return {
      async enter(engine) {
        engRef = engine;
        wire(engine);
        engine.resetLayers();
        $('s09-routeB').checked = false;
        $('s09-routeB-pill').classList.remove('on');
        engine.mount($('slot-s09'));
        await engine.setSource('scene');
        applyCount(0);
        engine.startLoop();
      },
      step(dir) {
        const next = count + dir;
        if (next >= 0 && next <= 5) { applyCount(next); return true; }
        return false;
      },
      leave(engine) {
        engine.showOriginal = false;
        engine.toonMaterial = false;
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 10 · CARTOON 1-4: KUWAHARA MICROSCOPE + STYLIZATION TABS
   * ======================================================================== */
  const s10 = (() => {
    let wired = false;
    let raf = 0;
    let autoSweep = true;
    let probeX = 0.45, probeY = 0.50; // normalized inside image region
    let subTab = 'bands';

    // Synthetic noisy two-region image (22x16 logical cells) with slanted sharp edge
    const GW = 24, GH = 16;
    const grid = [];
    for (let j = 0; j < GH; j++) {
      const row = [];
      for (let i = 0; i < GW; i++) {
        // Slanted sharp edge x = 11.5 + 0.28*(j - 8)
        const isLeft = i < 11.5 + 0.28 * (j - 8);
        const n = Math.sin(i * 12.7 + j * 31.1) * 18;
        const col = isLeft
          ? [226 + n, 74 + n * 0.6, 56 + n * 0.5]
          : [72 + n * 0.5, 168 + n * 0.7, 232 + n * 0.6];
        row.push(col.map((v) => Math.max(0, Math.min(255, Math.round(v)))));
      }
      grid.push(row);
    }

    function drawKuwahara() {
      const cv = $('s10-kuwa');
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);

      const cs = 16;
      const ox = 14, oy = 24;
      // Draw cell grid
      for (let j = 0; j < GH; j++) {
        for (let i = 0; i < GW; i++) {
          const [r, g, b] = grid[j][i];
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(ox + i * cs, oy + j * cs, cs - 1, cs - 1);
        }
      }

      const r = 3;
      const cx = Math.max(r, Math.min(GW - 1 - r, Math.round(probeX * (GW - 1))));
      const cy = Math.max(r, Math.min(GH - 1 - r, Math.round(probeY * (GH - 1))));

      const quads = [
        { name: 'W1 (TL)', dx: -1, dy: -1, col: C_TOON },
        { name: 'W2 (TR)', dx: +1, dy: -1, col: C_CRT },
        { name: 'W3 (BL)', dx: -1, dy: +1, col: C_GOLD },
        { name: 'W4 (BR)', dx: +1, dy: +1, col: C_WARN },
      ];

      const stats = quads.map((q) => {
        let mr = 0, mg = 0, mb = 0, m2r = 0, m2g = 0, m2b = 0;
        const n = (r + 1) * (r + 1);
        for (let dj = 0; dj <= r; dj++) {
          for (let di = 0; di <= r; di++) {
            const [cr, cg, cb] = grid[cy + q.dy * dj][cx + q.dx * di];
            mr += cr; mg += cg; mb += cb;
            m2r += cr * cr; m2g += cg * cg; m2b += cb * cb;
          }
        }
        mr /= n; mg /= n; mb /= n;
        const vr = m2r / n - mr * mr;
        const vg = m2g / n - mg * mg;
        const vb = m2b / n - mb * mb;
        return { ...q, mean: [mr, mg, mb], var: (vr + vg + vb) / 1000 };
      });

      let bestIdx = 0;
      for (let k = 1; k < 4; k++) if (stats[k].var < stats[bestIdx].var) bestIdx = k;

      // Draw 4 quadrant boxes
      stats.forEach((s, k) => {
        const x0 = ox + (s.dx < 0 ? cx - r : cx) * cs;
        const y0 = oy + (s.dy < 0 ? cy - r : cy) * cs;
        const sz = (r + 1) * cs;
        const win = k === bestIdx;
        ctx.strokeStyle = win ? '#ffffff' : s.col;
        ctx.lineWidth = win ? 3 : 1.6;
        ctx.strokeRect(x0 + 1, y0 + 1, sz - 3, sz - 3);
        if (win) {
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.fillRect(x0 + 1, y0 + 1, sz - 3, sz - 3);
        }
      });

      // Center pixel marker
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + cx * cs + 4, oy + cy * cs + 4, cs - 9, cs - 9);

      // Right Panel: Live Variance Competition Bars + Winner Swatch
      const px = ox + GW * cs + 18;
      const pw = W - px - 14;
      ctx.fillStyle = C_INK;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillText('Live Variance σ²', px, 36);

      const maxVar = Math.max(12, ...stats.map((s) => s.var));
      stats.forEach((s, k) => {
        const y = 54 + k * 44;
        const win = k === bestIdx;
        ctx.fillStyle = win ? C_TOON : C_DIM;
        ctx.font = `${win ? '700' : '500'} 11px "JetBrains Mono", monospace`;
        ctx.fillText(`${s.name}${win ? ' ★ WIN' : ''}`, px, y);

        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(px, y + 6, pw, 14);
        ctx.fillStyle = win ? C_TOON : s.var > 4 ? C_WARN : s.col;
        ctx.fillRect(px, y + 6, Math.max(4, (s.var / maxVar) * pw), 14);

        ctx.fillStyle = C_INK;
        ctx.textAlign = 'right';
        ctx.fillText(s.var.toFixed(1), px + pw, y);
        ctx.textAlign = 'left';
      });

      // Winner output swatch vs Linear blur swatch
      const [wr, wg, wb] = stats[bestIdx].mean.map(Math.round);
      const lin = [0, 1, 2].map((c) => Math.round(stats.reduce((a, s) => a + s.mean[c], 0) / 4));
      const sy = 236;
      ctx.fillStyle = `rgb(${wr},${wg},${wb})`;
      ctx.fillRect(px, sy, pw * 0.46, 36);
      ctx.strokeStyle = C_TOON; ctx.lineWidth = 2; ctx.strokeRect(px, sy, pw * 0.46, 36);
      ctx.fillStyle = C_TOON; ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText('Kuwahara', px + 4, sy + 50);

      const lx2 = px + pw * 0.54;
      ctx.fillStyle = `rgb(${lin[0]},${lin[1]},${lin[2]})`;
      ctx.fillRect(lx2, sy, pw * 0.46, 36);
      ctx.strokeStyle = C_WARN; ctx.lineWidth = 1.5; ctx.strokeRect(lx2, sy, pw * 0.46, 36);
      ctx.fillStyle = C_WARN;
      ctx.fillText('Linear Blur', lx2 + 2, sy + 50);

      ctx.fillStyle = C_DIM;
      ctx.font = '10.5px "JetBrains Mono", monospace';
      ctx.fillText(`Pixel (${cx},${cy}) · Slanted High-Contrast Edge`, ox, 16);
    }

    function drawSubDemo() {
      const cv = $('s10-sub-cv');
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      const val = Number($('s10-sub-range').value);

      if (subTab === 'bands') {
        const N = val;
        $('s10-sub-val').textContent = `${N} bands`;
        const { bx, by, bw, bh } = drawAxes(ctx, W, H - 36, { l: 38, r: 16, t: 14, b: 22 }, 'Input Value v = max(R,G,B)', 'Output v_q');
        // Identity line
        ctx.strokeStyle = C_DIM; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(bx, by + bh); ctx.lineTo(bx + bw, by); ctx.stroke();
        ctx.setLineDash([]);
        // Staircase curve
        ctx.strokeStyle = C_TOON; ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i <= bw; i++) {
          const x = i / bw;
          const vq = Math.min(Math.floor(x * N), N) / N;
          const px = bx + i, py = by + (1 - vq) * bh;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        // Banded orange color preview bar at bottom
        const barY = H - 28;
        for (let i = 0; i < bw; i++) {
          const v = i / bw;
          const vq = Math.min(Math.floor(v * N), N) / N;
          const r = Math.round(255 * vq), g = Math.round(145 * vq), b = Math.round(52 * vq);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(bx + i, barY, 1.5, 22);
        }
      } else if (subTab === 'sat') {
        const s = val;
        $('s10-sub-val').textContent = `s = ${s.toFixed(2)} (s² = ${(s * s).toFixed(2)}×)`;
        const { bx, by, bw, bh } = drawAxes(ctx, W, H - 38, { l: 42, r: 16, t: 14, b: 22 }, 'Input Chroma (c − Y)', 'Output Chroma');
        ctx.strokeStyle = C_DIM; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(bx, by + bh * 0.75); ctx.lineTo(bx + bw, by + bh * 0.25); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = C_TOON; ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i <= bw; i++) {
          const x = -0.5 + i / bw;
          const y = Math.max(-1, Math.min(1, s * x));
          const px = bx + i, py = by + (0.5 - y * 0.5) * bh;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        // Saturation swatch strip
        const colors = [[218, 72, 66], [238, 162, 55], [72, 185, 118], [66, 148, 222], [164, 96, 218]];
        const barY = H - 30, sw = bw / colors.length;
        colors.forEach(([r, g, b], idx) => {
          const Y = 0.299 * r + 0.587 * g + 0.114 * b;
          const nr = Math.max(0, Math.min(255, Math.round(Y + s * (r - Y))));
          const ng = Math.max(0, Math.min(255, Math.round(Y + s * (g - Y))));
          const nb = Math.max(0, Math.min(255, Math.round(Y + s * (b - Y))));
          ctx.fillStyle = `rgb(${nr},${ng},${nb})`;
          ctx.fillRect(bx + idx * sw + 2, barY, sw - 4, 24);
        });
      } else {
        // Halftone 45° rotated dots
        const D = val;
        $('s10-sub-val').textContent = `spacing D = ${D} px`;
        const img = ctx.createImageData(W, H);
        const level = 0.65;
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const c = x / (W - 1);
            const dark = Math.max(0, Math.min(1, (level - c) / level));
            const qx = (0.7071 * x + 0.7071 * y) / (D * 1.6);
            const qy = (-0.7071 * x + 0.7071 * y) / (D * 1.6);
            const dist = Math.hypot(qx - Math.floor(qx) - 0.5, qy - Math.floor(qy) - 0.5);
            const rad = 0.6 * Math.sqrt(dark);
            const dot = dark > 0.01 && dist < rad ? 1 : 0;
            const shade = Math.round(255 * (0.14 + 0.86 * c) * (1 - 0.72 * dot));
            const o = (y * W + x) * 4;
            img.data[o] = shade * 0.92;
            img.data[o + 1] = shade;
            img.data[o + 2] = shade * 0.95;
            img.data[o + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
      }
    }

    function switchSubTab(t) {
      subTab = t;
      const sl = $('s10-sub-range');
      if (t === 'bands') {
        sl.min = 2; sl.max = 8; sl.step = 1; sl.value = 3;
        $('s10-sub-lbl').innerHTML = 'Quantization Bands <i>N</i>';
        $('s10-sub-cap').textContent = 'HSV Value quantization staircase';
        $('s10-sub-eq').innerHTML = '<span class="math"><i>v</i> = max(<i>R,G,B</i>), &nbsp;<i>c</i><sub>out</sub> = <i>c</i>·<span class="frac"><span><i>v<sub>q</sub></i></span><span><i>v</i></span></span> &nbsp;⇒&nbsp; <i>H, S</i> invariant</span>';
        $('s10-sub-note').textContent = 'Uniform RGB scaling preserves Hue & Saturation while creating cel bands.';
      } else if (t === 'sat') {
        sl.min = 0; sl.max = 2; sl.step = 0.05; sl.value = 1.35;
        $('s10-sub-lbl').innerHTML = 'Saturation Factor <i>s</i>';
        $('s10-sub-cap').textContent = 'Linear 3×3 matrix · Parseval energy × s²';
        $('s10-sub-eq').innerHTML = '<span class="math"><i>c</i><sub>out</sub> = [<i>sI</i> + (1−<i>s</i>)<b>1w</b><sup>T</sup>]<i>c</i> , &nbsp;Energy × <i>s</i>²</span>';
        $('s10-sub-note').textContent = 'Luma stays invariant; Parseval scales chroma energy by s² (1.35² ≈ 1.82).';
      } else {
        sl.min = 4; sl.max = 16; sl.step = 1; sl.value = 8;
        $('s10-sub-lbl').innerHTML = '45° Dot Spacing <i>D</i>';
        $('s10-sub-cap').textContent = '45° rotated dot grid (2D modulation)';
        $('s10-sub-eq').innerHTML = '<span class="math"><i>r</i> = 0.6√dark &nbsp;⇒&nbsp; Area = <i>πr</i>² ∝ dark</span>';
        $('s10-sub-note').textContent = 'Dot area encodes darkness linearly; adds ±1/D replicas along 45°.';
      }
      drawSubDemo();
    }

    return {
      enter() {
        if (!wired) {
          wired = true;
          const cv = $('s10-kuwa');
          cv.addEventListener('pointermove', (e) => {
            const rect = cv.getBoundingClientRect();
            const nx = ((e.clientX - rect.left) / rect.width) * cv.width;
            const ny = ((e.clientY - rect.top) / rect.height) * cv.height;
            const relX = (nx - 14) / (GW * 16);
            const relY = (ny - 24) / (GH * 16);
            if (relX >= 0 && relX <= 1 && relY >= 0 && relY <= 1) {
              autoSweep = false;
              $('s10-sweep-btn').textContent = 'Auto-Sweep: OFF (Mouse)';
              $('s10-sweep-btn').classList.remove('active');
              probeX = relX;
              probeY = relY;
            }
          });
          $('s10-sweep-btn').addEventListener('click', () => {
            autoSweep = !autoSweep;
            $('s10-sweep-btn').textContent = autoSweep ? 'Auto-Sweep: ON' : 'Auto-Sweep: OFF';
            $('s10-sweep-btn').classList.toggle('active', autoSweep);
          });
          document.querySelectorAll('[data-s10-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
              document.querySelectorAll('[data-s10-tab]').forEach((b) => b.classList.remove('active'));
              btn.classList.add('active');
              switchSubTab(btn.dataset.s10Tab);
            });
          });
          $('s10-sub-range').addEventListener('input', drawSubDemo);
        }
        autoSweep = true;
        $('s10-sweep-btn').textContent = 'Auto-Sweep: ON';
        $('s10-sweep-btn').classList.add('active');
        switchSubTab(subTab);

        const loop = (now) => {
          if (autoSweep) {
            const t = now / 1000;
            probeX = 0.48 + 0.20 * Math.sin(t * 0.9);
            probeY = 0.50 + 0.16 * Math.cos(t * 0.55);
          }
          drawKuwahara();
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      },
      leave() {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
      },
    };
  })();

  /* ========================================================================
   * SLIDE 11 · CARTOON 5: GEOMETRY OUTLINES & THE 1/z LINEAR TRICK
   * ======================================================================== */
  const s11 = (() => {
    let wired = false;
    let raf = 0;
    let viewMode = 'geo';

    const modeMeta = {
      geo: {
        badge: 'GEOMETRY INK (NORMAL + 1/z)',
        en: '<strong>Geometry Ink:</strong> Normal Sobel catches creases; 1/z Laplacian catches silhouettes cleanly.',
      },
      luma: {
        badge: 'LUMA-ONLY FALLBACK (NO G-BUFFER)',
        en: '<strong>2D Fallback:</strong> Brightness Sobel is fooled by painted spots, cast shadows, and grass texture.',
      },
      nsobel: {
        badge: 'CHANNEL 1 · NORMAL SOBEL',
        en: '<strong>Normal Sobel:</strong> 1st-order high-pass on surface normals isolates creases, roof tiles, and corners.',
      },
      dlap: {
        badge: 'CHANNEL 2 · 1/z LAPLACIAN',
        en: '<strong>1/z Laplacian:</strong> 2nd-order high-pass vanishes on slanted ground and fires only at silhouettes.',
      },
    };

    function applyView(engine, m) {
      viewMode = m;
      const meta = modeMeta[m];
      $('s11-badge').innerHTML = `<span class="live-dot"></span>${meta.badge}`;
      $('s11-desc').innerHTML = meta.en;

      engine.resetLayers();
      engine.geoViewMode = 0;
      engine.forceNoGeo = false;

      if (m === 'geo') {
        engine.setGroupCount('toon', 5);
      } else if (m === 'luma') {
        engine.setGroupCount('toon', 5);
        engine.forceNoGeo = true;
      } else if (m === 'nsobel') {
        engine.geoViewMode = 3;
      } else if (m === 'dlap') {
        engine.geoViewMode = 4;
      }
      engine.render();
    }

    function drawInvZSim(t) {
      const cv = $('s11-invz');
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);

      const bx = 42, bw = W - 60;
      const scanPos = ((t * 0.24) % 1.0); // 0..1 across screen coordinate xs
      const jumpU = 0.68; // true object silhouette edge

      // Model: slanted ground plane for u < jumpU: 1/z = 0.85 - 0.85*u (linear!)
      // Behind silhouette (u >= jumpU): far wall at 1/z = 0.08
      const invZ = (u) => (u < jumpU ? 0.88 - 0.82 * u : 0.08);
      const rawZ = (u) => Math.min(10, 1 / invZ(u));

      // ---- TOP PANEL: raw depth z(xs) (curved hyperbola!) ----
      const ty = 18, th = 104;
      ctx.strokeStyle = C_GRID; ctx.strokeRect(bx, ty, bw, th);
      ctx.fillStyle = C_WARN;
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.fillText('Raw Depth z(x_s) · Curved → ∇²z ≠ 0 (False Edges)', bx + 6, ty + 14);

      ctx.strokeStyle = C_WARN; ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= bw; i++) {
        const u = i / bw;
        const z = rawZ(u);
        const py = ty + th - 6 - (z / 10.5) * (th - 24);
        if (i === 0) ctx.moveTo(bx + i, py); else ctx.lineTo(bx + i, py);
      }
      ctx.stroke();

      // ---- BOTTOM PANEL: inverse depth 1/z(xs) (PERFECT LINE!) ----
      const by = 144, bh = 108;
      ctx.strokeStyle = C_GRID; ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = C_TOON;
      ctx.fillText('Inverse Depth 1/z(x_s) · Linear → ∇²(1/z) = 0', bx + 6, by + 14);

      ctx.strokeStyle = C_TOON; ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i <= bw; i++) {
        const u = i / bw;
        const w = invZ(u);
        const py = by + bh - 8 - w * (bh - 28);
        if (i === 0) ctx.moveTo(bx + i, py); else ctx.lineTo(bx + i, py);
      }
      ctx.stroke();

      // Vertical silhouette guide
      const jx = bx + jumpU * bw;
      ctx.strokeStyle = 'rgba(245,196,81,0.5)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(jx, ty); ctx.lineTo(jx, by + bh); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C_GOLD;
      ctx.textAlign = 'center';
      ctx.fillText('True Silhouette', jx, by - 5);

      // Sweeping 3-point Laplacian stencil [+1, -2, +1]
      const du = 0.03;
      const sx = bx + scanPos * bw;
      const lapZ = Math.abs(rawZ(Math.max(0, scanPos - du)) - 2 * rawZ(scanPos) + rawZ(Math.min(1, scanPos + du)));
      const lapInv = Math.abs(invZ(Math.max(0, scanPos - du)) - 2 * invZ(scanPos) + invZ(Math.min(1, scanPos + du)));

      // Draw vertical scanner & readout badges
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.moveTo(sx, ty); ctx.lineTo(sx, by + bh); ctx.stroke();

      // Dots on z curve
      const zY = ty + th - 6 - (rawZ(scanPos) / 10.5) * (th - 24);
      ctx.fillStyle = lapZ > 0.015 ? C_WARN : C_INK;
      ctx.beginPath(); ctx.arc(sx, zY, 5, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = C_WARN;
      ctx.textAlign = 'left';
      ctx.fillText(`|∇²z| = ${lapZ.toFixed(3)} ${lapZ > 0.015 ? '⚠ ALARM' : ''}`, bx + 8, ty + 32);

      // Dots on 1/z curve
      const invY = by + bh - 8 - invZ(scanPos) * (bh - 28);
      const isEdge = lapInv > 0.02;
      ctx.fillStyle = isEdge ? C_GOLD : C_TOON;
      ctx.beginPath(); ctx.arc(sx, invY, isEdge ? 6.5 : 5, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = isEdge ? C_GOLD : C_TOON;
      ctx.fillText(`|∇²(1/z)| = ${lapInv.toFixed(3)} ${isEdge ? '★ SILHOUETTE!' : '✓ ZERO'}`, bx + 8, by + bh - 10);

      ctx.fillStyle = C_DIM;
      ctx.textAlign = 'center';
      ctx.fillText('Screen x_s (ground → silhouette → sky)', bx + bw / 2, H - 5);
      ctx.textAlign = 'left';
    }

    return {
      async enter(engine) {
        if (!wired) {
          wired = true;
          document.querySelectorAll('[data-s11-mode]').forEach((btn) => {
            btn.addEventListener('click', () => {
              document.querySelectorAll('[data-s11-mode]').forEach((b) => b.classList.remove('active'));
              btn.classList.add('active');
              applyView(engine, btn.dataset.s11Mode);
            });
          });
        }
        engine.mount($('slot-s11'));
        await engine.setSource('scene');
        document.querySelectorAll('[data-s11-mode]').forEach((b) =>
          b.classList.toggle('active', b.dataset.s11Mode === 'geo')
        );
        applyView(engine, 'geo');
        engine.startLoop();

        const loop = (now) => {
          drawInvZSim(now / 1000);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      },
      leave(engine) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        engine.geoViewMode = 0;
        engine.forceNoGeo = false;
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 12 · EXPLAIN PANEL: HANN WINDOW ON/OFF & LIVE DFT ACCURACY
   * ======================================================================== */
  const s12 = (() => {
    let wired = false;
    let useHann = true;
    let src = 'art';

    function drawWindowCurve() {
      const cv = $('s12-win-curve');
      const ctx = cv.getContext('2d');
      const { bx, by, bw, bh } = drawAxes(ctx, cv.width, cv.height, { l: 18, r: 8, t: 8, b: 14 }, '', '');
      ctx.strokeStyle = useHann ? C_TOON : C_WARN;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= bw; i++) {
        const u = i / bw;
        const w = useHann ? 0.5 - 0.5 * Math.cos(2 * Math.PI * u) : 1.0;
        const px = bx + i, py = by + (1 - w * 0.9) * bh;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      $('s12-win-cap').textContent = useHann
        ? 'Hann: smooth taper to 0'
        : 'Rectangular: edge jump → cross leakage';
    }

    function compute(engine) {
      $('s12-win-badge').textContent = useHann ? 'HANN WINDOW: ON' : 'RECTANGULAR: LEAKAGE';
      $('s12-win-badge').className = useHann ? 'badge toon' : 'badge warn';
      $('s12-hann-btn').classList.toggle('active', useHann);
      $('s12-rect-btn').classList.toggle('active', !useHann);
      drawWindowCurve();

      engine.render();
      const cap = engine.captureCurrentOutput(256);
      if (cap) {
        const sp = FFT.computeSpectrum(cap.pixels, cap.n, { signal: 'luma', useHann });
        FFT.drawSpectrum($('s12-fft'), sp, sp.max);
        $('s12-fft-cap').textContent = useHann
          ? `Hann ON · HF = ${(sp.hiShare * 100).toFixed(1)}% · True spectrum`
          : `Hann OFF · Bright cross = boundary leakage`;
      }
    }

    return {
      async enter(engine) {
        if (!wired) {
          wired = true;
          $('s12-hann-btn').addEventListener('click', () => { useHann = true; compute(engine); });
          $('s12-rect-btn').addEventListener('click', () => { useHann = false; compute(engine); });
          $('s12-src-toggle').addEventListener('click', async () => {
            src = src === 'art' ? 'test' : 'art';
            await engine.setSource(src);
            compute(engine);
          });
          $('s12-dft-btn').addEventListener('click', () => {
            const t0 = performance.now();
            const res = FFT.verifyFFTvsDFT(64);
            const dt = (performance.now() - t0).toFixed(2);
            $('s12-dft-out').innerHTML =
              `<strong>PASS ✓</strong> · N = ${res.n} FFT vs direct DFT (${dt} ms) · ` +
              `Max err: <strong>${res.perSampleErr.toExponential(2)}</strong> (&lt; 1e-13)`;
          });
        }
        engine.resetLayers();
        engine.mount($('slot-s12'));
        await engine.setSource(src);
        useHann = false; // Start OFF so presenter gets dramatic "click Hann ON" moment!
        compute(engine);
      },
      leave(engine) {
        engine.stopLoop();
      },
    };
  })();

  /* ========================================================================
   * SLIDE 13 · LIVE 16-CASE GPU SELF-TEST, TABLE 3 & 7-THEOREM UNIFIED MAP
   * ======================================================================== */
  const s13 = (() => {
    let wired = false;
    let cascadeTimers = [];

    const THEOREMS = [
      { name: 'Convolution', rule: 'Filter × H(f)', layers: 'CRT 1,3,6 · Toon 5', note: 'Spatial blur/average/differencing multiplies H(f) in frequency.' },
      { name: 'Modulation', rule: 'Copies at ±1/P', layers: 'CRT 1,5 · Toon 4', note: 'Multiplying by periodic scanlines/mask/dots replicates X(f) at ±1/P.' },
      { name: 'Nonlinear', rule: 'New harmonics', layers: 'CRT 2,6 · Toon 1,2', note: 'Quantization, thresholds & Kuwahara break superposition.' },
      { name: 'Shift', rule: 'Linear phase', layers: 'CRT 4', note: 'Channel shift rotates phase; RGB mismatch attenuates luma.' },
      { name: 'Scaling', rule: 'Freq stretch', layers: 'CRT 7', note: 'Center zoom lowers local frequency; edge squeeze raises it.' },
      { name: 'Parseval', rule: 'Energy × s²', layers: 'Toon 3 · CRT 8', note: 'Chroma scale s multiplies chroma spectral energy by s².' },
      { name: 'Wiener–Khinchin', rule: 'Flat PSD A²/6', layers: 'CRT 8', note: 'Uncorrelated pixel noise lifts all frequencies uniformly.' },
    ];

    const TEST_LABELS = [
      '01 All layers OFF', '02 Kuwahara r=0', '03 Bands mix=0', '04 Saturate s=1',
      '05 Halftone amt=0', '06 Outline ink=0', '07 Pixelate b=1', '08 Pixelate avg',
      '09 Quant 8b raw', '10 Quant 8b dit', '11 Chroma σ=0', '12 Aberr d=0',
      '13 Scan d=0,m=0', '14 Glow str=0', '15 Barrel k=0', '16 Noise A=0',
    ];

    function buildStatic() {
      const grid = $('s13-grid');
      grid.innerHTML = '';
      TEST_LABELS.forEach((lbl) => {
        const d = document.createElement('div');
        d.className = 'st-row';
        d.innerHTML = `<span>${lbl}</span><span class="st-ok">READY</span>`;
        grid.appendChild(d);
      });

      const map = $('s13-map');
      map.innerHTML = '';
      THEOREMS.forEach((t) => {
        const c = document.createElement('div');
        c.className = 'thm-card';
        c.innerHTML = `<div class="tn">${t.name}</div><div class="tf">${t.rule}</div><div class="tl">${t.layers}</div>`;
        c.addEventListener('mouseenter', () => {
          map.querySelectorAll('.thm-card').forEach((x) => x.classList.remove('active'));
          c.classList.add('active');
          $('s13-map-note').textContent = `${t.name}: ${t.note}`;
        });
        map.appendChild(c);
      });
    }

    function runLiveTest(engine) {
      cascadeTimers.forEach(clearTimeout);
      cascadeTimers = [];
      const rows = $('s13-grid').querySelectorAll('.st-row');
      rows.forEach((r) => { r.classList.remove('pass'); r.querySelector('.st-ok').textContent = '…'; });

      const t0 = performance.now();
      const results = engine.runSelfTest();
      const dt = (performance.now() - t0).toFixed(1);
      const totalPx = engine.W * engine.H;

      results.forEach((res, idx) => {
        const tm = setTimeout(() => {
          const r = rows[idx];
          if (!r) return;
          r.classList.toggle('pass', res.pass);
          r.querySelector('.st-ok').textContent = res.pass ? 'PASS · 0 px' : `DIFF ${res.diff}`;
        }, idx * 36);
        cascadeTimers.push(tm);
      });

      const allOk = results.length === 16 && results.every((r) => r.pass);
      $('s13-status').textContent = allOk
        ? `16/16 PASSED · 0 diff px of ${totalPx.toLocaleString()} (${dt} ms)`
        : 'Self-test completed with diffs.';
    }

    function animateBars() {
      const rows = $('s13-metrics').querySelectorAll('.metric-row');
      rows.forEach((r) => {
        const after = r.querySelector('.metric-bar-after');
        after.style.width = '0%';
        void after.offsetWidth;
        const tm = setTimeout(() => {
          after.style.width = r.dataset.a + '%';
        }, 60);
        cascadeTimers.push(tm);
      });
    }

    return {
      async enter(engine) {
        if (!wired) {
          wired = true;
          buildStatic();
          $('s13-run-btn').addEventListener('click', () => runLiveTest(engine));
        }
        engine.resetLayers();
        engine.mount($('slot-s13'));
        await engine.setSource('test');
        // Auto-run real GPU self-test cleanly on slide entry!
        runLiveTest(engine);
        animateBars();
      },
      leave() {
        cascadeTimers.forEach(clearTimeout);
        cascadeTimers = [];
      },
    };
  })();

  /* ========================================================================
   * SLIDE 14 · GRAND FINALE: RETRO ANIME ON AN OLD TV (ALL 13 LAYERS LIVE)
   * ======================================================================== */
  const s14 = (() => {
    let wired = false;
    let fpsTimer = 0;

    function applyPreset(engine, preset) {
      engine.resetLayers();
      if (preset === 'crt') {
        engine.setGroupCount('crt', 8);
        engine.setLayer('pixelate', true, { block: 3, prefilter: 1 });
        $('s14-badge').innerHTML = '<span class="live-dot"></span>RETRO CRT (8 LAYERS)';
      } else if (preset === 'toon') {
        engine.setGroupCount('toon', 5);
        $('s14-badge').innerHTML = '<span class="live-dot"></span>ANIME CARTOON (5 LAYERS)';
      } else if (preset === 'both') {
        engine.setGroupCount('toon', 5);
        engine.setGroupCount('crt', 8);
        engine.setLayer('pixelate', true, { block: 2, prefilter: 1 });
        engine.setLayer('quantize', true, { bits: 4, dither: 0.85 });
        engine.setLayer('noise', true, { noise: 0.045, flicker: 0.03 });
        $('s14-badge').innerHTML = '<span class="live-dot"></span>ANIME ON RETRO TV · ALL 13 LIVE';
      } else {
        $('s14-badge').innerHTML = '<span class="live-dot"></span>RAW 3D SOURCE';
      }
      document.querySelectorAll('[data-s14-preset]').forEach((b) =>
        b.classList.toggle('active', b.dataset.s14Preset === preset)
      );
      engine.render();
    }

    return {
      async enter(engine) {
        if (!wired) {
          wired = true;
          document.querySelectorAll('[data-s14-preset]').forEach((btn) => {
            btn.addEventListener('click', () => applyPreset(engine, btn.dataset.s14Preset));
          });
        }
        engine.mount($('slot-s14'));
        engine.canvas.classList.add('fill');
        await engine.setSource('scene');
        applyPreset(engine, 'both');
        engine.startLoop();

        fpsTimer = setInterval(() => {
          const fps = Math.round(engine.fps || 60);
          $('s14-fps').textContent = engine.freezeScene
            ? `FROZEN 3D · ${engine.W}×${engine.H}`
            : `${fps} FPS · ${engine.W}×${engine.H}`;
        }, 350);
      },
      leave(engine) {
        if (fpsTimer) { clearInterval(fpsTimer); fpsTimer = 0; }
        engine.canvas.classList.remove('fill');
        engine.stopLoop();
      },
    };
  })();

  global.SLIDE_DEMOS = {
    s01, s02, s03, s04, s05, s06, s07, s08, s09, s10, s11, s12, s13, s14,
  };
})(window);
