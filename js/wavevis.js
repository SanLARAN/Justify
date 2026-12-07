'use strict';
// «Моя волна»: живая визуализация в духе MilkDrop. Каждый кадр — трансформированная копия
// предыдущего (зум от обложки, микроповорот, волновое искажение от баса) с затуханием, поэтому
// всё, что попало в кадр, размножается в бесконечные светящиеся шлейфы. В этот поток вбрасываются
// спектральная корона вокруг обложки и рой частиц: каждой частице достаётся своя полоса частот
// (танцует в такт ей) и свой цвет из пикселей обложки трека — обложка буквально растворяется в поле.
// Без обложки палитра серебряная. Без WebGL2 остаются 2D-волны (wave.js подменяет сам).
(() => {
  const V = window.V;
  const G = (V.wavevis = {});
  const NB = 192; // полос спектра
  const NPART = 3072; // частиц в полном качестве
  const FMIN = 32;
  const FMAX = 15000;

  // ---------- шейдеры ----------
  const VS_FULL = `#version 300 es
  out vec2 vUV;
  void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

  // Сердце эффекта: предыдущий кадр читается с трансформацией и затуханием.
  // Зум делит радиус — содержимое «уезжает» от центра; ударная волна — кольцо, толкающее пиксели наружу.
  const FS_FEED = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 o;
  uniform sampler2D uPrev;
  uniform vec2 uCenter;  // центр обложки, uv
  uniform float uAsp;    // ширина/высота
  uniform vec4 uWarp;    // зум, поворот, амплитуда ряби, частота ряби
  uniform vec4 uFb;      // затухание, время, удар, радиус фронта удара
  void main() {
    vec2 d = vUV - uCenter;
    d.x *= uAsp;
    float r = length(d);
    float cs = cos(uWarp.y), sn = sin(uWarp.y);
    d = mat2(cs, -sn, sn, cs) * d;
    float ripple = uWarp.z * sin(r * uWarp.w - uFb.y * 2.2) * exp(-r * 1.4);
    float band = exp(-pow((r - uFb.w) / 0.085, 2.0)) * uFb.z * 0.06;
    float zoom = uWarp.x + ripple + band;
    d /= max(0.9, zoom);
    d.x /= uAsp;
    vec3 c = texture(uPrev, uCenter + d).rgb * uFb.x;
    // Микродрейф каналов — медленная эволюция цвета, фирменная «психоделичность»;
    // свежая краска от короны и частиц каждый кадр возвращает палитру обложки, поэтому дрейф не уносит.
    c = mix(c, c.gbr, 0.012);
    o = vec4(c, 1.0);
  }`;

  // Спектральная корона: лента-кольцо вокруг обложки, радиус лепестка — уровень полосы частот.
  // Яркость крошечная намеренно: feedback многократно усиливает всё, что в него попало.
  const VS_RING = `#version 300 es
  precision highp float;
  uniform sampler2D uSpec;
  uniform vec2 uCenter;
  uniform float uAsp;
  uniform vec3 uGeom;    // радиус обложки (в единицах высоты), толщина ленты, число полос
  uniform float uKick;
  uniform float uDtK;    // поправка на кадровую частоту: инъекция за единицу времени, а не за кадр
  uniform sampler2D uPal;
  out vec3 vCol; out float vA;
  void main() {
    int seg = gl_VertexID >> 1;
    float side = float(gl_VertexID & 1);
    float fi = float(seg) / (uGeom.z - 1.0);
    // Полный круг, басы внизу, верха наверху — зеркально по обе стороны. Без зеркала басы и
    // верха сходились в одной точке внизу, и на громком басу там появлялся отвесный «шов».
    float ang = (fi - 0.25) * 6.28318;
    float sp = texture(uSpec, vec2(1.0 - abs(fi * 2.0 - 1.0), 0.5)).r;
    float rad = uGeom.x * (1.06 + uKick * 0.05) + sp * sp * 0.34 + side * uGeom.y;
    vec2 p = uCenter + vec2(cos(ang) * rad / uAsp, sin(ang) * rad);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
    vCol = texture(uPal, vec2(fi, 0.5)).rgb;
    // Кольцо разбегается вместе с зумом — пиксель успевает поймать лишь пару кадров ленты,
    // поэтому яркость инъекции заведомо высокая: накопление в шлейфе делает её мягкой.
    vA = (0.04 + sp * sp * 0.95) * (0.65 + uKick * 0.7) * uDtK;
  }`;
  const FS_RING = `#version 300 es
  precision mediump float;
  in vec3 vCol; in float vA; out vec4 o;
  void main() { o = vec4(vCol * vA, vA); }`;

  // Частицы: процедурный рой. Орбиты вокруг обложки с турбулентностью; бас распирает радиусы,
  // середина раскручивает, удар — импульс наружу с затуханием по расстоянию. Своя полоса частот
  // решает яркость и размер, своя ячейка палитры — цвет. Рисуются в feedback → оставляют шлейфы,
  // которые сам буфер продолжает размазывать: видна инерция без всякой симуляции состояния.
  const VS_PART = `#version 300 es
  precision highp float;
  uniform sampler2D uSpec;
  uniform sampler2D uPal;
  uniform vec2 uCenter;
  uniform float uAsp;
  uniform vec4 uAudio;   // бас, середина, удар, время
  uniform vec2 uMisc;    // dpr, разброс скоростей (0 — штиль)
  uniform float uDtK;
  out vec3 vCol; out float vA;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    float i = float(gl_VertexID);
    float h1 = hash(i + 13.1), h2 = hash(i + 71.7), h3 = hash(i + 151.3), h4 = hash(i + 231.1);
    float sp = texture(uSpec, vec2(h1, 0.5)).r;
    float dir = h3 < 0.5 ? -1.0 : 1.0;
    float speed = (0.03 + h2 * 0.20) * dir * (0.4 + uMisc.y + uAudio.y * 1.6);
    float ang = h2 * 6.28318 + uAudio.w * speed;
    ang += 0.4 * sin(uAudio.w * (0.25 + h4 * 0.5) + h1 * 6.28318) * (0.25 + uAudio.y * 0.8);
    float rad = mix(0.06, 0.66, pow(h1, 0.72));
    rad *= 1.0 + uAudio.x * 0.30 + uAudio.z * 0.45 * exp(-rad * 2.2);
    rad += 0.05 * sin(uAudio.w * (0.4 + h3 * 0.7) + h2 * 6.28318);
    vec2 p = uCenter + vec2(cos(ang) * rad / uAsp, sin(ang) * rad);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
    float tw = 0.55 + 0.45 * sin(uAudio.w * (1.0 + h4 * 3.0) + h3 * 40.0);
    gl_PointSize = (1.7 + sp * 4.2 + uAudio.z * 1.8) * uMisc.x * tw;
    vCol = texture(uPal, vec2(h4 * 0.94 + 0.03, 0.5)).rgb;
    vA = (0.07 + sp * sp * 0.45) * (0.5 + 0.5 * tw) * (0.7 + uAudio.z * 0.6) * uDtK;
  }`;
  const FS_PART = `#version 300 es
  precision mediump float;
  in vec3 vCol; in float vA; out vec4 o;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float a = vA * exp(-dot(d, d) * 14.0);
    o = vec4(vCol * a, a);
  }`;

  const FS_DOWN = `#version 300 es
  precision mediump float;
  in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTex; out vec4 o;
  void main() {
    vec2 d = uTex;
    o = 0.25 * (texture(uSrc, vUV + vec2(-d.x, -d.y)) + texture(uSrc, vUV + vec2(d.x, -d.y)) + texture(uSrc, vUV + vec2(-d.x, d.y)) + texture(uSrc, vUV + vec2(d.x, d.y)));
  }`;
  const FS_BLUR = `#version 300 es
  precision mediump float;
  in vec2 vUV; uniform sampler2D uSrc; uniform vec2 uDir; out vec4 o;
  void main() {
    o = texture(uSrc, vUV) * 0.227;
    o += (texture(uSrc, vUV + uDir * 1.385) + texture(uSrc, vUV - uDir * 1.385)) * 0.316;
    o += (texture(uSrc, vUV + uDir * 3.231) + texture(uSrc, vUV - uDir * 3.231)) * 0.070;
  }`;
  const FS_COMP = `#version 300 es
  precision mediump float;
  in vec2 vUV; uniform sampler2D uScene; uniform sampler2D uBloom; uniform float uBloomK; out vec4 o;
  void main() {
    vec3 c = texture(uScene, vUV).rgb + texture(uBloom, vUV).rgb * uBloomK;
    c = 1.0 - exp(-c * 2.1);
    // Мягкие края: без них холст обрезает шлейфы прямоугольником — виден стык на кромке.
    vec2 e = abs(vUV - 0.5) * 2.0;
    c *= (1.0 - smoothstep(0.72, 1.0, e.x)) * (1.0 - smoothstep(0.5, 0.96, e.y));
    c = pow(c, vec3(1.1));
    float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
    o = vec4(c, a);
  }`;

  function compile(gl, vs, fs) {
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }

  // Спектр → уровни полос: логарифмическая шкала, компенсация наклона, автоусиление — как в wave3d.
  function makeSpectrum() {
    const raw = new Float32Array(NB);
    let buf = null;
    let map = null;
    let key = '';
    let ref = -45;
    const build = (n, sr) => {
      const bw = sr / (2 * n);
      const cpo = (NB - 1) / Math.log2(FMAX / FMIN);
      const m = [];
      for (let j = 0; j < NB; j++) {
        const f = FMIN * Math.pow(FMAX / FMIN, j / (NB - 1));
        const lo = (f * Math.pow(2, -0.5 / cpo)) / bw;
        const hi = (f * Math.pow(2, 0.5 / cpo)) / bw;
        m.push({ f, b: f / bw, lo: Math.max(1, Math.ceil(lo)), hi: Math.min(n - 1, Math.floor(hi)), tilt: 4.3 * Math.log2(f / 1000), zone: f < 150 ? 0 : f < 2000 ? 1 : 2 });
      }
      return m;
    };
    return {
      raw,
      read(an, dt) {
        const n = an.frequencyBinCount;
        buf = V.eq.floats();
        if (!buf) return null;
        const k = `${n}|${an.context.sampleRate}`;
        if (k !== key) { map = build(n, an.context.sampleRate); key = k; }
        let mx = -200;
        for (let j = 0; j < NB; j++) {
          const c = map[j];
          let db;
          if (c.hi - c.lo < 1) {
            const i0 = Math.min(n - 2, Math.max(0, Math.floor(c.b)));
            const t = c.b - i0;
            db = buf[i0] * (1 - t) + buf[i0 + 1] * t;
          } else {
            let p = 0;
            for (let i = c.lo; i <= c.hi; i++) p += Math.pow(10, buf[i] / 10);
            db = 10 * Math.log10(p / (c.hi - c.lo + 1) + 1e-20);
          }
          if (!Number.isFinite(db)) db = -200;
          raw[j] = db + c.tilt;
          if (raw[j] > mx) mx = raw[j];
        }
        ref = Math.max(mx, ref - 9 * dt, -74);
        const range = 50;
        const gain = 0.55 + 0.45 * Math.max(0, Math.min(1, (ref + 64) / 30));
        const zone = [0, 0, 0];
        const zn = [0, 0, 0];
        let sum = 0;
        for (let j = 0; j < NB; j++) {
          const v = gain * Math.pow(Math.max(0, Math.min(1, (raw[j] - (ref - range)) / range)), 1.85);
          raw[j] = v;
          sum += v;
          zone[map[j].zone] += v;
          zn[map[j].zone]++;
        }
        return { bass: zn[0] ? zone[0] / zn[0] : 0, mid: zn[1] ? zone[1] / zn[1] : 0, high: zn[2] ? zone[2] / zn[2] : 0, mean: sum / NB };
      },
    };
  }

  G.mount = (cv, host, opts = {}) => {
    let gl = null;
    try { gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'default' }); } catch { gl = null; }
    if (!gl) return null;
    let pr;
    try {
      pr = {
        feed: compile(gl, VS_FULL, FS_FEED),
        ring: compile(gl, VS_RING, FS_RING),
        part: compile(gl, VS_PART, FS_PART),
        down: compile(gl, VS_FULL, FS_DOWN),
        blur: compile(gl, VS_FULL, FS_BLUR),
        comp: compile(gl, VS_FULL, FS_COMP),
      };
    } catch (e) {
      console.warn('Визуализация волны недоступна:', e && e.message);
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return null;
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    // Half-float рендертаргеты: в RGBA8 слабые шлейфы (единицы уровней из 255) умирают
    // от квантования при каждом домножении на затухание — получается туман вместо длинных следов.
    const f16 = !!gl.getExtension('EXT_color_buffer_float');
    const mkTex = (w, h, filter) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (f16) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return tex;
    };
    const target = (w, h) => {
      const tex = mkTex(w, h, gl.LINEAR);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb, w, h };
    };
    // спектр: 192×1, уровни полос текущего кадра
    const specTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, specTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NB, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(NB));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    // палитра обложки: 64×1; начальная — серебряная
    const palTex = gl.createTexture();
    const palBytes = new Uint8Array(64 * 4);
    const silverPal = () => {
      for (let i = 0; i < 64; i++) {
        const v = 150 + Math.round(105 * (i / 63));
        palBytes[i * 4] = Math.round(v * 0.95); palBytes[i * 4 + 1] = Math.round(v * 0.97); palBytes[i * 4 + 2] = v; palBytes[i * 4 + 3] = 255;
      }
    };
    silverPal();
    gl.bindTexture(gl.TEXTURE_2D, palTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 64, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, palBytes);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

    let fbs = null;
    const freeTargets = () => { if (fbs) for (const t of Object.values(fbs)) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } fbs = null; };

    const spec = makeSpectrum();
    const lv = new Float32Array(NB);
    const lvSm = new Float32Array(NB); // спектр после сглаживания по частоте — волна вместо иголок
    const lvOut = new Float32Array(NB);
    const specBytes = new Uint8Array(NB);
    // гауссово окно радиуса 4 (биномиальные веса, сумма 256): узкие пики гармоник шириной
    // в 1-3 полосы растворяются, а холмы шире ~10 полос — музыкальный рельеф — остаются
    const BLUR = [1, 8, 28, 56, 70, 56, 28, 8, 1];
    const reduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    let raf = 0;
    let visible = true;
    let dead = false;
    let last = 0;
    let t = Math.random() * 100;
    let kick = 0;
    let energy = 0;
    let bassSm = 0;
    let midSm = 0;
    let bassAvg = 0;
    let lastKick = 0;
    let kickFront = 10; // фронт ударной волны далеко за экраном, пока ударов не было
    let slowAvg = 16;
    let quality = 1;
    let triedGraph = false;
    let cxy = null;
    let covPx = 0;
    let coverUrl = '';
    let palAt = 0;
    let palBusy = false;
    const born = performance.now();

    const analyser = () => {
      const E = V.eq;
      if (!E) return null;
      if (!E.analyser() && !triedGraph && V.player && V.player.isPlaying()) {
        triedGraph = true;
        try { if (E.ensure()) E.resume(); } catch {}
      }
      const main = E.analyser && E.analyser();
      if (!main) return null;
      return main;
    };

    // Палитра из обложки: 8×8 пикселей в полосу 64×1 с лёгким подъёмом насыщенности.
    // Без обложки — серебро: цвет на сцене принадлежит музыке.
    async function loadPalette(url) {
      if (palBusy) return;
      palBusy = true;
      try {
        if (!url) { silverPal(); uploadPal(); return; }
        const data = await V.api('imageData', { url });
        if (!data) return;
        const img = new Image();
        img.src = data;
        await img.decode();
        if (url !== coverUrl) return; // трек сменился, пока грузили
        const c = document.createElement('canvas');
        c.width = 8; c.height = 8;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 8, 8);
        const px = ctx.getImageData(0, 0, 8, 8).data;
        for (let i = 0; i < 64; i++) {
          let r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
          const avg = (r + g + b) / 3;
          r = Math.max(0, Math.min(255, avg + (r - avg) * 1.4));
          g = Math.max(0, Math.min(255, avg + (g - avg) * 1.4));
          b = Math.max(0, Math.min(255, avg + (b - avg) * 1.4));
          // Совсем тёмные пиксели поднимаем — иначе частицы-«тени» невидимы.
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (luma < 28) { const k = 28 / Math.max(1, luma); r = Math.min(255, r * k + 8); g = Math.min(255, g * k + 8); b = Math.min(255, b * k + 10); }
          palBytes[i * 4] = r; palBytes[i * 4 + 1] = g; palBytes[i * 4 + 2] = b; palBytes[i * 4 + 3] = 255;
        }
        uploadPal();
      } catch {} finally { palBusy = false; }
    }
    function uploadPal() {
      if (dead) return;
      gl.bindTexture(gl.TEXTURE_2D, palTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 1, gl.RGBA, gl.UNSIGNED_BYTE, palBytes);
    }

    // Мягкое синтетическое «дыхание» полос, когда звук ещё не пошёл — сцена живая даже в покое.
    const synth = (j, amp, speed, beat) => {
      const x = (j / (NB - 1)) * 2 - 1;
      const s = t * speed;
      const n = 0.5 + 0.24 * Math.sin(x * 3.1 + s * 0.9) + 0.16 * Math.sin(x * 7.7 - s * 1.31 + 1.7) + 0.1 * Math.sin(x * 15.3 + s * 2.2 + 0.4);
      return Math.max(0, Math.min(1, amp * Math.pow(n, 1.6) * (0.85 + 0.15 * Math.sin(s * 0.7 + x * 2.0)) * (1 + beat)));
    };

    function frame(now) {
      raf = 0;
      if (dead) return;
      if (!host.isConnected) { if (host.dataset.mounted || now - born > 8000) { destroy(); return; } loop(); return; }
      host.dataset.mounted = '1';
      if (!visible || document.hidden || gl.isContextLost()) return;
      const slow = reduce.matches;
      const minDt = slow ? 1000 / 24 : quality < 1 ? 1000 / 40 : 1000 / 62;
      if (last && now - last < minDt) { loop(); return; }
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      if (last) slowAvg += ((now - last) - slowAvg) * 0.05;
      last = now;
      t += dt * (slow ? 0.3 : 1);
      if (quality === 1 && !G.fullQuality && t > 4 && slowAvg > 30 && !slow) quality = 0.6;

      // ---- звук ----
      const playing = !!(V.player && V.player.isPlaying());
      const busy = host.classList.contains('loading');
      const an = playing ? analyser() : null;
      let st = null;
      if (an) st = spec.read(an, dt);
      const beatPh = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.9)), 8) * 0.35;
      for (let j = 0; j < NB; j++) {
        let v;
        if (st) v = spec.raw[j];
        else if (busy) v = synth(j, 0.62, 2.6, 0);
        else if (playing) v = synth(j, 0.78, 1.4, beatPh);
        else v = synth(j, 0.62, 0.45, 0);
        const k = v > lv[j] ? 1 - Math.exp(-dt / 0.05) : 1 - Math.exp(-dt / (st ? 0.24 : 0.5));
        lv[j] += (v - lv[j]) * k;
      }
      const mean = st ? st.mean : 0.2;
      energy += (mean - energy) * (1 - Math.exp(-dt / 0.3));
      const bassNow = st ? st.bass : mean * 0.8;
      const midNow = st ? st.mid : mean;
      bassSm += (bassNow - bassSm) * (1 - Math.exp(-dt / 0.08));
      midSm += (midNow - midSm) * (1 - Math.exp(-dt / 0.15));
      if (st) {
        const flux = st.bass - bassAvg;
        bassAvg += (st.bass - bassAvg) * (1 - Math.exp(-dt / 0.4));
        if (flux > 0.1 && t - lastKick > 0.2) {
          kick = Math.min(1, kick + flux * 2.6);
          lastKick = t;
          if (!slow) kickFront = 0; // ударная волна побежала от обложки
        }
      }
      kick *= Math.exp(-dt / 0.24);
      kickFront += dt * 1.1; // скорость разбегания фронта в единицах высоты экрана

      // ---- палитра трека ----
      if (now - palAt > 700) {
        palAt = now;
        const tr = V.player && V.player.current;
        const url = tr ? V.coverOf(tr) : '';
        if (url !== coverUrl) { coverUrl = url; loadPalette(url); }
      }

      // ---- размеры ----
      const r = cv.getBoundingClientRect();
      if (!r.width || !r.height) { loop(); return; }
      const dpr = Math.min(quality < 1 ? 1 : 1.5, window.devicePixelRatio || 1);
      const W = Math.max(2, Math.round(r.width * dpr));
      const H = Math.max(2, Math.round(r.height * dpr));
      if (cv.width !== W || cv.height !== H || !fbs) {
        cv.width = W; cv.height = H;
        freeTargets();
        const fs = quality < 1 ? 0.6 : 1; // feedback в пониженном качестве — размазать всё равно размажется
        const fw = Math.max(2, Math.round(W * fs));
        const fh = Math.max(2, Math.round(H * fs));
        const bw = Math.max(2, Math.round(W / 4));
        const bh = Math.max(2, Math.round(H / 4));
        fbs = { a: target(fw, fh), b: target(fw, fh), ba: target(bw, bh), bb: target(bw, bh) };
      }
      // центр и размер обложки
      let tx = W / 2;
      let ty = H * 0.42;
      let coverR = H * 0.15;
      const anc = opts.anchor && opts.anchor();
      if (anc && anc.isConnected) {
        const b = anc.getBoundingClientRect();
        if (b.width) {
          tx = (b.left + b.width / 2 - r.left) * dpr;
          ty = (b.top + b.height / 2 - r.top) * dpr;
          coverR = (b.width / 2) * dpr * 1.1;
        }
      }
      if (cxy && cxy.W === W && cxy.H === H) { cxy.x += (tx - cxy.x) * 0.12; cxy.y += (ty - cxy.y) * 0.12; cxy.r += (coverR - cxy.r) * 0.12; } else cxy = { x: tx, y: ty, r: coverR, W, H };
      covPx = cxy.r;

      // ---- спектр в текстуру ----
      // Сглаживание по частотной оси: иначе узкие пики отдельных гармоник дают «иголки».
      // После свёртки остаются перекатные волны — как синтетическая анимация при поиске трека.
      // Синтетика (synth) и так гладкая, но лишний проход ей не вредит. Лёгкий подъём ×1.18
      // компенсирует размытие пиков свёрткой, края — с replication-продолжением.
      // Два прохода свёртки = гауссиан радиуса 8: даже одиночная громкая гармоника
      // размазывается в плавный холм шириной ~30° по кругу короны, иголок не остаётся.
      // Важно: lv — состояние временно́го сглаживания, его нельзя затирать, поэтому второй
      // проход пишется в lvOut.
      for (let j = 0; j < NB; j++) {
        let acc = 0;
        for (let q = -4; q <= 4; q++) acc += lv[Math.min(NB - 1, Math.max(0, j + q))] * BLUR[q + 4];
        lvSm[j] = acc / 256;
      }
      for (let j = 0; j < NB; j++) {
        let acc = 0;
        for (let q = -4; q <= 4; q++) acc += lvSm[Math.min(NB - 1, Math.max(0, j + q))] * BLUR[q + 4];
        lvOut[j] = acc / 256;
      }
      for (let j = 0; j < NB; j++) {
        const v0 = Math.max(0, Math.min(1, lvOut[j] * 1.3));
        const comp = (1 - Math.exp(-2.1 * v0)) / 0.8775; // soft-knee: нормировка так, что 1 -> 1
        specBytes[j] = Math.round(Math.max(0, Math.min(1, comp)) * 255);
      }
      gl.bindTexture(gl.TEXTURE_2D, specTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NB, 1, gl.RED, gl.UNSIGNED_BYTE, specBytes);

      // ---- параметры feedback ----
      // Зум и поворот масштабируются на dt, чтобы темп не зависел от кадровой частоты.
      const fpsK = dt * 60;
      const zoom = 1 + (0.0055 + energy * 0.006 + kick * 0.004) * fpsK * (slow ? 0.3 : 1);
      const rot = (Math.sin(t * 0.13) * 0.4 + Math.sin(t * 0.071) * 0.2) * 0.0022 * fpsK * (slow ? 0 : 1) * (1 + midSm * 1.5);
      const rippleAmp = (slow ? 0.15 : 1) * (0.0016 + bassSm * 0.004 + kick * 0.004) * fpsK;
      const decay = Math.pow(slow ? 0.93 : 0.982 - energy * 0.028, fpsK);
      const f = fbs.a;
      // uv-координаты центра (feedback-кадр масштабирован, но uv относительные — совпадают)
      const cu = cxy.x / W;
      const cvv = 1 - cxy.y / H; // gl-ориентация: низ = 0
      const asp = W / H;

      gl.disable(gl.DEPTH_TEST);
      // 1. feedback: читать b, писать в a
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
      gl.viewport(0, 0, f.w, f.h);
      gl.useProgram(pr.feed.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fbs.b.tex);
      gl.uniform1i(pr.feed.u.uPrev, 0);
      gl.uniform2f(pr.feed.u.uCenter, cu, cvv);
      gl.uniform1f(pr.feed.u.uAsp, asp);
      gl.uniform4f(pr.feed.u.uWarp, zoom, rot, rippleAmp, 26);
      gl.uniform4f(pr.feed.u.uFb, decay, t, slow ? 0 : kick, kickFront);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 2. инъекция в тот же кадр: корона + частицы, аддитивно
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const bindSpecPal = (pu) => {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, specTex);
        gl.uniform1i(pu.uSpec, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, palTex);
        gl.uniform1i(pu.uPal, 1);
      };
      gl.useProgram(pr.ring.p);
      bindSpecPal(pr.ring.u);
      gl.uniform2f(pr.ring.u.uCenter, cu, cvv);
      gl.uniform1f(pr.ring.u.uAsp, asp);
      gl.uniform3f(pr.ring.u.uGeom, covPx / H, 0.007, NB);
      gl.uniform1f(pr.ring.u.uKick, kick);
      gl.uniform1f(pr.ring.u.uDtK, Math.min(2, fpsK));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, NB * 2);

      gl.useProgram(pr.part.p);
      bindSpecPal(pr.part.u);
      gl.uniform2f(pr.part.u.uCenter, cu, cvv);
      gl.uniform1f(pr.part.u.uAsp, asp);
      gl.uniform4f(pr.part.u.uAudio, bassSm, midSm, slow ? 0 : kick, t);
      gl.uniform2f(pr.part.u.uMisc, dpr * (f.w / W), st ? 1 : 0.35);
      gl.uniform1f(pr.part.u.uDtK, Math.min(2, fpsK));
      gl.drawArrays(gl.POINTS, 0, quality < 1 ? NPART / 2 : NPART);

      // 3. bloom: уменьшить, размыть
      gl.disable(gl.BLEND);
      const pass = (p, dst, src, set) => {
        gl.useProgram(p.p);
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
        gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform1i(p.u.uSrc !== undefined ? p.u.uSrc : p.u.uScene, 0);
        if (set) set(p.u);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      pass(pr.down, fbs.ba, f, (pu) => gl.uniform2f(pu.uTex, 1 / f.w, 1 / f.h));
      for (let i = 0; i < 2; i++) {
        pass(pr.blur, fbs.bb, fbs.ba, (pu) => gl.uniform2f(pu.uDir, (1 + i) / fbs.ba.w, 0));
        pass(pr.blur, fbs.ba, fbs.bb, (pu) => gl.uniform2f(pu.uDir, 0, (1 + i) / fbs.ba.h));
      }
      // 4. композит на экран
      pass(pr.comp, null, f, (pu) => {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, fbs.ba.tex);
        gl.uniform1i(pu.uBloom, 1);
        gl.uniform1f(pu.uBloomK, 1.2 + kick * 0.9 + energy * 0.6);
      });
      // меняем буферы местами: только что записанный кадр станет «предыдущим» для следующего
      const tmp = fbs.a; fbs.a = fbs.b; fbs.b = tmp;
      loop();
    }
    function loop() { if (!raf && !dead) raf = requestAnimationFrame(frame); }
    const io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); if (visible) loop(); });
    io.observe(host);
    const onVis = () => loop();
    document.addEventListener('visibilitychange', onVis);
    const onLost = (e) => { e.preventDefault(); if (raf) cancelAnimationFrame(raf); raf = 0; };
    cv.addEventListener('webglcontextlost', onLost);
    function destroy() {
      if (dead) return;
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      cv.removeEventListener('webglcontextlost', onLost);
      try {
        freeTargets();
        gl.deleteTexture(specTex);
        gl.deleteTexture(palTex);
        for (const p of Object.values(pr)) gl.deleteProgram(p.p);
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch {}
    }
    loop();
    return destroy;
  };
})();
