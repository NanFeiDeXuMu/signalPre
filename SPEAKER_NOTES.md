# Animation Filter · 演讲稿（极简口语版 · 留白给演示）

> 节奏留白版：每页只讲核心一句或两三句，多留时间让观众看实时画面与频谱变化。定稿后可一键同步回 `deck.js`。

---

## Slide 01 · Animation Filter（封面与开场）
- **Cue:** `00:00 – 00:45` ｜ 慢拉分屏线（停顿 2 秒看画面），切一次 `Raw vs Cartoon`

**EN:**
Hi everyone. My final project is Animation Filter. On the right is a live 3D scene — dragging this divider turns it into a retro CRT TV, or an anime cartoon. Game filters look like art, but take them apart and they are built from the basic signal-processing operations we studied in class.

**CN:**
大家好，我的期末项目是 Animation Filter。右边是实时 3D 场景，拉动分屏线就能变成复古 CRT 电视或动漫卡通风。游戏滤镜看起来像美术，但拆开来看，背后全是我们课上学过的基础信号处理操作。

---

## Slide 02 · Opening the Filter Black Box（项目立意）
- **Cue:** `00:45 – 01:30` ｜ 按 `→` 依次弹出三张卡片

**EN:**
Filters are usually black boxes. This app opens that box in three ways: 13 independent textbook layers — 8 for CRT, 5 for cartoon; zero external libraries, servers, or AI at runtime; and a live 2D FFT viewer to verify every layer in frequency. I will walk through the pipeline, CRT, cartoon, and verification.

**CN:**
滤镜平时像个黑盒，这个应用用三点把它打开：13 个独立课本图层（8 层 CRT、5 层卡通）；运行时零第三方库、零服务器、零 AI；以及实时 2D FFT 频域验证。下面我按管线、CRT、卡通和验证的顺序演示。

---

## Slide 03 · Ping-Pong Pipeline & Dual Sources（系统管线）
- **Cue:** `01:30 – 03:00` ｜ 依次点 `Normals`、`1/z Depth`、`Test Pattern`（每项停顿 1–2 秒）

**EN:**
In WebGL 2, each frame flows from left to right through cartoon and CRT passes using two ping-pong textures; disabled layers cost zero. Below, a side-chain reads back a 512-by-512 patch for CPU 2D FFT. Note that the 3D scene is only a signal source giving color, normals, and `1/z`. Swap it for this 2D test pattern or any photo, and the filter chain stays identical.

**CN:**
在 WebGL 2 里，一帧画面通过两张乒乓纹理依次流过卡通和 CRT 着色器，关掉的层直接跳过；下方旁路截 512×512 块回传 CPU 算 2D FFT。3D 场景只是提供颜色、法线和 `1/z` 的信号源，换成这张 2D 测试图或任意照片，整条滤镜链完全不变。

---

## Slide 04 · Retro CRT: 0 → 8 Live Build（CRT 逐层演示）
- **Cue:** `03:00 – 03:50` ｜ 慢拉滑杆 `0 → 8`（多留时间看画面变化），按住 `Hold: Original` 2 秒

**EN:**
Watch the CRT look build from zero to eight on a still frame — from pixelation and color bleed to scanlines, glow, curved glass, and light noise. Holding original shows the overall difference. Now let's inspect the first two layers.

**CN:**
先直接看 8 层 CRT 从 0 叠到 8 的效果——从像素化、色度模糊，到扫描线、辉光、曲屏和轻微噪点。按住原图对比一下。下面拆开看前两层。

---

## Slide 05 · CRT 1–2: Aliasing & Bayer Dither（混叠与抖动）
- **Cue:** `03:50 – 04:55` ｜ 左侧勾 `Box Prefilter`（停顿看波带片变化）；右侧切 `Bayer 4×4`（停顿看误差频谱）

**EN:**
On the left, pixelation with block size `b` lowers Nyquist to `1/(2b)`, folding fine zone-plate rings into false patterns. Turning on `Box Prefilter` applies a sinc low-pass first and clears up the aliasing.

On the right, 2-bit quantization creates flat bands. Turning on 4-by-4 Bayer dither keeps total error the same — look at the spectrum below: it simply shifts error from low frequencies up to `1/4` and `1/2`.

**CN:**
左边像素化把奈奎斯特上限降到 `1/(2b)`，波带片上的高频折叠成假圆环；勾上 `Box Prefilter` 先做 sinc 低通平均，混叠明显消失。

