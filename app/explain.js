'use strict';
/* ================================================================== *
 * 原理面板
 * 在任意一层上点"原理",面板显示三样东西:
 *   1. 这一层的卷积核、传递曲线或调制波形(按当前参数画)
 *   2. 这一层处理前的二维幅度谱
 *   3. 这一层处理后的二维幅度谱
 * 幅度谱的算法:从画面正中取一块 N×N(N 最大 512)的像素,转成一个数值
 * (亮度,或者色度 R-Y),减去平均值,乘 Hann 窗,做二维 FFT,取模。
 * FFT 是这里手写的基 2 算法,在 CPU 上算,不用任何库。
 * "处理前"是管线里排在这一层前面、已开启的各层的输出;
 * "处理后"是在它上面再运行这一层的结果(这一层没开启也会算,方便预览)。
 * 这个文件用到 index.html 里的 gl、LAYERS、targets、drawPass 等。
 * ================================================================== */

/* ---------- 基 2 FFT ---------- */
const fftPlans = {};
function fftPlan(n) {
  if (fftPlans[n]) return fftPlans[n];
  const bits = Math.log2(n);
  const rev = new Uint32Array(n);          // 位反转表:下标的二进制位倒过来
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) {
    cos[k] = Math.cos(2 * Math.PI * k / n);
    sin[k] = Math.sin(2 * Math.PI * k / n);
  }
  return (fftPlans[n] = { n, rev, cos, sin });
}

// 一维 FFT,原地计算。re、im 是实部和虚部,长度为 2 的幂。
// 先按位反转重排,再一级级做蝶形运算:长度 2 的变换合成长度 4 的,再合成 8 的……
function fft1(re, im, plan) {
  const { n, rev, cos, sin } = plan;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let s = 0; s < n; s += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step], wi = -sin[k * step];     // e^(-j2πk/size)
        const a = s + k, b = a + half;
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}

// 二维 FFT:先对每一行做一维 FFT,再对每一列做
function fft2(re, im, n) {
  const plan = fftPlan(n);
  for (let y = 0; y < n; y++) {
    fft1(re.subarray(y * n, (y + 1) * n), im.subarray(y * n, (y + 1) * n), plan);
  }
  const cr = new Float64Array(n), ci = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) { cr[y] = re[y * n + x]; ci[y] = im[y * n + x]; }
    fft1(cr, ci, plan);
    for (let y = 0; y < n; y++) { re[y * n + x] = cr[y]; im[y * n + x] = ci[y]; }
  }
}

// 由一块 n×n 的 RGBA 像素(行序同 readPixels,第一行在下)算幅度谱。
// 返回的 mag 已把零频移到正中;hiShare 是"周期短于 8 像素"的成分占总能量的比例。
const HI_FREQ = 0.125;   // 周期/像素
function spectrum(px, n, signal) {
  const re = new Float64Array(n * n), im = new Float64Array(n * n);
  let mean = 0;
  for (let y = 0; y < n; y++) {
    const row = (n - 1 - y) * n * 4;     // 翻转成第一行在上
    for (let x = 0; x < n; x++) {
      const i = row + x * 4;
      const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const v = (signal === 'chroma' ? px[i] - luma : luma) / 255;
      re[y * n + x] = v;
      mean += v;
    }
  }
  mean /= n * n;
  // 减去平均值(去掉零频),乘 Hann 窗(让边缘平滑地降到 0,避免边界的突变污染频谱)
  const win = new Float64Array(n);
  for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) re[y * n + x] = (re[y * n + x] - mean) * win[x] * win[y];
  }
  fft2(re, im, n);
  const mag = new Float32Array(n * n);
  const h = n / 2;
  let max = 0, total = 0, high = 0;
  for (let v = 0; v < n; v++) {
    for (let u = 0; u < n; u++) {
      const m = Math.hypot(re[v * n + u], im[v * n + u]);
      const su = (u + h) % n, sv = (v + h) % n;            // 移到正中
      mag[sv * n + su] = m;
      const fx = (su - h) / n, fy = (sv - h) / n;
      const f = Math.hypot(fx, fy);
      if (f * n < 1.5) continue;                           // 零频附近不计入(窗的泄漏)
      if (m > max) max = m;
      total += m * m;
      if (f > HI_FREQ) high += m * m;
    }
  }
  return { mag, max, total, hiShare: total > 0 ? high / total : 0 };
}

