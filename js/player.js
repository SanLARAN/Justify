'use strict';
// Плеер: две деки (для DJ-переходов и бесшовного старта), очередь, перемешивание, повтор,
// подбор источника, HLS, Media Session.
(() => {
  const V = window.V;
  const streamCache = new Map();
  // Ссылки на потоки привязаны к IP: после смены прокси получаем их заново.
  V.bus.on('native:proxy', () => streamCache.clear());
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  function makeDeck(i) {
    const el = new Audio();
    el.preload = 'auto';
    // Все потоки идут через медиапрокси с CORS — это нужно эквалайзеру и DJ-эффектам (Web Audio).
    el.crossOrigin = 'anonymous';
    return { i, el, hls: null, track: null, playable: null, stream: null, ready: false, g: 1, fade: null };
  }
  const decks = [makeDeck(0), makeDeck(1)];
  let cur = decks[0];
  const other = (d) => decks[d.i ^ 1];
  const deckOf = (el) => decks.find((d) => d.el === el);

  const P = (V.player = {
    queue: [], order: [], pos: -1, manual: [],
    current: null, playable: null, context: null,
    state: 'idle', status: '', error: null, buffering: false,
    shuffle: false, repeat: 'off', fromManual: false,
    attached: false, resumeAt: 0, loadToken: 0, failStreak: 0,
    decks: decks.map((d) => d.el),
  });
  // Активная дека — для эквалайзера и полосы буфера.
  Object.defineProperty(P, 'audio', { get: () => cur.el });
  const emit = () => V.bus.emit('player');
  const clean = (t) => V.store.clean(t);
  const audioOf = () => cur.el;

  P.trackAt = (pos) => P.queue[P.order[pos]];
  P.upcoming = (limit = Infinity) => {
    const out = [...P.manual];
    for (let i = P.pos + 1; i < P.order.length && out.length < limit; i++) out.push(P.queue[P.order[i]]);
    return out.slice(0, limit);
  };
  P.nextTrack = () => P.manual[0] || (P.pos + 1 < P.order.length ? P.trackAt(P.pos + 1) : P.repeat === 'all' ? P.trackAt(0) : null);
  P.isCurrent = (t) => !!(P.current && t && P.current.id === t.id);
  P.isPlaying = () => P.state === 'playing' || (P.state === 'loading' && !!P.current);
  P.inContext = (key) => !!(P.context && P.context.key === key);
  P.duration = () => {
    const a = audioOf();
    return Number.isFinite(a.duration) && a.duration > 0 && P.attached ? a.duration : (P.current && P.current.duration) || (P.playable && P.playable.duration) || 0;
  };
  P.time = () => (P.attached ? audioOf().currentTime : P.resumeAt || 0);
  const noShuffle = () => !!(P.context && P.context.type === 'wave');

  function buildOrder(start) {
    const n = P.queue.length;
    P.order = Array.from({ length: n }, (_, i) => i);
    if (P.shuffle && n > 1 && !noShuffle()) {
      const first = start >= 0 ? start : Math.floor(Math.random() * n);
      const rest = P.order.filter((i) => i !== first);
      for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
      P.order = [first, ...rest];
      P.pos = 0;
    } else {
      P.pos = Math.max(0, Math.min(n - 1, start));
    }
  }
  // Следующий шаг очереди без загрузки: какой трек будет и как сдвинуть позицию.
  function step() {
    if (P.manual.length) return { track: P.manual[0], apply: () => { P.manual.shift(); P.fromManual = true; } };
    if (P.pos + 1 < P.order.length) return { track: P.trackAt(P.pos + 1), apply: () => { P.pos++; P.fromManual = false; } };
    if (P.repeat === 'all' && P.order.length) {
      return { track: P.trackAt(0), apply: () => { if (P.shuffle && !noShuffle()) buildOrder(P.order[0]); else P.pos = 0; P.fromManual = false; } };
    }
    return null;
  }

  // ---------- управление ----------
  P.playList = (tracks, start = 0, context = null) => {
    const list = (tracks || []).filter(Boolean);
    if (!list.length) return;
    P.queue = list.slice();
    P.context = context;
    buildOrder(start);
    P.fromManual = false;
    load(P.trackAt(P.pos), { cause: 'pick' });
  };
  // Дописать треки в конец очереди (бесконечные подборки вроде «Моей волны»).
  P.append = (tracks) => {
    const list = (tracks || []).filter(Boolean);
    if (!list.length) return;
    const base = P.queue.length;
    P.queue.push(...list);
    P.order.push(...list.map((_, i) => base + i));
    emit(); persist();
    if (P.attached) schedulePrefetch();
  };
  // Заменить ещё не сыгранную часть очереди (без ручной очереди).
  P.replaceUpcoming = (tracks) => {
    const keep = P.order.slice(0, P.pos + 1).map((i) => P.queue[i]);
    P.queue = [...keep, ...(tracks || []).filter(Boolean)];
    P.order = P.queue.map((_, i) => i);
    P.pos = keep.length - 1;
    const nx = P.nextTrack();
    if (prep && (!nx || nx.id !== prep.track.id)) dropPrep();
    emit(); persist();
    if (P.attached) schedulePrefetch();
  };
  P.toggle = () => {
    if (mix) { if (mix.paused) resumeMix(); else pauseMix(); return; }
    if (!P.current) {
      if (P.manual.length) P.next();
      else if (P.queue.length) { if (P.pos < 0) P.pos = 0; load(P.trackAt(P.pos), { cause: 'pick' }); }
      return;
    }
    if (P.state === 'loading') return;
    const a = audioOf();
    if (!P.attached || P.state === 'error') { load(P.current, { startAt: P.state === 'error' ? 0 : P.resumeAt || 0, cause: 'resume' }); return; }
    if (a.paused) { cancelFades(); setGain(cur, 1, 0); a.play().catch((e) => e.name !== 'AbortError' && fail(P.current, e)); } else a.pause();
  };
  P.play = () => { if (mix) { if (mix.paused) resumeMix(); return; } if (audioOf().paused || !P.attached) P.toggle(); };
  P.pause = () => { if (mix) { if (!mix.paused) pauseMix(); return; } cancelFades(); if (!audioOf().paused) audioOf().pause(); };
  P.next = (auto = false, cause = null) => {
    if (auto && P.repeat === 'one' && P.current && P.attached) { const a = audioOf(); a.currentTime = 0; a.play().catch(() => {}); return; }
    const c = cause || (auto ? 'auto' : 'next');
    const st = step();
    if (st) { st.apply(); load(st.track, { cause: c }); return; }
    if (auto) { P.state = 'paused'; P.resumeAt = 0; try { audioOf().currentTime = 0; } catch {} emit(); persist(); }
  };
  P.prev = () => {
    if (P.attached && P.time() > 3) { P.seek(0); return; }
    if (P.fromManual && P.pos >= 0 && P.trackAt(P.pos)) { P.fromManual = false; load(P.trackAt(P.pos), { cause: 'prev' }); return; }
    if (P.pos > 0) P.pos--;
    else if (P.repeat === 'all' && P.order.length) P.pos = P.order.length - 1;
    else { if (P.attached) P.seek(0); return; }
    P.fromManual = false;
    load(P.trackAt(P.pos), { cause: 'prev' });
  };
  P.jump = (pos) => { if (pos < 0 || pos >= P.order.length) return; P.pos = pos; P.fromManual = false; load(P.trackAt(pos), { cause: 'pick' }); };
  P.playManual = (i) => { const [t] = P.manual.splice(i, 1); if (t) { P.fromManual = true; load(t, { cause: 'pick' }); } };
  P.removeManual = (i) => { P.manual.splice(i, 1); emit(); persist(); };
  P.clearManual = () => { P.manual = []; emit(); persist(); };
  P.enqueue = (tracks) => {
    const list = tracks.filter(Boolean);
    P.manual.push(...list);
    V.toast(list.length > 1 ? `${V.nTracks(list.length)} добавлено в очередь` : 'Добавлено в очередь');
    emit(); persist();
    if (P.attached) schedulePrefetch();
  };
  P.playNext = (tracks) => {
    const list = tracks.filter(Boolean);
    P.manual.unshift(...list);
    V.toast(list.length > 1 ? `${V.nTracks(list.length)} будут следующими` : 'Будет воспроизведён следующим');
    emit(); persist();
    if (P.attached) schedulePrefetch();
  };
  P.setShuffle = (on) => {
    P.shuffle = !!on;
    V.settings.shuffle = P.shuffle;
    if (P.queue.length && P.pos >= 0 && !noShuffle()) {
      const c = P.order[P.pos];
      if (P.shuffle) buildOrder(c);
      else { P.order = P.queue.map((_, i) => i); P.pos = c; }
    }
    V.store.saveSettings(); emit(); persist();
    if (P.attached) schedulePrefetch();
  };
  P.cycleRepeat = () => {
    P.repeat = P.repeat === 'off' ? 'all' : P.repeat === 'all' ? 'one' : 'off';
    V.settings.repeat = P.repeat;
    V.store.saveSettings(); emit();
    if (P.attached) schedulePrefetch();
  };
  P.seek = (t) => {
    const d = P.duration();
    t = Math.max(0, d ? Math.min(d - 0.25, t) : t);
    if (!P.attached) { P.resumeAt = t; V.bus.emit('time'); return; }
    if (mix) finishMix(true);
    try { audioOf().currentTime = t; } catch {}
    V.bus.emit('time');
  };
  P.seekBy = (d) => P.seek(P.time() + d);

  // ---------- громкость, усиление дек и эффекты ----------
  const graph = () => !!(V.eq && V.eq.ready);
  const baseVol = () => (V.settings.muted ? 0 : Math.pow(V.settings.volume, 2));
  function setParam(param, v, tc) {
    const t = V.eq.context().currentTime;
    if (tc <= 0) { try { param.cancelScheduledValues(t); } catch {} param.setValueAtTime(v, t); } else param.setTargetAtTime(v, t, tc);
  }
  function setGain(d, g, tc = 0.03) {
    d.g = clamp(g);
    const c = graph() && V.eq.chain(d.el);
    if (c) { d.el.volume = 1; setParam(c.fader.gain, d.g, tc); } else d.el.volume = clamp(baseVol() * d.g);
  }
  function setFx(d, o, tc = 0.03) {
    const c = graph() && V.eq.chain(d.el);
    if (!c) return;
    const ny = V.eq.context().sampleRate / 2;
    if (o.hp !== undefined) setParam(c.hp.frequency, clamp(o.hp, 0, ny), tc);
    if (o.lp !== undefined) setParam(c.lp.frequency, clamp(o.lp, 20, ny), tc);
    if (o.low !== undefined) setParam(c.low.gain, clamp(o.low, -40, 12), tc);
    if (o.send !== undefined) setParam(c.send.gain, clamp(o.send, 0, 1.5), tc);
    if (o.q !== undefined) { setParam(c.hp.Q, clamp(o.q, 0.3, 12), tc); setParam(c.lp.Q, clamp(o.q, 0.3, 12), tc); }
  }

  // Сэмплер деки для DJ-эффектов: записывает то, что звучит на деке (после её фейдера), и умеет
  // крутить последний кусок по кругу («Заикание») или задом наперёд с разгоном («Перемотка назад»).
  // Звук сэмплера идёт в фильтры той же деки, так что фильтры перехода действуют и на него.
  function sampler(d, o) {
    const c = graph() && V.eq.chain(d.el);
    if (!c) return;
    const ctx = V.eq.context();
    let s = d.smp;
    if (o.stop) { stopSampler(d); return; }
    if (!s) {
      s = d.smp = { chunks: [], len: 0, max: Math.round(ctx.sampleRate * 6), rec: null, src: null, out: ctx.createGain(), kind: '' };
      s.out.connect(c.hp);
    }
    if (o.rec && !s.rec && !s.src) {
      const sp = ctx.createScriptProcessor(1024, 2, 2);
      const sink = ctx.createGain();
      sink.gain.value = 0;
      sp.onaudioprocess = (e) => {
        const ib = e.inputBuffer;
        const L = new Float32Array(ib.getChannelData(0));
        const R = new Float32Array(ib.numberOfChannels > 1 ? ib.getChannelData(1) : ib.getChannelData(0));
        s.chunks.push([L, R]);
        s.len += L.length;
        while (s.len - s.chunks[0][0].length > s.max) s.len -= s.chunks.shift()[0].length;
      };
      c.fader.connect(sp); sp.connect(sink); sink.connect(ctx.destination);
      s.rec = { sp, sink, from: c.fader };
    }
    // последние sec секунд записи → AudioBuffer (по желанию — задом наперёд)
    const grab = (sec, rev) => {
      const n = Math.max(64, Math.min(s.len, Math.round(sec * ctx.sampleRate)));
      const buf = ctx.createBuffer(2, n, ctx.sampleRate);
      const L = buf.getChannelData(0);
      const R = buf.getChannelData(1);
      let i = n;
      for (let k = s.chunks.length - 1; k >= 0 && i > 0; k--) {
        const [cl, cr] = s.chunks[k];
        const take = Math.min(i, cl.length);
        L.set(cl.subarray(cl.length - take), i - take);
        R.set(cr.subarray(cr.length - take), i - take);
        i -= take;
      }
      if (rev) { L.reverse(); R.reverse(); }
      return buf;
    };
    const stopRec = () => { if (s.rec) { try { s.rec.from.disconnect(s.rec.sp); } catch {} try { s.rec.sp.disconnect(); s.rec.sink.disconnect(); } catch {} s.rec.sp.onaudioprocess = null; s.rec = null; } };
    if (o.loop && s.len) {
      if (s.kind !== 'loop') {
        stopRec();
        const src = ctx.createBufferSource();
        src.buffer = grab(o.slice || o.loop, false);
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = Math.min(src.buffer.duration, o.loop);
        src.connect(s.out);
        src.start();
        s.src = src; s.kind = 'loop';
      } else if (Math.abs(s.src.loopEnd - o.loop) > 0.001) s.src.loopEnd = Math.min(s.src.buffer.duration, o.loop);
    }
    if (o.reverse && s.len && s.kind !== 'reverse') {
      stopRec();
      if (s.src) { try { s.src.stop(); } catch {} }
      const src = ctx.createBufferSource();
      src.buffer = grab(o.reverse, true);
      const t = ctx.currentTime;
      src.playbackRate.setValueAtTime(o.r0 || 0.8, t);
      src.playbackRate.exponentialRampToValueAtTime(o.r1 || 3.5, t + (o.dur || 1.2));
      src.connect(s.out);
      src.start();
      s.src = src; s.kind = 'reverse';
    }
    if (o.gain !== undefined) setParam(s.out.gain, clamp(o.gain, 0, 1.5), 0.012);
  }
  function stopSampler(d) {
    const s = d.smp;
    if (!s) return;
    d.smp = null;
    if (s.rec) { try { s.rec.from.disconnect(s.rec.sp); } catch {} try { s.rec.sp.disconnect(); s.rec.sink.disconnect(); } catch {} s.rec.sp.onaudioprocess = null; }
    if (s.src) { try { s.src.stop(); } catch {} try { s.src.disconnect(); } catch {} }
    try { s.out.disconnect(); } catch {}
  }

  // Шум для «Шум-подъёма» и «Радио»: белый шум → полосовой фильтр → громкость → общая шина.
  let noiseN = null;
  function setNoise(o) {
    if (!graph() || !V.eq.bus) return;
    const ctx = V.eq.context();
    if (!o || o.stop) {
      if (noiseN) { const n = noiseN; noiseN = null; setParam(n.g.gain, 0, 0.02); setTimeout(() => { try { n.src.stop(); n.src.disconnect(); n.hp.disconnect(); n.lp.disconnect(); n.g.disconnect(); } catch {} }, 200); }
      return;
    }
    if (!noiseN) {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const a = buf.getChannelData(ch); for (let i = 0; i < len; i++) a[i] = Math.random() * 2 - 1; }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 200; hp.Q.value = 0.9;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 16000; lp.Q.value = 0.7;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(V.eq.bus());
      src.start();
      noiseN = { src, hp, lp, g };
    }
    const ny = ctx.sampleRate / 2;
    if (o.hp !== undefined) setParam(noiseN.hp.frequency, clamp(o.hp, 10, ny), 0.025);
    if (o.lp !== undefined) setParam(noiseN.lp.frequency, clamp(o.lp, 20, ny), 0.025);
    if (o.gain !== undefined) setParam(noiseN.g.gain, clamp(o.gain, 0, 0.6), o.tc ?? 0.025);
  }
  function setEcho(o) {
    const e = graph() && V.eq.echo();
    if (!e) return;
    if (o.delay) setParam(e.delay.delayTime, clamp(o.delay, 0.05, 2.9), 0.04);
    if (o.fb !== undefined) setParam(e.fb.gain, clamp(o.fb, 0, 0.85), 0.04);
  }
  function setRate(d, r, keepPitch = true) {
    if (d.el.preservesPitch !== keepPitch) d.el.preservesPitch = keepPitch;
    r = clamp(r, 0.07, 4);
    if (Math.abs(d.el.playbackRate - r) > 0.0005) d.el.playbackRate = r;
  }
  function resetFx(d) {
    d.rr = null;
    stopSampler(d);
    setFx(d, { hp: 0, lp: 1e6, low: 0, send: 0, q: 0.71 }, 0);
    setRate(d, 1, true);
  }
  function applyVolume() {
    const v = baseVol();
    if (graph()) { for (const d of decks) d.el.volume = 1; V.eq.setVolume(v); } else for (const d of decks) d.el.volume = clamp(v * d.g);
  }
  // Звуковой граф подключился во время игры — переносим на него текущие уровни дек.
  P.onGraph = (el, c) => { const d = deckOf(el); if (d) c.fader.gain.value = d.g; };
  const needGraph = () => !!((V.eq && V.eq.state().on) || (V.dj && V.dj.needsGraph()));
  P.ensureGraph = () => { if (V.eq && !V.eq.ready && needGraph()) V.eq.attach(); };
  P.setVolume = (v) => {
    V.settings.volume = Math.max(0, Math.min(1, v));
    V.settings.muted = V.settings.volume === 0;
    applyVolume(); V.store.saveSettings(); V.bus.emit('volume');
  };
  P.toggleMute = () => {
    if (V.settings.muted && V.settings.volume === 0) V.settings.volume = 0.5;
    V.settings.muted = !V.settings.muted;
    applyVolume(); V.store.saveSettings(); V.bus.emit('volume');
  };
  P.volume = () => (V.settings.muted ? 0 : V.settings.volume);
  const FX = {
    gain: (d, g) => setGain(d, g, 0.025),
    fx: (d, o) => setFx(d, o, 0.025),
    echo: setEcho,
    rate: setRate,
    sampler,
    noise: setNoise,
    graph,
  };

  // ---------- подбор источника и поток ----------
  async function resolveMatch(track, exclude) {
    if (!exclude.length) {
      const m = V.store.matchOf(track);
      if (m) return m;
    }
    const r = await V.api('match', { track: clean(track), sources: V.store.sources(), exclude });
    if (!r) { V.store.setMatch(track.id, null); throw new Error('не нашли этот трек в бесплатных источниках'); }
    V.store.setMatch(track.id, r.track, r.score);
    return r.track;
  }
  P.resolve = (track) => (track.src === 'meta' ? resolveMatch(track, []) : Promise.resolve(track));
  async function getStream(t, fresh) {
    const c = streamCache.get(t.id);
    if (!fresh && c && c.exp > Date.now()) return c.s;
    const s = await V.api('stream', { track: clean(t), fresh: !!fresh });
    // Ссылки на кэш не запоминаем: основной процесс сам знает, что лежит на диске.
    if (!s.cached) {
      streamCache.set(t.id, { s, exp: Date.now() + (s.ttl || 5 * 60e3) * 0.8 });
      if (streamCache.size > 200) streamCache.delete(streamCache.keys().next().value);
    } else streamCache.delete(t.id);
    return s;
  }
  P.getStream = getStream;
  function destroyHls(d) { if (d.hls) { try { d.hls.destroy(); } catch {} d.hls = null; } }
  function mediaError(a) {
    const e = a.error;
    if (!e) return 'ошибка воспроизведения';
    if (e.code === 2) return 'ошибка сети';
    if (e.code === 3) return 'не удалось декодировать аудио';
    if (e.code === 4) return 'источник недоступен или формат не поддерживается';
    return 'ошибка воспроизведения';
  }
  function attach(d, s, startAt, playable) {
    return new Promise((resolve, reject) => {
      destroyHls(d);
      const audio = d.el;
      const my = (d.att = (d.att || 0) + 1);
      let done = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        audio.removeEventListener('loadedmetadata', onMeta);
        audio.removeEventListener('error', onErr);
        clearTimeout(timer);
        if (err) reject(err); else resolve();
      };
      const onMeta = () => {
        if (d.att !== my) { finish(new Error('отменено')); return; }
        if (startAt > 0 && !d.hls) { try { audio.currentTime = startAt; } catch {} }
        finish();
      };
      const onErr = () => finish(new Error(d.att !== my ? 'отменено' : mediaError(audio)));
      const timer = setTimeout(() => finish(new Error('источник не отвечает')), s.cached ? 8000 : /youtube|web/.test((playable && playable.src) || '') ? 25000 : 15000);
      audio.addEventListener('loadedmetadata', onMeta);
      audio.addEventListener('error', onErr);
      if (s.type === 'hls') {
        if (!window.Hls || !window.Hls.isSupported()) { finish(new Error('HLS не поддерживается')); return; }
        const hls = (d.hls = new window.Hls({ enableWorker: true, maxBufferLength: 60, startPosition: startAt > 0 ? startAt : -1 }));
        hls.on(window.Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal) return;
          if (!done) finish(new Error('поток недоступен'));
          else if (d.hls === hls) onDeckFatal(d, new Error('поток прервался'));
        });
        hls.loadSource(s.url);
        hls.attachMedia(audio);
      } else {
        audio.removeAttribute('src');
        audio.src = s.url;
        audio.load();
      }
    });
  }
  function stopDeck(d, release = true) {
    d.fade = null;
    d.att = (d.att || 0) + 1;
    try { d.el.pause(); } catch {}
    destroyHls(d);
    d.ready = false; d.track = null; d.playable = null; d.stream = null;
    if (release) { try { d.el.removeAttribute('src'); d.el.load(); } catch {} }
    resetFx(d);
  }
  function fadeOut(d, dur) {
    if (!d.ready || d.el.paused) { stopDeck(d, true); return; }
    d.fade = { t0: performance.now(), dur: Math.max(0.05, dur), from: d.g };
    startTicker();
  }
  function cancelFades() { for (const d of decks) if (d.fade) stopDeck(d, true); }
  function onDeckFatal(d, err) {
    if (d === cur) { if (P.attached) fail(P.current, err || new Error(mediaError(d.el)), { startAt: d.el.currentTime }); return; }
    if (prep && prep.deck === d) { dropPrep(true); return; }
    if (mix && mix.a === d) { mix.aEnded = true; stopDeck(d, true); return; }
    if (d.fade) stopDeck(d, true);
  }

  async function load(track, opts = {}) {
    if (!track) return;
    const { autoplay = true, startAt = 0, retry = 0, exclude = [], cause = null } = opts;
    const token = ++P.loadToken;
    const prev = P.current;
    const switched = !prev || prev.id !== track.id;
    const old = cur;
    const wasPlaying = P.attached && P.state === 'playing' && (!old.el.paused || !!mix);
    const played = P.time();
    const prevDur = P.duration();
    clearTimeout(mixTimer);
    if (mix) finishMix(true);
    // Следующий трек мог быть уже подготовлен во второй деке — тогда он стартует мгновенно.
    const pd = retry === 0 && !exclude.length && prep && prep.ready && prep.track.id === track.id ? prep : null;
    let d = old;
    if (pd) { prep = null; d = pd.deck; } else dropPrep();
    const fade = wasPlaying && switched && retry === 0 && autoplay && !!(V.dj && V.dj.skipFade());
    if (d === old && fade) d = other(old);
    if (d !== old) { if (fade) fadeOut(old, 0.7); else stopDeck(old, true); } else stopDeck(old, false);
    if (d !== old && d !== (pd && pd.deck)) stopDeck(d, false);
    cur = d;
    if (switched && prev) V.bus.emit('track-end', { track: prev, played, duration: prevDur, cause: cause || 'pick' });
    P.current = track;
    P.playable = pd ? pd.playable : track.src === 'meta' ? V.store.matchOf(track) : track;
    P.error = null;
    P.state = 'loading';
    P.attached = false;
    P.stream = null;
    P.resumeAt = startAt;
    P.status = !pd && track.src === 'meta' && (!P.playable || exclude.length) ? 'Ищем в бесплатных источниках…' : '';
    if (switched) P.cause = cause || 'pick';
    P.ensureGraph();
    emit();
    if (switched || retry === 0) V.bus.emit('track-change', track);
    if (retry === 0 && !exclude.length) V.bus.emit('np', { track, prev: switched ? prev : null, cause: cause || 'pick' });
    mediaSession(track);
    try {
      if (pd) {
        P.stream = pd.stream;
        if (startAt > 0) { try { d.el.currentTime = startAt; } catch {} }
      } else {
        const playable = track.src === 'meta' ? await resolveMatch(track, exclude) : track;
        if (token !== P.loadToken) return;
        P.playable = playable;
        P.status = /youtube|web/.test(playable.src) && !streamCache.has(playable.id) ? 'Получаем поток…' : '';
        emit();
        const s = await getStream(playable, retry > 0);
        if (token !== P.loadToken) return;
        P.stream = s;
        if (s.cached && P.status) { P.status = ''; emit(); }
        const at = startAt || (cause === 'auto' && V.dj ? V.dj.trimStart(track) : 0);
        await attach(d, s, at, playable);
        if (token !== P.loadToken) return;
      }
      P.attached = true;
      Object.assign(d, { ready: true, track, playable: P.playable, stream: P.stream });
      P.status = '';
      resetFx(d);
      setGain(d, 1, 0);
      if (autoplay) {
        try { await d.el.play(); } catch (e) { if (token !== P.loadToken || e.name === 'AbortError') return; throw e; }
      } else {
        P.state = 'paused';
      }
      P.failStreak = 0;
      emit();
      started(track, P.playable, token);
    } catch (e) {
      if (token !== P.loadToken) return;
      fail(track, e, { retry, exclude, startAt, autoplay });
    }
  }
  P.load = load;
  P.reload = (opts = {}) => { if (P.current) { const t = P.time(); streamCache.clear(); load(P.current, { startAt: t, ...opts }); } };

  function fail(track, e, ctx = {}) {
    if (!track) return;
    if (mix) finishMix(true);
    const { retry = 0, exclude = [], startAt = 0 } = ctx;
    console.warn('Ошибка воспроизведения', track.title, e && e.message);
    const playable = P.playable;
    const pos = Math.max(startAt, P.attached ? audioOf().currentTime : 0);
    // Источник молчит, а у трека есть альтернативы — сразу пробуем другой источник, не ждём второй раз.
    const slow = /не отвечает/.test(e.message) && track.src === 'meta' && exclude.length < 3;
    if (retry === 0 && !slow && playable && !['local', 'url'].includes(playable.src) && !/не нашли|DRM|не отдаёт|не бот/.test(e.message)) {
      streamCache.delete(playable.id);
      // Файл в кэше мог испортиться — убираем его, повтор пойдёт из сети.
      if ((P.stream && P.stream.cached) || /декодировать|формат/.test(e.message)) V.api('cacheForget', { track: clean(playable) }).catch(() => {});
      load(track, { startAt: pos, retry: 1, exclude });
      return;
    }
    if (track.src === 'meta' && playable && exclude.length < 3 && !/не нашли/.test(e.message)) {
      load(track, { startAt: 0, retry: 0, exclude: [...exclude, playable.id] });
      return;
    }
    destroyHls(cur);
    P.attached = false;
    cur.ready = false;
    P.state = 'error';
    P.status = '';
    P.error = e.message;
    P.failStreak++;
    emit();
    const canChoose = track.src === 'meta' || ['zaycev', 'soundcloud', 'youtube', 'audius'].includes(track.src);
    V.toast(`Не удалось воспроизвести «${track.title}»: ${e.message}`, {
      type: 'err',
      action: /не бот/.test(e.message) ? { label: 'Подключить cookies', fn: () => V.go('settings', { section: 'youtube' }) }
        : canChoose ? { label: 'Выбрать источник', fn: () => V.modals.chooseSource(track) } : null,
    });
    if (V.settings.autoSkip && P.failStreak < 5 && P.nextTrack()) {
      setTimeout(() => { if (P.state === 'error' && P.current === track) P.next(false, 'auto'); }, 1800);
    }
  }

  function started(track, playable, token) {
    V.store.pushHistory(track);
    persist();
    document.title = `${track.title} • ${track.artist}`;
    if (playable.src === 'zaycev' && playable.cover && /square100|\/artist\//.test(playable.cover) && !playable.bigCover) {
      V.api('trackDetails', { track: clean(playable) }).then((dt) => {
        if (!dt || !dt.cover) return;
        const target = track.src === 'meta' ? null : track.id;
        playable.cover = dt.cover; playable.bigCover = true;
        if (target) V.store.updateTrack(target, { cover: dt.cover, bigCover: true });
        else if (V.lib.tracks[track.id] && V.lib.tracks[track.id].match) { V.lib.tracks[track.id].match.cover = dt.cover; V.store.changed('track', true); V.bus.emit('track', track.id); }
        if (P.current === track) { mediaSession(track); emit(); }
      }).catch(() => {});
    }
    schedulePrefetch(2500);
    // HLS-потоки (часть SoundCloud) не проходят через прокси — сохраняем их в кэш отдельно,
    // если трек действительно слушают.
    if (P.stream && P.stream.type === 'hls' && !P.stream.cached && cacheOn() && !isLong(playable)) {
      setTimeout(() => { if (token === P.loadToken && P.attached && audioOf().currentTime > 15) V.api('cacheTrack', { track: clean(playable) }).catch(() => {}); }, 20000);
    }
    if (V.analysis) V.analysis.onStart(track, playable);
  }

  // ---------- ускорение: предзагрузка и прогрев ----------
  const cacheOn = () => !V.settings.cache || V.settings.cache.on !== false;
  // Миксы длиннее получаса целиком не скачиваем — только готовим ссылку.
  const isLong = (t) => !!(t && t.duration > 30 * 60);
  let prefetchTimer = null;
  let prefetched = '';
  function schedulePrefetch(delay = 1500) {
    clearTimeout(prefetchTimer);
    prefetchTimer = setTimeout(prefetch, delay);
  }
  function prefetch() {
    if (!P.current || P.state === 'error') return;
    const nxt = P.nextTrack();
    if (!nxt || P.isCurrent(nxt)) return;
    (async () => {
      try {
        const pl = nxt.src === 'meta' ? await resolveMatch(nxt, []) : nxt;
        if (!pl || pl.src === 'local' || pl.src === 'url') return;
        const key = `${pl.src}|${pl.id}`;
        if (prefetched === key) return;
        prefetched = key;
        // Следующий трек скачивается целиком в кэш и стартует мгновенно; без кэша — хотя бы ссылка.
        if (V.settings.preload !== false && cacheOn() && !isLong(pl) && !isLong(nxt)) await V.api('prefetch', { track: clean(pl) });
        else await getStream(pl);
        if (V.analysis) V.analysis.onPrefetch(nxt, pl);
        // Для следующих нескольких треков заранее получаем ссылки (YouTube — одной пачкой в фоне):
        // YouTube открывает ссылку только через 5–15 секунд, и пусть это ожидание пройдёт, пока играет текущий трек.
        if (V.settings.preload !== false) {
          const ahead = P.upcoming(5).slice(1).filter((t) => t && !P.isCurrent(t));
          const n2 = ahead[0];
          // Источник подбираем только для трека через один — остальным хватит уже найденных совпадений.
          if (n2 && n2.src === 'meta' && !V.store.matchOf(n2)) await resolveMatch(n2, []).catch(() => null);
          const pls = ahead.map((t) => (t.src === 'meta' ? V.store.matchOf(t) : t)).filter((p) => p && !['local', 'url', 'meta'].includes(p.src));
          if (pls.length) V.api('warmMany', { tracks: pls.map(clean) }).catch(() => {});
        }
      } catch {}
    })();
  }
  P.schedulePrefetch = schedulePrefetch;
  // Наведение на трек: заранее получаем ссылку на поток и открываем соединение.
  const warmed = new Map();
  let warmTimer = null;
  P.warm = (track) => {
    clearTimeout(warmTimer);
    if (!track || P.isCurrent(track)) return;
    warmTimer = setTimeout(() => {
      const pl = track.src === 'meta' ? V.store.matchOf(track) : track;
      if (!pl || pl.src === 'local' || pl.src === 'meta' || pl.src === 'url') return;
      const k = `${pl.src}|${pl.id}`;
      if (Date.now() - (warmed.get(k) || 0) < 4 * 60e3) return;
      warmed.set(k, Date.now());
      if (warmed.size > 300) warmed.delete(warmed.keys().next().value);
      V.api('warm', { track: clean(pl) }).catch(() => {});
    }, 350);
  };
  P.unwarm = () => clearTimeout(warmTimer);

  // ---------- вторая дека: следующий трек готовится заранее ----------
  let prep = null;
  const prepFailed = new Map();
  let mixNowPending = false;
  function dropPrep(failed = false) {
    if (!prep) return;
    const p = prep;
    prep = null;
    if (failed) prepFailed.set(p.track.id, Date.now());
    if (p.deck !== cur && !p.deck.fade && !(mix && (mix.a === p.deck || mix.b === p.deck))) stopDeck(p.deck, true);
    V.bus.emit('dj');
  }
  async function prepare() {
    const nxt = P.nextTrack();
    if (!nxt || P.repeat === 'one' || P.isCurrent(nxt) || !P.attached || mix) { if (prep && !mix && (!nxt || prep.track.id !== nxt.id)) dropPrep(); return; }
    if (prep && prep.track.id === nxt.id) return;
    if (prep) dropPrep();
    if (Date.now() - (prepFailed.get(nxt.id) || 0) < 90e3) return;
    const d = other(cur);
    if (d.fade) return;
    const p = (prep = { deck: d, track: nxt, ready: false });
    try {
      const playable = nxt.src === 'meta' ? await resolveMatch(nxt, []) : nxt;
      if (prep !== p) return;
      const s = await getStream(playable);
      if (prep !== p || d.fade || d === cur) { if (prep === p) prep = null; return; }
      stopDeck(d, false);
      setGain(d, 0, 0);
      const startAt = V.dj ? V.dj.trimStart(nxt) : 0;
      await attach(d, s, startAt, playable);
      if (prep !== p) { if (d !== cur && !(mix && mix.b === d)) stopDeck(d, true); return; }
      try { d.el.pause(); } catch {}
      Object.assign(p, { playable, stream: s, ready: true, startAt });
      Object.assign(d, { ready: true, track: nxt, playable, stream: s });
      V.bus.emit('dj');
      if (mixNowPending) { mixNowPending = false; P.mixNow(); } else checkMix();
    } catch (e) {
      if (prep === p) dropPrep(true);
      if (mixNowPending) { mixNowPending = false; V.toast('Не удалось подготовить следующий трек', { type: 'err' }); }
    }
  }
  P.prepared = () => (prep ? { track: prep.track, ready: prep.ready } : null);

  // ---------- DJ-переход: две деки играют одновременно ----------
  let mix = null;
  let mixTimer = null;
  function checkMix() {
    clearTimeout(mixTimer);
    if (!P.attached || mix || P.state !== 'playing') return;
    const a = audioOf();
    if (a.paused) return;
    const d = P.duration();
    const t = a.currentTime;
    if (!d || !Number.isFinite(d)) return;
    const lead = V.dj ? V.dj.lead() : 20;
    if (d - t <= lead + 12) prepare();
    if (!prep || !prep.ready || !V.dj || d < 20) return;
    const plan = V.dj.planFor(P.current, prep.track, d, P.context);
    if (!plan) return;
    if (t >= plan.at - 0.04) startMix(plan);
    else if (plan.at - t < 1.6) mixTimer = setTimeout(checkMix, Math.max(5, ((plan.at - t) * 1000) / (a.playbackRate || 1) - 10));
  }
  function startMix(plan) {
    if (!prep || !prep.ready || mix) return false;
    const st = step();
    if (!st || st.track.id !== prep.track.id) { dropPrep(); return false; }
    const p = prep;
    prep = null;
    clearTimeout(mixTimer);
    const a = cur;
    const b = p.deck;
    const prev = P.current;
    const played = a.el.currentTime;
    const prevDur = P.duration();
    st.apply();
    ++P.loadToken;
    mix = { a, b, plan, t: 0, bStarted: false, paused: false, aEnded: false, prev };
    P.mixing = { style: plan.style, dur: plan.dur, from: prev, to: p.track };
    cur = b;
    Object.assign(P, { current: p.track, playable: p.playable, stream: p.stream, attached: true, error: null, status: '', resumeAt: 0, state: 'playing', buffering: false, failStreak: 0, cause: 'auto' });
    resetFx(b);
    setGain(b, 0, 0);
    if (plan.bStart !== undefined && Math.abs(b.el.currentTime - plan.bStart) > 0.04) { try { b.el.currentTime = plan.bStart; } catch {} }
    if (plan.rate && Math.abs(plan.rate - 1) > 0.002) setRate(b, plan.rate, true);
    V.bus.emit('track-end', { track: prev, played, duration: prevDur, cause: 'auto' });
    emit();
    V.bus.emit('track-change', P.current);
    V.bus.emit('np', { track: P.current, prev, cause: 'auto', mix: plan.style });
    V.bus.emit('dj');
    mediaSession(P.current);
    started(P.current, P.playable, P.loadToken);
    lastTick = performance.now();
    tick();
    startTicker();
    return true;
  }
  function finishMix(hard) {
    if (!mix) return;
    const m = mix;
    mix = null;
    P.mixing = null;
    const { a, b } = m;
    setFx(b, { hp: 0, lp: 1e6, low: 0, send: 0, q: 0.71 }, 0.02);
    setGain(b, 1, 0.02);
    stopSampler(a);
    stopSampler(b);
    setNoise(null);
    if (Math.abs(b.el.playbackRate - 1) > 0.002) b.rr = { from: b.el.playbackRate, t0: performance.now(), dur: 3 };
    if (!m.bStarted && !m.paused) b.el.play().catch(() => {});
    if (hard && !m.aEnded && !a.el.paused) fadeOut(a, 0.35); else stopDeck(a, true);
    setEcho({ fb: 0 });
    V.bus.emit('dj');
    if (b.rr) startTicker();
  }
  function pauseMix() {
    mix.paused = true;
    // сэмплер и шум живут в Web Audio и сами на паузу не встают
    stopSampler(mix.a);
    setNoise(null);
    try { mix.a.el.pause(); } catch {}
    try { mix.b.el.pause(); } catch {}
    P.state = 'paused';
    emit(); persist();
  }
  function resumeMix() {
    mix.paused = false;
    lastTick = performance.now();
    if (!mix.aEnded) mix.a.el.play().catch(() => {});
    if (mix.bStarted) mix.b.el.play().catch(() => {});
    P.state = 'playing';
    emit();
  }
  // «Свести сейчас»: переход к следующему треку начинается немедленно.
  P.mixNow = () => {
    if (!P.current || !P.attached || mix || !P.nextTrack() || !V.dj) return 'none';
    if (P.state !== 'playing') return 'paused';
    if (!prep || !prep.ready || prep.track.id !== P.nextTrack().id) { mixNowPending = true; prepare(); return 'prep'; }
    return startMix(V.dj.planNow(P.current, prep.track, P.time(), P.duration())) ? 'ok' : 'none';
  };
  P.mixState = () => (mix ? { style: mix.plan.style, dur: mix.plan.dur, p: mix.plan.dur ? clamp(mix.t / mix.plan.dur) : 1, from: mix.prev, to: P.current } : null);

  let ticker = null;
  let lastTick = 0;
  function startTicker() { if (!ticker) { lastTick = performance.now(); ticker = setInterval(tick, 30); } }
  function tick() {
    const now = performance.now();
    const dt = clamp((now - lastTick) / 1000, 0, 0.1);
    lastTick = now;
    if (mix) {
      const m = mix;
      const { b, plan } = m;
      const stalled = m.bStarted && !b.el.paused && b.el.readyState < 3 && !b.el.ended;
      if (!m.paused && !stalled) m.t += dt;
      const p = plan.dur > 0 ? clamp(m.t / plan.dur) : 1;
      if (!m.bStarted && p >= (plan.bIn || 0)) {
        m.bStarted = true;
        if (!m.paused) b.el.play().catch((e) => { if (e.name !== 'AbortError' && mix === m) { finishMix(true); fail(P.current, e); } });
      }
      if (V.dj) { try { V.dj.apply(m, p, FX); } catch (e) { console.error(e); } }
      if (p >= 1 && mix === m) finishMix(false);
    }
    for (const d of decks) {
      if (d.fade) {
        const f = d.fade;
        const q = clamp((now - f.t0) / (f.dur * 1000));
        setGain(d, f.from * Math.cos((q * Math.PI) / 2), 0.015);
        if (q >= 1) stopDeck(d, true);
      }
      if (d.rr) {
        const q = clamp((now - d.rr.t0) / (d.rr.dur * 1000));
        setRate(d, d.rr.from + (1 - d.rr.from) * q, true);
        if (q >= 1) d.rr = null;
      }
    }
    if (!mix && !decks.some((d) => d.fade || d.rr)) { clearInterval(ticker); ticker = null; }
  }

  // ---------- события аудио ----------
  let lastPersist = 0;
  function onEnded(d) {
    if (mix && d === mix.a) { mix.aEnded = true; return; }
    if (d.fade) { stopDeck(d, true); return; }
    if (d !== cur) return;
    if (mix) finishMix(false);
    P.next(true);
  }
  for (const d of decks) {
    const a = d.el;
    a.addEventListener('playing', () => { if (d === cur && !(mix && mix.paused)) { P.state = 'playing'; P.buffering = false; emit(); } });
    a.addEventListener('pause', () => { if (d === cur && !mix && P.state !== 'loading' && P.state !== 'error') { P.state = 'paused'; emit(); persist(); } });
    a.addEventListener('waiting', () => { if (d === cur && !mix) { P.buffering = true; emit(); } });
    a.addEventListener('canplay', () => { if (d === cur && P.buffering) { P.buffering = false; emit(); } });
    a.addEventListener('ended', () => onEnded(d));
    a.addEventListener('error', () => { if (d.hls || !a.getAttribute('src')) return; if (d === cur) { if (P.attached) fail(P.current, new Error(mediaError(a)), { startAt: a.currentTime }); } else onDeckFatal(d, null); });
    a.addEventListener('timeupdate', () => {
      if (d !== cur) return;
      V.bus.emit('time');
      if (Date.now() - lastPersist > 10000) { lastPersist = Date.now(); persist(); }
      checkMix();
    });
    a.addEventListener('durationchange', () => { if (d === cur) V.bus.emit('time'); });
    a.addEventListener('progress', () => { if (d === cur) V.bus.emit('buffer'); });
  }
  // Настройки переходов поменялись — пересчитываем план для текущей пары.
  V.bus.on('dj-settings', () => { P.ensureGraph(); checkMix(); });

  // ---------- Media Session (медиаклавиши, оверлей Windows) ----------
  function mediaSession(t) {
    if (!('mediaSession' in navigator) || !t) return;
    const cover = V.coverOf(t);
    const apply = (src) => {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: t.title, artist: t.artist, album: t.album || '',
          artwork: src ? [{ src, sizes: '512x512' }] : [],
        });
      } catch {}
    };
    if (cover && /^file:/.test(cover)) {
      // Системная панель Windows не принимает file:// — передаём обложку как data:URL.
      apply(null);
      V.api('imageData', { url: cover }).then((dt) => { if (dt && P.current === t) apply(dt); }).catch(() => {});
    } else apply(cover && /^https?:/.test(cover) ? cover : null);
  }
  // Команды «снаружи»: медиаклавиши, системная панель Windows, островок, кнопки на миниатюре.
  // Одно нажатие медиаклавиши может прийти дважды — через перехват клавиш и через системную
  // панель; второе такое же действие из другого канала в течение полусекунды пропускаем.
  const lastCmd = { src: '', group: '', at: 0 };
  P.command = (action, src = 'app') => {
    const group = action === 'play' || action === 'pause' || action === 'toggle' || action === 'stop' ? 'pp' : action;
    const now = Date.now();
    if (lastCmd.group === group && lastCmd.src !== src && now - lastCmd.at < 500) return false;
    Object.assign(lastCmd, { src, group, at: now });
    if (action === 'toggle') P.toggle();
    else if (action === 'play') P.play();
    else if (action === 'pause' || action === 'stop') P.pause();
    else if (action === 'next') P.next(false, 'next');
    else if (action === 'prev') P.prev();
    else return false;
    return true;
  };
  V.bus.on('native:media-key', ({ action } = {}) => P.command(action, 'key'));
  // Перехват медиаклавиш (main/mediakeys.js) — только если пользователь включил его в настройках.
  const MK = (V.mediaKeys = { status: null });
  const mkApply = () => V.api('mediaKeys', { global: V.settings.mediaKeys === true })
    .then((st) => { MK.status = st; V.bus.emit('media-keys', st); return st; })
    .catch(() => null);
  MK.set = (on) => { V.settings.mediaKeys = !!on; V.store.saveSettings(); return mkApply(); };
  V.bus.on('ready', () => { if (V.settings.mediaKeys === true) mkApply(); });
  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    const set = (a, fn) => { try { ms.setActionHandler(a, fn); } catch {} };
    set('play', () => P.command('play', 'system'));
    set('pause', () => P.command('pause', 'system'));
    set('stop', () => P.command('stop', 'system'));
    set('previoustrack', () => P.command('prev', 'system'));
    set('nexttrack', () => P.command('next', 'system'));
    set('seekto', (dt) => P.seek(dt.seekTime));
    set('seekbackward', () => P.seekBy(-10));
    set('seekforward', () => P.seekBy(10));
    // Состояние и позиция для системной панели: верная кнопка «пауза/слушать» и полоса времени.
    let posAt = 0;
    let posKey = '';
    const syncPos = (force) => {
      const d = P.duration();
      const t = P.time();
      const key = `${P.current ? P.current.id : ''}|${Math.round(d)}|${P.isPlaying()}`;
      if (!force && key === posKey && Date.now() - posAt < 5000) return;
      posKey = key;
      posAt = Date.now();
      try {
        if (d > 0 && Number.isFinite(d)) ms.setPositionState({ duration: d, playbackRate: 1, position: Math.max(0, Math.min(d, t || 0)) });
        else ms.setPositionState();
      } catch {}
    };
    let lastTime = 0;
    let lastTimeAt = 0;
    V.bus.on('player', () => {
      try { ms.playbackState = P.isPlaying() ? 'playing' : P.current ? 'paused' : 'none'; } catch {}
      syncPos(true);
    });
    V.bus.on('time', () => {
      const t = P.time();
      const now = Date.now();
      // Перемотка: позиция ушла от ожидаемой — сообщаем сразу.
      const jumped = lastTimeAt && Math.abs(t - (lastTime + (P.isPlaying() ? (now - lastTimeAt) / 1000 : 0))) > 2;
      lastTime = t;
      lastTimeAt = now;
      syncPos(jumped);
    });
  }

  // ---------- сохранение сеанса ----------
  function snapshot() {
    const n = Math.min(P.queue.length, 2000);
    return {
      queue: P.queue.slice(0, n).map(clean),
      order: P.order.filter((i) => i < n),
      pos: Math.min(P.pos, n - 1),
      manual: P.manual.slice(0, 300).map(clean),
      context: P.context,
      current: P.current ? clean(P.current) : null,
      time: P.time(),
      fromManual: P.fromManual,
    };
  }
  const persist = V.debounce(() => { V.settings.session = snapshot(); V.store.saveSettings(); }, 1200);
  P.persistNow = () => { V.settings.session = snapshot(); };
  P.restore = () => {
    P.shuffle = !!V.settings.shuffle;
    P.repeat = V.settings.repeat || 'off';
    applyVolume();
    const s = V.settings.session;
    if (!s || !s.current) return;
    P.queue = s.queue || [];
    P.order = Array.isArray(s.order) && s.order.length === P.queue.length ? s.order : P.queue.map((_, i) => i);
    P.pos = Number.isInteger(s.pos) ? s.pos : -1;
    P.manual = s.manual || [];
    P.context = s.context || null;
    P.current = V.lib.tracks[s.current.id] || s.current;
    P.playable = P.current.src === 'meta' ? V.store.matchOf(P.current) : P.current;
    P.resumeAt = s.time || 0;
    P.fromManual = !!s.fromManual;
    P.state = 'paused';
    mediaSession(P.current);
    emit();
  };
  P.applyVolume = applyVolume;

  // ---------- фоновый подбор источников для импортированных треков ----------
  const BG = (V.bgMatch = { queue: [], ids: new Set(), running: 0, done: 0, total: 0 });
  BG.add = (tracks) => {
    if (!V.settings.autoMatch) return;
    for (const t of tracks) {
      if (!t || t.src !== 'meta' || BG.ids.has(t.id)) continue;
      const lt = V.lib.tracks[t.id] || t;
      if (lt.match || lt.nomatch) continue;
      BG.ids.add(t.id);
      BG.queue.push(lt);
      BG.total++;
    }
    pump();
  };
  BG.pending = (tracks) => tracks.filter((t) => t && t.src === 'meta' && BG.ids.has(t.id) && !(V.lib.tracks[t.id] || t).match && !(V.lib.tracks[t.id] || t).nomatch).length;
  function pump() {
    while (BG.running < 3 && BG.queue.length) {
      const t = BG.queue.shift();
      BG.running++;
      V.api('match', { track: clean(t), sources: V.store.sources(), background: true })
        .then((r) => V.store.setMatch(t.id, r && r.track, r && r.score))
        .catch(() => {})
        .finally(() => {
          BG.running--;
          BG.done++;
          BG.ids.delete(t.id);
          if (!BG.queue.length && !BG.running) { BG.done = 0; BG.total = 0; }
          V.bus.emit('bgmatch');
          pump();
        });
    }
  }

  V.coverOf = (t) => {
    if (!t) return null;
    if (t.cover) return t.cover;
    const m = V.store.matchOf(t);
    return (m && m.cover) || null;
  };
})();
