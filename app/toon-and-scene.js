'use strict';
/* ================================================================== *
 * 卡通效果的五层着色器,以及作为信号源的 3D 场景着色器。
 * 这个文件只定义着色器源码,由 index.html 里的管线编译和调用。
 *
 * 卡通层除了上一层的画面 uTex,还可以读一张"几何图"uGeo(只有 3D 场景才有):
 *   uGeo.xyz = 该像素处物体表面的法线方向,uGeo.a = 1/深度(天空处为 0)。
 * u_hasGeo = 0 表示输入是普通图片,没有几何图。
 * ================================================================== */
const TOON_HEAD = `#version 300 es
precision highp float;
uniform sampler2D uTex;   // 上一层的输出
uniform sampler2D uGeo;   // 几何图:法线 + 1/深度
uniform float u_hasGeo;
uniform vec2 uRes;        // 画面宽高,单位:像素
out vec4 outColor;
const vec3 LUMA = vec3(0.299, 0.587, 0.114);
`;

/* 卡通 1:边缘保持平滑(Kuwahara 滤波)
 * 以当前像素为角,向左上、右上、左下、右下各取一个 (r+1)×(r+1) 的小窗口。
 * 分别算四个窗口的平均色和方差,输出方差最小的那个窗口的平均色。
 * 方差小说明这个窗口里颜色均匀、没有跨过边缘。所以平坦区域被抹平,
 * 而边缘两侧各自选了自己这一侧的窗口,不会互相混色,边缘保持锐利。
 * 这是非线性滤波:输出不是输入的加权和,所以不能用一个卷积核表示。
 */
const FRAG_KUWAHARA = TOON_HEAD + `
uniform float u_radius;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 last = ivec2(uRes) - 1;
  int r = int(u_radius);
  float n = float((r + 1) * (r + 1));
  vec3 best = vec3(0.0);
  float bestVar = 1e9;
  for (int k = 0; k < 4; k++) {
    ivec2 s = ivec2(k % 2 == 0 ? -1 : 1, k < 2 ? -1 : 1);    // 四个窗口的方向
    vec3 m = vec3(0.0), m2 = vec3(0.0);
    for (int j = 0; j <= 6; j++) {
      if (j > r) break;
      for (int i = 0; i <= 6; i++) {
        if (i > r) break;
        vec3 c = texelFetch(uTex, clamp(p + s * ivec2(i, j), ivec2(0), last), 0).rgb;
        m += c; m2 += c * c;
      }
    }
    m /= n;
    vec3 var3 = m2 / n - m * m;                              // 方差 = 平方的均值 - 均值的平方
    float v = var3.r + var3.g + var3.b;
    if (v < bestVar) { bestVar = v; best = m; }
  }
  outColor = vec4(best, 1.0);
}`;

/* 卡通 2:明暗分档
 * 取颜色的明度 v(三个通道中最大的那个),把它量化成 bands 档,
 * 再按 新明度/旧明度 的比例缩放颜色。这样只改变明暗,色相和饱和度不变。
 * 平滑的明暗过渡变成两三块平涂的色块,这就是动画里的硬边阴影。
 * 档与档的交界处用 fwidth 做约 1 像素宽的过渡,避免锯齿。天空不处理。
 */
const FRAG_BANDS = TOON_HEAD + `
uniform float u_bands;
uniform float u_mix;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(uTex, p, 0).rgb;
  bool sky = u_hasGeo > 0.5 && texelFetch(uGeo, p, 0).a <= 0.0;
  float v = max(c.r, max(c.g, c.b));
  float x = v * u_bands;
  float k = floor(x) + smoothstep(0.0, max(fwidth(x) * 1.5, 1e-4), fract(x));
  float vq = min(k, u_bands) / u_bands;                      // 量化后的明度
  vec3 banded = (sky || v < 1e-4) ? c : c * (vq / v);
  outColor = vec4(mix(c, banded, u_mix), 1.0);
}`;

/* 卡通 3:饱和度
 * 亮度 Y 是该像素的灰度值。输出 = Y + sat × (原色 - Y):
 * sat = 1 不变,大于 1 时离灰色更远(更鲜艳),等于 0 时变成黑白。
 */
const FRAG_SATURATE = TOON_HEAD + `
uniform float u_sat;
void main() {
  vec3 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb;
  outColor = vec4(clamp(mix(vec3(dot(c, LUMA)), c, u_sat), 0.0, 1.0), 1.0);
}`;

