'use strict';
/* ========================================================================== *
 * Hand-written Radix-2 1D / 2D FFT & Spectrum Renderer
 * Adapted directly from ../explain.js with explicit Hann window toggle
 * and direct-DFT verification for live presentation slides.
 * ========================================================================== */

(function (global) {
  const HI_FREQ = 0.125; // cycles/pixel (period < 8 px)
  const RAMP = [
    [6, 8, 16],
    [32, 18, 96],
    [152, 32, 122],
    [242, 112, 42],
    [255, 226, 92],
    [255, 255, 255],
  ];

  const plans = {};
  function fftPlan(n) {
    if (plans[n]) return plans[n];
    const bits = Math.log2(n) | 0;
    const rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      rev[i] = r;
    }
    const cos = new Float64Array(n / 2);
    const sin = new Float64Array(n / 2);
    for (let k = 0; k < n / 2; k++) {
      cos[k] = Math.cos((2 * Math.PI * k) / n);
      sin[k] = Math.sin((2 * Math.PI * k) / n);
    }
    return (plans[n] = { n, rev, cos, sin });
  }

  // In-place radix-2 1D FFT (Cooley-Tukey)
  function fft1(re, im, plan) {
    const { n, rev, cos, sin } = plan || fftPlan(re.length);
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * step];
          const wi = -sin[k * step];
          const a = s + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }

  // Separable 2D FFT (rows then columns)
  function fft2(re, im, n) {
    const plan = fftPlan(n);
    for (let y = 0; y < n; y++) {
      fft1(re.subarray(y * n, (y + 1) * n), im.subarray(y * n, (y + 1) * n), plan);
    }
    const cr = new Float64Array(n);
    const ci = new Float64Array(n);
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        cr[y] = re[y * n + x];
        ci[y] = im[y * n + x];
      }
      fft1(cr, ci, plan);
      for (let y = 0; y < n; y++) {
        re[y * n + x] = cr[y];
        im[y * n + x] = ci[y];
      }
    }
  }

  const hannCache = {};
  function getHann(n) {
    if (hannCache[n]) return hannCache[n];
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    return (hannCache[n] = w);
  }

  /**
   * Compute 2D fftshifted magnitude spectrum from an n×n RGBA Uint8Array (WebGL bottom-up row order).
   * opts: { signal: 'luma' | 'chroma', useHann: boolean, flipY: boolean }
   */
  function computeSpectrum(px, n, opts) {
    const signal = (opts && opts.signal) || 'luma';
    const useHann = opts && opts.useHann === false ? false : true;
    const flipY = opts && opts.flipY === false ? false : true;

    const re = new Float64Array(n * n);
    const im = new Float64Array(n * n);
    let mean = 0;

    for (let y = 0; y < n; y++) {
      const row = (flipY ? n - 1 - y : y) * n * 4;
      for (let x = 0; x < n; x++) {
        const i = row + x * 4;
        const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        const v = (signal === 'chroma' ? px[i] - luma : luma) / 255;
        re[y * n + x] = v;
        mean += v;
      }
    }
    mean /= n * n;

    if (useHann) {
      const win = getHann(n);
      for (let y = 0; y < n; y++) {
        const wy = win[y];
        const off = y * n;
        for (let x = 0; x < n; x++) {
          re[off + x] = (re[off + x] - mean) * win[x] * wy;
        }
      }
    } else {
      for (let i = 0; i < n * n; i++) re[i] -= mean;
    }

    fft2(re, im, n);

    const mag = new Float32Array(n * n);
    const h = n >> 1;
    let max = 0, total = 0, high = 0;
    for (let v = 0; v < n; v++) {
      const sv = (v + h) % n;
      const fy = (sv - h) / n;
      for (let u = 0; u < n; u++) {
        const m = Math.hypot(re[v * n + u], im[v * n + u]);
        const su = (u + h) % n;
        mag[sv * n + su] = m;
        const fx = (su - h) / n;
        const f = Math.hypot(fx, fy);
        if (f * n < 1.5) continue;
        if (m > max) max = m;
        total += m * m;
        if (f > HI_FREQ) high += m * m;
      }
    }

    return { mag, n, max, total, hiShare: total > 0 ? high / total : 0 };
  }

  let tmpCanvas = null;
  function drawSpectrum(cv, sp, ref, opts) {
    if (!cv || !sp) return;
    const n = sp.n;
    const refVal = Math.max(ref || sp.max, 1e-9);
    const dbFloor = (opts && opts.dbFloor) || 70;

    if (!tmpCanvas) tmpCanvas = document.createElement('canvas');
    if (tmpCanvas.width !== n || tmpCanvas.height !== n) {
      tmpCanvas.width = n;
      tmpCanvas.height = n;
    }
    const tctx = tmpCanvas.getContext('2d');
    const img = tctx.createImageData(n, n);
    const data = img.data;
    const rampLen = RAMP.length - 1;

    for (let i = 0; i < n * n; i++) {
      const db = 20 * Math.log10(sp.mag[i] / refVal + 1e-12);
      const t = Math.min(1, Math.max(0, 1 + db / dbFloor)) * rampLen;
      const k = Math.min(rampLen - 1, t | 0);
      const f = t - k;
      const c0 = RAMP[k], c1 = RAMP[k + 1];
      const o = i * 4;
      data[o] = c0[0] + (c1[0] - c0[0]) * f;
      data[o + 1] = c0[1] + (c1[1] - c0[1]) * f;
      data[o + 2] = c0[2] + (c1[2] - c0[2]) * f;
      data[o + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);

    const ctx = cv.getContext('2d');
    const cw = cv.width, ch = cv.height;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmpCanvas, 0, 0, cw, ch);

    // Subtle DC crosshairs
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cw / 2, 0); ctx.lineTo(cw / 2, ch);
    ctx.moveTo(0, ch / 2); ctx.lineTo(cw, ch / 2);
    ctx.stroke();

    // Dashed f = 1/8 circle
    if (!opts || opts.showCircle !== false) {
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, HI_FREQ * cw, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Optional markers for ±1/P replicas (Slide 7 Modulation Theorem!)
    if (opts && opts.markPeriod && opts.markPeriod >= 2) {
      const P = opts.markPeriod;
      const dy = (1 / P) * ch;
      ctx.strokeStyle = '#5fd38d';
      ctx.lineWidth = 1.6;
      for (const sgn of [-1, 1]) {
        const y = ch / 2 + sgn * dy;
        ctx.beginPath();
        ctx.arc(cw / 2, y, 7, 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.fillStyle = '#5fd38d';
      ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`+1/${P}`, cw / 2 + 10, ch / 2 - dy + 4);
      ctx.fillText(`-1/${P}`, cw / 2 + 10, ch / 2 + dy + 4);
    }

    // Optional horizontal markers for phosphor mask ±1/P
    if (opts && opts.markMask && opts.markPeriod >= 2) {
      const P = opts.markPeriod;
      const dx = (1 / P) * cw;
      ctx.strokeStyle = '#6aa9ff';
      ctx.lineWidth = 1.4;
      for (const sgn of [-1, 1]) {
        const x = cw / 2 + sgn * dx;
        ctx.beginPath();
        ctx.arc(x, ch / 2, 6, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Verify radix-2 FFT against direct O(N^2) DFT definition
  function verifyFFTvsDFT(n) {
    const N = n || 64;
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    const srcRe = new Float64Array(N);
    const srcIm = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      srcRe[i] = re[i] = Math.sin(0.37 * i + 0.4) + 0.5 * Math.cos(1.13 * i);
      srcIm[i] = im[i] = 0.25 * Math.sin(0.71 * i);
    }
    fft1(re, im);

    let maxErr = 0;
    let maxMag = 0;
    for (let k = 0; k < N; k++) {
      let dr = 0, di = 0;
      for (let j = 0; j < N; j++) {
        const ang = (-2 * Math.PI * k * j) / N;
        const c = Math.cos(ang), s = Math.sin(ang);
        dr += srcRe[j] * c - srcIm[j] * s;
        di += srcRe[j] * s + srcIm[j] * c;
      }
      const mag = Math.hypot(dr, di);
      if (mag > maxMag) maxMag = mag;
      const err = Math.hypot(re[k] - dr, im[k] - di);
      if (err > maxErr) maxErr = err;
    }
    return { n: N, maxErr, perSampleErr: maxErr / N, relErr: maxMag > 0 ? maxErr / maxMag : 0 };
  }

  // 1D positive-frequency magnitude spectrum (for Bayer dither error demo on S05)
  function spectrum1D(arr) {
    const n = arr.length;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    let mean = 0;
    for (let i = 0; i < n; i++) mean += arr[i];
    mean /= n;
    const win = getHann(n);
    for (let i = 0; i < n; i++) re[i] = (arr[i] - mean) * win[i];
    fft1(re, im);
    const half = n >> 1;
    const out = new Float32Array(half);
    for (let k = 0; k < half; k++) out[k] = Math.hypot(re[k], im[k]) / n;
    return out;
  }

  global.FFT = {
    HI_FREQ,
    fft1,
    fft2,
    computeSpectrum,
    drawSpectrum,
    verifyFFTvsDFT,
    spectrum1D,
  };
})(window);
