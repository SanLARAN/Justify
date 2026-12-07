'use strict';
// Эквалайзер на Web Audio: 6 или 12 полос, пресеты, предусиление, защита от перегруза и живой спектр.
// Полосы рассчитываются с учётом взаимного влияния фильтров, поэтому итоговая АЧХ проходит
// точно через точки, которые выставил пользователь.
(() => {
  const V = window.V;
  const { h } = V;
  const icon = V.icon;
  const ui = () => V.ui;
  const E = (V.eq = { ready: false });

  const BANDS = {
    6: [60, 150, 400, 1000, 2400, 15000],
    12: [31, 55, 100, 180, 320, 560, 1000, 1800, 3200, 5600, 10000, 16000],
  };
  const RANGE = 12;
  const ANCHORS = [60, 150, 400, 1000, 2400, 15000];
  // Значения пресетов (дБ) на частотах 60 Гц, 150 Гц, 400 Гц, 1 кГц, 2.4 кГц, 15 кГц.
  const PRESETS = [
    ['flat', 'Обычный', [0, 0, 0, 0, 0, 0]],
    ['bass', 'Больше баса', [6, 4.5, 1.5, 0, 0, 0]],
    ['bassCut', 'Меньше баса', [-6, -4, -1.5, 0, 0, 0]],
    ['treble', 'Больше высоких', [0, 0, 0, 1, 3.5, 6]],
    ['trebleCut', 'Меньше высоких', [0, 0, 0, -1, -3.5, -6]],
    ['vocal', 'Вокал', [-2, -1.5, 1.5, 3.5, 3, 0.5]],
    ['speech', 'Речь и подкасты', [-4.5, -2, 1.5, 3.5, 2.5, -1.5]],
    ['acoustic', 'Акустика', [3.5, 2.5, 1, 1.5, 2.5, 3]],
    ['classical', 'Классика', [3.5, 2.5, 0, -0.5, 1, 3.5]],
    ['dance', 'Танцевальная', [5.5, 3.5, 0, 0.5, 2, 3]],
    ['deep', 'Глубокий', [4.5, 3, 1, -1, -2.5, -4]],
    ['electronic', 'Электроника', [5, 3.5, 0, -1, 2, 4.5]],
    ['hiphop', 'Хип-хоп', [5.5, 4, 1, 0, 1, 2]],
    ['jazz', 'Джаз', [3.5, 2, 0.5, 1.5, -1, 3]],
    ['pop', 'Поп', [-1, 1.5, 3.5, 3, 1, -1]],
    ['rnb', 'R&B', [5, 4, 1.5, -1, 1.5, 2.5]],
    ['rock', 'Рок', [4.5, 3, -1, -1.5, 1.5, 4]],
    ['lounge', 'Лаунж', [-2, -1, 0.5, 1.5, 1, -0.5]],
    ['piano', 'Пианино', [2, 1, 0, 2, 3, 1.5]],
    ['loud', 'Громкость', [5, 3, 0, -0.5, 2, 4.5]],
    ['small', 'Маленькие динамики', [2, 4.5, 2.5, 0, 1, 2]],
    ['night', 'Ночной режим', [-3, -1.5, 0.5, 1.5, 0, -2]],
  ].map(([id, name, g]) => ({ id, name, g }));
  const PRESET = new Map(PRESETS.map((p) => [p.id, p]));
  E.PRESETS = PRESETS;
  E.BANDS = BANDS;

  const r05 = (x) => Math.round(x * 2) / 2;
  const clampDb = (x) => Math.max(-RANGE, Math.min(RANGE, x));
  // Значение кривой на частоте f: линейная интерполяция по логарифму частоты.
  function curveAt(points, f) {
    if (f <= points[0][0]) return points[0][1];
    const last = points[points.length - 1];
    if (f >= last[0]) return last[1];
    for (let i = 1; i < points.length; i++) {
      const [f1, g1] = points[i];
      if (f <= f1) {
        const [f0, g0] = points[i - 1];
        const t = Math.log(f / f0) / Math.log(f1 / f0);
        return g0 + (g1 - g0) * t;
      }
    }
    return 0;
  }
  const presetGains = (id, n) => {
    const p = PRESET.get(id) || PRESET.get('flat');
    const pts = ANCHORS.map((a, i) => [a, p.g[i]]);
    return BANDS[n].map((f) => r05(curveAt(pts, f)));
  };
  const resample = (gains, from, to) => {
    const pts = BANDS[from].map((a, i) => [a, gains[i] || 0]);
    return BANDS[to].map((f) => r05(curveAt(pts, f)));
  };

  // ---------- состояние ----------
  const S = () => {
    let e = V.settings.eq;
    if (!e || typeof e !== 'object') e = V.settings.eq = {};
    if (e.bands !== 6 && e.bands !== 12) e.bands = 6;
    if (typeof e.on !== 'boolean') e.on = false;
    if (!e.preset || (e.preset !== 'custom' && !PRESET.has(e.preset))) e.preset = 'flat';
    if (!e.custom || typeof e.custom !== 'object') e.custom = {};
    if (e.customFrom !== 6 && e.customFrom !== 12) e.customFrom = e.bands;
    if (!Number.isFinite(e.preamp)) e.preamp = 0;
    if (e.preset === 'custom' && !Array.isArray(e.custom[e.customFrom])) e.preset = 'flat';
    return e;
  };
  E.state = S;
  E.gains = () => {
    const e = S();
    const n = e.bands;
    if (e.preset !== 'custom') return presetGains(e.preset, n);
    if (e.customFrom !== n || !Array.isArray(e.custom[n]) || e.custom[n].length !== n) e.custom[n] = resample(e.custom[e.customFrom], e.customFrom, n);
    return e.custom[n];
  };
  E.presetName = () => { const e = S(); return e.preset === 'custom' ? 'Свой' : PRESET.get(e.preset).name; };
  E.summary = () => { const e = S(); return e.on ? `${E.presetName()} · ${e.bands} полос` : 'Выключен'; };
  const changed = () => { V.store.saveSettings(); V.bus.emit('eq'); };

  // ---------- расчёт фильтров ----------
  const layout = (n) => {
    const fr = BANDS[n];
    return fr.map((f, i) => {
      if (i === 0) return { type: 'lowshelf', f: f * 1.8, q: 0.7071 };
      if (i === n - 1) return { type: 'highshelf', f: f / 1.8, q: 0.7071 };
      const N = (Math.log2(f / fr[i - 1]) + Math.log2(fr[i + 1] / f)) / 2;
      const p = Math.pow(2, N);
      return { type: 'peaking', f, q: Math.sqrt(p) / (p - 1) };
    });
  };
  function coeffs(type, f0, gain, Q, fs) {
    const A = Math.pow(10, gain / 40);
    const w0 = (2 * Math.PI * Math.min(f0, fs * 0.45)) / fs;
    const cw = Math.cos(w0);
    const sw = Math.sin(w0);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'peaking') {
      const al = sw / (2 * Q);
      b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A;
      a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A;
    } else {
      const sA = 2 * Math.sqrt(A) * (sw / 2) * Math.SQRT2;
      if (type === 'lowshelf') {
        b0 = A * ((A + 1) - (A - 1) * cw + sA); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - sA);
        a0 = (A + 1) + (A - 1) * cw + sA; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - sA;
      } else {
        b0 = A * ((A + 1) + (A - 1) * cw + sA); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - sA);
        a0 = (A + 1) - (A - 1) * cw + sA; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - sA;
      }
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  function magDb(c, f, fs) {
    const w = (2 * Math.PI * f) / fs;
    const cw = Math.cos(w); const sw = Math.sin(w); const c2 = Math.cos(2 * w); const s2 = Math.sin(2 * w);
    const nr = c[0] + c[1] * cw + c[2] * c2; const ni = -(c[1] * sw + c[2] * s2);
    const dr = 1 + c[3] * cw + c[4] * c2; const di = -(c[3] * sw + c[4] * s2);
    return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
  }
  function solve(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      const d = M[c][c] || 1e-9;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const k = M[r][c] / d;
        for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
      }
    }
    return M.map((row, i) => row[n] / (row[i] || 1e-9));
  }
  const designCache = new Map();
  // Усиления самих фильтров, при которых АЧХ на центральных частотах равна целевым значениям.
  function design(targets, n, fs) {
    const key = `${n}|${fs}`;
    let d = designCache.get(key);
    const lay = layout(n);
    const fr = BANDS[n];
    if (!d) {
      const G0 = 6;
      const B = fr.map((fi) => lay.map((L) => magDb(coeffs(L.type, L.f, G0, L.q, fs), fi, fs) / G0));
      d = { B };
      designCache.set(key, d);
    }
    let g = solve(d.B, targets);
    for (let it = 0; it < 3; it++) {
      g = g.map((x) => Math.max(-RANGE * 1.75, Math.min(RANGE * 1.75, x)));
      const actual = fr.map((fi) => lay.reduce((s, L, j) => s + magDb(coeffs(L.type, L.f, g[j], L.q, fs), fi, fs), 0));
      const corr = solve(d.B, targets.map((t, i) => t - actual[i]));
      g = g.map((x, i) => x + corr[i]);
    }
    return g.map((x) => Math.max(-RANGE * 1.75, Math.min(RANGE * 1.75, x)));
  }
  E.response = (freqs, fs = (ctx && ctx.sampleRate) || 48000) => {
    const e = S();
    const lay = layout(e.bands);
    const g = design(E.gains(), e.bands, fs);
    const cs = lay.map((L, j) => coeffs(L.type, L.f, g[j], L.q, fs));
    return freqs.map((f) => e.preamp + cs.reduce((s, c) => s + magDb(c, f, fs), 0));
  };

  // ---------- аудиограф ----------
  // У плеера две деки (нужно для DJ-переходов). Каждая подключается своей цепочкой:
  // источник → фейдер → ФВЧ → ФНЧ → полка басов → общая шина (+ посыл на эхо).
  // Шина → эквалайзер → защита от перегруза → анализатор → громкость → выход.
  // В покое фильтры деки прозрачны: ФВЧ на 0 Гц и ФНЧ на частоте Найквиста не меняют звук.
  let ctx = null;
  let bus = null;
  let pre = null;
  let lim = null;
  let analyser = null;
  let master = null;
  let filters = [];
  let echo = null;
  const chains = new Map();
  let suspendTimer = null;
  const deckEls = () => (V.player && V.player.decks) || [];
  function makeChain(el) {
    const c = {
      el,
      src: ctx.createMediaElementSource(el),
      fader: ctx.createGain(),
      hp: ctx.createBiquadFilter(),
      lp: ctx.createBiquadFilter(),
      low: ctx.createBiquadFilter(),
      send: ctx.createGain(),
    };
    c.hp.type = 'highpass'; c.hp.frequency.value = 0; c.hp.Q.value = 0.71;
    c.lp.type = 'lowpass'; c.lp.frequency.value = ctx.sampleRate / 2; c.lp.Q.value = 0.71;
    c.low.type = 'lowshelf'; c.low.frequency.value = 220; c.low.gain.value = 0;
    c.send.gain.value = 0;
    c.src.connect(c.fader); c.fader.connect(c.hp); c.hp.connect(c.lp); c.lp.connect(c.low);
    c.low.connect(bus); c.low.connect(c.send); c.send.connect(echo.input);
    return c;
  }
  function connectDeck(el) {
    if (!ctx || chains.has(el)) return chains.get(el) || null;
    const c = makeChain(el);
    chains.set(el, c);
    el.addEventListener('play', () => { clearTimeout(suspendTimer); E.resume(); });
    const idle = () => {
      clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => { if (deckEls().every((a) => a.paused) && ctx.state === 'running') ctx.suspend().catch(() => {}); }, 20000);
    };
    el.addEventListener('pause', idle);
    el.addEventListener('ended', idle);
    if (V.player && V.player.onGraph) V.player.onGraph(el, c);
    return c;
  }
  E.attach = () => {
    if (ctx || !window.AudioContext) return E.ready;
    try {
      ctx = new AudioContext({ latencyHint: 'playback' });
      bus = ctx.createGain();
      pre = ctx.createGain();
      lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -1; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
      analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0.6;
      master = ctx.createGain();
      analyser.connect(master);
      master.connect(ctx.destination);
      // Эхо для DJ-переходов: вход → задержка ⇄ обратная связь (с приглушением верхов) → шина.
      echo = { input: ctx.createGain(), delay: ctx.createDelay(3), tone: ctx.createBiquadFilter(), fb: ctx.createGain(), wet: ctx.createGain() };
      echo.tone.type = 'lowpass'; echo.tone.frequency.value = 3200;
      echo.fb.gain.value = 0; echo.wet.gain.value = 0.9; echo.delay.delayTime.value = 0.375;
      echo.input.connect(echo.delay); echo.delay.connect(echo.tone); echo.tone.connect(echo.fb); echo.fb.connect(echo.delay);
      echo.tone.connect(echo.wet); echo.wet.connect(bus);
      E.ready = true;
      for (const el of deckEls()) connectDeck(el);
      wire();
    } catch (err) {
      console.warn('Звуковой движок Web Audio недоступен:', err && err.message);
      E.ready = false;
    }
    if (V.player && V.player.applyVolume) V.player.applyVolume();
    return E.ready;
  };
  // Звуковой граф подключаем только когда он действительно нужен (эквалайзер или DJ-эффекты).
  const ensure = () => { if (!E.ready && !ctx && V.player) E.attach(); return E.ready; };
  E.ensure = ensure;
  E.resume = () => { if (ctx && ctx.state !== 'running') return ctx.resume().catch(() => {}); return Promise.resolve(); };
  E.setVolume = (v) => { if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.012); };
  E.analyser = () => analyser;
  // Общий спектр на всех: визуализация, герой волны, эквалайзер, островок, аура текста.
  // Один анализатор и одно БПФ за кадр — потребители читают готовый массив (только чтение!).
  const SP = { f: null, b: null, at: -1, bAt: -2 };
  E.floats = () => {
    if (!analyser) return null;
    const now = performance.now();
    if (now - SP.at > 6 || !SP.f) {
      if (!SP.f || SP.f.length !== analyser.frequencyBinCount) SP.f = new Float32Array(analyser.frequencyBinCount);
      analyser.getFloatFrequencyData(SP.f);
      SP.at = now;
    }
    return SP.f;
  };
  E.bytes = () => {
    const f = E.floats();
    if (!f) return null;
    if (SP.bAt !== SP.at) {
      if (!SP.b || SP.b.length !== f.length) SP.b = new Uint8Array(f.length);
      const lo = analyser.minDecibels, k = 255 / (analyser.maxDecibels - lo);
      for (let i = 0; i < f.length; i++) { const v = (f[i] - lo) * k; SP.b[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
      SP.bAt = SP.at;
    }
    return SP.b;
  };
  E.volume = () => (master ? master.gain.value : null);
  E.sampleRate = () => (ctx ? ctx.sampleRate : 48000);
  E.context = () => ctx;
  E.chain = (el) => (el && chains.get(el)) || null;
  E.connectDeck = connectDeck;
  E.echo = () => echo;
  E.bus = () => bus;
  E.master = () => master;
  // Локальный вывод в колонки можно отключить (звук уходит только в отводы, например в Forza).
  let localOn = true;
  E.localOut = (on) => {
    if (!master || localOn === !!on) return;
    localOn = !!on;
    try { if (on) master.connect(ctx.destination); else master.disconnect(ctx.destination); } catch {}
  };

  function wire() {
    if (!E.ready) return;
    const e = S();
    for (const n of [bus, pre, lim, ...filters]) { try { n.disconnect(); } catch {} }
    if (e.on) {
      if (filters.length !== e.bands) {
        filters = layout(e.bands).map((L) => {
          const f = ctx.createBiquadFilter();
          f.type = L.type; f.frequency.value = L.f; f.Q.value = L.q; f.gain.value = 0;
          return f;
        });
      }
      bus.connect(pre);
      let node = pre;
      for (const f of filters) { node.connect(f); node = f; }
      node.connect(lim);
      lim.connect(analyser);
    } else {
      bus.connect(analyser);
    }
    apply(true);
  }
  function apply(instant = false) {
    if (!E.ready) return;
    const e = S();
    if (!e.on) return;
    const g = design(E.gains(), e.bands, ctx.sampleRate);
    const t = ctx.currentTime;
    filters.forEach((f, i) => { if (instant) f.gain.value = g[i]; else f.gain.setTargetAtTime(g[i], t, 0.02); });
    const pg = Math.pow(10, e.preamp / 20);
    if (instant) pre.gain.value = pg; else pre.gain.setTargetAtTime(pg, t, 0.02);
  }

  // ---------- изменения ----------
  E.setOn = (on) => { S().on = !!on; if (on) ensure(); wire(); changed(); };
  E.setBands = (n) => {
    const e = S();
    if (n === e.bands) return;
    if (e.preset === 'custom') { e.custom[n] = resample(E.gains(), e.bands, n); e.customFrom = n; }
    e.bands = n;
    wire(); changed();
  };
  E.setPreset = (id) => {
    const e = S();
    if (id === 'custom' && !Array.isArray(e.custom[e.customFrom])) return;
    e.preset = id;
    if (!e.on) e.on = true;
    ensure(); wire(); changed();
  };
  E.setBand = (i, db, commit = true) => {
    const e = S();
    const n = e.bands;
    const cur = E.gains().slice();
    cur[i] = clampDb(r05(db));
    e.custom[n] = cur;
    e.customFrom = n;
    e.preset = 'custom';
    if (!e.on) { e.on = true; ensure(); wire(); } else apply();
    if (commit) changed(); else V.bus.emit('eq');
  };
  E.setPreamp = (db, commit = true) => {
    S().preamp = Math.max(-12, Math.min(12, r05(db)));
    apply();
    if (commit) changed(); else V.bus.emit('eq');
  };
  E.reset = () => { const e = S(); e.preset = 'flat'; e.preamp = 0; apply(); changed(); };

  // ---------- окно эквалайзера ----------
  const fmtF = (f) => (f >= 1000 ? `${String(+(f / 1000).toFixed(1)).replace('.', ',')} кГц` : `${f} Гц`);
  const fmtFs = (f) => (f >= 1000 ? `${String(+(f / 1000).toFixed(1)).replace('.', ',')}k` : String(f));
  const fmtDb = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${String(Math.abs(x)).replace('.', ',')} дБ`;
  const FMIN = 20;
  const FMAX = 20000;
  const xOf = (f) => (Math.log(f / FMIN) / Math.log(FMAX / FMIN));
  const rgba = (col, a) => {
    const hx = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(col).trim());
    if (hx) {
      const v = hx[1].length === 3 ? hx[1].replace(/./g, '$&$&') : hx[1];
      const n = parseInt(v, 16);
      return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
    }
    const m = /rgba?\(([^)]+)\)/.exec(String(col));
    if (m) { const [r, g, b] = m[1].split(/[\s,/]+/); return `rgba(${r},${g},${b},${a})`; }
    return `rgba(30,215,96,${a})`;
  };

  E.open = () => {
    if (ui().topModal() && ui().topModal().el.classList.contains('eq-modal')) return;
    ensure();
    let raf = 0;
    const offs = [];
    const md = ui().modal({ title: 'Эквалайзер', wide: true, label: 'Эквалайзер', onClose: () => { cancelAnimationFrame(raf); offs.forEach((f) => f()); } });
    md.el.classList.add('eq-modal');

    const sw = ui().switch(S().on, (on) => E.setOn(on), 'Эквалайзер');
    const swLbl = h('span', { class: 'eq-on-lbl' });
    const seg = h('div', { class: 'eq-seg', role: 'radiogroup', 'aria-label': 'Количество полос' });
    const segBtns = [6, 12].map((n) => h('button', { class: 'seg-b', role: 'radio', onclick: () => E.setBands(n) }, `${n} полос`));
    seg.append(...segBtns);
    const presetBtn = h('button', { class: 'btn btn-outline eq-preset', 'aria-haspopup': 'menu' });
    presetBtn.addEventListener('click', () => {
      const e = S();
      const items = PRESETS.map((p) => ({ label: p.name, on: e.preset === p.id, onClick: () => E.setPreset(p.id) }));
      if (Array.isArray(e.custom[e.customFrom])) items.unshift({ label: 'Свой', on: e.preset === 'custom', onClick: () => E.setPreset('custom') }, { sep: true });
      ui().menuAt(presetBtn, items);
    });

    const canvas = h('canvas', { class: 'eq-canvas', 'aria-hidden': 'true' });
    const pts = h('div', { class: 'eq-pts' });
    const bubble = h('div', { class: 'eq-bubble', 'aria-hidden': 'true' });
    const ylab = h('div', { class: 'eq-ylab', 'aria-hidden': 'true' }, ['+12', '+6', '0', '−6', '−12'].map((t) => h('span', null, t)));
    const graph = h('div', { class: 'eq-graph' }, canvas, pts, bubble);
    const freqs = h('div', { class: 'eq-freqs', 'aria-hidden': 'true' });
    const pv = h('span', { class: 'eq-pv' });
    const pre = ui().slider({ label: 'Предусиление', value: (S().preamp + 12) / 24, step: 1 / 48, format: (x) => fmtDb(r05(x * 24 - 12)),
      onInput: (x) => E.setPreamp(x * 24 - 12, false), onCommit: (x) => E.setPreamp(x * 24 - 12, true) });
    pre.el.classList.add('eq-pre');
    md.setBody(
      h('div', { class: 'eq-top' }, h('label', { class: 'eq-on' }, sw, swLbl), seg, h('div', { class: 'spacer' }), h('span', { class: 'muted eq-pl' }, 'Пресет'), presetBtn),
      h('div', { class: 'eq-wrap' }, ylab, h('div', { class: 'eq-main' }, graph, freqs)),
      h('div', { class: 'eq-bottom' }, h('span', { class: 'eq-pre-l' }, 'Предусиление'), pre.el, pv, h('div', { class: 'spacer' }),
        h('button', { class: 'btn btn-ghost', onclick: () => { E.reset(); pre.set(0.5); } }, 'Сбросить')),
      h('p', { class: 'hint eq-hint' }, 'Перетаскивайте точки мышью или выберите точку и нажимайте ↑ ↓. Двойной щелчок по точке — вернуть 0 дБ.'),
      !E.ready ? h('p', { class: 'hint err' }, 'Звуковой движок Web Audio недоступен — эквалайзер не сможет обработать звук.') : null);

    let active = -1;
    let hover = -1;
    let dragging = false;
    const rect = () => graph.getBoundingClientRect();
    const dbAt = (clientY) => { const r = rect(); return clampDb(r05(RANGE - ((clientY - r.top) / r.height) * 2 * RANGE)); };
    const nearest = (clientX) => {
      const r = rect();
      const x = (clientX - r.left) / r.width;
      let best = 0;
      BANDS[S().bands].forEach((f, i) => { if (Math.abs(xOf(f) - x) < Math.abs(xOf(BANDS[S().bands][best]) - x)) best = i; });
      return best;
    };
    function buildPoints() {
      V.clear(pts); V.clear(freqs);
      const n = S().bands;
      BANDS[n].forEach((f, i) => {
        const b = h('button', { class: 'eq-pt', role: 'slider', 'aria-label': fmtF(f), 'aria-valuemin': -RANGE, 'aria-valuemax': RANGE, style: { left: `${xOf(f) * 100}%` } });
        b.addEventListener('focus', () => { active = i; paint(); });
        b.addEventListener('blur', () => { if (active === i && !dragging) { active = -1; paint(); } });
        b.addEventListener('mouseenter', () => { hover = i; paint(); });
        b.addEventListener('mouseleave', () => { if (hover === i) { hover = -1; paint(); } });
        b.addEventListener('dblclick', () => E.setBand(i, 0));
        b.addEventListener('keydown', (ev) => {
          const g = E.gains()[i];
          const map = { ArrowUp: g + 0.5, ArrowDown: g - 0.5, PageUp: g + 3, PageDown: g - 3, Home: RANGE, End: -RANGE, Delete: 0, Backspace: 0, 0: 0 };
          if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopPropagation(); const nb = pts.children[i + (ev.key === 'ArrowLeft' ? -1 : 1)]; if (nb) nb.focus(); return; }
          if (!(ev.key in map)) return;
          ev.preventDefault(); ev.stopPropagation();
          E.setBand(i, map[ev.key]);
        });
        pts.append(b);
        freqs.append(h('span', { style: { left: `${xOf(f) * 100}%` } }, fmtFs(f)));
      });
    }
    graph.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      dragging = true;
      active = nearest(ev.clientX);
      graph.setPointerCapture(ev.pointerId);
      graph.classList.add('drag');
      pts.children[active] && pts.children[active].focus({ preventScroll: true });
      E.setBand(active, dbAt(ev.clientY), false);
    });
    graph.addEventListener('pointermove', (ev) => { if (dragging) E.setBand(active, dbAt(ev.clientY), false); });
    const end = () => { if (!dragging) return; dragging = false; graph.classList.remove('drag'); changed(); };
    graph.addEventListener('pointerup', end);
    graph.addEventListener('pointercancel', end);

    // ---------- рисование ----------
    let lastBands = 0;
    const N = 220;
    const curveF = Array.from({ length: N }, (_, i) => FMIN * Math.pow(FMAX / FMIN, i / (N - 1)));
    let spec = null;
    function paint() {
      const e = S();
      if (lastBands !== e.bands) { lastBands = e.bands; buildPoints(); }
      sw.classList.toggle('on', e.on); sw.setAttribute('aria-checked', e.on ? 'true' : 'false');
      swLbl.textContent = e.on ? 'Включён' : 'Выключен';
      segBtns.forEach((b, k) => { const on = [6, 12][k] === e.bands; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
      presetBtn.replaceChildren(h('span', null, E.presetName()), icon('down', 16));
      md.el.classList.toggle('eq-off', !e.on);
      pv.textContent = fmtDb(e.preamp);
      pre.set((e.preamp + 12) / 24);
      const g = E.gains();
      [...pts.children].forEach((b, i) => {
        b.style.top = `${((RANGE - g[i]) / (2 * RANGE)) * 100}%`;
        b.setAttribute('aria-valuenow', g[i]);
        b.setAttribute('aria-valuetext', fmtDb(g[i]));
        b.classList.toggle('act', i === active);
      });
      const show = active >= 0 ? active : hover;
      if (show >= 0 && show < g.length) {
        bubble.style.display = '';
        bubble.textContent = `${fmtDb(g[show])} · ${fmtF(BANDS[e.bands][show])}`;
        const W = graph.clientWidth;
        const bw = bubble.offsetWidth;
        const gx = xOf(BANDS[e.bands][show]) * W;
        bubble.style.left = `${Math.max(bw / 2 + 4, Math.min(W - bw / 2 - 4, gx))}px`;
        bubble.style.top = `${((RANGE - g[show]) / (2 * RANGE)) * 100}%`;
        bubble.classList.toggle('below', g[show] > 5);
      } else bubble.style.display = 'none';
      draw();
    }
    function draw() {
      const W = graph.clientWidth;
      const H = graph.clientHeight;
      if (!W || !H) return;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
      const c = canvas.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      const yOf = (db) => ((RANGE - db) / (2 * RANGE)) * H;
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#1ed760';
      const on = S().on;
      // сетка
      c.lineWidth = 1;
      for (const db of [6, -6]) { c.strokeStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.moveTo(0, yOf(db) + 0.5); c.lineTo(W, yOf(db) + 0.5); c.stroke(); }
      c.strokeStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.moveTo(0, yOf(0) + 0.5); c.lineTo(W, yOf(0) + 0.5); c.stroke();
      for (const f of [100, 1000, 10000]) { const x = Math.round(xOf(f) * W) + 0.5; c.strokeStyle = 'rgba(255,255,255,.05)'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      // спектр
      const an = analyser;
      const playing = V.player && V.player.state === 'playing';
      if (an && playing) {
        spec = E.floats();
        const fs = ctx.sampleRate;
        const binHz = fs / an.fftSize;
        c.beginPath();
        c.moveTo(0, H);
        const step = 3;
        for (let x = 0; x <= W; x += step) {
          const f0 = FMIN * Math.pow(FMAX / FMIN, x / W);
          const f1 = FMIN * Math.pow(FMAX / FMIN, (x + step) / W);
          let k0 = Math.max(1, Math.floor(f0 / binHz));
          const k1 = Math.max(k0, Math.min(spec.length - 1, Math.ceil(f1 / binHz)));
          let m = -200;
          for (; k0 <= k1; k0++) m = Math.max(m, spec[k0]);
          const v = Math.max(0, Math.min(1, (m + 95) / 75));
          c.lineTo(x, H - v * H * 0.92);
        }
        c.lineTo(W, H);
        c.closePath();
        c.fillStyle = on ? rgba(accent, 0.16) : 'rgba(255,255,255,.06)';
        c.fill();
      }
      // АЧХ
      const resp = E.response(curveF);
      c.beginPath();
      resp.forEach((db, i) => { const x = (i / (N - 1)) * W; const y = yOf(Math.max(-RANGE - 2, Math.min(RANGE + 2, db))); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
      const stroke = on ? accent : '#8a8a8a';
      c.save();
      c.lineTo(W, yOf(0)); c.lineTo(0, yOf(0)); c.closePath();
      const grd = c.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, on ? rgba(accent, 0.3) : 'rgba(255,255,255,.10)');
      grd.addColorStop(0.5, 'rgba(255,255,255,0)');
      grd.addColorStop(1, on ? rgba(accent, 0.3) : 'rgba(255,255,255,.10)');
      c.fillStyle = grd;
      c.fill();
      c.restore();
      c.beginPath();
      resp.forEach((db, i) => { const x = (i / (N - 1)) * W; const y = yOf(Math.max(-RANGE - 2, Math.min(RANGE + 2, db))); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
      c.lineWidth = 2.5; c.strokeStyle = stroke; c.lineJoin = 'round'; c.stroke();
    }
    const loop = () => {
      if (md.closed) return;
      if (V.player && V.player.state === 'playing') draw();
      raf = requestAnimationFrame(loop);
    };
    offs.push(V.bus.on('eq', paint), V.bus.on('player', paint));
    const ro = new ResizeObserver(() => draw());
    ro.observe(graph);
    offs.push(() => ro.disconnect());
    paint();
    raf = requestAnimationFrame(loop);
  };
})();