/* 卡通 4:网点
 * 把画面坐标旋转 45°,切成边长 size 的小格子,每格中心画一个圆点。
 * 圆点半径由该处的暗度决定:越暗点越大,亮于 level 的地方没有点。
 * 这相当于用一个周期图案去采样明暗:印刷品和漫画就是这样用纯色表现灰度的。
 */
const FRAG_HALFTONE = TOON_HEAD + `
uniform float u_size;
uniform float u_level;
uniform float u_amount;
void main() {
  vec3 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb;
  float dark = clamp((u_level - dot(c, LUMA)) / max(u_level, 1e-4), 0.0, 1.0);
  vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / u_size;
  float dist = length(fract(q) - 0.5);                       // 到所在格子中心的距离
  float radius = 0.6 * sqrt(dark);                           // 点的面积与暗度成正比
  float aa = 1.0 / u_size;
  float dotMask = (1.0 - smoothstep(radius - aa, radius + aa, dist)) * step(0.001, dark);
  outColor = vec4(c * (1.0 - u_amount * dotMask), 1.0);
}`;

/* 卡通 5:描边
 * 有几何图时(3D 场景):
 *   法线:对法线图做 Sobel 算子(一阶差分,即梯度)。法线方向突变的地方是折角。
 *   深度:对 1/深度 做拉普拉斯算子(二阶差分:上下左右之和减去 4 倍中心)。
 *         平面上 1/深度 是线性变化的,二阶差分恰好为 0,所以斜着看的地面不会被误判;
 *         只有深度突然跳变的地方(物体轮廓)才有很大的值。
 *   两者都是高通滤波:平坦处输出 0,变化剧烈处输出大。超过阈值的地方画成墨线。
 * 没有几何图时(普通图片):退而对画面亮度做 Sobel,会被纹理和阴影干扰。
 */
const FRAG_OUTLINE = TOON_HEAD + `
uniform float u_width;
uniform float u_depthS;
uniform float u_normalS;
uniform float u_ink;
#define G(dx, dy) texelFetch(uGeo, clamp(p + ivec2(dx, dy) * w, ivec2(0), last), 0)
#define Y(dx, dy) dot(texelFetch(uTex, clamp(p + ivec2(dx, dy) * w, ivec2(0), last), 0).rgb, LUMA)
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 last = ivec2(uRes) - 1;
  int w = int(max(u_width, 1.0));
  vec3 c = texelFetch(uTex, p, 0).rgb;
  float edge;
  if (u_hasGeo > 0.5) {
    vec4 g00 = G(-1, -1), g10 = G(0, -1), g20 = G(1, -1);
    vec4 g01 = G(-1,  0), g11 = G(0,  0), g21 = G(1,  0);
    vec4 g02 = G(-1,  1), g12 = G(0,  1), g22 = G(1,  1);
    vec4 gx = (g20 + 2.0 * g21 + g22) - (g00 + 2.0 * g01 + g02);   // Sobel 横向
    vec4 gy = (g02 + 2.0 * g12 + g22) - (g00 + 2.0 * g10 + g20);   // Sobel 纵向
    float nEdge = length(gx.xyz) + length(gy.xyz);
    float lap = abs(g10.a + g01.a + g21.a + g12.a - 4.0 * g11.a);  // 拉普拉斯
    float zmax = max(max(max(g10.a, g01.a), max(g21.a, g12.a)), g11.a);
    float dEdge = lap / (zmax + 1e-6);                             // 相对于距离归一化
    edge = max(smoothstep(0.5, 1.0, nEdge * u_normalS), smoothstep(0.5, 1.0, dEdge * u_depthS));
  } else {
    float gx = (Y(1, -1) + 2.0 * Y(1, 0) + Y(1, 1)) - (Y(-1, -1) + 2.0 * Y(-1, 0) + Y(-1, 1));
    float gy = (Y(-1, 1) + 2.0 * Y(0, 1) + Y(1, 1)) - (Y(-1, -1) + 2.0 * Y(0, -1) + Y(1, -1));
    edge = smoothstep(0.5, 1.0, length(vec2(gx, gy)) * u_normalS);
  }
  outColor = vec4(mix(c, vec3(0.10, 0.08, 0.13), edge * u_ink), 1.0);
}`;

