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
Watch the CRT look build from zero to eight on a still frame. Each layer copies one physical flaw of an old TV — chunky pixels, few colors, color bleed, scanlines, glow, curved glass, and static. Holding original shows the overall difference. For every layer I will answer two questions: why we want it, and what we actually do to the signal.

**CN:**
先看 8 层 CRT 从 0 叠到 8 的效果。每一层都在复刻老电视的一个物理缺陷——大颗粒像素、颜色少、串色、扫描线、辉光、曲面玻璃和雪花噪点。按住原图对比一下。接下来每一层我都回答两个问题：为什么要做它，以及我们对信号做了什么。

---

## Slide 05 · CRT 1–2: Aliasing & Bayer Dither（混叠与抖动）
- **Cue:** `03:50 – 04:55` ｜ 左侧勾 `Box Prefilter`（停顿看波带片变化）；右侧切 `Bayer 4×4`（停顿看误差频谱）

**EN:**
Layer 1, pixelation. Why: old consoles had very low resolution, and we want those chunky pixels. What we do: cut the image into `b`-by-`b` blocks and show one color per block. That is downsampling, so Nyquist drops to `1/(2b)` and the fine rings fold into false patterns. So we turn on `Box Prefilter` — averaging each block first is a sinc low-pass, and the false rings go away.

Layer 2, quantization. Why: old hardware could show only a few colors, and we want that limited palette without ugly flat bands. What we do: round each channel to 2 bits, but add a 4-by-4 Bayer pattern before rounding. Total error stays the same — look at the spectrum below: it just moves from low frequencies up to `1/4` and `1/2`, where the eye hardly notices.

**CN:**
第 1 层，像素化。为什么做：老游戏机分辨率很低，我们要的就是那种大颗粒像素。做了什么：把画面切成 `b×b` 的块，每块只显示一个颜色。这其实是降采样，奈奎斯特上限降到 `1/(2b)`，细圆环会折叠成假花纹。所以勾上 `Box Prefilter`——先对每块取平均，相当于 sinc 低通，假圆环就消失了。

第 2 层，量化。为什么做：老硬件只能显示很少的颜色，我们要这种有限色板的感觉，但不要难看的色带。做了什么：把每个通道取整到 2 比特，但取整前先加一张 4×4 Bayer 图案。总误差不变，看下方频谱——只是把误差从低频搬到了 `1/4` 和 `1/2`，人眼几乎察觉不到。

---

## Slide 06 · CRT 3–4: Chroma Low-Pass & Phase Shift（色度低通与色差）
- **Cue:** `04:55 – 06:00` ｜ 慢拖 `σ` 看频谱收窄，再切 `CRT 4 · Aberration` 停顿看相量图

**EN:**
Layer 3, chroma blur. Why: analog TV gave color much less bandwidth than brightness, so colors bleed sideways while edges stay crisp — we want that soft, smeared color. What we do: split the image into luma and chroma, blur only the chroma with a horizontal Gaussian, then recombine. Only the chroma spectrum shrinks to a vertical band; luma stays sharp.

Layer 4, chromatic aberration. Why: in a real tube the three electron beams never line up perfectly, which gives red and blue fringes at edges. What we do: shift red one way, blue the other way, and leave green in place. By the shift theorem each channel changes only in phase, not magnitude — but in the combined luma the shifted channels partly cancel at high frequency, so the picture looks slightly softer.

**CN:**
第 3 层，色度模糊。为什么做：模拟电视给颜色的带宽远小于亮度，所以颜色会横向渗开，而轮廓依然清楚——我们要的就是这种柔和的串色。做了什么：把画面拆成亮度和色度，只对色度做横向高斯模糊，再合回去。只有色度频谱被压成一条竖带，亮度保持清晰。

第 4 层，色差。为什么做：真实显像管的三束电子束不可能完全对齐，边缘会出现红蓝色边。做了什么：红色向一边平移，蓝色向另一边平移，绿色不动。由平移定理，单个通道只改相位、不改幅度；但合成亮度时错开的通道在高频互相抵消，所以画面会略微变软。

---

## Slide 07 · CRT 5: Scanlines & Modulation Theorem（扫描线与调制）
- **Cue:** `06:00 – 07:00` ｜ 指 `±1/4` 绿圈 → 点 `P = 8`（停顿 2 秒）→ 切 `Square`（停顿 2 秒）

