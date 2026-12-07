'use strict';
// «Островок»: когда Justify свёрнут, при переключении трека, паузе или продолжении
// у верхнего края экрана появляется плашка в стиле Dynamic Island (окно — main/island.js).
(() => {
  const V = window.V;
  const IS = (V.island = {});
  const DEFAULTS = { on: true, unfocused: false, duration: 4, pos: 'center', track: true, play: true, reduced: false };
  IS.DEFAULTS = DEFAULTS;
  IS.POS = [{ id: 'left', name: 'Слева' }, { id: 'center', name: 'По центру' }, { id: 'right', name: 'Справа' }];
  IS.DURATIONS = [2, 3, 4, 6, 8];

  const S = () => {
    let s = V.settings.island;
    if (!s || typeof s !== 'object') s = V.settings.island = {};
    for (const k of Object.keys(DEFAULTS)) if (s[k] === undefined) s[k] = DEFAULTS[k];
    return s;
  };
  IS.settings = S;
  const P = () => V.player;
  const call = (m, a) => V.api(m, a).catch(() => null);

  IS.pushConfig = () => {
    const s = S();
    return call('islandConfig', { on: !!s.on, unfocused: !!s.unfocused, duration: s.duration, pos: s.pos, reduced: !!s.reduced });
  };
  IS.set = (patch) => {
    Object.assign(S(), patch);
    V.store.saveSettings();
    IS.pushConfig();
    V.bus.emit('island-settings');
  };

  // ---------- цвет обложки (светлее, чтобы читался на чёрной плашке) ----------
  function bright(rgb) {
    let [r, g, b] = rgb.map((x) => x / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0;
    let l = (mx + mn) / 2;
    const d = mx - mn;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    l = Math.max(0.6, Math.min(0.74, l));
    s = Math.min(1, s < 0.12 ? s : Math.max(0.55, s));
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const out = s ? [f(h + 1 / 3), f(h), f(h - 1 / 3)] : [l, l, l];
    return `rgb(${out.map((x) => Math.round(x * 255)).join(',')})`;
  }
  const colors = new Map();
  async function colorOf(url) {
    if (!url) return null;
    if (colors.has(url)) return colors.get(url);
    let c = null;
    try { const rgb = await V.coverColor(url); if (rgb) c = bright(rgb); } catch {}
    colors.set(url, c);
    if (colors.size > 200) colors.delete(colors.keys().next().value);
    return c;
  }
  const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(undefined), ms))]);

  // ---------- состояние плеера ----------
  function state() {
    const p = P();
    const t = p.current;
    return {
      playing: p.state === 'playing' || (p.state === 'loading' && !!t),
      has: !!t,
      hasNext: !!p.nextTrack(),
      hasPrev: !!t,
      liked: !!(t && V.store.isLiked(t.id)),
      pos: p.time() || 0,
      dur: p.duration() || (t && t.duration) || 0,
      at: Date.now(),
    };
  }
  let lastPush = 0;
  let pushTimer = null;
  function pushState(force) {
    clearTimeout(pushTimer);
    const wait = force ? 0 : Math.max(0, 2500 - (Date.now() - lastPush));
    pushTimer = setTimeout(() => { lastPush = Date.now(); call('playerState', state()); }, wait);
  }
  const trackInfo = (t) => ({ title: (t && t.title) || 'Без названия', artist: (t && t.artist) || '', cover: (t && V.coverOf(t)) || '' });

  async function send(kind, label, t) {
    const s = S();
    if (!s.on || !t) return;
    const info = trackInfo(t);
    const color = await withTimeout(colorOf(info.cover), 150);
    const p = { kind, label, track: { ...info, color: color || null }, playing: kind === 'pause' ? false : kind === 'play' ? true : state().playing, state: state() };
    call('island', p);
    if (color === undefined) colorOf(info.cover).then((c) => { if (c && P().isCurrent(t)) call('playerState', { color: c }); });
  }
  IS.send = send;
  // Голосовое управление: ответ в чёлке — показывается и тогда, когда окно Justify открыто.
  IS.say = async ({ label, track, kind = 'voice' } = {}) => {
    const info = track && track.id ? trackInfo(track) : { title: (track && track.title) || '', artist: (track && track.artist) || '', cover: (track && track.cover) || '' };
    const color = await withTimeout(colorOf(info.cover), 200);
    return call('island', { preview: true, kind, label, track: { ...info, color: color || null }, playing: state().playing, state: state() });
  };

  // Подпись над названием: что именно произошло.
  function labelFor(cause, prev, mix, t) {
    const prevName = prev ? prev.title || 'Без названия' : '';
    if (cause === 'dislike' && prev) return { icon: 'skip', text: 'Больше не предложим: ', strong: prevName };
    if (cause === 'next' && prev) return { icon: 'skip', text: 'Пропущено: ', strong: prevName };
    if (cause === 'prev') return { icon: 'prev', text: 'Предыдущий трек' };
    if (cause === 'auto' && mix && mix !== 'gapless' && V.dj) return { icon: 'mix', text: 'Переход: ', strong: V.dj.styleName(mix) };
    const ctx = P().context;
    const why = ctx && ctx.type === 'wave' && V.wave ? V.wave.why(t) : '';
    if (ctx && ctx.type === 'wave') return { icon: 'wave', text: why ? 'Моя волна · ' : 'Моя волна', strong: why };
    return { icon: 'note', text: cause === 'auto' ? 'Следующий трек' : 'Сейчас играет' };
  }

  let lastNp = 0;
  let ppTimer = null;
  let lastState = null;
  V.bus.on('np', ({ track, prev, cause, mix } = {}) => {
    lastNp = Date.now();
    clearTimeout(ppTimer);
    pushState(true);
    const s = S();
    if (!s.on || !track) return;
    if (cause === 'resume') { if (s.play) send('play', null, track); return; }
    if (!s.track) return;
    send(cause === 'next' || cause === 'dislike' ? 'skip' : cause || 'track', labelFor(cause, prev, mix, track), track);
  });
  // Пауза и продолжение. Небольшая задержка: в конце трека плеер на миг встаёт на паузу перед следующим.
  V.bus.on('player', () => {
    const p = P();
    const now = p.state;
    const was = lastState;
    lastState = now;
    if (now === was) return;
    pushState(true);
    if ((was !== 'playing' && was !== 'paused') || (now !== 'playing' && now !== 'paused')) return;
    clearTimeout(ppTimer);
    const t = p.current;
    ppTimer = setTimeout(() => {
      const s = S();
      if (!s.on || !s.play || !t || !P().isCurrent(t) || P().state !== now) return;
      if (Date.now() - lastNp < 1500) return;
      send(now === 'playing' ? 'play' : 'pause', null, t);
    }, 380);
  });
  V.bus.on('time', () => pushState(false));
  V.bus.on('like', (id) => { const t = P().current; if (t && t.id === id) pushState(true); });

  // ---------- живой эквалайзер в островке ----------
  // Пока островок на экране, 20 раз в секунду отправляем ему 5 полос спектра из плеера.
  // Таймер, а не requestAnimationFrame: окно Justify в это время обычно свёрнуто.
  const BANDS = [[45, 140], [140, 400], [400, 1100], [1100, 3200], [3200, 9000]];
  let lvTimer = null;
  let lvBuf = null;
  let lvZero = false;
  function sampleLevels() {
    const an = V.eq && V.eq.analyser && V.eq.analyser();
    const p = P();
    if (!an || !p.isPlaying()) {
      if (!lvZero) { lvZero = true; call('islandLevels', { v: [0, 0, 0, 0, 0] }); }
      return;
    }
    lvBuf = V.eq.bytes();
    const hz = an.context.sampleRate / 2 / lvBuf.length;
    const v = BANDS.map(([a, b], i) => {
      const i0 = Math.max(1, Math.floor(a / hz));
      const i1 = Math.min(lvBuf.length - 1, Math.max(i0 + 1, Math.ceil(b / hz)));
      let sum = 0;
      for (let k = i0; k < i1; k++) sum += lvBuf[k];
      const x = sum / (i1 - i0) / 255;
      // Высокие полосы в музыке тише — немного поднимаем их, чтобы столбики двигались ровнее.
      const y = Math.pow(Math.max(0, (x - 0.18) / 0.72), 1.25) * (1 + i * 0.16);
      return Math.round(Math.min(1, y) * 100) / 100;
    });
    lvZero = false;
    call('islandLevels', { v });
  }
  V.bus.on('native:island-visible', ({ on } = {}) => {
    clearInterval(lvTimer);
    lvTimer = null;
    if (on) { lvZero = false; lvTimer = setInterval(sampleLevels, 50); }
  });
  V.bus.on('native:island-action', ({ action, value } = {}) => {
    const p = P();
    if (action === 'seek') { const d = p.duration(); if (d > 0 && Number.isFinite(+value)) { p.seek(Math.max(0, Math.min(1, +value)) * d); pushState(true); } return; }
    if (action === 'like') { if (p.current) { V.store.toggleLike(p.current); pushState(true); } return; }
    p.command(action, 'island');
  });

  // Пример для настроек.
  IS.preview = async () => {
    const t = P().current || { title: 'Пример трека', artist: 'Justify', cover: '' };
    const s = S();
    const info = trackInfo(t);
    const color = await withTimeout(colorOf(info.cover), 400);
    const prev = P().queue.find((x) => x && x !== t) || { title: 'Предыдущая песня' };
    return call('island', {
      preview: true, kind: 'skip', label: { icon: 'skip', text: 'Пропущено: ', strong: prev.title || 'Предыдущая песня' },
      track: { ...info, color: color || null }, playing: true, state: state(), duration: s.duration,
    });
  };

  V.bus.on('ready', () => { S(); IS.pushConfig(); lastState = P().state; pushState(true); });
})();