// 把幅度谱画成图:按分贝(对数)映射到颜色,ref 是 0 分贝对应的幅度,最低显示 -70 分贝
const RAMP = [[0, 0, 0], [28, 16, 90], [150, 30, 120], [240, 110, 40], [255, 225, 90], [255, 255, 255]];
function drawSpectrum(cv, sp, n, ref) {
  const tmp = drawSpectrum.tmp || (drawSpectrum.tmp = document.createElement('canvas'));
  tmp.width = tmp.height = n;
  const tctx = tmp.getContext('2d');
  const img = tctx.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const db = 20 * Math.log10(sp.mag[i] / ref + 1e-12);
    const t = Math.min(1, Math.max(0, 1 + db / 70)) * (RAMP.length - 1);
    const k = Math.min(RAMP.length - 2, Math.floor(t)), f = t - k;
    for (let c = 0; c < 3; c++) img.data[i * 4 + c] = RAMP[k][c] + (RAMP[k + 1][c] - RAMP[k][c]) * f;
    img.data[i * 4 + 3] = 255;
  }
  tctx.putImageData(img, 0, 0);
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tmp, 0, 0, cv.width, cv.height);
  // 十字线标出零频;虚线圆是"高频"的分界(周期 8 像素)
  ctx.strokeStyle = 'rgba(255,255,255,.28)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.arc(cv.width / 2, cv.height / 2, HI_FREQ * cv.width, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.setLineDash([]);
}

/* ---------- 画曲线用的小工具 ---------- */
const C_DIM = '#8a949e', C_LINE = '#2a3138', C_MAIN = '#5fd38d', C_ALT = '#6aa9ff', C_RED = '#ff7a6b';
const PW = 300, PH = 190;
const BOX = { x: 34, y: 12, w: PW - 46, h: PH - 44 };   // 坐标区

function plotFrame(ctx, xLabel, yLabel, xTicks, yTicks) {
  ctx.clearRect(0, 0, PW, PH);
  ctx.strokeStyle = C_LINE;
  ctx.lineWidth = 1;
  ctx.strokeRect(BOX.x + 0.5, BOX.y + 0.5, BOX.w, BOX.h);
  ctx.fillStyle = C_DIM;
  ctx.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(xLabel, BOX.x + BOX.w / 2, PH - 4);
  for (const [frac, text] of xTicks || []) ctx.fillText(text, BOX.x + frac * BOX.w, BOX.y + BOX.h + 13);
  ctx.textAlign = 'right';
  for (const [frac, text] of yTicks || []) ctx.fillText(text, BOX.x - 4, BOX.y + (1 - frac) * BOX.h + 4);
  ctx.save();
  ctx.translate(10, BOX.y + BOX.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}

// 画 y = f(x)。x 从 x0 到 x1,y 从 y0 到 y1 对应坐标区的下边到上边
function curve(ctx, f, x0, x1, y0, y1, color, dashed) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(BOX.x, BOX.y, BOX.w, BOX.h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = dashed ? 1 : 2;
  ctx.setLineDash(dashed ? [4, 4] : []);
  ctx.beginPath();
  for (let i = 0; i <= BOX.w * 2; i++) {
    const x = x0 + (x1 - x0) * i / (BOX.w * 2);
    const px = BOX.x + i / 2, py = BOX.y + (1 - (f(x) - y0) / (y1 - y0)) * BOX.h;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

// 竖线加圆头:离散的取样点
function stem(ctx, xFrac, yFrac, color) {
  const px = BOX.x + xFrac * BOX.w, base = BOX.y + BOX.h, py = BOX.y + (1 - yFrac) * BOX.h;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px, base); ctx.lineTo(px, py); ctx.stroke();
  ctx.beginPath(); ctx.arc(px, py, 3, 0, 2 * Math.PI); ctx.fill();
}

// 一个 3×3 的数字表(卷积核)
function kernelGrid(ctx, x, y, title, k) {
  const s = 26;
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      const v = k[j * 3 + i];
      ctx.fillStyle = v > 0 ? 'rgba(95,211,141,.22)' : v < 0 ? 'rgba(255,122,107,.22)' : 'rgba(255,255,255,.04)';
      ctx.fillRect(x + i * s, y + j * s, s - 2, s - 2);
      ctx.fillStyle = '#d7dde3';
      ctx.fillText(v, x + i * s + s / 2 - 1, y + j * s + s / 2 + 3);
    }
  }
  ctx.fillStyle = C_DIM;
  ctx.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText(title, x + s * 1.5 - 1, y + s * 3 + 14);
}

