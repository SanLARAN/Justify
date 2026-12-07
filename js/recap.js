'use strict';
// Итоги месяца и года: локальная статистика прослушиваний (stats.json) — минуты, топ треков и исполнителей,
// активные дни, время суток. Экран «Итоги», история-сторис и картинка «Поделиться».
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const P = () => V.player;
  const R = (V.recap = {});

  const MONTH = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const MONTH_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const MONTH_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const pad = (n) => String(n).padStart(2, '0');
  const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const prevMonthKey = (k) => { const [y, m] = k.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`; };
  const isYear = (p) => /^\d{4}$/.test(p);
  const isMonth = (p) => /^\d{4}-\d{2}$/.test(p);
  const MAX_TRACKS = 1500;

  let st = null;
  const fresh = () => ({ v: 1, months: {}, meta: {}, seen: {}, est: {}, seeded: false, flush: null, friends: {}, quiz: { results: [] } });
  const save = V.debounce(() => V.api('saveStats', st).catch((e) => console.error(e)), 1500);
  R.data = () => st;
  R.save = save;

  // Основной исполнитель трека: «A feat. B», «A, B», «A & B» → «A».
  const mainArtist = (t) => String((t && (t.artist || t.uploader)) || '').split(/\s*(?:,|;|&|\/|\bfeat\.?|\bft\.?|\bx\b|\bпри уч\.)\s*/i)[0].trim();
  const artistKey = (name) => V.norm(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  function month(key) {
    let m = st.months[key];
    if (!m) m = st.months[key] = { s: 0, n: 0, sk: 0, t: {}, a: {}, d: {}, hr: new Array(24).fill(0), src: {} };
    return m;
  }

  function log(track, { sec = 0, counted = false, skip = false, at = Date.now() } = {}) {
    if (!st || !track || !track.id) return;
    const d = new Date(at);
    const m = month(monthKey(d));
    sec = Math.max(0, Math.min(sec, 4 * 3600));
    m.s += sec;
    m.d[d.getDate()] = (m.d[d.getDate()] || 0) + sec;
    m.hr[d.getHours()] += sec;
    const tr = m.t[track.id] || (m.t[track.id] = [0, 0]);
    tr[1] += sec;
    const name = mainArtist(track);
    const k = artistKey(name);
    const ar = k ? (m.a[k] || (m.a[k] = [0, 0, name])) : null;
    if (ar) ar[1] += sec;
    if (counted) {
      m.n++;
      tr[0]++;
      if (ar) ar[0]++;
      const src = (track.match && track.match.src) || track.src || 'other';
      m.src[src] = (m.src[src] || 0) + 1;
      V.bus.emit('play-counted', track);
    }
    if (skip) m.sk++;
    st.meta[track.id] = V.store.clean(track);
    trim(m);
    save();
  }

  // Ограничиваем размер месяца: оставляем самые слушаемые треки.
  function trim(m) {
    const ids = Object.keys(m.t);
    if (ids.length <= MAX_TRACKS) return;
    ids.sort((a, b) => (m.t[a][0] - m.t[b][0]) || (m.t[a][1] - m.t[b][1]));
    for (const id of ids.slice(0, ids.length - MAX_TRACKS)) delete m.t[id];
  }

  function gcMeta() {
    const used = new Set();
    for (const m of Object.values(st.months)) for (const id of Object.keys(m.t)) used.add(id);
    for (const id of Object.keys(st.meta)) if (!used.has(id)) delete st.meta[id];
  }

  // Первый запуск новой версии: оцениваем прошлые месяцы по истории прослушиваний.
  function seed() {
    for (const x of [...V.lib.history].reverse()) {
      const t = V.lib.tracks[x.id];
      if (!t || !x.at) continue;
      log(t, { sec: t.duration > 0 ? t.duration : 180, counted: true, at: x.at });
      st.est[monthKey(new Date(x.at))] = 1;
    }
    st.seeded = true;
    save();
  }

  const isCounted = (played, duration, cause) => cause === 'auto' || played >= 30 || (duration > 0 && played >= duration * 0.5);

  R.init = (data) => {
    st = Object.assign(fresh(), data && typeof data === 'object' ? data : {});
    if (!st.quiz || !Array.isArray(st.quiz.results)) st.quiz = { results: [] };
    if (!st.seeded) seed();
    gcMeta();
  };

  V.bus.on('track-end', ({ track, played = 0, duration = 0, cause } = {}) => {
    if (!st || !track) return;
    let base = 0, wasCounted = false;
    if (st.flush && st.flush.id === track.id) { base = st.flush.pos || 0; wasCounted = !!st.flush.counted; }
    st.flush = null;
    const sec = Math.max(0, played - base);
    const counted = !wasCounted && isCounted(played, duration, cause);
    const skip = cause === 'next' && played < 30;
    if (sec < 1 && !counted && !skip) return;
    log(track, { sec: duration > 0 ? Math.min(sec, duration) : sec, counted, skip });
  });

  // Закрытие программы: учитываем недослушанный трек; при продолжении после запуска не считаем его дважды.
  window.addEventListener('beforeunload', () => {
    if (!st) return;
    try {
      const t = P() && P().current;
      const pos = t ? P().time() : 0;
      if (t && pos >= 1) {
        let base = 0, wasCounted = false;
        if (st.flush && st.flush.id === t.id) { base = st.flush.pos || 0; wasCounted = !!st.flush.counted; }
        const counted = wasCounted || isCounted(pos, t.duration || 0, '');
        if (pos > base) {
          const now = Date.now();
          const sec = pos - base;
          log(t, { sec, counted: counted && !wasCounted, at: now });
        }
        st.flush = { id: t.id, pos, counted };
      }
      save.cancel();
      window.native.saveSync('stats', st);
    } catch (e) { console.error(e); }
  });

  // ---------- подсчёт ----------
  const periodMonths = (p) => isYear(p) ? Object.keys(st.months).filter((k) => k.startsWith(`${p}-`)).sort() : st.months[p] ? [p] : [];
  const prevPeriod = (p) => isYear(p) ? String(+p - 1) : prevMonthKey(p);
  const periodRange = (p) => {
    if (isYear(p)) return [new Date(+p, 0, 1).getTime(), new Date(+p + 1, 0, 1).getTime()];
    const [y, m] = p.split('-').map(Number);
    return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()];
  };

  R.agg = (p) => {
    const keys = periodMonths(p);
    const out = { p, s: 0, n: 0, sk: 0, hr: new Array(24).fill(0), days: {}, byMonth: {}, src: {}, est: keys.some((k) => st.est[k]) };
    const tr = {}, ar = {};
    for (const k of keys) {
      const m = st.months[k];
      out.s += m.s; out.n += m.n; out.sk += m.sk || 0;
      out.byMonth[k] = m.s;
      m.hr.forEach((v, i) => { out.hr[i] += v; });
      for (const [d, v] of Object.entries(m.d)) out.days[`${k}-${pad(d)}`] = v;
      for (const [id, [n, s]] of Object.entries(m.t)) { const x = tr[id] || (tr[id] = { id, n: 0, s: 0 }); x.n += n; x.s += s; }
      for (const [key, [n, s, name]] of Object.entries(m.a)) { const x = ar[key] || (ar[key] = { key, name, n: 0, s: 0 }); x.n += n; x.s += s; }
      for (const [src, n] of Object.entries(m.src || {})) out.src[src] = (out.src[src] || 0) + n;
    }
    out.tracks = Object.values(tr).filter((x) => st.meta[x.id] && (x.n || x.s >= 30)).map((x) => ({ ...x, t: st.meta[x.id] })).sort((a, b) => (b.n - a.n) || (b.s - a.s));
    out.artists = Object.values(ar).filter((x) => x.n || x.s >= 30).sort((a, b) => (b.n - a.n) || (b.s - a.s));
    out.active = Object.values(out.days).filter((v) => v >= 30).length;
    out.streak = streak(Object.keys(out.days).filter((d) => out.days[d] >= 30));
    const topDay = Object.entries(out.days).sort((a, b) => b[1] - a[1])[0];
    out.topDay = topDay ? { date: topDay[0], s: topDay[1] } : null;
    // Новые исполнители — не встречались до начала периода.
    const before = new Set();
    const first = keys[0];
    if (first) for (const [k, m] of Object.entries(st.months)) if (k < first) for (const key of Object.keys(m.a)) before.add(key);
    out.newArtists = out.artists.filter((a) => !before.has(a.key)).length;
    const [from, to] = periodRange(p);
    out.liked = V.lib.liked.filter((x) => x.at >= from && x.at < to).length;
    const prevKeys = periodMonths(prevPeriod(p));
    out.prevS = prevKeys.reduce((a, k) => a + st.months[k].s, 0);
    out.persona = persona(out);
    return out;
  };

  function streak(days) {
    const ts = [...new Set(days)].map((d) => { const [y, m, dd] = d.split('-').map(Number); return Math.round(new Date(y, m - 1, dd).getTime() / 864e5); }).sort((a, b) => a - b);
    let best = 0, cur = 0, prev = null;
    for (const t of ts) { cur = prev !== null && t - prev === 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = t; }
    return best;
  }

  const PERSONAS = {
    morning: { title: 'Ранняя пташка', text: 'Музыка встречает вас с утра — лучший будильник и кофе в одном флаконе.', ic: 'sun', c: '#f59b23' },
    day: { title: 'Дневной слушатель', text: 'Чаще всего музыка играет днём: учёба, работа и дорога под любимые треки.', ic: 'bolt', c: '#1e90d7' },
    evening: { title: 'Вечерний меломан', text: 'Главные прослушивания — вечером, когда можно выдохнуть и включить погромче.', ic: 'mood', c: '#9b3fd1' },
    night: { title: 'Ночная сова', text: 'Пока все спят, у вас играет музыка. Ночные плейлисты — ваша стихия.', ic: 'sparkle', c: '#3949ab' },
  };
  const PART = { morning: 'утром', day: 'днём', evening: 'вечером', night: 'ночью' };
  const partOf = (hr) => hr >= 5 && hr < 11 ? 'morning' : hr >= 11 && hr < 17 ? 'day' : hr >= 17 && hr < 23 ? 'evening' : 'night';
  function persona(a) {
    const parts = { morning: 0, day: 0, evening: 0, night: 0 };
    a.hr.forEach((v, i) => { parts[partOf(i)] += v; });
    const part = Object.entries(parts).sort((x, y) => y[1] - x[1])[0][0];
    const peak = a.hr.indexOf(Math.max(...a.hr));
    let extra = null;
    const top = a.artists[0];
    if (top && a.n >= 10 && top.n / a.n >= 0.35) extra = { title: 'Верный фанат', text: `${top.name} — почти каждый третий ваш трек.` };
    else if (a.n >= 20 && a.artists.length / a.n >= 0.6) extra = { title: 'Исследователь', text: 'Вы постоянно открываете новых исполнителей.' };
    return { part, peak, partText: PART[part], ...PERSONAS[part], extra };
  }
  R.persona = (p) => R.agg(p).persona;
  R.PART = PART;

  const minutes = (s) => Math.round(s / 60);
  const fmtNum = (n) => Math.round(n).toLocaleString('ru-RU');
  const plays = (n) => `${fmtNum(n)} ${V.plural(n, ['прослушивание', 'прослушивания', 'прослушиваний'])}`;
  const mins = (s) => `${fmtNum(minutes(s))} ${V.plural(minutes(s), ['минута', 'минуты', 'минут'])}`;
  const periodTitle = (p) => isYear(p) ? `${p} год` : `${cap(MONTH[+p.slice(5) - 1])} ${p.slice(0, 4)}`;
  const periodGen = (p) => isYear(p) ? `${p} года` : `${MONTH_GEN[+p.slice(5) - 1]} ${p.slice(0, 4)}`;
  R.periodTitle = periodTitle;
  R.mainArtist = mainArtist;

  function defaultPeriod() {
    const cur = monthKey();
    const m = st.months[cur];
    if (m && m.n >= 5) return cur;
    const prev = prevMonthKey(cur);
    if (st.months[prev] && st.months[prev].n) return prev;
    return cur;
  }

  function periods() {
    const months = Object.keys(st.months).filter((k) => st.months[k].n || st.months[k].s >= 60);
    const cur = monthKey();
    if (!months.includes(cur)) months.push(cur);
    months.sort().reverse();
    const years = [...new Set(months.map((k) => k.slice(0, 4)))].sort().reverse();
    return { months: months.slice(0, 18), years };
  }

  const ctxOf = (p) => ({ type: 'recap', key: `recap:${p}`, name: `Итоги: ${periodTitle(p)}` });
  const topTracks = (a, n = 50) => a.tracks.slice(0, n).map((x) => V.lib.tracks[x.id] || x.t);
  const playTop = (a, i = 0) => {
    const list = topTracks(a);
    if (!list.length) { V.toast('Здесь пока нет треков', { type: 'info' }); return; }
    P().playList(list, i, ctxOf(a.p));
  };
  const savePlaylist = (a) => {
    const tracks = topTracks(a, 50);
    if (!tracks.length) { V.toast('Здесь пока нет треков', { type: 'info' }); return; }
    const pl = V.store.createPlaylist({ name: `Итоги: ${periodTitle(a.p)}`, description: `Ваши самые прослушиваемые треки — ${periodTitle(a.p).toLowerCase()}. Собрано Justify.`, tracks });
    V.toast('Плейлист с итогами создан', { type: 'ok', action: pl && pl.id ? { label: 'Открыть', fn: () => V.go('playlist', { id: pl.id }) } : null });
  };

  // ---------- экран ----------
  const FX = () => V.fx;
  const HC = '#3a3a3a';
  // Цвет шапки — как у плейлистов: затемнённый цвет обложки главного трека.
  const heroColor = async (a) => { const t = a.tracks[0] && trackOf(a.tracks[0]); const rgb = t ? await V.coverColor(V.coverOf(t)).catch(() => null) : null; return rgb ? V.darken(rgb, 0.13) : HC; };
  const diffBadge = (cur, prev, label) => {
    if (!prev) return null;
    const d = Math.round(((cur - prev) / prev) * 100);
    if (!isFinite(d) || d === 0) return h('div', { class: 'rc-diff' }, `как ${label}`);
    return h('div', { class: `rc-diff ${d > 0 ? 'up' : 'down'}` }, `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}% к ${label}`);
  };
  const tile = (ic, value, label, sub, i = 0) => FX().tilt(h('div', { class: 'rc-tile', 'data-reveal': '', style: { '--i': i } },
    h('div', { class: 'rc-tile-ic' }, icon(ic, 20)), FX().count(h('div', { class: 'rc-tile-v' }, '0'), value, { delay: i * 90 }), h('div', { class: 'rc-tile-l' }, label), sub || null));
  const ava = (name, size = 48) => h('div', { class: 'rc-ava', style: { '--c': V.hashColor(name), width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.4)}px` } },
    String(name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase());
  const trackOf = (x) => V.lib.tracks[x.id] || x.t;
  const coversOf = (a, n = 12) => a.tracks.slice(0, n).map((x) => V.coverOf(trackOf(x))).filter(Boolean);
  const artistCover = (a, name) => { const x = a.tracks.find((t) => mainArtist(trackOf(t)) === name); return x ? V.coverOf(trackOf(x)) : ''; };
  // Виниловая пластинка с обложкой в центре.
  const vinyl = (cover, size = 120, spin = true) => h('div', { class: `rc-vinyl ${spin ? 'spin' : ''}`, style: { '--s': `${size}px` } },
    h('div', { class: 'rc-vinyl-disc' }, cover ? h('img', { src: cover, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.currentTarget.remove() }) : icon('note', Math.round(size * 0.28))), h('i', { class: 'rc-vinyl-hole' }));
  // Изометрический кубик: высота в пикселях, оттенок.
  const cube = (hpx, o, label, { style = {}, ...extra } = {}) => h('div', { class: `rc-cube ${hpx ? '' : 'zero'}`, ...extra, style: { ...style, '--h': `${hpx}px`, '--o': o } }, h('div', { class: 'rc-cube-top' }, label));
  // Радиальные часы: 24 сектора.
  const clock = (hr, peak) => {
    const W = 260, cx = 130, cy = 130, r0 = 40, r1 = 118, max = Math.max(...hr, 1);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${W}`); svg.setAttribute('class', 'rc-clock');
    const ns = (n, at) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in at) e.setAttribute(k, at[k]); return e; };
    const defs = ns('defs', {}); const grad = ns('linearGradient', { id: 'rcClockG', x1: 0, y1: 1, x2: 0, y2: 0 });
    grad.append(ns('stop', { offset: 0, 'stop-color': 'var(--fxB)' }), ns('stop', { offset: 1, 'stop-color': 'var(--fxC)' })); defs.append(grad); svg.append(defs);
    svg.append(ns('circle', { cx, cy, r: r1 + 4, class: 'rc-clock-ring' }), ns('circle', { cx, cy, r: r0 - 6, class: 'rc-clock-ring' }));
    const pt = (ang, r) => [cx + r * Math.sin(ang), cy - r * Math.cos(ang)];
    hr.forEach((v, i) => {
      const a0 = (i / 24) * Math.PI * 2 + 0.02, a1 = ((i + 1) / 24) * Math.PI * 2 - 0.02;
      const r = r0 + (r1 - r0) * Math.max(0.03, v / max);
      const [x0, y0] = pt(a0, r0), [x1, y1] = pt(a0, r), [x2, y2] = pt(a1, r), [x3, y3] = pt(a1, r0);
      svg.append(ns('path', { d: `M${x0} ${y0}L${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r0} ${r0} 0 0 0 ${x0} ${y0}Z`, class: `rc-clock-w ${i === peak ? 'peak' : ''} ${v ? '' : 'zero'}`, style: `--i:${i}`, 'data-tip': `${i}:00 — ${mins(v)}` }));
    });
    [0, 6, 12, 18].forEach((hh) => { const [x, y] = pt((hh / 24) * Math.PI * 2, r1 + 16); const t = ns('text', { x, y, class: 'rc-clock-l' }); t.textContent = hh; svg.append(t); });
    const c = ns('text', { x: cx, y: cy + 6, class: 'rc-clock-c' }); c.textContent = `${peak}:00`; svg.append(c);
    return svg;
  };

  V.views.recap = (view, params = {}) => {
    const p = isMonth(params.p) || isYear(params.p) ? params.p : defaultPeriod();
    const a = R.agg(p);
    const year = isYear(p);
    const covers = coversOf(a, 14);
    const scene = h('div', { class: 'rc-scene' }, covers.length >= 3 ? FX().ring(covers, { size: 112, tilt: -12 }) : h('div', { class: 'rc-scene-empty' }, vinyl(covers[0] || '', 200)));
    const hero = h('div', { class: `hero rc-hero ${year ? 'year' : 'month'}` },
      scene,
      h('div', { class: 'info rc-hero-in' },
        h('div', { class: 'kind' }, year ? 'Итоги года' : 'Итоги месяца'),
        h('h1', { class: 'rc-title' }, FX().kinetic(periodTitle(p))),
        a.n ? h('div', { class: 'meta rc-hero-nums' },
          h('div', { class: 'rc-num' }, FX().count(h('b', null, '0'), minutes(a.s)), h('span', null, V.plural(minutes(a.s), ['минута', 'минуты', 'минут']))),
          h('div', { class: 'rc-num' }, FX().count(h('b', null, '0'), a.n, { delay: 150 }), h('span', null, V.plural(a.n, ['прослушивание', 'прослушивания', 'прослушиваний']))),
          h('div', { class: 'rc-num' }, FX().count(h('b', null, '0'), a.tracks.length, { delay: 300 }), h('span', null, V.plural(a.tracks.length, ['трек', 'трека', 'треков']))))
          : h('p', { class: 'desc' }, 'Пока тихо — включите музыку, и здесь появятся ваши итоги.')));
    FX().parallax(hero, 14);
    view.append(hero);
    const bar = h('div', { class: 'rc-actbar' },
      a.n ? h('button', { class: 'btn btn-primary btn-lg', onclick: () => R.story(p) }, icon('play', 18), 'Смотреть итоги') : null,
      a.tracks.length ? h('button', { class: 'icon-btn rc-ib', 'aria-label': 'Слушать топ', 'data-tip': 'Слушать топ', onclick: () => playTop(a) }, icon('note', 24)) : null,
      a.tracks.length ? h('button', { class: 'icon-btn rc-ib', 'aria-label': 'В плейлист', 'data-tip': 'Сохранить топ-50 в плейлист', onclick: () => savePlaylist(a) }, icon('playlistAdd', 24)) : null,
      a.n ? h('button', { class: 'icon-btn rc-ib', 'aria-label': 'Поделиться', 'data-tip': 'Поделиться картинкой', onclick: () => R.share(p) }, icon('image', 24)) : null);

    // Лента периодов: годы как вкладки, месяцы — чипы с мини-столбиками.
    const { months, years } = periods();
    const mmax = Math.max(...months.map((k) => (st.months[k] ? st.months[k].s : 0)), 1);
    const rail = h('div', { class: 'rc-rail', 'data-reveal': '' },
      h('div', { class: 'rc-rail-years' }, years.map((y) => h('button', { class: `rc-year ${p === y ? 'on' : ''}`, onclick: () => V.go('recap', { p: y }, { replace: true }) }, y))),
      h('div', { class: 'rc-rail-months' }, months.map((k) => h('button', { class: `rc-mchip ${p === k ? 'on' : ''}`, onclick: () => V.go('recap', { p: k }, { replace: true }), 'data-tip': periodTitle(k) },
        h('i', { style: { height: `${Math.max(8, ((st.months[k] ? st.months[k].s : 0) / mmax) * 100)}%` } }), h('span', null, cap(MONTH_SHORT[+k.slice(5) - 1])), k.slice(0, 4) !== String(new Date().getFullYear()) ? h('small', null, k.slice(2, 4)) : null))));
    const body = h('div', { class: 'hero-body rc-body' }, bar, rail);
    view.append(body);
    const setColor = (c) => { hero.style.setProperty('--hc', c); body.style.setProperty('--hc', c); V.setSticky({ color: c }); };
    setColor(HC);
    V.setSticky({ title: periodTitle(p), onPlay: a.tracks.length ? () => playTop(a) : null, threshold: () => hero.offsetHeight - 64 });
    heroColor(a).then((c) => { if (view.isConnected) setColor(c); });

    if (!a.n && !a.s) {
      body.append(ui.empty({ ic: 'history', title: 'Пока мало данных', text: 'Слушайте музыку — Justify сам посчитает минуты, любимых исполнителей и треки, а потом покажет итоги красиво.',
        actions: [h('button', { class: 'btn btn-white', onclick: () => V.go('home') }, 'На главную')] }));
      FX().reveal(view);
      return;
    }
    if (a.est) body.append(h('div', { class: 'rc-note', 'data-reveal': '' }, icon('info', 16), 'Часть данных восстановлена по истории прослушиваний, поэтому минуты до обновления — приблизительные.'));

    const prevLabel = year ? 'прошлому году' : 'прошлому месяцу';
    body.append(h('div', { class: 'rc-grid' },
      tile('clock', minutes(a.s), 'минут музыки', diffBadge(a.s, a.prevS, prevLabel), 0),
      tile('play', a.n, V.plural(a.n, ['прослушивание', 'прослушивания', 'прослушиваний']), null, 1),
      tile('note', a.tracks.length, V.plural(a.tracks.length, ['разный трек', 'разных трека', 'разных треков']), null, 2),
      tile('user', a.artists.length, V.plural(a.artists.length, ['исполнитель', 'исполнителя', 'исполнителей']), a.newArtists ? h('div', { class: 'rc-diff up' }, `${a.newArtists} ${V.plural(a.newArtists, ['новый', 'новых', 'новых'])}`) : null, 3),
      tile('fire', a.active, V.plural(a.active, ['активный день', 'активных дня', 'активных дней']), a.streak > 1 ? h('div', { class: 'rc-diff' }, `серия ${a.streak} ${V.plural(a.streak, ['день', 'дня', 'дней'])} подряд`) : null, 4),
      tile('heartFill', a.liked, V.plural(a.liked, ['новый лайк', 'новых лайка', 'новых лайков']), null, 5)));

    // Топ исполнителей: пьедестал из трёх пластинок + список.
    if (a.artists.length) {
      const max = a.artists[0].n || a.artists[0].s || 1;
      const val = (x) => x.n || x.s / 60;
      const top3 = a.artists.slice(0, 3);
      const order = [1, 0, 2].filter((i) => top3[i]);
      const podium = h('div', { class: 'rc-podium', 'data-reveal': '' }, order.map((i) => {
        const x = top3[i];
        const cov = artistCover(a, x.name);
        return FX().tilt(h('div', { class: `rc-ped p${i + 1}`, role: 'button', tabindex: 0, onclick: () => V.go('search', { q: x.name }), onkeydown: (e) => { if (e.key === 'Enter') V.go('search', { q: x.name }); } },
          cov ? vinyl(cov, i === 0 ? 150 : 112, i === 0) : ava(x.name, i === 0 ? 120 : 92),
          h('div', { class: 'rc-ped-n ellipsis' }, x.name), h('div', { class: 'rc-ped-s' }, `${plays(x.n)} · ${mins(x.s)}`),
          h('div', { class: 'rc-ped-base' }, h('b', null, i + 1))), { max: 6, scale: 1.03 });
      }));
      const rest = a.artists.slice(3, 10);
      body.append(ui.section('Топ исполнителей', h('div', null, podium, rest.length ? h('div', { class: 'rc-artists' }, rest.map((x, i) => h('div', { class: 'rc-art', 'data-reveal': '', style: { '--i': i }, role: 'button', tabindex: 0,
        onclick: () => V.go('search', { q: x.name }) },
      h('div', { class: 'rc-rank' }, i + 4), ava(x.name, 44),
      h('div', { class: 'rc-art-meta' }, h('div', { class: 'rc-art-n ellipsis' }, x.name), h('div', { class: 'rc-art-s' }, `${plays(x.n)} · ${mins(x.s)}`),
        h('div', { class: 'rc-bar' }, h('i', { style: { '--w': `${Math.max(4, (val(x) / max) * 100)}%` } })))))) : null),
      { sub: a.artists[0] && a.n >= 5 ? `${a.artists[0].name} — ${Math.round((a.artists[0].n / a.n) * 100)}% всех прослушиваний` : null }));
    }
    // Топ треков.
    if (a.tracks.length) {
      const list = a.tracks.slice(0, 15);
      const tmax = list[0].n || list[0].s || 1;
      body.append(ui.section('Топ треков', h('div', { class: 'rc-tracks' }, list.map((x, i) => {
        const t = trackOf(x);
        return h('div', { class: `rc-tr ${i < 3 ? 'big' : ''}`, 'data-reveal': '', style: { '--i': i % 8, '--w': `${Math.max(3, ((x.n || x.s / 60) / tmax) * 100)}%` }, role: 'button', tabindex: 0, onclick: () => playTop(a, i), ondblclick: () => playTop(a, i),
          oncontextmenu: (e) => { e.preventDefault(); ui.trackMenu([t], { x: e.clientX, y: e.clientY }, { context: ctxOf(p) }); } },
        h('div', { class: 'rc-rank' }, i + 1), h('div', { class: 'rc-tr-art' }, ui.trackThumb(t, i < 3 ? 64 : 48), h('span', { class: 'rc-tr-play' }, icon('play', 18))),
        h('div', { class: 'rc-tr-meta' }, h('div', { class: 'rc-tr-t ellipsis' }, t.title || 'Без названия'), h('div', { class: 'rc-tr-a ellipsis' }, t.artist || ''), h('div', { class: 'rc-bar thin' }, h('i', { style: { '--w': `${Math.max(3, ((x.n || x.s / 60) / tmax) * 100)}%` } }))),
        h('div', { class: 'rc-tr-n' }, plays(x.n)), h('div', { class: 'rc-tr-m' }, mins(x.s)));
      })), { more: () => savePlaylist(a), moreLabel: 'Сохранить топ-50 в плейлист' }));
    }
    // Время суток: радиальные часы и характер.
    const per = a.persona;
    body.append(ui.section('Когда вы слушаете', h('div', { class: 'rc-when' },
      h('div', { class: 'rc-clock-wrap', 'data-reveal': '' }, clock(a.hr, per.peak), h('div', { class: 'rc-clock-cap' }, `Пик — около ${per.peak}:00 · чаще всего ${per.partText}`)),
      FX().tilt(h('div', { class: 'rc-persona', 'data-reveal': '', style: { '--pc': per.c, '--i': 1 } },
        h('div', { class: 'rc-medal' }, h('div', { class: 'rc-medal-f' }, icon(per.ic, 34)), h('div', { class: 'rc-medal-b' }, V.logoMark ? V.logoMark(30) : icon('sparkle', 30))),
        h('div', { class: 'rc-persona-k' }, 'Ваш музыкальный характер'),
        h('div', { class: 'rc-persona-t' }, per.title), h('p', null, per.text),
        per.extra && h('div', { class: 'rc-persona-x' }, h('b', null, per.extra.title), ' — ', per.extra.text)), { max: 7 }))));
    // Календарь месяца (изометрические кубики) или месяцы года (3D-столбики).
    if (year) {
      const vals = Array.from({ length: 12 }, (_, i) => a.byMonth[`${p}-${pad(i + 1)}`] || 0);
      const vmax = Math.max(...vals, 1);
      const best = vals.indexOf(Math.max(...vals));
      body.append(ui.section('По месяцам', h('div', { class: 'rc-iso-wrap', 'data-reveal': '' }, h('div', { class: 'rc-iso months' }, vals.map((v, i) => {
        const c = cube(v ? Math.round(12 + (v / vmax) * 150) : 0, v ? (0.3 + 0.7 * v / vmax).toFixed(2) : 0, h('span', null, v ? fmtNum(minutes(v)) : ''),
          { role: v ? 'button' : null, tabindex: v ? 0 : null, 'data-tip': `${cap(MONTH[i])} — ${mins(v)}`, onclick: v ? () => V.go('recap', { p: `${p}-${pad(i + 1)}` }) : null, style: { '--i': i } });
        if (i === best && v) c.classList.add('peak');
        return h('div', { class: 'rc-iso-col' }, c, h('div', { class: 'rc-iso-l' }, MONTH_SHORT[i]));
      }))), { sub: vals[best] ? `Самый музыкальный месяц — ${MONTH[best]}: ${mins(vals[best])}` : null }));
    } else {
      const [y, m] = p.split('-').map(Number);
      const days = new Date(y, m, 0).getDate();
      const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
      const dmax = Math.max(...Object.values(a.days), 1);
      const cells = [];
      for (let i = 0; i < offset; i++) cells.push(h('div', { class: 'rc-cube blank' }));
      for (let d = 1; d <= days; d++) {
        const v = a.days[`${p}-${pad(d)}`] || 0;
        cells.push(cube(v ? Math.round(6 + (v / dmax) * 64) : 0, v ? (0.3 + 0.7 * v / dmax).toFixed(2) : 0, d, { 'data-tip': `${d} ${MONTH_GEN[m - 1]} — ${mins(v)}`, style: { '--i': d } }));
      }
      const td = a.topDay;
      body.append(ui.section('Календарь', h('div', { class: 'rc-iso-wrap', 'data-reveal': '' }, h('div', { class: 'rc-iso cal' }, ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((x) => h('div', { class: 'rc-dow' }, x)), cells)),
        { sub: td ? `Самый музыкальный день — ${+td.date.slice(8)} ${MONTH_GEN[m - 1]}: ${mins(td.s)}` : null }));
    }
    // Тест о друзьях.
    if (V.quiz) body.append(V.quiz.promo());
    FX().reveal(view);
  };

  // ---------- сторис ----------
  R.story = (p) => {
    const a = R.agg(p);
    if (!a.n) return;
    const year = isYear(p);
    const top = a.artists[0];
    const tt = a.tracks[0];
    const t0 = tt ? trackOf(tt) : null;
    const count = (el, to) => FX().count(el, to, { ms: 1400, delay: 350 });
    const slides = [];
    slides.push(() => h('div', { class: 'rs-slide s-intro' }, h('div', { class: 'rs-scene' }, coversOf(a, 10).length >= 3 ? FX().ring(coversOf(a, 10), { size: 86, tilt: -10 }) : vinyl(t0 ? V.coverOf(t0) : '', 180)),
      h('div', { class: 'rs-k' }, year ? 'Итоги года' : 'Итоги месяца'), h('div', { class: 'rs-big' }, FX().kinetic(periodTitle(p))), h('div', { class: 'rs-t' }, `Посмотрим, как звучал ваш ${year ? 'год' : MONTH[+p.slice(5) - 1]}`)));
    slides.push(() => {
      const hours = a.s / 3600;
      const fun = hours >= 2 ? `Это ${fmtNum(hours)} ${V.plural(Math.round(hours), ['час', 'часа', 'часов'])} — примерно ${fmtNum(Math.max(1, hours / 2))} ${V.plural(Math.round(Math.max(1, hours / 2)), ['фильм', 'фильма', 'фильмов'])} подряд.` : 'Хорошее начало — дальше будет громче.';
      const d = a.prevS ? Math.round(((a.s - a.prevS) / a.prevS) * 100) : null;
      return h('div', { class: 'rs-slide s-min' }, h('div', { class: 'rs-k' }, 'Вы слушали музыку'), count(h('div', { class: 'rs-huge' }, '0'), minutes(a.s)), h('div', { class: 'rs-t' }, V.plural(minutes(a.s), ['минуту', 'минуты', 'минут'])),
        h('div', { class: 'rs-s' }, fun), d !== null && isFinite(d) && d !== 0 ? h('div', { class: 'rs-pill' }, `на ${Math.abs(d)}% ${d > 0 ? 'больше' : 'меньше'}, чем ${year ? 'в прошлом году' : 'в прошлом месяце'}`) : null);
    });
    if (top) slides.push(() => h('div', { class: 'rs-slide s-art' }, h('div', { class: 'rs-k' }, 'Ваш главный исполнитель'), artistCover(a, top.name) ? vinyl(artistCover(a, top.name), 190) : ava(top.name, 160), h('div', { class: 'rs-big' }, top.name),
      h('div', { class: 'rs-t' }, `${plays(top.n)} · ${mins(top.s)}`), a.n ? h('div', { class: 'rs-pill' }, `${Math.round((top.n / a.n) * 100)}% всех ваших прослушиваний`) : null,
      a.artists.length > 1 ? h('div', { class: 'rs-list small' }, a.artists.slice(1, 5).map((x, i) => h('div', { style: { '--i': i } }, h('b', null, i + 2), x.name))) : null));
    if (t0) slides.push(() => h('div', { class: 'rs-slide s-track' }, h('div', { class: 'rs-k' }, 'Трек, который вы любили больше всего'),
      FX().tilt(h('div', { class: 'rs-cover' }, ui.trackThumb(t0, 230)), { max: 12, scale: 1.04 }), h('div', { class: 'rs-big mid' }, t0.title || 'Без названия'), h('div', { class: 'rs-t' }, t0.artist || ''),
      h('div', { class: 'rs-pill' }, `${plays(tt.n)} · ${mins(tt.s)}`),
      h('button', { class: 'btn btn-white rs-act', onclick: (e) => { e.stopPropagation(); playTop(a, 0); } }, icon('play', 18), 'Включить')));
    if (a.tracks.length > 2) slides.push(() => h('div', { class: 'rs-slide s-top' }, h('div', { class: 'rs-k' }, 'Ваш топ-5'),
      h('div', { class: 'rs-list' }, a.tracks.slice(0, 5).map((x, i) => { const t = trackOf(x); return h('div', { class: 'rs-row', style: { '--i': i } }, h('b', null, i + 1), ui.trackThumb(t, 56), h('div', { class: 'rs-row-m' }, h('div', { class: 'ellipsis' }, t.title || 'Без названия'), h('span', { class: 'ellipsis' }, t.artist || '')), h('small', null, plays(x.n))); }))));
    slides.push(() => {
      const per = a.persona;
      return h('div', { class: 'rs-slide s-per', style: { '--pc': per.c } }, h('div', { class: 'rs-k' }, 'Ваш музыкальный характер'), h('div', { class: 'rs-medal' }, h('div', { class: 'rc-medal big' }, h('div', { class: 'rc-medal-f' }, icon(per.ic, 56)), h('div', { class: 'rc-medal-b' }, V.logoMark ? V.logoMark(48) : icon('sparkle', 48)))), h('div', { class: 'rs-big' }, per.title),
        h('div', { class: 'rs-s' }, per.text), h('div', { class: 'rs-clock' }, clock(a.hr, per.peak)),
        per.extra && h('div', { class: 'rs-pill' }, `А ещё вы — ${per.extra.title.toLowerCase()}`));
    });
    slides.push(() => h('div', { class: 'rs-slide s-fin' }, h('div', { class: 'rs-k' }, `Итоги ${periodGen(p)}`),
      h('div', { class: 'rs-sum' },
        h('div', { style: { '--i': 0 } }, h('b', null, fmtNum(minutes(a.s))), 'минут'), h('div', { style: { '--i': 1 } }, h('b', null, fmtNum(a.n)), 'прослушиваний'),
        h('div', { style: { '--i': 2 } }, h('b', null, fmtNum(a.artists.length)), 'исполнителей'), h('div', { style: { '--i': 3 } }, h('b', null, fmtNum(a.active)), 'активных дней')),
      top && h('div', { class: 'rs-t' }, `Главный исполнитель — ${top.name}`), t0 && h('div', { class: 'rs-s' }, `Главный трек — ${t0.title}`),
      h('div', { class: 'rs-btns' },
        h('button', { class: 'btn btn-white', onclick: (e) => { e.stopPropagation(); R.share(p); } }, icon('image', 18), 'Поделиться'),
        h('button', { class: 'btn btn-outline', onclick: (e) => { e.stopPropagation(); savePlaylist(a); } }, icon('playlistAdd', 18), 'Сохранить плейлист'))));

    const DUR = 7000;
    let i = 0, timer = null, started = 0, left = DUR, paused = false;
    const bars = h('div', { class: 'rs-bars' }, slides.map(() => h('div', { class: 'rs-seg' }, h('i'))));
    const stage = h('div', { class: 'rs-stage' });
    const card = h('div', { class: 'rs-card' });
    const stopAurora = FX().aurora(card, { colors: FX().SILVER, dim: 1 });
    heroColor(a).then((c) => { if (c !== HC) stopAurora.set(['#050505', c, '#3d3d3d']); });
    const close = () => { clearTimeout(timer); stopAurora(); document.removeEventListener('keydown', onKey, true); root.classList.add('out'); setTimeout(() => root.remove(), 250); };
    V.add(card, [bars, h('button', { class: 'icon-btn rs-close', 'aria-label': 'Закрыть', onclick: (e) => { e.stopPropagation(); close(); } }, icon('close', 22)), stage,
      h('button', { class: 'rs-nav prev', 'aria-label': 'Назад', onclick: (e) => { e.stopPropagation(); go(i - 1); } }), h('button', { class: 'rs-nav next', 'aria-label': 'Дальше', onclick: (e) => { e.stopPropagation(); go(i + 1); } })]);
    const root = h('div', { class: 'rs-root', role: 'dialog', 'aria-label': 'Итоги' }, card);
    root.addEventListener('click', (e) => { if (e.target === root) close(); });
    const schedule = (ms) => { clearTimeout(timer); started = Date.now(); left = ms; timer = setTimeout(() => go(i + 1), ms); };
    function go(n) {
      if (n >= slides.length) { if (n > slides.length - 1 && i === slides.length - 1) return; n = slides.length - 1; }
      if (n < 0) n = 0;
      const dir = n >= i ? 'fwd' : 'back';
      i = n;
      stage.querySelectorAll('.rs-slide.leaving').forEach((el) => el.remove());
      const old = stage.querySelector('.rs-slide:not(.leaving)');
      if (old) { old.classList.add('leaving', `leave-${dir}`); setTimeout(() => old.remove(), 450); }
      const s = slides[i]();
      s.classList.add(`enter-${dir}`);
      stage.append(s);
      stage.dataset.i = i;
      [...bars.children].forEach((seg, k) => { seg.className = `rs-seg ${k < i ? 'done' : k === i ? 'run' : ''}`; seg.firstChild.style.animationDuration = `${DUR}ms`; });
      paused = false; root.classList.remove('paused');
      if (i < slides.length - 1) schedule(DUR); else clearTimeout(timer);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); }
      else if (e.key === ' ') {
        e.preventDefault(); e.stopPropagation();
        if (i >= slides.length - 1) return;
        paused = !paused; root.classList.toggle('paused', paused);
        if (paused) { clearTimeout(timer); left -= Date.now() - started; } else schedule(left);
      }
    }
    document.addEventListener('keydown', onKey, true);
    document.body.append(root);
    go(0);
  };

  // ---------- картинка «Поделиться» ----------
  const loadImg = async (url) => {
    if (!url) return null;
    try { const data = /^data:/.test(url) ? url : await V.api('imageData', { url }); if (!data) return null; const img = new Image(); img.src = data; await img.decode(); return img; } catch { return null; }
  };
  R.card = async (p) => {
    const a = R.agg(p);
    const hc = await heroColor(a);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#1ed760';
    const W = 1080, H = 1350;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const g = c.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, hc); g.addColorStop(0.55, '#121212'); g.addColorStop(1, '#000');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const blob = (x, y, r, col, al) => { const rg = c.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = al; c.fillStyle = rg; c.fillRect(x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; };
    const font = (w, s) => `${w} ${s}px "Segoe UI", system-ui, sans-serif`;
    const fit = (txt, max, w, s) => { c.font = font(w, s); let t = String(txt || ''); if (c.measureText(t).width <= max) return t; while (t.length > 1 && c.measureText(`${t}…`).width > max) t = t.slice(0, -1); return `${t}…`; };
    c.fillStyle = '#fff';
    c.font = font(800, 30); c.fillText('JUSTIFY', 72, 96);
    c.fillStyle = 'rgba(255,255,255,.72)'; c.font = font(600, 34); c.fillText((isYear(p) ? 'Итоги года' : 'Итоги месяца').toUpperCase(), 72, 180);
    c.fillStyle = '#fff'; c.font = font(900, 112); c.fillText(fit(periodTitle(p), W - 144, 900, 112), 66, 296);
    // Обложки топ-4 — лесенкой с лёгким поворотом.
    const imgs = await Promise.all(a.tracks.slice(0, 4).map((x) => loadImg(V.coverOf(trackOf(x)))));
    imgs.forEach((img, i) => { if (!img) return; const s = 250 - i * 28, x = W - 72 - s - i * 34, y = 360 + i * 62; c.save(); c.translate(x + s / 2, y + s / 2); c.rotate((-6 + i * 4) * Math.PI / 180); c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 40; c.shadowOffsetY = 18; c.beginPath(); c.roundRect(-s / 2, -s / 2, s, s, 22); c.fillStyle = '#111'; c.fill(); c.shadowColor = 'transparent'; c.clip(); c.drawImage(img, -s / 2, -s / 2, s, s); c.restore(); });
    c.fillStyle = '#fff'; c.font = font(900, 168); c.fillText(fmtNum(minutes(a.s)), 60, 520);
    c.fillStyle = '#fff'; c.font = font(600, 38); c.fillText(`${V.plural(minutes(a.s), ['минута', 'минуты', 'минут'])} музыки`, 72, 578);
    c.fillStyle = 'rgba(255,255,255,.72)'; c.fillText(`${plays(a.n)} · ${V.nTracks(a.tracks.length)}`, 72, 630);
    const col = (title, rows, x, y) => {
      c.fillStyle = 'rgba(255,255,255,.55)'; c.font = font(700, 28); c.fillText(title.toUpperCase(), x, y);
      rows.forEach((r, i) => { c.fillStyle = 'rgba(255,255,255,.5)'; c.font = font(900, 40); c.fillText(String(i + 1), x, y + 70 + i * 66); c.fillStyle = '#fff'; c.font = font(700, 38); c.fillText(fit(r, 400, 700, 38), x + 44, y + 70 + i * 66); });
    };
    col('Исполнители', a.artists.slice(0, 5).map((x) => x.name), 72, 760);
    col('Треки', a.tracks.slice(0, 5).map((x) => trackOf(x).title || ''), 572, 760);
    const y0 = 1130;
    c.fillStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.roundRect(72, y0 - 10, W - 144, 150, 12); c.fill();
    c.fillStyle = accent; c.fillRect(72, y0 - 10, 8, 150);
    c.fillStyle = 'rgba(255,255,255,.55)'; c.font = font(700, 26); c.fillText('МУЗЫКАЛЬНЫЙ ХАРАКТЕР', 104, y0 + 40);
    c.fillStyle = '#fff'; c.font = font(900, 54); c.fillText(fit(a.persona.title, W - 300, 900, 54), 104, y0 + 104);
    c.fillStyle = 'rgba(255,255,255,.7)'; c.font = font(600, 26); c.textAlign = 'right'; c.fillText(`${fmtNum(a.active)} активных дней`, W - 104, y0 + 104); c.textAlign = 'left';
    c.fillStyle = 'rgba(255,255,255,.45)'; c.font = font(600, 24); c.fillText('sanlaran.github.io/Justify', 72, H - 40);
    return cv.toDataURL('image/png');
  };
  R.share = async (p) => {
    const dataUrl = await R.card(p);
    const name = `Justify — итоги ${periodTitle(p)}`;
    ui.modal({
      title: 'Поделиться итогами', label: 'Поделиться итогами',
      body: h('div', { class: 'rc-share' }, FX().tilt(h('div', { class: 'rc-share-card' }, h('img', { src: dataUrl, alt: name })), { max: 8, scale: 1.01 })),
      foot: [
        h('button', { class: 'btn btn-outline', onclick: async () => { try { const f = await V.api('imageSave', { dataUrl, name }); if (f) V.toast('Картинка сохранена', { type: 'ok' }); } catch (e) { V.toast(e.message, { type: 'err' }); } } }, icon('download', 18), 'Сохранить'),
        h('button', { class: 'btn btn-primary', onclick: async () => { try { await V.api('imageCopy', { dataUrl }); V.toast('Картинка скопирована — вставьте её в чат', { type: 'ok' }); } catch (e) { V.toast(e.message, { type: 'err' }); } } }, icon('copy', 18), 'Копировать'),
      ],
    });
  };

  // ---------- главная и напоминания ----------
  R.homeCards = () => {
    if (!st) return null;
    const p = defaultPeriod();
    const am = R.agg(p);
    const y = String(new Date().getFullYear());
    const ay = R.agg(y);
    const card = (cls, kind, title, big, sub, onclick, cover, i) => {
      const el = h('div', { class: `rc-promo ${cls}`, role: 'button', tabindex: 0, 'data-reveal': '', style: { '--i': i }, onclick, onkeydown: (e) => { if (e.key === 'Enter') onclick(); } },
        cover && cover.length ? h('div', { class: 'rc-stack' }, cover.slice(0, 3).map((c, k) => h('img', { src: c, alt: '', style: { '--k': k }, referrerpolicy: 'no-referrer', onerror: (e) => e.currentTarget.remove() }))) : h('div', { class: 'rc-stack ic' }, icon(cls === 'q' ? 'user' : 'sparkle', 34)),
        h('div', { class: 'rc-promo-in' }, h('div', { class: 'rc-promo-k' }, kind), h('div', { class: 'rc-promo-t' }, title), big ? h('div', { class: 'rc-promo-b' }, big) : null, h('div', { class: 'rc-promo-s' }, sub)),
        h('div', { class: 'rc-promo-go' }, icon('right', 18)));
      return FX().tilt(el, { max: 6 });
    };
    const sec = ui.section('Ваши итоги', h('div', { class: 'rc-promos' },
      card('m', 'Итоги месяца', periodTitle(p), am.n ? `${fmtNum(minutes(am.s))} мин` : null, am.n ? (am.artists[0] ? `Главный исполнитель — ${am.artists[0].name}` : plays(am.n)) : 'Слушайте — и итоги появятся', () => V.go('recap', { p }), coversOf(am, 3), 0),
      card('y', 'Итоги года', `${y} год`, ay.n ? `${fmtNum(minutes(ay.s))} мин` : null, ay.n ? V.nTracks(ay.tracks.length) : 'Год только начинается', () => V.go('recap', { p: y }), coversOf(ay, 3), 1),
      V.quiz ? card('q', 'Тест', 'Насколько хорошо ты знаешь друзей?', null, 'Угадай, кто что слушает', () => V.go('quiz'), null, 2) : null));
    setTimeout(() => FX().reveal(sec), 0);
    return sec;
  };

  V.bus.on('ready', () => setTimeout(() => {
    if (!st) return;
    const now = new Date();
    const pm = prevMonthKey(monthKey(now));
    const py = now.getMonth() === 0 ? String(now.getFullYear() - 1) : now.getMonth() === 11 && now.getDate() >= 15 ? String(now.getFullYear()) : null;
    if (py && !st.seen[py] && R.agg(py).n >= 10) {
      st.seen[py] = 1; save();
      V.toast(`Готовы итоги ${py} года`, { ms: 12000, action: { label: 'Смотреть', fn: () => { V.go('recap', { p: py }); R.story(py); } } });
    } else if (now.getDate() <= 14 && !st.seen[pm] && st.months[pm] && st.months[pm].n >= 5) {
      st.seen[pm] = 1; save();
      V.toast(`Готовы итоги: ${periodTitle(pm).toLowerCase()}`, { ms: 12000, action: { label: 'Смотреть', fn: () => { V.go('recap', { p: pm }); R.story(pm); } } });
    }
  }, 5000));
})();
