'use strict';
// Диагностика плавности: скрытый монитор кадров (Ctrl+Shift+D).
// Меряет реальные кадры, отдельно — во время прокрутки, и через Long Animation Frames API
// показывает, какой именно код съел кадр. Отчёт копируется одной кнопкой — его можно прислать.
(() => {
  const { h } = V;
  const PF = (V.perf = {});
  const N = 240;
  const ft = new Float32Array(N); // длительности последних кадров, мс
  let fi = 0;
  let filled = 0;
  let raf = 0;
  let last = 0;
  let el = null;
  let cv = null;
  let txt = null;
  let tick = 0;
  let scrolling = 0;
  const scroll = { frames: 0, janky: 0, worst: 0, time: 0 };
  const all = { frames: 0, janky: 0, worst: 0, time: 0 };
  const culprits = new Map(); // источник → { ms, n }
  let longTasks = { n: 0, ms: 0 };
  let obs = [];
  let gpu = null;

  const add = (acc, d) => { acc.frames++; acc.time += d; if (d > 25) acc.janky++; if (d > acc.worst) acc.worst = d; };
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (last) {
      const d = now - last;
      ft[fi] = d; fi = (fi + 1) % N; filled = Math.min(N, filled + 1);
      add(all, d);
      if (now - scrolling < 150) add(scroll, d);
    }
    last = now;
    if (++tick % 15 === 0) draw();
  }
  const onScroll = () => { scrolling = performance.now(); };
  const fps = (a) => (a.time ? Math.round((a.frames * 1000) / a.time) : 0);
  const pct = (a) => (a.frames ? Math.round((a.janky / a.frames) * 100) : 0);
  function recent() {
    let sum = 0, worst = 0, jank = 0;
    for (let i = 0; i < filled; i++) { const d = ft[i]; sum += d; if (d > worst) worst = d; if (d > 25) jank++; }
    return { fps: sum ? Math.round((filled * 1000) / sum) : 0, worst: Math.round(worst), jank };
  }
  function top(n = 5) {
    return [...culprits.entries()].sort((a, b) => b[1].ms - a[1].ms).slice(0, n);
  }
  function draw() {
    if (!el) return;
    const r = recent();
    const W = cv.width, H = cv.height;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.08)';
    c.fillRect(0, H - (16.7 / 50) * H, W, 1);
    for (let i = 0; i < filled; i++) {
      const d = ft[(fi - filled + i + N) % N];
      const hh = Math.min(H, (d / 50) * H);
      c.fillStyle = d > 33 ? '#ff5a5a' : d > 20 ? '#ffb340' : '#3ddc84';
      c.fillRect((i / N) * W, H - hh, Math.max(1, W / N), hh);
    }
    const t = top(3).map(([k, v]) => `${v.ms.toFixed(0)} мс  ${k}`).join('\n');
    txt.textContent = `${r.fps} к/с · худший ${r.worst} мс · рывков ${r.jank}/${filled}\n`
      + `прокрутка: ${scroll.frames ? `${fps(scroll)} к/с, рывков ${pct(scroll)}%, худший ${Math.round(scroll.worst)} мс` : 'покрутите список'}\n`
      + `длинные задачи: ${longTasks.n} (${Math.round(longTasks.ms)} мс)`
      + (gpu ? `\nGPU: ${gpu.short}` : '')
      + (t ? `\n— кто съел кадры —\n${t}` : '');
  }
  const short = (u) => { if (!u) return ''; const m = String(u).match(/([^/\\]+?)(\?.*)?$/); return m ? m[1] : String(u); };
  function observe() {
    const mk = (type, fn) => { try { const o = new PerformanceObserver((l) => l.getEntries().forEach(fn)); o.observe({ type, buffered: false }); obs.push(o); return true; } catch { return false; } };
    mk('longtask', (e) => { longTasks.n++; longTasks.ms += e.duration; });
    // Long Animation Frames (Chromium 123+): в отчёте видно, какой скрипт/обработчик задержал кадр.
    mk('long-animation-frame', (e) => {
      const blocking = e.duration - (e.renderStart && e.startTime ? Math.max(0, e.renderStart - e.startTime) : 0);
      if (e.scripts && e.scripts.length) {
        for (const s of e.scripts) {
          const key = `${s.invoker || s.invokerType || 'скрипт'} @ ${short(s.sourceURL)}${s.sourceFunctionName ? ` ${s.sourceFunctionName}` : ''}`;
          const v = culprits.get(key) || { ms: 0, n: 0 };
          v.ms += s.duration; v.n++;
          culprits.set(key, v);
        }
      } else {
        // кадр долгий, а скриптов нет — время ушло на стили/раскладку/отрисовку
        const key = 'стили, раскладка и отрисовка (не JS)';
        const v = culprits.get(key) || { ms: 0, n: 0 };
        v.ms += Math.max(0, e.duration - blocking) || e.duration; v.n++;
        culprits.set(key, v);
      }
    });
  }
  async function loadGpu() {
    try {
      const g = await V.api('gpuInfo');
      const st = g.status || {};
      const bad = ['gpu_compositing', 'webgl', 'rasterization', '2d_canvas'].filter((k) => st[k] && /disabled|software|unavailable/i.test(String(st[k]))).map((k) => `${k}=${st[k]}`);
      let rend = '';
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
        rend = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
        const lose = gl && gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch {}
      gpu = { ...g, renderer: rend, bad, short: bad.length ? `ПРОБЛЕМА: ${bad.slice(0, 3).join(', ')}` : `ускорение вкл${g.inProcess ? ' · обход лимита вкл' : ''} · ${rend.replace(/^ANGLE \(|\)$/g, '').replace(/\(0x[0-9a-f]+\)|Direct3D11 vs_5_0 ps_5_0, /gi, '').slice(0, 48)}` };
    } catch { gpu = null; }
  }
  PF.report = () => {
    const r = recent();
    const lines = [
      `Justify ${V.appVersion || ''} — отчёт о плавности`,
      `Окно: ${innerWidth}×${innerHeight} @${devicePixelRatio}x · раздел: ${V.route && V.route.name}`,
      `Сейчас: ${r.fps} к/с, худший кадр ${r.worst} мс, рывков ${r.jank} из ${filled}`,
      `За сеанс: ${fps(all)} к/с, рывков ${pct(all)}%, худший ${Math.round(all.worst)} мс, кадров ${all.frames}`,
      `Прокрутка: ${fps(scroll)} к/с, рывков ${pct(scroll)}%, худший ${Math.round(scroll.worst)} мс, кадров ${scroll.frames}`,
      `Длинные задачи: ${longTasks.n}, всего ${Math.round(longTasks.ms)} мс`,
      gpu ? `GPU: ${gpu.renderer || '?'}` : 'GPU: нет данных',
      gpu ? `Статус ускорения: ${Object.entries(gpu.status || {}).map(([k, v]) => `${k}=${v}`).join(', ')}` : '',
      gpu ? `Electron ${gpu.electron}, Chrome ${gpu.chrome}, экран ${gpu.hz} Гц, GPU в основном процессе: ${gpu.inProcess ? 'да' : 'нет'}` : '',
      `Визуализация: ${V.settings.wave3d !== false ? 'вкл' : 'выкл'}`,
      '— Кто съел кадры (сумма мс, раз) —',
      ...top(12).map(([k, v]) => `${v.ms.toFixed(0).padStart(6)} мс  ×${v.n}  ${k}`),
    ];
    return lines.filter(Boolean).join('\n');
  };
  PF.reset = () => {
    for (const a of [scroll, all]) Object.assign(a, { frames: 0, janky: 0, worst: 0, time: 0 });
    culprits.clear(); longTasks = { n: 0, ms: 0 }; filled = 0; fi = 0;
  };
  // ---------- ограничение кадров видеодрайвером ----------
  // Признак: экран 60+ Гц, а кадры идут ровно по 33,3 мс (30 к/с) — даже когда страница простаивает.
  const medianFrame = (n = 90) => new Promise((res) => {
    const ts = [];
    const f = (t) => { ts.push(t); if (ts.length < n) requestAnimationFrame(f); else { const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b); res(d[d.length >> 1]); } };
    requestAnimationFrame(f);
  });
  PF.detectCap = async () => {
    if (document.hidden) return null;
    const g = await V.api('gpuInfo').catch(() => null);
    if (!g || g.inProcess || !(g.hz >= 59)) return { capped: false, g };
    const med = await medianFrame();
    return { capped: med > 30 && med < 36 && 1000 / med < g.hz * 0.6, med, g };
  };
  PF.setInProcess = async (on) => {
    await V.api('gpuMode', { inProcess: on });
    if (await ui().confirm({ title: 'Перезапустить Justify?', text: 'Режим отрисовки применится после перезапуска. Музыка продолжится с того же места.', ok: 'Перезапустить', danger: false })) {
      try { V.player.persistNow(); V.store.flush(); } catch {}
      V.api('relaunch');
    }
  };
  const ui = () => V.ui;
  V.bus.on('ready', () => setTimeout(async () => {
    const s = V.settings;
    if (s.capHint === 'no') return;
    const r = await PF.detectCap();
    if (!r || !r.capped) return;
    V.toast(`Видеодрайвер ограничивает Justify до 30 кадров/с (экран ${r.g.hz} Гц) — отсюда рывки прокрутки`, {
      type: 'info', ms: 15000, action: { label: 'Исправить', fn: () => PF.setInProcess(true) },
    });
    s.capHint = 'shown'; V.store.saveSettings();
  }, 9000));
  PF.isOpen = () => !!el;
  PF.open = () => {
    if (el) return;
    cv = h('canvas', { class: 'perf-cv', width: 240, height: 44 });
    txt = h('pre', { class: 'perf-txt' });
    const copy = h('button', { class: 'perf-b', onclick: async () => { await V.api('copyText', { text: PF.report() }); V.toast('Отчёт скопирован — пришлите его разработчику', { type: 'ok' }); } }, 'Копировать');
    const reset = h('button', { class: 'perf-b', onclick: () => { PF.reset(); draw(); } }, 'Сброс');
    const close = h('button', { class: 'perf-b', 'aria-label': 'Закрыть', onclick: () => PF.close() }, '×');
    el = h('div', { class: 'perf-hud', role: 'status' }, h('div', { class: 'perf-top' }, h('b', null, 'Плавность'), reset, copy, close), cv, txt);
    document.body.appendChild(el);
    PF.reset();
    observe();
    loadGpu().then(draw);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    document.addEventListener('wheel', onScroll, { capture: true, passive: true });
    last = 0;
    raf = requestAnimationFrame(frame);
  };
  PF.close = () => {
    if (!el) return;
    cancelAnimationFrame(raf); raf = 0;
    obs.forEach((o) => o.disconnect()); obs = [];
    document.removeEventListener('scroll', onScroll, { capture: true });
    document.removeEventListener('wheel', onScroll, { capture: true });
    el.remove(); el = null;
  };
  PF.toggle = () => (el ? PF.close() : PF.open());
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === 'KeyD') { e.preventDefault(); PF.toggle(); }
  });
})();