// 逐像素算出一张小图(用来画网点、畸变后的方格)
function pixelPlot(ctx, f) {
  const img = ctx.createImageData(PW, PH);
  for (let y = 0; y < PH; y++) {
    for (let x = 0; x < PW; x++) {
      const [r, g, b] = f(x, y);
      const i = (y * PW + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

const gauss = (x, s) => (s > 0 ? Math.exp(-0.5 * x * x / (s * s)) : (Math.abs(x) < 1e-9 ? 1 : 0));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- 每一层的说明 ----------
 * cap(v)   图的标题;v 是这一层当前的参数
 * draw     按当前参数画图
 * text     这一层在频域里做了什么
 * signal   频谱看哪个量:默认亮度;'chroma' 表示色度 R-Y
 */
const EXPLAIN = {
  kuwahara: {
    cap: (v) => `四个 ${v.radius + 1}×${v.radius + 1} 的窗口,共用中间那个像素`,
    text: '非线性滤波,没有固定的卷积核:四个窗口里选颜色最均匀(方差最小)的一个,输出它的平均色。' +
      '平坦区域的细节被平均掉,高频减少;边缘两侧各选自己那一侧的窗口,所以边缘对应的高频留了下来。',
    draw(ctx, v) {
      ctx.clearRect(0, 0, PW, PH);
      const r = v.radius, n = 2 * r + 1, s = Math.min(22, Math.floor(160 / n));
      const ox = (PW - n * s) / 2, oy = (PH - n * s) / 2;
      ctx.strokeStyle = C_LINE;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ctx.strokeRect(ox + i * s + 0.5, oy + j * s + 0.5, s, s);
      const cols = [C_MAIN, C_ALT, C_RED, '#e6c34a'];
      [[0, 0], [r, 0], [0, r], [r, r]].forEach(([i, j], k) => {
        ctx.fillStyle = cols[k]; ctx.globalAlpha = 0.16;
        ctx.fillRect(ox + i * s, oy + j * s, (r + 1) * s, (r + 1) * s);
        ctx.globalAlpha = 1; ctx.strokeStyle = cols[k]; ctx.lineWidth = 2;
        ctx.strokeRect(ox + i * s + 2 + k, oy + j * s + 2 + k, (r + 1) * s - 4 - 2 * k, (r + 1) * s - 4 - 2 * k);
      });
      ctx.lineWidth = 1;
      ctx.fillStyle = '#fff';
      ctx.fillRect(ox + r * s + s / 2 - 3, oy + r * s + s / 2 - 3, 6, 6);
    },
  },
  bands: {
    cap: (v) => `明度的传递曲线:输入 → 输出,${v.bands} 档`,
    text: '量化是逐像素的非线性映射,不看邻居。平滑的渐变被压成台阶,台阶的边界是突变,' +
      '所以频谱上会多出原图没有的高频成分。',
    draw(ctx, v) {
      plotFrame(ctx, '输入明度', '输出明度', [[0, '0'], [1, '1']], [[0, '0'], [1, '1']]);
      curve(ctx, (x) => x, 0, 1, 0, 1, C_DIM, true);
      curve(ctx, (x) => x + v.mix * (Math.min(Math.floor(x * v.bands), v.bands) / v.bands - x), 0, 1, 0, 1, C_MAIN);
    },
  },
  saturate: {
    signal: 'chroma',
    cap: (v) => `颜色离灰色的距离:输入 → 输出,斜率 = ${v.sat}`,
    text: '逐像素的线性变换:亮度不变,色度整体乘一个系数。所以色度频谱的形状不变,只是整体变亮或变暗' +
      '(看下面的总能量);亮度的频谱完全不变。这里显示的是色度 R−Y 的频谱。',
    draw(ctx, v) {
      plotFrame(ctx, '输入:原色 − 灰度', '输出', [[0, '−0.5'], [0.5, '0'], [1, '0.5']], [[0, '−1'], [0.5, '0'], [1, '1']]);
      curve(ctx, (x) => x, -0.5, 0.5, -1, 1, C_DIM, true);
      curve(ctx, (x) => v.sat * x, -0.5, 0.5, -1, 1, C_MAIN);
    },
  },
  halftone: {
    cap: (v) => `从左到右由暗到亮:点越来越小,亮于 ${v.level} 处消失(放大 2 倍)`,
    text: '画面乘以一个周期点阵,也就是调制。频谱上,在 45° 方向、离中心 1/间距 的位置出现亮点,' +
      '原图的频谱被复制到这些亮点周围。',
    draw(ctx, v) {
      pixelPlot(ctx, (x, y) => {
        const c = x / (PW - 1);
        const dark = Math.min(1, Math.max(0, (v.level - c) / Math.max(v.level, 1e-4)));
        const qx = (0.7071 * x + 0.7071 * y) / (v.size * 2), qy = (-0.7071 * x + 0.7071 * y) / (v.size * 2);
        const dist = Math.hypot(qx - Math.floor(qx) - 0.5, qy - Math.floor(qy) - 0.5);
        const radius = 0.6 * Math.sqrt(dark), aa = 0.5 / v.size;
        const m = dark > 0.001 ? 1 - smooth(radius - aa, radius + aa, dist) : 0;
        const g = 255 * c * (1 - v.amount * m);
        return [g, g, g];
      });
    },
  },
  outline: {
    cap: () => (geoTex ? '法线用 Sobel(一阶差分),1/深度 用拉普拉斯(二阶差分)' : '图片没有法线和深度:只对亮度做 Sobel'),
    text: '三个核的权重加起来都是 0:平坦处输出 0,只有变化的地方有输出,这就是高通滤波。' +
      '结果超过阈值的地方画成墨线。墨线是很细的暗线,所以处理后的频谱里高频增加。',
    draw(ctx) {
      ctx.clearRect(0, 0, PW, PH);
      kernelGrid(ctx, 12, 40, 'Sobel 横向', [-1, 0, 1, -2, 0, 2, -1, 0, 1]);
      kernelGrid(ctx, 111, 40, 'Sobel 纵向', [-1, -2, -1, 0, 0, 0, 1, 2, 1]);
      kernelGrid(ctx, 210, 40, '拉普拉斯', [0, 1, 0, 1, -4, 1, 0, 1, 0]);
    },
  },
  pixelate: {
    cap: (v) => `一行像素:每 ${v.block} 个取一个样` + (v.prefilter ? '(取块内平均)' : '(只取中间那一个)') + ',保持到下一个样',
    text: '降采样后能表示的最高频率降到"每 2 个方块一个周期",更细的成分会折叠成假的低频(混叠);' +
      '先取平均(低通)再抽样可以减轻。保持成方块又相当于和一个方波卷积,频谱上出现间隔 1/边长 的重复和暗线。',
    draw(ctx, v) {
      const b = Math.max(1, v.block), span = Math.max(48, b * 8);
      const sig = (x) => 0.5 + 0.26 * Math.sin(2 * Math.PI * x / (span * 0.62)) + 0.16 * Math.sin(2 * Math.PI * x / 5.3 + 1);
      plotFrame(ctx, '位置(像素)', '取值', [[0, '0'], [1, String(span)]], [[0, '0'], [1, '1']]);
      curve(ctx, sig, 0, span, 0, 1, C_DIM, true);
      const held = (x) => {
        const o = Math.floor(x / b) * b;
        if (!v.prefilter) return sig(Math.floor(o + 0.5 * b) + 0.5);
        let s = 0;
        for (let i = 0; i < 8; i++) s += sig(o + (i + 0.5) * b / 8);
        return s / 8;
      };
      curve(ctx, held, 0, span, 0, 1, C_MAIN);
    },
  },
  quantize: {
    cap: (v) => `传递曲线:每个通道 ${2 ** v.bits} 级`,
    text: '每个值四舍五入到最近的一级。平滑区域里误差随信号变化,形成色带。抖动在取整前加一个按 4×4 表排列的偏移,' +
      '把误差打散成细密的点阵:频谱上色带对应的低频成分减弱,在 1/4 周期/像素 的整数倍处出现规则的亮点。',
    draw(ctx, v) {
      const steps = 2 ** v.bits - 1;
      plotFrame(ctx, '输入', '输出', [[0, '0'], [1, '1']], [[0, '0'], [1, '1']]);
      curve(ctx, (x) => x, 0, 1, 0, 1, C_DIM, true);
      curve(ctx, (x) => Math.floor(x * steps + 0.5) / steps, 0, 1, 0, 1, C_MAIN);
    },
  },
  chroma: {
    signal: 'chroma',
    cap: (v) => `横向高斯核,σ = ${v.sigma} 像素,33 个取样点`,
    text: '只处理色度,只沿水平方向。高斯核的频率响应还是高斯:exp(−2π²σ²f²),频率越高衰减越多。' +
      '所以色度(这里显示 R−Y)的频谱在水平方向收窄成一条竖带,竖直方向不变;亮度的频谱不受影响。',
    draw(ctx, v) {
      const s = v.sigma, span = Math.max(4, 3.5 * s);
      plotFrame(ctx, '离中心的距离(像素)', '权重', [[0, '−' + span.toFixed(0)], [0.5, '0'], [1, span.toFixed(0)]], [[0, '0'], [1 / 1.1, '1']]);
      if (s > 0) curve(ctx, (x) => gauss(x, s), -span, span, 0, 1.1, C_DIM, true);
      for (let i = -16; i <= 16; i++) {
        const d = i * 3 / 16;
        if (s > 0 || i === 0) stem(ctx, 0.5 + d * s / (2 * span), Math.exp(-0.5 * d * d) / 1.1, C_MAIN);
      }
    },
  },
  aberr: {
    cap: (v) => `画面右边缘处的取样位置:红 +${v.radial + v.shift},绿 0,蓝 −${v.radial + v.shift} 像素`,
    text: '每个通道只是平移。平移不改变该通道的幅度谱,只改变相位:频率 f 的成分相位转过 2πf×偏移量。' +
      '但这里显示的亮度是红绿蓝的加权和,三个通道错开以后,在某些频率上相位相反、互相抵消,' +
      '所以亮度谱的高频会减弱一些,偏移越大越明显。眼睛看到的是边缘两侧的红边和蓝边。',
    draw(ctx, v) {
      const d = v.radial + v.shift, span = Math.max(4, d * 1.4);
      plotFrame(ctx, '取样位置相对当前像素的偏移(像素)', '权重', [[0, '−' + span.toFixed(0)], [0.5, '0'], [1, span.toFixed(0)]], [[0, '0'], [1 / 1.2, '1']]);
      stem(ctx, 0.5 - d / (2 * span), 1 / 1.2, C_ALT);
      stem(ctx, 0.5, 1 / 1.2 - (d === 0 ? 0.08 : 0), C_MAIN);
      stem(ctx, 0.5 + d / (2 * span), 1 / 1.2 - (d === 0 ? 0.16 : 0), C_RED);
    },
  },
  scan: {
    cap: (v) => `上:扫描线的增益随 y 变化,周期 ${v.period} 像素。下:点阵沿 x 的三色竖带`,
    text: '画面乘以周期信号,就是调制。频谱上,原图的频谱被复制到竖直方向 ±1/周期 处(扫描线),' +
      '以及水平方向 ±1/周期 及其倍数处(点阵)。周期越短,这些复制品离中心越远。',
    draw(ctx, v) {
      const P = Math.max(v.period, 2);
      const gain = Math.pow(1 / ((1 - 0.5 * v.depth) * (1 - v.mask * 2 / 3)), v.comp);
      const top = Math.max(1.2, gain * 1.05);
      plotFrame(ctx, 'y 或 x(像素)', '增益', [[0, '0'], [1, String(P * 3)]], [[0, '0'], [1 / top, '1']]);
      curve(ctx, () => 1, 0, 1, 0, top, C_DIM, true);
      curve(ctx, (y) => (1 - v.depth * (0.5 - 0.5 * Math.cos(2 * Math.PI * y / P))) * gain, 0, P * 3, 0, top, C_MAIN);
      for (let i = 0; i < 9; i++) {       // 三个周期,每个周期红绿蓝三条
        const keep = 255, cut = Math.round(255 * (1 - v.mask));
        const c = [cut, cut, cut]; c[i % 3] = keep;
        ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        ctx.fillRect(BOX.x + i * BOX.w / 9, BOX.y + BOX.h - 16, BOX.w / 9, 15);
      }
    },
  },
  glow: {
    cap: (v) => `高斯核的截面,σ = ${v.sigma} 像素(横向、纵向各做一次)`,
    text: '亮于阈值的部分被高斯模糊后加回原图。模糊是低通:加回去的几乎全是低频,' +
      '所以频谱中心附近变亮,高频基本不变,高频所占的比例下降。',
    draw(ctx, v) {
      const s = v.sigma, span = 3.5 * s;
      plotFrame(ctx, '离中心的距离(像素)', '权重', [[0, '−' + span.toFixed(0)], [0.5, '0'], [1, span.toFixed(0)]], [[0, '0'], [1 / 1.1, '1']]);
      curve(ctx, (x) => gauss(x, s), -span, span, 0, 1.1, C_MAIN);
    },
  },
  barrel: {
    cap: () => '一张方格纸经过这一层后的样子',
    text: '重采样:每个输出像素到输入的另一个位置取值,位置一般不是整数,靠插值算出。' +
      '中间被放大,那里的频率降低;四周被压缩,频率升高,太细的细节可能混叠。暗角是随位置变化的增益。',
    draw(ctx, v) {
      pixelPlot(ctx, (x, y) => {
        const px = x / PW * 2 - 1, py = y / PH * 2 - 1, r2 = px * px + py * py;
        const k = (1 + v.curve * r2) / (1 + v.curve);
        const qx = px * k, qy = py * k;
        if (Math.abs(qx) > 1 || Math.abs(qy) > 1) return [0, 0, 0];
        const gx = Math.abs(((qx + 1) * 6) % 1 - 0.5), gy = Math.abs(((qy + 1) * 4) % 1 - 0.5);
        const line = Math.max(gx, gy) > 0.46 ? 1 : 0;
        const vig = 1 - v.vignette * smooth(0.2, 1, r2 * 0.5);
        const g = (line ? 215 : 40) * vig;
        return [g * (line ? 0.45 : 1), g, g * (line ? 0.66 : 1)];
      });
    },
  },
  noise: {
    cap: (v) => `噪声取值的概率分布:三角形,范围 ±${v.noise}`,
    text: '每个像素加一个互不相关的随机数。互不相关的噪声在所有频率上能量相同(白噪声),' +
      '所以整张频谱被均匀抬高一层。普通画面的能量集中在低频,原来很暗的高频区会明显变亮。' +
      '闪烁是整幅画面的增益,只让总能量变化。',
    draw(ctx, v) {
      const a = Math.max(v.noise, 1e-3);
      plotFrame(ctx, '加到像素上的值', '概率密度', [[0, '−0.3'], [0.5, '0'], [1, '0.3']], []);
      curve(ctx, (x) => Math.max(0, 1 - Math.abs(x) / a) / a, -0.3, 0.3, 0, 1.1 / Math.max(a, 0.02), C_MAIN);
    },
  },
};

/* ---------- 面板本身 ---------- */
const exState = { sel: null, last: 0 };
const $ = (id) => document.getElementById(id);

function selectExplain(L) {
  if (exState.sel && exState.sel.ui) exState.sel.ui.card.classList.remove('sel');
  exState.sel = exState.sel === L ? null : L;       // 再点一次同一层 = 关闭
  const open = !!exState.sel;
  $('explain').hidden = !open;
  document.body.classList.toggle('explaining', open);
  if (open) {
    L.ui.card.classList.add('sel');
    $('exTitle').textContent = (L.group === 'toon' ? '卡通 ' : 'CRT ') + L.name;
    $('exConcept').textContent = L.concept;
    $('exText').textContent = EXPLAIN[L.id].text;
    explainDirty = true;
    exState.last = 0;
  }
}

// 运行管线到选中层之前,读出"处理前";再单独运行选中层,读出"处理后"
function captureAround(sel, n) {
  gl.viewport(0, 0, W, H);
  let input = srcTex, k = 0;
  for (const L of LAYERS) {
    if (L === sel) break;
    if (!L.prog || !L.enabled) continue;
    const u = layerUniforms(L);
    if (L.custom) L.custom(input, targets[k].fbo, u);
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, targets[k].fbo); drawPass(L.prog, input, u); }
    input = targets[k].tex;
    k = 1 - k;
  }
  const x0 = (W - n) >> 1, y0 = (H - n) >> 1;
  const before = new Uint8Array(n * n * 4), after = new Uint8Array(n * n * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, targets[4].fbo);
  drawPass(copyProg, input);
  gl.readPixels(x0, y0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, before);
  const u = layerUniforms(sel);
  if (sel.custom) sel.custom(input, targets[5].fbo, u);
  else { gl.bindFramebuffer(gl.FRAMEBUFFER, targets[5].fbo); drawPass(sel.prog, input, u); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, targets[5].fbo);
  gl.readPixels(x0, y0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, after);
  return { before, after };
}

function updateExplain() {
  const L = exState.sel, ex = EXPLAIN[L.id];
  const v = {};
  for (const prm of L.params) v[prm.key] = prm.value;
  ex.draw($('exPlot').getContext('2d'), v);
  $('exPlotCap').textContent = ex.cap(v);

  // 画面持续变化时(3D 场景、噪声层)用 256 的小块,算一次约 25 毫秒,不拖慢画面;
  // 静止画面用 512,约 100 毫秒,频率分辨率高一倍
  let n = exState.moving ? 256 : 512;
  while (n > Math.min(W, H)) n >>= 1;
  if (n < 16) return;
  const px = captureAround(L, n);
  const sig = ex.signal || 'luma';
  const a = spectrum(px.before, n, sig), b = spectrum(px.after, n, sig);
  const ref = Math.max(a.max, b.max, 1e-9);        // 两张图用同一个亮度标尺,才能直接比较
  drawSpectrum($('exBefore'), a, n, ref);
  drawSpectrum($('exAfter'), b, n, ref);
  const what = sig === 'chroma' ? '色度 R−Y' : '亮度';
  $('exBeforeCap').textContent = `处理前 · ${what}的幅度谱`;
  $('exAfterCap').textContent = `处理后 · ${what}的幅度谱`;
  const pct = (x) => (100 * x).toFixed(1) + '%';
  const ratio = a.total > 0 ? (b.total / a.total).toFixed(2) + ' 倍' : '—';
  $('exStat').textContent =
    `高频能量占比(周期短于 8 像素,虚线圆以外):${pct(a.hiShare)} → ${pct(b.hiShare)}\n` +
    `总能量(不含零频):处理后是处理前的 ${ratio}\n` +
    `取自画面正中 ${n} × ${n} 像素;图的中心是零频,边缘是每 2 像素一个周期;颜色按分贝显示,两张图标尺相同。`;
}

// 每帧由 index.html 的 tick() 调用。画面有变化时才重算,并且最多每 0.4 秒算一次
function explainTick(now) {
  if (!exState.sel || !srcTex || !explainDirty) return;
  if (now - exState.last < 400) return;
  exState.moving = now - exState.last < 1000;      // 距上次重算不到 1 秒:画面在持续变化
  exState.last = now;
  explainDirty = false;
  updateExplain();
}

$('exClose').addEventListener('click', () => selectExplain(exState.sel));
