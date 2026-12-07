'use strict';
// Оформление в движении: каскадное появление содержимого при переходе в раздел и живая
// «нить спектра» над нижней панелью. Обе вещи дешёвые: только opacity/transform и один
// маленький холст; всё отключается настройкой «Анимации интерфейса» и системным «меньше движения».
(() => {
  const { h } = V;
  const P = () => V.player;
  const M = (V.motion = {});
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const on = () => V.settings.motion !== false && !reduce.matches;

  // ---------- каскад ----------
  const SEL = '.qtile, .card, .tr, .genre-tile, .section-head, .set-section';
  const MAX = 22;
  let lastKey = '';
  let n = 0;
  let mo = null;
  let moTimer = 0;
  function rise(el) {
    if (n >= MAX || el.classList.contains('rise')) return;
    const r = el.getBoundingClientRect();
    if (r.top > innerHeight || r.bottom < 0 || !r.height) return; // за экраном — не тратим ни кадра
    el.style.setProperty('--ci', n++);
    el.classList.add('rise');
    el.addEventListener('animationend', () => { el.classList.remove('rise'); el.style.removeProperty('--ci'); }, { once: true });
  }
  function scan(root) {
    if (root.matches && root.matches(SEL)) rise(root);
    if (root.querySelectorAll) for (const el of root.querySelectorAll(SEL)) { if (n >= MAX) break; rise(el); }
  }
  V.bus.on('route', () => {
    const key = `${V.route.name}|${JSON.stringify(V.route.params || {})}`;
    if (key === lastKey) return; // обновление того же раздела — без анимации
    lastKey = key;
    if (mo) { mo.disconnect(); mo = null; }
    clearTimeout(moTimer);
    if (!on()) return;
    n = 0;
    requestAnimationFrame(() => {
      const view = document.getElementById('view');
      if (!view) return;
      scan(view);
      // секции главной и поиска приходят чуть позже — подхватываем их ещё секунду
      mo = new MutationObserver((list) => { for (const m of list) for (const node of m.addedNodes) if (node.nodeType === 1) scan(node); });
      mo.observe(view, { childList: true, subtree: true });
      moTimer = setTimeout(() => { if (mo) { mo.disconnect(); mo = null; } }, 1200);
    });
  });

  // ---------- нить спектра над плеером ----------
  let cv = null;
  let raf = 0;
  let last = 0;
  let lvl = null;
  let alpha = 0;
  let color = '30, 215, 96';
  let colorAt = 0;
  const BANDS = 72;
  function readColor() {
    const s = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const m = s.match(/^#([0-9a-f]{6})$/i);
    if (m) { const v = parseInt(m[1], 16); color = `${v >> 16}, ${(v >> 8) & 255}, ${v & 255}`; }
  }
  function mount() {
    const pb = document.getElementById('playerbar');
    if (!pb || cv) return;
    cv = h('canvas', { class: 'pb-thread', 'aria-hidden': 'true' });
    pb.prepend(cv);
    lvl = new Float32Array(BANDS);
    kick();
  }
  function kick() { if (!raf && cv) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    if (!cv || !cv.isConnected) { cv = null; return; }
    if (document.hidden || document.body.classList.contains('mini') || V.settings.thread === false) { cv.style.opacity = '0'; setTimeout(kick, 600); return; }
    if (now - last < 33) { kick(); return; } // 30 кадров достаточно для тонкой линии
    last = now;
    if (now - colorAt > 2000) { colorAt = now; readColor(); }
    const playing = P() && P().isPlaying();
    const bytes = playing && V.eq && V.eq.bytes ? V.eq.bytes() : null;
    const an = V.eq && V.eq.analyser && V.eq.analyser();
    alpha += ((bytes ? 1 : 0) - alpha) * 0.12;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    // нить свисает от верхней кромки панели вниз: рисуем «снизу вверх» в перевёрнутой системе координат
    c.setTransform(dpr, 0, 0, -dpr, 0, H * dpr);
    if (bytes && an) {
      const hz = an.context.sampleRate / an.fftSize;
      for (let i = 0; i < BANDS; i++) {
        // логарифмическая шкала 40 Гц — 14 кГц, полосы зеркально от центра: бас в середине
        const f0 = 40 * Math.pow(350, i / BANDS), f1 = 40 * Math.pow(350, (i + 1) / BANDS);
        const a = Math.max(1, Math.floor(f0 / hz)), b = Math.max(a + 1, Math.ceil(f1 / hz));
        let s = 0;
        for (let j = a; j < b && j < bytes.length; j++) s += bytes[j];
        const v = Math.pow(s / (b - a) / 255, 1.6);
        lvl[i] += (v - lvl[i]) * (v > lvl[i] ? 0.45 : 0.12);
      }
    } else for (let i = 0; i < BANDS; i++) lvl[i] *= 0.88;
    cv.style.opacity = String(Math.min(1, alpha * 1.2));
    if (alpha > 0.01) {
      const mid = W / 2;
      const step = mid / (BANDS - 1);
      const g = c.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, `rgba(${color}, 0)`);
      g.addColorStop(0.25, `rgba(${color}, .55)`);
      g.addColorStop(0.5, `rgba(${color}, .9)`);
      g.addColorStop(0.75, `rgba(${color}, .55)`);
      g.addColorStop(1, `rgba(${color}, 0)`);
      c.beginPath();
      c.moveTo(0, H);
      // плавная кривая через середины отрезков — без «иголок»
      const pt = (k) => { const i = Math.abs(k); return [mid + k * step, H - 1 - lvl[Math.min(BANDS - 1, i)] * (H - 2)]; };
      let [px, py] = pt(-(BANDS - 1));
      c.lineTo(px, py);
      for (let k = -(BANDS - 2); k <= BANDS - 1; k++) {
        const [x, y] = pt(k);
        c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
        px = x; py = y;
      }
      c.lineTo(W, H);
      c.closePath();
      c.fillStyle = g;
      c.globalAlpha = 0.35;
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = g;
      c.lineWidth = 1.5;
      c.stroke();
    }
    if (playing || alpha > 0.01) kick(); else setTimeout(kick, 500);
  }
  V.bus.on('player', () => { if (cv) kick(); });
  V.bus.on('ready', () => setTimeout(mount, 300));
  M.remount = () => { if (cv) { cv.remove(); cv = null; } mount(); };
})();