/* ================================================================== *
 * 3D 场景(信号源,不属于滤镜):蘑菇森林里的小木屋,旁边一条小河
 * 整个场景写在一个着色器里,用"光线步进"渲染:每个像素发出一条视线,
 * 沿视线一步步前进,每步的步长取"当前位置到最近物体表面的距离"(由 map() 给出),
 * 所以不会穿过物体;距离足够小时就算打中了。
 * 场景由球、盒子、圆柱这些简单形状拼成:
 *   - 原木小屋:石头地基、原木墙、鱼鳞瓦屋顶、拱门、三扇亮灯的窗、烟囱和炊烟、柴堆
 *   - 五棵比屋子还高的巨型蘑菇,六棵小蘑菇,远处是一圈重复排列的蘑菇林
 *   - 一条弯曲的小河(地面挖出的河道 + 一个水平面)、一座木拱桥、几块石头
 * 木纹、瓦片这些细节做成了真正的凹凸,这样法线会突变,卡通描边能勾出每一条缝。
 * 蘑菇盖上的白点、小路、花、水面的波纹只是颜色图案。
 * 它同时输出两张图:颜色,以及法线和 1/深度(给卡通描边用)。
 * u_toon = 1 时改用卡通材质(路线 B,探索项):在光照计算里直接把明暗切成两档。
 * ================================================================== */
const FRAG_SCENE = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec3 u_ro;       // 相机位置(绕原点转,着色器里再整体平移到场景中心)
uniform float u_toon;
uniform float u_time;    // 秒;只用来让水面波纹流动、炊烟上升
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outGeo;

const vec3 SUN = normalize(vec3(0.55, 0.65, 0.5));
const vec3 CENTER = vec3(1.0, 0.1, 0.3);           // 相机围绕的点相对原点的偏移
const float WATER = -0.10;                         // 水面高度
const float NEAR = 0.4;                            // 见 map() 里关于加速的说明

// 各种形状的"到表面的距离"函数:外部为正,内部为负
float sdSphere(vec3 p, float r) { return length(p) - r; }
float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
float sdBox2(vec2 p, vec2 b) {
  vec2 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
float sdCyl(vec3 p, float r, float h) {            // 竖直圆柱,h 是半高
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}
float sdEll(vec3 p, vec3 r) {                      // 椭球(近似距离)
  return (length(p / r) - 1.0) * min(r.x, min(r.y, r.z));
}
float sdSeg(vec2 p, vec2 a, vec2 b) {              // 平面上到线段的距离
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float smin(float a, float b, float k) {            // 平滑地合并两个形状
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
vec2 U(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
vec3 hash2(vec2 c) {
  return fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)),
                        dot(c, vec2(419.2, 371.9)))) * 43758.5453);
}
vec3 hash3(vec3 c) {
  return fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)),
                        dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
}

// 小河中心线的 x 坐标随 z 变化,河道沿 z 方向蜿蜒
float streamX(float z) { return 3.0 + 0.8 * sin(z * 0.4 + 0.5); }
// 地面高度:中间平坦,远处有矮丘,沿河挖出一条河道
float ground(vec2 xz) {
  float d = abs(xz.x - streamX(xz.y));
  float hill = 0.6 * smoothstep(5.0, 12.0, length(xz)) *
               (0.5 + 0.5 * sin(xz.x * 0.55 + 0.8) * cos(xz.y * 0.5 + 0.3));
  hill *= smoothstep(1.2, 4.0, d);
  return hill - 0.42 * (1.0 - smoothstep(0.4, 1.05, d));
}

// 一棵蘑菇:q 以菌柄底部为原点,s 是大小,capId 是菌盖的材质编号
// 菌柄下粗上细、略微弯曲,带一圈菌环;菌盖是切掉下半的椭球,底下垫一片菌褶
vec2 mush(vec3 q, float s, float capId) {
  q /= s;
  float b = length(q - vec3(0.0, 0.75, 0.0)) - 1.15;
  if (b * s > NEAR) return vec2(b * s, capId);
  vec3 a = vec3(q.x - 0.07 * sin(q.y * 2.2), q.y, q.z);
  float r = mix(0.21, 0.12, clamp(q.y, 0.0, 1.0));
  float stem = max(length(a.xz) - r, abs(q.y - 0.4) - 0.7);
  float ring = (length(vec2(length(a.xz) - 0.15, (q.y - 0.72) * 1.6)) - 0.05) * 0.62;
  stem = smin(stem, ring, 0.05);
  vec3 c = q - vec3(0.057, 1.0, 0.0);
  float dome = max(sdEll(c, vec3(0.85, 0.56, 0.85)), -(c.y + 0.06));
  float gill = sdCyl(c + vec3(0.0, 0.085, 0.0), 0.74, 0.035);
  vec2 res = U(vec2(stem, 8.0), vec2(gill, 8.5));
  res = U(res, vec2(dome, capId));
  return vec2(res.x * s, res.y);
}

