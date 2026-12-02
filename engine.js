'use strict';
/* ========================================================================== *
 * Shared Single-Context WebGL 2 FilterLab Engine for HTML Presentation
 * Directly reuses FRAG_KUWAHARA..FRAG_OUTLINE and FRAG_SCENE from
 * ../toon-and-scene.js plus all 8 CRT fragment shaders from ../index.html,
 * with extra visualization shaders (split-curtain, G-buffer inspector,
 * luma-only outline fallback, square-wave scanline toggle).
 * ========================================================================== */

(function (global) {
  const VERT = `#version 300 es
  void main() {
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  const FRAG_HEAD = `#version 300 es
  precision highp float;
  uniform sampler2D uTex;
  uniform vec2 uRes;
  out vec4 outColor;
  `;

  const FRAG_COPY = FRAG_HEAD + `
  void main() {
    outColor = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0);
  }`;

  // ---- CRT 1..8 Shaders (exact algorithms from ../index.html) ----
  const FRAG_PIXELATE = FRAG_HEAD + `
  uniform float u_block;
  uniform float u_prefilter;
  void main() {
    float b = max(u_block, 1.0);
    vec2 origin = floor(gl_FragCoord.xy / b) * b;
    ivec2 last = ivec2(uRes) - 1;
    if (u_prefilter < 0.5) {
      ivec2 p = ivec2(origin + 0.5 * b);
      outColor = texelFetch(uTex, min(p, last), 0);
    } else {
      int n = int(min(b, 8.0));
      vec3 sum = vec3(0.0);
      for (int j = 0; j < 8; j++) {
        if (j >= n) break;
        for (int i = 0; i < 8; i++) {
          if (i >= n) break;
          vec2 q = origin + (vec2(float(i), float(j)) + 0.5) * b / float(n);
          sum += texelFetch(uTex, min(ivec2(q), last), 0).rgb;
        }
      }
      outColor = vec4(sum / float(n * n), 1.0);
    }
  }`;

  const FRAG_QUANTIZE = FRAG_HEAD + `
  uniform float u_bits;
  uniform float u_dither;
  uniform float u_cell;
  const float BAYER[16] = float[16](
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0);
  void main() {
    vec3 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb;
    float steps = exp2(u_bits) - 1.0;
    ivec2 cell = ivec2(gl_FragCoord.xy / max(u_cell, 1.0)) & 3;
    float t = (BAYER[cell.y * 4 + cell.x] + 0.5) / 16.0 - 0.5;
    vec3 q = floor(c * steps + 0.5 + t * u_dither) / steps;
    outColor = vec4(clamp(q, 0.0, 1.0), 1.0);
  }`;

  const FRAG_CHROMA = FRAG_HEAD + `
  uniform float u_sigma;
  const vec3 LUMA = vec3(0.299, 0.587, 0.114);
  void main() {
    vec3 center = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb;
    vec3 sum = vec3(0.0);
    float wsum = 0.0;
    for (int i = -16; i <= 16; i++) {
      float d = float(i) * 3.0 / 16.0;
      float w = exp(-0.5 * d * d);
      vec2 uv = (gl_FragCoord.xy + vec2(d * u_sigma, 0.0)) / uRes;
      sum += w * texture(uTex, uv).rgb;
      wsum += w;
    }
    vec3 blur = sum / wsum;
    float y  = dot(center, LUMA);
    float yb = dot(blur, LUMA);
    float r = y + (blur.r - yb);
    float b = y + (blur.b - yb);
    float g = (y - LUMA.r * r - LUMA.b * b) / LUMA.g;
    outColor = vec4(clamp(vec3(r, g, b), 0.0, 1.0), 1.0);
  }`;

  const FRAG_ABERR = FRAG_HEAD + `
  uniform float u_radial;
  uniform float u_shift;
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    vec2 off = ((uv - 0.5) * 2.0 * u_radial + vec2(u_shift, 0.0)) / uRes;
    float r = texture(uTex, uv + off).r;
    float g = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).g;
    float b = texture(uTex, uv - off).b;
    outColor = vec4(r, g, b, 1.0);
  }`;

  // u_square=0 matches exact cosine scanline; u_square=1 switches to square wave to demo odd harmonics
  const FRAG_SCAN = FRAG_HEAD + `
  uniform float u_period;
  uniform float u_depth;
  uniform float u_mask;
  uniform float u_comp;
  uniform float u_square;
  void main() {
    vec3 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb;
    float P = max(u_period, 2.0);
    float wave = (u_square > 0.5)
      ? step(0.5, fract(gl_FragCoord.y / P))
      : (0.5 - 0.5 * cos(6.2831853 * gl_FragCoord.y / P));
    float scan = 1.0 - u_depth * wave;
    int k = int(mod(gl_FragCoord.x, P) / P * 3.0);
    vec3 stripe = vec3(float(k == 0), float(k == 1), float(k == 2));
    vec3 mask = 1.0 - u_mask * (1.0 - stripe);
    float meanGain = (1.0 - 0.5 * u_depth) * (1.0 - u_mask * 2.0 / 3.0);
    float gain = pow(1.0 / meanGain, u_comp);
    outColor = vec4(clamp(c * scan * mask * gain, 0.0, 1.0), 1.0);
  }`;

  const GLOW_BLUR = `
  uniform float u_sigma;
  vec3 blur1d(vec2 dir) {
    vec3 sum = vec3(0.0);
    float wsum = 0.0;
    for (int i = -24; i <= 24; i++) {
      float d = float(i) / 8.0;
      float w = exp(-0.5 * d * d);
      sum += w * pick((gl_FragCoord.xy + dir * d * u_sigma) / uRes);
      wsum += w;
    }
    return sum / wsum;
  }`;

  const FRAG_GLOW_H = FRAG_HEAD + `
  uniform float u_threshold;
  vec3 pick(vec2 uv) {
    vec3 c = texture(uTex, uv).rgb;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    return c * max(l - u_threshold, 0.0) / max(l, 1e-4);
  }` + GLOW_BLUR + `
  void main() { outColor = vec4(blur1d(vec2(1.0, 0.0)), 1.0); }`;

  const FRAG_GLOW_V = FRAG_HEAD + `
  vec3 pick(vec2 uv) { return texture(uTex, uv).rgb; }` + GLOW_BLUR + `
  void main() { outColor = vec4(blur1d(vec2(0.0, 1.0)), 1.0); }`;

  const FRAG_GLOW_MIX = FRAG_HEAD + `
  uniform sampler2D uTex2;
  uniform float u_strength;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec3 c = texelFetch(uTex, p, 0).rgb + u_strength * texelFetch(uTex2, p, 0).rgb;
    outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;

  const FRAG_BARREL = FRAG_HEAD + `
  uniform float u_curve;
  uniform float u_vignette;
  void main() {
    vec2 p = gl_FragCoord.xy / uRes * 2.0 - 1.0;
    float r2 = dot(p, p);
    vec2 q = p * (1.0 + u_curve * r2) / (1.0 + u_curve);
    vec3 c = texture(uTex, q * 0.5 + 0.5).rgb;
    if (u_curve > 0.0) {
      vec2 edge = (1.0 - abs(q)) * uRes * 0.5;
      c *= clamp(min(edge.x, edge.y), 0.0, 1.0);
    }
    c *= 1.0 - u_vignette * smoothstep(0.2, 1.0, r2 * 0.5);
    outColor = vec4(c, 1.0);
  }`;

  const FRAG_NOISE = FRAG_HEAD + `
  uniform float u_noise;
  uniform float u_flicker;
  uniform float u_frame;
  uvec3 pcg3d(uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return v;
  }
  void main() {
    vec3 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb;
    uint f = uint(u_frame);
    vec3 h = vec3(pcg3d(uvec3(uvec2(gl_FragCoord.xy), f))) / 4294967295.0;
    float n = h.x + h.y - 1.0;
    float perFrame = float(pcg3d(uvec3(f, 7u, 13u)).x) / 4294967295.0;
    float y = gl_FragCoord.y / uRes.y;
    float bar = smoothstep(0.15, 0.0, abs(fract(y - u_frame * 0.004) - 0.5));
    float gain = 1.0 - u_flicker * (perFrame + 1.5 * bar);
    outColor = vec4(clamp((c + u_noise * n) * gain, 0.0, 1.0), 1.0);
  }`;

  // ---- Presentation Visualization Helper Shaders ----
  // Mode 1: Normals, Mode 2: Inverse Depth 1/z, Mode 3: Normal Sobel Edges, Mode 4: 1/z Laplacian Edges
  const FRAG_VIEW_GEO = `#version 300 es
  precision highp float;
  uniform sampler2D uTex;
  uniform sampler2D uGeo;
  uniform vec2 uRes;
  uniform float u_mode;
  out vec4 outColor;
  #define G(dx, dy) texelFetch(uGeo, clamp(p + ivec2(dx, dy), ivec2(0), last), 0)
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    ivec2 last = ivec2(uRes) - 1;
    vec4 g = texelFetch(uGeo, p, 0);
    if (u_mode < 1.5) {
      // Surface Normals mapped from [-1,1] to [0,1]
      vec3 col = g.a > 0.0 ? (g.xyz * 0.5 + 0.5) : vec3(0.06, 0.09, 0.14);
      outColor = vec4(col, 1.0);
    } else if (u_mode < 2.5) {
      // Inverse Depth 1/z visualized cleanly
      float d = clamp(g.a * 4.5, 0.0, 1.0);
      vec3 col = mix(vec3(0.05, 0.08, 0.14), vec3(0.28, 0.72, 0.96), smoothstep(0.0, 0.55, d));
      col = mix(col, vec3(0.95, 0.99, 1.0), smoothstep(0.55, 1.0, d));
      outColor = vec4(col, 1.0);
    } else if (u_mode < 3.5) {
      // Normal Sobel response only
      vec4 g00 = G(-1,-1), g10 = G(0,-1), g20 = G(1,-1);
      vec4 g01 = G(-1, 0),                g21 = G(1, 0);
      vec4 g02 = G(-1, 1), g12 = G(0, 1), g22 = G(1, 1);
      vec4 gx = (g20 + 2.0*g21 + g22) - (g00 + 2.0*g01 + g02);
      vec4 gy = (g02 + 2.0*g12 + g22) - (g00 + 2.0*g10 + g20);
      float e = smoothstep(0.5, 1.0, (length(gx.xyz) + length(gy.xyz)) * 0.55);
      outColor = vec4(mix(vec3(0.06, 0.08, 0.11), vec3(0.37, 0.83, 0.55), e), 1.0);
    } else {
      // 1/z Laplacian response only
      float lap = abs(G(0,-1).a + G(-1,0).a + G(1,0).a + G(0,1).a - 4.0*g.a);
      float zmax = max(max(max(G(0,-1).a, G(-1,0).a), max(G(1,0).a, G(0,1).a)), g.a);
      float e = smoothstep(0.5, 1.0, (lap / (zmax + 1e-6)) * 2.5);
      outColor = vec4(mix(vec3(0.06, 0.08, 0.11), vec3(0.42, 0.66, 1.0), e), 1.0);
    }
  }`;

  // Split-screen comparator: left = uTex, right = uTex2, divider at normalized u_split
  const FRAG_SPLIT = FRAG_HEAD + `
  uniform sampler2D uTex2;
  uniform float u_split;
  void main() {
    float x = gl_FragCoord.x / uRes.x;
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec3 c = (x < u_split)
      ? texelFetch(uTex, p, 0).rgb
      : texelFetch(uTex2, p, 0).rgb;
    float d = abs(gl_FragCoord.x - u_split * uRes.x);
    if (d < 1.5) c = mix(c, vec3(0.37, 0.83, 0.55), 0.9);
    outColor = vec4(c, 1.0);
  }`;

  // ---- Analytical Test Pattern Generator (same as ../index.html) ----
  function hsv(h, s, v) {
    const f = (n) => {
      const k = (n + h * 6) % 6;
      return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return [f(5) * 255, f(3) * 255, f(1) * 255];
  }

  function makeTestPattern() {
    const w = 1024, h = 768;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const bars = [
      [255,255,255],[255,255,0],[0,255,255],[0,255,0],
      [255,0,255],[255,0,0],[0,0,255],[0,0,0],
    ];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0;
        if (y < 512 && x < 512) {
          const dx = x - 255.5, dy = y - 255.5;
          r = g = b = 127.5 + 127.5 * Math.cos((Math.PI * (dx * dx + dy * dy)) / 512);
        } else if (y < 512) {
          const dx = x - 767.5, dy = y - 255.5;
          const rad = Math.hypot(dx, dy);
          if (rad < 200 && rad > 60) {
            [r, g, b] = hsv((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1, 1, 1);
          } else if (rad < 12 || Math.abs(rad - 230) < 1.5) {
            r = g = b = 255;
          } else {
            r = g = b = 12;
          }
        } else if (y < 640) {
          [r, g, b] = bars[Math.floor(x / 128)];
        } else if (y < 704) {
          r = g = b = (x / (w - 1)) * 255;
        } else {
          const period = 2 << Math.floor(x / 171);
          r = g = b = (x % period) < period / 2 ? 255 : 0;
        }
        const i = (y * w + x) * 4;
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Dedicated 512x512 Fresnel Zone Plate for aliasing spotlight (Slide 5)
  function makeZonePlate() {
    const w = 512, h = 512;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - 255.5, dy = y - 255.5;
        const v = 127.5 + 127.5 * Math.cos((Math.PI * (dx * dx + dy * dy)) / 512);
        const i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Default layer definitions (matching ../index.html exactly)
  function createLayerSpecs() {
    return [
      // Cartoon (1..5, runs first)
      { id: 'kuwahara', group: 'toon', name: '1 Edge-Preserving Smooth', cn: '边缘保持平滑',
        frag: FRAG_KUWAHARA, enabled: false,
        defaults: { radius: 3 } },
      { id: 'bands', group: 'toon', name: '2 Value Banding', cn: '明暗分档',
        frag: FRAG_BANDS, enabled: false,
        defaults: { bands: 3, mix: 1 } },
      { id: 'saturate', group: 'toon', name: '3 Saturation', cn: '饱和度',
        frag: FRAG_SATURATE, enabled: false,
        defaults: { sat: 1.35 } },
      { id: 'halftone', group: 'toon', name: '4 Halftone Dots', cn: '网点',
        frag: FRAG_HALFTONE, enabled: false,
        defaults: { size: 6, level: 0.45, amount: 0.35 } },
      { id: 'outline', group: 'toon', name: '5 Outline', cn: '描边',
        frag: FRAG_OUTLINE, enabled: false,
        defaults: { width: 1, depthS: 2.5, normalS: 0.5, ink: 1 } },
      // CRT (1..8, runs second)
      { id: 'pixelate', group: 'crt', name: '1 Pixelation', cn: '像素化',
        frag: FRAG_PIXELATE, enabled: false,
        defaults: { block: 4, prefilter: 0 } },
      { id: 'quantize', group: 'crt', name: '2 Color Quantize & Dither', cn: '色彩量化与抖动',
        frag: FRAG_QUANTIZE, enabled: false,
        defaults: { bits: 3, dither: 1 } },
      { id: 'chroma', group: 'crt', name: '3 Chroma Blur', cn: '色度模糊',
        frag: FRAG_CHROMA, enabled: false,
        defaults: { sigma: 4 } },
      { id: 'aberr', group: 'crt', name: '4 Chromatic Aberration', cn: '色差',
        frag: FRAG_ABERR, enabled: false,
        defaults: { radial: 3, shift: 0 } },
      { id: 'scan', group: 'crt', name: '5 Scanlines & Phosphor Mask', cn: '扫描线与荧光点阵',
        frag: FRAG_SCAN, enabled: false,
        defaults: { period: 4, depth: 0.5, mask: 0.3, comp: 0.7, square: 0 } },
      { id: 'glow', group: 'crt', name: '6 Glow (Separable)', cn: '辉光',
        frag: FRAG_GLOW_MIX, enabled: false, isGlow: true,
        defaults: { threshold: 0.6, sigma: 8, strength: 0.6 } },
      { id: 'barrel', group: 'crt', name: '7 Barrel Distortion & Vignette', cn: '桶形畸变与暗角',
        frag: FRAG_BARREL, enabled: false,
        defaults: { curve: 0.12, vignette: 0.4 } },
      { id: 'noise', group: 'crt', name: '8 Noise & Flicker', cn: '噪声与闪烁',
        frag: FRAG_NOISE, enabled: false,
        defaults: { noise: 0.06, flicker: 0.04 } },
    ];
  }

  class FilterLabEngine {
    constructor() {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'gl-live-canvas';
      this.gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        preserveDrawingBuffer: true,
      });
      if (!this.gl) {
        this.available = false;
        return;
      }
      this.available = true;
      const gl = this.gl;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      this.floatExt = gl.getExtension('EXT_color_buffer_float');

      this.copyProg = this._makeProgram(FRAG_COPY);
      this.glowH = this._makeProgram(FRAG_GLOW_H);
      this.glowV = this._makeProgram(FRAG_GLOW_V);
      this.sceneProg = this._makeProgram(FRAG_SCENE);
      this.geoViewProg = this._makeProgram(FRAG_VIEW_GEO);
      this.splitProg = this._makeProgram(FRAG_SPLIT);

      this.layers = createLayerSpecs();
      for (const L of this.layers) {
        L.prog = this._makeProgram(L.frag);
        L.params = Object.assign({}, L.defaults);
      }

      this.W = 0;
      this.H = 0;
      this.sourceKind = null; // 'scene' | 'art' | 'test' | 'zone' | 'custom'
      this.srcTex = null;
      this.geoTex = null;
      this.gbuf = null;
      this.refPixels = null;
      this.targets = [];

      this.cam = { yaw: 0.35, pitch: 0.26, dist: 10 };
      this.swing = 1;
      this.autoRotate = true;
      this.toonMaterial = false;
      this.freezeScene = false; // Low-GPU safe mode freezes raymarching while keeping live G-buffer & filters!
      this.lowGpu = false;
      this.dragging = false;
      this.showOriginal = false;
      this.forceNoGeo = false; // For S11 Luma-only Sobel fallback comparison
      this.geoViewMode = 0;    // 0: normal pipeline, 1: Normals, 2: 1/z, 3: Normal Sobel, 4: 1/z Laplacian
      this.splitMode = null;   // { pos: 0..1, leftPreset, rightPreset }
      this.frame = 0;
      this.sceneTime = 0;

      this.running = false;
      this.rafId = 0;
      this.onAfterRender = null;
      this.lastFrameMs = 0;
      this.avgFrameMs = 0;
      this.fps = 60;
      this.lastTickTs = 0;

      // Cached assets
      this._testCanvas = makeTestPattern();
      this._zoneCanvas = makeZonePlate();
      this._artImage = null;
      this._artReady = new Promise((resolve) => {
        if (!global.SAMPLE_ART_URI) return resolve(null);
        const img = new Image();
        img.onload = () => { this._artImage = img; resolve(img); };
        img.onerror = () => resolve(null);
        img.src = global.SAMPLE_ART_URI;
      });

      this._wireDrag();
    }

    _compile(type, src) {
      const gl = this.gl;
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s));
      }
      return s;
    }

    _makeProgram(fragSrc) {
      const gl = this.gl;
      const p = gl.createProgram();
      gl.attachShader(p, this._compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(p, this._compile(gl.FRAGMENT_SHADER, fragSrc));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(p));
      }
      const locs = {};
      return {
        p,
        loc: (name) => (name in locs ? locs[name] : (locs[name] = gl.getUniformLocation(p, name))),
      };
    }

    _makeTexture(w, h, source) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (source) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      return t;
    }

    _disposeSource() {
      const gl = this.gl;
      if (this.gbuf) {
        gl.deleteFramebuffer(this.gbuf.fbo);
        gl.deleteTexture(this.gbuf.color);
        if (this.gbuf.geo) gl.deleteTexture(this.gbuf.geo);
        this.gbuf = null;
      } else if (this.srcTex) {
        gl.deleteTexture(this.srcTex);
      }
      this.srcTex = null;
      this.geoTex = null;
      this.refPixels = null;
      for (const t of this.targets) {
        gl.deleteFramebuffer(t.fbo);
        gl.deleteTexture(t.tex);
      }
      this.targets = [];
    }

    _allocTargets() {
      const gl = this.gl;
      this.canvas.width = this.W;
      this.canvas.height = this.H;
      // 0,1: ping-pong; 2,3: glow; 4,5: FFT capture; 6,7: split-curtain
      this.targets = [0, 1, 2, 3, 4, 5, 6, 7].map(() => {
        const tex = this._makeTexture(this.W, this.H, null);
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        return { tex, fbo };
      });
    }

    _wireDrag() {
      const cv = this.canvas;
      cv.style.touchAction = 'none';
      cv.addEventListener('pointerdown', (e) => {
        if (this.sourceKind !== 'scene' || this.splitMode) return;
        this.dragging = true;
        cv.setPointerCapture(e.pointerId);
        cv.style.cursor = 'grabbing';
      });
      cv.addEventListener('pointermove', (e) => {
        if (!this.dragging) return;
        this.cam.yaw -= e.movementX * 0.008;
        this.cam.pitch = Math.min(1.15, Math.max(0.08, this.cam.pitch + e.movementY * 0.006));
        this.renderScene();
        this.render();
      });
      for (const ev of ['pointerup', 'pointercancel']) {
        cv.addEventListener(ev, () => {
          this.dragging = false;
          if (this.sourceKind === 'scene' && !this.splitMode) cv.style.cursor = 'grab';
        });
      }
    }

    byId(id) {
      return this.layers.find((l) => l.id === id);
    }

    resetLayers() {
      for (const L of this.layers) {
        L.enabled = false;
        L.params = Object.assign({}, L.defaults);
      }
      this.showOriginal = false;
      this.forceNoGeo = false;
      this.geoViewMode = 0;
      this.splitMode = null;
      this.toonMaterial = false;
    }

    setGroupCount(group, n) {
      const list = this.layers.filter((l) => l.group === group);
      list.forEach((L, idx) => { L.enabled = idx < n; });
    }

    setLayer(id, enabled, params) {
      const L = this.byId(id);
      if (!L) return;
      if (enabled !== undefined) L.enabled = !!enabled;
      if (params) Object.assign(L.params, params);
    }

    async setSource(kind, opts) {
      if (!this.available) return;
      if (kind === 'art') {
        await this._artReady;
        if (!this._artImage) kind = 'test';
      }
      const reqW = opts && opts.w;
      const reqH = opts && opts.h;

      // Avoid reallocating if identical source & resolution
      if (kind === 'scene') {
        const tw = reqW || (this.lowGpu ? 640 : 960);
        const th = reqH || (this.lowGpu ? 360 : 540);
        if (this.sourceKind === 'scene' && this.W === tw && this.H === th) {
          this.canvas.style.cursor = this.splitMode ? 'ew-resize' : 'grab';
          this.renderScene();
          this.render();
          return;
        }
        this._disposeSource();
        this.W = tw;
        this.H = th;
        this._allocTargets();

        const gl = this.gl;
        const color = this._makeTexture(this.W, this.H, null);
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
        let geo = null;
        if (this.floatExt) {
          geo = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, geo);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, this.W, this.H, 0, gl.RGBA, gl.FLOAT, null);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, geo, 0);
          gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, null, 0);
            gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
            gl.deleteTexture(geo);
            geo = null;
          }
        }
        this.gbuf = { fbo, color, geo };
        this.srcTex = color;
        this.geoTex = geo;
        this.sourceKind = 'scene';
        this.canvas.style.cursor = this.splitMode ? 'ew-resize' : 'grab';
        this.renderScene();
        this.render();
        return;
      }

      // 2D image sources
      let drawable = this._testCanvas;
      if (kind === 'art' && this._artImage) drawable = this._artImage;
      else if (kind === 'zone') drawable = this._zoneCanvas;
      else if (kind === 'custom' && opts && opts.drawable) drawable = opts.drawable;

      const w = drawable.naturalWidth || drawable.width;
      const h = drawable.naturalHeight || drawable.height;
      this._disposeSource();
      this.W = w;
      this.H = h;

      const c2 = document.createElement('canvas');
      c2.width = w;
      c2.height = h;
      const ctx = c2.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(drawable, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);

      this.srcTex = this._makeTexture(w, h, imgData);
      this._allocTargets();

      // Store bottom-up reference pixels for zero-diff self-test
      this.refPixels = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        this.refPixels.set(
          imgData.data.subarray(y * w * 4, (y + 1) * w * 4),
          (h - 1 - y) * w * 4
        );
      }

      this.sourceKind = kind;
      this.canvas.style.cursor = this.splitMode ? 'ew-resize' : 'default';
      this.render();
    }

    renderScene() {
      if (!this.gbuf) return;
      const gl = this.gl;
      const cp = Math.cos(this.cam.pitch);
      const sp = Math.sin(this.cam.pitch);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.gbuf.fbo);
      gl.viewport(0, 0, this.W, this.H);
      gl.useProgram(this.sceneProg.p);
      gl.uniform2f(this.sceneProg.loc('uRes'), this.W, this.H);
      gl.uniform3f(
        this.sceneProg.loc('u_ro'),
        this.cam.dist * cp * Math.sin(this.cam.yaw),
        1.1 + this.cam.dist * sp,
        this.cam.dist * cp * Math.cos(this.cam.yaw)
      );
      gl.uniform1f(this.sceneProg.loc('u_toon'), this.toonMaterial ? 1 : 0);
      gl.uniform1f(this.sceneProg.loc('u_time'), this.sceneTime % 3600);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    _layerUniforms(L) {
      const u = Object.assign({}, L.params);
      if (L.id === 'quantize') {
        const pix = this.byId('pixelate');
        u.cell = pix && pix.enabled ? pix.params.block : 1;
      } else if (L.id === 'noise') {
        u.frame = this.frame;
      }
      return u;
    }

    _drawPass(prog, inputTex, uniforms, secondTex) {
      const gl = this.gl;
      gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, inputTex);
      gl.uniform1i(prog.loc('uTex'), 0);
      gl.uniform2f(prog.loc('uRes'), this.W, this.H);
      if (uniforms) {
        for (const [k, v] of Object.entries(uniforms)) {
          const loc = prog.loc('u_' + k);
          if (loc !== null) gl.uniform1f(loc, v);
        }
      }
      if (secondTex) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, secondTex);
        gl.uniform1i(prog.loc('uTex2'), 1);
      }
      const hasGeo = this.geoTex && !this.forceNoGeo ? 1 : 0;
      const locHas = prog.loc('u_hasGeo');
      if (locHas !== null) gl.uniform1f(locHas, hasGeo);
      if (this.geoTex) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.geoTex);
        const locGeo = prog.loc('uGeo');
        if (locGeo !== null) gl.uniform1i(locGeo, 2);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    _runLayer(L, inputTex, outFbo) {
      const gl = this.gl;
      const u = this._layerUniforms(L);
      if (L.isGlow) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[2].fbo);
        this._drawPass(this.glowH, inputTex, u);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[3].fbo);
        this._drawPass(this.glowV, this.targets[2].tex, u);
        gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
        this._drawPass(L.prog, inputTex, u, this.targets[3].tex);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
        this._drawPass(L.prog, inputTex, u);
      }
    }

    _runChainInto(outFbo, predicate) {
      const gl = this.gl;
      gl.viewport(0, 0, this.W, this.H);
      let input = this.srcTex;
      let k = 0;
      for (const L of this.layers) {
        if (!predicate(L)) continue;
        this._runLayer(L, input, this.targets[k].fbo);
        input = this.targets[k].tex;
        k = 1 - k;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
      this._drawPass(this.copyProg, input);
    }

    render() {
      if (!this.available || !this.srcTex) return;
      const t0 = performance.now();
      const gl = this.gl;
      gl.viewport(0, 0, this.W, this.H);

      if (this.geoViewMode > 0 && this.geoTex) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this._drawPass(this.geoViewProg, this.srcTex, { mode: this.geoViewMode });
      } else if (this.splitMode) {
        // Render left & right chains into targets[6] and targets[7], then split!
        this._runChainInto(this.targets[6].fbo, this.splitMode.leftPred);
        this._runChainInto(this.targets[7].fbo, this.splitMode.rightPred);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this._drawPass(this.splitProg, this.targets[6].tex, { split: this.splitMode.pos }, this.targets[7].tex);
      } else {
        let input = this.srcTex;
        let k = 0;
        if (!this.showOriginal) {
          for (const L of this.layers) {
            if (!L.enabled) continue;
            this._runLayer(L, input, this.targets[k].fbo);
            input = this.targets[k].tex;
            k = 1 - k;
          }
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this._drawPass(this.copyProg, input);
      }

      const dt = performance.now() - t0;
      this.lastFrameMs = dt;
      this.avgFrameMs = this.avgFrameMs ? this.avgFrameMs * 0.9 + dt * 0.1 : dt;

      if (this.onAfterRender) this.onAfterRender();
    }

    /**
     * Capture center n×n RGBA patches BEFORE and AFTER a specific layer (exact match to ../explain.js).
     * Runs all enabled layers before selId, captures 'before', then runs selId regardless of enabled flag.
     */
    captureAround(selId, n) {
      if (!this.available || !this.srcTex) return null;
      const sel = this.byId(selId);
      if (!sel) return null;
      let sz = n || 256;
      while (sz > Math.min(this.W, this.H)) sz >>= 1;
      if (sz < 16) return null;

      const gl = this.gl;
      gl.viewport(0, 0, this.W, this.H);
      let input = this.srcTex;
      let k = 0;
      for (const L of this.layers) {
        if (L === sel) break;
        if (!L.enabled) continue;
        this._runLayer(L, input, this.targets[k].fbo);
        input = this.targets[k].tex;
        k = 1 - k;
      }

      const x0 = (this.W - sz) >> 1;
      const y0 = (this.H - sz) >> 1;
      const before = new Uint8Array(sz * sz * 4);
      const after = new Uint8Array(sz * sz * 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[4].fbo);
      this._drawPass(this.copyProg, input);
      gl.readPixels(x0, y0, sz, sz, gl.RGBA, gl.UNSIGNED_BYTE, before);

      this._runLayer(sel, input, this.targets[5].fbo);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[5].fbo);
      gl.readPixels(x0, y0, sz, sz, gl.RGBA, gl.UNSIGNED_BYTE, after);

      return { before, after, n: sz };
    }

    /** Capture center n×n patch from current final output (for S12 Hann window demo) */
    captureCurrentOutput(n) {
      if (!this.available || !this.srcTex) return null;
      let sz = n || 256;
      while (sz > Math.min(this.W, this.H)) sz >>= 1;
      const gl = this.gl;
      const x0 = (this.W - sz) >> 1;
      const y0 = (this.H - sz) >> 1;
      const out = new Uint8Array(sz * sz * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(x0, y0, sz, sz, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return { pixels: out, n: sz };
    }

    /** Run the EXACT 16-case zero-pixel-diff self-test on the live GPU */
    runSelfTest() {
      if (!this.available || !this.srcTex) return [];
      const gl = this.gl;
      const saved = this.layers.map((L) => ({
        enabled: L.enabled,
        params: Object.assign({}, L.params),
      }));
      const savedShowOrig = this.showOriginal;
      const savedSplit = this.splitMode;
      const savedGeoMode = this.geoViewMode;

      this.splitMode = null;
      this.geoViewMode = 0;

      const readScreen = () => {
        const out = new Uint8Array(this.W * this.H * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, out);
        return out;
      };

      let ref = this.refPixels;
      if (this.sourceKind === 'scene' || !ref) {
        this.showOriginal = true;
        this.render();
        ref = readScreen();
      }
      this.showOriginal = false;

      const only = (id, vals) => {
        const L = this.byId(id);
        L.enabled = true;
        Object.assign(L.params, vals);
      };

      const cases = [
        ['01 All layers OFF (passthrough)', () => {}],
        ['02 Cartoon 1 · Kuwahara (r = 0)', () => only('kuwahara', { radius: 0 })],
        ['03 Cartoon 2 · Bands (mix = 0)', () => only('bands', { mix: 0 })],
        ['04 Cartoon 3 · Saturation (s = 1)', () => only('saturate', { sat: 1 })],
        ['05 Cartoon 4 · Halftone (amount = 0)', () => only('halftone', { amount: 0 })],
        ['06 Cartoon 5 · Outline (ink = 0)', () => only('outline', { ink: 0 })],
        ['07 CRT 1 · Pixelate (b = 1, direct)', () => only('pixelate', { block: 1, prefilter: 0 })],
        ['08 CRT 1 · Pixelate (b = 1, prefilter)', () => only('pixelate', { block: 1, prefilter: 1 })],
        ['09 CRT 2 · Quantize (8-bit, no dither)', () => only('quantize', { bits: 8, dither: 0 })],
        ['10 CRT 2 · Quantize (8-bit, full dither)', () => only('quantize', { bits: 8, dither: 1 })],
        ['11 CRT 3 · Chroma Blur (σ = 0)', () => only('chroma', { sigma: 0 })],
        ['12 CRT 4 · Aberration (offset = 0)', () => only('aberr', { radial: 0, shift: 0 })],
        ['13 CRT 5 · Scanlines (depth=0, mask=0)', () => only('scan', { depth: 0, mask: 0, square: 0 })],
        ['14 CRT 6 · Glow (strength = 0)', () => only('glow', { strength: 0 })],
        ['15 CRT 7 · Barrel (curve=0, vig=0)', () => only('barrel', { curve: 0, vignette: 0 })],
        ['16 CRT 8 · Noise (noise=0, flicker=0)', () => only('noise', { noise: 0, flicker: 0 })],
      ];

      const results = cases.map(([label, setup]) => {
        for (const L of this.layers) L.enabled = false;
        setup();
        this.render();
        const out = readScreen();
        let diff = 0;
        for (let i = 0; i < out.length; i += 4) {
          if (out[i] !== ref[i] || out[i + 1] !== ref[i + 1] || out[i + 2] !== ref[i + 2]) diff++;
        }
        return { label, diff, pass: diff === 0 };
      });

      // Restore state
      this.layers.forEach((L, i) => {
        L.enabled = saved[i].enabled;
        L.params = saved[i].params;
      });
      this.showOriginal = savedShowOrig;
      this.splitMode = savedSplit;
      this.geoViewMode = savedGeoMode;
      this.render();
      return results;
    }

    mount(containerEl) {
      if (!this.available || !containerEl) return;
      containerEl.innerHTML = '';
      containerEl.appendChild(this.canvas);
    }

    startLoop() {
      if (this.running) return;
      this.running = true;
      this.lastTickTs = performance.now();
      const step = (now) => {
        if (!this.running) return;
        const rawDt = now - this.lastTickTs;
        if (rawDt > 1 && rawDt < 500) {
          this.fps = this.fps * 0.85 + (1000 / rawDt) * 0.15;
        }
        const dt = Math.min(0.1, rawDt / 1000);
        this.lastTickTs = now;
        let redraw = false;

        if (this.sourceKind === 'scene' && this.gbuf && !this.freezeScene) {
          this.sceneTime += dt;
          if (this.autoRotate && !this.dragging) {
            if (this.cam.yaw > 0.95) this.swing = -1;
            if (this.cam.yaw < -0.75) this.swing = 1;
            this.cam.yaw += 0.18 * dt * this.swing;
          }
          this.renderScene();
          redraw = true;
        }

        const noiseL = this.byId('noise');
        const noiseActive =
          noiseL &&
          ((noiseL.enabled && !this.showOriginal) ||
            (this.splitMode && (this.splitMode.leftPred(noiseL) || this.splitMode.rightPred(noiseL)))) &&
          (noiseL.params.noise > 0 || noiseL.params.flicker > 0);

        if (noiseActive) {
          this.frame = (this.frame + 1) % 100000;
          redraw = true;
        }

        if (redraw) this.render();
        this.rafId = requestAnimationFrame(step);
      };
      this.rafId = requestAnimationFrame(step);
    }

    stopLoop() {
      this.running = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.onAfterRender = null;
    }

    setLowGpu(flag) {
      this.lowGpu = !!flag;
      this.freezeScene = !!flag;
      if (this.sourceKind === 'scene') {
        this.setSource('scene', {
          w: this.lowGpu ? 640 : 960,
          h: this.lowGpu ? 360 : 540,
        });
      }
    }
  }

  global.FilterLabEngine = FilterLabEngine;
})(window);
