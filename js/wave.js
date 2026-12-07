'use strict';
// «Моя волна» — бесконечный поток музыки под вас.
//  • знакомое берём из «Любимого», плейлистов и истории, новое — из рекомендаций YouTube Music
//    (радио по вашим трекам и подборки под настроение), популярное — из чартов;
//  • учится на каждом прослушивании: дослушали — артист выше, пропустили в первые секунды — ниже,
//    лайк — волна сразу подстраивается под этот трек, «Не нравится» — трек больше не попадётся;
//  • если подряд пропускаете новое — волна становится знакомее, если дослушиваете — смелее;
//  • настройки (характер, настроение, занятие, язык) перестраивают очередь сразу, на ходу;
//  • «Откуда брать треки» — порядок и выбор источников: чем выше источник, тем больше из него треков;
//  • любимые жанры и артисты (из быстрой настройки) помогают с первого запуска, пока медиатека пуста.
(() => {
  const V = window.V;
  const W = (V.wave = {});
  const h = V.h;
  const icon = V.icon;
  const P = () => V.player;
  const AN = () => V.analysis;
  const ui = () => V.ui;

  W.CHARS = [
    { id: 'mix', name: 'Сбалансированно', desc: 'Любимое вперемешку с новым', fam: 0.45, pop: 0.1 },
    { id: 'fav', name: 'Любимое', desc: 'В основном знакомые треки', fam: 0.78, pop: 0.04 },
    { id: 'new', name: 'Незнакомое', desc: 'Новые треки, похожие на ваши', fam: 0.08, pop: 0.12 },
    { id: 'pop', name: 'Популярное', desc: 'Хиты и чарты', fam: 0.15, pop: 0.55 },
  ];
  W.ACTS = [
    { id: 'any', name: 'Любое' },
    { id: 'work', name: 'Работаю', ytm: ['Концентрация'], moods: ['calm'] },
    { id: 'sport', name: 'Тренируюсь', ytm: ['Тренировка'], moods: ['energetic', 'aggressive'] },
    { id: 'road', name: 'В дороге', ytm: ['В дороге'], moods: ['energetic', 'happy'] },
    { id: 'party', name: 'Вечеринка', ytm: ['Вечеринка'], moods: ['dance', 'happy'] },
    { id: 'relax', name: 'Отдыхаю', ytm: ['Отдых'], moods: ['calm'] },
    { id: 'sleep', name: 'Засыпаю', ytm: ['Сон'], moods: ['calm'] },
    { id: 'love', name: 'Романтика', ytm: ['Романтика'], moods: ['calm', 'sad'] },
  ];
  W.LANGS = [
    { id: 'any', name: 'Любой' },
    { id: 'ru', name: 'Русский' },
    { id: 'foreign', name: 'Иностранный' },
    { id: 'instr', name: 'Без слов' },
  ];
  const MOOD_YTM = {
    aggressive: ['Метал', 'Тренировка'], energetic: ['Заряд энергии', 'Тренировка'], happy: ['Хорошее настроение', 'Вечеринка'],
    dance: ['Танцы и электроника', 'Вечеринка'], calm: ['Отдых', 'Фолк и акустика'], sad: ['Грустная'],
  };
  const INSTR_YTM = ['Концентрация', 'Сон', 'Классика'];
  const INSTR = /instrumental|инструментал|lo-?fi|ambient|\bpiano\b|фортепиано|soundtrack|саундтрек|\bost\b|\bscore\b|classical|классическ|chillhop|\bbeats?\b|study|focus|meditat|медитац|без слов|орган|symphon|симфон|sonata|соната|nocturne|ноктюрн|etude|этюд|concerto|концерт для/i;
  const DEF = { char: 'mix', mood: 'any', act: 'any', lang: 'any' };
  W.DEFAULTS = DEF;
  W.moods = () => [{ id: 'any', name: 'Любое', color: '#b3b3b3', ic: 'sparkle' }, ...AN().MOODS];

  // Откуда волна берёт треки. Порядок в настройках — приоритет: чем выше, тем больше доля.
  W.SRCS = [
    { id: 'liked', name: 'Любимое', desc: 'Треки, которым вы поставили лайк', ic: 'heart', kind: 'fam' },
    { id: 'similar', name: 'Похожее на ваше', desc: 'Радио YouTube Music по вашим трекам и артистам', ic: 'wave', kind: 'new' },
    { id: 'playlists', name: 'Ваши плейлисты', desc: 'Всё, что вы собрали в плейлисты', ic: 'list', kind: 'fam' },
    { id: 'genres', name: 'Любимые жанры', desc: 'Подборки YouTube Music и Зайцев.нет по вашим жанрам', ic: 'browse', kind: 'new' },
    { id: 'soundcloud', name: 'SoundCloud', desc: 'Похожие треки, ремиксы и независимые артисты', ic: 'cloud', kind: 'new' },
    { id: 'moods', name: 'Настроение и занятие', desc: 'Подборки YouTube Music под настроение и занятие', ic: 'mood', kind: 'new' },
    { id: 'history', name: 'Недавно слушали', desc: 'Треки из истории прослушиваний', ic: 'history', kind: 'fam' },
    { id: 'charts', name: 'Чарты', desc: 'Популярное и новинки Зайцев.нет', ic: 'fire', kind: 'pop' },
    { id: 'local', name: 'Ваши файлы', desc: 'Музыка с вашего компьютера', ic: 'folder', kind: 'fam' },
  ];
  const KIND = Object.fromEntries(W.SRCS.map((x) => [x.id, x.kind]));
  W.srcInfo = (id) => W.SRCS.find((x) => x.id === id) || null;
  // Жанры (как на главной) и их подборки в YouTube Music.
  const GENRE_YTM = {
    pop: 'Поп-музыка', rap: 'Хип-хоп', electronic: 'Танцы и электроника', rock: 'Рок', dance: 'Танцы и электроника', rnb: 'R&B и соул',
    indie: 'Инди и альтернатива', metal: 'Метал', soundtrack: 'Саундтреки и мюзиклы', jazz: 'Джаз', classical: 'Классика', easy: 'Отдых',
    instrumental: 'Концентрация', folk: 'Фолк и акустика', reggae: 'Регги и карибская музыка', blues: 'Блюз', world: 'Латиноамериканская музыка',
  };
  W.genres = () => (V.GENRES || []).filter((g) => g.id !== 'other' && g.id !== 'children');
  const genreOf = (id) => W.genres().find((g) => g.id === id) || null;
  // Подсказки для быстрой настройки: популярные артисты.
  W.ARTISTS = {
    ru: ['Земфира', 'Кино', 'Сплин', 'Би-2', 'Баста', 'Noize MC', 'Монеточка', 'Скриптонит', 'Макс Корж', 'Ленинград', 'Звери', 'Король и Шут', 'Мумий Тролль',
      'Zivert', 'Мот', 'Miyagi & Andy Panda', 'Oxxxymiron', 'Анна Асти', 'Ария', 'Нервы', 'Тима Белорусских', 'Ночные Снайперы', 'ДДТ', 'Пошлая Молли'],
    foreign: ['The Weeknd', 'Imagine Dragons', 'Billie Eilish', 'Coldplay', 'Arctic Monkeys', 'Linkin Park', 'Eminem', 'Dua Lipa', 'Rammstein', 'Queen',
      'Daft Punk', 'Lana Del Rey', 'Drake', 'Ed Sheeran', 'Metallica', 'Rihanna', 'Taylor Swift', 'Kendrick Lamar', 'Nirvana', 'Depeche Mode', 'Gorillaz', 'Muse', 'Adele', 'Hans Zimmer'],
  };
  function normSrcs(list) {
    const out = [];
    const seen = new Set();
    for (const x of Array.isArray(list) ? list : []) {
      if (!x || !KIND[x.id] || seen.has(x.id)) continue;
      seen.add(x.id);
      out.push({ id: x.id, on: x.on !== false });
    }
    for (const x of W.SRCS) if (!seen.has(x.id)) out.push({ id: x.id, on: true });
    return out;
  }
  W.defaultSrcs = () => normSrcs([]);

  const S = () => {
    let s = V.settings.wave;
    if (!s || typeof s !== 'object') s = V.settings.wave = {};
    for (const k of Object.keys(DEF)) if (s[k] === undefined) s[k] = DEF[k];
    if (!Array.isArray(s.srcs) || s.srcs.length !== W.SRCS.length || s.srcs.some((x) => !x || !KIND[x.id])) s.srcs = normSrcs(s.srcs);
    if (!Array.isArray(s.genres)) s.genres = [];
    if (!Array.isArray(s.artists)) s.artists = [];
    return s;
  };
  W.settings = S;
  const D = () => {
    let d = V.lib.wave;
    if (!d || typeof d !== 'object') d = V.lib.wave = {};
    for (const k of ['stats', 'artists', 'bans']) if (!d[k] || typeof d[k] !== 'object') d[k] = {};
    return d;
  };
  const charOf = () => W.CHARS.find((c) => c.id === S().char) || W.CHARS[0];
  const actOf = () => W.ACTS.find((a) => a.id === S().act) || W.ACTS[0];
  const moodName = (id) => (W.moods().find((m) => m.id === id) || {}).name || '';
  W.summary = () => {
    const s = S();
    const parts = [charOf().name];
    if (s.mood !== 'any') parts.push(moodName(s.mood));
    if (s.act !== 'any') parts.push(actOf().name);
    if (s.lang !== 'any') parts.push((W.LANGS.find((l) => l.id === s.lang) || {}).name);
    if (parts.length === 1) parts.push('любое настроение');
    return parts.join(' · ');
  };

  // ---------- нормализация ----------
  const artistKey = (a) => V.norm(String(a || '').split(/,|&|\s+(?:feat\.?|ft\.?|x|и|and|при участии)\s+/i)[0]).replace(/[^a-zа-я0-9]+/g, ' ').trim();
  const titleKey = (t) => V.norm(String(t || '').replace(/\(.*?\)|\[.*?\]/g, '')).replace(/[^a-zа-я0-9]+/g, ' ').trim();
  const songKey = (t) => `${artistKey(t.artist)}|${titleKey(t.title)}`;
  // Ключ артиста нужен и главной (views.js): веса в D().artists хранятся именно под этой нормализацией.
  W.artistKey = artistKey;
  const cyr = (t) => /[а-яё]/i.test(`${t.title || ''} ${t.artist || ''}`);
  // «Русский»: кириллица в названии (без скобок с feat.) или у главного исполнителя.
  const ruMain = (t) => /[а-яё]/i.test(`${String(t.title || '').replace(/[([].*?[)\]]/g, '')} ${String(t.artist || '').split(/,|&| feat\.? | ft\.? | x /i)[0]}`);
  const isInstr = (t) => INSTR.test(`${t.title || ''} ${t.artist || ''} ${t.album || ''}`);
  const langOk = (t, lang, tag) => {
    if (lang === 'ru') return ruMain(t);
    if (lang === 'foreign') return !cyr(t);
    if (lang === 'instr') return isInstr(t) || tag === 'instr';
    return true;
  };
  W.isWave = () => !!(P().context && P().context.type === 'wave');
  const why = new Map();
  W.why = (t) => (t ? why.get(t.id) || '' : '');
  // Из какого источника волна взяла трек (id из W.SRCS).
  const srcOf = new Map();
  W.srcOf = (t) => (t ? srcOf.get(t.id) || '' : '');

  // ---------- обучение ----------
  const clampA = (x) => Math.max(-8, Math.min(10, x));
  function bumpArtist(t, d) {
    const k = artistKey(t && t.artist);
    if (!k) return;
    const A = D().artists;
    A[k] = Math.round(clampA((A[k] || 0) * 0.995 + d) * 100) / 100;
    const keys = Object.keys(A);
    if (keys.length > 2500) keys.sort((a, b) => Math.abs(A[a]) - Math.abs(A[b])).slice(0, keys.length - 2000).forEach((x) => delete A[x]);
  }
  function stat(t, field) {
    const st = D().stats;
    const e = st[t.id] || (st[t.id] = { p: 0, s: 0, t: 0 });
    e[field] = (e[field] || 0) + 1;
    e.t = Date.now();
    const keys = Object.keys(st);
    if (keys.length > 4000) keys.sort((a, b) => st[a].t - st[b].t).slice(0, keys.length - 3200).forEach((x) => delete st[x]);
  }
  const waveIds = new Set(); // треки, которые поставила волна (в этой сессии приложения)
  let session = null;
  V.bus.on('track-end', ({ track, played = 0, duration = 0, cause } = {}) => {
    if (!track) return;
    const inWave = waveIds.has(track.id);
    const full = cause === 'auto' || (duration > 0 && played >= Math.min(duration * 0.8, 150));
    const skip = cause === 'next' && played < 30;
    if (full) { stat(track, 'p'); bumpArtist(track, inWave ? 1 : 0.6); } else if (skip) { stat(track, 's'); bumpArtist(track, -(inWave ? 1.4 : 0.6) - (played < 8 ? 0.5 : 0)); }
    if (inWave && session) {
      const isNew = !V.lib.tracks[track.id];
      // Подстройка смелости волны на ходу: подряд пропускают новое — больше знакомого.
      if (skip && isNew) session.adapt = Math.min(0.3, session.adapt + 0.08);
      else if (full && isNew) session.adapt = Math.max(-0.2, session.adapt - 0.05);
      if (full) session.good.push(track);
    }
    if (full || skip) V.store.changed('wave', true);
  });
  V.bus.on('like', (id) => {
    const t = V.store.track(id) || (P().current && P().current.id === id ? P().current : null);
    if (!t) return;
    const liked = V.store.isLiked(id);
    bumpArtist(t, liked ? 2.5 : -1);
    V.store.changed('wave', true);
    // Лайк в волне: подстраиваемся под этот трек прямо сейчас.
    if (liked && W.isWave() && P().isCurrent(t) && session) {
      session.seeds.unshift({ t, w: 1.6 });
      fetchRadio(t, 1.6).then((n) => { if (n && W.isWave()) retune(false); });
    }
  });
  // Кольцевой импульс от обложки: «ещё такого» — волна разбегается в цвете обложки,
  // «не то» — схлопывается в центр. Плюс пружинный отклик самой обложки.
  W.fx = (kind) => {
    const hero = document.querySelector('.wv-hero');
    if (!hero) return;
    const ring = h('i', { class: `wv-pulse ${kind}`, 'aria-hidden': 'true' });
    ring.addEventListener('animationend', () => ring.remove());
    hero.appendChild(ring);
    const art = hero.querySelector('.wv-art');
    if (art) {
      // Инлайн-анимация, а не класс: иначе она навсегда перекрыла бы дыхание обложки
      // (конфликт animation на одном элементе). По окончании стиль очищается — дыхание возвращается.
      const name = kind === 'up' ? 'wvArtUp .62s cubic-bezier(.3,1.5,.4,1)' : 'wvArtDown .5s cubic-bezier(.5,0,.8,.4)';
      art.style.animation = 'none';
      void art.offsetWidth;
      art.style.animation = name;
      art.addEventListener('animationend', () => { art.style.animation = ''; }, { once: true });
    }
  };

  W.dislike = (t) => {
    if (!t) return;
    D().bans[t.id] = Date.now();
    const b = D().bans;
    const keys = Object.keys(b);
    if (keys.length > 1500) keys.sort((x, y) => b[x] - b[y]).slice(0, keys.length - 1200).forEach((x) => delete b[x]);
    bumpArtist(t, -3);
    stat(t, 's');
    V.store.changed('wave', true);
    if (pool) pool.delete(t.id);
    W.fx('down');
    if (P().isCurrent(t)) P().next(false, 'dislike');
    V.toast('Больше не будем ставить этот трек', { type: 'info', action: { label: 'Вернуть', fn: () => { delete D().bans[t.id]; bumpArtist(t, 3); V.store.changed('wave', true); V.toast('Трек снова может попасться в волне', { type: 'ok' }); } } });
    // Артист совсем не нравится — убираем его треки из очереди волны.
    if ((D().artists[artistKey(t.artist)] || 0) <= -5 && W.isWave()) {
      const k = artistKey(t.artist);
      const up = P().upcoming().filter((x) => artistKey(x.artist) !== k);
      if (up.length !== P().upcoming().length) P().replaceUpcoming(up);
    }
  };
  W.resetLearning = () => { V.lib.wave = { stats: {}, artists: {}, bans: {} }; V.store.changed('wave', true); V.bus.emit('wave'); };
  W.learned = () => { const d = D(); return { artists: Object.values(d.artists).filter((x) => Math.abs(x) >= 1).length, bans: Object.keys(d.bans).length, rated: Object.keys(d.stats).length }; };

  // ---------- кандидаты ----------
  let pool = null; // id -> { t, kind: fam|new|pop, why, tag, mood, rank, w }
  const keyIndex = () => {
    const m = new Map();
    for (const t of Object.values(V.lib.tracks)) if (t && t.title) m.set(songKey(t), t);
    return m;
  };
  function put(t, c) {
    if (!t || !t.id || D().bans[t.id]) return false;
    const have = pool.get(t.id);
    if (have) {
      if (c.src && have.srcs.has(c.src)) return false;
      if (c.src) have.srcs.add(c.src);
      // Трек пришёл из нескольких источников — он вероятнее подходит.
      have.w = Math.max(have.w || 0, c.w || 0) + 0.25;
      if (c.mood && !have.mood) have.mood = c.mood;
      if (c.tag && !have.tag) have.tag = c.tag;
      return false;
    }
    pool.set(t.id, { t, ...c, srcs: new Set(c.src ? [c.src] : []) });
    return true;
  }
  // ---------- приоритет источников ----------
  const enabledSrcs = () => S().srcs.filter((x) => x.on && KIND[x.id]).map((x) => x.id);
  W.enabledSrcs = enabledSrcs;
  W.state = () => S();
  // Доля каждого источника: наполовину — по характеру волны (знакомое / новое / популярное),
  // наполовину — по месту в списке. Источники без треков в расчёт не берутся.
  function shareMap(avail) {
    const ch = charOf();
    const adapt = session ? session.adapt : 0;
    const fam = Math.max(0, Math.min(0.95, ch.fam + adapt));
    const G = { fam, new: Math.max(0.03, 1 - fam - ch.pop), pop: ch.pop };
    const ranked = enabledSrcs();
    const base = new Map();
    ranked.forEach((id, i) => { if (!avail || avail.has(id)) base.set(id, Math.pow(0.78, i)); });
    let all = 0;
    const sumG = { fam: 0, new: 0, pop: 0 };
    for (const [id, b] of base) { all += b; sumG[KIND[id]] += b; }
    let gTot = 0;
    for (const g of Object.keys(G)) if (sumG[g] > 0) gTot += G[g];
    const ids = [...base.keys()];
    const raw = ids.map((id) => {
      const b = base.get(id);
      const g = KIND[id];
      const byChar = gTot > 0 ? (G[g] / gTot) * (b / sumG[g]) : 0;
      return 0.55 * byChar + 0.45 * (b / all);
    });
    // «Чем выше источник — тем больше треков»: доля не может быть больше, чем у источника выше
    // (характер волны лишь выравнивает соседей, но не переворачивает порядок).
    const blocks = [];
    for (const v of raw) {
      blocks.push({ s: v, n: 1 });
      while (blocks.length > 1 && blocks[blocks.length - 2].s / blocks[blocks.length - 2].n < blocks[blocks.length - 1].s / blocks[blocks.length - 1].n) {
        const b = blocks.pop();
        blocks[blocks.length - 1].s += b.s;
        blocks[blocks.length - 1].n += b.n;
      }
    }
    const out = new Map();
    let k = 0;
    for (const b of blocks) for (let j = 0; j < b.n; j++) out.set(ids[k++], b.s / b.n);
    return out;
  }
  // Есть ли сейчас из чего брать треки в каждом источнике (для подсказок в настройках).
  W.availability = () => {
    const s = S();
    const lib = V.lib;
    const seeds = lib.liked.length + lib.history.length + s.artists.length > 0;
    return {
      liked: lib.liked.length ? '' : 'Пока нет треков с лайком',
      playlists: lib.playlists.some((p) => p.items.length) ? '' : 'Плейлистов пока нет',
      local: lib.local.length ? '' : 'Файлы не добавлены',
      history: lib.history.length >= 5 ? '' : lib.history.length ? 'Пока мало прослушиваний' : 'История пока пуста',
      similar: seeds ? '' : 'Начнёт работать после первых лайков или с выбранными артистами',
      genres: s.genres.length ? '' : 'Жанры не выбраны',
      moods: s.mood !== 'any' || s.act !== 'any' || s.lang === 'instr' ? '' : 'Включится, когда выберете настроение или занятие',
      soundcloud: seeds ? '' : 'Начнёт работать после первых лайков или с выбранными артистами',
      charts: '',
    };
  };
  W.shares = () => {
    const av = W.availability();
    return shareMap(new Set(Object.keys(av).filter((k) => !av[k])));
  };
  function addFamiliar() {
    const likedAt = new Map(V.lib.liked.map((x) => [x.id, x.at]));
    const histAt = new Map(V.lib.history.map((x) => [x.id, x.at]));
    const on = new Set(enabledSrcs());
    const seen = new Set();
    const add = (t, why0, src) => {
      if (!t || t.src === 'url') return;
      if (seen.has(t.id)) { const c = pool.get(t.id); if (c) c.srcs.add(src); return; }
      seen.add(t.id);
      const st = D().stats[t.id];
      const aff = D().artists[artistKey(t.artist)] || 0;
      let w = likedAt.has(t.id) ? 1 : 0.4;
      if (st) w += Math.min(st.p, 8) * 0.08 - Math.min(st.s, 5) * 0.25;
      const reason = aff >= 4 ? `Вы часто слушаете ${String(t.artist || '').split(',')[0]}` : why0;
      if (!put(t, { kind: 'fam', src, why: reason, w, liked: likedAt.has(t.id), heard: histAt.get(t.id) || 0, added: likedAt.get(t.id) || 0 })) {
        const c = pool.get(t.id);
        if (c) c.srcs.add(src);
      }
    };
    if (on.has('liked')) for (const x of V.lib.liked) add(V.lib.tracks[x.id], 'Из ваших любимых', 'liked');
    if (on.has('playlists')) for (const p of V.lib.playlists) for (const x of p.items) add(V.lib.tracks[x.id], `Из плейлиста «${p.name}»`, 'playlists');
    if (on.has('local')) for (const x of V.lib.local) add(V.lib.tracks[x.id], 'Из ваших файлов', 'local');
    if (on.has('history')) for (const x of V.lib.history) add(V.lib.tracks[x.id], 'Вы недавно слушали', 'history');
  }
  function fromYtm(it, idx) {
    const known = idx.get(songKey(it));
    if (known) return known;
    return { id: `ytm:${it.ytId}`, src: 'meta', origin: 'ytmusic', ytId: it.ytId, title: it.title, artist: it.artist, album: it.album || '', duration: it.duration || 0, cover: it.cover || '', link: it.link };
  }
  const short = (t) => `${String(t.artist || '').split(',')[0]}`;
  const seedKey = (seed) => seed.ytId || (V.store.matchOf(seed) || {}).ytId || songKey(seed);
  async function fetchRadio(seed, w = 1) {
    if (!seed || !pool) return 0;
    const ytId = seed.ytId || (V.store.matchOf(seed) || {}).ytId;
    const key = seedKey(seed);
    if (session && session.fetched.has(`r|${key}`)) return 0;
    if (session) session.fetched.add(`r|${key}`);
    const byArtist = !seed.title; // артист из быстрой настройки
    const ak = artistKey(seed.artist);
    try {
      const r = await V.api('ytmRadio', ytId ? { videoId: ytId } : { query: byArtist ? seed.artist : `${short(seed)} ${seed.title}` });
      if (!pool) return 0;
      const idx = keyIndex();
      let n = 0;
      (r.tracks || []).forEach((it, i) => {
        const t = fromYtm(it, idx);
        if (!byArtist && songKey(t) === songKey(seed)) return;
        const fam = !!V.lib.tracks[t.id];
        const why0 = byArtist ? (artistKey(t.artist) === ak ? `Вы отметили ${seed.artist}` : `Похоже на ${seed.artist}`) : `Похоже на ${short(seed)} — «${seed.title}»`;
        if (put(t, { kind: fam ? 'fam' : 'new', src: 'similar', why: fam ? 'Из ваших любимых' : why0, rank: i, w, seed: seed.id })) n++;
      });
      V.store.see([...pool.values()].map((c) => c.t).filter((t) => !V.lib.tracks[t.id]));
      return n;
    } catch { return 0; }
  }
  async function fetchMood(names, tag, reason, w = 0.8, src = 'moods') {
    if (!names || !names.length || !pool) return 0;
    const key = `m|${names.join(',')}|${session ? session.moodRound : 0}`;
    if (session && session.fetched.has(key)) return 0;
    if (session) session.fetched.add(key);
    try {
      const r = await V.api('ytmMood', { names, count: 2 });
      if (!pool) return 0;
      const idx = keyIndex();
      let n = 0;
      (r.tracks || []).forEach((it, i) => {
        const t = fromYtm(it, idx);
        if (put(t, { kind: V.lib.tracks[t.id] ? 'fam' : 'new', src, why: reason, rank: i, w, mood: tag && tag !== 'instr' ? tag : null, tag })) n++;
      });
      return n;
    } catch { return 0; }
  }
  async function fetchPopular() {
    if (!pool || (session && session.fetched.has('pop'))) return 0;
    if (session) session.fetched.add('pop');
    const one = async (kind, why0, w) => {
      try {
        const list = await V.api('chart', { kind });
        if (!pool || !Array.isArray(list)) return 0;
        V.store.see(list);
        let n = 0;
        list.forEach((t, i) => { if (put(t, { kind: V.lib.tracks[t.id] ? 'fam' : 'pop', src: 'charts', why: why0, rank: i, w })) n++; });
        return n;
      } catch { return 0; }
    };
    const [a, b] = await Promise.all([one('week', 'Популярное сейчас', 0.6), one('new', 'Новинка', 0.45)]);
    return a + b;
  }
  // Любимые жанры: подборки YouTube Music, а для жанров, которых там нет (и для русской музыки), — Зайцев.нет.
  async function fetchGenres() {
    const ids = S().genres.filter((id) => genreOf(id));
    if (!ids.length || !pool) return 0;
    const round = session ? session.moodRound : 0;
    const pick = ids.slice().sort(() => Math.random() - 0.5).slice(0, 2);
    const jobs = pick.map(async (id) => {
      const g = genreOf(id);
      const why0 = `Жанр «${g.name}»`;
      let n = 0;
      if (GENRE_YTM[id]) n += await fetchMood([GENRE_YTM[id]], null, why0, 0.85, 'genres');
      if (!GENRE_YTM[id] || S().lang === 'ru') {
        const key = `g|${id}|${round}`;
        if (session && session.fetched.has(key)) return n;
        if (session) session.fetched.add(key);
        try {
          const list = await V.api('genre', { name: id, page: 1 + (round % 3) });
          if (!pool || !Array.isArray(list)) return n;
          V.store.see(list);
          list.forEach((t, i) => { if (put(t, { kind: V.lib.tracks[t.id] ? 'fam' : 'new', src: 'genres', why: why0, rank: i, w: 0.75 })) n++; });
        } catch {}
      }
      return n;
    });
    const r = await Promise.all(jobs);
    return r.reduce((a, x) => a + x, 0);
  }
  // SoundCloud: похожие треки к треку или артисту.
  async function fetchSoundcloud(seed, w = 0.85) {
    if (!seed || !pool) return 0;
    const key = `sc|${seedKey(seed)}`;
    if (session && session.fetched.has(key)) return 0;
    if (session) session.fetched.add(key);
    try {
      const r = await V.api('scRelated', seed.title ? { track: V.store.clean(seed) } : { query: seed.artist });
      if (!pool || !r) return 0;
      const idx = keyIndex();
      const about = seed.title ? `«${seed.title}»` : seed.artist;
      let n = 0;
      const fresh = [];
      (r.tracks || []).forEach((t0, i) => {
        if (!t0 || !t0.id || (t0.duration && (t0.duration < 70 || t0.duration > 900))) return;
        const t = idx.get(songKey(t0)) || t0;
        if (seed.title && songKey(t) === songKey(seed)) return;
        const fam = !!V.lib.tracks[t.id];
        if (!fam) fresh.push(t);
        if (put(t, { kind: fam ? 'fam' : 'new', src: 'soundcloud', why: fam ? 'Из ваших любимых' : `SoundCloud: похоже на ${about}`, rank: i, w, seed: seed.id })) n++;
      });
      V.store.see(fresh);
      return n;
    } catch { return 0; }
  }
  // Семена для радио: что нравится больше всего (с долей случайности, чтобы волна не повторялась).
  function pickSeeds(n) {
    const out = [];
    if (session) for (const s of session.seeds) if (out.length < n && !session.fetched.has(`r|${s.t.ytId || (V.store.matchOf(s.t) || {}).ytId || songKey(s.t)}`)) out.push(s);
    if (session && session.good.length && out.length < n) {
      const g = session.good[session.good.length - 1];
      out.push({ t: g, w: 1.2 });
    }
    const lang = S().lang;
    const cand = V.likedTracks().filter((t) => lang === 'any' || lang === 'instr' || langOk(t, lang));
    const scored = cand.map((t, i) => {
      const aff = D().artists[artistKey(t.artist)] || 0;
      const fresh = Math.max(0, 1 - i / 60);
      return { t, s: aff * 0.3 + fresh + Math.random() * 1.6 };
    }).sort((a, b) => b.s - a.s);
    const usedArtists = new Set(out.map((s) => artistKey(s.t.artist)));
    for (const x of scored) {
      if (out.length >= n) break;
      const k = artistKey(x.t.artist);
      if (usedArtists.has(k)) continue;
      usedArtists.add(k);
      out.push({ t: x.t, w: 1 });
    }
    if (out.length < n) for (const x of V.historyTracks().slice(0, 20)) { if (out.length >= n) break; if (!out.some((s) => s.t.id === x.id)) out.push({ t: x, w: 0.8 }); }
    // Артисты, отмеченные в быстрой настройке: главные семена, пока медиатека пуста, потом — для разнообразия.
    const arts = S().artists.filter((a) => !usedArtists.has(artistKey(a)));
    if (arts.length && (out.length < n || Math.random() < 0.35)) {
      const fresh = arts.map((a) => ({ id: `artist:${artistKey(a)}`, artist: a, title: '' }))
        .filter((t) => !session || !session.fetched.has(`r|${seedKey(t)}`))
        .sort(() => Math.random() - 0.5);
      const room = Math.max(1, n - out.length);
      for (const t of fresh.slice(0, room)) out.push({ t, w: 1 });
    }
    return out.slice(0, Math.max(n, out.length > n ? n + 1 : n));
  }
  async function fetchNetwork({ seedsN = 2 } = {}) {
    if (!pool) return 0;
    const s = S();
    const on = new Set(enabledSrcs());
    const jobs = [];
    const seeds = pickSeeds(session && session.seed ? 1 : seedsN);
    if (on.has('similar')) {
      if (session && session.seed) jobs.push(fetchRadio(session.seed, 2));
      for (const sd of seeds) jobs.push(fetchRadio(sd.t, sd.w));
    }
    if (on.has('soundcloud')) {
      const sc = session && session.seed ? session.seed : (seeds[0] && seeds[0].t);
      if (sc) jobs.push(fetchSoundcloud(sc, session && session.seed ? 1.4 : 0.85));
    }
    if (on.has('moods')) {
      if (s.mood !== 'any') jobs.push(fetchMood(MOOD_YTM[s.mood], s.mood, `Под настроение «${moodName(s.mood)}»`, 1));
      const act = actOf();
      if (act.ytm) jobs.push(fetchMood(act.ytm, act.moods && act.moods[0], `Для занятия «${act.name}»`, 0.9));
      if (s.lang === 'instr') jobs.push(fetchMood(INSTR_YTM, 'instr', 'Музыка без слов', 1));
    }
    if (on.has('genres') && s.genres.length) jobs.push(fetchGenres());
    if (on.has('charts')) jobs.push(fetchPopular());
    if (!jobs.length) return 0;
    const r = await Promise.allSettled(jobs);
    return r.reduce((a, x) => a + (x.status === 'fulfilled' ? x.value || 0 : 0), 0);
  }

  // ---------- выбор следующих треков ----------
  const gumbel = () => -Math.log(-Math.log(Math.random() * 0.999 + 0.0005));
  function score(c, s, implied) {
    const t = c.t;
    let x = (c.w || 0) * 0.9;
    const aff = D().artists[artistKey(t.artist)] || 0;
    x += Math.max(-6, Math.min(8, aff)) * 0.32;
    const st = D().stats[t.id];
    if (st) x += Math.min(st.p, 10) * 0.06 - Math.min(st.s, 6) * 0.45;
    if (c.rank !== undefined) x += Math.max(0, 1 - c.rank / 50) * 0.9;
    if (c.liked) x += 0.5;
    // Недавно звучало — пусть отдохнёт.
    const heard = c.heard || (st && st.t) || 0;
    const ago = Date.now() - heard;
    if (heard && ago < 3 * 3600e3) x -= 3;
    else if (heard && ago < 24 * 3600e3) x -= 1;
    // Настроение: метка подборки YouTube Music, ручная отметка или анализ звука.
    if (s.mood !== 'any') {
      const ms = AN().moodsOf(t);
      if (!ms.length && c.mood) ms.push(c.mood);
      if (ms[0] === s.mood) x += 2.4;
      else if (ms.includes(s.mood)) x += 1.6;
      else if (ms.length) x -= c.mood === s.mood ? 0 : 2.2;
      else {
        const sc = AN().scores(t);
        x += (sc[s.mood] || 0) > 0.5 ? 0.6 : -0.7;
      }
    } else if (implied && implied.length) {
      const ms = AN().moodsOf(t);
      if (!ms.length && c.mood) ms.push(c.mood);
      if (ms.some((m) => implied.includes(m))) x += 1.2;
      else if (ms.length) x -= 0.6;
    }
    if (c.tag && (c.tag === s.mood || c.tag === s.act)) x += 0.8;
    // Плавная энергия: без резких скачков от тихого к громкому.
    if (lastEnergy !== null) {
      const f = AN().get(t);
      if (f) x -= Math.max(0, Math.abs(f.e - lastEnergy) - 0.3) * 2;
    }
    return x;
  }
  let lastEnergy = null;
  function makeBatch(n, { exclude = new Set(), recent = [] } = {}) {
    if (!pool) return [];
    const s = S();
    const implied = actOf().moods || null;
    const played = session ? session.played : new Set();
    const order = enabledSrcs();
    // Каждый трек попадает в «корзину» самого приоритетного из своих источников.
    const buckets = {};
    for (const c of pool.values()) {
      if (played.has(c.t.id) || exclude.has(c.t.id) || D().bans[c.t.id] || P().isCurrent(c.t)) continue;
      if (!langOk(c.t, s.lang, c.tag)) continue;
      if ((D().artists[artistKey(c.t.artist)] || 0) <= -6) continue;
      const b = order.find((id) => c.srcs && c.srcs.has(id));
      if (!b) continue;
      (buckets[b] || (buckets[b] = [])).push({ c, s: score(c, s, implied) });
    }
    for (const k of Object.keys(buckets)) buckets[k].sort((a, b) => b.s - a.s);
    const want = Object.fromEntries(shareMap(new Set(Object.keys(buckets))));
    // Волна по треку: похожее на него — главное.
    if (session && session.seed) {
      for (const k of ['similar', 'soundcloud']) if (want[k] !== undefined) want[k] += k === 'similar' ? 0.45 : 0.2;
      const tot = Object.values(want).reduce((a, x) => a + x, 0) || 1;
      for (const k of Object.keys(want)) want[k] /= tot;
    }
    const got = {};
    for (const k of Object.keys(buckets)) got[k] = 0;
    const out = [];
    const recentA = recent.map((t) => artistKey(t.artist));
    const seenSongs = new Set(recent.map(songKey));
    for (let i = 0; i < n; i++) {
      // Какой «корзины» сейчас больше всего не хватает до заданной доли.
      const avail = Object.keys(buckets).filter((k) => buckets[k].length && want[k] > 0);
      if (!avail.length) break;
      const total = out.length + 1;
      avail.sort((a, b) => (want[b] * total - got[b]) - (want[a] * total - got[a]) + (Math.random() - 0.5) * 0.6);
      const k = avail[0];
      const list = buckets[k];
      let best = -1;
      let bestS = -Infinity;
      for (let j = 0; j < Math.min(list.length, 40); j++) {
        const it = list[j];
        if (seenSongs.has(songKey(it.c.t))) continue;
        const a = artistKey(it.c.t.artist);
        const last = recentA.lastIndexOf(a);
        const dist = last < 0 ? 99 : recentA.length - last;
        const pen = dist <= 2 ? 4 : dist <= 5 ? 1.3 : 0;
        const v = it.s - pen + gumbel() * 0.7;
        if (v > bestS) { bestS = v; best = j; }
      }
      if (best < 0) { buckets[k] = []; i--; continue; }
      const [it] = list.splice(best, 1);
      got[k]++;
      it.c.bucket = k;
      out.push(it.c);
      recentA.push(artistKey(it.c.t.artist));
      seenSongs.add(songKey(it.c.t));
      const f = AN().get(it.c.t);
      if (f) lastEnergy = f.e;
    }
    for (const c of out) { why.set(c.t.id, c.why || ''); srcOf.set(c.t.id, c.bucket); waveIds.add(c.t.id); }
    if (why.size > 3000) for (const k of [...why.keys()].slice(0, 1000)) { why.delete(k); srcOf.delete(k); }
    return out.map((c) => c.t);
  }

  // ---------- запуск и пополнение ----------
  const ctx = () => (session && session.seed
    ? { type: 'wave', key: 'wave', name: `Моя волна по треку «${session.seed.title}»`, seed: session.seed.id }
    : { type: 'wave', key: 'wave', name: 'Моя волна' });
  W.loading = false;
  const setLoading = (on) => { W.loading = on; V.bus.emit('wave'); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function newSession(seed) {
    session = { seed: seed || null, seeds: [], good: [], played: new Set(), fetched: new Set(), adapt: 0, moodRound: 0 };
    pool = new Map();
    lastEnergy = null;
    addFamiliar();
  }
  W.start = async ({ seed = null } = {}) => {
    if (W.loading) return;
    setLoading(true);
    try {
      newSession(seed);
      const net = fetchNetwork();
      const famCount = [...pool.values()].filter((c) => c.kind === 'fam').length;
      const famFirst = !seed && famCount >= 3 && charOf().fam + (session.adapt || 0) >= 0.3;
      if (!famFirst) await Promise.race([net, sleep(seed ? 7000 : 6000)]);
      let batch = makeBatch(famFirst ? 2 : 10, { recent: seed ? [seed] : [] });
      if (seed) { batch = [seed, ...batch]; waveIds.add(seed.id); why.set(seed.id, 'С этого трека началась волна'); }
      if (!batch.length) { await net; batch = makeBatch(10); }
      if (!batch.length) {
        V.toast('Волне пока не из чего выбирать: добавьте треки в «Любимое» или проверьте интернет', { type: 'info' });
        session = null; pool = null;
        return;
      }
      V.store.see(batch);
      P().playList(batch, 0, ctx());
      net.then(() => { if (W.isWave()) retune(true); });
    } finally {
      setLoading(false);
    }
  };
  W.toggle = () => {
    if (W.isWave() && P().current) { P().toggle(); return; }
    W.start();
  };
  W.startFrom = (t) => { if (t) W.start({ seed: t }); };
  // Пересобрать очередь: после изменения настроек, лайка или когда подоспели рекомендации.
  function retune(quiet = true) {
    if (!W.isWave() || !pool) return;
    const nx = P().nextTrack();
    const prep = P().prepared && P().prepared();
    const keepFirst = nx && prep && prep.track && prep.track.id === nx.id && !P().manual.length ? [nx] : [];
    const recent = [...P().order.slice(Math.max(0, P().pos - 4), P().pos + 1).map((i) => P().queue[i]), ...keepFirst].filter(Boolean);
    const batch = makeBatch(10, { exclude: new Set(keepFirst.map((t) => t.id)), recent });
    if (!batch.length && !keepFirst.length) return;
    V.store.see(batch);
    P().replaceUpcoming([...keepFirst, ...batch]);
    if (!quiet) V.toast('Волна подстроилась', { type: 'ok' });
  }
  W.retune = retune;
  let refilling = false;
  async function refill() {
    if (refilling || !W.isWave()) return;
    const left = P().order.length - P().pos - 1;
    if (left >= 4) return;
    refilling = true;
    try {
      if (!session) newSession(null);
      const fresh = [...pool.values()].filter((c) => !session.played.has(c.t.id) && c.kind !== 'fam').length;
      if (fresh < 15) { session.moodRound++; await fetchNetwork({ seedsN: 2 }); }
      const recent = P().order.slice(Math.max(0, P().pos - 5)).map((i) => P().queue[i]).filter(Boolean);
      const batch = makeBatch(10, { exclude: new Set(recent.map((t) => t.id)), recent });
      if (batch.length && W.isWave()) { V.store.see(batch); P().append(batch); }
    } finally { refilling = false; }
  }
  V.bus.on('np', ({ track } = {}) => {
    if (!W.isWave() || !track) return;
    if (!session) newSession(null);
    session.played.add(track.id);
    waveIds.add(track.id);
    const f = AN().get(track);
    if (f) lastEnergy = f.e;
    setTimeout(refill, 1500);
    V.bus.emit('wave');
  });

  // ---------- настройки ----------
  const retuneSoon = V.debounce(() => {
    if (!W.isWave()) return;
    if (session) session.moodRound++;
    if (pool) addFamiliar(); // могли включить источники из медиатеки
    setLoading(true);
    fetchNetwork().then(() => { setLoading(false); retune(false); }, () => setLoading(false));
  }, 450);
  W.set = (patch) => {
    Object.assign(S(), patch);
    V.store.saveSettings();
    V.bus.emit('wave');
    if (W.isWave()) retuneSoon();
  };

  // ---------- редакторы настроек: окно волны, раздел настроек и быстрая настройка ----------
  const chipGroup = (list, cur, onPick, opts = {}) => h('div', { class: 'wv-chips', role: 'radiogroup', 'aria-label': opts.label || null },
    list.map((x) => h('button', {
      class: `wv-chip ${cur === x.id ? 'on' : ''}`, role: 'radio', 'aria-checked': cur === x.id ? 'true' : 'false',
      style: x.color && x.id !== 'any' ? { '--mc': x.color } : null,
      onclick: () => onPick(x.id),
    }, opts.icons && x.ic ? icon(x.ic, 16) : null, x.name)));
  W.chipGroup = chipGroup;

  // «Откуда брать треки»: порядок — приоритет. Перетаскивание за ручку, стрелки, переключатели.
  W.sourcesEditor = ({ onChange } = {}) => {
    const el = h('div', { class: 'wsrc', role: 'list', 'aria-label': 'Откуда брать треки' });
    let self = false;
    const commit = (list) => { self = true; try { W.set({ srcs: list }); } finally { self = false; } if (onChange) onChange(); };
    // После перерисовки фокус остаётся на той же кнопке той же строки.
    const focusOf = () => {
      const a = document.activeElement;
      if (!a || !el.contains(a)) return null;
      const row = a.closest('.wsrc-row');
      return row ? { id: row.dataset.id, k: a.dataset.k || '' } : null;
    };
    const render = (want) => {
      const f = want || focusOf();
      const s = S();
      const av = W.availability();
      const sh = W.shares();
      V.clear(el);
      s.srcs.forEach((x, i) => {
        const info = W.srcInfo(x.id);
        const hint = x.on ? av[x.id] : '';
        const pct = x.on && sh.has(x.id) ? Math.max(1, Math.round(sh.get(x.id) * 100)) : null;
        const move = (d) => {
          const list = S().srcs.map((y) => ({ ...y }));
          const j = i + d;
          if (j < 0 || j >= list.length) return;
          [list[i], list[j]] = [list[j], list[i]];
          commit(list);
          const k = d < 0 ? (j === 0 ? 'down' : 'up') : (j === list.length - 1 ? 'up' : 'down');
          render({ id: x.id, k });
        };
        const up = h('button', { class: 'icon-btn wsrc-mv', 'data-k': 'up', 'aria-label': `Выше: ${info.name}`, 'data-tip': 'Выше', disabled: i === 0, onclick: () => move(-1) }, icon('up', 18));
        const down = h('button', { class: 'icon-btn wsrc-mv', 'data-k': 'down', 'aria-label': `Ниже: ${info.name}`, 'data-tip': 'Ниже', disabled: i === s.srcs.length - 1, onclick: () => move(1) }, icon('down', 18));
        const sw = ui().switch(x.on, (on) => {
          const list = S().srcs.map((y) => (y.id === x.id ? { ...y, on } : { ...y }));
          if (!list.some((y) => y.on)) { V.toast('Хотя бы один источник должен остаться включённым', { type: 'info' }); render({ id: x.id, k: 'sw' }); return; }
          commit(list);
          render({ id: x.id, k: 'sw' });
        }, `Источник «${info.name}»`);
        sw.dataset.k = 'sw';
        const row = h('div', { class: `wsrc-row ${x.on ? '' : 'off'} ${hint ? 'idle' : ''}`, role: 'listitem', 'data-id': x.id, 'aria-label': `${i + 1}. ${info.name}${pct !== null ? `, около ${pct}%` : x.on ? '' : ', выключено'}` },
          h('div', { class: 'wsrc-grip', 'aria-hidden': 'true', 'data-tip': 'Перетащите, чтобы поменять порядок' }, icon('grip', 18)),
          h('div', { class: 'wsrc-n' }, i + 1),
          h('div', { class: 'wsrc-ic' }, icon(info.ic, 18)),
          h('div', { class: 'wsrc-txt' }, h('div', { class: 't' }, info.name), h('div', { class: 'd' }, x.on ? hint || info.desc : 'Выключено — волна не берёт отсюда треки')),
          h('div', { class: 'wsrc-pct', title: pct !== null ? 'Примерная доля в волне' : null }, pct !== null ? `≈ ${pct}%` : ''),
          h('div', { class: 'wsrc-moves' }, up, down),
          sw);
        el.append(row);
        if (f && f.id === x.id) {
          const tgt = f.k === 'sw' ? sw : f.k === 'up' ? (up.disabled ? down : up) : f.k === 'down' ? (down.disabled ? up : down) : null;
          if (tgt) setTimeout(() => { if (tgt.isConnected) tgt.focus(); }, 0);
        }
      });
    };
    // Доли зависят и от других настроек (настроение, жанры, артисты) — обновляемся сами.
    let mounted = false;
    const off = V.bus.on('wave', () => {
      if (!el.isConnected) { if (mounted) off(); return; }
      mounted = true;
      if (!self && !el.classList.contains('dragging')) render();
    });
    // Перетаскивание: строка едет за курсором, соседи плавно расступаются.
    el.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.wsrc-grip');
      if (!grip || e.button !== 0) return;
      const row = grip.closest('.wsrc-row');
      e.preventDefault();
      V.hideTip && V.hideTip();
      const startY = e.clientY;
      const before = S().srcs.map((x) => x.id).join();
      let shift = 0;
      row.classList.add('drag');
      el.classList.add('dragging');
      const flip = (node, top0) => {
        const d = top0 - node.getBoundingClientRect().top;
        if (!d) return;
        node.style.transition = 'none';
        node.style.transform = `translateY(${d}px)`;
        void node.offsetHeight;
        node.style.transition = 'transform .18s cubic-bezier(.2, .7, .2, 1)';
        node.style.transform = '';
      };
      const onMove = (ev) => {
        const dy = ev.clientY - startY;
        let off = dy - shift;
        const next = row.nextElementSibling;
        const prev = row.previousElementSibling;
        if (next && off > next.offsetHeight / 2) {
          const t0 = row.offsetTop;
          const n0 = next.getBoundingClientRect().top;
          el.insertBefore(next, row);
          shift += row.offsetTop - t0;
          flip(next, n0);
        } else if (prev && off < -prev.offsetHeight / 2) {
          const t0 = row.offsetTop;
          const p0 = prev.getBoundingClientRect().top;
          el.insertBefore(row, prev);
          shift += row.offsetTop - t0;
          flip(prev, p0);
        }
        off = dy - shift;
        row.style.transform = `translateY(${off}px)`;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        row.style.transition = 'transform .18s cubic-bezier(.2, .7, .2, 1)';
        row.style.transform = '';
        setTimeout(() => {
          row.classList.remove('drag');
          el.classList.remove('dragging');
          const ids = [...el.children].map((r) => r.dataset.id);
          const on = new Map(S().srcs.map((x) => [x.id, x.on]));
          if (ids.join() !== before) commit(ids.map((id) => ({ id, on: on.get(id) !== false })));
          render();
        }, 190);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
    render();
    el.refresh = () => { if (!el.classList.contains('dragging')) render(); };
    return el;
  };

  // Любимые жанры и исполнители.
  const mixLists = (a, b) => { const out = []; for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); } return out; };
  W.tasteEditor = ({ onChange } = {}) => {
    const el = h('div', { class: 'wtaste' });
    const render = (focusInput) => {
      const s = S();
      V.clear(el);
      const gset = new Set(s.genres);
      const genres = h('div', { class: 'wv-chips', role: 'group', 'aria-label': 'Любимые жанры' }, W.genres().map((g) => h('button', {
        class: `wv-chip ${gset.has(g.id) ? 'on' : ''}`, style: { '--mc': g.color }, 'aria-pressed': gset.has(g.id) ? 'true' : 'false',
        onclick: () => { W.set({ genres: gset.has(g.id) ? S().genres.filter((x) => x !== g.id) : [...S().genres, g.id] }); if (onChange) onChange(); render(); },
      }, gset.has(g.id) ? icon('check', 16) : null, g.name)));
      const aset = new Set(s.artists.map(artistKey));
      const addA = (name) => {
        const a = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (!a || aset.has(artistKey(a))) { render(true); return; }
        if (S().artists.length >= 40) { V.toast('Хватит и сорока артистов — остальное волна узнает сама', { type: 'info' }); return; }
        W.set({ artists: [...S().artists, a] });
        if (onChange) onChange();
        render(true);
      };
      const input = h('input', { class: 'input wtaste-in', placeholder: 'Другой исполнитель…', maxlength: 60, 'aria-label': 'Добавить исполнителя', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addA(input.value); } } });
      const lang = s.lang;
      const pool0 = lang === 'foreign' ? [...W.ARTISTS.foreign, ...W.ARTISTS.ru] : lang === 'ru' ? [...W.ARTISTS.ru, ...W.ARTISTS.foreign] : mixLists(W.ARTISTS.ru, W.ARTISTS.foreign);
      const sugg = pool0.filter((a) => !aset.has(artistKey(a))).slice(0, 20);
      el.append(
        h('div', { class: 'wv-grp' }, h('div', { class: 'wv-h' }, 'Любимые жанры'), genres),
        h('div', { class: 'wv-grp' }, h('div', { class: 'wv-h' }, 'Любимые исполнители'),
          s.artists.length ? h('div', { class: 'wv-chips' }, s.artists.map((a) => h('span', { class: 'wv-chip on art' }, a,
            h('button', { class: 'x', 'aria-label': `Убрать ${a}`, onclick: () => { W.set({ artists: S().artists.filter((x) => x !== a) }); if (onChange) onChange(); render(); } }, icon('close', 14))))) : null,
          h('div', { class: 'wtaste-add' }, input, h('button', { class: 'btn btn-outline btn-sm', onclick: () => addA(input.value) }, icon('plus', 16), 'Добавить')),
          sugg.length ? h('div', { class: 'wv-chips sugg' }, sugg.map((a) => h('button', { class: 'wv-chip ghost', onclick: () => addA(a) }, icon('plus', 14), a))) : null));
      if (focusInput) setTimeout(() => input.focus(), 0);
    };
    render();
    return el;
  };
  W.tasteSummary = () => {
    const s = S();
    const g = s.genres.map((id) => (genreOf(id) || {}).name).filter(Boolean);
    const parts = [];
    if (g.length) parts.push(`Жанры: ${g.slice(0, 4).join(', ')}${g.length > 4 ? ` и ещё ${g.length - 4}` : ''}`);
    if (s.artists.length) parts.push(`Артисты: ${s.artists.slice(0, 3).join(', ')}${s.artists.length > 3 ? ` и ещё ${s.artists.length - 3}` : ''}`);
    return parts.join(' · ') || 'Не выбраны — волна узнаёт вкус по лайкам и прослушиваниям';
  };

  const learnBox = (rerender) => {
    const L = W.learned();
    return h('div', { class: 'wv-learn' },
      icon('sparkle', 20),
      h('div', null,
        h('div', { class: 't' }, L.artists ? `Волна знает ваш вкус: ${L.artists} ${V.plural(L.artists, ['артист', 'артиста', 'артистов'])}, ${L.rated} ${V.plural(L.rated, ['оценка', 'оценки', 'оценок'])}` : 'Волна учится на ваших прослушиваниях'),
        h('div', { class: 'd' }, 'Дослушали трек — таких станет больше. Пропустили в первые секунды или нажали «Не нравится» — меньше. Лайк сразу подстраивает очередь.')),
      h('button', { class: 'btn btn-ghost btn-sm', disabled: !L.rated && !L.artists && !L.bans, onclick: async () => { if (await ui().confirm({ title: 'Сбросить обучение?', text: 'Волна забудет, что вы пропускали и дослушивали. Лайки и плейлисты останутся.', ok: 'Сбросить' })) { W.resetLearning(); rerender(); } } }, 'Сбросить'));
  };

  W.open = (tab) => {
    if (typeof tab !== 'string') tab = 'mix';
    if (ui().topModal() && ui().topModal().el.classList.contains('wave-modal')) return;
    const md = ui().modal({ title: 'Настроить «Мою волну»', wide: true, label: 'Настройки «Моей волны»' });
    md.el.classList.add('wave-modal');
    const TABS = [['mix', 'Подбор'], ['src', 'Откуда брать треки'], ['taste', 'Ваш вкус']];
    const render = () => {
      const s = S();
      const tabs = h('div', { class: 'eq-seg wv-tabs', role: 'tablist', 'aria-label': 'Разделы настроек волны' }, TABS.map(([id, name]) => h('button', {
        class: `seg-b ${tab === id ? 'on' : ''}`, role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', onclick: () => { tab = id; render(); },
      }, name)));
      let body;
      const isDefSrc = () => JSON.stringify(S().srcs) === JSON.stringify(W.defaultSrcs());
      const resetSrc = h('button', { class: 'btn btn-ghost', disabled: isDefSrc(), onclick: () => { W.set({ srcs: W.defaultSrcs() }); render(); } }, 'Вернуть как было');
      if (tab === 'src') {
        body = [
          h('p', { class: 'wv-d' }, 'Чем выше источник, тем больше из него треков в волне. Тяните за ручку или нажимайте стрелки, ненужное — выключите.'),
          W.sourcesEditor({ onChange: () => { resetSrc.disabled = isDefSrc(); } }),
          h('p', { class: 'wv-d' }, 'Где искать и откуда воспроизводить найденные треки, задаётся в «Настройках» → «Источники музыки».'),
        ];
      } else if (tab === 'taste') {
        body = [W.tasteEditor(), learnBox(render)];
      } else {
        const pick = (key) => (id) => { W.set({ [key]: id }); render(); };
        body = [
          h('div', { class: 'wv-grp' }, h('div', { class: 'wv-h' }, 'Характер'), chipGroup(W.CHARS, s.char, pick('char'), { label: 'Характер' }), h('div', { class: 'wv-d' }, charOf().desc)),
          h('div', { class: 'wv-grp' }, h('div', { class: 'wv-h' }, 'Настроение'), chipGroup(W.moods(), s.mood, pick('mood'), { icons: true, label: 'Настроение' })),
          h('div', { class: 'wv-grp' }, h('div', { class: 'wv-h' }, 'Занятие'), chipGroup(W.ACTS, s.act, pick('act'), { label: 'Занятие' })),
          h('div', { class: 'wv-grp' }, h('div', { class: 'wv-h' }, 'Язык'), chipGroup(W.LANGS, s.lang, pick('lang'), { label: 'Язык' })),
        ];
      }
      md.setBody(tabs, ...body);
      const isDef = s.char === DEF.char && s.mood === DEF.mood && s.act === DEF.act && s.lang === DEF.lang;
      md.setFoot(
        tab === 'mix' ? h('button', { class: 'btn btn-ghost', disabled: isDef, onclick: () => { W.set({ ...DEF }); render(); } }, 'Сбросить настройки')
          : tab === 'src' ? resetSrc
            : null,
        h('div', { class: 'spacer' }),
        W.isWave()
          ? h('button', { class: 'btn btn-white', onclick: () => md.close() }, 'Готово')
          : h('button', { class: 'btn btn-primary', onclick: () => { md.close(); W.start(); } }, icon('play', 18), 'Слушать волну'));
    };
    render();
  };

  // ---------- «Моя волна» на главной: без карточки, прямо на фоне страницы ----------
  // «Ещё такого»: как лайк для волны, но без лайка — трек становится зерном, артист выше, очередь перестраивается.
  W.more = (t) => {
    if (!t || !W.isWave() || !session) return;
    W.fx('up');
    bumpArtist(t, 2);
    V.store.changed('wave', true);
    session.seeds.unshift({ t, w: 1.8 });
    V.toast('Волна запомнила: больше такого', { type: 'ok' });
    Promise.all([fetchRadio(t, 1.8).catch(() => 0), fetchSoundcloud(t, 1.2).catch(() => 0)])
      .then(([a, b]) => { if ((a || b) && W.isWave()) retune(true); });
  };

  // Настроение — один ряд из четырёх; повторное касание снимает. Касание включает волну, если она молчит.
  W.MOOD_ROW = [
    { id: 'calm', name: 'Спокойно' },
    { id: 'energetic', name: 'Бодро' },
    { id: 'sad', name: 'Грустно' },
    { id: 'dance', name: 'Танцевально' },
  ];
  // Характер — одна шкала «Знакомое · Смесь · Новое» (популярное и занятия — в настройке волны).
  W.FAM_ROW = [{ id: 'fav', name: 'Знакомое' }, { id: 'mix', name: 'Смесь' }, { id: 'new', name: 'Новое' }];
  W.pickMood = (id) => {
    const on = S().mood === id;
    W.set({ mood: on ? 'any' : id });
    if (!on && !W.isWave()) W.start();
  };

  // Пока волна играет на главной, правая панель «Сейчас играет» уступает ей сцену (не меняя настройку):
  // трек и так крупно в герое. Нажали «Сейчас играет» — панель возвращается до следующего запуска волны.
  let stageYield = true;
  function syncStage() {
    const app = document.getElementById('app');
    if (!app) return;
    const on = V.route.name === 'home' && W.isWave() && V.settings.rightPanel === 'np' && stageYield;
    if (app.classList.contains('wave-stage') !== on) app.classList.toggle('wave-stage', on);
  }
  W.syncStage = syncStage;
  const origToggleRight = V.toggleRight;
  if (origToggleRight) {
    V.toggleRight = (mode, force) => {
      const app = document.getElementById('app');
      if (mode === 'np' && app && app.classList.contains('wave-stage')) { stageYield = false; syncStage(); return; }
      origToggleRight(mode, force);
      syncStage();
    };
  }
  const origStart = W.start;
  W.start = (...a) => { stageYield = true; return origStart(...a); };
  ['route', 'np', 'player', 'wave'].forEach((ev) => V.bus.on(ev, syncStage));

  // ---------- полноэкранный режим визуала ----------
  // Своя копия движка на отдельном холсте: герой под оверлеем ставит себя на паузу сам —
  // его канвас покрыт, а размеры сцены здесь читает resize-логика wavevis автоматически.
  let fsEl = null;
  let fsStop = null;
  let fsOffs = [];
  let fsIdle = 0;
  const closeFs = () => {
    if (!fsEl) return;
    fsOffs.forEach((f) => f());
    fsOffs = [];
    clearTimeout(fsIdle);
    if (fsStop) { try { fsStop(); } catch {} fsStop = null; }
    fsEl.remove();
    fsEl = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  W.fsOpen = () => fsEl != null;
  W.fullscreen = () => {
    if (fsEl) { closeFs(); return; }
    if (!V.wavevis) return;
    const cv = h('canvas', { class: 'wv-fs-cv', 'aria-hidden': 'true' });
    const title = h('div', { class: 'wv-fs-title' });
    const artist = h('div', { class: 'wv-fs-artist' });
    const pp = h('button', { class: 'wv-fs-pp', 'aria-label': 'Пауза или слушать', onclick: (e) => { e.stopPropagation(); P().toggle(); } });
    const btn = (ic, label, fn) => h('button', { class: 'wv-fs-b', 'aria-label': label, 'data-tip': label, onclick: (e) => { e.stopPropagation(); fn(); } }, icon(ic, 22));
    const ctr = h('div', { class: 'wv-fs-ctl' },
      h('div', { class: 'wv-fs-text' }, title, artist),
      h('div', { class: 'wv-fs-btns' },
        btn('prev', 'Предыдущий', () => P().prev()),
        pp,
        btn('next', 'Следующий', () => P().next())),
      btn('mic', 'Текст песни', () => lyrToggle()),
      btn('close', 'Выйти из полноэкранного режима (Esc)', () => closeFs()));
    // ---------- текст песни поверх визуала ----------
    // Караоке-строка по центру: прошлая и следующая строки маленькие и приглушённые,
    // текущая — крупная, слова загораются по мере пения. Строки уходят вверх с размытием,
    // новые всплывают снизу — как дыхание, а не как слайдер.
    let lyrOn = V.settings.fsLyrics !== false;
    let lyr = null; // { syn, idx, words, lineEnds, plain }
    let lyrTrack = '';
    const lyrBox = h('div', { class: 'wv-fs-lyr', 'aria-hidden': 'true' });
    const lyrPrev = h('div', { class: 'wl wl-prev' });
    const lyrCur = h('div', { class: 'wl wl-cur' });
    const lyrNext = h('div', { class: 'wl wl-next' });
    lyrBox.append(lyrPrev, lyrCur, lyrNext);
    const micBtn = ctr.querySelector(':scope > .wv-fs-b');
    fsEl = h('div', { class: 'wv-fs', role: 'dialog', 'aria-label': 'Визуализация на весь экран' }, cv, lyrBox, ctr);
    document.body.appendChild(fsEl);

    const lyrIdxAt = (now) => {
      if (!lyr || !lyr.syn) return -1;
      let idx = -1;
      for (let i = 0; i < lyr.syn.length; i++) if (lyr.syn[i].t <= now + 0.22) idx = i;
      return idx;
    };
    const buildWords = (line, next) => {
      // буквенные доли строки: слово загорается, когда пение до него «доходит»
      const dur = Math.max(1.2, (next != null ? next : line.t + 4) - line.t);
      const words = line.text.split(/\s+/).filter(Boolean);
      const total = words.join('').length || 1;
      V.clear(lyrCur);
      let acc = 0;
      return words.map((w, k) => {
        const a = acc / total; acc += w.length;
        const el = h('span', { class: 'w' }, w);
        lyrCur.append(el);
        if (k < words.length - 1) lyrCur.append(' ');
        return { el, from: line.t + a * dur, to: line.t + (acc / total) * dur };
      });
    };
    const renderWindow = () => {
      const i = lyr.idx;
      const at = (j) => (j >= 0 && lyr.syn[j] && lyr.syn[j].text) || '';
      lyrPrev.textContent = i > 0 ? at(i - 1) : '';
      lyrNext.textContent = at(i + 1);
      lyr.words = buildWords(lyr.syn[i], lyr.syn[i + 1] ? lyr.syn[i + 1].t : null);
      // смена строки: короткое всплытие новой — пересоздаём анимацию
      for (const el of [lyrPrev, lyrCur, lyrNext]) { el.classList.remove('wl-in'); void el.offsetWidth; el.classList.add('wl-in'); }
      lyrCur.scrollIntoView({ block: 'nearest' });
    };
    const lyrTick = () => {
      if (!fsEl || !lyrOn || !lyr || !lyr.syn) return;
      const now = P().time();
      const idx = lyrIdxAt(now);
      if (idx !== lyr.idx) {
        lyr.idx = idx;
        if (idx < 0) { lyrPrev.textContent = lyrNext.textContent = ''; V.clear(lyrCur); lyr.words = null; return; }
        renderWindow();
      }
      if (!lyr.words) return;
      for (const w of lyr.words) w.el.classList.toggle('lit', now >= w.from);
    };
    const lyrPlain = (lines) => {
      V.clear(lyrCur);
      lyrCur.append(h('div', { class: 'wl-plain' }, lines.slice(0, 14).map((x) => h('p', null, x))));
    };
    const lyrLoad = async () => {
      const t = P().current;
      const key = t ? t.id : '';
      if (key === lyrTrack) return;
      lyrTrack = key;
      lyr = null;
      lyrPrev.textContent = lyrNext.textContent = '';
      V.clear(lyrCur);
      if (!t) return;
      const r = await V.lyricsFor(t);
      if (!fsEl || lyrTrack !== key) return;
      if (r.synced && r.synced.some((l) => l.text)) {
        lyr = { syn: r.synced.filter((l) => l.text), idx: -2, words: null };
        lyrTick();
      } else if (r.instrumental) {
        lyrCur.append(h('div', { class: 'wl-note' }, '♪ инструментал'));
      } else if (r.plain) {
        lyrPlain(String(r.plain).split(/\r?\n/).filter((x) => x.trim()).slice(0, 60));
      } else {
        lyrCur.append(h('div', { class: 'wl-note' }, 'Текст не найден'));
      }
    };
    const lyrToggle = () => {
      lyrOn = !lyrOn;
      V.settings.fsLyrics = lyrOn;
      V.store.saveSettings();
      lyrBox.classList.toggle('off', !lyrOn);
      micBtn.classList.toggle('on', lyrOn);
      if (lyrOn) lyrLoad();
    };
    lyrBox.classList.toggle('off', !lyrOn);
    if (lyrOn) lyrLoad();
    fsOffs.push(V.bus.on('np', () => { lyrTrack = ''; lyrLoad(); }));
    const lyrTimer = setInterval(lyrTick, 90);
    fsOffs.push(() => clearInterval(lyrTimer));
    micBtn.classList.toggle('on', lyrOn);

    fsStop = V.wavevis.mount(cv, fsEl, {});
    if (!fsStop) { fsEl.remove(); fsEl = null; V.toast('Визуализация недоступна: видеокарта не поддерживает WebGL2', { type: 'err' }); return; }
    if (fsEl.requestFullscreen) fsEl.requestFullscreen().catch(() => {});
    // контролы прячутся сами — режим вечеринки
    const wake = () => {
      fsEl.classList.add('ui');
      clearTimeout(fsIdle);
      fsIdle = setTimeout(() => { if (fsEl) fsEl.classList.remove('ui'); }, 2800);
    };
    wake();
    fsEl.addEventListener('mousemove', wake);
    fsEl.addEventListener('click', wake);
    const sync = () => {
      const t = P().current;
      title.textContent = t ? t.title : '';
      artist.textContent = t ? t.artist : '';
      V.clear(pp);
      pp.appendChild(V.ppIcon(!!(t && P().isPlaying()), 30));
    };
    sync();
    fsOffs.push(V.bus.on('player', sync), V.bus.on('np', sync));
    const onKey = (e) => { if (e.key === 'Escape') closeFs(); };
    const onFsCh = () => { if (!document.fullscreenElement && fsEl) closeFs(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFsCh);
    fsOffs.push(() => { document.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFsCh); });
  };

  // ---------- герой на главной: сцена ----------
  // В покое — кнопка на горизонте монохромной волны. Пока волна играет — на горизонте стоит обложка
  // (единственный цвет на сцене — из самой музыки), под ней крупно трек, исполнитель и голос волны:
  // почему она его выбрала. Под этим — «Не то» · пауза · «Ещё такого», что дальше и настроение.
  W.hero = () => {
    const cv = h('canvas', { class: 'wv-waves', 'aria-hidden': 'true' });
    const amb = h('div', { class: 'wv-amb', 'aria-hidden': 'true' });
    const playBtn = h('button', { class: 'wv-play', onclick: () => W.toggle() });
    const art = h('div', { class: 'wv-art', 'aria-hidden': 'true' });
    // Горизонт под обложкой — это и есть ход трека: светлая часть растёт слева направо.
    const lineFill = h('i', { class: 'wv-line-fill' });
    const line = h('div', { class: 'wv-line', 'aria-hidden': 'true' }, lineFill);
    const center = h('div', { class: 'wv-center' }, playBtn, art, line);
    const title = h('h2', { class: 'wv-title' }, 'Моя волна');
    const lede = h('p', { class: 'wv-lede' }, 'Бесконечный поток музыки под ваш вкус');
    const track = h('h2', { class: 'wv-track' });
    const artist = h('div', { class: 'wv-artist' });
    const voice = h('p', { class: 'wv-voice' });
    const text = h('div', { class: 'wv-text', 'aria-live': 'polite' }, title, lede, track, artist, voice);
    const disBtn = h('button', { class: 'wv-fb', 'data-tip': 'Волна больше не поставит этот трек · Alt+↓', onclick: () => { const t = P().current; if (t && W.isWave()) W.dislike(t); } }, icon('thumbDown', 18), h('span', null, 'Не то'));
    const ppBtn = h('button', { class: 'wv-pp', onclick: () => W.toggle() });
    const moreBtn = h('button', { class: 'wv-fb', 'data-tip': 'Волна подстроится под этот трек · Alt+↑', onclick: () => { const t = P().current; if (t) W.more(t); } }, icon('thumbUp', 18), h('span', null, 'Ещё такого'));
    const ctl = h('div', { class: 'wv-ctl' }, disBtn, ppBtn, moreBtn);
    const fsBtn = h('button', { class: 'wv-expand', 'data-tip': 'Визуализация на весь экран', 'aria-label': 'Визуализация на весь экран', onclick: () => W.fullscreen() }, icon('fs', 18));
    const upnext = h('div', { class: 'wv-upnext' });
    const moods = h('div', { class: 'wv-seg', role: 'group', 'aria-label': 'Настроение' });
    const fam = h('div', { class: 'wv-seg', role: 'radiogroup', 'aria-label': 'Знакомое или новое' });
    const tune = h('button', { class: 'wv-tune', 'aria-label': 'Настроить волну: занятие, язык, источники', 'data-tip': 'Занятие, язык, источники', onclick: () => W.open() }, icon('tune', 16), h('span', null, 'Настроить'));
    const opts = h('div', { class: 'wv-opts' }, moods, fam, tune);
    const el = h('section', { class: 'wv-hero mono', 'aria-label': 'Моя волна' }, amb, cv, center, text, ctl, upnext, opts, fsBtn);

    let artKey = '';
    let upKey = '';
    let optKey = '';
    const setArt = (t) => {
      const cover = t ? V.coverOf(t) : '';
      const key = t ? `${t.id}|${cover}` : '';
      if (key === artKey) return;
      artKey = key;
      V.clear(art);
      if (t) art.append(cover ? h('img', { src: cover, alt: '', draggable: 'false', onerror: (e) => e.currentTarget.replaceWith(icon('note', 40)) }) : icon('note', 40));
      amb.style.backgroundImage = cover ? `url("${String(cover).replace(/"/g, '%22')}")` : '';
      art.classList.remove('in');
      void art.offsetWidth; // перезапуск появления обложки при смене трека
      art.classList.add('in');
      // Цвет обложки — в свечение сцены (--cc): та же палитра, что несут частицы визуализации.
      if (!cover) el.style.removeProperty('--cc');
      else V.coverColor(cover).then((rgb) => {
        if (!rgb || key !== artKey) return;
        el.style.setProperty('--cc', `rgb(${rgb.map((x) => Math.round(x)).join(',')})`);
      }).catch(() => {});
    };
    const setUpnext = (active) => {
      const list = active ? P().upcoming(3).filter((x) => x && !P().isCurrent(x)) : [];
      const key = list.map((t) => t.id).join('|');
      if (key === upKey) return;
      upKey = key;
      V.clear(upnext);
      upnext.hidden = !list.length;
      if (!list.length) return;
      const jump = (t) => { for (let k = P().pos + 1; k < P().order.length; k++) if (P().trackAt(k) && P().trackAt(k).id === t.id) { P().jump(k); return; } };
      upnext.append(h('span', { class: 'wv-up-l' }, 'Дальше'), ...list.map((t) => h('button', { class: 'wv-up', 'aria-label': `Включить: ${t.title} — ${t.artist}`, 'data-tip': `${t.title} — ${t.artist}`, onclick: () => jump(t) },
        V.coverOf(t) ? h('img', { src: V.coverOf(t), alt: '', onerror: (e) => e.currentTarget.remove() }) : h('i'),
        h('span', { class: 'n' }, t.title))));
    };
    const setOpts = () => {
      const s = S();
      const key = `${s.mood}|${s.char}`;
      if (key === optKey) return;
      optKey = key;
      V.clear(moods).append(...W.MOOD_ROW.map((m) => h('button', { class: `wv-sb ${s.mood === m.id ? 'on' : ''}`, 'aria-pressed': s.mood === m.id ? 'true' : 'false', onclick: () => W.pickMood(m.id) }, m.name)));
      V.clear(fam).append(...W.FAM_ROW.map((c) => h('button', { class: `wv-sb ${s.char === c.id ? 'on' : ''}`, role: 'radio', 'aria-checked': s.char === c.id ? 'true' : 'false', onclick: () => W.set({ char: c.id }) }, c.name)));
    };
    const paint = () => {
      const active = W.isWave();
      const t = active ? P().current : null;
      const playing = active && P().isPlaying();
      const stage = !!t && !W.loading;
      el.classList.toggle('active', active);
      el.classList.toggle('playing', playing);
      el.classList.toggle('loading', W.loading);
      el.classList.toggle('stage', stage);
      if (W.loading) V.clear(playBtn).append(ui().spinner('sm'));
      else V.ppSet(playBtn, false, 38);
      playBtn.setAttribute('aria-label', active ? 'Продолжить «Мою волну» · Ctrl+M' : 'Слушать «Мою волну» · Ctrl+M');
      V.ppSet(ppBtn, playing, 24);
      ppBtn.setAttribute('aria-label', playing ? 'Пауза' : 'Продолжить');
      setArt(stage ? t : null);
      if (stage) {
        track.textContent = t.title || 'Без названия';
        artist.textContent = t.artist || '';
        const why0 = W.why(t);
        V.clear(voice);
        if (why0) voice.append(icon('sparkle', 14), h('span', null, why0));
        voice.hidden = !why0;
      }
      lede.textContent = W.loading ? 'Настраиваем волну…' : 'Бесконечный поток музыки под ваш вкус';
      disBtn.disabled = moreBtn.disabled = !stage;
      setUpnext(stage);
      setOpts();
      el.style.setProperty('--wc', '#e9e9ec');
      const top = el.closest('.home-top');
      if (top) top.classList.add('wave-on');
      if (stage) pulse();
    };
    // Каждый кадр, пока на сцене трек: ход трека на горизонте и лёгкий отклик обложки на удары баса.
    let raf = 0;
    let kick = 0;
    let bassAvg = 0;
    let buf = null;
    let lastP = -1;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pulse = () => { if (!raf) raf = requestAnimationFrame(beat); };
    function beat() {
      raf = 0;
      if (!el.isConnected || !el.classList.contains('stage')) { el.style.removeProperty('--kick'); return; }
      const d = P().duration() || 0;
      const p = d > 0 ? Math.min(1, Math.max(0, P().time() / d)) : 0;
      if (Math.abs(p - lastP) > 0.0004) { lastP = p; lineFill.style.transform = `scaleX(${p.toFixed(4)})`; line.style.setProperty('--p', p.toFixed(4)); }
      const playing = P().isPlaying();
      const an = playing && !reduce.matches && V.eq && V.eq.analyser && V.eq.analyser();
      let target = 0;
      if (an) {
        buf = V.eq.bytes();
        const hz = an.context.sampleRate / an.fftSize;
        let s = 0;
        const a = Math.max(1, Math.floor(45 / hz));
        const b = Math.max(a + 1, Math.ceil(140 / hz));
        for (let i = a; i < b; i++) s += buf[i];
        const bass = s / (b - a) / 255;
        target = Math.max(0, Math.min(1, (bass - bassAvg * 0.94) / 0.2));
        bassAvg += (bass - bassAvg) * 0.03;
      }
      kick += (target - kick) * (target > kick ? 0.5 : 0.09);
      el.style.setProperty('--kick', kick.toFixed(3));
      if (playing || kick > 0.01) raf = requestAnimationFrame(beat);
      else setTimeout(pulse, 500); // на паузе ход трека всё равно может поменяться (перемотка)
    }
    let mounted = false;
    let stop = null;
    // Живая визуализация (WebGL2): частицы и шлейфы в цветах обложки вокруг центра сцены.
    const anchor = () => (el.classList.contains('stage') ? art : playBtn);
    const startViz = () => {
      if (stop) stop();
      const fresh = () => h('canvas', { class: 'wv-waves', 'aria-hidden': 'true' });
      let c = fresh();
      el.querySelector('canvas.wv-waves').replaceWith(c);
      stop = V.settings.wave3d !== false && V.wavevis ? V.wavevis.mount(c, el, { anchor }) : null;
      el.classList.toggle('v3d', !!stop);
      if (!stop) { const c2 = fresh(); c.replaceWith(c2); c = c2; stop = W.wavesOn(c, el, { anchor }); }
    };
    const guard = () => {
      if (el.isConnected) { mounted = true; paint(); return; }
      if (!mounted) return;
      offs.forEach((f) => f());
      stop();
    };
    paint();
    const offs = [V.bus.on('wave', guard), V.bus.on('player', guard), V.bus.on('np', guard), V.bus.on('wave3d', () => { if (el.isConnected) startViz(); })];
    startViz();
    requestAnimationFrame(() => { if (el.isConnected) { mounted = true; paint(); } });
    return el;
  };

  // ---------- живые волны ----------
  // Цветные ленты текут через всю ширину и сгущаются у кнопки «Слушать». Пока играет волна,
  // каждая лента слушает свою полосу частот: бас раскачивает первую, верха — последние.
  const toRgb = (() => {
    let c = null;
    return (col) => {
      if (!c) c = document.createElement('canvas').getContext('2d');
      c.fillStyle = '#1ed760';
      c.fillStyle = col;
      const v = c.fillStyle;
      if (v[0] === '#') return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
      const m = v.match(/[\d.]+/g) || [30, 215, 96];
      return [+m[0], +m[1], +m[2]];
    };
  })();
  function rgb2hsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    let hh = 0;
    let ss = 0;
    if (mx !== mn) {
      const d = mx - mn;
      ss = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      hh *= 60;
    }
    return [hh, ss, l];
  }
  const hsla = (c, a, dl = 0) => `hsla(${(((c[0]) % 360) + 360) % 360}, ${Math.round(Math.min(1, c[1]) * 100)}%, ${Math.round(Math.max(0, Math.min(1, c[2] + dl)) * 100)}%, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;

  W.wavesOn = (cv, host, opts = {}) => {
    let raf = 0;
    let visible = true;
    let last = 0;
    let level = 0;
    let colKey = '';
    let pal = null;
    let fb = null;
    let cxy = null;
    const t0 = performance.now() - Math.random() * 20000;
    const bands = new Float32Array(6);
    const reduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    const io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); if (visible) loop(); });
    io.observe(host);
    const palette = () => {
      const c = getComputedStyle(host).getPropertyValue('--wc').trim() || '#1ed760';
      const mono = host.classList.contains('mono');
      if (mono) { if (colKey === 'mono' && pal) return pal; colKey = 'mono'; pal = [[0, 0, 0.92], [210, 0.06, 0.78], [0, 0, 0.62], [210, 0.04, 0.86], [0, 0, 0.7]]; return pal; }
      if (c === colKey && pal) return pal;
      colKey = c;
      const [hh, ss, l] = rgb2hsl(toRgb(c));
      const s2 = Math.max(0.6, ss);
      const l2 = Math.min(0.64, Math.max(0.52, l));
      pal = [[hh, s2, l2], [hh + 34, s2, l2 + 0.04], [hh - 38, s2, l2], [hh + 70, s2 * 0.92, l2 + 0.06], [hh - 76, s2 * 0.92, l2 + 0.03]];
      return pal;
    };
    function frame(now) {
      raf = 0;
      if (!host.isConnected) { stop(); return; }
      if (!visible || document.hidden) return;
      const slow = reduce.matches;
      if (now - last < (slow ? 150 : 33)) { loop(); return; }
      last = now;
      const t = ((now - t0) / 1000) * (slow ? 0.25 : 1);
      const playing = host.classList.contains('playing');
      const busy = host.classList.contains('loading');
      const an = playing && V.eq && V.eq.analyser && V.eq.analyser();
      if (an) {
        fb = V.eq.bytes();
        const E = [1, 3, 6, 12, 24, 48, 96];
        for (let i = 0; i < 6; i++) {
          let sum = 0;
          for (let j = E[i]; j < E[i + 1] && j < fb.length; j++) sum += fb[j];
          const v = sum / ((E[i + 1] - E[i]) * 255);
          bands[i] += (v - bands[i]) * (v > bands[i] ? 0.5 : 0.12);
        }
      } else {
        for (let i = 0; i < 6; i++) {
          const v = playing ? 0.3 + 0.12 * Math.sin(t * (2.2 + i * 0.4) + i) : 0;
          bands[i] += (v - bands[i]) * 0.06;
        }
      }
      const target = (an ? 0.18 + bands[0] * 0.75 + bands[1] * 0.3 : playing ? 0.42 : busy ? 0.34 : 0.15) * (opts.calm ? 0.85 : 1);
      level += (target - level) * 0.14;
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(r.width * dpr));
      const hh = Math.max(1, Math.round(r.height * dpr));
      if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
      const g = cv.getContext('2d');
      g.clearRect(0, 0, w, hh);
      let tx = w / 2;
      let ty = hh * (typeof opts.cy === 'function' ? opts.cy() : opts.cy || 0.5);
      const anchor = opts.anchor && opts.anchor();
      if (anchor && anchor.isConnected) {
        const b = anchor.getBoundingClientRect();
        if (b.width) { tx = (b.left + b.width / 2 - r.left) * dpr; ty = (b.top + b.height / 2 - r.top) * dpr; }
      }
      // центр плавно перетекает к новой точке (например, к кнопке на последнем шаге настройки)
      if (cxy && cxy.w === w && cxy.h === hh) { cxy.x += (tx - cxy.x) * 0.09; cxy.y += (ty - cxy.y) * 0.09; } else cxy = { x: tx, y: ty, w, h: hh };
      const cx = cxy.x;
      const cy = cxy.y;
      // высота, от которой считается размах волн: у полноэкранного холста — как у героя на главной
      const H0 = opts.height ? Math.min(hh, opts.height * dpr) : hh;
      const pl = palette();
      // мягкое свечение вокруг центра
      const R = Math.min(w * 0.5, H0 * 0.95) * (0.62 + level * 0.35);
      const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      glow.addColorStop(0, hsla(pl[0], 0.34 + level * 0.22));
      glow.addColorStop(0.42, hsla(pl[1], 0.1 + level * 0.08));
      glow.addColorStop(1, hsla(pl[2], 0));
      g.fillStyle = glow;
      g.fillRect(Math.max(0, cx - R), Math.max(0, cy - R), Math.min(w, R * 2), Math.min(hh, R * 2));
      // ленты
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      g.lineJoin = 'round';
      const span = w * (opts.span || 0.3);
      const step = 6 * dpr;
      const N = 5;
      for (let i = 0; i < N; i++) {
        const c = pl[i % pl.length];
        const amp = H0 * (0.075 + 0.03 * i) * (0.55 + level * 1.45 + bands[Math.min(5, i + 1)] * 0.85);
        const k1 = (Math.PI * 2) / (w * (0.48 + i * 0.11));
        const sp = (0.42 + i * 0.15) * (busy ? 2.2 : 1);
        const ph = i * 1.9;
        const grad = g.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, hsla(c, 0));
        grad.addColorStop(Math.max(0.05, Math.min(0.95, cx / w - 0.3)), hsla(c, 0.25));
        grad.addColorStop(Math.max(0.06, Math.min(0.94, cx / w)), hsla(c, 0.95 - i * 0.12, 0.06));
        grad.addColorStop(Math.max(0.07, Math.min(0.95, cx / w + 0.3)), hsla(c, 0.25));
        grad.addColorStop(1, hsla(c, 0));
        g.beginPath();
        for (let x = -step; x <= w + step; x += step) {
          const d = (x - cx) / span;
          const env = 0.14 + 0.86 * Math.exp(-d * d);
          const y = cy + env * amp * (0.62 * Math.sin(k1 * x + t * sp + ph) + 0.38 * Math.sin(k1 * 2.4 * x - t * sp * 0.7 + ph * 1.7));
          if (x < 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        // широкий полупрозрачный след + тонкая яркая линия — выглядит как свечение
        g.strokeStyle = grad;
        g.globalAlpha = 0.22;
        g.lineWidth = (i === 0 ? 10 : 7) * dpr;
        g.stroke();
        g.globalAlpha = 1;
        g.lineWidth = (i === 0 ? 2.4 : 1.5) * dpr;
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
      loop();
    }
    function loop() { if (!raf) raf = requestAnimationFrame(frame); }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; io.disconnect(); document.removeEventListener('visibilitychange', loop); }
    document.addEventListener('visibilitychange', loop);
    loop();
    return stop;
  };
})();