右边 2 比特量化会产生色带；打开 4×4 Bayer 抖动，总误差不变，看下方频谱——只是把误差从低频搬到了高频 `1/4` 和 `1/2`。

---

## Slide 06 · CRT 3–4: Chroma Low-Pass & Phase Shift（色度低通与色差）
- **Cue:** `04:55 – 06:00` ｜ 慢拖 `σ` 看频谱收窄，再切 `CRT 4 · Aberration` 停顿看相量图

**EN:**
In layer 3, analog TV gives color less bandwidth than brightness. A horizontal Gaussian on chroma squeezes only the chroma spectrum into a vertical band while luma stays sharp.

In layer 4, shifting red and blue changes only single-channel phase, not magnitude. Yet combined luma still loses highs, because the shifted RGB phases oppose each other and partially cancel.

**CN:**
第 3 层模拟电视压缩色度带宽：横向高斯低通只把色度频谱压成竖带，亮度细节保持清晰。

第 4 层色差平移红蓝通道，单通道只改相位不改幅度，但合成亮度时错位的 RGB 在高频相位相反、互相抵消，导致亮度高频衰减。

---

## Slide 07 · CRT 5: Scanlines & Modulation Theorem（扫描线与调制）
- **Cue:** `06:00 – 07:00` ｜ 指 `±1/4` 绿圈 → 点 `P = 8`（停顿 2 秒）→ 切 `Square`（停顿 2 秒）

**EN:**
Scanlines multiply the image vertically by a cosine of period `P`, copying the spectrum to `±1/P`. Watch the green circles at `±1/4`: clicking `P = 8` pulls those peaks halfway inward to `±1/8`. Switching to `Square` adds `±3/P` odd harmonics right away, and the RGB mask adds horizontal copies.

**CN:**
扫描线在竖直方向乘以周期 `P` 的余弦，把原频谱复制到 `±1/P`。看右边 `±1/4` 的绿圈——点 `P = 8`，亮点立刻向中心缩一半到 `±1/8`；切成方波，马上冒出 `±3/P` 奇次谐波，横向点阵则产生水平复制。

---

## Slide 08 · CRT 6–8: Glow, Barrel & White Noise（辉光、畸变与噪声）
- **Cue:** `07:00 – 07:30` ｜ 扫过三张动画图，轻拖一下 `Curvature κ`

**EN:**
Three quick wrap-up layers. Glow splits a 49-by-49 Gaussian into two 1D passes — 98 taps instead of 2,401, 24.5 times faster. Barrel resampling stretches the center to lower frequency and squeezes corners to raise it, plus a vignette. And summing two uniform noises gives a flat white floor by Wiener–Khinchin, with gentle flicker. Next, let's switch to cartoon.

**CN:**
快速过完 CRT 后三层：辉光把 49×49 高斯拆成横竖两次一维卷积，从 2401 降到 98 次采样，提速 24.5 倍；桶形畸变中心放大降频、四角压缩升频并加暗角；两均匀噪声相加成三角分布，由维纳–辛钦定理抬起平坦白噪声底。下面看卡通效果。

---

## Slide 09 · Anime Cartoon: 0 → 5 Live Build（卡通逐层演示）
- **Cue:** `07:30 – 08:20` ｜ 慢拉滑杆 `0 → 5`（留时间看画面），按住 `Hold: Original`，闪切 `Route B`

**EN:**
Watch the 5 cartoon layers stack on the live 3D scene — smoothing, flat bands, saturation, halftone dots, and outlines. Route A is pure post-processing on the frame and geometry buffers, so it works anywhere. Toggling Route B bakes two-tone lighting inside the 3D shader for comparison.

**CN:**
在实时 3D 场景上看 5 层卡通从 0 叠到 5：保边平滑、明暗分档、饱和度、网点和描边。主方案路线 A 是纯后处理，通用性强；切一下路线 B，是把两档光照直接写进 3D 着色器作对照。

---

## Slide 10 · Cartoon 1–4: Kuwahara & Stylization（保边滤波与风格化）
- **Cue:** `08:20 – 09:25` ｜ 停顿看四象限扫过红蓝边界；右侧依次点 `Banding`、`Saturation`、`Halftone`

**EN:**
On the left, Kuwahara compares four quadrants around each pixel and outputs the flattest one. Any quadrant crossing the edge gets high variance and loses, keeping edges sharp — and making the filter nonlinear.

On the right: banding quantizes value while keeping hue fixed; saturation scales chroma by `s`, scaling chroma energy by `s²`; and 45-degree halftone dots scale area linearly with darkness.

