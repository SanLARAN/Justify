'use strict';
// Моушен-примитивы для «Итогов» и тестов: живой WebGL-фон «аврора», 3D-наклон карточек за курсором,
// кольцо обложек в перспективе, счётчики, появление по скроллу и конфетти. Всё без библиотек,
// уважает prefers-reduced-motion и засыпает, когда элемент не виден.
(() => {
  const V = window.V;
  const FX = (V.fx = {});
  const h = V.h;
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  FX.reduced = reduced;

  // ---------- видимость ----------
  const io = new IntersectionObserver((es) => es.forEach((e) => { const f = watched.get(e.target); if (f) f(e.isIntersecting); }), { threshold: 0.02 });
  const watched = new WeakMap();
  const watch = (el, fn) => { watched.set(el, fn); io.observe(el); return () => { io.unobserve(el); watched.delete(el); }; };

  // ---------- аврора (WebGL2) ----------
  const VS = `#version 300 es
  in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
  const FS = `#version 300 es
  precision highp float;
  uniform vec2 uRes; uniform float uT; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; uniform float uK;
  out vec4 o;
  vec2 hash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(dot(hash(i), f), dot(hash(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
               mix(dot(hash(i + vec2(0, 1)), f - vec2(0, 1)), dot(hash(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes; vec2 q = uv; q.x *= uRes.x / uRes.y;
    float t = uT * 0.08;
    vec2 w = vec2(fbm(q * 1.2 + t), fbm(q * 1.2 - t * 0.7 + 4.0));
    float n = fbm(q * 1.6 + w * 1.4 + t * 0.5);
    float m = fbm(q * 0.8 - w * 0.9 - t * 0.3 + 2.0);
    vec3 col = mix(uA, uB, smoothstep(-0.35, 0.55, n));
    col = mix(col, uC, smoothstep(0.05, 0.7, m) * 0.85);
    float glow = smoothstep(0.65, 0.0, length(uv - vec2(0.72, 0.25))) * 0.35;
    col += uC * glow;
    float vig = smoothstep(1.25, 0.25, length(uv - 0.5));
    col *= 0.35 + 0.65 * vig;
    col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.035;
    o = vec4(col * uK, 1.0);
  }`;
  const hex = (c) => { const m = /rgb\((\d+),\s*(\d+),\s*(\d+)/.exec(String(c)); if (m) return [m[1] / 255, m[2] / 255, m[3] / 255]; const n = parseInt(String(c).replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  FX.SILVER = ['#050505', '#1c1c1c', '#4d4d4d'];
  FX.aurora = (host, { colors = ['#0b3d2e', '#1ed760', '#7b2ff7'], dim = 1 } = {}) => {
    const cv = h('canvas', { class: 'fx-aurora', 'aria-hidden': 'true' });
    host.append(cv);
    host.style.setProperty('--fxA', colors[0]); host.style.setProperty('--fxB', colors[1]); host.style.setProperty('--fxC', colors[2]);
    let gl = null;
    try { gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); } catch { gl = null; }
    const noop = () => cv.remove();
    noop.set = (c) => { host.style.setProperty('--fxA', c[0]); host.style.setProperty('--fxB', c[1]); host.style.setProperty('--fxC', c[2]); };
    if (!gl || reduced()) { cv.classList.add('css'); return noop; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { cv.classList.add('css'); return noop; }
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n) => gl.getUniformLocation(prog, n);
    gl.uniform3fv(U('uA'), hex(colors[0])); gl.uniform3fv(U('uB'), hex(colors[1])); gl.uniform3fv(U('uC'), hex(colors[2])); gl.uniform1f(U('uK'), dim);
    const uRes = U('uRes'), uT = U('uT');
    let raf = 0, visible = true, alive = true;
    const t0 = performance.now();
    const size = () => {
      const r = host.getBoundingClientRect();
      const s = Math.min(window.devicePixelRatio || 1, 1.25) * 0.5; // половинное разрешение — фон размыт по природе
      const w = Math.max(2, Math.round(r.width * s)), hh = Math.max(2, Math.round(r.height * s));
      if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; gl.viewport(0, 0, w, hh); gl.uniform2f(uRes, w, hh); }
    };
    const frame = () => {
      raf = 0;
      if (!alive || !visible || document.hidden) return;
      size();
      gl.uniform1f(uT, (performance.now() - t0) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf && alive && visible && !document.hidden) raf = requestAnimationFrame(frame); };
    const unwatch = watch(host, (v) => { visible = v; kick(); });
    document.addEventListener('visibilitychange', kick);
    kick();
    const stop = () => { alive = false; cancelAnimationFrame(raf); unwatch(); document.removeEventListener('visibilitychange', kick); try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {} cv.remove(); };
    stop.set = (c) => { if (!alive) return; noop.set(c); gl.uniform3fv(U('uA'), hex(c[0])); gl.uniform3fv(U('uB'), hex(c[1])); gl.uniform3fv(U('uC'), hex(c[2])); kick(); };
    return stop;
  };

  // ---------- наклон за курсором ----------
  FX.tilt = (el, { max = 9, scale = 1.02, glare = true } = {}) => {
    if (reduced()) return el;
    el.classList.add('fx-tilt');
    if (glare) el.append(h('i', { class: 'fx-glare', 'aria-hidden': 'true' }));
    let raf = 0, px = 0, py = 0, inside = false;
    const apply = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (px - r.left) / r.width)), y = Math.min(1, Math.max(0, (py - r.top) / r.height));
      el.style.setProperty('--rx', `${((0.5 - y) * max * 2).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${((x - 0.5) * max * 2).toFixed(2)}deg`);
      el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`); el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
      el.style.setProperty('--sc', inside ? scale : 1);
    };
    el.addEventListener('pointerenter', (e) => { inside = true; el.classList.add('hover'); px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(apply); });
    el.addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(apply); });
    el.addEventListener('pointerleave', () => { inside = false; el.classList.remove('hover'); el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); el.style.setProperty('--sc', 1); });
    return el;
  };

  // ---------- параллакс сцены за курсором ----------
  FX.parallax = (el, depth = 14) => {
    if (reduced()) return el;
    let raf = 0, px = 0.5, py = 0.5;
    const apply = () => { raf = 0; el.style.setProperty('--px', ((px - 0.5) * depth).toFixed(2)); el.style.setProperty('--py', ((py - 0.5) * depth).toFixed(2)); };
    el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(); px = (e.clientX - r.left) / r.width; py = (e.clientY - r.top) / r.height; if (!raf) raf = requestAnimationFrame(apply); });
    el.addEventListener('pointerleave', () => { px = 0.5; py = 0.5; if (!raf) raf = requestAnimationFrame(apply); });
    return el;
  };

  // ---------- счётчик ----------
  FX.count = (el, to, { ms = 1500, fmt = (n) => Math.round(n).toLocaleString('ru-RU'), delay = 0 } = {}) => {
    if (reduced()) { el.textContent = fmt(to); return el; }
    el.textContent = fmt(0);
    let started = false;
    const run = () => {
      if (started) return; started = true;
      const t0 = performance.now() + delay;
      const step = (now) => {
        const k = Math.min(1, Math.max(0, (now - t0) / ms));
        el.textContent = fmt(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1 && el.isConnected) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const un = watch(el, (v) => { if (v) { run(); un(); } });
    return el;
  };

  // ---------- появление по скроллу ----------
  FX.reveal = (root) => {
    const els = root.querySelectorAll('[data-reveal]');
    if (reduced()) { els.forEach((e) => e.classList.add('in')); return; }
    els.forEach((e) => { const un = watch(e, (v) => { if (v) { e.classList.add('in'); un(); } }); });
  };

  // ---------- кольцо обложек ----------
  FX.ring = (covers, { size = 120, radius = 0, tilt = -12 } = {}) => {
    const n = Math.max(1, covers.length);
    const r = radius || Math.round((size * n) / (2 * Math.PI) * 1.25 + size * 0.5);
    const ring = h('div', { class: 'fx-ring', style: { '--n': n, '--size': `${size}px`, '--r': `${r}px`, '--tilt': `${tilt}deg` } },
      covers.map((c, i) => h('div', { class: 'fx-ring-i', style: { '--i': i } },
        c ? h('img', { src: c, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy', onerror: (e) => { e.currentTarget.replaceWith(V.icon('note', Math.round(size * 0.4))); } }) : V.icon('note', Math.round(size * 0.4)))));
    const fit = h('div', { class: 'fx-ring-fit' }, ring);
    const scene = h('div', { class: 'fx-ring-scene' }, fit);
    // Вписываем кольцо в сцену целиком: меряем проекцию обложек и масштабируем/центрируем обёртку.
    let fitRaf = 0;
    const refit = () => {
      fitRaf = 0;
      const sr = scene.getBoundingClientRect();
      if (!sr.width || !sr.height || !scene.isConnected) return;
      fit.style.transform = 'none';
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const it of ring.children) { const r = it.getBoundingClientRect(); if (!r.width) continue; x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); }
      if (!isFinite(x0)) return;
      const pad = 0.86;
      const k = Math.min(1.6, (sr.width * pad) / (x1 - x0), (sr.height * pad) / (y1 - y0));
      const dx = sr.left + sr.width / 2 - (x0 + x1) / 2, dy = sr.top + sr.height / 2 - (y0 + y1) / 2;
      fit.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${k.toFixed(3)})`;
    };
    const queueFit = () => { if (!fitRaf) fitRaf = requestAnimationFrame(refit); };
    const ro = new ResizeObserver(queueFit);
    ro.observe(scene);
    ring.querySelectorAll('img').forEach((im) => im.addEventListener('load', queueFit, { once: true }));
    // Перетаскивание крутит кольцо; авто-вращение на CSS, инерция — наша.
    let drag = null, spin = 0, vel = 0, raf = 0;
    const tick = () => { raf = 0; if (drag) return; vel *= 0.94; spin += vel; ring.style.setProperty('--spin', `${spin.toFixed(2)}deg`); if (Math.abs(vel) > 0.02 && ring.isConnected) raf = requestAnimationFrame(tick); };
    scene.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, s: spin }; vel = 0; scene.classList.add('drag'); scene.setPointerCapture(e.pointerId); });
    scene.addEventListener('pointermove', (e) => { if (!drag) return; const ns = drag.s + (e.clientX - drag.x) * 0.45; vel = ns - spin; spin = ns; ring.style.setProperty('--spin', `${spin.toFixed(2)}deg`); });
    const up = () => { if (!drag) return; drag = null; scene.classList.remove('drag'); if (!raf) raf = requestAnimationFrame(tick); };
    scene.addEventListener('pointerup', up); scene.addEventListener('pointercancel', up);
    watch(scene, (v) => { scene.classList.toggle('paused', !v); if (v) queueFit(); });
    return scene;
  };

  // ---------- конфетти ----------
  FX.confetti = (host, { n = 140, colors = ['#1ed760', '#fff', '#ffd166', '#ff6b9d', '#7b2ff7', '#38bdf8'] } = {}) => {
    if (reduced()) return;
    const cv = h('canvas', { class: 'fx-confetti', 'aria-hidden': 'true' });
    host.append(cv);
    const c = cv.getContext('2d');
    const r = host.getBoundingClientRect();
    cv.width = r.width; cv.height = r.height;
    const ps = Array.from({ length: n }, () => ({ x: r.width / 2 + (Math.random() - 0.5) * 60, y: r.height * 0.45, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 14 - 4, g: 0.35 + Math.random() * 0.15,
      s: 5 + Math.random() * 6, a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3, col: colors[Math.floor(Math.random() * colors.length)], life: 1 }));
    const t0 = performance.now();
    const step = (now) => {
      const k = (now - t0) / 2600;
      c.clearRect(0, 0, cv.width, cv.height);
      for (const p of ps) {
        p.vy += p.g; p.x += p.vx; p.y += p.vy; p.vx *= 0.985; p.a += p.va; p.life = Math.max(0, 1 - Math.max(0, k - 0.6) / 0.4);
        c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.globalAlpha = p.life; c.fillStyle = p.col; c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); c.restore();
      }
      if (k < 1 && cv.isConnected) requestAnimationFrame(step); else cv.remove();
    };
    requestAnimationFrame(step);
  };

  // ---------- кинетический заголовок (буквы по одной) ----------
  FX.kinetic = (text, cls = '') => h('span', { class: `fx-kin ${cls}`, 'aria-label': text },
    [...String(text)].map((ch, i) => h('i', { style: { '--i': i }, 'aria-hidden': 'true' }, ch === ' ' ? '\u00a0' : ch)));
})();