// 远处的蘑菇林:把平面分成 4.5 见方的格子,每格放一棵大小、位置、颜色各不相同的蘑菇
vec2 forest(vec3 p) {
  float r = length(p.xz);
  if (r < 12.5) return vec2(13.0 - r, 7.0);        // 离原点 13 以内没有蘑菇林
  vec2 cell = floor(p.xz / 4.5);
  vec2 ctr = (cell + 0.5) * 4.5;
  vec2 loc = p.xz - ctr;
  // 只算自己这一格里的蘑菇,所以步长不能超过"到格子边界的距离再多一点"
  float edge = 2.25 - max(abs(loc.x), abs(loc.y)) + 0.45;
  if (length(ctr) < 15.0 || abs(ctr.x - streamX(ctr.y)) < 2.6) return vec2(edge, 7.0);
  vec3 h = hash2(cell);
  ctr += (h.xy - 0.5) * 0.8;
  float s = 0.9 + 0.7 * h.z;
  vec2 m = mush(vec3(p.x - ctr.x, p.y - ground(ctr) + 0.15 * s, p.z - ctr.y), s,
                7.0 + 0.1 * floor(h.x * 3.99));
  return vec2(min(m.x, edge), m.y);
}

// 小屋,正面朝 +z
vec2 house(vec3 h) {
  // 地基和门前的台阶
  vec2 res = vec2(sdBox(h - vec3(0.0, 0.1, 0.0), vec3(1.18, 0.12, 0.98)) - 0.02, 6.0);
  res = U(res, vec2(sdBox(h - vec3(-0.35, 0.05, 1.12), vec3(0.36, 0.07, 0.18)) - 0.015, 6.0));
  // 原木墙:每根原木的截面是一段抛物线,相邻两根之间形成一道缝
  float yy = mod(h.y - 0.15, 0.24) - 0.12;
  float wall = sdBox(h - vec3(0.0, 0.75, 0.0), vec3(1.05, 0.6, 0.85)) + 2.4 * yy * yy;
  res = U(res, vec2(wall, 2.0));
  // 四根角柱
  res = U(res, vec2(sdBox(vec3(abs(h.x) - 1.05, h.y - 0.75, abs(h.z) - 0.85),
                          vec3(0.09, 0.62, 0.09)), 4.0));
  // 屋顶:两片 45 度的斜板。沿斜面每 0.28 抬高一级,做成一排排瓦
  vec3 q = h - vec3(0.0, 2.45, 0.0);
  float dp = (abs(q.x) + q.y) * 0.7071;            // 到屋面的距离
  float sl = (abs(q.x) - q.y) * 0.7071;            // 沿斜面向下的距离
  float tile = dp - 0.035 * fract(sl / 0.28);
  float roof = max(max(tile, -(dp + 0.12)), max(-q.y - 1.45, abs(q.z) - 1.2));
  res = U(res, vec2(roof * 0.8, 3.0));
  res = U(res, vec2(max(length(q.xy - vec2(0.0, 0.03)) - 0.075, abs(q.z) - 1.26), 4.0));  // 屋脊
  // 山墙:屋顶下面的三角形,竖向木板
  float xx = mod(h.x, 0.2) - 0.1;
  float gable = max(max(dp + 0.1, abs(q.z) - 0.83 + 2.0 * xx * xx), 1.3 - h.y);
  res = U(res, vec2(gable, 12.0));
  // 拱门:门板、门框、门把手
  vec2 dxy = h.xy - vec2(-0.35, 0.0);
  float door2 = min(sdBox2(dxy - vec2(0.0, 0.5), vec2(0.26, 0.4)), length(dxy - vec2(0.0, 0.9)) - 0.26);
  res = U(res, vec2(max(door2, abs(h.z - 0.86) - 0.03), 4.0));
  res = U(res, vec2(max(max(abs(door2) - 0.04, abs(h.z - 0.86) - 0.06), 0.14 - h.y), 12.0));
  res = U(res, vec2(sdSphere(h - vec3(-0.17, 0.56, 0.91), 0.035), 11.0));
  // 正面的方窗:玻璃、窗框、十字窗棂、窗台上的花箱
  vec3 w = h - vec3(0.52, 0.82, 0.86);
  res = U(res, vec2(sdBox(w, vec3(0.2, 0.22, 0.02)), 5.0));
  float frame = max(abs(sdBox2(w.xy, vec2(0.22, 0.24))) - 0.035, abs(w.z) - 0.05);
  frame = min(frame, max(min(abs(w.x), abs(w.y)) - 0.018, max(sdBox2(w.xy, vec2(0.2, 0.22)), abs(w.z) - 0.035)));
  res = U(res, vec2(frame, 12.0));
  res = U(res, vec2(sdBox(w - vec3(0.0, -0.33, 0.07), vec3(0.28, 0.055, 0.08)), 4.0));
  vec3 fl = w - vec3(0.0, -0.21, 0.09);
  fl.x = mod(fl.x + 0.09, 0.18) - 0.09;
  res = U(res, vec2(max(sdSphere(fl, 0.065), abs(w.x) - 0.27), 13.0));
  // 山墙上的小圆窗,朝河一侧墙上的大圆窗
  vec2 a2 = h.xy - vec2(0.0, 1.78);
  res = U(res, vec2(max(length(a2) - 0.13, abs(h.z - 0.84) - 0.02), 5.0));
  res = U(res, vec2(max(abs(length(a2) - 0.15) - 0.03, abs(h.z - 0.84) - 0.05), 12.0));
  vec2 a3 = h.zy - vec2(-0.05, 0.82);
  res = U(res, vec2(max(length(a3) - 0.21, abs(h.x - 1.05) - 0.03), 5.0));
  float ring = max(abs(length(a3) - 0.23) - 0.035, abs(h.x - 1.05) - 0.06);
  ring = min(ring, max(min(abs(a3.x), abs(a3.y)) - 0.018, max(length(a3) - 0.21, abs(h.x - 1.05) - 0.045)));
  res = U(res, vec2(ring, 12.0));
  // 石头烟囱
  res = U(res, vec2(sdBox(h - vec3(0.55, 2.3, -0.35), vec3(0.16, 0.55, 0.16)) - 0.015, 6.0));
  res = U(res, vec2(sdBox(h - vec3(0.55, 2.88, -0.35), vec3(0.21, 0.04, 0.21)), 6.0));
  // 屋子左边的柴堆:三根横放的原木
  vec3 l = h - vec3(-1.42, 0.0, -0.2);
  float logs = min(length(vec2(abs(l.x) - 0.125, l.y - 0.14)) - 0.12, length(vec2(l.x, l.y - 0.35)) - 0.12);
  res = U(res, vec2(max(logs, abs(l.z) - 0.42), 2.5));
  return res;
}

