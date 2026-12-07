'use strict';
// «Островок» — чёлка в стиле MacBook поверх всех окон (окно создаёт main/island.js).
// Чисто чёрная плашка вырастает из верхнего края экрана. Размер и форма анимируются
// пружинами: анимацию можно прервать в любой момент, и плашка плавно перетечёт в новую форму,
// сохранив скорость, — как Dynamic Island на iPhone.
(() => {
  const bridge = window.island || { on() {}, hover() {}, hidden() {}, action() {} };
  const notch = document.getElementById('notch');
  const layers = document.getElementById('layers');
  const root = document.documentElement;
  const mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

  let cfg = { duration: 4, pos: 'center', reduced: false };
  let st = { playing: false, hasNext: false, hasPrev: false, has: false, liked: false, pos: 0, dur: 0, at: 0 };
  let cur = null; // последнее событие от плеера
  let mode = 'hidden'; // hidden | compact | expanded | controls | closing
  let base = 'expanded'; // вид без наведения
  let hovered = false;
  let layer = null;
  let hideTimer = null;
  let leaveTimer = null;
  let hideAt = 0;
  let left = 0;

  const reduced = () => !!cfg.reduced || !!mq.matches;
  const SIZE = {
    hidden: { w: 190, h: 0 },
    compact: { w: 384, h: 42 },
    expanded: { w: 520, h: 106 },
    controls: { w: 560, h: 200 },
  };
  // Скругление низа и «ушки» растут вместе с высотой: маленькая чёлка — почти как на MacBook.
  const radiusOf = (h) => Math.min(h / 2, 9 + h * 0.125);
  const earOf = (h) => clamp(h * 0.16, 0, 14);
  const EDGE = 16; // отступ от края экрана для положения «слева» / «справа»

  // ---------- пружины ----------
  const spring = (x, k, c) => ({ x, v: 0, t: x, k, c });
  const W = spring(SIZE.hidden.w, 210, 21);
  const H = spring(0, 280, 25);
  const O = spring(0, 700, 52);
  const ALL = [W, H, O];
  const EPS = new Map([[W, 0.12], [H, 0.12], [O, 0.002]]);
  let raf = 0;
  let last = 0;
  function feel(kind) {
    // open — живая пружина с лёгким отскоком; close — без отскока; reduced — быстро и ровно.
    const P = reduced() ? { w: [900, 60], h: [900, 60] } : kind === 'close' ? { w: [300, 35], h: [380, 40] } : { w: [210, 21], h: [280, 25] };
    [W.k, W.c] = P.w;
    [H.k, H.c] = P.h;
  }
  function kick() { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } }
  function tick(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const n = Math.max(1, Math.ceil(dt * 240));
    const h = dt / n;
    let moving = false;
    for (const s of ALL) {
      for (let i = 0; i < n; i++) {
        const a = -s.k * (s.x - s.t) - s.c * s.v;
        s.v += a * h;
        s.x += s.v * h;
      }
      const e = EPS.get(s);
      if (Math.abs(s.x - s.t) < e && Math.abs(s.v) < e * 10) { s.x = s.t; s.v = 0; } else moving = true;
    }
    if (mode === 'closing' && O.t === 1 && H.x < 3) { O.t = 0; moving = true; }
    render();
    if (mode === 'closing' && O.t === 0 && O.x <= 0.01) { finishHide(); moving = false; }
    if (vizOn()) { stepViz(); moving = true; }
    raf = moving ? requestAnimationFrame(tick) : 0;
  }
  function leftFor(w) {
    const ww = window.innerWidth || 680;
    if (cfg.pos === 'left') return EDGE + 14;
    if (cfg.pos === 'right') return ww - EDGE - 14 - w;
    return (ww - w) / 2;
  }
  function render() {
    const w = Math.max(0, W.x);
    const h = Math.max(0, H.x);
    const s = notch.style;
    s.width = `${w.toFixed(2)}px`;
    s.height = `${h.toFixed(2)}px`;
    s.left = `${leftFor(w).toFixed(2)}px`;
    s.setProperty('--r', `${radiusOf(h).toFixed(2)}px`);
    s.setProperty('--e', `${earOf(h).toFixed(2)}px`);
    s.opacity = String(clamp(O.x));
  }
  function setSize(name) {
    const s = SIZE[name] || SIZE.expanded;
    W.t = s.w;
    H.t = s.h;
    kick();
  }
  // Лёгкий «вдох», когда меняется состояние, а плашка уже на экране.
  function bump(strength = 1) {
    if (reduced()) return;
    W.v += 150 * strength;
    H.v += 60 * strength;
    kick();
  }

  // ---------- разметка ----------
  const NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    note: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z',
    mic: 'M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z',
    search: 'M10 4a6 6 0 1 0 3.87 10.59l4.27 4.27 1.41-1.41-4.27-4.27A6 6 0 0 0 10 4zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
    skip: 'M5 5.6v12.8a.8.8 0 0 0 1.25.66l8.5-6.4a.8.8 0 0 0 0-1.32l-8.5-6.4A.8.8 0 0 0 5 5.6zM16.5 5h2.5v14h-2.5z',
    prev: 'M19 5.6v12.8a.8.8 0 0 1-1.25.66l-8.5-6.4a.8.8 0 0 1 0-1.32l8.5-6.4A.8.8 0 0 1 19 5.6zM5 5h2.5v14H5z',
    mix: 'M7.5 6.5a5.5 5.5 0 1 0 0 11c1.6 0 3-.68 4-1.77a5.5 5.5 0 1 0 0-7.46A5.47 5.47 0 0 0 7.5 6.5zm4 3.1a5.47 5.47 0 0 1 0 4.8 3.5 3.5 0 1 1 0-4.8zm1.5-1.4a3.5 3.5 0 1 1 0 7.6 5.47 5.47 0 0 0 0-7.6z',
    wave: 'M2 12c2.5 0 2.5-5 5-5s2.5 10 5 10 2.5-10 5-10 2.5 5 5 5',
    heart: 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z',
    heartO: 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2zm0-2.4c2.3-1.5 6.2-4.5 7.4-7.5.8-2.1-.5-4.1-2.4-4.1-1.3 0-2.4.8-3.4 2.2L12 10.9l-1.6-2.2C9.4 7.3 8.3 6.5 7 6.5c-1.9 0-3.2 2-2.4 4.1 1.2 3 5.1 6 7.4 7.5z',
    open: 'M5 5h6v2H7v4H5V5zm8 0h6v6h-2V7h-4V5zM5 13h2v4h4v2H5v-6zm12 0h2v6h-6v-2h4v-4z',
  };
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function icon(name, cls) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    if (cls) s.setAttribute('class', cls);
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICONS[name] || ICONS.note);
    if (name === 'wave') { p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2.2'); p.setAttribute('stroke-linecap', 'round'); } else p.setAttribute('fill', 'currentColor');
    s.appendChild(p);
    return s;
  }
  function ppIcon() {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'pp');
    for (const c of ['a', 'b']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', c); s.appendChild(p); }
    return s;
  }
  function pauseGlyph() {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'pz');
    for (const x of [6.5, 13.5]) {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', String(x)); r.setAttribute('y', '5'); r.setAttribute('width', '4'); r.setAttribute('height', '14'); r.setAttribute('rx', '1.3');
      r.setAttribute('fill', 'currentColor');
      s.appendChild(r);
    }
    return s;
  }
  function cover(t) {
    const box = el('div', 'cov');
    box.appendChild(icon('note'));
    if (t && t.cover) {
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.onload = () => img.classList.add('ok');
      img.onerror = () => img.remove();
      img.src = t.cover;
      box.appendChild(img);
    }
    return box;
  }
  function side() {
    const s = el('div', 'side');
    const v = el('div', 'viz auto');
    for (let i = 0; i < 5; i++) v.appendChild(el('i'));
    s.append(v, pauseGlyph());
    return s;
  }
  function labelEl(l) {
    const d = el('div', 'label');
    if (l.icon) d.appendChild(icon(l.icon));
    const sp = el('span');
    sp.append(document.createTextNode(l.text || ''));
    if (l.strong) sp.appendChild(el('b', '', l.strong));
    d.appendChild(sp);
    return d;
  }
  const trackOf = () => (cur && cur.track) || {};
  function titleEl(t) {
    const d = el('div', 'title');
    d.appendChild(el('span', '', t.title || 'Без названия'));
    return d;
  }
  function expandedLayer() {
    const t = trackOf();
    const L = el('div', 'lay-exp');
    const meta = el('div', 'meta');
    if (cur && cur.label) meta.appendChild(labelEl(cur.label));
    meta.append(titleEl(t), el('div', 'artist', t.artist || ''));
    L.append(cover(t), meta, side());
    return L;
  }
  function compactLayer() {
    const t = trackOf();
    const L = el('div', 'lay-cmp');
    const ct = el('div', 'ct');
    ct.append(el('span', 'st', st.playing ? 'Играет' : 'Пауза'), el('span', 'tt', [t.title, t.artist].filter(Boolean).join(' — ')));
    L.append(cover(t), ct, side());
    return L;
  }
  function button(cls, kind, label, action) {
    const b = el('button', `btn ${cls}`);
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.dataset.act = action;
    if (kind === 'pp') b.appendChild(ppIcon()); else b.appendChild(icon(kind));
    return b;
  }
  function controlsLayer() {
    const t = trackOf();
    const L = el('div', 'lay-ctl');
    const row = el('div', 'row');
    const meta = el('div', 'meta');
    meta.append(titleEl(t), el('div', 'artist', t.artist || ''));
    row.append(cover(t), meta, side());
    const bar = el('div', 'bar');
    const trk = el('div', 'trk');
    const rail = el('b');
    rail.appendChild(el('i'));
    trk.appendChild(rail);
    bar.append(el('span', 't0', '0:00'), trk, el('span', 't1', ''));
    const btns = el('div', 'btns');
    btns.append(
      button('sm like', st.liked ? 'heart' : 'heartO', 'Нравится', 'like'),
      button('', 'prev', 'Предыдущий трек', 'prev'),
      button('big', 'pp', 'Пауза / слушать', 'toggle'),
      button('', 'skip', 'Следующий трек', 'next'),
      button('sm', 'open', 'Открыть Justify', 'open'));
    L.append(row, bar, btns);
    return L;
  }
  function sizeLayer(L, name) {
    const s = SIZE[name] || SIZE.expanded;
    L.style.width = `${s.w}px`;
    L.style.height = `${s.h}px`;
    if (cfg.pos === 'left') L.style.left = '0';
    else if (cfg.pos === 'right') L.style.right = '0';
    else { L.style.left = '50%'; L.style.marginLeft = `${-s.w / 2}px`; }
  }
  function build(name, late) {
    const L = name === 'compact' ? compactLayer() : name === 'controls' ? controlsLayer() : expandedLayer();
    L.classList.add('lay', 'pre');
    L.dataset.view = name;
    L.dataset.key = keyOf(cur);
    sizeLayer(L, name);
    // Из скрытого состояния содержимое проявляется чуть позже формы — как на iPhone.
    if (!reduced()) L.style.transitionDelay = late ? '.1s, .1s, .06s' : '.05s, .05s, 0s';
    if (layer) {
      const old = layer;
      old.classList.add('out');
      setTimeout(() => old.remove(), 300);
    }
    layers.appendChild(L);
    layer = L;
    mode = name;
    syncState();
    void L.offsetWidth;
    requestAnimationFrame(() => {
      L.classList.remove('pre');
      marquee(L);
      if (name === 'controls') progress();
    });
    kick();
  }
  function marquee(L) {
    const tt = L.querySelector('.title');
    if (!tt || reduced()) return;
    const sp = tt.firstChild;
    const d = sp.scrollWidth - tt.clientWidth;
    if (d > 3) {
      tt.style.setProperty('--mx', `${-(d + 20)}px`);
      tt.style.setProperty('--md', `${(5 + d / 22).toFixed(1)}s`);
      tt.classList.add('marq');
    }
  }
  const keyOf = (p) => (p && p.track ? `${p.track.title}|${p.track.artist}` : '');

  // ---------- состояние ----------
  function syncState() {
    if (!layer) return;
    layer.classList.toggle('playing', !!st.playing);
    const s = layer.querySelector('.st');
    if (s) s.textContent = st.playing ? 'Играет' : 'Пауза';
    for (const b of layer.querySelectorAll('.btn')) {
      const a = b.dataset.act;
      if (a === 'open') continue;
      b.disabled = a === 'next' ? !st.hasNext : !st.has;
      if (a === 'toggle') { b.title = st.playing ? 'Пауза' : 'Слушать'; b.setAttribute('aria-label', b.title); }
      if (a === 'like') {
        const on = !!st.liked;
        if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); b.replaceChildren(icon(on ? 'heart' : 'heartO')); }
        b.title = on ? 'Убрать из любимых' : 'Нравится';
        b.setAttribute('aria-label', b.title);
      }
    }
    kick();
  }
  const fmt = (s) => {
    s = Math.max(0, Math.floor(s || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const posNow = () => Math.min(st.dur || Infinity, (st.pos || 0) + (st.playing && st.at ? (Date.now() - st.at) / 1000 : 0));
  let progRaf = 0;
  let drag = null;
  function progress() {
    cancelAnimationFrame(progRaf);
    const step = () => {
      if (mode !== 'controls' || !layer) { progRaf = 0; return; }
      const dur = st.dur || 0;
      const pos = drag ? drag.frac * dur : posNow();
      const i = layer.querySelector('.trk i');
      if (i) i.style.transform = `scaleX(${dur ? clamp(pos / dur) : 0})`;
      const t0 = layer.querySelector('.t0');
      const t1 = layer.querySelector('.t1');
      if (t0) t0.textContent = fmt(pos);
      if (t1) t1.textContent = dur ? `-${fmt(dur - pos)}` : '';
      progRaf = requestAnimationFrame(step);
    };
    step();
  }
  function setAccent(c) { if (c) root.style.setProperty('--ac', c); }
  function applyCfg(c) {
    if (!c) return;
    for (const k of ['duration', 'pos', 'reduced']) if (c[k] !== undefined) cfg[k] = c[k];
    root.classList.toggle('reduced', reduced());
    if (mode !== 'closing') feel('open');
    render();
  }

  // ---------- живой эквалайзер ----------
  const LV = { cur: [0, 0, 0, 0, 0], tgt: [0, 0, 0, 0, 0], at: 0 };
  const vizOn = () => mode !== 'hidden' && !!layer && st.playing && Date.now() - LV.at < 400 && !reduced();
  function stepViz() {
    const bars = layer ? layer.querySelectorAll('.viz i') : [];
    const box = layer && layer.querySelector('.viz');
    if (box && box.classList.contains('auto')) box.classList.remove('auto');
    for (let i = 0; i < LV.cur.length; i++) {
      const t = LV.tgt[i] || 0;
      // Вверх — быстро, вниз — плавно: так столбики «дышат», а не дёргаются.
      LV.cur[i] += (t - LV.cur[i]) * (t > LV.cur[i] ? 0.5 : 0.16);
      if (bars[i]) bars[i].style.transform = `scaleY(${(0.16 + 0.84 * clamp(LV.cur[i])).toFixed(3)})`;
    }
  }
  function levelsIn(v) {
    if (!Array.isArray(v)) return;
    for (let i = 0; i < LV.tgt.length; i++) LV.tgt[i] = clamp(Number(v[i]) || 0);
    LV.at = Date.now();
    kick();
    clearTimeout(levelsIn.t);
    // Уровни перестали приходить — возвращаем мягкую анимацию.
    levelsIn.t = setTimeout(() => {
      const box = layer && layer.querySelector('.viz');
      if (box) { box.classList.add('auto'); for (const b of box.children) b.style.transform = ''; }
    }, 450);
  }

  // ---------- показ и скрытие ----------
  function arm(ms) {
    clearTimeout(hideTimer);
    hideAt = Date.now() + ms;
    left = ms;
    if (!hovered) hideTimer = setTimeout(close, ms);
  }
  function pauseTimer() { clearTimeout(hideTimer); left = Math.max(0, hideAt - Date.now()); }
  function resumeTimer(min) { arm(Math.max(min, left)); }

  function open(name) {
    if (mode === 'hidden' || mode === 'closing') {
      if (O.x < 0.05) { W.x = SIZE.hidden.w; H.x = 0; W.v = H.v = 0; O.x = 0; O.v = 0; }
    }
    feel('open');
    notch.classList.add('open');
    O.t = 1;
    setSize(name);
  }
  function show(p) {
    if (!p) return;
    applyCfg(p);
    if (p.playing !== undefined) st.playing = !!p.playing;
    if (p.state) Object.assign(st, p.state);
    setAccent(p.track && p.track.color);
    const compact = p.kind === 'play' || p.kind === 'pause';
    const same = !!cur && keyOf(cur) === keyOf(p);
    const visible = mode !== 'hidden' && mode !== 'closing';
    const dur = Math.max(2, Number(cfg.duration) || 4) * 1000;
    // Пауза/продолжение, пока на экране большая плашка этого же трека: просто меняем значок.
    if (compact && visible && same && (mode === 'expanded' || mode === 'controls')) {
      syncState();
      bump(0.6);
      arm(Math.max(dur * 0.75, hideAt - Date.now()));
      return;
    }
    const fromHidden = !visible;
    cur = p;
    base = compact ? 'compact' : 'expanded';
    const target = hovered ? 'controls' : base;
    const keep = visible && mode === target && compact && same;
    if (keep) { syncState(); bump(); } else build(target, fromHidden);
    if (!fromHidden && !keep) bump(0.5);
    open(target);
    arm(compact ? Math.max(2000, dur * 0.75) : dur);
  }
  function close() {
    if (mode === 'hidden' || mode === 'closing' || hovered) return;
    clearTimeout(hideTimer);
    mode = 'closing';
    if (layer) layer.classList.add('out');
    const r = reduced();
    setTimeout(() => {
      if (mode !== 'closing') return;
      feel('close');
      W.t = SIZE.hidden.w;
      H.t = 0;
      if (r) O.t = 0;
      kick();
    }, r ? 0 : 90);
  }
  function finishHide() {
    mode = 'hidden';
    layers.textContent = '';
    layer = null;
    notch.classList.remove('open', 'hover');
    cancelAnimationFrame(progRaf);
    bridge.hidden();
  }

  // ---------- наведение и клики ----------
  function setHover(on) {
    clearTimeout(leaveTimer);
    if (on === hovered) return;
    hovered = on;
    bridge.hover(on);
    notch.classList.toggle('hover', on);
    if (on) {
      pauseTimer();
      build('controls');
      setSize('controls');
      feel('open');
    } else {
      if (mode === 'hidden' || mode === 'closing') return;
      drag = null;
      build(base);
      setSize(base);
      resumeTimer(1800);
    }
  }
  function inside(e, pad) {
    const r = notch.getBoundingClientRect();
    const ear = earOf(H.x);
    return e.clientX >= r.left - ear - pad && e.clientX <= r.right + ear + pad && e.clientY >= 0 && e.clientY <= r.bottom + pad;
  }
  document.addEventListener('mousemove', (e) => {
    if (mode === 'hidden' || mode === 'closing') { if (hovered) setHover(false); return; }
    if (drag) return;
    const isIn = inside(e, hovered ? 8 : 0);
    if (isIn && !hovered) setHover(true);
    else if (!isIn && hovered && !leaveTimer) leaveTimer = setTimeout(() => { leaveTimer = null; setHover(false); }, 160);
    else if (isIn) { clearTimeout(leaveTimer); leaveTimer = null; }
  });
  document.addEventListener('mouseleave', () => { if (hovered && !drag) setHover(false); });
  // Клик мимо плашки, пока окно ловит мышь, — сразу отпускаем мышь.
  document.addEventListener('mousedown', (e) => { if (hovered && !inside(e, 8)) setHover(false); }, true);

  // Перемотка по полосе прогресса.
  notch.addEventListener('pointerdown', (e) => {
    const trk = e.target.closest('.trk');
    if (!trk || !st.dur) return;
    e.preventDefault();
    const r = trk.getBoundingClientRect();
    const at = (x) => clamp((x - r.left) / Math.max(1, r.width));
    drag = { frac: at(e.clientX), id: e.pointerId };
    trk.classList.add('drag');
    try { trk.setPointerCapture(e.pointerId); } catch {}
    const move = (ev) => { if (drag) drag.frac = at(ev.clientX); };
    const up = (ev) => {
      trk.removeEventListener('pointermove', move);
      trk.removeEventListener('pointerup', up);
      trk.removeEventListener('pointercancel', up);
      trk.classList.remove('drag');
      if (!drag) return;
      const f = ev.type === 'pointercancel' ? null : at(ev.clientX);
      drag = null;
      if (f === null) return;
      st.pos = f * st.dur;
      st.at = Date.now();
      bridge.action('seek', f);
    };
    trk.addEventListener('pointermove', move);
    trk.addEventListener('pointerup', up);
    trk.addEventListener('pointercancel', up);
  });
  notch.addEventListener('click', (e) => {
    if (mode === 'hidden' || mode === 'closing') return;
    if (e.target.closest('.bar')) return;
    const b = e.target.closest('.btn');
    if (b) {
      const a = b.dataset.act;
      if (a === 'toggle') {
        st.pos = posNow();
        st.at = Date.now();
        st.playing = !st.playing;
        syncState();
      } else if (a === 'like') {
        st.liked = !st.liked;
        syncState();
      }
      bridge.action(a);
      return;
    }
    bridge.action('open');
  });

  // ---------- сообщения основного процесса ----------
  bridge.on((name, data) => {
    if (name === 'show') show(data);
    else if (name === 'hide') { hovered = false; drag = null; notch.classList.remove('hover'); bridge.hover(false); close(); }
    else if (name === 'config') { applyCfg(data); if (data && data.on === false) { hovered = false; close(); } }
    else if (name === 'levels') levelsIn(data);
    else if (name === 'state') {
      Object.assign(st, data || {});
      syncState();
      if (data && data.color) setAccent(data.color);
    }
  });
  applyCfg(cfg);
  render();
  window.__island = { show, close, setHover, levels: levelsIn, state: () => ({ mode, base, hovered, st, cfg, W: W.x, H: H.x, O: O.x }) };
})();