**CN:**
左边 Kuwahara 比较四个象限的方差，输出最均匀那一侧的均值；跨过边缘的象限方差飙高被淘汰，因此既平纹理又保边，属于非线性滤波。

右边三层：分档只量化明度不偏色相；饱和度乘 `s` 使色度能量按 `s²` 变化；45 度网点让圆点面积与暗度成正比。

---

## Slide 11 · Cartoon 5: Geometry Outlines & 1/z（几何描边与 1/z）
- **Cue:** `09:25 – 10:30` ｜ 依次点 `Luma Fallback`（停顿看误报）、`Normal Sobel`、`1/z Laplacian`，切回 `Geometry Ink`

**EN:**
Clicking `Luma Fallback` shows why brightness edges fail — spots and shadows turn into noisy lines. Instead, `Normal Sobel` catches creases and `1/z Laplacian` catches silhouettes. On the left, raw depth `z` curves on flat ground and triggers false edges, whereas `1/z` is strictly linear on perspective planes, so its Laplacian is zero on the floor and fires only at real silhouettes.

**CN:**
点 `Luma Fallback` 能看到纯亮度边缘会被白点和阴影干扰。我们改用 `Normal Sobel` 勾折角、`1/z Laplacian` 勾轮廓。看左边：平地上的 `z` 是弯曲的，二阶差分会误报；而透视下 `1/z` 是线性函数，平地上拉普拉斯恒为零，只在真实轮廓触发。

---

## Slide 12 · Spectral Engine: 2D FFT & Hann Window（2D FFT 与加窗）
- **Cue:** `10:30 – 11:20` ｜ 点 `Hann Window (ON)`（停顿 2 秒看十字消失）→ 点 `Verify FFT vs DFT`

**EN:**
On the right is our 5-stage hand-written radix-2 2D FFT pipeline. On the left, without windowing, border jumps create a bright cross. Clicking `Hann Window (ON)` tapers the edges to zero and clears the cross right away. Clicking `Verify FFT vs DFT` checks our FFT against direct `O(N²)` DFT live, with error under `1e-13`.

**CN:**
右边是手写五步基-2 二维 FFT 流程。左边没加窗时，边界突变拉出刺眼白十字；点开 `Hann Window (ON)` 边缘平滑归零，十字立刻消失。再点 `Verify FFT vs DFT`，现场校验与直接 DFT 误差小于 `1e-13`。

---

## Slide 13 · Verification, Results & Unified Map（验证与大一统）
- **Cue:** `11:20 – 12:45` ｜ 扫过左侧 `16/16 PASSED`、右侧 5 组对比条和底部 7 条规律

**EN:**
On the left, all 16 GPU identity tests pass with zero differing pixels, and 720p cartoon runs in about 9 milliseconds on an RTX 5070 Ti. On the right, all five spectral readings match theory — scanlines 9.4% to 41.9%, Kuwahara 58.6% to 5.3%, and saturation `1.78×` versus `1.82×` with clamping. Below, all 13 layers reduce to 7 core course relationships.

**CN:**
左边 16 项 GPU 恒等自检全部 0 像素差异，720p 卡通帧时约 9 毫秒（RTX 5070 Ti）。右边 5 组频域实测均符合理论，比如扫描线 9.4% 升至 41.9%、饱和度 1.78 倍贴近 1.82 倍。底部将全部 13 层收束为课上的 7 条核心关系。

---

## Slide 14 · Live Finale: Anime on Retro TV（终场与结语）
- **Cue:** `12:45 – 14:00` ｜ 停顿 3 秒让观众欣赏 13 层全开画面，再做简短收尾

**EN:**
Finally, here are all 13 layers running together — anime on a retro TV. Two distinct visual styles both break down into 13 textbook signal-processing steps, measurable live in 2D FFT. A few limits: tested on one discrete GPU, no 3D anti-aliasing, and 2D images fall back to luma edges. Runtime uses zero libraries or AI; Claude assisted with code and report drafting under my direction. Thank you — happy to take questions.

**CN:**
最后是全部 13 层同开的实时画面——老电视里的动画片。两种风格都可以拆成 13 个课本信号处理步骤，并在二维频域实时验证。几点局限：目前仅测了一块独显、3D 无抗锯齿、2D 图片退回亮度描边。运行时零第三方库和 AI，开发阶段在我的指导下由 Claude 辅助生成代码与报告初稿。谢谢大家，欢迎提问！