// 木拱桥,横跨小河
vec2 bridge(vec3 q) {
  float arch = 0.05 + 0.24 * (1.0 - q.x * q.x / 1.82);
  float xx = mod(q.x, 0.22) - 0.11;
  float deck = max(abs(q.y - arch) - 0.045 + 1.6 * xx * xx, max(abs(q.x) - 1.35, abs(q.z) - 0.42));
  vec2 res = vec2(deck * 0.85, 12.0);
  float zz = abs(q.z) - 0.4;
  float px = abs(abs(q.x) - 0.825) - 0.375;        // 桥栏的立柱在 |x| = 0.45 和 1.2 处
  float post = max(length(vec2(px, zz)) - 0.04, abs(q.y - arch - 0.2) - 0.36);
  float rail = max(length(vec2(q.y - arch - 0.52, zz)) - 0.035, abs(q.x) - 1.3);
  return U(res, vec2(min(post, rail) * 0.85, 4.0));
}

// 返回 (到最近表面的距离, 材质编号)
vec2 map(vec3 p) {
  vec2 res = vec2((p.y - ground(p.xz)) * 0.8, 1.0);
  res = U(res, vec2(p.y - WATER, 9.0));
  // 加速:每组物体外面套一个大球。离大球还远(超过 NEAR)时,只用"到大球的距离"代替,
  // 不去算里面的细节;走近了才逐个计算。画面不变,计算量少很多。
  float b = sdSphere(p - vec3(0.0, 1.4, 0.0), 2.3);
  if (b < NEAR) res = U(res, house(p)); else res = U(res, vec2(b, 2.0));
  vec3 q = p - vec3(3.79, 0.0, 2.2);
  b = sdSphere(q - vec3(0.0, 0.3, 0.0), 1.6);
  if (b < NEAR) res = U(res, bridge(q)); else res = U(res, vec2(b, 4.0));
  // 五棵巨型蘑菇
  res = U(res, mush(p - vec3(-2.5, -0.2, -1.3), 2.5, 7.0));
  res = U(res, mush(p - vec3(0.9, -0.2, -3.5), 1.9, 7.2));
  res = U(res, mush(p - vec3(6.4, -0.2, -0.7), 1.9, 7.1));
  res = U(res, mush(p - vec3(-3.9, -0.1, 2.3), 1.3, 7.3));
  res = U(res, mush(p - vec3(5.1, -0.2, -3.6), 1.5, 7.0));
  // 六棵小蘑菇(编号多出的 0.05 表示"小",白点画得更细)
  res = U(res, mush(p - vec3(-1.5, -0.03, 1.9), 0.45, 7.05));
  res = U(res, mush(p - vec3(-1.95, -0.02, 1.5), 0.3, 7.15));
  res = U(res, mush(p - vec3(-1.15, -0.02, 2.4), 0.24, 7.05));
  res = U(res, mush(p - vec3(2.1, -0.03, 0.9), 0.4, 7.35));
  res = U(res, mush(p - vec3(1.75, -0.03, -1.5), 0.5, 7.25));
  res = U(res, mush(p - vec3(4.95, -0.04, 3.4), 0.6, 7.25));
  // 石头:岸边四块,河里两块垫脚石
  float rock = sdEll(p - vec3(2.3, 0.05, 0.2), vec3(0.3, 0.2, 0.25));
  rock = min(rock, sdEll(p - vec3(2.45, 0.0, -0.3), vec3(0.18, 0.13, 0.16)));
  rock = min(rock, sdEll(p - vec3(4.7, 0.05, -1.2), vec3(0.35, 0.22, 0.3)));
  rock = min(rock, sdEll(p - vec3(-2.4, 0.05, 3.0), vec3(0.3, 0.2, 0.26)));
  rock = min(rock, sdEll(p - vec3(2.75, -0.08, -1.3), vec3(0.24, 0.09, 0.2)));
  rock = min(rock, sdEll(p - vec3(3.3, -0.08, -1.1), vec3(0.2, 0.09, 0.24)));
  res = U(res, vec2(rock, 6.0));
  res = U(res, forest(p));
  // 炊烟:三团小球从烟囱口升起,越升越大,到顶缩小消失
  vec3 k = p - vec3(0.55, 3.0, -0.35);
  b = sdSphere(k - vec3(0.25, 0.9, 0.0), 1.45);
  if (b < NEAR) {
    for (int i = 0; i < 3; i++) {
      float ph = fract(u_time * 0.11 + float(i) / 3.0);
      vec3 c = vec3(0.45 * ph * ph + 0.06 * sin(ph * 9.0 + float(i)), 1.7 * ph, 0.05 * sin(ph * 7.0));
      float rad = (0.09 + 0.24 * ph) * smoothstep(1.0, 0.8, ph);
      res = U(res, vec2(sdSphere(k - c, rad), 10.0));
    }
  } else res = U(res, vec2(b, 10.0));
  // 三朵云
  vec3 c1 = p - vec3(-8.0, 9.0, -12.0);
  b = sdSphere(c1, 3.2);
  if (b < NEAR) {
    res = U(res, vec2(smin(smin(sdSphere(c1, 1.4), sdSphere(c1 - vec3(1.5, -0.2, 0.2), 1.1), 0.5),
                           sdSphere(c1 - vec3(-1.4, -0.3, 0.0), 1.0), 0.5), 10.0));
  } else res = U(res, vec2(b, 10.0));
  vec3 c2 = p - vec3(9.0, 10.0, -14.0);
  b = sdSphere(c2 - vec3(0.8, 0.0, 0.0), 3.2);
  if (b < NEAR) {
    res = U(res, vec2(smin(sdSphere(c2, 1.6), sdSphere(c2 - vec3(1.7, -0.3, 0.0), 1.2), 0.5), 10.0));
  } else res = U(res, vec2(b, 10.0));
  vec3 c3 = p - vec3(12.0, 8.5, 10.0);
  b = sdSphere(c3, 3.0);
  if (b < NEAR) {
    res = U(res, vec2(smin(sdSphere(c3, 1.3), sdSphere(c3 - vec3(-1.4, -0.2, 0.3), 1.0), 0.5), 10.0));
  } else res = U(res, vec2(b, 10.0));
  return res;
}

