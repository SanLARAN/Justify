'use strict';
// Экраны: главная, поиск, ссылки, плейлисты, любимые, локальные файлы, жанры, чарты, история.
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const P = () => V.player;
  const views = (V.views = {});

  V.GENRES = [
    { id: 'pop', name: 'Поп', color: '#c0187a', ic: 'sparkle' },
    { id: 'rap', name: 'Рэп и хип-хоп', color: '#ba5d07', ic: 'mic' },
    { id: 'electronic', name: 'Электроника', color: '#7358ff', ic: 'eq' },
    { id: 'rock', name: 'Рок', color: '#d01c2b', ic: 'fire' },
    { id: 'dance', name: 'Танцевальная', color: '#0d72ea', ic: 'eq' },
    { id: 'rnb', name: 'R&B', color: '#8c1932', ic: 'heart' },
    { id: 'indie', name: 'Инди', color: '#4f7a28', ic: 'note' },
    { id: 'shanson', name: 'Шансон', color: '#7d4b32', ic: 'mic' },
    { id: 'metal', name: 'Метал', color: '#4b3f52', ic: 'fire' },
    { id: 'soundtrack', name: 'Саундтреки', color: '#283ea8', ic: 'nowPlaying' },
    { id: 'jazz', name: 'Джаз', color: '#1e5a7a', ic: 'note' },
    { id: 'classical', name: 'Классика', color: '#6c4a2f', ic: 'note' },
    { id: 'easy', name: 'Лёгкая музыка', color: '#2d7d6b', ic: 'cloud' },
    { id: 'instrumental', name: 'Инструментал', color: '#5a3d8a', ic: 'eq' },
    { id: 'folk', name: 'Фолк', color: '#6b7a1e', ic: 'note' },
    { id: 'reggae', name: 'Регги', color: '#1f7a3a', ic: 'sparkle' },
    { id: 'blues', name: 'Блюз', color: '#1e3264', ic: 'note' },
    { id: 'world', name: 'Музыка мира', color: '#a0522d', ic: 'cloud' },
    { id: 'children', name: 'Детская', color: '#c2185b', ic: 'sparkle' },
    { id: 'other', name: 'Другое', color: '#535353', ic: 'browse' },
  ];
  const genre = (id) => V.GENRES.find((g) => g.id === id) || { id, name: id, color: '#535353', ic: 'note' };

  // ---------- общие помощники ----------
  V.likedTracks = () => V.lib.liked.map((x) => V.lib.tracks[x.id]).filter(Boolean);
  V.localTracks = () => V.lib.local.map((x) => V.lib.tracks[x.id]).filter(Boolean);
  V.historyTracks = () => V.lib.history.map((x) => V.lib.tracks[x.id]).filter(Boolean);
  V.ctx = {
    liked: () => ({ type: 'liked', key: 'liked', name: 'Любимые треки' }),
    local: () => ({ type: 'local', key: 'local', name: 'Локальные файлы' }),
    history: () => ({ type: 'history', key: 'history', name: 'Недавно прослушанные' }),
    playlist: (pl) => ({ type: 'playlist', key: `pl:${pl.id}`, id: pl.id, name: pl.name }),
  };
  const genreTile = (g) => h('div', { class: 'genre-tile', style: { '--g': g.color }, role: 'button', tabindex: 0, onclick: () => V.go('genre', { id: g.id }), onkeydown: (e) => { if (e.key === 'Enter') V.go('genre', { id: g.id }); } },
    h('span', null, g.name), h('div', { class: 'gi' }, icon(g.ic, 44)));
  const genreGrid = (list) => h('div', { class: 'genre-grid' }, list.map(genreTile));
  V.genreGrid = genreGrid;

  function quickItems() {
    const items = [{ key: 'liked', name: 'Любимые треки', thumb: () => ui.specialThumb('liked', 64), open: () => V.go('liked'), tracks: V.likedTracks, ctx: V.ctx.liked(), color: '#5038a0' }];
    if (V.lib.local.length) items.push({ key: 'local', name: 'Локальные файлы', thumb: () => ui.specialThumb('local', 64), open: () => V.go('local'), tracks: V.localTracks, ctx: V.ctx.local(), color: '#2b4f7a' });
    const pls = [...V.lib.playlists].sort((a, b) => (V.lib.recent[`pl:${b.id}`] || b.updated) - (V.lib.recent[`pl:${a.id}`] || a.updated));
    for (const pl of pls) items.push({ key: `pl:${pl.id}`, name: pl.name, thumb: () => ui.playlistCover(pl, 64), open: () => V.go('playlist', { id: pl.id }), tracks: () => V.store.playlistTracks(pl), ctx: V.ctx.playlist(pl), cover: pl.cover || V.coverOf(V.lib.tracks[pl.items[0] && pl.items[0].id]) });
    if (V.lib.history.length) items.push({ key: 'history', name: 'Недавно прослушанные', thumb: () => ui.specialThumb('history', 64), open: () => V.go('history'), tracks: V.historyTracks, ctx: V.ctx.history(), color: '#6a2c5f' });
    return items.slice(0, 8);
  }

  function playCollection(tracksFn, ctx) {
    if (P().inContext(ctx.key) && P().current) { P().toggle(); return; }
    const list = tracksFn();
    if (!list.length) { V.toast('Здесь пока нет треков', { type: 'info' }); return; }
    P().playList(list, P().shuffle ? -1 : 0, ctx);
  }
  V.playCollection = playCollection;

  // ---------- Главная ----------
  views.home = (view) => {
    const top = h('div', { class: 'home-top' });
    top.append(h('h1', { class: 'greeting' }, V.greeting()));
    if (V.wave) top.append(V.wave.hero());
    const quick = h('div', { class: 'quick' });
    const setHomeColor = (c) => top.style.setProperty('--home-c', c);
    for (const it of quickItems()) {
      const playing = P().inContext(it.ctx.key) && P().isPlaying();
      const tile = h('div', { class: 'qtile', role: 'button', tabindex: 0, onclick: it.open, onkeydown: (e) => { if (e.key === 'Enter') it.open(); } },
        it.thumb(), h('div', { class: 'name' }, it.name),
        ui.fab({ size: 'sm', playing, onClick: () => playCollection(it.tracks, it.ctx) }));
      tile.addEventListener('mouseenter', async () => {
        if (it.color) setHomeColor(it.color);
        else if (it.cover) { const rgb = await V.coverColor(it.cover); if (rgb) setHomeColor(V.darken(rgb, 0.2)); }
      });
      quick.append(tile);
    }
    top.append(quick);
    view.append(top);
    if (V.recap) { const promo = V.recap.homeCards(); if (promo) view.append(promo); }

    const emptyLib = !V.lib.liked.length && !V.lib.playlists.length && !V.lib.local.length;
    if (emptyLib) view.append(onboarding());

    const hist = V.historyTracks().slice(0, 16);
    if (hist.length) view.append(ui.section('Недавно прослушанные', ui.trackCards(hist, V.ctx.history()), { more: () => V.go('history') }));

    // Рекомендации SoundCloud: похожее на то, что вы слушаете и лайкаете, и «В тренде».
    const seeds = homeSeeds();
    const recSec = seeds.length ? ui.section('Рекомендации для вас', ui.skelCards()) : null;
    const likeBox = h('div');
    const trendSec = ui.section('В тренде на SoundCloud', ui.skelCards());
    if (recSec) view.append(recSec);
    view.append(likeBox, trendSec);
    view.append(ui.section('Жанры', genreGrid(V.GENRES.slice(0, 10)), { more: () => V.go('search'), moreLabel: 'Все жанры' }));
    const fill = (sec, list, ctx, empty) => {
      const old = sec.querySelector('.cards');
      if (!old) return;
      if (list && list.length) old.replaceWith(ui.trackCards(list, ctx));
      else old.replaceWith(h('div', { class: 'src-error' }, icon('warn', 20), empty));
    };
    const render3 = (d) => {
      const recs = homeMix(d.bySeed);
      if (recSec) fill(recSec, recs.mix, { type: 'mix', key: 'home:rec', name: 'Рекомендации для вас' }, 'Пока не нашли похожего на SoundCloud. Слушайте и лайкайте треки — рекомендации появятся.');
      V.clear(likeBox);
      for (const s of recs.like) {
        const name = `Похоже на ${s.artist}`;
        likeBox.append(ui.section(name, ui.trackCards(s.tracks, { type: 'mix', key: `home:like:${s.artist}`, name })));
      }
      fill(trendSec, (d.trending || []).filter((t) => !waveDisliked(t)).sort(byAff), { type: 'mix', key: 'home:trend', name: 'В тренде на SoundCloud' }, 'SoundCloud не отдал подборку.');
    };
    // Stale-while-revalidate: что есть — показываем сразу (кэш сессии или дисковый с прошлого
    // запуска), свежее придёт — перерисуем. Ошибка сети не страшна, если уже что-то показали.
    const seedsKey = seeds.map((t) => t.id).join('|');
    const apply = (d) => {
      if (!view.isConnected) return false;
      if (homeRec.data && JSON.stringify(homeRec.data) === JSON.stringify({ bySeed: d.bySeed, trending: d.trending })) return true;
      homeRec.key = seedsKey;
      homeRec.data = { bySeed: d.bySeed, trending: d.trending };
      render3(d);
      return true;
    };
    if (homeRec.data && homeRec.key === seedsKey) render3(homeRec.data);
    V.api('homeSc', { seeds: seeds.map(V.store.clean) }).then((d) => {
      if (!apply(d)) return;
      if (d.stale) {
        V.api('homeSc', { seeds: seeds.map(V.store.clean), force: true }).then((f) => apply(f)).catch(() => {});
      }
    }).catch((e) => {
      if (!view.isConnected || (homeRec.key === seedsKey && homeRec.data)) return;
      const msg = `${e.message}. Проверьте интернет или настройки в разделе «Прокси и VPN».`;
      if (recSec) fill(recSec, [], null, msg);
      fill(trendSec, [], null, msg);
    });
  };
  // Кэш рекомендаций главной в пределах сессии: повторные заходы рисуются без скелетонов.
  const homeRec = { key: '', data: null };

  // Треки-«затравки» для рекомендаций: 2 исполнителя из недавнего и 2 из любимого (разные исполнители).
  // Выбор держим 20 минут, чтобы главная не перестраивалась при каждом заходе.
  const seedMemo = { at: 0, list: null, sig: '' };
  const artistKey = (t) => String((t && t.artist) || '').split(/,|&| feat\.? | ft\.? /i)[0].trim().toLowerCase();
  // Негативные сигналы «Моей волны» действуют и на главной: скрытые («Не то») треки и артисты,
  // которых пользователь системно пропускает, не должны появляться в рекомендациях.
  // Веса артистов хранятся под нормализацией волны — используем её, а не местную.
  const waveArtistKey = (t) => {
    const a = String((t && t.artist) || '');
    return V.wave && V.wave.artistKey ? V.wave.artistKey(a) : a.split(/,|&| feat\.? | ft\.? /i)[0].trim().toLowerCase();
  };
  const waveDisliked = (t) => {
    if (!t) return false;
    const w = V.lib.wave || {};
    if ((w.bans || {})[t.id]) return true;
    return ((w.artists || {})[waveArtistKey(t)] || 0) <= -5;
  };
  // Аффинити артиста по обучению волны: любимые исполнители всплывают в рекомендациях выше.
  // У большинства треков вес нулевой — их порядок не меняется (sort стабильный).
  const waveAff = (t) => ((V.lib.wave || {}).artists || {})[waveArtistKey(t)] || 0;
  const byAff = (a, b) => waveAff(b) - waveAff(a);
  function homeSeeds() {
    const sig = `${V.lib.history.length}|${V.lib.liked.length}`;
    if (seedMemo.list && Date.now() - seedMemo.at < 20 * 60e3 && (seedMemo.sig === sig || seedMemo.list.length >= 4)) return seedMemo.list;
    const out = [];
    const seen = new Set();
    // Если трек уже найден на SoundCloud — берём его: похожие от SoundCloud точнее.
    const asSeed = (t) => { const m = t && t.src === 'meta' ? V.store.matchOf(t) : null; return m && m.src === 'soundcloud' ? m : t; };
    const take = (list, n) => {
      let k = 0;
      for (const t of list) {
        if (k >= n || out.length >= 4) break;
        const s = asSeed(t);
        const a = artistKey(s);
        if (!s || !s.title || !a || seen.has(a) || waveDisliked(s)) continue;
        seen.add(a);
        out.push(s);
        k++;
      }
    };
    const hist = V.historyTracks().slice(0, 40);
    const liked = V.likedTracks().slice().sort(() => Math.random() - 0.5);
    take(hist, 2);
    take(liked, 2);
    take([...hist, ...liked], 4);
    Object.assign(seedMemo, { at: Date.now(), list: out, sig });
    return out;
  }
  // Смесь: по очереди из похожих на каждого исполнителя, без лайкнутого, недавнего и повторов.
  function homeMix(bySeed = []) {
    const known = new Set([...V.lib.liked.map((x) => x.id), ...V.lib.history.slice(0, 200).map((x) => x.id)]);
    const norm = (t) => `${artistKey(t)}|${String(t.title || '').toLowerCase().replace(/[^a-zа-яё0-9]+/g, '')}`;
    const used = new Set();
    const perArtist = new Map();
    const ok = (t) => {
      if (!t || known.has(t.id) || used.has(t.id) || used.has(norm(t)) || waveDisliked(t)) return false;
      const a = artistKey(t);
      if ((perArtist.get(a) || 0) >= 2) return false;
      return true;
    };
    const mark = (t) => { used.add(t.id); used.add(norm(t)); const a = artistKey(t); perArtist.set(a, (perArtist.get(a) || 0) + 1); };
    const mix = [];
    const lists = bySeed.map((s) => s.tracks.slice().sort(byAff));
    for (let round = 0; mix.length < 24 && lists.some((l) => l.length); round++) {
      for (const l of lists) {
        while (l.length) { const t = l.shift(); if (ok(t)) { mark(t); mix.push(t); break; } }
        if (mix.length >= 24) break;
      }
    }
    // «Похоже на …»: остатки по двум исполнителям, если набирается хотя бы 6 новых треков.
    const like = [];
    for (const s of bySeed) {
      if (like.length >= 2) break;
      const rest = s.tracks.filter((t) => !known.has(t.id) && !used.has(t.id) && !used.has(norm(t)) && !waveDisliked(t)).sort(byAff).slice(0, 16);
      if (rest.length >= 6) { rest.forEach((t) => used.add(t.id)); like.push({ artist: String(s.seed.artist || '').split(',')[0].trim() || 'ваше', tracks: rest }); }
    }
    return { mix, like };
  }

  function onboarding() {
    const pill = (name, color) => h('span', { class: 'svc-pill', style: { '--b': color } }, h('i'), name);
    return h('div', { class: 'onboard' },
      h('div', null,
        h('h2', null, 'Вся музыка интернета в одном плеере'),
        h('p', null, 'Ищите треки сразу на Зайцев.нет, SoundCloud, YouTube Music и Audius — бесплатно. Перенесите плейлисты из Яндекс Музыки, Spotify и других сервисов, добавьте свои файлы и собирайте любимое.'),
        h('div', { class: 'acts' },
          h('button', { class: 'btn btn-primary btn-lg', onclick: () => V.modals.import() }, icon('import', 20), 'Перенести плейлисты'),
          h('button', { class: 'btn btn-outline btn-lg', onclick: () => V.addFiles() }, icon('folder', 20), 'Добавить свои файлы'))),
      h('div', { class: 'svc' },
        pill('Яндекс Музыка', '#ffcc00'), pill('Spotify', '#1ed760'), pill('SoundCloud', '#ff5500'),
        pill('YouTube Music', '#ff3b3b'), pill('Deezer', '#a238ff'), pill('Текстом', '#9a9a9a')));
  }

  // ---------- Поиск ----------
  views.search = (view, params = {}) => {
    const q = String(params.q || '').trim();
    if (!q) return browse(view);
    if (V.isUrlLike(q)) return linkView(view, q);
    const sources = V.store.sources();
    const tab = sources.includes(params.tab) ? params.tab : 'all';
    if (!sources.length) {
      view.append(ui.empty({ ic: 'settings', title: 'Все источники выключены', text: 'Включите хотя бы один источник музыки в настройках.', actions: [h('button', { class: 'btn btn-white', onclick: () => V.go('settings') }, 'Открыть настройки')] }));
      return;
    }
    const chip = (label, id) => h('button', { class: `chip ${tab === id ? 'on' : ''}`, onclick: () => V.go('search', { q, tab: id }, { replace: true }) }, label);
    view.append(h('div', { class: 'search-chips' }, chip('Все', 'all'), sources.map((s) => chip(V.SOURCES[s].name, s))));
    const ctxFor = (s) => ({ type: 'search', key: `search:${s}:${q}`, name: `Поиск: ${q}` });

    if (tab !== 'all') {
      if (tab !== 'zaycev') {
        const plBox = h('div', null, ui.skelCards(4));
        const plTabSec = ui.section('Плейлисты', plBox);
        view.append(plTabSec);
        V.api('searchPlaylists', { source: tab, q, limit: 8 }).then((list) => {
          if (!view.isConnected) return;
          if (!list || !list.length) { plTabSec.remove(); return; }
          const cards = h('div', { class: 'cards wrap' });
          for (const p of list) {
            cards.append(ui.card({
              title: p.title,
              sub: `${p.owner}${p.count ? ` · ${V.nTracks(p.count)}` : ''}`,
              cover: ui.img(p.cover, 'note', 40),
              onOpen: () => V.go('search', { q: p.url }),
            }));
          }
          plBox.replaceWith(cards);
        }).catch(() => { if (view.isConnected) plTabSec.remove(); });
      }
      const box = h('div', { style: { marginTop: '8px' } }, ui.skelRows(10));
      view.append(box);
      V.api('search', { source: tab, q, limit: 50 }).then((list) => {
        if (!view.isConnected) return;
        V.clear(box);
        if (!list.length) box.append(ui.empty({ ic: 'search', title: `Ничего не нашлось на ${V.SOURCES[tab].name}`, text: 'Проверьте написание или попробуйте другой источник.' }));
        else box.append(ui.trackList({ tracks: list, context: ctxFor(tab), cols: 'no-added' }));
      }).catch((e) => { if (view.isConnected) box.replaceChildren(srcError(tab, e)); });
      return;
    }

    const bestBox = h('div', { class: 'best skel', style: { minHeight: '236px' } });
    const topTracks = h('div', null, ui.skelRows(4));
    const topRow = h('div', { class: 'top-row' },
      h('section', { class: 'section' }, h('div', { class: 'section-head' }, h('h2', { class: 'section-title' }, 'Лучший результат')), bestBox),
      h('section', { class: 'section' }, h('div', { class: 'section-head' }, h('h2', { class: 'section-title' }, 'Треки')), topTracks));
    view.append(topRow);

    // ---------- Плейлисты: свои — мгновенно, удалённые — с источников ----------
    // Удалённый плейлист открывается как ссылка — дальше работает готовый путь resolveLink.
    const ownPls = (V.lib.playlists || []).filter((pl) => V.norm(pl.name).includes(V.norm(q)));
    const plResults = [];
    const plSeen = new Set();
    const plCards = () => {
      const cards = h('div', { class: 'cards wrap' });
      for (const pl of ownPls.slice(0, 6)) {
        cards.append(ui.card({
          title: pl.name,
          sub: `Ваша медиатека · ${V.nTracks((pl.items || []).length)}`,
          cover: ui.playlistCover(pl),
          onOpen: () => V.go('playlist', { id: pl.id }),
        }));
      }
      for (const p of plResults.slice(0, 12)) {
        cards.append(ui.card({
          title: p.title,
          sub: `${V.SOURCES[p.src] ? V.SOURCES[p.src].name : p.src}${p.count ? ` · ${V.nTracks(p.count)}` : ''}`,
          cover: ui.img(p.cover, 'note', 40),
          onOpen: () => V.go('search', { q: p.url }),
        }));
      }
      return cards;
    };
    const plsSec = ui.section('Плейлисты', ownPls.length ? plCards() : ui.skelCards(4));
    view.append(plsSec);
    if (!ownPls.length && !sources.some((x) => x !== 'zaycev')) plsSec.remove();
    let plSettled = 0;
    const plExpect = sources.filter((x) => x !== 'zaycev').length;
    const plFinish = () => {
      plSettled++;
      if (plSettled >= plExpect && !ownPls.length && !plResults.length && view.isConnected) plsSec.remove();
    };
    for (const s of sources) {
      if (s === 'zaycev') continue; // у Зайцева нет поиска плейлистов
      V.api('searchPlaylists', { source: s, q, limit: 8 }).then((list) => {
        if (!view.isConnected) return;
        let added = false;
        for (const p of list || []) {
          if (plSeen.has(p.url)) continue;
          plSeen.add(p.url);
          plResults.push(p);
          added = true;
        }
        if (!added) return;
        const cards = plCards();
        const cur = plsSec.querySelector('.cards');
        if (cur) cur.replaceWith(cards); else plsSec.append(cards);
      }).catch(() => {}).finally(plFinish);
    }

    const secs = {};
    for (const s of sources) {
      secs[s] = ui.section(V.SOURCES[s].name, ui.skelRows(4), { more: () => V.go('search', { q, tab: s }, { replace: true }) });
      view.append(secs[s]);
    }
    const results = {};
    const done = {};
    let topDone = false;
    let topTimer = null;
    // Общий топ из всех источников: точное совпадение исполнителя/названия важнее порядка источников.
    const nz = (x) => V.norm(x).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const qn = nz(q);
    const qt = qn.split(' ').filter(Boolean);
    const JUNK = /(^| )(remix|ремикс|cover|кавер|karaoke|караоке|минус|nightcore|slowed|sped up|speed up|tribute|8d)( |$)/;
    const SRC_W = { zaycev: 3, soundcloud: 2, youtube: 1, audius: 0 };
    const relevance = (t, i, s) => {
      const a = nz(t.artist);
      const ti = nz(t.title);
      const all = `${a} ${ti}`;
      let sc;
      if (a === qn || all === qn || `${ti} ${a}` === qn) sc = 100;
      else if (ti === qn) sc = 85;
      else {
        const words = new Set(all.split(' '));
        sc = (70 * qt.filter((w) => words.has(w)).length) / Math.max(1, qt.length);
        if (a.includes(qn)) sc += 15;
      }
      if (JUNK.test(all) && !JUNK.test(qn)) sc -= 20;
      return sc + (SRC_W[s] || 0) - i * 1.5;
    };
    const renderTop = () => {
      if (topDone || !view.isConnected) return;
      clearTimeout(topTimer);
      const scored = [];
      for (const s of sources) (results[s] || []).forEach((t, i) => scored.push({ t, r: relevance(t, i, s) }));
      if (!scored.length) {
        if (!sources.every((s) => done[s])) return;
        topDone = true;
        topRow.replaceWith(ui.empty({ ic: 'search', title: `Ничего не нашлось по запросу «${q}»`, text: 'Проверьте, правильно ли написано название, или попробуйте поискать по-другому. Можно также вставить ссылку на трек или плейлист.' }));
        for (const s of sources) secs[s].remove();
        return;
      }
      topDone = true;
      scored.sort((x, y) => y.r - x.r);
      const seen = new Set();
      const list = [];
      for (const { t } of scored) {
        const k = `${nz(t.artist)}|${nz(t.title)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        list.push(t);
      }
      const t = list[0];
      const ctx = { type: 'search', key: `search:all:${q}`, name: `Поиск: ${q}` };
      const playing = P().isCurrent(t) && P().isPlaying();
      const best = h('div', { class: 'best', dataset: { id: t.id }, onclick: () => ui.playOrToggle(list, 0, ctx), oncontextmenu: (e) => { e.preventDefault(); ui.trackMenu([t], { x: e.clientX, y: e.clientY }); } },
        ui.trackThumb(t),
        h('div', { class: 't' }, t.title),
        h('div', { class: 's' }, h('span', null, 'Трек'), h('span', null, '•'), h('b', null, t.artist), ui.badge(t)),
        ui.fab({ playing, onClick: () => ui.playOrToggle(list, 0, ctx) }));
      bestBox.replaceWith(best);
      topTracks.replaceChildren(ui.trackList({ tracks: list.slice(0, 4), context: ctx, cols: 'mini', header: false }));
    };
    const updateTop = () => {
      if (topDone) return;
      if (sources.every((s) => done[s])) { renderTop(); return; }
      // Ждём медленные источники не дольше нескольких секунд после первого ответа.
      if (!topTimer && sources.some((s) => results[s] && results[s].length)) topTimer = setTimeout(renderTop, 4500);
    };
    for (const s of sources) {
      V.api('search', { source: s, q, limit: 20 }).then((list) => {
        results[s] = list;
        if (!view.isConnected) return;
        const body = secs[s].querySelector('.skel-row') && secs[s].lastChild;
        if (!list.length) { secs[s].remove(); return; }
        body.replaceWith(ui.trackList({ tracks: list.slice(0, 5), context: ctxFor(s), cols: 'no-added', header: false }));
      }).catch((e) => {
        results[s] = [];
        if (!view.isConnected) return;
        secs[s].lastChild.replaceWith(srcError(s, e));
      }).finally(() => { done[s] = true; updateTop(); });
    }
  };
  function srcError(s, e) {
    return h('div', { class: 'src-error' }, icon('warn', 20), h('span', null, `${V.SOURCES[s].name} сейчас недоступен: ${e.message}`));
  }
  function browse(view) {
    const searches = V.lib.searches || [];
    if (searches.length) {
      view.append(ui.section('Недавние запросы', h('div', { class: 'recent-q' }, searches.map((q) => h('button', { class: 'chip', onclick: () => V.go('search', { q }) }, icon('history', 16), q,
        h('span', { class: 'x', role: 'button', 'aria-label': `Удалить «${q}» из истории`, onclick: (e) => { e.stopPropagation(); V.store.removeSearch(q); V.refresh(); } }, icon('close', 14)))))));
    }
    view.append(ui.section('Жанры', genreGrid(V.GENRES), { sub: 'Подборки популярных треков Зайцев.нет' }));
    view.append(ui.section('Не нашли нужное?', h('div', { class: 'src-error', style: { color: 'var(--text-2)' } }, icon('link', 20),
      h('span', null, 'Вставьте в строку поиска ссылку на трек или плейлист: Яндекс Музыка, Spotify, SoundCloud, YouTube, Deezer, Зайцев.нет, Bandcamp или прямую ссылку на MP3.'))));
  }

  // ---------- Ссылка ----------
  const linkCache = new Map();
  const KIND = { playlist: 'Плейлист', album: 'Альбом', track: 'Трек', likes: 'Лайки' };
  function linkView(view, url) {
    const cached = linkCache.get(url);
    if (cached) return renderLink(view, cached);
    const status = h('div', { class: 'muted', style: { marginTop: '16px', fontSize: '15px' } }, 'Загружаем ссылку…');
    const wrap = h('div', { class: 'center-load', style: { textAlign: 'center' } }, h('div', null, h('div', { style: { display: 'grid', placeItems: 'center' } }, ui.spinner('lg')), status));
    view.append(wrap);
    const off = V.bus.on('native:import-progress', (p) => { if (p && p.total) status.textContent = `Загружаем треки: ${p.done} из ${p.total}`; });
    V.api('resolveLink', { url }).then((r) => {
      off();
      linkCache.set(url, r);
      if (view.isConnected && V.route.name === 'search' && V.route.params.q === url) { V.clear(view); renderLink(view, r); }
    }).catch((e) => {
      off();
      if (!view.isConnected) return;
      V.clear(view);
      view.append(ui.empty({ ic: 'link', title: 'Не получилось открыть ссылку', text: e.message, actions: [
        h('button', { class: 'btn btn-white', onclick: () => { linkCache.delete(url); V.refresh(); } }, 'Повторить'),
        h('button', { class: 'btn btn-outline', onclick: () => V.modals.import({ tab: 'text' }) }, 'Импорт текстом')] }));
    });
  }
  function renderLink(view, r) {
    const ctx = { type: 'link', key: `link:${r.url}`, name: r.title || 'Ссылка' };
    const tracks = r.tracks;
    const total = tracks.reduce((a, t) => a + (t.duration || 0), 0);
    const hero = h('div', { class: 'link-hero' },
      ui.thumb(r.cover || V.coverOf(tracks[0]), {}),
      h('div', { class: 'info', style: { minWidth: 0 } },
        h('div', { class: 'kind', style: { fontSize: '14px', fontWeight: 600 } }, `${KIND[r.kind] || 'Ссылка'} · ${r.serviceName}`),
        h('h1', null, r.title || tracks[0].title),
        h('div', { class: 'muted', style: { color: 'rgba(255,255,255,.85)' } }, `${V.nTracks(tracks.length)}${total ? `, ${V.fmtTotal(total)}` : ''}`)));
    view.append(hero);
    if (r.cover) V.coverColor(r.cover).then((c) => { if (c) hero.style.setProperty('--hc', V.darken(c, 0.12)); });
    const save = () => {
      const pl = V.store.createPlaylist({ name: r.title, description: r.description || '', cover: r.cover || null, tracks, source: { service: r.service, url: r.url } });
      V.toast(`Плейлист «${pl.name}» сохранён в медиатеку`, { type: 'ok' });
      V.bgMatch.add(tracks);
      V.go('playlist', { id: pl.id });
    };
    const bar = h('div', { class: 'actionbar' },
      ui.fab({ playing: P().inContext(ctx.key) && P().isPlaying(), onClick: () => playCollection(() => tracks, ctx) }),
      tracks.length > 1 || r.kind !== 'track'
        ? h('button', { class: 'btn btn-outline', onclick: save }, icon('plus', 18), 'Сохранить в медиатеку')
        : ui.likeBtn(tracks[0], 28),
      h('button', { class: 'btn btn-outline btn-collapse', 'aria-label': 'Добавить в плейлист', onclick: (e) => ui.menuAt(e.currentTarget, ui.playlistSub(tracks)()) }, icon('playlistAdd', 18), h('span', null, 'Добавить в плейлист')),
      tracks.length > 1 && h('button', { class: 'icon-btn', 'aria-label': 'Добавить все в «Любимые треки»', 'data-tip': 'Добавить все в «Любимые треки»', onclick: () => { V.store.like(tracks, true); } }, icon('heart', 28)));
    view.append(bar);
    if (tracks.some((t) => t.src === 'meta')) view.append(h('p', { class: 'section-sub', style: { padding: '0 24px', margin: '0 0 12px' } }, `Треки из ${r.serviceName} будут автоматически найдены в бесплатных источниках при воспроизведении.`));
    view.append(ui.trackList({ tracks, context: ctx, cols: 'no-added' }));
  }

  // ---------- коллекции (плейлист, любимые, файлы, история, жанр, чарт) ----------
  const viewState = new Map();
  const SORTS = { custom: 'Свой порядок', title: 'Название', artist: 'Исполнитель', album: 'Альбом', added: 'Дата добавления', duration: 'Длительность' };
  function sortPairs(pairs, sort) {
    const c = V.coll.compare;
    const by = {
      title: (a, b) => c(a.t.title, b.t.title),
      artist: (a, b) => c(a.t.artist, b.t.artist) || c(a.t.title, b.t.title),
      album: (a, b) => c(a.t.album || '', b.t.album || '') || (a.t.trackNo || 0) - (b.t.trackNo || 0),
      added: (a, b) => ((b.it && b.it.at) || 0) - ((a.it && a.it.at) || 0),
      duration: (a, b) => (a.t.duration || 0) - (b.t.duration || 0),
    }[sort];
    return by ? [...pairs].sort(by) : pairs;
  }
  function heroTitleClass(t) { const n = [...String(t || '')].length; return n > 34 ? 'long' : n > 16 ? 'mid' : ''; }

  function collection(view, cfg) {
    const st = viewState.get(cfg.key) || { sort: 'custom', q: '' };
    viewState.set(cfg.key, st);
    const all = cfg.tracks;
    const total = all.reduce((a, t) => a + (t.duration || 0), 0);
    const hero = h('div', { class: 'hero' },
      h('div', { class: `art ${cfg.round ? 'round' : ''}`, style: { overflow: 'hidden', borderRadius: cfg.round ? '50%' : '6px', flex: 'none' } }, cfg.art),
      h('div', { class: 'info' },
        h('div', { class: 'kind' }, cfg.kindLabel),
        h('h1', { class: heroTitleClass(cfg.title), onclick: cfg.onTitle || null, style: cfg.onTitle ? { cursor: 'pointer' } : null }, cfg.title),
        cfg.desc && h('div', { class: 'desc' }, cfg.desc),
        h('div', { class: 'meta' },
          h('b', null, 'Justify'),
          cfg.metaExtra,
          h('span', { class: 'dot' }, all.length ? `${V.nTracks(all.length)}${total ? `, ${V.fmtTotal(total)}` : ''}` : 'Нет треков'))));
    const art = hero.querySelector('.art');
    art.style.width = 'clamp(128px, 22cqw, 232px)';
    art.style.height = 'auto';
    art.style.aspectRatio = '1';
    const firstChild = art.firstChild;
    if (firstChild) { firstChild.style.width = '100%'; firstChild.style.height = '100%'; }
    const body = h('div', { class: 'hero-body' });
    const setColor = (c) => { hero.style.setProperty('--hc', c); body.style.setProperty('--hc', c); V.setSticky({ color: c }); };
    setColor(cfg.color || '#3a3a3a');
    if (cfg.colorFrom) V.coverColor(cfg.colorFrom).then((rgb) => { if (rgb && view.isConnected) setColor(V.darken(rgb, 0.13)); });

    const baseCtx = cfg.context;
    // Фильтр (например, настроение в «Любимых»): играем то, что видно, со своим контекстом.
    const ctxNow = () => (cfg.filter && cfg.filter.ctx && cfg.filter.ctx(st)) || baseCtx;
    let ctx = ctxNow();
    const shown = () => {
      let pairs = all.map((t, i) => ({ t, it: cfg.items ? cfg.items[i] : null }));
      if (st.q) { const q = V.norm(st.q); pairs = pairs.filter(({ t }) => V.norm(`${t.title} ${t.artist} ${t.album || ''}`).includes(q)); }
      if (cfg.filter && cfg.filter.test) pairs = pairs.filter(({ t }) => cfg.filter.test(t, st));
      return sortPairs(pairs, st.sort);
    };
    const playing = P().inContext(ctx.key) && P().isPlaying();
    const fab = ui.fab({ playing, onClick: () => { if (P().inContext(ctx.key) && P().current) P().toggle(); else { const s = shown(); if (s.length) P().playList(s.map((x) => x.t), P().shuffle ? -1 : 0, ctx); } } });
    fab.dataset.ctx = ctx.key;
    const shuffleBtn = h('button', { class: `icon-btn dot ${P().shuffle ? 'on' : ''}`, 'aria-label': 'Перемешать', 'data-tip': P().shuffle ? 'Выключить перемешивание' : 'Перемешать', onclick: () => { P().setShuffle(!P().shuffle); shuffleBtn.classList.toggle('on', P().shuffle); shuffleBtn.dataset.tip = P().shuffle ? 'Выключить перемешивание' : 'Перемешать'; } }, icon('shuffle', 28));
    const findInput = h('input', { type: 'search', placeholder: 'Поиск в списке', 'aria-label': 'Поиск в списке', value: st.q });
    const find = h('div', { class: `find ${st.q ? 'open' : ''}` }, h('button', { class: 'icon-btn', 'aria-label': 'Искать в списке', 'data-tip': 'Искать в списке', onclick: () => { find.classList.add('open'); findInput.focus(); } }, icon('search', 18)), findInput);
    findInput.addEventListener('input', V.debounce(() => { st.q = findInput.value.trim(); renderList(); }, 150));
    findInput.addEventListener('blur', () => { if (!findInput.value) find.classList.remove('open'); });
    const sortKeys = cfg.sorts || Object.keys(SORTS);
    const sortBtn = h('button', { class: 'sort-btn', 'aria-label': 'Сортировка', onclick: (e) => ui.menuAt(e.currentTarget, [{ label: 'Сортировка', header: true }, ...sortKeys.map((k) => ({ label: k === 'custom' ? cfg.customLabel || SORTS.custom : SORTS[k], on: st.sort === k, onClick: () => { st.sort = k; sortBtn.firstChild.textContent = k === 'custom' ? cfg.customLabel || SORTS.custom : SORTS[k]; renderList(); } }))]) },
      h('span', null, st.sort === 'custom' ? cfg.customLabel || SORTS.custom : SORTS[st.sort]), icon('list', 16));
    const bar = h('div', { class: 'actionbar' },
      all.length ? fab : null, all.length ? shuffleBtn : null,
      cfg.actions,
      cfg.menu && h('button', { class: 'icon-btn', 'aria-label': 'Другие действия', 'data-tip': 'Другие действия', onclick: (e) => ui.menuAt(e.currentTarget, cfg.menu()) }, icon('more', 28)),
      cfg.progress,
      h('div', { class: 'spacer' }),
      all.length > 1 ? find : null, all.length > 1 && cfg.sorts !== false ? sortBtn : null);
    body.append(bar);
    if (cfg.filter && all.length) body.append(cfg.filter.render(st, () => renderList()));
    const listBox = h('div');
    body.append(listBox);
    function renderList() {
      V.clear(listBox);
      if (!all.length) { listBox.append(cfg.empty || ui.empty({ title: 'Здесь пока пусто' })); return; }
      const nc = ctxNow();
      if (nc.key !== ctx.key) {
        ctx = nc;
        fab.dataset.ctx = ctx.key;
        const on = P().inContext(ctx.key) && P().isPlaying();
        fab.classList.toggle('playing', on);
        V.ppSet(fab, on, 26);
        V.setSticky({ ctx });
      }
      const s = shown();
      if (!s.length) { listBox.append(h('div', { class: 'tl-empty' }, st.q ? `Ничего не найдено по запросу «${st.q}»` : (cfg.filter && cfg.filter.emptyText) || 'Здесь пока пусто')); return; }
      listBox.append(ui.trackList({
        tracks: s.map((x) => x.t), items: cfg.items ? s.map((x) => x.it) : null, context: ctx, playlistId: cfg.playlistId, kind: cfg.kind,
        cols: cfg.cols || (cfg.items ? 'full' : 'no-added'), reorder: !!cfg.playlistId && st.sort === 'custom' && !st.q,
      }));
    }
    renderList();
    view.append(hero, body);
    V.setSticky({ title: cfg.title, ctx, onPlay: () => fab.click(), threshold: () => hero.offsetHeight - 64 });
    if (cfg.after) cfg.after(view);
  }
  V.bus.on('player', () => {
    for (const fab of document.querySelectorAll('.fab[data-ctx]')) {
      const on = P().inContext(fab.dataset.ctx) && P().isPlaying();
      if (fab.classList.contains('playing') !== on) { fab.classList.toggle('playing', on); V.ppSet(fab, on, fab.classList.contains('sm') ? 16 : fab.classList.contains('md') ? 22 : 26); fab.setAttribute('aria-label', on ? 'Пауза' : 'Слушать'); }
    }
  });

  // Настроение в «Любимых»: фильтр-чипы с количеством и массовое определение по звуку.
  function moodFilter() {
    const AN = V.analysis;
    if (!AN) return null;
    const label = (id) => (id === 'none' ? 'Без оценки' : (AN.mood(id) || {}).name || '');
    return {
      test: (t, st) => !st.mood || (st.mood === 'none' ? !AN.moodOf(t) : AN.moodsOf(t).includes(st.mood)),
      ctx: (st) => (st.mood ? { type: 'liked', key: `liked:mood:${st.mood}`, name: `Любимые треки · ${label(st.mood)}` } : null),
      emptyText: 'Треков с таким настроением пока нет',
      render: (st, rerender) => {
        const box = h('div', { class: 'mood-bar' });
        const paint = () => {
          const tracks = V.likedTracks();
          const counts = { none: 0 };
          for (const m of AN.MOODS) counts[m.id] = 0;
          for (const t of tracks) { const ms = AN.moodsOf(t); if (!ms.length) counts.none++; for (const m of ms) counts[m]++; }
          const chip = (id, name, n, color, ic) => h('button', {
            class: `mood-f ${(st.mood || null) === id ? 'on' : ''}`, style: color ? { '--mc': color } : null, 'aria-pressed': (st.mood || null) === id ? 'true' : 'false',
            disabled: !!id && !n && st.mood !== id,
            onclick: () => { st.mood = id; paint(); rerender(); },
          }, ic ? icon(ic, 16) : null, h('span', null, name), h('span', { class: 'n' }, n.toLocaleString('ru-RU')));
          const b = AN.bulk();
          const todo = tracks.filter((t) => !AN.get(t) && !AN.failed(t) && !AN.manualMood(t) && t.src !== 'url');
          V.add(V.clear(box), [
            h('div', { class: 'mood-chips', role: 'toolbar', 'aria-label': 'Настроение' },
              chip(null, 'Все', tracks.length),
              ...AN.MOODS.map((m) => chip(m.id, m.name, counts[m.id], m.color, m.ic)),
              counts.none ? chip('none', 'Без оценки', counts.none, null, 'mood') : null),
            b ? h('div', { class: 'mood-prog' }, ui.spinner(), h('span', null, `Слушаем треки и определяем настроение: ${b.done} из ${b.total}`),
              h('span', { class: 'mood-pbar', style: { '--v': `${Math.round((b.done / Math.max(1, b.total)) * 100)}%` } }, h('i')),
              h('button', { class: 'btn btn-ghost btn-sm', onclick: () => b.cancel() }, 'Остановить'))
              : todo.length ? h('div', { class: 'mood-prog' },
                h('button', { class: 'btn btn-outline btn-sm', onclick: async () => {
                  const local = todo.filter((t) => t.src === 'local').length;
                  const mb = Math.round((todo.length - local) * 5);
                  if (todo.length > 15 && !(await ui.confirm({ title: 'Определить настроение?', ok: 'Начать', danger: false,
                    text: `Justify прослушает ${V.nTracks(todo.length)} и определит настроение, темп и тональность по звуку.${mb ? ` Треки, которых нет в кэше, придётся скачать — примерно ${mb >= 1024 ? `${String(Math.round(mb / 102.4) / 10).replace('.', ',')} ГБ` : `${mb} МБ`}.` : ''} Можно остановить в любой момент.` }))) return;
                  AN.runBulk(todo);
                } }, icon('sparkle', 16), 'Определить настроение'),
                h('span', { class: 'muted' }, `${V.nTracks(todo.length)} ещё без анализа · настроение можно поставить и вручную через меню трека`)) : null]);
        };
        paint();
        const offs = [];
        const alive = () => { if (box.isConnected) return true; offs.forEach((f) => f()); return false; };
        const later = V.debounce(() => { if (alive()) { paint(); if (st.mood) rerender(); } }, 500);
        offs.push(V.bus.on('analysis', () => later()), V.bus.on('analysis-progress', () => { if (alive()) paint(); }));
        return box;
      },
    };
  }

  V.collection = (view, cfg) => collection(view, cfg);

  views.liked = (view) => {
    V.store.touch('liked');
    collection(view, {
      key: 'liked', kindLabel: 'Плейлист', title: 'Любимые треки', color: '#5038a0',
      art: ui.specialThumb('liked', 232), tracks: V.likedTracks(), items: V.lib.liked, context: V.ctx.liked(), kind: 'liked',
      customLabel: 'Недавно добавленные', filter: moodFilter(),
      actions: V.offline ? [V.offline.button('liked')] : [],
      empty: ui.empty({ ic: 'heart', title: 'Треки, которые вам понравятся, появятся здесь', text: 'Нажимайте на значок сердца, чтобы сохранять треки. А ещё можно перенести «Мне нравится» из Яндекс Музыки или лайки SoundCloud.',
        actions: [h('button', { class: 'btn btn-white', onclick: () => V.go('search') }, 'Найти треки'), h('button', { class: 'btn btn-outline', onclick: () => V.modals.import({ tab: 'yandex' }) }, 'Перенести лайки')] }),
    });
  };

  views.local = (view) => {
    V.store.touch('local');
    const tracks = V.localTracks();
    collection(view, {
      key: 'local', kindLabel: 'Папка', title: 'Локальные файлы', color: '#2b4f7a',
      art: ui.specialThumb('local', 232), tracks, items: V.lib.local, context: V.ctx.local(), kind: 'local',
      desc: V.lib.folders.length ? `Папки: ${V.lib.folders.join(', ')}` : 'Музыка с вашего компьютера',
      customLabel: 'По папкам',
      actions: [h('button', { class: 'btn btn-outline', onclick: (e) => ui.menuAt(e.currentTarget, [{ label: 'Выбрать файлы…', icon: 'note', onClick: () => V.addFiles() }, { label: 'Выбрать папку…', icon: 'folder', onClick: () => V.addFolder() }]) }, icon('plus', 18), 'Добавить музыку')],
      menu: () => [
        { label: 'Пересканировать папки', icon: 'refresh', disabled: !V.lib.folders.length, onClick: () => V.rescanFolders() },
        { sep: true },
        ...V.lib.folders.map((f) => ({ label: `Убрать папку: ${f}`, icon: 'close', onClick: () => { V.lib.folders = V.lib.folders.filter((x) => x !== f); const ids = V.localTracks().filter((t) => t.folder && (t.folder === f || t.folder.startsWith(f))).map((t) => t.id); V.store.removeLocal(ids); } })),
      ],
      empty: ui.empty({ ic: 'folder', title: 'Добавьте музыку с компьютера', text: 'Поддерживаются MP3, M4A, AAC, FLAC, OGG, OPUS, WAV и WEBM. Файлы можно просто перетащить в окно Justify.',
        actions: [h('button', { class: 'btn btn-white', onclick: () => V.addFiles() }, 'Выбрать файлы'), h('button', { class: 'btn btn-outline', onclick: () => V.addFolder() }, 'Выбрать папку')] }),
    });
  };

  views.history = (view) => {
    collection(view, {
      key: 'history', kindLabel: 'История', title: 'Недавно прослушанные', color: '#6a2c5f',
      art: ui.specialThumb('history', 232), tracks: V.historyTracks(), items: V.lib.history, context: V.ctx.history(), kind: 'history',
      customLabel: 'Сначала новые', sorts: ['custom', 'title', 'artist', 'duration'],
      menu: () => [{ label: 'Очистить историю', icon: 'trash', onClick: async () => { if (await ui.confirm({ title: 'Очистить историю?', text: 'Список недавно прослушанных треков будет удалён.', ok: 'Очистить' })) V.store.clearHistory(); } }],
      empty: ui.empty({ ic: 'history', title: 'История пуста', text: 'Здесь появятся треки, которые вы слушали.' }),
    });
  };

  views.playlist = (view, { id }) => {
    const pl = V.store.playlist(id);
    if (!pl) { view.append(ui.empty({ ic: 'warn', title: 'Плейлист не найден', text: 'Возможно, он был удалён.', actions: [h('button', { class: 'btn btn-white', onclick: () => V.go('home') }, 'На главную')] })); return; }
    V.store.touch(`pl:${pl.id}`);
    const tracks = V.store.playlistTracks(pl);
    const coverEl = ui.playlistCover(pl);
    const firstCover = pl.cover || V.coverOf(tracks.find((t) => V.coverOf(t)));
    const metaTracks = tracks.filter((t) => t.src === 'meta');
    if (metaTracks.length) V.bgMatch.add(metaTracks);
    const progress = h('div', { class: 'match-progress' });
    const updProgress = () => {
      const pending = metaTracks.filter((t) => { const lt = V.lib.tracks[t.id] || t; return !lt.match && !lt.nomatch; }).length;
      const missing = metaTracks.filter((t) => { const lt = V.lib.tracks[t.id] || t; return lt.nomatch && !lt.match; }).length;
      V.clear(progress);
      let long = '';
      let short = '';
      if (pending && V.settings.autoMatch) { long = `Подбираем источники: ${metaTracks.length - pending} из ${metaTracks.length}`; short = `${metaTracks.length - pending}/${metaTracks.length}`; progress.append(ui.spinner()); }
      else if (missing) { long = `${V.nTracks(missing)} не ${missing === 1 ? 'найден' : 'найдено'} — можно выбрать вручную`; short = `${missing}`; progress.append(icon('warn', 18)); }
      if (long) progress.append(h('span', { class: 'mp-long' }, long), h('span', { class: 'mp-short' }, short));
      progress.dataset.tip = long;
      if (!long) delete progress.dataset.tip;
    };
    updProgress();
    const offBg = V.bus.on('bgmatch', () => { if (!progress.isConnected) { offBg(); return; } updProgress(); });
    const src = pl.source && pl.source.service && (V.ORIGINS[pl.source.service] || { name: { web: 'Интернет', youtube: 'YouTube', zaycev: 'Зайцев.нет', audius: 'Audius' }[pl.source.service] || pl.source.service });
    collection(view, {
      key: `pl:${pl.id}`, kindLabel: 'Плейлист', title: pl.name, desc: pl.description, onTitle: () => V.modals.editPlaylist(pl),
      art: coverEl, colorFrom: firstCover, color: V.hashColor(pl.name),
      metaExtra: src && h('span', { class: 'dot' }, `импорт из ${src.name}`),
      tracks, items: pl.items.filter((x) => V.lib.tracks[x.id]), context: V.ctx.playlist(pl), playlistId: pl.id, kind: 'playlist',
      progress,
      actions: [V.offline ? V.offline.button(`pl:${pl.id}`) : null, h('button', { class: 'icon-btn', 'aria-label': 'Добавить по ссылке', 'data-tip': 'Добавить треки по ссылке', onclick: () => V.modals.addLink({ playlistId: pl.id }) }, icon('link', 28))].filter(Boolean),
      menu: () => [
        { label: 'Добавить в очередь', icon: 'queueAdd', disabled: !tracks.length, onClick: () => P().enqueue(tracks) },
        { label: 'Добавить треки по ссылке', icon: 'link', onClick: () => V.modals.addLink({ playlistId: pl.id }) },
        { label: 'Добавить свои файлы', icon: 'note', onClick: () => V.addFiles({ playlistId: pl.id }) },
        { sep: true },
        { label: 'Изменить сведения', icon: 'edit', onClick: () => V.modals.editPlaylist(pl) },
        pl.source && pl.source.url && { label: 'Обновить из источника', icon: 'refresh', onClick: () => V.refreshFromSource(pl) },
        pl.source && pl.source.url && { label: 'Открыть оригинал', icon: 'external', onClick: () => V.api('openExternal', { url: pl.source.url }) },
        metaTracks.length && { label: 'Подобрать источники заново', icon: 'swap', onClick: () => { for (const t of metaTracks) { const lt = V.lib.tracks[t.id]; if (lt) { delete lt.match; delete lt.nomatch; } V.matchCache.delete(t.id); } V.store.changed('match', true); V.bgMatch.add(metaTracks); V.refresh(); } },
        { label: 'Все треки в «Любимые»', icon: 'heart', disabled: !tracks.length, onClick: () => V.store.like(tracks, true) },
        V.dj && { label: 'Переходы между треками', icon: 'dj', sub: () => [
          { label: 'Для этого плейлиста', header: true },
          { label: `Как в настройках (${(V.dj.MODES.find((m) => m.id === V.dj.state().mode) || {}).name || 'Авто-DJ'})`, on: !pl.mix, onClick: () => V.store.updatePlaylist(pl.id, { mix: undefined }) },
          { label: 'Всегда сводить треки', on: pl.mix === 'on', onClick: () => { V.store.updatePlaylist(pl.id, { mix: 'on' }); P().ensureGraph(); V.bus.emit('dj'); } },
          { label: 'Без переходов (как задумал артист)', on: pl.mix === 'off', onClick: () => { V.store.updatePlaylist(pl.id, { mix: 'off' }); V.bus.emit('dj'); } },
        ] },
        { sep: true },
        { label: 'Удалить плейлист', icon: 'trash', onClick: () => V.deletePlaylist(pl) },
      ].filter(Boolean),
      empty: ui.empty({ ic: 'playlistAdd', title: 'Давайте что-нибудь добавим', text: 'Найдите треки через поиск, вставьте ссылку на трек или плейлист любого сервиса или добавьте свои файлы.',
        actions: [h('button', { class: 'btn btn-white', onclick: () => V.modals.addLink({ playlistId: pl.id }) }, 'Добавить по ссылке'), h('button', { class: 'btn btn-outline', onclick: () => V.focusSearch() }, 'Найти треки'), h('button', { class: 'btn btn-outline', onclick: () => V.addFiles({ playlistId: pl.id }) }, 'Свои файлы')] }),
    });
  };

  views.genre = (view, { id }) => {
    const g = genre(id);
    const ctx = { type: 'genre', key: `genre:${id}`, name: g.name };
    const box = h('div');
    const hero = h('div', { class: 'hero', style: { '--hc': V.darken(hexRgb(g.color), 0.12), minHeight: '260px' } },
      h('div', { class: 'info' }, h('div', { class: 'kind' }, 'Жанр'), h('h1', null, g.name), h('div', { class: 'desc' }, 'Самое популярное на Зайцев.нет')));
    view.append(hero, h('div', { class: 'hero-body', style: { '--hc': V.darken(hexRgb(g.color), 0.12) } }, box));
    box.append(ui.skelRows(10));
    let page = 1;
    let tracks = [];
    const load = () => V.api('genre', { name: id, page }).then((list) => {
      if (!view.isConnected) return;
      tracks = tracks.concat(list.filter((t) => !tracks.some((x) => x.id === t.id)));
      V.clear(box);
      const fab = ui.fab({ playing: P().inContext(ctx.key) && P().isPlaying(), onClick: () => playCollection(() => tracks, ctx) });
      fab.dataset.ctx = ctx.key;
      box.append(h('div', { class: 'actionbar' }, fab));
      box.append(ui.trackList({ tracks, context: ctx, cols: 'no-added' }));
      if (list.length >= 40) box.append(h('div', { class: 'tl-more' }, h('button', { class: 'btn btn-outline', onclick: (e) => { e.currentTarget.disabled = true; page++; load(); } }, 'Показать ещё')));
    }).catch((e) => { if (view.isConnected) box.replaceChildren(h('div', { style: { padding: '24px' } }, srcError('zaycev', e))); });
    load();
    V.setSticky({ title: g.name, ctx, onPlay: () => playCollection(() => tracks, ctx), threshold: () => hero.offsetHeight - 64 });
  };
  function hexRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  V.hexRgb = hexRgb;

  views.chart = (view, { kind = 'week' }) => {
    const names = { week: 'Популярное за неделю', month: 'Популярное за месяц', new: 'Новинки' };
    const ctx = { type: 'chart', key: `chart:${kind}`, name: names[kind] };
    const hero = h('div', { class: 'hero', style: { '--hc': kind === 'new' ? '#1d4e6b' : '#7a2a1e', minHeight: '260px' } },
      h('div', { class: 'info' }, h('div', { class: 'kind' }, 'Чарт Зайцев.нет'), h('h1', { class: 'mid' }, names[kind]),
        h('div', { class: 'seg', style: { marginTop: '16px', marginBottom: 0 } }, Object.entries(names).map(([k, n]) => h('button', { class: `chip ${k === kind ? 'on' : ''}`, onclick: () => V.go('chart', { kind: k }, { replace: true }) }, n)))));
    const box = h('div', null, ui.skelRows(10));
    view.append(hero, h('div', { class: 'hero-body', style: { '--hc': kind === 'new' ? '#1d4e6b' : '#7a2a1e' } }, box));
    let tracks = [];
    V.api('chart', { kind }).then((list) => {
      if (!view.isConnected) return;
      tracks = list;
      V.clear(box);
      const fab = ui.fab({ playing: P().inContext(ctx.key) && P().isPlaying(), onClick: () => playCollection(() => tracks, ctx) });
      fab.dataset.ctx = ctx.key;
      box.append(h('div', { class: 'actionbar' }, fab, h('button', { class: 'btn btn-outline', onclick: () => { const pl = V.store.createPlaylist({ name: `${names[kind]} — ${new Date().toLocaleDateString('ru-RU')}`, tracks }); V.toast(`Сохранено как «${pl.name}»`, { type: 'ok' }); } }, icon('plus', 18), 'Сохранить как плейлист')));
      box.append(ui.trackList({ tracks, context: ctx, cols: 'no-added' }));
    }).catch((e) => { if (view.isConnected) box.replaceChildren(h('div', { style: { padding: '24px' } }, srcError('zaycev', e))); });
    V.setSticky({ title: names[kind], ctx, onPlay: () => playCollection(() => tracks, ctx), threshold: () => hero.offsetHeight - 64 });
  };
})();
