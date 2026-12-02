'use strict';
/* ========================================================================== *
 * Deck Controller: 1280×720 Scaling, Keyboard/Clicker Nav, Fragments,
 * Act Transitions, 14-Min Pacing Timer, Pop-Out Presenter Console (S),
 * Overview Grid (G), Defense Q&A Bank (Q), and Low-GPU Toggle (L).
 * ========================================================================== */

(function (global) {
  const $ = (id) => document.getElementById(id);
  const TOTAL_SECONDS = 14 * 60; // 14:00 target

  // Bilingual speaker notes & timing cues for Presenter Console (S) — synced with SPEAKER_NOTES.md
  const PRESENTER_NOTES = [
    {
      cue: '00:00 – 00:45 · 慢拉分屏线（停顿 2 秒看画面），切一次 Raw vs Cartoon',
      en: 'Hi everyone. My final project is Animation Filter. On the right is a live 3D scene — dragging this divider turns it into a retro CRT TV, or an anime cartoon. Game filters look like art, but take them apart and they are built from the basic signal-processing operations we studied in class.',
      cn: '大家好，我的期末项目是 Animation Filter。右边是实时 3D 场景，拉动分屏线就能变成复古 CRT 电视或动漫卡通风。游戏滤镜看起来像美术，但拆开来看，背后全是我们课上学过的基础信号处理操作。',
    },
    {
      cue: '00:45 – 01:30 · 按 → 依次弹出三张卡片',
      en: 'Filters are usually black boxes. This app opens that box in three ways: 13 independent textbook layers — 8 for CRT, 5 for cartoon; zero external libraries, servers, or AI at runtime; and a live 2D FFT viewer to verify every layer in frequency. I will walk through the pipeline, CRT, cartoon, and verification.',
      cn: '滤镜平时像个黑盒，这个应用用三点把它打开：13 个独立课本图层（8 层 CRT、5 层卡通）；运行时零第三方库、零服务器、零 AI；以及实时 2D FFT 频域验证。下面我按管线、CRT、卡通和验证的顺序演示。',
    },
    {
      cue: '01:30 – 03:00 · 依次点 Normals、1/z Depth、Test Pattern（每项停顿 1–2 秒）',
      en: 'In WebGL 2, each frame flows from left to right through cartoon and CRT passes using two ping-pong textures; disabled layers cost zero. Below, a side-chain reads back a 512-by-512 patch for CPU 2D FFT. Note that the 3D scene is only a signal source giving color, normals, and 1/z. Swap it for this 2D test pattern or any photo, and the filter chain stays identical.',
      cn: '在 WebGL 2 里，一帧画面通过两张乒乓纹理依次流过卡通和 CRT 着色器，关掉的层直接跳过；下方旁路截 512×512 块回传 CPU 算 2D FFT。3D 场景只是提供颜色、法线和 1/z 的信号源，换成这张 2D 测试图或任意照片，整条滤镜链完全不变。',
    },
    {
      cue: '03:00 – 03:50 · 慢拉滑杆 0 → 8（多留时间看画面变化），按住 Hold: Original 2 秒',
      en: 'Watch the CRT look build from zero to eight on a still frame — from pixelation and color bleed to scanlines, glow, curved glass, and light noise. Holding original shows the overall difference. Now let\'s inspect the first two layers.',
      cn: '先直接看 8 层 CRT 从 0 叠到 8 的效果——从像素化、色度模糊，到扫描线、辉光、曲屏和轻微噪点。按住原图对比一下。下面拆开看前两层。',
    },
    {
      cue: '03:50 – 04:55 · 左侧勾 Box Prefilter（停顿看波带片变化）；右侧切 Bayer 4×4（停顿看误差频谱）',
      en: 'On the left, pixelation with block size b lowers Nyquist to 1/(2b), folding fine zone-plate rings into false patterns. Turning on Box Prefilter applies a sinc low-pass first and clears up the aliasing.\n\nOn the right, 2-bit quantization creates flat bands. Turning on 4-by-4 Bayer dither keeps total error the same — look at the spectrum below: it simply shifts error from low frequencies up to 1/4 and 1/2.',
      cn: '左边像素化把奈奎斯特上限降到 1/(2b)，波带片上的高频折叠成假圆环；勾上 Box Prefilter 先做 sinc 低通平均，混叠明显消失。\n\n右边 2 比特量化会产生色带；打开 4×4 Bayer 抖动，总误差不变，看下方频谱——只是把误差从低频搬到了高频 1/4 和 1/2。',
    },
    {
      cue: '04:55 – 06:00 · 慢拖 σ 看频谱收窄，再切 CRT 4 · Aberration 停顿看相量图',
      en: 'In layer 3, analog TV gives color less bandwidth than brightness. A horizontal Gaussian on chroma squeezes only the chroma spectrum into a vertical band while luma stays sharp.\n\nIn layer 4, shifting red and blue changes only single-channel phase, not magnitude. Yet combined luma still loses highs, because the shifted RGB phases oppose each other and partially cancel.',
      cn: '第 3 层模拟电视压缩色度带宽：横向高斯低通只把色度频谱压成竖带，亮度细节保持清晰。\n\n第 4 层色差平移红蓝通道，单通道只改相位不改幅度，但合成亮度时错位的 RGB 在高频相位相反、互相抵消，导致亮度高频衰减。',
    },
    {
      cue: '06:00 – 07:00 · 指 ±1/4 绿圈 → 点 P = 8（停顿 2 秒）→ 切 Square（停顿 2 秒）',
      en: 'Scanlines multiply the image vertically by a cosine of period P, copying the spectrum to ±1/P. Watch the green circles at ±1/4: clicking P = 8 pulls those peaks halfway inward to ±1/8. Switching to Square adds ±3/P odd harmonics right away, and the RGB mask adds horizontal copies.',
      cn: '扫描线在竖直方向乘以周期 P 的余弦，把原频谱复制到 ±1/P。看右边 ±1/4 的绿圈——点 P = 8，亮点立刻向中心缩一半到 ±1/8；切成方波，马上冒出 ±3/P 奇次谐波，横向点阵则产生水平复制。',
    },
    {
      cue: '07:00 – 07:30 · 扫过三张动画图，轻拖一下 Curvature κ',
      en: 'Three quick wrap-up layers. Glow splits a 49-by-49 Gaussian into two 1D passes — 98 taps instead of 2,401, 24.5 times faster. Barrel resampling stretches the center to lower frequency and squeezes corners to raise it, plus a vignette. And summing two uniform noises gives a flat white floor by Wiener–Khinchin, with gentle flicker. Next, let\'s switch to cartoon.',
      cn: '快速过完 CRT 后三层：辉光把 49×49 高斯拆成横竖两次一维卷积，从 2401 降到 98 次采样，提速 24.5 倍；桶形畸变中心放大降频、四角压缩升频并加暗角；两均匀噪声相加成三角分布，由维纳–辛钦定理抬起平坦白噪声底。下面看卡通效果。',
    },
    {
      cue: '07:30 – 08:20 · 慢拉滑杆 0 → 5（留时间看画面），按住 Hold: Original，闪切 Route B',
      en: 'Watch the 5 cartoon layers stack on the live 3D scene — smoothing, flat bands, saturation, halftone dots, and outlines. Route A is pure post-processing on the frame and geometry buffers, so it works anywhere. Toggling Route B bakes two-tone lighting inside the 3D shader for comparison.',
      cn: '在实时 3D 场景上看 5 层卡通从 0 叠到 5：保边平滑、明暗分档、饱和度、网点和描边。主方案路线 A 是纯后处理，通用性强；切一下路线 B，是把两档光照直接写进 3D 着色器作对照。',
    },
    {
      cue: '08:20 – 09:25 · 停顿看四象限扫过红蓝边界；右侧依次点 Banding、Saturation、Halftone',
      en: 'On the left, Kuwahara compares four quadrants around each pixel and outputs the flattest one. Any quadrant crossing the edge gets high variance and loses, keeping edges sharp — and making the filter nonlinear.\n\nOn the right: banding quantizes value while keeping hue fixed; saturation scales chroma by s, scaling chroma energy by s²; and 45-degree halftone dots scale area linearly with darkness.',
      cn: '左边 Kuwahara 比较四个象限的方差，输出最均匀那一侧的均值；跨过边缘的象限方差飙高被淘汰，因此既平纹理又保边，属于非线性滤波。\n\n右边三层：分档只量化明度不偏色相；饱和度乘 s 使色度能量按 s² 变化；45 度网点让圆点面积与暗度成正比。',
    },
    {
      cue: '09:25 – 10:30 · 依次点 Luma Fallback（停顿看误报）、Normal Sobel、1/z Laplacian，切回 Geometry Ink',
      en: 'Clicking Luma Fallback shows why brightness edges fail — spots and shadows turn into noisy lines. Instead, Normal Sobel catches creases and 1/z Laplacian catches silhouettes. On the left, raw depth z curves on flat ground and triggers false edges, whereas 1/z is strictly linear on perspective planes, so its Laplacian is zero on the floor and fires only at real silhouettes.',
      cn: '点 Luma Fallback 能看到纯亮度边缘会被白点和阴影干扰。我们改用 Normal Sobel 勾折角、1/z Laplacian 勾轮廓。看左边：平地上的 z 是弯曲的，二阶差分会误报；而透视下 1/z 是线性函数，平地上拉普拉斯恒为零，只在真实轮廓触发。',
    },
    {
      cue: '10:30 – 11:55 · 扫过左侧 16/16 PASSED、右侧 5 组对比条和底部 7 条规律',
      en: 'On the left, all 16 GPU identity tests pass with zero differing pixels, and 720p cartoon runs in about 9 milliseconds on an RTX 5070 Ti. On the right, all five spectral readings match theory — scanlines 9.4% to 41.9%, Kuwahara 58.6% to 5.3%, and saturation 1.78× versus 1.82× with clamping. Below, all 13 layers reduce to 7 core course relationships.',
      cn: '左边 16 项 GPU 恒等自检全部 0 像素差异，720p 卡通帧时约 9 毫秒（RTX 5070 Ti）。右边 5 组频域实测均符合理论，比如扫描线 9.4% 升至 41.9%、饱和度 1.78 倍贴近 1.82 倍。底部将全部 13 层收束为课上的 7 条核心关系。',
    },
    {
      cue: '11:55 – 13:10 · 停顿 3 秒让观众欣赏 13 层全开画面，再做简短收尾',
      en: 'Finally, here are all 13 layers running together — anime on a retro TV. Two distinct visual styles both break down into 13 textbook signal-processing steps, measurable live in 2D FFT. A few limits: tested on one discrete GPU, no 3D anti-aliasing, and 2D images fall back to luma edges. Runtime uses zero libraries or AI; Claude assisted with code and report drafting under my direction. Thank you — happy to take questions.',
      cn: '最后是全部 13 层同开的实时画面——老电视里的动画片。两种风格都可以拆成 13 个课本信号处理步骤，并在二维频域实时验证。几点局限：目前仅测了一块独显、3D 无抗锯齿、2D 图片退回亮度描边。运行时零第三方库和 AI，开发阶段在我的指导下由 Claude 辅助生成代码与报告初稿。谢谢大家，欢迎提问！',
    },
    {
      cue: '备用页（结尾之后，问答时用）· 点 Hann Window (ON)（停顿 2 秒看十字消失）→ 点 Verify FFT vs DFT',
      en: 'On the right is our 5-stage hand-written radix-2 2D FFT pipeline. On the left, without windowing, border jumps create a bright cross. Clicking Hann Window (ON) tapers the edges to zero and clears the cross right away. Clicking Verify FFT vs DFT checks our FFT against direct O(N²) DFT live, with error under 1e-13.',
      cn: '右边是手写五步基-2 二维 FFT 流程。左边没加窗时，边界突变拉出刺眼白十字；点开 Hann Window (ON) 边缘平滑归零，十字立刻消失。再点 Verify FFT vs DFT，现场校验与直接 DFT 误差小于 1e-13。',
    }
  ];

  // All 10 Defense Q&As from study_pack/00_先看这里_上手指南.html (bilingual)
  const QA_BANK = [
    {
      q: '1. Is this a Graphics project or a Signal Processing project?',
      a: 'Signal Processing. The 3D scene is solely a dynamic signal source; all project work happens downstream: 13 textbook signal-processing layers measured in the 2D frequency domain. Replace the scene with any 2D photo and the filter chain stays identical.',
      cn: '信号处理项目。3D 场景只提供输入帧，全部工作在其后的 13 层信号处理与频谱验证，换任意 2D 图片管线无需改动。',
    },
    {
      q: '2. Why do scanlines create new bright peaks in the 2D FFT?',
      a: 'Multiplying by a vertical cosine of period P modulates the image. Spatial multiplication = spectral convolution with impulses at ±1/P, creating replicas of the spectrum at ±1/P (e.g., ±0.25 cyc/px when P = 4).',
      cn: '调制定理：时域乘以周期 P 的余弦等于频域与 ±1/P 处冲激卷积，因此原频谱被复制到竖直 ±1/P 处。',
    },
    {
      q: '3. Why does pixelation cause false rings, and how is it mitigated?',
      a: 'Block size b lowers the Nyquist limit to f_max = 1/(2b); higher frequencies fold into false low frequencies (aliasing). Averaging each block first applies a box low-pass filter H(f) = sinc(πfb) that attenuates super-Nyquist content before sampling.',
      cn: '降采样使奈奎斯特上限降为 1/(2b)，超限高频折叠混叠；先取块内均值（sinc 低通预滤波）再抽样可大幅减轻。',
    },
    {
      q: '4. Dithering adds noise — why does the image look BETTER?',
      a: 'Without dither, quantization error correlates with smooth gradients and forms low-frequency false contours that human vision detects strongly. The 4×4 Bayer offset keeps total error similar but decorrelates and shifts it into high-frequency periodic dots (multiples of 1/4 cyc/px) where the eye is insensitive.',
      cn: '总误差没有变少，但 Bayer 偏移把与信号相关的低频色带打散并搬移到人眼不敏感的高频周期点阵。',
    },
    {
      q: '5. Why use Laplacian on 1/depth instead of plain depth z?',
      a: 'Under perspective projection, a flat plane satisfies 1/z = (Nx·xs + Ny·ys + Nz)/D — strictly linear in screen coordinates. Its 2nd-order Laplacian vanishes on slanted ground and fires only at true silhouette jumps. Raw z is curved and produces false ground lines.',
      cn: '透视投影下平面上的 1/z 是屏幕坐标的一次函数，二阶差分恒为 0，斜坡地面绝不误报；直接用 z 做不到。',
    },
    {
      q: '6. Why is the Kuwahara filter classified as nonlinear?',
      a: 'Selecting the minimum-variance quadrant depends on the signal itself, so T{a + b} ≠ T{a} + T{b}. It violates superposition, cannot be represented as a single convolution kernel, and has no fixed frequency response H(f).',
      cn: '选哪个窗口取决于输入本身，不满足叠加性，因此无法写成固定卷积核，也没有固定的频率响应。',
    },
    {
      q: '7. Chromatic aberration is a pure shift — why does the luma spectrum change?',
      a: 'Each individual channel keeps its exact magnitude spectrum |X(f)| and only rotates in phase by e^(±j2πfd). However, luma Y is a weighted sum of R, G, and B; once shifted apart, opposite phases near 2πfd ≈ π partially cancel, attenuating high-frequency luma.',
      cn: '单通道平移确实只改相位不改幅度，但亮度是 R/G/B 加权和，通道错位后在高频处相位相反而互相抵消。',
    },
    {
      q: '8. How do you verify correctness?',
      a: 'Three independent checks: (1) 16-case identity self-test yields 0 differing pixels on both 2D & 3D inputs; (2) hand-written FFT matches direct DFT within 1e-13; (3) measured spectral shifts match theory (e.g., saturation 1.35× gives 1.78× chroma energy vs 1.35² = 1.82×, difference from [0,1] clamping).',
      cn: '三重验证：16 项零像素自检全通过；FFT 与直接 DFT 误差 < 1e-13；五组实测频谱读数均与理论高度吻合。',
    },
    {
      q: '9. Why multiply by a Hann window before the 2D FFT?',
      a: 'DFT assumes periodic tiling. Opposite edges of an arbitrary image patch rarely match, creating a step discontinuity that smears a bright white cross across the entire spectrum. Hann tapering to 0 removes this cross leakage at the cost of slightly wider peaks.',
      cn: 'FFT 默认周期延拓，裁块边界突变会在频谱拉出刺眼的十字泄漏线；Hann 窗平滑降到 0 以消除伪影。',
    },
    {
      q: '10. What libraries or AI tools were used?',
      a: 'Zero third-party libraries and zero AI models at runtime — all shaders, raymarched 3D scene, and radix-2 FFT are hand-written. During development, code and initial report draft were produced with Claude under the author\'s direction and explicitly disclosed in the report.',
      cn: '运行时零第三方库、零 AI 模型；开发阶段按课程规范使用 Claude 辅助生成代码与初稿，并在报告中完整声明。',
    },
  ];

  // ---- Core State ----
  const slides = Array.from(document.querySelectorAll('.slide'));
  const total = slides.length;
  let current = 0;
  let fragStep = 0;
  let engine = null;
  let notesWin = null;

  // 14-min timer
  let timerRunning = false;
  let elapsedSec = 0;
  let timerInterval = 0;

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function updateScale() {
    const padX = 16, padY = 48;
    const sw = (window.innerWidth - padX) / 1280;
    const sh = (window.innerHeight - padY) / 720;
    const scale = Math.max(0.45, Math.min(sw, sh));
    document.documentElement.style.setProperty('--scale', scale.toFixed(4));
  }

  function fireActFX(prevAct, nextAct) {
    if (prevAct === nextAct) return;
    if (nextAct === 'crt') {
      const fx = $('fxCrt');
      fx.classList.remove('fire');
      void fx.offsetWidth;
      fx.classList.add('fire');
    } else if (nextAct === 'toon') {
      const fx = $('fxToon');
      fx.classList.remove('fire');
      void fx.offsetWidth;
      fx.classList.add('fire');
    }
  }

  function updateFrags(slideEl, step) {
    const frags = slideEl.querySelectorAll('.frag');
    frags.forEach((f) => {
      const idx = Number(f.dataset.frag || 1);
      f.classList.toggle('shown', idx <= step);
    });
  }

  function maxFragOf(slideEl) {
    let m = 0;
    slideEl.querySelectorAll('.frag').forEach((f) => {
      const v = Number(f.dataset.frag || 1);
      if (v > m) m = v;
    });
    return m;
  }

  async function goTo(idx, opts) {
    const target = Math.max(0, Math.min(total - 1, idx));
    const prevSlide = slides[current];
    const nextSlide = slides[target];
    const prevAct = prevSlide.dataset.act;
    const nextAct = nextSlide.dataset.act;

    // Leave previous demo cleanly
    const prevDemo = global.SLIDE_DEMOS && global.SLIDE_DEMOS[prevSlide.id];
    if (prevDemo && prevDemo.leave) prevDemo.leave(engine);

    current = target;
    slides.forEach((s, i) => {
      s.classList.toggle('active', i === current);
      s.classList.toggle('prev', i < current);
    });

    // Show all fragments if navigating backward; start at 0 if forward
    const maxF = maxFragOf(nextSlide);
    fragStep = opts && opts.showAllFrags ? maxF : 0;
    updateFrags(nextSlide, fragStep);

    document.body.dataset.act = nextAct || 'intro';
    $('hudAct').textContent = nextSlide.dataset.actLabel || '';
    $('hudCounter').textContent = `${String(current + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    $('progSlide').style.width = `${(((current + 1) / total) * 100).toFixed(2)}%`;

    fireActFX(prevAct, nextAct);
    updateTimerDisplay();
    syncPresenterNotes();
    updateOverviewHighlight();

    // Enter new demo
    const nextDemo = global.SLIDE_DEMOS && global.SLIDE_DEMOS[nextSlide.id];
    if (nextDemo && nextDemo.enter) {
      await nextDemo.enter(engine);
    }
  }

  function next() {
    if (!timerRunning && current === 0) startTimer();
    const slideEl = slides[current];
    const maxF = maxFragOf(slideEl);
    if (fragStep < maxF) {
      fragStep++;
      updateFrags(slideEl, fragStep);
      return;
    }
    if (current < total - 1) goTo(current + 1);
  }

  function prev() {
    const slideEl = slides[current];
    if (fragStep > 0) {
      fragStep--;
      updateFrags(slideEl, fragStep);
      return;
    }
    if (current > 0) goTo(current - 1, { showAllFrags: true });
  }

  // Step slide-internal layer build via [ / ] keys (S04 CRT 0..8, S09 Cartoon 0..5)
  function stepLayer(dir) {
    const demo = global.SLIDE_DEMOS && global.SLIDE_DEMOS[slides[current].id];
    if (demo && demo.step) demo.step(dir);
  }

  // ---- 14-Minute Pacing Timer ----
  function updateTimerDisplay() {
    const el = $('hudTimer');
    el.textContent = `${formatMMSS(elapsedSec)} / 14:00`;
    const targetSec = Number(slides[current].dataset.target || TOTAL_SECONDS);
    el.classList.remove('ahead', 'behind');
    if (elapsedSec > 10) {
      if (elapsedSec > targetSec + 30) el.classList.add('behind');
      else if (elapsedSec < targetSec - 20) el.classList.add('ahead');
    }
    $('progTime').style.left = `${Math.min(100, (elapsedSec / TOTAL_SECONDS) * 100).toFixed(2)}%`;
  }

  function startTimer() {
    if (timerRunning) return;
    timerRunning = true;
    timerInterval = setInterval(() => {
      elapsedSec++;
      updateTimerDisplay();
      syncPresenterNotes();
    }, 1000);
  }

  function toggleTimer() {
    if (timerRunning) {
      timerRunning = false;
      clearInterval(timerInterval);
    } else {
      startTimer();
    }
  }

  // ---- Overview Grid (G) ----
  function buildOverview() {
    const grid = $('overviewGrid');
    grid.innerHTML = '';
    slides.forEach((s, i) => {
      const card = document.createElement('div');
      card.className = 'ov-card';
      const target = formatMMSS(Number(s.dataset.target || 0));
      card.innerHTML =
        `<div class="ov-top"><span>SLIDE ${String(i + 1).padStart(2, '0')}</span><span>→ ${target}</span></div>` +
        `<div class="ov-t">${s.dataset.title || s.id}</div>` +
        `<div class="ov-cn">${s.dataset.cn || ''}</div>`;
      card.addEventListener('click', () => {
        toggleOverview(false);
        goTo(i, { showAllFrags: true });
      });
      grid.appendChild(card);
    });
  }

  function updateOverviewHighlight() {
    $('overviewGrid').querySelectorAll('.ov-card').forEach((c, i) => {
      c.classList.toggle('current', i === current);
    });
  }

  function toggleOverview(force) {
    const m = $('modalOverview');
    const open = force !== undefined ? force : m.hidden;
    m.hidden = !open;
    if (open) {
      $('modalQA').hidden = true;
      updateOverviewHighlight();
    }
  }

  // ---- Defense Q&A Bank (Q) ----
  function buildQA() {
    const grid = $('qaGrid');
    grid.innerHTML = '';
    QA_BANK.forEach((item) => {
      const d = document.createElement('div');
      d.className = 'qa-item';
      d.innerHTML = `<div class="qa-q">${item.q}</div><div class="qa-a">${item.a}</div><div class="qa-cn">${item.cn}</div>`;
      grid.appendChild(d);
    });
  }

  function toggleQA(force) {
    const m = $('modalQA');
    const open = force !== undefined ? force : m.hidden;
    m.hidden = !open;
    if (open) $('modalOverview').hidden = true;
  }

  // ---- Pop-Out Presenter Console (S) — works 100% offline under file:// ----
  function openPresenterConsole() {
    if (notesWin && !notesWin.closed) {
      notesWin.focus();
      syncPresenterNotes();
      return;
    }
    notesWin = window.open('', 'FilterLabPresenter', 'width=760,height=540');
    if (!notesWin) return;
    notesWin.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Presenter Console · Animation Filter</title>
    <style>
      body { margin:0; padding:20px 24px; background:#0b1016; color:#eef4fa; font:15px/1.6 Inter,"Segoe UI","Microsoft YaHei",sans-serif; }
      .top { display:flex; justify-content:space-between; align-items:center; padding-bottom:12px; border-bottom:1px solid #263240; margin-bottom:16px; }
      .time { font:700 28px/1 Consolas,monospace; color:#5fd38d; }
      .idx { font:700 18px/1 Consolas,monospace; color:#6aa9ff; }
      .cue { display:inline-block; padding:4px 10px; border-radius:6px; background:#1c2938; color:#f5c451; font:600 13px/1 Consolas,monospace; margin-bottom:12px; }
      h2 { margin:0 0 8px; font-size:21px; }
      .en { font-size:16px; color:#dde8f3; margin:0 0 12px; white-space:pre-line; }
      .cn { font-size:15px; color:#8fa8c2; background:#121a24; border-left:3px solid #5fd38d; padding:10px 14px; border-radius:0 8px 8px 0; white-space:pre-line; }
      .next { margin-top:18px; padding-top:12px; border-top:1px solid #263240; font-size:13px; color:#7f90a3; }
      .btns { display:flex; gap:10px; margin-top:16px; }
      button { padding:8px 16px; border-radius:7px; border:1px solid #354658; background:#182330; color:#eef4fa; cursor:pointer; font-weight:600; }
      button:hover { border-color:#5fd38d; }
    </style></head><body>
      <div class="top"><span class="idx" id="pIdx">01 / 14</span><span class="time" id="pTime">00:00 / 14:00</span></div>
      <div class="cue" id="pCue"></div>
      <h2 id="pTitle"></h2>
      <p class="en" id="pEn"></p>
      <div class="cn" id="pCn"></div>
      <div class="next" id="pNext"></div>
      <div class="btns">
        <button id="pPrev">← Prev</button>
        <button id="pNextBtn">Next →</button>
        <button id="pTimer">Start / Pause Timer</button>
        <button id="pReset">Reset 00:00</button>
      </div>
    </body></html>`);
    notesWin.document.close();
    notesWin.document.getElementById('pPrev').onclick = () => prev();
    notesWin.document.getElementById('pNextBtn').onclick = () => next();
    notesWin.document.getElementById('pTimer').onclick = () => toggleTimer();
    notesWin.document.getElementById('pReset').onclick = () => { elapsedSec = 0; updateTimerDisplay(); syncPresenterNotes(); };
    syncPresenterNotes();
  }

  function syncPresenterNotes() {
    if (!notesWin || notesWin.closed) return;
    const doc = notesWin.document;
    const s = slides[current];
    const note = PRESENTER_NOTES[current] || { cue: '', en: '', cn: '' };
    const nextS = slides[current + 1];
    doc.getElementById('pIdx').textContent = `Slide ${String(current + 1).padStart(2, '0')} / ${total}`;
    doc.getElementById('pTime').textContent = `${formatMMSS(elapsedSec)} / 14:00`;
    doc.getElementById('pCue').textContent = note.cue;
    doc.getElementById('pTitle').textContent = `${s.dataset.title} · ${s.dataset.cn}`;
    doc.getElementById('pEn').textContent = note.en;
    doc.getElementById('pCn').textContent = note.cn;
    doc.getElementById('pNext').textContent = nextS
      ? `Up next (${String(current + 2).padStart(2, '0')}): ${nextS.dataset.title} (${nextS.dataset.cn})`
      : 'Final Slide — Thank You!';
  }

  // ---- Low-GPU / Freeze 3D Toggle (L) ----
  function toggleLowGpu() {
    if (!engine) return;
    const nextState = !engine.lowGpu;
    engine.setLowGpu(nextState);
    $('btnLowGpu').classList.toggle('active', nextState);
    $('lblLowGpu').textContent = nextState ? '3D Frozen (Safe)' : '3D Live';
  }

  // ---- Keyboard & HUD Wiring ----
  function wireControls() {
    window.addEventListener('resize', updateScale);

    $('btnNotes').addEventListener('click', openPresenterConsole);
    $('btnOverview').addEventListener('click', () => toggleOverview());
    $('closeOverview').addEventListener('click', () => toggleOverview(false));
    $('btnQA').addEventListener('click', () => toggleQA());
    $('closeQA').addEventListener('click', () => toggleQA(false));
    $('btnLowGpu').addEventListener('click', toggleLowGpu);
    $('hudTimer').addEventListener('click', toggleTimer);
    $('btnFull').addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
      else document.exitFullscreen?.();
    });

    // Click outside modal panel to close
    for (const mid of ['modalOverview', 'modalQA']) {
      $(mid).addEventListener('click', (e) => {
        if (e.target === $(mid)) $(mid).hidden = true;
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        if (e.key !== 'Escape') return;
      }
      if (e.key === 'Escape') {
        if (!$('modalOverview').hidden) { toggleOverview(false); return; }
        if (!$('modalQA').hidden) { toggleQA(false); return; }
        toggleOverview(true);
        return;
      }
      if (!$('modalOverview').hidden || !$('modalQA').hidden) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        prev();
      } else if (e.key === ']') {
        stepLayer(+1);
      } else if (e.key === '[') {
        stepLayer(-1);
      } else if (e.key === 'g' || e.key === 'G') {
        toggleOverview();
      } else if (e.key === 'q' || e.key === 'Q') {
        toggleQA();
      } else if (e.key === 's' || e.key === 'S') {
        openPresenterConsole();
      } else if (e.key === 't' || e.key === 'T') {
        toggleTimer();
      } else if (e.key === 'l' || e.key === 'L') {
        toggleLowGpu();
      } else if (e.key === 'f' || e.key === 'F') {
        $('btnFull').click();
      } else if (e.key === 'Home') {
        goTo(0);
      } else if (e.key === 'End') {
        // End 跳到结尾页;它后面还有一张备用页(FFT 与加窗),按 → 才会翻到
        goTo(Math.max(0, slides.findIndex((s) => s.id === 's14')), { showAllFrags: true });
      }
    });
  }

  // ---- Boot ----
  function initialSlideFromHash() {
    const h = (location.hash || '').replace(/^#/, '');
    const m = h.match(/^s?(\d+)$/i);
    if (!m) return { idx: 0, showAllFrags: false };
    const n = Math.max(1, Math.min(total, Number(m[1])));
    return { idx: n - 1, showAllFrags: true };
  }

  window.addEventListener('DOMContentLoaded', () => {
    updateScale();
    engine = new global.FilterLabEngine();
    buildOverview();
    buildQA();
    wireControls();
    const init = initialSlideFromHash();
    goTo(init.idx, { showAllFrags: init.showAllFrags });
    global.DECK = { goTo, next, prev, toggleOverview, toggleQA, openPresenterConsole, engine };
  });
})(window);