**EN:**
Layer 5, scanlines. Why: a CRT draws the picture line by line with dark gaps in between, on top of RGB phosphor stripes — the most recognizable part of the look. What we do: multiply the image by a vertical cosine of period `P`. By the modulation theorem, multiplying in space copies the spectrum to `±1/P`. Watch the green circles at `±1/4`: clicking `P = 8` pulls those peaks halfway inward to `±1/8`. Switching to `Square` adds `±3/P` odd harmonics right away, and the RGB mask does the same thing horizontally.

**CN:**
第 5 层，扫描线。为什么做：CRT 是一行一行画出来的，行与行之间有暗缝，再加上红绿蓝荧光条——这是老电视最有辨识度的特征。做了什么：让画面在竖直方向乘以一个周期为 `P` 的余弦。由调制定理，空间域相乘会把频谱复制到 `±1/P`。看右边 `±1/4` 的绿圈——点 `P = 8`，亮点立刻向中心缩一半到 `±1/8`；切成方波，马上冒出 `±3/P` 奇次谐波；RGB 点阵在水平方向做的是同一件事。

---

## Slide 08 · CRT 6–8: Glow, Barrel & White Noise（辉光、畸变与噪声）
- **Cue:** `07:00 – 07:50` ｜ 逐张指三张动画图（每张先说目的再说做法），轻拖一下 `Curvature κ`

**EN:**
Layer 6, glow. Why: bright phosphors spill light onto their neighbors, so highlights get a soft halo. What we do: keep only the bright pixels, blur them with a Gaussian, and add the result back. The 49-by-49 kernel is split into two 1D passes — 98 taps instead of 2,401.

Layer 7, barrel and vignette. Why: the glass of a tube is curved and its corners are darker. What we do: resample every pixel through a radial warp and darken toward the edges — the center is stretched to lower frequency and the corners are squeezed to higher.

Layer 8, noise and flicker. Why: an analog signal is never clean, and a little static makes the picture feel alive. What we do: add the sum of two uniform noises on every frame, plus a slight brightness flicker. By Wiener–Khinchin, white noise raises a flat floor across the whole spectrum. Next, let's switch to cartoon.

**CN:**
第 6 层，辉光。为什么做：亮的荧光粉会把光溢到周围，高光处有一圈柔和的光晕。做了什么：只保留亮的像素，做高斯模糊，再加回原图。49×49 的核拆成横竖两次一维卷积，采样从 2401 次降到 98 次。

第 7 层，桶形畸变和暗角。为什么做：显像管的玻璃是弯的，四角也更暗。做了什么：用径向变形对每个像素重新采样，并向边缘压暗——中心被拉伸、频率降低，四角被压缩、频率升高。

第 8 层，噪声和闪烁。为什么做：模拟信号从来不干净，一点雪花让画面更有生气。做了什么：每帧加上两个均匀噪声之和，再加轻微的亮度闪烁。由维纳–辛钦定理，白噪声会把整个频谱抬起一层平坦的底。下面看卡通效果。

---

## Slide 09 · Anime Cartoon: 0 → 5 Live Build（卡通逐层演示）
- **Cue:** `07:50 – 08:40` ｜ 慢拉滑杆 `0 → 5`（留时间看画面），按住 `Hold: Original`，闪切 `Route B`

**EN:**
Watch the 5 cartoon layers stack on the live 3D scene — smoothing, flat bands, saturation, halftone dots, and outlines. Route A is pure post-processing on the frame and geometry buffers, so it works anywhere. Toggling Route B bakes two-tone lighting inside the 3D shader for comparison.

**CN:**
在实时 3D 场景上看 5 层卡通从 0 叠到 5：保边平滑、明暗分档、饱和度、网点和描边。主方案路线 A 是纯后处理，通用性强；切一下路线 B，是把两档光照直接写进 3D 着色器作对照。

---

## Slide 10 · Cartoon 1–4: Kuwahara & Stylization（保边滤波与风格化）
- **Cue:** `08:40 – 09:45` ｜ 停顿看四象限扫过红蓝边界；右侧依次点 `Banding`、`Saturation`、`Halftone`

**EN:**
On the left, Kuwahara compares four quadrants around each pixel and outputs the flattest one. Any quadrant crossing the edge gets high variance and loses, keeping edges sharp — and making the filter nonlinear.

On the right: banding quantizes value while keeping hue fixed; saturation scales chroma by `s`, scaling chroma energy by `s²`; and 45-degree halftone dots scale area linearly with darkness.