// 蘑菇盖上的白点:空间分成小格,每格里放一个小球,表面落在球内的地方是白的
float spots(vec3 p, float cell) {
  vec3 i = floor(p / cell);
  vec3 f = p / cell - i;
  vec3 c = 0.5 + (hash3(i) - 0.5) * 0.4;
  return smoothstep(0.30, 0.27, length(f - c));
}

// 每种材质的颜色;有些材质的颜色随位置变化(图案)
vec3 albedo(float id, vec3 p) {
  if (id < 1.5) {                                   // 地面:草、河岸的沙、小路、小花
    float d = abs(p.x - streamX(p.z));
    vec3 grass = mix(vec3(0.40, 0.70, 0.30), vec3(0.52, 0.78, 0.33),
                     smoothstep(-0.2, 0.2, sin(p.x * 0.9 + 1.0) * sin(p.z * 1.1) + 0.3 * sin(p.x * 2.7 - p.z * 2.1)));
    vec2 cell = floor(p.xz / 0.55);
    vec3 h = hash2(cell);
    vec2 fc = (cell + 0.25 + 0.5 * h.xy) * 0.55;
    if (h.z > 0.55 && length(p.xz) < 11.0 && length(p.xz - fc) < 0.045)
      grass = h.z > 0.85 ? vec3(1.0, 0.55, 0.70) : (h.z > 0.7 ? vec3(1.0, 0.90, 0.35) : vec3(1.0));
    float path = min(min(sdSeg(p.xz, vec2(-0.35, 1.3), vec2(0.9, 2.25)), sdSeg(p.xz, vec2(0.9, 2.25), vec2(2.6, 2.2))),
                     min(sdSeg(p.xz, vec2(5.0, 2.2), vec2(6.5, 2.9)), sdSeg(p.xz, vec2(6.5, 2.9), vec2(9.0, 5.5))));
    path += 0.05 * sin(p.x * 5.0) * sin(p.z * 6.0);
    vec3 col = mix(vec3(0.80, 0.66, 0.45), grass, smoothstep(0.26, 0.32, path));
    return mix(vec3(0.84, 0.76, 0.54), col, smoothstep(0.78, 0.9, d));
  }
  if (id < 2.25) return vec3(0.64, 0.41, 0.22) * (0.9 + 0.2 * mod(floor((p.y - 0.15) / 0.24), 2.0));  // 原木墙
  if (id < 2.75) {                                  // 柴堆:端面是浅色的年轮
    return abs(p.z + 0.2) > 0.415 ? vec3(0.86, 0.70, 0.46) : vec3(0.50, 0.32, 0.18);
  }
  if (id < 3.5) {                                   // 瓦:一排深一排浅
    float row = floor((abs(p.x) - (p.y - 2.45)) * 0.7071 / 0.28);
    return vec3(0.20, 0.42, 0.50) * (0.88 + 0.24 * mod(row, 2.0));
  }
  if (id < 4.5)  return vec3(0.42, 0.26, 0.15);     // 深色木头
  if (id < 5.5)  return vec3(1.00, 0.86, 0.45);     // 亮着灯的窗
  if (id < 6.5)  return vec3(0.62, 0.62, 0.67);     // 石头
  if (id < 7.5) {                                   // 蘑菇盖:四种颜色 + 白点
    float v = (id - 7.0) * 10.0 + 0.01;
    float kind = floor(v);
    vec3 cap = kind < 0.5 ? vec3(0.90, 0.20, 0.18) : kind < 1.5 ? vec3(0.97, 0.60, 0.15)
             : kind < 2.5 ? vec3(0.62, 0.38, 0.86) : vec3(0.18, 0.68, 0.72);
    return mix(cap, vec3(1.0, 0.97, 0.90), spots(p, fract(v) > 0.3 ? 0.14 : 0.5));
  }
  if (id < 8.25) return vec3(0.96, 0.92, 0.82);     // 菌柄
  if (id < 8.75) return vec3(0.93, 0.78, 0.66);     // 菌褶
  if (id < 9.5)  return vec3(0.30, 0.66, 0.86);     // 水(具体颜色在 main 里算)
  if (id < 10.5) return vec3(1.0);                  // 云和炊烟
  if (id < 11.5) return vec3(0.96, 0.80, 0.30);     // 门把手
  if (id < 12.5) return vec3(0.82, 0.62, 0.38);     // 浅色木头
  return vec3(0.95, 0.40, 0.55);                    // 花
}

