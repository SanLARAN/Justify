'use strict';
// DJ-переходы между треками: плавный кроссфейд и «Авто-DJ» с эффектами (подъём, смешивание
// с подменой басов, эхо, фильтр, остановка пластинки, стык в долю). План перехода строится
// по анализу треков: тишина в начале/конце, темп и первая доля, энергия, затухание в конце.
(() => {
  const V = window.V;
  const { h, icon } = V;
  const ui = () => V.ui;
  const P = () => V.player;
  const A = () => V.analysis;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const DJ = (V.dj = {});

  DJ.DEFAULTS = { mode: 'auto', style: 'auto', dur: 6, curve: 'equal', trim: true, skipFade: true, album: true, beat: true };
  DJ.MODES = [
    { id: 'off', name: 'Выкл', desc: 'Треки идут друг за другом без наложения. Следующий трек всё равно готовится заранее и стартует без паузы.' },
    { id: 'fade', name: 'Плавные', desc: 'Классический кроссфейд: конец трека плавно перетекает в начало следующего.' },
    { id: 'auto', name: 'Авто-DJ', desc: 'Justify сводит треки как диджей: подбирает эффект, длительность и момент перехода под каждую пару.' },
  ];
  DJ.STYLES = [
    { id: 'auto', name: 'Авто', desc: 'Свой переход для каждой пары: по темпу, энергии и тому, как заканчивается трек' },
    { id: 'fade', name: 'Плавный', desc: 'Мягкий кроссфейд без эффектов' },
    { id: 'rise', name: 'Подъём', desc: 'Новый трек вырастает из верхов, старый уходит под фильтр' },
    { id: 'blend', name: 'Смешивание', desc: 'Треки звучат вместе, басы меняются местами в долю' },
    { id: 'echo', name: 'Эхо', desc: 'Старый трек растворяется в эхе в такт музыке' },
    { id: 'filter', name: 'Фильтр', desc: 'Старый трек тонет под фильтром, новый раскрывается снизу' },
    { id: 'vinyl', name: 'Стоп пластинки', desc: 'Пластинка замедляется до остановки — и сразу новый трек' },
    { id: 'cut', name: 'Стык', desc: 'Мгновенная склейка ровно в долю' },
    { id: 'stutter', name: 'Заикание', desc: 'Последняя доля повторяется всё чаще — 1/2, 1/4, 1/8 — и обрывается в новый трек' },
    { id: 'rewind', name: 'Перемотка назад', desc: 'Пластинку крутят обратно рукой — и сразу новый трек' },
    { id: 'radio', name: 'Радио', desc: 'Звук сужается до телефонного, а новый трек раскрывается из него' },
    { id: 'riser', name: 'Шум-подъём', desc: 'Нарастающий шум, как перед дропом, — и новый трек вступает на долю' },
  ];
  DJ.CURVES = [
    { id: 'equal', name: 'Ровная громкость' },
    { id: 'linear', name: 'Линейная' },
    { id: 'smooth', name: 'S-кривая' },
  ];
  const STYLE = new Map(DJ.STYLES.map((s) => [s.id, s]));
  DJ.styleName = (id) => (id === 'gapless' ? 'Без паузы' : id === 'off' ? 'Без перехода' : (STYLE.get(id) || STYLE.get('fade')).name);

  const S = () => {
    let d = V.settings.dj;
    if (!d || typeof d !== 'object') d = V.settings.dj = {};
    for (const k of Object.keys(DJ.DEFAULTS)) if (d[k] === undefined) d[k] = DJ.DEFAULTS[k];
    if (!DJ.MODES.some((m) => m.id === d.mode)) d.mode = 'auto';
    if (!STYLE.has(d.style)) d.style = 'auto';
    d.dur = clamp(Math.round(Number(d.dur) || 6), 1, 12);
    if (!DJ.CURVES.some((c) => c.id === d.curve)) d.curve = 'equal';
    return d;
  };
  DJ.state = S;
  const changed = () => { V.store.saveSettings(); V.bus.emit('dj-settings'); V.bus.emit('dj'); };
  DJ.set = (patch) => { Object.assign(S(), patch); S(); changed(); };

  // ---------- режим с учётом плейлиста ----------
  DJ.modeFor = (ctx) => {
    const m = S().mode;
    if (ctx && ctx.type === 'playlist') {
      const pl = V.store.playlist(ctx.id);
      if (pl && pl.mix === 'off') return 'off';
      if (pl && pl.mix === 'on' && m === 'off') return 'auto';
    }
    return m;
  };
  DJ.mode = () => DJ.modeFor(P() && P().context);
  DJ.needsGraph = () => S().mode !== 'off' || V.lib.playlists.some((p) => p.mix === 'on');
  DJ.skipFade = () => S().skipFade && DJ.mode() !== 'off';
  DJ.lead = () => 18;
  DJ.summary = () => {
    const s = S();
    if (s.mode === 'off') return 'Выключены';
    if (s.mode === 'fade') return `Плавные · ${s.dur} с`;
    return `Авто-DJ · ${s.style === 'auto' ? 'стиль под каждую пару' : DJ.styleName(s.style)} · до ${s.dur} с`;
  };

  // ---------- переходы для конкретных пар ----------
  const pairKey = (a, b) => `${a.id}>${b.id}`;
  const pairs = () => { if (!V.lib.mixPairs || typeof V.lib.mixPairs !== 'object') V.lib.mixPairs = {}; return V.lib.mixPairs; };
  // Память пары: строка — только стиль (старое), объект — {style?, dur?, curve?}.
  // Любое поле можно задать отдельно: пара может помнить «8 секунд и S-кривая» при авто-стиле.
  const normConf = (v) => {
    if (!v) return null;
    if (typeof v === 'string') return { style: v };
    if (typeof v === 'object') return v;
    return null;
  };
  DJ.pairConf = (a, b) => (a && b ? normConf(pairs()[pairKey(a, b)]) : null);
  DJ.pairStyle = (a, b) => { const c = DJ.pairConf(a, b); return c && c.style ? c.style : null; };
  DJ.setPairConf = (a, b, patch) => {
    const m = pairs();
    const k = pairKey(a, b);
    const cur = normConf(m[k]) || {};
    const next = { ...cur, ...patch };
    for (const key of Object.keys(next)) if (next[key] === null || next[key] === undefined) delete next[key];
    if (Object.keys(next).length) m[k] = next; else delete m[k];
    const keys = Object.keys(m);
    if (keys.length > 600) for (const x of keys.slice(0, keys.length - 600)) delete m[x];
    V.store.changed('mix', true);
    V.bus.emit('dj-settings'); V.bus.emit('dj');
  };
  DJ.setPairStyle = (a, b, style) => DJ.setPairConf(a, b, { style });

  // ---------- план перехода ----------
  const norm = (s) => V.norm(s).replace(/\s+/g, ' ').trim();
  const sameAlbum = (a, b) => !!(a.album && b.album && norm(a.album) === norm(b.album) && norm(a.artist) === norm(b.artist) &&
    (!a.trackNo || !b.trackNo || b.trackNo === a.trackNo + 1));
  const feat = (t) => (A() && t ? A().get(t) : null);
  const beatOf = (f) => (f && f.bpm > 40 && f.pu > 0.38 ? 60 / f.bpm : 0);
  const hash = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
  function effEnd(f, dur, trim) {
    if (trim && f && f.s1 > 10 && f.s1 < dur - 0.15) return Math.min(dur, f.s1 + 0.12);
    return dur;
  }
  DJ.trimStart = (t) => {
    if (!S().trim || DJ.mode() === 'off') return 0;
    const f = feat(t);
    return f && f.s0 > 0.08 && f.s0 < 15 ? Math.max(0, f.s0 - 0.03) : 0;
  };
  function tempoRatio(fa, fb) {
    if (!fa || !fb || !fa.bpm || !fb.bpm) return 0;
    let best = 0;
    for (const k of [1, 2, 0.5]) { const r = fa.bpm / (fb.bpm * k); if (!best || Math.abs(r - 1) < Math.abs(best - 1)) best = r; }
    return best;
  }
  // ---------- гармоничное сведение: круг Камелота ----------
  // Номер 1–12 и буква: B — мажор, A — минор (параллельный минор = номер его мажора на 3 полутона выше).
  const CAM_MAJ = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1];
  const camelot = (f) => (f && f.ks >= 0.55 && Number.isInteger(f.k) && f.k >= 0 && f.k < 12 ? { n: f.m ? CAM_MAJ[f.k] : CAM_MAJ[(f.k + 3) % 12], l: f.m ? 'B' : 'A' } : null);
  DJ.camelot = camelot;
  // ok: 2 — звучат вместе (та же тональность, параллельная, сосед по кругу), 1 — терпимо, 0 — фальшиво.
  function harmony(fa, fb) {
    const A = camelot(fa);
    const B = camelot(fb);
    if (!A || !B) return null;
    const d = Math.min((A.n - B.n + 12) % 12, (B.n - A.n + 12) % 12);
    const tag = `${A.n}${A.l} → ${B.n}${B.l}`;
    if (d === 0 || (d === 1 && A.l === B.l)) return { ok: 2, tag };
    if (d === 1 || (d === 2 && A.l === B.l)) return { ok: 1, tag };
    return { ok: 0, tag };
  }
  DJ.harmony = harmony;

  function pickAuto(a, b, fa, fb) {
    if (!fa || !fb) return { style: 'fade', why: 'плавный — треки ещё не проанализированы' };
    const eA = fa.e || 0.5;
    const eB = fb.e || 0.5;
    const r = tempoRatio(fa, fb);
    const tempoOk = r && Math.abs(r - 1) <= 0.06 && fa.pu > 0.46 && fb.pu > 0.46;
    const beat = !!(beatOf(fa) && beatOf(fb));
    const x = hash(pairKey(a, b)) % 100;
    if (fa.fo >= 5) return { style: 'fade', why: 'трек сам затухает — переход идёт по его затуханию' };
    const hm = harmony(fa, fb);
    if (hm && hm.ok === 2) {
      if (r && Math.abs(r - 1) <= 0.06 && fa.pu > 0.42 && fb.pu > 0.42) return { style: 'blend', long: true, why: `тональности сочетаются (${hm.tag}) — долгое смешивание в долю` };
      return { style: 'fade', long: true, why: `тональности сочетаются (${hm.tag}) — долгий плавный переход` };
    }
    if (hm && hm.ok === 0) {
      // Вместе звучат фальшиво — переход короткий, треки почти не играют одновременно.
      let opts = eA - eB > 0.2 ? ['echo', 'echo', 'rewind'] : eB - eA > 0.2 ? ['riser', 'stutter', 'cut'] : ['echo', 'cut', 'stutter', 'rewind'];
      if (!beat) opts = opts.filter((s) => s !== 'stutter');
      const style = opts[x % opts.length];
      return { style, short: true, why: `тональности не сочетаются (${hm.tag}) — короткий переход` };
    }
    if (tempoOk && eA > 0.42 && eB > 0.42) return { style: 'blend', why: `близкий темп (${Math.round(fa.bpm)} → ${Math.round(fb.bpm)} BPM) — смешиваем в долю` };
    if (eB - eA > 0.22) return x < 40 ? { style: 'rise', why: 'следующий трек энергичнее — поднимаем' } : x < 70 ? { style: 'filter', why: 'следующий трек энергичнее — раскрываем фильтром' } : { style: 'riser', why: 'следующий трек энергичнее — шум-подъём и дроп' };
    if (eA - eB > 0.28) return x < 45 ? { style: 'echo', why: 'энергия падает — уводим в эхо' } : x < 70 ? { style: 'radio', why: 'энергия падает — уходим в эфир' } : { style: 'fade', why: 'энергия падает — мягкий переход' };
    if (eA > 0.6 && eB > 0.6) {
      if (x < 25) return { style: 'filter', why: 'оба трека энергичные — фильтр' };
      if (x < 50) return { style: 'echo', why: 'оба трека энергичные — эхо в такт' };
      if (x < 70) return { style: 'rise', why: 'оба трека энергичные — подъём' };
      if (x < 85 && beat) return { style: 'stutter', why: 'оба трека энергичные — заикание в долю' };
      return { style: 'rewind', why: 'оба трека энергичные — перемотка назад' };
    }
    return x < 85 ? { style: 'fade', why: 'похожие по характеру треки — плавный переход' } : { style: 'radio', why: 'похожие по характеру треки — переход через эфир' };
  }
  function build(style, a, b, fa, fb, aDur, s, now, why) {
    const endA = effEnd(fa, aDur, s.trim);
    const bDur = (fb && fb.d) || b.duration || 200;
    let bStart = s.trim ? DJ.trimStart(b) : 0;
    const pA = beatOf(fa);
    let dur = s.dur;
    let bIn = 0;
    let aOut = 1;
    switch (style) {
      case 'rise': dur = Math.min(12, s.dur + 2); break;
      case 'blend': dur = s.long
        ? (pA ? clamp(Math.max(16, Math.round((s.dur * 2) / pA / 4) * 4) * pA, 8, 20) : clamp(s.dur * 2, 8, 16))
        : (pA ? clamp(Math.max(4, Math.round(s.dur / pA / 4)) * 4 * pA, 3, 14) : Math.max(5, s.dur)); break;
      case 'echo': dur = s.short ? clamp(s.dur, 3, 4.5) : clamp(s.dur, 4, 10); bIn = 0.4; aOut = 0.45; break;
      case 'filter': dur = Math.max(4, s.dur); bIn = 0.25; break;
      case 'vinyl': dur = 2.6; bIn = 0.55; aOut = 0.62; break;
      case 'cut': dur = 0.3; break;
      case 'gapless': dur = 0.04; break;
      // 1 доля записи + 2 доли по 1/2 + доля по 1/4 + доля по 1/8, новый трек — на следующую долю
      case 'stutter': dur = clamp((pA || 0.5) * 5, 1.6, 6); bIn = 1; break;
      // 1,8 с записи, 1,2 с вращения назад, новый трек — в конце вращения
      case 'rewind': dur = 3.2; bIn = 0.94; break;
      case 'radio': dur = clamp(s.dur + 2, 5, 12); bIn = 0.45; aOut = 0.62; break;
      case 'riser': dur = pA ? clamp(Math.round(8 / pA / 4) * 4 * pA, 4, 10) : clamp(s.dur + 2, 5, 10); bIn = 1; break;
      default: if (s.long) dur = clamp(s.dur * 1.6, 6, 14); break;
    }
    dur = Math.max(0.04, Math.min(dur, endA * 0.45, bDur * 0.45));
    let at = endA - dur * aOut;
    // Трек сам долго затухает — начинаем переход вместе с затуханием.
    if ((style === 'fade' || style === 'rise') && fa && fa.fo > dur && s.mode === 'auto') {
      const fo = Math.min(fa.fo, 14, endA * 0.45);
      if (fo > dur) { dur = fo; at = endA - fo; }
    }
    let rate = 1;
    const pB = beatOf(fb);
    const onBeat = ['stutter', 'riser', 'rewind'].includes(style);
    if (s.beat && pA && pB && (onBeat || ['blend', 'cut', 'echo', 'filter', 'rise'].includes(style))) {
      const r = tempoRatio(fa, fb);
      if (r && Math.abs(r - 1) <= 0.06 && style !== 'echo' && !onBeat) rate = r;
      // Начало перехода — на долю уходящего трека, вход нового — тоже на долю.
      if (fa.b0 >= 0) at = fa.b0 + Math.floor((at - fa.b0) / pA) * pA;
      if (bIn > 0 && !onBeat) bIn = clamp((Math.round((bIn * dur) / pA) * pA) / dur, 0, 0.9);
      if (fb.b0 >= 0 && fb.b0 < 30) bStart = s.trim ? fb.b0 : fb.b0 % pB;
    }
    at = Math.max(at, endA * 0.5);
    if (now !== undefined && now > at + 0.25) {
      // Подготовка опоздала (перемотка, медленная сеть) — сжимаем переход в оставшееся время.
      dur = Math.max(0.6, Math.min(dur, (endA - now) / aOut));
      at = now;
    }
    const echo = pA ? clamp(pA * 0.75, 0.15, 0.9) : 0.375;
    return { style, dur, at, bIn, aOut, bStart, rate, echo, endA, curve: s.curve, why: why || '' };
  }
  DJ.planFor = (a, b, aDur, ctx, now) => {
    if (!a || !b || !aDur) return null;
    const s = S();
    if (P() && P().repeat === 'one') return null;
    const pair = DJ.pairStyle(a, b);
    const confFull = DJ.pairConf(a, b);
    if (pair === 'off') return null;
    const mode = DJ.modeFor(ctx);
    if (mode === 'off' && !pair) return null;
    const fa = feat(a);
    const fb = feat(b);
    if (!pair && s.album && sameAlbum(a, b)) return build('gapless', a, b, fa, fb, aDur, s, now, 'треки одного альбома — без перехода, как задумал артист');
    const conf = DJ.pairConf(a, b);
    let style = pair || (mode === 'fade' ? 'fade' : s.style);
    let why = pair ? 'переход выбран для этой пары' : '';
    let flags = {};
    if (style === 'auto') { flags = pickAuto(a, b, fa, fb); ({ style, why } = flags); }
    const over = { ...s, mode, long: !!flags.long, short: !!flags.short };
    if (conf && conf.dur) { over.dur = conf.dur; if (!why) why = `длительность выбрана для этой пары`; }
    if (conf && conf.curve) { over.curve = conf.curve; if (!why) why = `кривая выбрана для этой пары`; }
    return build(style, a, b, fa, fb, aDur, over, now, why);
  };
  // «Свести сейчас»: переход начинается немедленно, в текущей позиции трека.
  DJ.planNow = (a, b, now, aDur) => {
    const s = S();
    const fa = feat(a);
    const fb = feat(b);
    let style = DJ.pairStyle(a, b) || (s.mode === 'fade' || s.mode === 'off' ? 'fade' : s.style);
    let why = 'свести сейчас';
    if (style === 'auto' || style === 'off' || style === 'gapless') ({ style } = pickAuto(a, b, fa, fb));
    const fakeDur = Math.max(now + 1, Math.min(aDur || now + 30, now + 30));
    const conf = DJ.pairConf(a, b);
    const over = { ...s, trim: false, mode: 'auto' };
    if (conf && conf.dur) over.dur = conf.dur;
    if (conf && conf.curve) over.curve = conf.curve;
    const p = build(style, a, b, fa, fb, fakeDur, over, undefined, why);
    const dur = Math.min(p.dur, Math.max(0.6, ((aDur || now + 30) - now) / p.aOut));
    return { ...p, dur, at: now, bStart: s.trim ? DJ.trimStart(b) : 0, rate: 1 };
  };
  DJ.plan = () => {
    const p = P();
    if (!p || !p.current) return null;
    const nxt = p.nextTrack();
    if (!nxt || p.isCurrent(nxt)) return null;
    return DJ.planFor(p.current, nxt, p.duration() || p.current.duration || 0, p.context);
  };

  // ---------- автоматизация эффектов во время перехода ----------
  const CURVE = {
    equal: (x) => Math.sin((clamp(x) * Math.PI) / 2),
    linear: (x) => clamp(x),
    smooth: (x) => { x = clamp(x); return x * x * (3 - 2 * x); },
  };
  const seg = (x, x0, x1) => (x1 <= x0 ? (x >= x1 ? 1 : 0) : clamp((x - x0) / (x1 - x0)));
  const logf = (f0, f1, x) => f0 * Math.pow(f1 / f0, clamp(x));
  DJ.apply = (m, p, FX) => {
    const { a, b, plan } = m;
    const cin = CURVE[(plan && plan.curve) || S().curve] || CURVE.equal;
    switch (plan.style) {
      case 'rise': {
        FX.gain(a, cin(1 - p));
        FX.gain(b, cin(seg(p, 0, 0.75)));
        FX.fx(a, { lp: logf(18000, 700, seg(p, 0.1, 1)) });
        const q = seg(p, 0, 0.95);
        FX.fx(b, { hp: q >= 1 ? 0 : logf(1400, 25, q) });
        break;
      }
      case 'blend': {
        FX.gain(a, p < 0.55 ? 1 : cin(1 - seg(p, 0.55, 1)));
        FX.gain(b, cin(seg(p, 0, 0.45)));
        const sw = CURVE.smooth(seg(p, 0.42, 0.58));
        FX.fx(a, { low: -26 * sw });
        FX.fx(b, { low: -26 * (1 - sw) });
        break;
      }
      case 'echo': {
        FX.echo({ delay: plan.echo, fb: p < 0.75 ? 0.55 : 0.55 * (1 - seg(p, 0.75, 1)) });
        FX.fx(a, { send: 0.9 * seg(p, 0.05, 0.3), lp: logf(18000, 2600, seg(p, 0.2, 0.5)) });
        FX.gain(a, p < 0.25 ? 1 : cin(1 - seg(p, 0.25, plan.aOut)));
        FX.gain(b, cin(seg(p, plan.bIn, Math.min(1, plan.bIn + 0.35))));
        break;
      }
      case 'filter': {
        FX.fx(a, { lp: logf(18000, 300, seg(p, 0, 0.8)) });
        FX.gain(a, p < 0.5 ? 1 : cin(1 - seg(p, 0.5, 1)));
        const q = seg(p, plan.bIn, 1);
        FX.fx(b, { hp: q >= 1 ? 0 : logf(900, 25, q) });
        FX.gain(b, cin(seg(p, plan.bIn, Math.min(1, plan.bIn + 0.4))));
        break;
      }
      case 'vinyl': {
        const q = seg(p, 0, plan.aOut);
        FX.rate(a, 1 - 0.88 * Math.pow(q, 1.6), false);
        FX.fx(a, { lp: logf(18000, 1500, q) });
        FX.gain(a, cin(1 - seg(p, plan.aOut * 0.7, plan.aOut)));
        FX.gain(b, cin(seg(p, plan.bIn, Math.min(1, plan.bIn + 0.1))));
        break;
      }
      case 'stutter': {
        // доля записывается, потом её начало крутится по кругу: 1/2 → 1/4 → 1/8 доли, и обрыв
        const bt = plan.dur / 5;
        if (p < 0.2) { FX.sampler(a, { rec: true }); FX.gain(a, 1); } else {
          FX.gain(a, 0);
          const len = p < 0.6 ? bt / 2 : p < 0.8 ? bt / 4 : bt / 8;
          FX.sampler(a, { loop: len, slice: bt, gain: p < 0.985 ? 1 : 0 });
          FX.fx(a, { hp: logf(20, 1200, seg(p, 0.55, 1)) });
        }
        FX.gain(b, p >= 1 ? 1 : 0);
        break;
      }
      case 'rewind': {
        // 1,8 с пишем, потом крутим записанное задом наперёд с разгоном — свист пластинки
        const rEnd = 0.5625;
        const sEnd = plan.bIn;
        if (p < rEnd) { FX.sampler(a, { rec: true }); FX.gain(a, 1); } else {
          FX.gain(a, 0);
          const q = seg(p, rEnd, sEnd);
          FX.sampler(a, { reverse: plan.dur * rEnd, r0: 0.6, r1: 2.8, dur: plan.dur * (sEnd - rEnd), gain: q < 0.7 ? 1 : cin(1 - seg(q, 0.7, 1)) });
          FX.fx(a, { lp: logf(18000, 3500, q), hp: logf(20, 220, q) });
        }
        FX.gain(b, p >= plan.bIn ? 1 : 0);
        break;
      }
      case 'radio': {
        // старый трек сужается до «телефона» с резонансом, на стыке — треск эфира,
        // новый входит таким же узким и раскрывается до полного звука
        const q = seg(p, 0, 0.5);
        FX.fx(a, { hp: logf(20, 750, q), lp: logf(18000, 2800, q), q: 0.71 + 3 * q });
        FX.gain(a, cin(1 - seg(p, 0.45, plan.aOut)));
        const o = seg(p, 0.55, 0.92);
        FX.fx(b, { hp: o >= 1 ? 0 : logf(750, 20, o), lp: o >= 1 ? 1e6 : logf(2800, 18000, o), q: 0.71 + 3 * (1 - o) });
        FX.gain(b, cin(seg(p, plan.bIn, plan.bIn + 0.12)));
        FX.noise({ hp: 1800, lp: 5200, gain: 0.05 * Math.max(0, 1 - Math.abs(p - 0.52) / 0.12) });
        break;
      }
      case 'riser': {
        // белый шум поднимается по фильтру и громкости, старый трек теряет низ — и на долю дроп
        const q = seg(p, 0, 0.97);
        if (p < 0.97) FX.noise({ hp: logf(250, 9000, q), lp: 16000, gain: 0.16 * Math.pow(q, 1.8) });
        else FX.noise({ gain: 0, tc: 0.008 });
        FX.fx(a, { hp: logf(20, 500, seg(p, 0.35, 0.97)), low: -14 * seg(p, 0.5, 0.97) });
        FX.gain(a, p < 0.97 ? 1 : 0);
        FX.gain(b, p >= 1 ? 1 : 0);
        break;
      }
      default: {
        FX.gain(a, cin(1 - p));
        FX.gain(b, cin(p));
      }
    }
  };
  // Кривые для превью: прогоняем ту же автоматизацию на «пустых» деках.
  DJ.sample = (style, n = 64) => {
    const plan = build(style === 'auto' ? 'fade' : style, { id: 'a' }, { id: 'b' }, null, null, 240, { ...S(), trim: false, beat: false, mode: 'auto' });
    const a = { v: {} };
    const b = { v: {} };
    const FX = {
      gain: (d, g) => { d.v.g = g; },
      fx: (d, o) => Object.assign(d.v, o),
      echo: (o) => { a.v.fb = o.fb; },
      rate: (d, r) => { d.v.rate = r; },
      sampler: (d, o) => { if (o.loop || o.reverse) { d.v.smp = o.gain ?? 1; d.v.smpFx = 1; } },
      noise: (o) => { if (o && o.gain !== undefined) a.v.noise = o.gain; },
    };
    const out = [];
    for (let i = 0; i <= n; i++) {
      const p = i / n;
      a.v.smpFx = 0;
      DJ.apply({ a, b, plan }, p, FX);
      const fxA = Math.max(a.v.lp ? Math.log(18000 / a.v.lp) / Math.log(18000 / 300) : 0, a.v.hp ? Math.log(Math.max(1, a.v.hp) / 20) / Math.log(1200 / 20) : 0, a.v.low ? -a.v.low / 26 : 0, a.v.send || 0, a.v.rate !== undefined ? 1 - a.v.rate : 0, a.v.smpFx || 0, (a.v.noise || 0) * 6) || 0;
      const fxB = Math.max(b.v.hp ? Math.log(b.v.hp / 25) / Math.log(1400 / 25) : 0, b.v.low ? -b.v.low / 26 : 0) || 0;
      out.push({ p, a: Math.max(a.v.g ?? 1, a.v.smp ?? 0), b: b.v.g ?? 0, fxA: clamp(fxA), fxB: clamp(fxB) });
    }
    return { plan, pts: out };
  };

  // ---------- интерфейс ----------
  const SVGNS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const el = document.createElementNS(SVGNS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); return el; };
  DJ.preview = (style, { w = 520, h: H = 120 } = {}) => {
    const { pts, plan } = DJ.sample(style);
    const root = svg('svg', { viewBox: `0 0 ${w} ${H}`, class: 'dj-prev', 'aria-hidden': 'true', preserveAspectRatio: 'none' });
    const x = (p) => 6 + p * (w - 12);
    const y = (g) => H - 14 - g * (H - 30);
    const line = (key) => pts.map((q, i) => `${i ? 'L' : 'M'}${x(q.p).toFixed(1)},${y(q[key]).toFixed(1)}`).join('');
    const area = (key) => `${line(key)}L${x(1)},${y(0)}L${x(0)},${y(0)}Z`;
    for (const g of [0, 0.5, 1]) root.append(svg('line', { x1: 6, x2: w - 6, y1: y(g), y2: y(g), class: 'dj-grid' }));
    root.append(svg('path', { d: area('a'), class: 'dj-a-fill' }), svg('path', { d: area('b'), class: 'dj-b-fill' }));
    // Насыщенность эффекта — полосы под кривыми.
    const fx = (key, cls, yy) => pts.forEach((q, i) => { if (i && q[key] > 0.02) root.append(svg('rect', { x: x(pts[i - 1].p), y: yy, width: Math.max(1, x(q.p) - x(pts[i - 1].p) + 0.5), height: 4, class: cls, opacity: (0.25 + 0.75 * q[key]).toFixed(2) })); });
    fx('fxA', 'dj-fx-a', H - 9);
    fx('fxB', 'dj-fx-b', H - 4);
    root.append(svg('path', { d: line('a'), class: 'dj-a' }), svg('path', { d: line('b'), class: 'dj-b' }));
    if (plan.bIn > 0) root.append(svg('line', { x1: x(plan.bIn), x2: x(plan.bIn), y1: 8, y2: H - 12, class: 'dj-mark' }));
    return root;
  };
  DJ.styleIcon = (id, size = 22) => {
    const el = svg('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'ic', 'aria-hidden': 'true' });
    const D = {
      auto: 'M7.5 5.6 10 7 8.6 4.5 10 2 7.5 3.4 5 2l1.4 2.5L5 7zm12 9.8L17 14l1.4 2.5L17 19l2.5-1.4L22 19l-1.4-2.5L22 14zM22 2l-2.5 1.4L17 2l1.4 2.5L17 7l2.5-1.4L22 7l-1.4-2.5zm-7.63 5.29a.996.996 0 0 0-1.41 0L1.29 18.96a.996.996 0 0 0 0 1.41l2.34 2.34c.39.39 1.02.39 1.41 0L16.7 11.05a.996.996 0 0 0 0-1.41l-2.33-2.35zm-1.03 5.49-2.12-2.12 2.44-2.44 2.12 2.12-2.44 2.44z',
      fade: 'M3 19 L21 5 L21 7.5 L5.6 19 Z M3 5 L3 7.5 L18.4 19 L21 19 Z',
      rise: 'M3 19h3v-3H3v3zm5 0h3v-7H8v7zm5 0h3V9h-3v10zm5 0h3V5h-3v14z',
      blend: 'M9 5a7 7 0 1 0 0 14A7 7 0 0 0 9 5zm6 0c-.7 0-1.37.1-2 .29a8.98 8.98 0 0 1 0 13.42c.63.19 1.3.29 2 .29a7 7 0 1 0 0-14z',
      echo: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
      filter: 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z',
      vinyl: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 14.5c-2.49 0-4.5-2.01-4.5-4.5S9.51 7.5 12 7.5s4.5 2.01 4.5 4.5-2.01 4.5-4.5 4.5zm0-5.5c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1z',
      cut: 'M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm0 12c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3z',
      stutter: 'M3 6h3v12H3zM8 6h2.5v12H8zM12.5 8h2v8h-2zM16.5 9h1.5v6h-1.5zM20 10h1v4h-1z',
      rewind: 'M11 18V6l-8.5 6 8.5 6zm.5-6 8.5 6V6l-8.5 6z',
      radio: 'M3.24 6.15C2.51 6.43 2 7.17 2 8v12a2 2 0 0 0 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2H8.3l8.26-3.34L15.88 1 3.24 6.15zM7 20c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm13-8h-2v-2h-2v2H4V8h16v4z',
      riser: 'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z',
    };
    el.append(svg('path', { d: D[id] || D.fade }));
    return el;
  };

  // Окно настроек переходов.
  DJ.open = () => {
    if (ui().topModal() && ui().topModal().el.classList.contains('dj-modal')) return;
    const offs = [];
    const md = ui().modal({ title: 'Переходы между треками', wide: true, label: 'Переходы между треками', onClose: () => offs.forEach((f) => f()) });
    md.el.classList.add('dj-modal');
    const render = () => {
      const s = S();
      const seg = h('div', { class: 'eq-seg dj-seg', role: 'radiogroup', 'aria-label': 'Режим переходов' },
        DJ.MODES.map((m) => h('button', { class: `seg-b ${s.mode === m.id ? 'on' : ''}`, role: 'radio', 'aria-checked': s.mode === m.id ? 'true' : 'false', onclick: () => { DJ.set({ mode: m.id }); render(); } }, m.name)));
      const mode = DJ.MODES.find((m) => m.id === s.mode);
      const styleId = s.mode === 'fade' ? 'fade' : s.style === 'auto' ? ((DJ.plan() || {}).style || 'blend') : s.style;
      const prevBox = h('div', { class: `dj-prev-box ${s.mode === 'off' ? 'off' : ''}` },
        DJ.preview(s.mode === 'off' ? 'cut' : styleId === 'gapless' ? 'cut' : styleId),
        h('div', { class: 'dj-legend' }, h('span', { class: 'la' }, 'Текущий трек'), h('span', { class: 'lb' }, 'Следующий трек'), h('span', { class: 'lf' }, 'Эффект')));
      const styles = s.mode === 'auto' ? h('div', { class: 'dj-styles', role: 'radiogroup', 'aria-label': 'Стиль перехода' },
        DJ.STYLES.map((st) => h('button', { class: `dj-style ${s.style === st.id ? 'on' : ''}`, role: 'radio', 'aria-checked': s.style === st.id ? 'true' : 'false', onclick: () => { DJ.set({ style: st.id }); render(); } },
          h('span', { class: 'ic-box' }, DJ.styleIcon(st.id)), h('span', { class: 'nm' }, st.name), h('span', { class: 'ds' }, st.desc)))) : null;
      const durVal = h('span', { class: 'set-val' }, `${s.dur} с`);
      const dur = ui().slider({ value: (s.dur - 1) / 11, step: 1 / 11, label: 'Длительность перехода', format: (x) => `${Math.round(1 + x * 11)} с`,
        onInput: (x) => { durVal.textContent = `${Math.round(1 + x * 11)} с`; },
        onCommit: (x) => { DJ.set({ dur: Math.round(1 + x * 11) }); render(); } });
      dur.el.classList.add('set-slider');
      const row = (t, d, ctl) => h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, t), d && h('div', { class: 'd' }, d)), h('div', { class: 'ctl' }, ctl));
      const sw = (k, label) => ui().switch(!!s[k], (on) => DJ.set({ [k]: on }), label);
      const curves = h('div', { class: 'eq-seg' }, DJ.CURVES.map((c) => h('button', { class: `seg-b ${s.curve === c.id ? 'on' : ''}`, onclick: () => { DJ.set({ curve: c.id }); render(); } }, c.name)));
      const p = P();
      const st = p.mixState();
      const nxt = p.nextTrack();
      const plan = DJ.plan();
      const live = h('div', { class: 'dj-live' },
        st ? h('span', { class: 'dj-now' }, h('i', { class: 'dj-pulse' }), `Сейчас: ${DJ.styleName(st.style)}`)
          : plan && nxt ? h('span', null, `Следующий переход: ${DJ.styleName(plan.style)} · ${String(Math.round(plan.dur * 10) / 10).replace('.', ',')} с${plan.why ? ` — ${plan.why}` : ''}`)
            : h('span', { class: 'muted' }, nxt ? 'Для следующего трека переход выключен' : 'В очереди нет следующего трека'),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn btn-white btn-sm', disabled: !nxt || !p.attached || !!st || p.state !== 'playing', onclick: () => { const r = p.mixNow(); if (r === 'prep') V.toast('Готовим следующий трек — переход начнётся через пару секунд'); setTimeout(render, 80); } }, DJ.styleIcon('blend', 16), 'Свести сейчас'));
      md.setBody(
        h('div', { class: 'dj-top' }, seg, h('p', { class: 'd' }, mode.desc)),
        prevBox,
        styles,
        s.mode !== 'off' && h('div', { class: 'dj-rows' },
          h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, s.mode === 'auto' ? 'Длительность переходов' : 'Длительность перехода'),
            h('div', { class: 'd' }, s.mode === 'auto' ? 'Базовая длина: «Смешивание» и «Шум-подъём» подстраиваются под такты, «Стоп пластинки», «Стык», «Заикание» и «Перемотка назад» всегда короткие.' : 'Сколько секунд треки звучат одновременно.')), h('div', { class: 'ctl' }, dur.el, durVal)),
          row('Форма громкости', 'Как меняется громкость: «Ровная» держит общий уровень без провала посередине.', curves),
          row('Убирать тишину', 'Пропускать тишину в начале и в конце треков — переход начнётся там, где кончается музыка.', sw('trim', 'Убирать тишину')),
          s.mode === 'auto' && row('Попадать в долю', 'Подстраивать темп следующего трека (до 6%) и начинать переход на сильную долю.', sw('beat', 'Попадать в долю')),
          row('Не сводить треки одного альбома', 'Альбомы, которые задуманы без пауз, звучат как у артиста.', sw('album', 'Не сводить треки одного альбома')),
          row('Плавно при переключении', 'Когда вы сами переключаете трек, предыдущий не обрывается, а быстро затихает.', sw('skipFade', 'Плавно при переключении'))),
        h('p', { class: 'hint' }, 'Темп, тишину и энергию Justify узнаёт из анализа треков — он идёт сам, пока трек играет или лежит в кэше. Для отдельного плейлиста сведение можно включить или выключить в его меню «…».'),
        live);
      if (!V.eq.ready && s.mode === 'auto') V.eq.ensure();
    };
    render();
    offs.push(V.bus.on('dj', () => { if (!md.closed) render(); }));
  };

  // Плашка перехода в очереди: какой переход будет к следующему треку (можно поменять для пары).
  DJ.chip = (a, b) => {
    if (!a || !b) return null;
    const st = P().mixState();
    const plan = DJ.planFor(a, b, P().duration() || a.duration || 0, P().context);
    const pair = DJ.pairStyle(a, b);
    const label = st && P().isCurrent(b) ? `Сводим: ${DJ.styleName(st.style)}` : plan ? `${DJ.styleName(plan.style)}${plan.style !== 'gapless' && plan.style !== 'cut' ? ` · ${String(Math.round(plan.dur)).replace('.', ',')} с` : ''}` : 'Без перехода';
    const btn = h('button', { class: `dj-chip ${plan ? 'on' : ''} ${confFull ? 'pinned' : ''}`, 'data-tip': plan && plan.why ? `Переход: ${plan.why}` : 'Переход к следующему треку',
      onclick: (e) => {
        e.stopPropagation();
        const conf = DJ.pairConf(a, b) || {};
        const cur = conf.style || '';
        ui().menuAt(btn, [
          { label: 'Переход к следующему треку', header: true },
          { label: 'Как в настройках', on: !cur && !conf.dur && !conf.curve, onClick: () => DJ.setPairConf(a, b, { style: null, dur: null, curve: null }) },
          { sep: true },
          ...DJ.STYLES.filter((x) => x.id !== 'auto').map((x) => ({ label: x.name, on: cur === x.id, onClick: () => { DJ.setPairConf(a, b, { style: x.id }); P().ensureGraph(); } })),
          { label: 'Без перехода', on: cur === 'off', onClick: () => DJ.setPairConf(a, b, { style: 'off' }) },
          { sep: true },
          { label: 'Длительность для этой пары', header: true },
          ...[3, 5, 8, 12].map((d) => ({ label: `${d} с`, on: conf.dur === d, onClick: () => DJ.setPairConf(a, b, { dur: conf.dur === d ? null : d }) })),
          { sep: true },
          { label: 'Кривая громкости для этой пары', header: true },
          ...DJ.CURVES.map((c) => ({ label: c.name, on: conf.curve === c.id, onClick: () => DJ.setPairConf(a, b, { curve: conf.curve === c.id ? null : c.id }) })),
          { sep: true },
          { label: 'Свести сейчас', icon: 'bolt', disabled: !P().attached || P().state !== 'playing' || !!st || !P().isCurrent(a), onClick: () => { const r = P().mixNow(); if (r === 'prep') V.toast('Готовим следующий трек — переход начнётся через пару секунд'); } },
          { label: 'Настройки переходов…', icon: 'settings', onClick: () => DJ.open() },
        ]);
      } }, DJ.styleIcon(plan ? plan.style : 'cut', 14), h('span', null, label));
    return h('div', { class: 'dj-chip-row' }, h('i', { class: 'ln' }), btn, h('i', { class: 'ln' }));
  };
})();