**CN:**
左边 Kuwahara 比较四个象限的方差，输出最均匀那一侧的均值；跨过边缘的象限方差飙高被淘汰，因此既平纹理又保边，属于非线性滤波。

右边三层：分档只量化明度不偏色相；饱和度乘 `s` 使色度能量按 `s²` 变化；45 度网点让圆点面积与暗度成正比。

---

## Slide 11 · Cartoon 5: Geometry Outlines & 1/z（几何描边与 1/z）
- **Cue:** `09:45 – 10:50` ｜ 依次点 `Luma Fallback`（停顿看误报）、`Normal Sobel`、`1/z Laplacian`，切回 `Geometry Ink`

**EN:**
Clicking `Luma Fallback` shows why brightness edges fail — spots and shadows turn into noisy lines. Instead, `Normal Sobel` catches creases and `1/z Laplacian` catches silhouettes. On the left, raw depth `z` curves on flat ground and triggers false edges, whereas `1/z` is strictly linear on perspective planes, so its Laplacian is zero on the floor and fires only at real silhouettes.

**CN:**
点 `Luma Fallback` 能看到纯亮度边缘会被白点和阴影干扰。我们改用 `Normal Sobel` 勾折角、`1/z Laplacian` 勾轮廓。看左边：平地上的 `z` 是弯曲的，二阶差分会误报；而透视下 `1/z` 是线性函数，平地上拉普拉斯恒为零，只在真实轮廓触发。

---

## Slide 12 · Verification, Results & Unified Map（验证与大一统）
- **Cue:** `10:50 – 12:15` ｜ 扫过左侧 `16/16 PASSED`、右侧 5 组对比条和底部 7 条规律

**EN:**
On the left, all 16 GPU identity tests pass with zero differing pixels, and 720p cartoon runs in about 9 milliseconds on an RTX 5070 Ti. On the right, all five spectral readings match theory — scanlines 9.4% to 41.9%, Kuwahara 58.6% to 5.3%, and saturation `1.78×` versus `1.82×` with clamping. Below, all 13 layers reduce to 7 core course relationships.

**CN:**
左边 16 项 GPU 恒等自检全部 0 像素差异，720p 卡通帧时约 9 毫秒（RTX 5070 Ti）。右边 5 组频域实测均符合理论，比如扫描线 9.4% 升至 41.9%、饱和度 1.78 倍贴近 1.82 倍。底部将全部 13 层收束为课上的 7 条核心关系。

---

## Slide 13 · Live Finale: Anime on Retro TV（终场与结语）
- **Cue:** `12:15 – 13:30` ｜ 停顿 3 秒让观众欣赏 13 层全开画面，再做简短收尾

**EN:**
Finally, here are all 13 layers running together — anime on a retro TV. Two distinct visual styles both break down into 13 textbook signal-processing steps, measurable live in 2D FFT. A few limits: tested on one discrete GPU, no 3D anti-aliasing, and 2D images fall back to luma edges. Runtime uses zero libraries or AI; Claude assisted with code and report drafting under my direction. Thank you — happy to take questions.

**CN:**
最后是全部 13 层同开的实时画面——老电视里的动画片。两种风格都可以拆成 13 个课本信号处理步骤，并在二维频域实时验证。几点局限：目前仅测了一块独显、3D 无抗锯齿、2D 图片退回亮度描边。运行时零第三方库和 AI，开发阶段在我的指导下由 Claude 辅助生成代码与报告初稿。谢谢大家，欢迎提问！

---

## Backup（结尾页之后）· Spectral Engine: 2D FFT & Hann Window（2D FFT 与加窗）
- **Cue:** 备用页，问答时用 ｜ 点 `Hann Window (ON)`（停顿 2 秒看十字消失）→ 点 `Verify FFT vs DFT`

**EN:**
On the right is our 5-stage hand-written radix-2 2D FFT pipeline. On the left, without windowing, border jumps create a bright cross. Clicking `Hann Window (ON)` tapers the edges to zero and clears the cross right away. Clicking `Verify FFT vs DFT` checks our FFT against direct `O(N²)` DFT live, with error under `1e-13`.

**CN:**
右边是手写五步基-2 二维 FFT 流程。左边没加窗时，边界突变拉出刺眼白十字；点开 `Hann Window (ON)` 边缘平滑归零，十字立刻消失。再点 `Verify FFT vs DFT`，现场校验与直接 DFT 误差小于 `1e-13`。