// 沿视线前进,返回 (走过的距离, 打中的材质编号;0 表示没打中)
vec2 march(vec3 ro, vec3 rd) {
  float t = 0.1;
  float id = 0.0;
  for (int i = 0; i < 160; i++) {
    vec2 h = map(ro + rd * t);
    if (h.x < 0.0008 * t) { id = h.y; break; }
    t += h.x * 0.9;
    if (t > 70.0) break;
  }
  if (t > 70.0) return vec2(t, 0.0);
  if (id == 0.0) id = map(ro + rd * t).y;
  return vec2(t, id);
}

// 法线 = 距离函数增长最快的方向,用四个邻近点的差分估计
vec3 calcNormal(vec3 p, float t) {
  vec2 e = vec2(1.0, -1.0) * 0.0005 * max(t, 1.0);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x +
                   e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}

// 从表面朝太阳方向再走一遍:途中离别的物体越近,阴影越深。
// map() 返回的值不小于 NEAR 时可能只是"到大球的距离",不代表真的离物体那么近,
// 所以只有小于 NEAR 的值才用来加深阴影,否则地上会多出一圈假的淡影。
float shadow(vec3 ro) {
  float res = 1.0;
  float t = 0.05;
  for (int i = 0; i < 40; i++) {
    float h = map(ro + SUN * t).x;
    if (h < NEAR - 0.01) res = min(res, 10.0 * h / t);
    t += clamp(h, 0.03, 0.8);
    if (res < 0.01 || t > 16.0) break;
  }
  return clamp(res, 0.0, 1.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 ro = u_ro + CENTER;
  vec3 fwd = normalize(vec3(0.0, 1.1, 0.0) + CENTER - ro);
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, fwd);
  vec3 rd = normalize(uv.x * right + uv.y * up + 1.7 * fwd);

  vec3 horizon = vec3(0.80, 0.91, 1.0);
  vec3 col = mix(horizon, vec3(0.28, 0.52, 0.95), clamp(rd.y * 1.6 + 0.05, 0.0, 1.0));
  col = mix(col, vec3(1.0, 0.97, 0.8), smoothstep(0.9965, 0.9972, dot(rd, SUN)));   // 太阳
  vec3 n = vec3(0.0);
  float invZ = 0.0;

  vec2 hit = march(ro, rd);
  if (hit.y > 0.5) {
    vec3 p = ro + rd * hit.x;
    float id = hit.y;
    n = calcNormal(p, hit.x);
    vec3 alb = albedo(id, p);
    bool isCloud = id > 9.5 && id < 10.5;
    bool isWater = id > 8.75 && id < 9.5;
    bool isGlass = id > 4.5 && id < 5.5;
    float streak = 0.0;
    if (isWater) {
      // 水:浅处偏青,深处偏蓝;贴着岸有一圈白沫,水面上有顺流移动的白色波纹
      float u = p.x - streamX(p.z);
      float depth = WATER - ground(p.xz);
      alb = mix(vec3(0.45, 0.82, 0.86), vec3(0.24, 0.58, 0.88), smoothstep(0.03, 0.26, depth));
      float foam = 1.0 - smoothstep(0.03, 0.045, depth + 0.012 * sin(p.z * 9.0 + u_time * 1.5));
      float wave = sin(p.z * 5.0 + u_time * 2.2 + 1.8 * sin(u * 6.0 + p.z * 1.3));
      streak = max(foam, smoothstep(0.93, 0.97, wave) * smoothstep(0.02, 0.1, depth));
    }
    float sh = isCloud ? 1.0 : shadow(p + n * 0.02);
    float lit = max(dot(n, SUN), 0.0) * sh;                       // 受光程度,0 到 1
    float spec = id > 10.5 && id < 11.5 ? pow(max(dot(n, normalize(SUN - rd)), 0.0), 48.0) * sh : 0.0;
    if (u_toon > 0.5) {
      // 卡通材质:受光程度只分"亮"和"暗"两档,高光是一个硬边的亮斑
      float band = smoothstep(0.28, 0.32, lit);
      col = alb * mix(vec3(0.55, 0.58, 0.78), vec3(1.05, 1.02, 0.96), band);
      col += smoothstep(0.25, 0.3, spec) * 0.5;
    } else {
      vec3 ambient = vec3(0.42, 0.50, 0.62) * (0.75 + 0.25 * n.y);
      col = alb * (ambient + lit * vec3(1.0, 0.94, 0.82) * 0.85) + spec * 0.6;
    }
    if (isGlass) col = alb;                                       // 窗自己发光,不受光照影响
    col = mix(col, vec3(1.0), streak * (0.6 + 0.4 * sh));
    col = mix(col, horizon, 1.0 - exp(-0.00035 * hit.x * hit.x));  // 远处的雾
    invZ = 1.0 / (hit.x * dot(rd, fwd));
  }
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  outGeo = vec4(n, invZ);
}`;
