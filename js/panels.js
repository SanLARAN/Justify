'use strict';
// Постоянные части окна: верхняя панель, медиатека, плеер, правая панель; экраны «Текст» и «Настройки».
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const P = () => V.player;
  const $ = (id) => document.getElementById(id);

  // ================= Верхняя панель =================
  let tb = null;
  V.renderTopbar = () => {
    if (!tb) buildTopbar();
    tb.back.disabled = !V.canBack();
    tb.fwd.disabled = !V.canForward();
    tb.home.classList.toggle('on', V.route.name === 'home');
    tb.home.replaceChildren(icon(V.route.name === 'home' ? 'homeFill' : 'home', 24));
    const q = V.route.name === 'search' ? V.route.params.q || '' : '';
    if (document.activeElement !== tb.input && tb.input.value !== q) tb.input.value = q;
    tb.clear.style.display = tb.input.value ? '' : 'none';
  };
  function buildTopbar() {
    const root = $('topbar');
    const input = h('input', { id: 'q', type: 'text', placeholder: 'Что хочешь послушать? Или вставь ссылку', 'aria-label': 'Поиск музыки или ссылка', spellcheck: 'false', autocomplete: 'off' });
    const clear = h('button', { class: 'icon-btn clear', 'aria-label': 'Очистить', 'data-tip': 'Очистить', onclick: () => { input.value = ''; input.focus(); V.go('search', { q: '' }, { replace: V.route.name === 'search' }); } }, icon('close', 20));
    const goSearch = V.debounce(() => {
      const q = input.value;
      V.go('search', { q: q.trim() }, { replace: V.route.name === 'search' });
    }, 380);
    input.addEventListener('input', () => { clear.style.display = input.value ? '' : 'none'; goSearch(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { goSearch.cancel(); const q = input.value.trim(); V.store.addSearch(q); V.go('search', { q }, { replace: V.route.name === 'search' }); }
      if (e.key === 'Escape') { input.blur(); }
    });
    input.addEventListener('focus', () => { if (V.route.name !== 'search') V.go('search', { q: input.value.trim() }); input.select(); });
    const back = h('button', { class: 'icon-btn nav-btn', 'aria-label': 'Назад', 'data-tip': 'Назад', onclick: () => V.back() }, icon('left', 22));
    const fwd = h('button', { class: 'icon-btn nav-btn', 'aria-label': 'Вперёд', 'data-tip': 'Вперёд', onclick: () => V.forward() }, icon('right', 22));
    const home = h('button', { class: 'icon-btn home-btn', 'aria-label': 'Главная', 'data-tip': 'Главная', onclick: () => V.go('home') }, icon('home', 24));
    const yt = h('div', { class: 'ytdlp-chip', style: { display: 'none' } });
    root.append(
      h('div', { class: 'tb-left' }, h('div', { class: 'logo', role: 'button', tabindex: 0, 'aria-label': 'Justify — на главную', onclick: () => V.go('home') }, h('span', { class: 'logo-mark' }, V.logoMark(18)), h('span', { class: 'logo-text' }, 'Justify')), back, fwd),
      h('div', { class: 'tb-center' }, home,
        h('div', { class: 'search', onclick: (e) => { if (e.target === e.currentTarget) input.focus(); } },
          h('span', { class: 'lead' }, icon('search', 24)), input, clear,
          h('button', { class: 'icon-btn browse', 'aria-label': 'Жанры и подборки', 'data-tip': 'Жанры и подборки', onclick: () => V.go('search', { q: '' }) }, icon('browse', 22)))),
      h('div', { class: 'tb-right' }, yt,
        h('button', { class: 'tb-pill', 'data-tip': 'Перенести плейлисты из других сервисов', onclick: () => V.modals.import() }, icon('import', 18), h('span', null, 'Импорт')),
        h('button', { class: 'icon-btn lg', 'aria-label': 'Настройки', 'data-tip': 'Настройки', onclick: () => V.go('settings') }, icon('settings', 22))));
    tb = { input, clear, back, fwd, home, yt };
    V.bus.on('native:ytdlp', (p) => {
      if (p.state === 'downloading') { yt.style.display = ''; yt.replaceChildren(ui.spinner(), `Загружаем модуль YouTube… ${Math.round((p.progress || 0) * 100)}%`); }
      else if (p.state === 'error') { yt.style.display = ''; yt.replaceChildren(icon('warn', 16), 'Не удалось загрузить модуль YouTube'); setTimeout(() => { yt.style.display = 'none'; }, 8000); }
      else yt.style.display = 'none';
    });
  }
  V.focusSearch = () => { const i = $('q'); if (i) { i.focus(); i.select(); } };

  // ================= Медиатека =================
  const sbState = { q: '', filterOpen: false };
  let lastAuto = null;
  V.renderSidebar = () => {
    const sb = $('sidebar');
    const scroll = sb.querySelector('.sb-list');
    const keep = scroll ? scroll.scrollTop : 0;
    V.clear(sb);
    const auto = V.autoCollapsed();
    lastAuto = auto;
    const collapsed = !!V.settings.sbCollapsed || auto;
    document.getElementById('app').classList.toggle('sb-collapsed', collapsed);
    const addBtn = h('button', { class: 'icon-btn sb-add', 'aria-label': 'Создать', 'data-tip': 'Создать плейлист или импортировать', onclick: (e) => ui.menuAt(e.currentTarget, createMenu()) }, icon('plus', 20));
    sb.append(h('div', { class: 'sb-head' },
      h('button', { class: 'sb-title', 'data-tip': collapsed ? 'Развернуть медиатеку' : 'Свернуть медиатеку', onclick: () => {
        // В узком окне медиатека свёрнута автоматически: чтобы развернуть её, закрываем правую панель.
        if (collapsed && auto) { V.settings.sbCollapsed = false; V.settings.rightPanel = null; V.store.saveSettings(); V.renderRight(); V.renderPlayerbar(); V.renderSidebar(); return; }
        V.settings.sbCollapsed = !collapsed; V.store.saveSettings(); V.renderSidebar();
      } }, icon('library', 24), h('span', null, 'Моя медиатека')),
      addBtn));
    const f = V.settings.libFilter || 'all';
    const chip = (id, label) => h('button', { class: `chip ${f === id ? 'on' : ''}`, onclick: () => { V.settings.libFilter = f === id ? 'all' : id; V.store.saveSettings(); V.renderSidebar(); } }, label, f === id && icon('close', 14, 'x'));
    if (V.lib.playlists.length) sb.append(h('div', { class: 'sb-chips' }, chip('mine', 'Мои'), chip('imported', 'Импортированные')));
    const filterInput = h('input', { type: 'search', placeholder: 'Искать в медиатеке', 'aria-label': 'Искать в медиатеке', value: sbState.q });
    const filterBox = h('div', { class: `sb-filter ${sbState.filterOpen || sbState.q ? 'open' : ''}` },
      h('button', { class: 'icon-btn', 'aria-label': 'Искать в медиатеке', 'data-tip': 'Искать в медиатеке', onclick: () => { sbState.filterOpen = true; filterBox.classList.add('open'); filterInput.focus(); } }, icon('search', 18)), filterInput);
    filterInput.addEventListener('input', V.debounce(() => { sbState.q = filterInput.value; renderList(); }, 120));
    filterInput.addEventListener('blur', () => { if (!filterInput.value) { sbState.filterOpen = false; filterBox.classList.remove('open'); } });
    const SORT = { recent: 'Недавние', alpha: 'По алфавиту', created: 'Недавно добавленные' };
    const sortBtn = h('button', { class: 'sb-sort', onclick: (e) => ui.menuAt(e.currentTarget, [{ label: 'Сортировка', header: true }, ...Object.entries(SORT).map(([k, n]) => ({ label: n, on: V.settings.libSort === k, onClick: () => { V.settings.libSort = k; V.store.saveSettings(); V.renderSidebar(); } }))]) },
      SORT[V.settings.libSort] || SORT.recent, icon('list', 16));
    sb.append(h('div', { class: 'sb-tools' }, filterBox, sortBtn));
    const list = h('div', { class: 'sb-list', role: 'list' });
    sb.append(list);
    function renderList() {
      V.clear(list);
      const q = V.norm(sbState.q);
      const match = (name) => !q || V.norm(name).includes(q);
      const items = [];
      if (f === 'all' && match('Любимые треки')) items.push(item({ key: 'liked', name: 'Любимые треки', sub: `Плейлист • ${V.nTracks(V.lib.liked.length)}`, thumb: ui.specialThumb('liked', 48), route: ['liked'], pin: true, drop: (tracks) => V.store.like(tracks, true) }));
      if (f === 'all' && match('Локальные файлы')) items.push(item({ key: 'local', name: 'Локальные файлы', sub: `Папка • ${V.nTracks(V.lib.local.length)}`, thumb: ui.specialThumb('local', 48), route: ['local'], pin: true, dropFiles: true }));
      if (f === 'all' && V.smart) {
        for (const l of V.smart.lists()) {
          if (!l.items.length || !match(l.name)) continue;
          items.push(item({ key: `smart:${l.id}`, name: l.name, sub: `Умная подборка • ${V.nTracks(l.items.length)}`, thumb: V.smart.thumb(l, 48), route: ['smart', { id: l.id }], pin: true }));
        }
      }
      let pls = V.lib.playlists.filter((p) => match(p.name));
      if (f === 'mine') pls = pls.filter((p) => !p.source);
      if (f === 'imported') pls = pls.filter((p) => p.source);
      const sort = V.settings.libSort || 'recent';
      if (sort === 'alpha') pls.sort((a, b) => V.coll.compare(a.name, b.name));
      else if (sort === 'created') pls.sort((a, b) => b.created - a.created);
      else pls.sort((a, b) => (V.lib.recent[`pl:${b.id}`] || b.updated || 0) - (V.lib.recent[`pl:${a.id}`] || a.updated || 0));
      for (const pl of pls) {
        const origin = pl.source && (V.ORIGINS[pl.source.service] || null);
        items.push(item({
          key: `pl:${pl.id}`, name: pl.name, sub: `Плейлист • ${origin ? origin.name : V.nTracks(pl.items.length)}`,
          thumb: ui.playlistCover(pl, 48), route: ['playlist', { id: pl.id }], pl,
          drop: (tracks) => V.store.addToPlaylist(pl.id, tracks), dropFiles: true,
        }));
      }
      list.append(...items);
      if (!V.lib.playlists.length && !q && !collapsed) {
        list.append(h('div', { class: 'sb-empty' }, h('h3', null, 'Создайте первый плейлист'), h('p', null, 'Это совсем не сложно — мы поможем.'),
          h('button', { class: 'btn btn-white', onclick: () => V.newPlaylist() }, 'Создать плейлист')));
        list.append(h('div', { class: 'sb-empty' }, h('h3', null, 'Перенесите свою музыку'), h('p', null, 'Яндекс Музыка, Spotify, SoundCloud, YouTube, Deezer — по ссылке или из аккаунта.'),
          h('button', { class: 'btn btn-white', onclick: () => V.modals.import() }, 'Импортировать')));
      }
      if (q && !items.length) list.append(h('div', { class: 'rp-empty' }, `Ничего не найдено по запросу «${sbState.q}»`));
    }
    function item(it) {
      const r = V.route;
      const active = r.name === it.route[0] && (!it.route[1] || r.params.id === it.route[1].id);
      const playingCtx = P().inContext(it.key);
      const el = h('div', {
        class: `sb-item ${active ? 'active' : ''} ${playingCtx ? 'playing' : ''}`, role: 'listitem', tabindex: 0,
        'data-tip': collapsed ? it.name : null, 'aria-label': it.name,
        onclick: () => V.go(...it.route),
        onkeydown: (e) => { if (e.key === 'Enter') V.go(...it.route); },
        oncontextmenu: (e) => { e.preventDefault(); ui.menu(itemMenu(it), { x: e.clientX, y: e.clientY }); },
      },
      it.thumb,
      h('div', { class: 'meta', style: { minWidth: 0 } }, h('div', { class: 'name ellipsis' }, it.name), h('div', { class: 'sub' }, it.pin && icon('check', 14, 'pin'), h('span', { class: 'ellipsis' }, it.sub))),
      playingCtx && P().isPlaying() ? h('span', { class: 'now' }, icon('volHigh', 16)) : h('span'));
      if (it.drop || it.dropFiles) {
        el.addEventListener('dragover', (e) => {
          const files = e.dataTransfer.types.includes('Files');
          if ((V.drag && it.drop) || (files && it.dropFiles)) { e.preventDefault(); e.stopPropagation(); el.classList.add('drop'); V.hideDropzone && V.hideDropzone(); }
        });
        el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('drop'); });
        el.addEventListener('drop', (e) => {
          el.classList.remove('drop');
          if (V.drag && it.drop) { e.preventDefault(); e.stopPropagation(); it.drop(V.drag.tracks); V.drag = null; return; }
          if (e.dataTransfer.files.length && it.dropFiles) { e.preventDefault(); e.stopPropagation(); V.dropFiles(e.dataTransfer.files, it.pl ? it.pl.id : null); }
        });
      }
      return el;
    }
    function itemMenu(it) {
      const sm = it.key.startsWith('smart:') ? it.key.slice(6) : null;
      const tracksOf = () => (sm ? V.smart.tracks(sm) : it.key === 'liked' ? V.likedTracks() : it.key === 'local' ? V.localTracks() : V.store.playlistTracks(it.pl));
      const ctx = sm ? { type: 'smart', key: it.key, name: it.name } : it.key === 'liked' ? V.ctx.liked() : it.key === 'local' ? V.ctx.local() : V.ctx.playlist(it.pl);
      return [
        { label: 'Слушать', icon: 'play', onClick: () => { const t = tracksOf(); if (t.length) P().playList(t, P().shuffle ? -1 : 0, ctx); } },
        { label: 'Добавить в очередь', icon: 'queueAdd', onClick: () => { const t = tracksOf(); if (t.length) P().enqueue(t); } },
        it.pl && { sep: true },
        it.pl && { label: 'Изменить сведения', icon: 'edit', onClick: () => V.modals.editPlaylist(it.pl) },
        it.pl && { label: 'Добавить треки по ссылке', icon: 'link', onClick: () => V.modals.addLink({ playlistId: it.pl.id }) },
        it.pl && { label: 'Удалить', icon: 'trash', onClick: () => V.deletePlaylist(it.pl) },
        it.key === 'local' && { label: 'Добавить папку', icon: 'folder', onClick: () => V.addFolder() },
      ].filter(Boolean);
    }
    renderList();
    list.scrollTop = keep;
  };
  function createMenu() {
    return [
      { label: 'Создать плейлист', icon: 'playlistAdd', onClick: () => V.newPlaylist() },
      { label: 'Импортировать плейлисты', icon: 'import', onClick: () => V.modals.import() },
      { sep: true },
      { label: 'Добавить свои файлы', icon: 'note', onClick: () => V.addFiles() },
      { label: 'Добавить папку с музыкой', icon: 'folder', onClick: () => V.addFolder() },
    ];
  }
  V.createMenu = createMenu;

  // ================= Плеер (низ) =================
  let pb = null;
  function buildPlayerbar() {
    const root = $('playerbar');
    const seek = ui.slider({ label: 'Позиция трека', step: 0.02, format: (x) => V.fmtTime(x * P().duration()),
      onInput: (x) => { pb.tcur.textContent = V.fmtTime(x * P().duration()); },
      onCommit: (x) => P().seek(x * P().duration()) });
    const vol = ui.slider({ label: 'Громкость', value: P().volume(), step: 0.05, format: (x) => `${Math.round(x * 100)}%`, onInput: (x) => P().setVolume(x), onCommit: (x) => P().setVolume(x) });
    vol.el.classList.add('pb-vol');
    const b = (ic, label, fn, cls = '') => h('button', { class: `icon-btn ${cls}`, 'aria-label': label, 'data-tip': label, onclick: fn }, icon(ic, 20));
    const shuffle = b('shuffle', 'Перемешать', () => P().setShuffle(!P().shuffle), 'dot');
    const prev = b('prev', 'Назад', () => P().prev());
    const play = h('button', { class: 'icon-btn pb-play', 'aria-label': 'Слушать', onclick: () => P().toggle() }, V.ppIcon(false, 20), ui.spinner());
    const next = b('next', 'Далее', () => P().next());
    const repeat = b('repeat', 'Повторять', () => P().cycleRepeat(), 'dot');
    const miniBtn = b('collapse', 'Компактный режим', () => V.toggleMini(), 'dot pb-mini');
    const fsBtn = b('fs', 'Визуализация на весь экран · F', () => V.wave.fullscreen(), 'pb-fs');
    const npBtn = b('nowPlaying', 'Сейчас играет', () => V.toggleRight('np'), 'dot');
    const lyrBtn = b('mic', 'Текст песни', () => (V.route.name === 'lyrics' ? V.back() : V.go('lyrics')), 'dot');
    const qBtn = b('queue', 'Очередь', () => V.toggleRight('queue'), 'dot');
    const frBtn = b('user', 'Друзья', () => V.toggleRight('friends'), 'dot pb-fr');
    const eqBtn = b('tune', 'Эквалайзер', () => V.eq.open(), 'dot');
    const djBtn = b('dj', 'Переходы между треками', () => V.dj.open(), 'dot pb-dj');
    const volBtn = b('volHigh', 'Выключить звук', () => P().toggleMute());
    const left = h('div', { class: 'pb-left' });
    const tcur = h('div', { class: 'pb-time' }, '0:00');
    const tdur = h('div', { class: 'pb-time r' }, '0:00');
    root.append(left,
      h('div', { class: 'pb-center' }, h('div', { class: 'pb-controls' }, shuffle, prev, play, next, repeat), h('div', { class: 'pb-progress' }, tcur, seek.el, tdur)),
      h('div', { class: 'pb-right' }, miniBtn, fsBtn, npBtn, lyrBtn, qBtn, frBtn, djBtn, eqBtn, volBtn, vol.el));
    pb = { left, seek, vol, shuffle, prev, play, next, repeat, miniBtn, npBtn, lyrBtn, qBtn, frBtn, djBtn, eqBtn, volBtn, tcur, tdur, lastTrack: null };
  }
  // Левая часть: обложка, название, исполнитель. При смене трека — как в Apple Music:
  // старая обложка растворяется, новая «пружинит» из глубины, текст выплывает снизу.
  const line2 = (t) => (P().status ? h('div', { class: 'pb-status' }, ui.spinner(), P().status)
    : P().state === 'error' ? h('div', { class: 'pb-status err ellipsis', 'data-tip': P().error }, icon('warn', 14), 'Не удалось воспроизвести')
      : h('div', { class: 'pb-artist ellipsis link', onclick: () => V.go('search', { q: t.artist.split(',')[0] }) }, t.artist));
  function renderLeft() {
    const t = P().current;
    const wave = !!(V.wave && V.wave.isWave());
    const key = t ? `${t.id}|${V.coverOf(t)}|${P().state === 'error' ? 'e' : ''}|${P().status}|${wave}` : '';
    if (pb.lastTrack === key) return;
    pb.lastTrack = key;
    const cur = pb.cur;
    // Тот же трек: обновляем на месте, чтобы не сбивать анимацию.
    if (t && cur && cur.id === t.id && cur.wave === wave) {
      const cover = V.coverOf(t);
      if (cover !== cur.cover) { cur.cover = cover; cur.art.replaceChildren(ui.trackThumb(t)); }
      const l2 = line2(t);
      cur.l2.replaceWith(l2);
      cur.l2 = l2;
      return;
    }
    const swap = !!(t && cur && cur.id !== t.id);
    const ghost = swap && cur.art.isConnected ? cur.art.cloneNode(true) : null;
    V.clear(pb.left);
    pb.left.classList.remove('swap', 'rev');
    pb.cur = null;
    if (!t) { pb.left.append(h('div', { class: 'pb-empty' }, 'Выберите трек, чтобы начать')); return; }
    const art = h('div', { class: 'pb-art', role: 'button', tabindex: 0, 'aria-label': 'Открыть панель «Сейчас играет»', onclick: () => V.toggleRight('np', true) }, ui.trackThumb(t));
    const l2 = line2(t);
    V.add(pb.left, [
      art,
      h('div', { class: 'pb-meta' }, h('div', { class: 'pb-title ellipsis link', onclick: () => V.goContext() }, t.title), l2),
      ui.likeBtn(t, 16),
      wave ? h('button', { class: 'icon-btn pb-dislike', 'aria-label': 'Не нравится', 'data-tip': 'Не нравится — волна больше не поставит этот трек', onclick: () => V.wave.dislike(P().current) }, icon('thumbDown', 16)) : null]);
    pb.cur = { id: t.id, wave, cover: V.coverOf(t), art, l2 };
    if (swap) {
      pb.left.classList.add('swap');
      if (P().cause === 'prev') pb.left.classList.add('rev');
      if (ghost) {
        ghost.className = 'pb-ghost';
        ghost.removeAttribute('role');
        ghost.removeAttribute('tabindex');
        ghost.setAttribute('aria-hidden', 'true');
        pb.left.append(ghost);
        setTimeout(() => ghost.remove(), 450);
      }
    }
  }
  function updateTime() {
    if (!pb) return;
    const d = P().duration();
    const t = P().time();
    if (!pb.seek.dragging) { pb.seek.set(d ? t / d : 0); pb.tcur.textContent = V.fmtTime(t); }
    pb.tdur.textContent = d ? V.fmtTime(d) : '0:00';
  }
  function updateBuffer() {
    const a = P().audio;
    const d = P().duration();
    if (!d || !a.buffered.length) { pb.seek.buffer(0); return; }
    pb.seek.buffer(a.buffered.end(a.buffered.length - 1) / d);
  }
  function updateVolume() {
    const v = P().volume();
    pb.vol.set(v);
    const ic = v === 0 ? 'volMute' : v < 0.5 ? 'volLow' : 'volHigh';
    pb.volBtn.replaceChildren(icon(ic, 20));
    const label = v === 0 ? 'Включить звук' : 'Выключить звук';
    pb.volBtn.setAttribute('aria-label', label);
    pb.volBtn.dataset.tip = label;
  }
  V.renderPlayerbar = () => {
    if (!pb) buildPlayerbar();
    renderLeft();
    const st = P().state;
    const loading = st === 'loading';
    const playing = st === 'playing';
    pb.play.classList.toggle('loading', loading);
    V.ppSet(pb.play, playing || loading, 20);
    pb.play.setAttribute('aria-label', playing ? 'Пауза' : 'Слушать');
    pb.play.dataset.tip = playing ? 'Пауза' : 'Слушать';
    pb.shuffle.classList.toggle('on', P().shuffle);
    pb.shuffle.dataset.tip = P().shuffle ? 'Не перемешивать' : 'Перемешать';
    pb.repeat.classList.toggle('on', P().repeat !== 'off');
    pb.repeat.replaceChildren(icon(P().repeat === 'one' ? 'repeatOne' : 'repeat', 20));
    pb.repeat.dataset.tip = P().repeat === 'off' ? 'Повторять' : P().repeat === 'all' ? 'Повторять трек' : 'Не повторять';
    pb.npBtn.classList.toggle('on', V.settings.rightPanel === 'np');
    pb.qBtn.classList.toggle('on', V.settings.rightPanel === 'queue');
    pb.frBtn.classList.toggle('on', V.settings.rightPanel === 'friends');
    const frN = V.friends ? V.friends.badge() : 0;
    if (frN) pb.frBtn.dataset.badge = frN > 9 ? '9+' : String(frN); else delete pb.frBtn.dataset.badge;
    pb.lyrBtn.classList.toggle('on', V.route.name === 'lyrics');
    updateEq();
    updateDj();
    const has = !!P().current || P().queue.length > 0;
    for (const x of [pb.prev, pb.next, pb.play]) x.disabled = !has;
    pb.seek.el.classList.toggle('disabled', !P().current);
    updateTime();
    updateVolume();
  };
  function updateEq() {
    const on = !!(V.settings.eq && V.settings.eq.on);
    pb.eqBtn.classList.toggle('on', on);
    const tip = on ? `Эквалайзер: ${V.eq.presetName()}` : 'Эквалайзер';
    pb.eqBtn.dataset.tip = tip;
    pb.eqBtn.setAttribute('aria-label', tip);
  }
  function updateDj() {
    if (!pb || !V.dj) return;
    pb.djBtn.classList.toggle('on', V.dj.mode() !== 'off');
    pb.djBtn.classList.toggle('mixing', !!P().mixState());
    const tip = P().mixState() ? `Сейчас: ${V.dj.styleName(P().mixState().style)}` : `Переходы: ${V.dj.summary()}`;
    pb.djBtn.dataset.tip = tip;
    pb.djBtn.setAttribute('aria-label', tip);
  }
  V.bus.on('dj', updateDj);

  // Компактный режим: окно сжимается до карточки, интерфейс — только плеер.
  V.toggleMini = async () => {
    const on = !document.body.classList.contains('mini');
    document.body.classList.toggle('mini', on);
    const r = await V.api('miniMode', { on }).catch(() => null);
    if (!r || r.error) document.body.classList.toggle('mini', false);
    if (pb && pb.miniBtn) {
      pb.miniBtn.classList.toggle('on', on);
      pb.miniBtn.dataset.tip = on ? 'Вернуть полное окно' : 'Компактный режим';
    }
  };
  V.bus.on('time', updateTime);
  V.bus.on('buffer', () => pb && updateBuffer());
  V.bus.on('volume', () => pb && updateVolume());
  V.bus.on('eq', () => pb && updateEq());

  // ================= Правая панель =================
  // Узкое окно: при открытой правой панели медиатека сворачивается до иконок, чтобы центру хватило места.
  V.autoCollapsed = () => !!V.settings.rightPanel && window.innerWidth < 1140;
  V.syncLayout = () => { if (V.autoCollapsed() !== lastAuto) V.renderSidebar(); };
  window.addEventListener('resize', () => V.syncLayout());
  V.toggleRight = (mode, forceOpen = false) => {
    V.settings.rightPanel = V.settings.rightPanel === mode && !forceOpen ? null : mode;
    V.store.saveSettings();
    V.renderRight();
    V.renderPlayerbar();
    V.syncLayout();
  };
  let rpKey = '';
  let rpMode = null;
  let npAnim = { id: null, cover: null, playing: false };
  V.renderRight = (force = true) => {
    const mode = V.settings.rightPanel;
    $('app').classList.toggle('rp-closed', !mode);
    if (!mode) { rpKey = ''; rpMode = null; return; }
    const t = P().current;
    const key = `${mode}|${t && t.id}|${V.coverOf(t)}|${P().state}|${P().playable && P().playable.id}|${P().manual.length}|${P().pos}|${P().order.length}|${P().context && P().context.key}`;
    if (!force && key === rpKey) return;
    rpKey = key;
    const rp = $('rightpanel');
    const sc = rp.querySelector('.rp-scroll');
    const keep = sc ? sc.scrollTop : 0;
    V.clear(rp);
    // Переключение «Сейчас играет» ⇄ «Очередь» — содержимое плавно выплывает.
    rp.classList.toggle('swap', !!rpMode && rpMode !== mode);
    if (rpMode !== mode) npAnim = { id: null, cover: null, playing: false };
    rpMode = mode;
    if (mode === 'queue') queuePanel(rp);
    else if (mode === 'friends' && V.friends) V.friends.panel(rp, closeBtn);
    else npPanel(rp);
    const nsc = rp.querySelector('.rp-scroll');
    if (nsc && mode === 'queue') nsc.scrollTop = keep;
  };
  const closeBtn = () => h('button', { class: 'icon-btn', 'aria-label': 'Закрыть панель', 'data-tip': 'Закрыть', onclick: () => V.toggleRight(V.settings.rightPanel) }, icon('close', 20));
  function qRow(t, { cur = false, onClick, onRemove } = {}) {
    return h('div', { class: `q-row ${cur ? 'cur' : ''}`, onclick: onClick, oncontextmenu: (e) => { e.preventDefault(); ui.trackMenu([t], { x: e.clientX, y: e.clientY }); } },
      ui.trackThumb(t),
      h('div', { style: { minWidth: 0 } }, h('div', { class: 't ellipsis' }, t.title), h('div', { class: 's ellipsis' }, t.artist)),
      onRemove ? h('button', { class: 'icon-btn x', 'aria-label': 'Убрать из очереди', 'data-tip': 'Убрать из очереди', onclick: (e) => { e.stopPropagation(); onRemove(); } }, icon('close', 18)) : h('span'));
  }
  const SRC_DESC = { zaycev: 'Зайцев.нет · MP3 до 320 кбит/с', soundcloud: 'Поток с SoundCloud', youtube: 'Аудио с YouTube через yt-dlp', audius: 'Поток с Audius', url: 'Прямая ссылка на файл', web: 'Аудио со страницы через yt-dlp' };
  const codecName = (c) => {
    if (!c) return '';
    if (/MPEG 1 Layer 3|mp3/i.test(c)) return 'MP3';
    if (/AAC|MPEG-4/i.test(c)) return 'AAC';
    if (/FLAC/i.test(c)) return 'FLAC';
    if (/opus/i.test(c)) return 'Opus';
    if (/vorbis/i.test(c)) return 'Ogg Vorbis';
    if (/PCM|WAV/i.test(c)) return 'WAV';
    if (/ALAC/i.test(c)) return 'ALAC';
    return c;
  };
  function npPanel(rp) {
    const t = P().current;
    rp.append(h('div', { class: 'rp-head' }, h('div', { class: 't ellipsis' }, (P().context && P().context.name) || 'Сейчас играет'),
      t && h('button', { class: 'icon-btn', 'aria-label': 'Действия с треком', 'data-tip': 'Ещё', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); ui.trackMenu([t], { x: r.left, y: r.bottom + 4, alignRight: r.right }); } }, icon('more', 20)),
      closeBtn()));
    const sc = h('div', { class: 'rp-scroll' });
    rp.append(sc);
    if (!t) {
      sc.append(h('div', { class: 'rp-empty' }, h('div', { style: { display: 'grid', placeItems: 'center' } }, h('div', { class: 'ic-wrap', style: { width: '64px', height: '64px', borderRadius: '50%', background: '#1f1f1f', display: 'grid', placeItems: 'center', color: '#fff' } }, icon('note', 28))),
        h('h3', null, 'Здесь будет то, что играет'), h('p', null, 'Найдите трек или откройте плейлист и нажмите «Слушать».')));
      npAnim = { id: null, cover: null, playing: false };
      return;
    }
    const cover = V.coverOf(t);
    // Как в Apple Music: на паузе обложка мягко «отступает», при продолжении — пружинит обратно;
    // при смене трека старая обложка растворяется поверх новой.
    const playing = P().isPlaying();
    const was = npAnim;
    // Панель перерисовывается и при смене состояния (загрузка → игра). Чтобы анимация смены трека
    // не обрывалась, новые элементы продолжают её с того же места (отрицательная задержка).
    const now = performance.now();
    const fresh = !!(was.id && was.id !== t.id);
    const swapAt = fresh ? now : was.id === t.id ? was.swapAt || 0 : 0;
    const age = now - swapAt;
    const swap = fresh || (swapAt > 0 && age < 750);
    const ghostSrc = fresh ? was.cover : was.id === t.id ? was.ghost : null;
    const art = h('div', { class: `np-art ${(was.id === t.id ? !was.playing : !playing) ? 'paused' : ''}`, onclick: () => V.go('lyrics'), 'data-tip': 'Открыть текст песни' }, ui.thumb(cover, { cls: 'np-cover', ic: 'note' }));
    sc.append(art);
    const row = h('div', { class: `np-row ${swap ? 'swap' : ''}`, style: swap ? { '--age': `${-Math.round(age)}ms` } : null },
      h('div', { class: 'meta' }, h('div', { class: 'np-title link', onclick: () => V.goContext() }, t.title), h('div', { class: 'np-artist link ellipsis', onclick: () => V.go('search', { q: t.artist.split(',')[0] }) }, t.artist)),
      ui.likeBtn(t, 22));
    sc.append(row);
    if (swap) {
      art.classList.add('swap');
      art.style.setProperty('--age', `${-Math.round(age)}ms`);
      if (ghostSrc && ghostSrc !== cover && age < 600) {
        const g = h('img', { class: 'np-ghost', src: ghostSrc, alt: '', 'aria-hidden': 'true', draggable: 'false' });
        art.querySelector('.np-cover').append(g);
        setTimeout(() => g.remove(), 650 - age);
      }
    }
    if (art.classList.contains('paused') !== !playing) { art.getBoundingClientRect(); art.classList.toggle('paused', !playing); }
    npAnim = { id: t.id, cover, playing, swapAt, ghost: ghostSrc };
    if (V.wave && V.wave.isWave()) sc.append(waveCard(t));
    if (V.analysis) sc.append(soundCard(t));
    // Источник
    const pl = P().playable;
    const lt = V.lib.tracks[t.id] || t;
    const srcCard = h('div', { class: 'rp-card' }, h('h3', null, 'Источник'));
    const info = [];
    if (t.src === 'meta') {
      const o = V.ORIGINS[t.origin] || { name: 'импорта' };
      info.push(h('p', null, `Трек из ${o.name}. `, pl ? `Играет с ${V.srcInfo(pl).name}` : P().status ? 'Ищем в бесплатных источниках…' : 'Источник ещё не выбран', pl && lt.matchScore ? ` · совпадение ${lt.matchScore}%` : ''));
    } else if (t.src === 'local') {
      info.push(h('p', { class: 'ellipsis', 'data-tip': t.path }, [codecName(t.codec), t.bitrate ? `${t.bitrate} кбит/с` : null].filter(Boolean).join(' · ') || 'Локальный файл'), h('p', { class: 'ellipsis', style: { fontSize: '13px', marginTop: '4px' } }, t.path));
    } else {
      info.push(h('p', null, SRC_DESC[t.src] || V.srcInfo(t).name));
    }
    srcCard.append(h('div', { class: 'row' }, pl ? ui.badge(pl) : ui.badge(t)), ...info);
    const acts = h('div', { class: 'acts' });
    if (t.src !== 'local' && t.src !== 'url') acts.append(h('button', { class: 'btn btn-dark btn-sm', onclick: () => V.modals.chooseSource(t) }, icon('swap', 16), 'Сменить источник'));
    const link = (pl && pl.link) || t.link;
    if (link) acts.append(h('button', { class: 'btn btn-dark btn-sm', onclick: () => V.api('openExternal', { url: link }) }, icon('external', 16), 'Открыть на сайте'));
    if (t.src === 'local') acts.append(h('button', { class: 'btn btn-dark btn-sm', onclick: () => V.api('showInFolder', { path: t.path }) }, icon('folder', 16), 'Показать в папке'));
    if (acts.childNodes.length) srcCard.append(acts);
    sc.append(srcCard);
    // Текст
    const lyr = h('div', { class: 'rp-card lyr-card' }, h('h3', null, 'Текст песни', h('button', { class: 'btn btn-white btn-sm', onclick: () => V.go('lyrics') }, 'Показать')), h('div', { class: 'lines' }, h('div', { class: 'note' }, 'Загружаем текст…')));
    sc.append(lyr);
    V.coverColor(cover).then((c) => { if (c) lyr.style.setProperty('--lc', V.darken(c, 0.1)); });
    V.lyricsFor(t).then((r) => {
      if (!lyr.isConnected) return;
      const lines = lyr.querySelector('.lines');
      V.clear(lines);
      if (r.instrumental) { lines.append(h('div', null, 'Это инструментальная композиция')); return; }
      if (r.none) { lines.append(h('div', { class: 'note' }, 'Текст для этого трека не найден')); return; }
      if (r.synced) {
        const els = r.synced.filter((l) => l.text).map((l) => { const d = h('div', null, l.text); d.dataset.t = l.t; return d; });
        lines.append(...els);
        let lastI = -2;
        const tick = () => {
          if (!lyr.isConnected) { off(); return; }
          const now = P().time() + 0.3;
          let idx = -1;
          for (let i = 0; i < els.length; i++) if (Number(els[i].dataset.t) <= now) idx = i;
          if (idx === lastI) return;
          lastI = idx;
          els.forEach((e, i) => e.classList.toggle('on', i === idx));
          const start = Math.max(0, idx - 1);
          const top = els[start] ? els[start].offsetTop - lines.offsetTop : 0;
          if (Math.abs(lines.scrollTop - top) > 1) lines.scrollTo({ top, behavior: lines.dataset.ready ? 'smooth' : 'auto' });
          lines.dataset.ready = '1';
        };
        const off = V.bus.on('time', tick);
        tick();
      } else {
        String(r.plain).split('\n').slice(0, 10).forEach((l) => lines.append(h('div', null, l || '\u00a0')));
      }
    });
    // Далее
    const nxt = P().nextTrack();
    const nextCard = h('div', { class: 'rp-card' }, h('h3', null, 'Далее в очереди', h('button', { class: 'btn btn-ghost btn-sm', onclick: () => V.toggleRight('queue', true) }, 'Открыть очередь')));
    nextCard.append(nxt ? qRow(nxt, { onClick: () => P().next() }) : h('p', null, P().repeat === 'all' ? 'Очередь начнётся сначала' : 'После этого трека воспроизведение остановится'));
    sc.append(nextCard);
  }
  // Звучание трека: настроение, темп, тональность, энергия (из анализа звука).
  function soundCard(t) {
    const AN = V.analysis;
    const f = AN.get(t);
    const mid = AN.moodOf(t);
    const m = mid ? AN.mood(mid) : null;
    const manual = AN.manualMood(t);
    const card = h('div', { class: 'rp-card snd-card' }, h('h3', null, 'Звучание'));
    const chip = h('button', { class: `mood-chip ${m ? 'on' : 'none'}`, style: m ? { '--mc': m.color } : null, 'data-tip': 'Изменить настроение трека',
      onclick: (e) => V.moodMenu([t], e.currentTarget) }, icon(m ? m.ic : 'mood', 16), h('span', null, m ? m.name : 'Настроение не определено'), manual ? h('span', { class: 'man' }, 'вручную') : null, icon('down', 14));
    card.append(h('div', { class: 'row' }, chip));
    if (f) {
      const st = (k, v) => h('div', { class: 'snd-st' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
      const e = Math.round((f.e || 0) * 100);
      card.append(h('div', { class: 'snd-stats' },
        st('Темп', f.bpm && f.pu >= 0.38 ? `${Math.round(f.bpm)} BPM` : f.bpm ? 'нечёткий' : '—'),
        st('Тональность', AN.keyName(f) || '—'),
        st('Энергия', h('span', { class: 'snd-bar', style: { '--v': `${e}%` }, 'aria-label': `${e}%` }, h('i')))));
    } else if (AN.failed(t)) {
      card.append(h('p', null, 'Не удалось проанализировать звук этого трека. Настроение можно указать вручную.'));
    } else {
      const btn = h('button', { class: 'btn btn-dark btn-sm', onclick: () => {
        btn.disabled = true;
        btn.replaceChildren(ui.spinner(), 'Анализируем…');
        AN.analyze(t, { net: true, front: true, persist: !!V.lib.tracks[t.id] }).catch(() => { V.toast('Не удалось проанализировать трек', { type: 'err' }); if (btn.isConnected) V.renderRight(); });
      } }, icon('eq', 16), 'Анализировать сейчас');
      card.append(h('p', null, 'Темп, тональность и настроение Justify определяет сам, пока трек играет.'), h('div', { class: 'acts' }, btn));
    }
    return card;
  }
  function waveCard(t) {
    const why = V.wave.why(t);
    return h('div', { class: 'rp-card wv-card' },
      h('h3', null, h('span', { class: 'wv-h3' }, icon('wave', 18), 'Моя волна'), h('button', { class: 'btn btn-ghost btn-sm', onclick: () => V.wave.open() }, 'Настроить')),
      h('p', null, why || 'Трек подобран под ваш вкус'),
      h('div', { class: 'acts' },
        h('button', { class: 'btn btn-dark btn-sm', onclick: () => V.wave.dislike(t) }, icon('thumbDown', 16), 'Не нравится'),
        h('button', { class: 'btn btn-dark btn-sm', onclick: () => V.wave.startFrom(t) }, icon('wave', 16), 'Волна по треку')));
  }
  V.bus.on('analysis', ({ ids } = {}) => {
    const t = P().current;
    if (t && V.settings.rightPanel === 'np' && (!ids || !ids.length || ids.includes(t.id))) V.renderRight();
  });
  V.bus.on('dj', () => { if (V.settings.rightPanel === 'queue') V.renderRight(); });
  function queuePanel(rp) {
    rp.append(h('div', { class: 'rp-head' }, h('div', { class: 't' }, 'Очередь'), closeBtn()));
    const sc = h('div', { class: 'rp-scroll' });
    rp.append(sc);
    const t = P().current;
    if (!t && !P().manual.length) {
      sc.append(h('div', { class: 'rp-empty' }, h('h3', null, 'Очередь пуста'), h('p', null, 'Добавляйте треки через меню «…» → «Добавить в очередь».')));
      return;
    }
    if (t) {
      sc.append(h('div', { class: 'q-label' }, 'Сейчас играет'));
      sc.append(qRow(t, { cur: true, onClick: () => P().toggle() }));
      const nx = P().nextTrack();
      const chip = nx && V.dj ? V.dj.chip(t, nx) : null;
      if (chip) sc.append(chip);
    }
    if (P().manual.length) {
      sc.append(h('div', { class: 'q-label' }, 'Далее в очереди', h('button', { class: 'btn btn-ghost btn-sm', onclick: () => P().clearManual() }, 'Очистить')));
      P().manual.forEach((m, i) => sc.append(qRow(m, { onClick: () => P().playManual(i), onRemove: () => P().removeManual(i) })));
    }
    const rest = [];
    for (let i = P().pos + 1; i < P().order.length && rest.length < 80; i++) rest.push([i, P().trackAt(i)]);
    if (rest.length) {
      sc.append(h('div', { class: 'q-label' }, h('span', { class: 'ellipsis' }, `Далее: ${(P().context && P().context.name) || 'очередь'}`)));
      for (const [i, tr] of rest) sc.append(qRow(tr, { onClick: () => P().jump(i) }));
      const more = P().order.length - P().pos - 1 - rest.length;
      if (more > 0) sc.append(h('p', { class: 'muted', style: { padding: '8px' } }, `и ещё ${V.nTracks(more)}`));
    }
    if (P().context && P().context.type === 'wave') sc.append(h('p', { class: 'muted q-wave' }, icon('wave', 16), 'Волна бесконечна — новые треки появятся сами'));
  }

  // ================= Текст песни =================
  const lyrCache = new Map();
  V.lyricsFor = (t) => {
    if (!t) return Promise.resolve({ none: true });
    if (lyrCache.has(t.id)) return lyrCache.get(t.id);
    const alt = t.src === 'meta' ? V.store.matchOf(t) : null;
    const p = V.api('lyrics', { track: V.store.clean(t), alt: alt ? V.store.clean(alt) : null }).catch(() => ({ none: true }));
    lyrCache.set(t.id, p);
    return p;
  };
  V.views.lyrics = (view) => {
    const t = P().current;
    if (!t) { view.append(ui.empty({ ic: 'mic', title: 'Сейчас ничего не играет', text: 'Включите трек, и здесь появится его текст.' })); return; }
    const box = h('div', { class: 'lyrics-view' });
    view.append(box);
    V.coverColor(V.coverOf(t)).then((c) => { box.style.setProperty('--lc', c ? V.darken(c, 0.1) : '#2e2e3e'); });
    box.append(h('div', { class: 'center-load' }, ui.spinner('lg')));
    V.lyricsFor(t).then((r) => {
      if (!box.isConnected) return;
      V.clear(box);
      const srcEl = h('div', { class: 'src' }, `${t.title} — ${t.artist}`);
      box.append(srcEl);
      if (r.instrumental) { box.append(h('div', { class: 'lyr-plain' }, 'Это инструментальная композиция ♪')); return; }
      if (r.none) { box.append(h('div', { class: 'lyr-plain' }, 'Текст для этого трека не найден.'), h('p', { style: { color: 'rgba(255,255,255,.8)', fontSize: '16px' } }, 'Тексты берутся из открытой базы LRCLIB и с Зайцев.нет.')); return; }
      if (!r.synced) {
        // Обычный текст — по строкам, чтобы под каждой можно было показать перевод.
        const texts = String(r.plain || '').split(/\r?\n/).map((s) => s.trim());
        const pels = texts.map((s) => h('p', { class: `lyr-pl ${s ? '' : 'gap'}` }, s));
        box.append(h('div', { class: 'lyr-plain' }, ...pels), h('p', { style: { color: 'rgba(255,255,255,.8)', marginTop: '32px' } }, `Источник: ${r.source}`));
        if (V.lyricsX) V.lyricsX.attach(box, t, pels, texts, { after: srcEl });
        return;
      }
      // Ряды на экране: строки текста и «ожидания» — три точки с отсчётом до следующей строки
      // (вступление, пустые строки LRC, длинные проигрыши). rows идут по времени; els — только строки
      // из r.synced (по одной на строку, в том же порядке) — их получает lyricsX для перевода.
      const syn = r.synced;
      const rows = [];
      const els = [];
      const nextText = (i) => { for (let j = i + 1; j < syn.length; j++) if (syn[j].text) return syn[j].t; return null; };
      const sungFor = (txt) => Math.max(1, String(txt).length * 0.075 + 0.5); // сколько примерно поётся строка
      const seekTo = (s) => { P().seek(Math.max(0, s)); if (!P().isPlaying()) P().play(); };
      const waitRow = (from, to) => {
        const cnt = h('span', { class: 'lyr-cnt' });
        const el = h('div', { class: 'lyr-wait', 'data-tip': 'Перемотать к тексту', onclick: () => seekTo(to - 1.5) },
          h('span', { class: 'lyr-dots' }, h('i'), h('i'), h('i')), cnt);
        rows.push({ el, t: from, to, kind: 'wait', dots: [...el.querySelectorAll('i')], cnt });
        return el;
      };
      const first = syn.find((l) => l.text);
      if (first && syn[0].text && first.t >= 3) box.append(waitRow(0, first.t));
      syn.forEach((l, i) => {
        if (!l.text) {
          const to = nextText(i);
          const from = i === 0 ? 0 : l.t;
          const el = to != null && to - from >= 4 ? waitRow(from, to) : (() => { const d = h('p', { class: 'lyr-line gap', onclick: () => seekTo(l.t) }, '♪'); rows.push({ el: d, t: l.t, kind: 'gap' }); return d; })();
          els.push(el);
          box.append(el);
          return;
        }
        const words = l.text.split(/\s+/).filter(Boolean);
        const d = h('p', { class: 'lyr-line', onclick: () => seekTo(l.t) });
        const ws = [];
        words.forEach((w, k) => { const s = h('span', { class: 'w' }, w); ws.push(s); d.append(s); if (k < words.length - 1) d.append(' '); });
        // доли строки по буквам: слово загорается, когда до него «доходит» пение
        let acc = 0;
        const total = words.join('').length || 1;
        const spans = words.map((w) => { const a = acc / total; acc += w.length; return [a, acc / total]; });
        const next = i + 1 < syn.length ? syn[i + 1].t : l.t + 6;
        const row = { el: d, t: l.t, kind: 'line', ws, spans, dur: Math.min(sungFor(l.text), Math.max(0.6, (next - l.t) * 0.92)) };
        rows.push(row);
        els.push(d);
        box.append(d);
        // Длинный проигрыш без пустой строки в LRC — тоже покажем отсчёт
        const nt = nextText(i);
        if (nt != null && syn[i + 1] && syn[i + 1].text && nt - l.t >= 14) {
          const from = l.t + Math.min(Math.max(sungFor(l.text) + 2, 3), nt - l.t - 6);
          if (nt - from >= 6) box.append(waitRow(from, nt));
        }
      });
      rows.sort((a, b) => a.t - b.t);
      box.append(h('p', { style: { color: 'rgba(255,255,255,.8)', marginTop: '48px' } }, `Источник: ${r.source}`));
      if (V.lyricsX) V.lyricsX.attach(box, t, els, syn.map((l) => l.text), { after: srcEl });

      // «По словам»: подсветка бежит по строке слово за словом (тайминг строки известен, слов — нет,
      // поэтому темп оценивается по длине строки)
      const kOn = () => V.settings.lyricsKaraoke !== false;
      const kBtn = h('button', { class: `lyr-tool ${kOn() ? 'on' : ''}`, 'aria-pressed': kOn() ? 'true' : 'false', 'data-tip': 'Подсветка бежит по словам, как в караоке' }, icon('mic', 16), h('span', null, 'По словам'));
      kBtn.addEventListener('click', () => {
        V.settings.lyricsKaraoke = !kOn();
        V.store.saveSettings();
        kBtn.classList.toggle('on', kOn());
        kBtn.setAttribute('aria-pressed', kOn() ? 'true' : 'false');
        box.classList.toggle('karaoke', kOn());
      });
      const bar = box.querySelector('.lyr-bar');
      if (bar) bar.insertBefore(kBtn, bar.querySelector('.lyr-note'));
      box.classList.toggle('karaoke', kOn());
      const scroller = $('main-scroll');
      // Как в Apple Music: текущая строка крупнее и ярче, соседние чуть размыты (тем сильнее,
      // чем дальше), а при переходе строки «перетекают» вверх волной — каждая с небольшой задержкой.
      box.classList.add('flow');
      const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const SPRING = getComputedStyle(document.documentElement).getPropertyValue('--spring-soft').trim();
      let userScroll = 0;
      let freeTimer = null;
      const onWheel = () => {
        userScroll = Date.now();
        box.classList.add('free');
        clearTimeout(freeTimer);
        freeTimer = setTimeout(() => box.classList.remove('free'), 4000);
      };
      scroller.addEventListener('wheel', onWheel, { passive: true });
      const anims = new Map();
      const glide = (top) => {
        const from = scroller.scrollTop;
        if (reduced()) { scroller.scrollTop = top; return; }
        if (Math.abs(top - from) > scroller.clientHeight * 1.2) { scroller.scrollTo({ top, behavior: 'smooth' }); return; }
        scroller.scrollTop = top;
        const dy = scroller.scrollTop - from;
        if (Math.abs(dy) < 1) return;
        const lo = Math.min(from, scroller.scrollTop) - 80;
        const hi = Math.max(from, scroller.scrollTop) + scroller.clientHeight + 80;
        let k = 0;
        for (const { el: e } of rows) {
          const y = e.offsetTop;
          if (y + e.offsetHeight < lo || y > hi) continue;
          let start = dy;
          const old = anims.get(e);
          if (old) { start += parseFloat(String(getComputedStyle(e).translate).split(' ')[1]) || 0; old.cancel(); }
          let an = null;
          const kf = [{ translate: `0 ${start.toFixed(1)}px` }, { translate: '0 0' }];
          const o = { duration: 820, delay: Math.min(k, 16) * 32, fill: 'backwards' };
          try { an = e.animate(kf, { ...o, easing: SPRING || 'cubic-bezier(.22,1,.36,1)' }); } catch { an = e.animate(kf, { ...o, easing: 'cubic-bezier(.22,1,.36,1)' }); }
          k++;
          anims.set(e, an);
          an.onfinish = () => { if (anims.get(e) === an) anims.delete(e); };
        }
      };
      let last = -2;
      const tick = () => {
        if (!box.isConnected) { off(); scroller.removeEventListener('wheel', onWheel); clearTimeout(freeTimer); return; }
        const now = P().time() + 0.25;
        let idx = -1;
        for (let i = 0; i < rows.length; i++) if (rows[i].t <= now) idx = i;
        if (idx === last) return;
        const prev = rows[last];
        if (prev && prev.kind === 'line') prev.ws.forEach((w) => w.classList.remove('now'));
        last = idx;
        if (idx >= 0 && Date.now() - userScroll > 4000) {
          const el = rows[idx].el;
          glide(Math.max(0, Math.round(el.offsetTop - scroller.clientHeight * 0.35)));
        }
        rows.forEach((row, i) => {
          const e = row.el;
          e.classList.toggle('on', i === idx);
          e.classList.toggle('past', i < idx);
          const d = idx < 0 ? Math.min(4, i + 1) : Math.min(4, Math.abs(i - idx));
          e.style.setProperty('--bd', d ? `${(0.3 + d * 0.45).toFixed(2)}px` : '0px');
        });
      };
      const off = V.bus.on('time', tick);
      tick();

      // Плавные мелочи — каждый кадр: отсчёт и точки в ожидании, слова в текущей строке, дыхание фона.
      const aura = lyrAura(t, box);
      let raf = 0;
      const frame = () => {
        if (!box.isConnected) { cancelAnimationFrame(raf); aura.remove(); return; }
        raf = requestAnimationFrame(frame);
        aura.pulse();
        const row = rows[last];
        if (!row) return;
        const now = P().time();
        if (row.kind === 'wait') {
          const len = Math.max(0.1, row.to - row.t);
          const p = Math.min(1, Math.max(0, (now - row.t) / len));
          row.dots.forEach((dot, i) => dot.style.setProperty('--f', Math.min(1, Math.max(0, p * 3 - i)).toFixed(3)));
          const left = row.to - now;
          const s = Math.ceil(left);
          const txt = left > 0.05 && s >= 1 ? (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s)) : '';
          if (row.cnt.textContent !== txt) {
            row.cnt.textContent = txt;
            if (txt && s <= 3 && !reduced()) row.cnt.animate([{ transform: 'scale(1.35)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
          }
          row.el.classList.toggle('go', left < 0.7 && left > -1);
          row.el.classList.toggle('last3', s <= 3 && left > 0);
        } else if (row.kind === 'line' && box.classList.contains('karaoke') && !reduced()) {
          const p = (now - row.t) / row.dur;
          row.spans.forEach(([a, b], i) => {
            const f = Math.min(1, Math.max(0, (p - a) / Math.max(0.001, b - a)));
            const w = row.ws[i];
            const v = Math.round(f * 100);
            if (w._v !== v) { w._v = v; w.style.setProperty('--wp', v); }
            w.classList.toggle('now', f > 0 && f < 1);
          });
        }
      };
      raf = requestAnimationFrame(frame);
    });
  };

  // Живой фон текста: обложка, размытая в три пятна, медленно плывёт (как в Apple Music), замирает
  // на паузе и чуть «дышит» в такт басу, если эквалайзер подключён к звуку.
  function lyrAura(t, box) {
    const main = $('main');
    main.querySelectorAll('.lyr-aura').forEach((x) => x.remove());
    const src = V.coverOf(t);
    const inner = h('div', { class: 'lyr-aura-in' });
    const aura = h('div', { class: 'lyr-aura', 'aria-hidden': 'true' }, inner);
    aura.style.setProperty('--lc', box.style.getPropertyValue('--lc') || '#2e2e3e');
    if (src) {
      const url = `url("${String(src).replace(/["\\\n]/g, encodeURIComponent)}")`;
      for (let i = 0; i < 3; i++) inner.append(h('div', { class: `blob b${i}`, style: { backgroundImage: url } }));
    }
    main.prepend(aura);
    main.classList.add('has-aura');
    box.classList.add('aura');
    new MutationObserver((_, mo) => { const c = box.style.getPropertyValue('--lc'); if (c) { aura.style.setProperty('--lc', c); mo.disconnect(); } }).observe(box, { attributes: true, attributeFilter: ['style'] });
    let level = 0;
    let slow = 0.5;
    let buf = null;
    aura.pulse = () => {
      const playing = P().isPlaying();
      aura.classList.toggle('paused', !playing);
      const an = V.eq && V.eq.analyser && V.eq.analyser();
      let target = 0;
      if (an && playing) {
        buf = V.eq.bytes();
        const hz = (an.context.sampleRate || 48000) / an.fftSize;
        const a = Math.max(1, Math.floor(40 / hz));
        const b = Math.max(a + 1, Math.ceil(150 / hz));
        let s = 0;
        for (let i = a; i < b; i++) s += buf[i];
        // отклик на удары, а не на общий уровень: сравниваем с медленным средним
        const bass = s / (b - a) / 255;
        slow += (bass - slow) * 0.02;
        target = Math.min(1, Math.max(0, (bass - slow * 0.92) / 0.22));
      }
      level += (target - level) * (target > level ? 0.45 : 0.07);
      aura.style.setProperty('--pulse', level.toFixed(3));
    };
    const _remove = aura.remove.bind(aura);
    aura.remove = () => { _remove(); if (!main.querySelector('.lyr-aura')) main.classList.remove('has-aura'); };
    return aura;
  }
  V.bus.on('track-change', () => { if (V.route.name === 'lyrics') V.refresh(); });

  // ================= Настройки =================
  const ACCENTS = [['#1ed760', 'Зелёный'], ['#4cb3ff', 'Голубой'], ['#a98bff', 'Сиреневый'], ['#ff6fb5', 'Розовый'], ['#ff8f3d', 'Оранжевый'], ['#f5d33a', 'Жёлтый'], ['#2fe0c3', 'Бирюзовый'], ['#ff5a5f', 'Красный']];
  V.ACCENTS = ACCENTS;
  // ---------- цветовые утилиты акцента ----------
  const parseColor = (c) => {
    if (!c) return null;
    c = String(c).trim();
    let m = c.match(/^#([0-9a-f]{3})$/i);
    if (m) return m[1].split('').map((x) => parseInt(x + x, 16));
    m = c.match(/^#([0-9a-f]{6})$/i);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    if (m) return [+m[1], +m[2], +m[3]];
    return null;
  };
  const toHex = ([r, g, b]) => '#' + [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  const rgb2hsl = ([r, g, b]) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const l = (mx + mn) / 2;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1) || 1);
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (mx === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return [h, s, l];
  };
  const hsl2rgb = (h, s, l) => {
    const f = (n) => {
      const k = (n + h * 12) % 12;
      return Math.round((l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
    };
    return [f(0), f(8), f(4)];
  };
  // Цвет обложки → читаемый акцент: светлота в диапазоне, где чёрный текст на кнопках контрастен,
  // а насыщенность не даёт акценту выродиться в серый (белая обложка — единственное исключение, тогда оставляем фирменный зелёный).
  const readableAccent = (rgb) => {
    const [h, s, l] = rgb2hsl(rgb);
    // Ахроматическая обложка не несёт цвета — оставляем статичный акцент.
    if (s < 0.12) return null;
    return toHex(hsl2rgb(h, Math.max(s, 0.34), Math.min(0.72, Math.max(0.5, l))));
  };
  // Плавный переход акцента (~350 мс) — при динамическом режиме цвет меняется с каждым треком, мигание недопустимо.
  let accAnim = 0;
  V.applyAccent = (c) => {
    const to = parseColor(c);
    if (!to) return;
    const root = document.documentElement.style;
    cancelAnimationFrame(accAnim);
    const from = parseColor(root.getPropertyValue('--accent')) || to;
    if (from.join() === to.join()) {
      root.setProperty('--accent', toHex(to));
      root.setProperty('--accent-hi', `color-mix(in srgb, ${toHex(to)} 82%, #fff)`);
      return;
    }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 350);
      const e = 1 - (1 - k) ** 3;
      const hex = toHex(from.map((f, i) => f + (to[i] - f) * e));
      root.setProperty('--accent', hex);
      root.setProperty('--accent-hi', `color-mix(in srgb, ${hex} 82%, #fff)`);
      if (k < 1) accAnim = requestAnimationFrame(step);
    };
    accAnim = requestAnimationFrame(step);
  };
  // Динамический акцент: цвет интерфейса вслед за обложкой играющего трека.
  let dynAccToken = 0;
  V.dynamicAccent = async () => {
    const my = ++dynAccToken;
    const t = V.player && V.player.current;
    const cover = t ? V.coverOf(t) : '';
    let rgb = null;
    try { rgb = cover ? await V.coverColor(cover) : null; } catch {}
    if (my !== dynAccToken || !V.settings.accentDynamic) return;
    const acc = rgb ? readableAccent(rgb) : null;
    V.applyAccent(acc || V.settings.accent || '#1ed760');
  };
  const dynAccMaybe = () => { if (V.settings.accentDynamic) V.dynamicAccent(); };
  V.bus.on('np', dynAccMaybe);
  V.bus.on('track-change', dynAccMaybe);
  const fmtSize = (b) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1).replace('.', ',').replace(',0', '')} ГБ` : `${Math.max(0, Math.round(b / 1024 ** 2))} МБ`);
  const alive = (el, off) => { if (!document.contains(el)) { off(); return false; } return true; };
  // ---------- Discord ----------
  function dcDescribe(st, c) {
    if (!c.on) return { tone: 'off', t: 'Выключено', d: 'Статус в Discord не показывается.' };
    switch (st.state) {
      case 'ready': return st.error
        ? { tone: 'warn', t: st.user && st.user.name ? `Подключено: ${st.user.name}` : 'Подключено к Discord', d: st.error }
        : { tone: 'ok', t: st.user && st.user.name ? `Подключено: ${st.user.name}` : 'Подключено к Discord', d: 'Статус обновляется сам: трек, исполнитель, обложка и сколько осталось.' };
      case 'connecting': return { tone: 'wait', t: 'Подключаемся к Discord…', d: 'Обычно это пара секунд.' };
      case 'nodiscord': return { tone: 'warn', t: 'Discord не запущен', d: 'Откройте приложение Discord на этом компьютере — Justify подключится сам. Веб-версия Discord статусы от программ не показывает.' };
      case 'badid': return { tone: 'err', t: 'Discord не узнал ID приложения', d: 'Проверьте Application ID на портале Discord и вставьте его заново.' };
      case 'noid': return { tone: 'warn', t: 'Нужен ID приложения', d: 'Discord показывает статус от имени приложения. Создайте его один раз — это бесплатно и займёт минуту.' };
      default: return { tone: 'off', t: 'Выключено', d: '' };
    }
  }
  function dcCard() {
    const p = P();
    const t = p.current;
    const c = V.discord.settings();
    const cover = t && c.cover !== false ? V.coverOf(t) : null;
    const playing = p.isPlaying();
    const hidden = !t || (!playing && !c.paused);
    return h('div', { class: `dc-card ${hidden ? 'dc-empty' : ''}`, 'aria-hidden': 'true' },
      h('div', { class: 'dc-cap' }, 'Слушает Justify'),
      h('div', { class: 'dc-body' },
        h('div', { class: 'dc-art' }, cover && /^https:/i.test(cover) ? h('img', { src: cover, alt: '', loading: 'lazy' }) : icon('note', 22),
          c.eq !== false && !hidden ? h('span', { class: `dc-badge ${playing ? 'on' : ''}` }, h('i'), h('i'), h('i'), h('i')) : null),
        h('div', { class: 'dc-lines' },
          hidden
            ? h('div', { class: 'dc-l1' }, t ? 'На паузе статус скрыт' : 'Включите любой трек')
            : [h('div', { class: 'dc-l1 ellipsis' }, t.title || 'Без названия'),
              h('div', { class: 'dc-l2 ellipsis' }, playing ? (c.lyrics && V.discord.lyricNow && V.discord.lyricNow() ? `«${V.discord.lyricNow()}»` : t.artist || '') : `На паузе${t.artist ? ` · ${t.artist}` : ''}`),
              h('div', { class: 'dc-l3 ellipsis' }, t.album || '')])));
  }
  function discordSection(row) {
    const D = V.discord;
    const sec = h('section', { class: 'set-section', 'data-sec': 'discord' }, h('h2', null, 'Discord'),
      h('p', { class: 'd' }, 'Друзья в Discord увидят в вашем профиле «Слушает Justify»: трек, исполнитель, обложка и время до конца — как у Spotify.'));
    const box = h('div');
    sec.append(box);
    // Строку статуса и карточку обновляем отдельно, чтобы поле ID не теряло фокус.
    const stT = h('div', { class: 't dc-st' });
    const stD = h('div', { class: 'd' });
    const dot = h('span', { class: 'dc-dot' });
    const reBtn = h('button', { class: 'btn btn-ghost', onclick: () => D.reconnect() }, icon('refresh', 16), 'Переподключить');
    const cardBox = h('div', { class: 'dc-card-box' });
    const syncSt = () => {
      const c = D.settings();
      const x = dcDescribe(D.status(), c);
      dot.className = `dc-dot ${x.tone}`;
      stT.replaceChildren(dot, h('span', null, x.t));
      stD.textContent = x.d;
      reBtn.style.display = !c.on || D.status().state === 'noid' || D.status().state === 'off' ? 'none' : '';
      cardBox.replaceChildren(dcCard());
    };
    const render = () => {
      V.clear(box);
      const c = D.settings();
      const st = D.status();
      const sub = h('div', { class: `set-sub ${c.on ? '' : 'off'}` });
      const sw = (k, label) => ui.switch(!!c[k], (on) => { D.set({ [k]: on }); syncSt(); }, label);
      const idIn = h('input', { class: 'input dc-id', type: 'text', inputmode: 'numeric', maxlength: 24, spellcheck: 'false', autocomplete: 'off', value: c.clientId || '',
        placeholder: st.builtin ? 'Встроенный ID Justify' : 'Например, 1234567890123456789', 'aria-label': 'ID приложения Discord' });
      const idHint = h('div', { class: 'd dc-hint' });
      const saveId = V.debounce(() => {
        const v = idIn.value.replace(/\D+/g, '');
        if (v && !D.validId(v)) { idHint.textContent = 'Application ID — это число из 17–20 цифр.'; idHint.classList.add('bad'); return; }
        idHint.textContent = '';
        idHint.classList.remove('bad');
        if (v !== (D.settings().clientId || '')) D.set({ clientId: v });
      }, 500);
      idIn.addEventListener('input', () => { const v = idIn.value.replace(/[^\d]/g, ''); if (v !== idIn.value) idIn.value = v; saveId(); });
      idIn.addEventListener('paste', () => setTimeout(saveId, 0));
      const portal = h('button', { class: 'btn btn-outline', onclick: () => V.api('openExternal', { url: D.PORTAL }) }, icon('link', 16), 'Портал Discord');
      const how = h('details', { class: 'dc-how', open: !c.clientId && !st.builtin ? '' : null },
        h('summary', null, 'Как подключить — один раз и навсегда'),
        h('ol', { class: 'steps' },
          h('li', null, 'Нажмите «Портал Discord» и войдите своим аккаунтом Discord.'),
          h('li', null, 'Нажмите New Application и назовите приложение «Justify» — это имя друзья увидят в статусе «Слушает Justify».'),
          h('li', null, 'По желанию загрузите App Icon — значок появится рядом с обложкой трека.'),
          h('li', null, 'На странице General Information скопируйте Application ID и вставьте его в поле выше.'),
          h('li', null, 'Discord должен быть запущен на этом компьютере, а в его настройках «Конфиденциальность активности» — включён показ вашей активности.')));
      sub.append(
        h('div', { class: 'set-row dc-status' }, h('div', { style: { minWidth: 0 } }, stT, stD), h('div', { class: 'ctl' }, reBtn)),
        h('div', { class: 'set-row dc-idrow' },
          h('div', { style: { minWidth: 0, flex: 1 } }, h('div', { class: 't' }, 'ID приложения'),
            h('div', { class: 'd' }, st.builtin ? 'Justify уже знает свой ID — поле можно оставить пустым или указать ID своего приложения.' : 'Application ID с портала Discord. Его достаточно ввести один раз.'),
            h('div', { class: 'input-row dc-in' }, idIn, portal), idHint, how)),
        h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, 'Так увидят друзья'), h('div', { class: 'd' }, 'Карточка в профиле и списке участников сервера.')), cardBox),
        row('Обложка трека', 'Большая картинка в карточке статуса.', sw('cover', 'Обложка трека')),
        row('Кнопка «Слушать»', 'Ссылка на трек на YouTube, SoundCloud, в Яндекс Музыке и других сервисах. Её видят друзья, вы сами — нет.', sw('button', 'Кнопка «Слушать»')),
        row('Показывать на паузе', 'Вместо того чтобы скрывать статус, писать «На паузе».', sw('paused', 'Показывать на паузе')),
        row('Значок-эквалайзер на обложке', 'В углу обложки — живой монохромный эквалайзер, пока играет, и пауза, когда нет. При наведении — «Моя волна · Бодро» или источник.', sw('eq', 'Значок-эквалайзер на обложке')),
        row('Строка текста песни', 'Вместо исполнителя — строка, которая звучит сейчас (если у песни есть текст с таймингом). Её же видно в списке участников: «Слушает «…»».', sw('lyrics', 'Строка текста песни')),
        row('Кнопка «Скачать Justify»', 'Вторая кнопка в статусе ведёт на страницу Justify на GitHub.', sw('dl', 'Кнопка «Скачать Justify»')));
      box.append(
        row('Показывать, что я слушаю', 'Статус в профиле Discord, пока играет музыка.', ui.switch(!!c.on, (on) => { D.set({ on }); render(); }, 'Показывать, что я слушаю')),
        sub);
      syncSt();
    };
    render();
    const offs = [V.bus.on('discord', () => alive()), V.bus.on('np', () => alive()), V.bus.on('player', () => alive())];
    function alive() {
      if (!document.contains(sec)) { offs.forEach((f) => f && f()); return; }
      syncSt();
    }
    return sec;
  }

  // ---------- Прокси и VPN ----------
  const PX_MODES = [
    { id: 'system', name: 'Как в Windows', d: 'Justify берёт настройки Windows. Если VPN-клиент работает в режиме «весь компьютер» (TUN) или «системный прокси», музыка уже идёт через него — менять ничего не нужно.' },
    { id: 'manual', name: 'Свой прокси', d: 'Через этот прокси идёт весь трафик Justify: поиск, музыка, модуль YouTube, обложки и обновления. Другие программы это не затрагивает.' },
    { id: 'direct', name: 'Напрямую', d: 'Без прокси, даже если он включён в Windows.' },
  ];
  const PX_TYPES = [['socks5', 'SOCKS5'], ['http', 'HTTP'], ['https', 'HTTPS']];
  const PX_URL = /^(socks5h?|socks|https?):\/\//i;
  function proxySection(row) {
    const sec = h('section', { class: 'set-section', 'data-sec': 'network' }, h('h2', null, 'Прокси и VPN'),
      h('p', { class: 'd' }, 'Если у вас не открываются YouTube, SoundCloud или другие источники, пустите Justify через свой прокси или локальный порт VPN-клиента.'));
    const box = h('div');
    const result = h('div', { class: 'px-result', 'aria-live': 'polite' });
    sec.append(box, result);
    let st = null;
    let draft = null;
    let busy = false;
    const fromState = (s) => ({ mode: s.mode, type: s.type, host: s.host || '', port: s.port ? String(s.port) : '', user: s.user || '', pass: '', bypass: s.bypass || '' });
    const dirty = () => !!st && (['mode', 'type', 'host', 'user', 'bypass'].some((k) => draft[k] !== fromState(st)[k]) || String(draft.port) !== fromState(st).port || !!draft.pass);
    const hint = h('div', { class: 'd dc-hint' });
    const setHint = (text) => { hint.textContent = text || ''; hint.classList.toggle('bad', !!text); };

    async function save(extra = {}, { quiet = false } = {}) {
      busy = true;
      render();
      try {
        const payload = { mode: draft.mode, type: draft.type, host: draft.host.trim(), port: Number(draft.port) || 0, user: draft.user.trim(), bypass: draft.bypass, ...extra };
        if (draft.pass) payload.pass = draft.pass;
        if (!payload.user && !draft.pass && !extra.url) payload.clearPass = true;
        st = await V.api('proxySet', payload);
        draft = fromState(st);
        setHint('');
        if (!quiet) V.toast(st.mode === 'manual' ? `Прокси ${st.host}:${st.port} включён` : st.mode === 'direct' ? 'Justify работает напрямую, без прокси' : 'Justify использует настройки Windows', { type: 'ok' });
        result.replaceChildren();
        return true;
      } catch (e) {
        setHint(e.message);
        return false;
      } finally {
        busy = false;
        render();
      }
    }

    async function test() {
      if (dirty() && !(await save({}, { quiet: true }))) return;
      busy = true;
      render();
      result.replaceChildren(h('div', { class: 'set-row' }, h('div', { class: 'd px-wait' }, ui.spinner(), 'Проверяем источники…')));
      try {
        const r = await V.api('proxyTest');
        const okAll = r.results.length && r.results.every((x) => x.ok);
        const lines = r.proxy ? [{ name: 'Прокси', ...r.proxy }, ...r.results] : r.results;
        result.replaceChildren(h('div', { class: 'set-row px-res' },
          h('div', { style: { minWidth: 0 } },
            h('div', { class: 't' }, r.proxy && !r.proxy.ok ? 'Прокси не работает' : okAll ? 'Все источники доступны' : r.results.some((x) => x.ok) ? 'Часть источников недоступна' : 'Источники недоступны'),
            h('div', { class: 'd' }, `Соединение: ${r.via}`),
            h('ul', { class: 'px-list' }, lines.map((x) => h('li', null,
              h('span', { class: `dc-dot ${x.ok ? 'ok' : 'err'}` }),
              h('span', { class: 'px-n' }, x.name),
              h('span', { class: 'd' }, x.ok ? `${x.ms} мс` : x.error)))))));
      } catch (e) {
        result.replaceChildren(h('div', { class: 'set-row' }, h('div', { class: 'd dc-hint bad' }, e.message)));
      } finally {
        busy = false;
        render();
      }
    }

    const field = (key, attrs = {}) => {
      const el = h('input', { class: 'input', type: 'text', spellcheck: 'false', autocomplete: 'off', value: draft[key], ...attrs });
      // Ссылку вида socks5://логин:пароль@адрес:порт можно вставить в любое поле — разберём сами.
      const asUrl = () => {
        const v = el.value.trim();
        if (!PX_URL.test(v) || !/:\d+/.test(v.replace(PX_URL, ''))) return false;
        el.value = '';
        draft[key] = fromState(st)[key] || '';
        save({ url: v });
        return true;
      };
      el.addEventListener('input', () => { draft[key] = el.value; syncButtons(); });
      el.addEventListener('paste', () => setTimeout(asUrl, 0));
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !asUrl() && dirty()) save(); });
      return el;
    };
    const saveBtn = h('button', { class: 'btn btn-white', onclick: () => save() }, 'Сохранить');
    const testBtn = h('button', { class: 'btn btn-outline', onclick: () => test() }, icon('refresh', 16), 'Проверить');
    const syncButtons = () => { saveBtn.disabled = busy || !dirty(); testBtn.disabled = busy; };

    function render() {
      if (!st) return;
      V.clear(box);
      const mode = PX_MODES.find((m) => m.id === draft.mode) || PX_MODES[0];
      box.append(row('Подключение', mode.d, h('div', { class: 'eq-seg' }, PX_MODES.map((m) => h('button', {
        class: `seg-b ${draft.mode === m.id ? 'on' : ''}`, disabled: busy,
        onclick: () => {
          if (draft.mode === m.id) return;
          draft.mode = m.id;
          setHint('');
          result.replaceChildren();
          // «Свой прокси» без адреса — сначала покажем поля, сохраним по кнопке.
          if (m.id !== 'manual' || (draft.host && draft.port)) save(); else render();
        },
      }, m.name)))));
      if (draft.mode === 'manual') {
        const hostIn = field('host', { placeholder: '127.0.0.1 или proxy.example.com', 'aria-label': 'Адрес прокси' });
        const portIn = field('port', { class: 'input px-port', inputmode: 'numeric', maxlength: 5, placeholder: 'Порт', 'aria-label': 'Порт прокси' });
        const userIn = field('user', { placeholder: 'Логин (необязательно)', 'aria-label': 'Логин прокси' });
        const passIn = field('pass', { type: 'password', placeholder: st.hasPass && draft.user ? 'Пароль сохранён' : 'Пароль (необязательно)', 'aria-label': 'Пароль прокси' });
        const bypassIn = field('bypass', { placeholder: 'music.yandex.ru, zaycev.net', 'aria-label': 'Сайты без прокси' });
        const sub = h('div', { class: 'set-sub' },
          row('Тип', 'Для VPN-клиентов обычно SOCKS5.', h('div', { class: 'eq-seg' }, PX_TYPES.map(([id, name]) => h('button', {
            class: `seg-b ${draft.type === id ? 'on' : ''}`, disabled: busy,
            onclick: () => { draft.type = id; render(); },
          }, name)))),
          h('div', { class: 'set-row px-addr-row' },
            h('div', { style: { minWidth: 0, flex: 1 } }, h('div', { class: 't' }, 'Адрес и порт'),
              h('div', { class: 'd' }, 'Можно вставить ссылку целиком: socks5://логин:пароль@адрес:порт.'),
              h('div', { class: 'input-row px-in' }, hostIn, portIn), hint)),
          h('div', { class: 'set-row px-addr-row' },
            h('div', { style: { minWidth: 0, flex: 1 } }, h('div', { class: 't' }, 'Логин и пароль'),
              h('div', { class: 'd' }, 'Если прокси их требует. Пароль хранится зашифрованным на этом компьютере.'),
              h('div', { class: 'input-row px-in' }, userIn, passIn))),
          h('div', { class: 'set-row px-addr-row' },
            h('div', { style: { minWidth: 0, flex: 1 } }, h('div', { class: 't' }, 'Не использовать прокси для'),
              h('div', { class: 'd' }, 'Сайты через запятую пойдут напрямую — например, российские сервисы, которые работают и так.'),
              h('div', { class: 'input-row px-in' }, bypassIn))),
          h('div', { class: 'set-row' }, h('div', null), h('div', { class: 'ctl' }, testBtn, saveBtn)),
          h('details', { class: 'dc-how px-how', open: !st.host ? '' : null },
            h('summary', null, 'Как подключить VPN-клиент'),
            h('ol', { class: 'steps' },
              h('li', null, 'Запустите VPN-клиент и подключитесь к серверу, как обычно.'),
              h('li', null, 'Найдите в его настройках локальный порт («Локальный порт SOCKS», «Mixed port»). Обычно это: v2rayN — 10808, Hiddify — 12334, NekoBox — 2080, Clash Verge — 7890.'),
              h('li', null, 'Здесь выберите тип SOCKS5, адрес 127.0.0.1 и этот порт, затем нажмите «Проверить».'),
              h('li', null, 'Ключи vless://, vmess:// и ss:// вставляются в сам VPN-клиент, а не в Justify.'))));
        box.append(sub);
      } else {
        box.append(h('div', { class: 'set-row' }, h('div', null, hint), h('div', { class: 'ctl' }, testBtn)));
      }
      syncButtons();
    }

    V.api('proxyGet').then((s) => { st = s; draft = fromState(s); render(); }).catch((e) => box.append(h('div', { class: 'd dc-hint bad' }, e.message)));
    return sec;
  }

  // ---------- Cookies YouTube ----------
  function ytCookiesBlock(row) {
    const box = h('div');
    let busy = false;
    const fmtDate = (t) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    const run = async (btn, label, fn) => {
      if (busy) return;
      busy = true;
      const old = btn.textContent;
      btn.disabled = true;
      btn.textContent = label;
      try {
        const st = await fn();
        if (st) { render(st); if (st.on) V.toast(st.loggedIn ? 'Cookies YouTube подключены — вход в аккаунт найден' : 'Cookies YouTube подключены, но входа в аккаунт в них нет', { type: st.loggedIn ? 'ok' : 'info' }); }
        else { btn.disabled = false; btn.textContent = old; }
      } catch (e) {
        V.toast(e.message, { type: 'err' });
        btn.disabled = false;
        btn.textContent = old;
      } finally { busy = false; }
    };
    const browserMenu = (btn, st) => ui.menuAt(btn, [
      { label: 'Откуда взять cookies', header: true },
      ...st.browsers.map((b) => ({ label: b.installed ? b.name : `${b.name} — не найден`, disabled: !b.installed,
        onClick: () => run(btn, 'Читаем cookies…', () => V.api('ytCookiesBrowser', { browser: b.id })) })),
    ]);
    function render(st) {
      V.clear(box);
      const fromBrowser = h('button', { class: 'btn btn-outline', onclick: (e) => browserMenu(e.currentTarget, st) }, icon('user', 16), st.on && st.source === 'browser' ? 'Обновить' : 'Взять из браузера');
      const fromFile = h('button', { class: 'btn btn-ghost', onclick: (e) => run(e.currentTarget, 'Читаем файл…', () => V.api('ytCookiesFile')) }, 'Из файла…');
      const off = h('button', { class: 'btn btn-ghost', onclick: (e) => run(e.currentTarget, 'Отключаем…', () => V.api('ytCookiesClear')) }, 'Отключить');
      const desc = st.on
        ? `${st.source === 'browser' ? `Из браузера ${st.name}` : `Из файла ${st.name}`} · ${st.loggedIn ? 'вход в аккаунт есть' : 'без входа в аккаунт — помогает слабее'} · обновлены ${fmtDate(st.at)}.`
        : 'Если YouTube пишет «подтвердите, что вы не бот», возьмите cookies из браузера, в котором вы вошли на youtube.com. Сохраняются только cookies YouTube.';
      box.append(
        row(st.on ? 'Cookies YouTube подключены' : 'Cookies YouTube', desc, st.on ? [fromBrowser, fromFile, off] : [fromBrowser, fromFile]),
        h('details', { class: 'dc-how px-how' },
          h('summary', null, 'Подробнее и что делать с Яндекс Браузером'),
          h('ol', { class: 'steps' },
            h('li', null, 'Войдите на youtube.com в браузере. Лучше отдельным, не основным аккаунтом: YouTube иногда ограничивает аккаунты, которыми пользуются через сторонние программы.'),
            h('li', null, 'Нажмите «Взять из браузера». Chrome и Edge нужно сначала полностью закрыть, иначе они не дают прочитать cookies.'),
            h('li', null, 'Яндекс Браузер так не поддерживается, а новые Chrome могут шифровать cookies по-своему. Тогда поставьте расширение «Get cookies.txt LOCALLY», откройте youtube.com, выгрузите cookies.txt и нажмите «Из файла…».'),
            h('li', null, 'Если YouTube снова начнёт просить подтверждение, обновите cookies: они со временем устаревают.'))));
    }
    V.api('ytCookies').then(render).catch(() => {});
    return box;
  }

  V.views.settings = (view, params = {}) => {
    // Поиск по настройкам: фильтрует строки по названию и описанию; совпадение с заголовком
    // секции показывает её целиком. Асинхронно догружающиеся строки (Discord, cookies) —
    // через MutationObserver, пока поле не пустое.
    const setQ = h('input', { class: 'set-q', type: 'search', placeholder: 'Найти в настройках', 'aria-label': 'Найти в настройках', spellcheck: 'false' });
    const none = h('div', { class: 'set-none', style: { display: 'none' } });
    const ROW_SEL = '.set-row, .src-row, .wsrc-row';
    const applyFilter = () => {
      const query = V.norm(setQ.value).trim();
      const secs = box.querySelectorAll('.set-section');
      if (!query) {
        for (const el of box.querySelectorAll('.setf')) el.classList.remove('setf');
        for (const s of secs) s.classList.remove('setf-off');
        none.style.display = 'none';
        return;
      }
      let any = false;
      for (const sec of secs) {
        const headHit = V.norm([...sec.querySelectorAll(':scope > h2, :scope > p, :scope > details > summary, :scope > .set-block > .set-block-h')].map((c) => c.textContent).join(' ')).includes(query);
        let shown = 0;
        for (const r of sec.querySelectorAll(ROW_SEL)) {
          const hit = headHit || V.norm(r.textContent).includes(query);
          r.classList.toggle('setf', !hit);
          if (hit) shown++;
        }
        sec.classList.toggle('setf-off', !headHit && shown === 0);
        if (headHit || shown) any = true;
      }
      none.style.display = any ? 'none' : '';
      if (!any) none.replaceChildren(icon('search', 32), h('p', null, `По запросу «${setQ.value.trim()}» в настройках ничего нет`), h('p', { class: 'd' }, 'Попробуйте другие слова: например «звук», «кэш», «прокси», «обновление».'));
    };
    let watching = false;
    const mo = new MutationObserver(V.debounce(() => {
      if (!box.isConnected) { mo.disconnect(); return; }
      if (V.norm(setQ.value).trim()) applyFilter();
    }, 40));
    setQ.addEventListener('input', () => { if (!watching) { watching = true; mo.observe(box, { childList: true, subtree: true }); } applyFilter(); });
    setQ.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setQ.value = ''; applyFilter(); setQ.blur(); } });
    const head = h('div', { class: 'set-head' },
      h('h1', { class: 'page-title' }, 'Настройки'),
      h('div', { class: 'set-head-r' },
        h('div', { class: 'search set-search' }, h('span', { class: 'lead' }, icon('search', 20)), setQ),
        V.setup ? h('button', { class: 'btn btn-outline', 'data-tip': 'Вкус, источники «Моей волны», переходы и цвет — за минуту', onclick: () => V.setup.open() }, icon('rocket', 16), 'Быстрая настройка') : null));
    const box = h('div', { class: 'settings' }, head, none);
    view.append(box);
    // Аккаунт «Тише» — первым: вход, синхронизация, статус для друзей.
    if (V.account) box.append(V.account.section((t, d, ctl) => h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, t), d && h('div', { class: 'd' }, d)), h('div', { class: 'ctl' }, ctl))));
    if (params.section) setTimeout(() => { const el = box.querySelector(`[data-sec="${params.section}"]`); if (el) el.scrollIntoView({ block: 'start' }); }, 30);
    // Источники
    const srcBox = h('div');
    const renderSources = () => {
      V.clear(srcBox);
      V.settings.sources.forEach((s, i) => {
        const info = V.SOURCES[s.id];
        const move = (d) => { const arr = V.settings.sources; const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; V.store.saveSettings(); renderSources(); };
        srcBox.append(h('div', { class: 'src-row' },
          h('div', { class: 'ord' }, i + 1),
          h('div', { class: 'src-logo', style: { '--b': info.color } }, info.letter),
          h('div', { style: { minWidth: 0 } }, h('div', { class: 't' }, info.name), h('div', { class: 'd' }, info.desc)),
          h('div', { class: 'moves' },
            h('button', { class: 'icon-btn', 'aria-label': `Поднять ${info.name}`, 'data-tip': 'Выше', disabled: i === 0, onclick: () => move(-1) }, icon('up', 20)),
            h('button', { class: 'icon-btn', 'aria-label': `Опустить ${info.name}`, 'data-tip': 'Ниже', disabled: i === V.settings.sources.length - 1, onclick: () => move(1) }, icon('down', 20))),
          ui.switch(s.on, (on) => { s.on = on; V.store.saveSettings(); }, `Источник ${info.name}`)));
      });
    };
    renderSources();
    box.append(h('section', { class: 'set-section' }, h('h2', null, 'Источники музыки'),
      h('p', { class: 'd' }, 'Поиск идёт по всем включённым источникам. Для импортированных треков Justify ищет совпадение сверху вниз — поставьте любимый источник первым.'), srcBox));
    // Воспроизведение
    const row = (t, d, ctl) => h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, t), d && h('div', { class: 'd' }, d)), h('div', { class: 'ctl' }, ctl));
    // Медиаклавиши: по умолчанию — через панель мультимедиа Windows; перехват — только по выбору.
    const mkD = h('div', { class: 'd' });
    const syncMk = () => {
      const st = V.mediaKeys && V.mediaKeys.status;
      const on = V.settings.mediaKeys === true;
      mkD.textContent = on && st && !st.active && st.failed && st.failed.length
        ? 'Клавиши уже заняла другая программа, поэтому они работают через панель мультимедиа Windows. Закройте ту программу и включите переключатель заново.'
        : on
          ? 'Клавиши «Пауза», «Следующий» и «Предыдущий» на клавиатуре управляют Justify, даже если в браузере или другом плеере тоже что-то играет. Кнопки в панели мультимедиа Windows при этом могут не отвечать — тогда выключите и перезапустите Justify.'
          : 'Сейчас клавиши работают через панель мультимедиа Windows, как в браузере. Включите, если они переключают другую программу вместо Justify.';
    };
    const mkRow = h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, 'Медиаклавиши всегда управляют Justify'), mkD),
      h('div', { class: 'ctl' }, ui.switch(V.settings.mediaKeys === true, (on) => { V.mediaKeys.set(on).then(syncMk); syncMk(); }, 'Медиаклавиши всегда управляют Justify')));
    syncMk();
    const offMk = V.bus.on('media-keys', () => { if (alive(mkRow, offMk)) syncMk(); });
    box.append(h('section', { class: 'set-section' }, h('h2', null, 'Воспроизведение'),
      row('Подбирать источники заранее', 'После импорта плейлиста Justify в фоне найдёт каждый трек, чтобы он сразу начинал играть.', ui.switch(V.settings.autoMatch, (on) => { V.settings.autoMatch = on; V.store.saveSettings(); }, 'Подбирать источники заранее')),
      row('Пропускать недоступные треки', 'Если трек не удалось воспроизвести, сразу переходить к следующему.', ui.switch(V.settings.autoSkip, (on) => { V.settings.autoSkip = on; V.store.saveSettings(); }, 'Пропускать недоступные треки')),
      mkRow));
    // Звук
    const eqD = h('div', { class: 'd' });
    const eqSw = ui.switch(!!V.settings.eq.on, (on) => V.eq.setOn(on), 'Эквалайзер');
    const eqRow = h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, 'Эквалайзер'), eqD),
      h('div', { class: 'ctl' }, h('button', { class: 'btn btn-outline', onclick: () => V.eq.open() }, icon('tune', 16), 'Настроить'), eqSw));
    const syncEq = () => {
      const e = V.eq.state();
      eqD.textContent = e.on
        ? `Включён: ${V.eq.presetName()} · ${e.bands} полос${e.preamp ? ` · предусиление ${e.preamp > 0 ? '+' : '−'}${String(Math.abs(e.preamp)).replace('.', ',')} дБ` : ''}`
        : '6 или 12 полос на выбор, 22 пресета, своя кривая и предусиление.';
      eqSw.classList.toggle('on', e.on);
      eqSw.setAttribute('aria-checked', e.on ? 'true' : 'false');
    };
    syncEq();
    const offEq = V.bus.on('eq', () => { if (alive(eqRow, offEq)) syncEq(); });
    box.append(h('section', { class: 'set-section', 'data-sec': 'sound' }, h('h2', null, 'Звук'), eqRow));
    // Переходы (DJ)
    const djBox = h('div');
    const renderDj = () => {
      V.clear(djBox);
      const d = V.dj.state();
      djBox.append(
        row('Режим', V.dj.summary(), h('div', { class: 'eq-seg' }, V.dj.MODES.map((m) => h('button', { class: `seg-b ${d.mode === m.id ? 'on' : ''}`, onclick: () => V.dj.set({ mode: m.id }) }, m.name)))),
        row('Стиль, длительность и тонкие настройки', '8 стилей: плавный, подъём, смешивание в такт, эхо, фильтр, стоп пластинки и другие. Предпросмотр кривых громкости.',
          h('button', { class: 'btn btn-outline', onclick: () => V.dj.open() }, icon('dj', 16), 'Настроить')));
    };
    renderDj();
    const offDj = V.bus.on('dj-settings', () => { if (alive(djBox, offDj)) renderDj(); });
    box.append(h('section', { class: 'set-section', 'data-sec': 'dj' }, h('h2', null, 'Переходы между треками'),
      h('p', { class: 'd' }, 'Как у диджея: следующий трек вступает, пока текущий затихает. Режим «Авто-DJ» сам выбирает стиль под каждую пару треков по темпу и энергии.'), djBox));
    // Моя волна
    const wvTop = h('div');
    const wvBottom = h('div');
    const wvSrc = V.wave.sourcesEditor();
    const wvSrcReset = h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { V.wave.set({ srcs: V.wave.defaultSrcs() }); wvSrc.refresh(); } }, icon('refresh', 16), 'Вернуть как было');
    const renderWv = () => {
      V.clear(wvTop);
      V.clear(wvBottom);
      const L = V.wave.learned();
      wvSrcReset.disabled = JSON.stringify(V.wave.state().srcs) === JSON.stringify(V.wave.defaultSrcs());
      wvTop.append(row('Подбор', V.wave.summary(), h('button', { class: 'btn btn-outline', onclick: () => V.wave.open('mix') }, icon('tune', 16), 'Настроить')),
        row('Живая визуализация', 'Светящееся поле вокруг обложки: частицы в цветах трека танцуют в такт музыке и растворяются в бесконечных шлейфах. Если компьютер слабый — выключите, останутся простые волны.',
          ui.switch(V.settings.wave3d !== false, (on) => { V.settings.wave3d = !!on; V.store.saveSettings(); V.bus.emit('wave3d'); }, 'Живая визуализация')));
      wvBottom.append(
        row('Ваш вкус', V.wave.tasteSummary(), h('button', { class: 'btn btn-outline', onclick: () => V.wave.open('taste') }, icon('edit', 16), 'Изменить')),
        row('Обучение', L.rated ? `Волна учла ${L.rated} ${V.plural(L.rated, ['оценку', 'оценки', 'оценок'])} и знает ${L.artists} ${V.plural(L.artists, ['артиста', 'артистов', 'артистов'])}${L.bans ? `; скрыто треков: ${L.bans}` : ''}.` : 'Пока волна знает только ваши лайки и плейлисты. Она учится, когда вы дослушиваете или пропускаете треки.',
          h('button', { class: 'btn btn-ghost', disabled: !L.rated && !L.bans && !L.artists, onclick: async () => { if (await ui.confirm({ title: 'Сбросить обучение волны?', text: 'Волна забудет пропуски, прослушивания и скрытые треки. Лайки и плейлисты останутся.', ok: 'Сбросить' })) { V.wave.resetLearning(); renderWv(); } } }, 'Сбросить')));
    };
    renderWv();
    const offWv = V.bus.on('wave', () => { if (alive(wvTop, offWv)) renderWv(); });
    box.append(h('section', { class: 'set-section', 'data-sec': 'wave' }, h('h2', null, 'Моя волна'),
      h('p', { class: 'd' }, 'Бесконечный поток: знакомое из вашей медиатеки вперемешку с новыми треками, похожими на ваши. Включается на главной.'),
      wvTop,
      h('div', { class: 'set-block', 'data-sec': 'wave-src' },
        h('div', { class: 'set-block-h' },
          h('div', null, h('div', { class: 't' }, 'Откуда брать треки'),
            h('div', { class: 'd' }, 'Чем выше источник, тем больше из него треков в волне. Тяните строку за ручку или нажимайте стрелки, ненужное — выключите.')),
          wvSrcReset),
        wvSrc),
      wvBottom));
    // Forza Horizon 6
    if (V.forza) box.append(V.forza.section(row));
    // Островок
    const isBox = h('div');
    const renderIs = () => {
      V.clear(isBox);
      const c = V.island.settings();
      const sub = h('div', { class: `set-sub ${c.on ? '' : 'off'}` });
      const sw2 = (k, label) => ui.switch(!!c[k], (on) => V.island.set({ [k]: on }), label);
      const seg = (list, key, fmt) => h('div', { class: 'eq-seg' }, list.map((x) => {
        const id = typeof x === 'object' ? x.id : x;
        return h('button', { class: `seg-b ${c[key] === id ? 'on' : ''}`, onclick: () => { V.island.set({ [key]: id }); renderIs(); } }, fmt ? fmt(x) : x.name);
      }));
      sub.append(
        row('При смене трека', 'Название, исполнитель и обложка. Если трек пропущен — покажем, какой именно.', sw2('track', 'При смене трека')),
        row('При паузе и продолжении', 'Компактная плашка со значком паузы или эквалайзером.', sw2('play', 'При паузе и продолжении')),
        row('Когда окно не в фокусе', 'Показывать и тогда, когда Justify открыт, но вы работаете в другом окне.', sw2('unfocused', 'Когда окно не в фокусе')),
        row('Сколько показывать', 'Наведите курсор — чёлка не исчезнет и раскроется: перемотка, лайк и кнопки управления.', seg(V.island.DURATIONS, 'duration', (x) => `${x} с`)),
        row('Положение', 'У верхнего края экрана, на котором сейчас курсор.', seg(V.island.POS, 'pos')),
        row('Меньше анимации', 'Без пружинящих движений и размытия — чёлка просто плавно появляется.', sw2('reduced', 'Меньше анимации')),
        row('Проверить', 'Покажем островок прямо сейчас.', h('button', { class: 'btn btn-outline', disabled: !c.on, onclick: () => V.island.preview() }, icon('island', 16), 'Показать пример')));
      isBox.append(
        row('Показывать островок', 'Когда Justify свёрнут, из верхнего края экрана выезжает чёрная «чёлка», как на MacBook: что сейчас играет, какой трек пропущен, пауза или продолжение. На OLED-экране она сливается с рамкой.',
          ui.switch(!!c.on, (on) => { V.island.set({ on }); renderIs(); }, 'Показывать островок')),
        sub);
    };
    renderIs();
    box.append(h('section', { class: 'set-section', 'data-sec': 'island' }, h('h2', null, 'Островок'), isBox));
    // Голос «Джасти»
    if (V.voice) box.append(V.voice.section(row));
    // Discord
    box.append(discordSection(row));
    // Прокси и VPN
    box.append(proxySection(row));
    // Скорость и кэш
    const cache = V.settings.cache;
    const cacheD = h('div', { class: 'd' }, 'Считаем…');
    const LIMITS = [512, 1024, 2048, 5120, 10240, 20480];
    const offD = h('div', { class: 'd' });
    const offClear = h('button', { class: 'btn btn-ghost', onclick: async () => {
      if (!(await ui.confirm({ title: 'Удалить все загрузки?', text: 'Скачанные треки будут удалены с диска. Плейлисты останутся, но без интернета играть не будут.', ok: 'Удалить' }))) return;
      await V.offline.clearAll().catch(() => {});
      syncCache();
      V.toast('Загрузки удалены', { type: 'ok' });
    } }, 'Удалить загрузки');
    const limitBtn = h('button', { class: 'btn btn-outline set-pick', 'aria-haspopup': 'menu', 'aria-label': 'Размер кэша' });
    const renderLimit = () => limitBtn.replaceChildren(h('span', null, `Лимит: ${fmtSize(cache.limitMB * 1024 ** 2)}`), icon('down', 16));
    const syncCache = async () => {
      try {
        const i = await V.api('cacheConfig', { enabled: cache.on, limitMB: cache.limitMB });
        cacheD.textContent = i.count ? `Сохранено ${V.nTracks(i.count)} · занято ${fmtSize(i.bytes)} из ${fmtSize(i.limit)}` : `Пока пусто · можно занять до ${fmtSize(i.limit)}`;
        const o = i.offline || { count: 0, bytes: 0 };
        offD.textContent = o.count ? `${V.nTracks(o.count)} · ${fmtSize(o.bytes)}. Не вытесняются лимитом кэша и не удаляются кнопкой «Очистить».` : 'Нажмите значок загрузки у плейлиста или «Любимых треков» — треки будут играть без интернета.';
        offClear.disabled = !o.count;
      } catch { cacheD.textContent = ''; }
    };
    limitBtn.addEventListener('click', () => ui.menuAt(limitBtn, LIMITS.map((mb) => ({ label: fmtSize(mb * 1024 ** 2), on: cache.limitMB === mb, onClick: () => { cache.limitMB = mb; V.store.saveSettings(); renderLimit(); syncCache(); } }))));
    const clearBtn = h('button', { class: 'btn btn-ghost', onclick: async () => {
      if (!(await ui.confirm({ title: 'Очистить кэш треков?', text: 'Сохранённые на диске треки будут удалены. Медиатека и плейлисты останутся как есть.', ok: 'Очистить' }))) return;
      await V.api('cacheClear').catch(() => {});
      syncCache();
      V.toast('Кэш очищен', { type: 'ok' });
    } }, 'Очистить');
    renderLimit();
    syncCache();
    box.append(h('section', { class: 'set-section', 'data-sec': 'speed' }, h('h2', null, 'Скорость и кэш'),
      h('p', { class: 'd' }, 'Justify заранее готовит треки, чтобы они начинали играть без ожидания, даже если сайт-источник отвечает медленно.'),
      row('Предзагружать следующий трек', 'Пока играет текущий трек, следующий в очереди скачивается целиком и стартует мгновенно.',
        ui.switch(V.settings.preload !== false, (on) => { V.settings.preload = on; V.store.saveSettings(); }, 'Предзагружать следующий трек')),
      row('Сохранять треки на диск', 'Прослушанные треки попадают в кэш: повторно они запускаются сразу, играют без интернета и не тратят трафик.',
        ui.switch(cache.on, (on) => { cache.on = on; V.store.saveSettings(); syncCache(); }, 'Сохранять треки на диск')),
      h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, 'Кэш треков'), cacheD), h('div', { class: 'ctl' }, limitBtn, clearBtn)),
      V.offline ? h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, 'Скачано для офлайна'), offD), h('div', { class: 'ctl' }, offClear)) : null));
    // Яндекс
    const yaRow = h('div');
    const renderYa = (st) => {
      V.clear(yaRow);
      yaRow.append(row(st.loggedIn ? `Вы вошли${st.login ? ` как ${st.login}` : ''}` : 'Вход не выполнен',
        st.loggedIn ? 'Можно переносить все свои плейлисты и «Мне нравится».' : 'Публичные плейлисты можно импортировать по ссылке и без входа.',
        st.loggedIn
          ? [h('button', { class: 'btn btn-outline', onclick: () => V.modals.import({ tab: 'yandex' }) }, 'Импортировать'), h('button', { class: 'btn btn-ghost', onclick: async () => renderYa(await V.api('yandexLogout')) }, 'Выйти')]
          : [h('button', { class: 'btn btn-white', onclick: async () => { try { const r = await V.api('yandexLogin'); renderYa(r); V.toast(r.login ? `Готово! Вы вошли как ${r.login}` : 'Вход выполнен', { type: 'ok' }); } catch (e) { if (!/отмен/i.test(e.message)) V.toast(e.message, { type: 'err' }); } } }, 'Войти через Яндекс'),
            h('button', { class: 'btn btn-ghost', onclick: () => V.modals.yandexToken((r) => renderYa(r)) }, 'Ввести токен')]));
    };
    V.api('yandexStatus').then(renderYa);
    box.append(h('section', { class: 'set-section' }, h('h2', null, 'Яндекс Музыка'), h('p', { class: 'd' }, 'Justify переносит только названия треков, а сами треки находит в бесплатных источниках. Пароль вводится на странице Яндекса.'), yaRow));
    // yt-dlp
    const ytRow = h('div');
    const renderYt = (st) => {
      V.clear(ytRow);
      ytRow.append(row(st.ready ? `Модуль YouTube установлен${st.version ? ` (yt-dlp ${st.version})` : ''}` : 'Модуль YouTube ещё не загружен',
        st.ready ? 'Justify обновляет его автоматически раз в несколько дней.' : 'Загрузится автоматически (около 25 МБ) при первом воспроизведении с YouTube.',
        h('button', { class: 'btn btn-outline', onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true; b.textContent = 'Обновляем…';
          try { const r = await V.api('ytdlpUpdate'); V.toast(r.version ? `yt-dlp ${r.version} — актуальная версия` : r.message, { type: 'ok' }); renderYt(await V.api('ytdlpStatus')); } catch (err) { V.toast(err.message, { type: 'err' }); b.disabled = false; b.textContent = 'Проверить обновления'; }
        } }, st.ready ? 'Проверить обновления' : 'Загрузить сейчас')));
    };
    renderYt({ ready: false });
    V.api('ytdlpStatus').then(renderYt).catch(() => {});
    box.append(h('section', { class: 'set-section', 'data-sec': 'youtube' }, h('h2', null, 'YouTube'), ytRow, ytCookiesBlock(row)));
    // Оформление
    const sw = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Акцентный цвет' });
    const renderSw = () => {
      V.clear(sw);
      const dyn = !!V.settings.accentDynamic;
      const pick = (c) => {
        V.settings.accent = c;
        V.settings.accentDynamic = false;
        V.applyAccent(c);
        V.store.saveSettings();
        renderSw();
        renderDynRow();
      };
      const isPreset = ACCENTS.some(([c]) => c.toLowerCase() === String(V.settings.accent).toLowerCase());
      for (const [c, n] of ACCENTS) sw.append(h('button', { class: `swatch ${!dyn && V.settings.accent === c ? 'on' : ''}`, style: { '--c': c }, role: 'radio', 'aria-checked': !dyn && V.settings.accent === c ? 'true' : 'false', 'aria-label': n, 'data-tip': n, onclick: () => pick(c) }));
      // Свой цвет: пока не выбран — радужный круг, после выбора показывает себя.
      const cust = V.settings.accentCustom;
      const inp = h('input', { type: 'color', value: cust || '#1ed760', 'aria-label': 'Свой цвет', oninput: (e) => {
        const c = e.target.value;
        V.settings.accentCustom = c;
        pick(c);
      } });
      sw.append(h('label', { class: `swatch custom ${cust ? 'has-c' : ''} ${!dyn && cust && !isPreset ? 'on' : ''}`, style: cust ? { '--c': cust } : null, 'data-tip': 'Свой цвет', role: 'radio', 'aria-checked': !dyn && cust && !isPreset ? 'true' : 'false' }, inp));
    };
    const dynRowBox = h('div');
    const renderDynRow = () => {
      V.clear(dynRowBox);
      dynRowBox.append(row('Акцент от обложки', 'Цвет кнопок, ползунков и активных элементов меняется вслед за обложкой играющего трека.',
        ui.switch(!!V.settings.accentDynamic, (on) => {
          V.settings.accentDynamic = on;
          V.store.saveSettings();
          if (on) V.dynamicAccent();
          else V.applyAccent(V.settings.accent || '#1ed760');
          renderSw();
        }, 'Акцент от обложки')));
    };
    renderSw();
    renderDynRow();
    const bgBox = h('div');
    let bgUrl;
    const renderBg = () => {
      V.clear(bgBox);
      const b = V.bg.state();
      bgUrl = b.url;
      bgBox.append(h('div', { class: 'set-row bg-row' },
        h('div', { class: 'bg-info' }, V.bg.preview(),
          h('div', { style: { minWidth: 0 } }, h('div', { class: 't' }, 'Фон приложения'),
            h('div', { class: 'd ellipsis' }, b.url ? `${b.kind === 'video' ? 'Видео' : 'Картинка'}: ${b.name}` : 'Картинка JPG, PNG, WEBP, GIF или видео MP4, WEBM. Файл можно просто перетащить в окно.'))),
        h('div', { class: 'ctl' },
          b.url ? h('button', { class: 'btn btn-ghost', onclick: () => V.bg.remove() }, 'Убрать') : null,
          h('button', { class: 'btn btn-outline', onclick: () => V.bg.pick() }, icon('image', 16), b.url ? 'Заменить' : 'Выбрать файл'))));
      if (!b.url) return;
      const sl = (label, key, min, max, fmt) => {
        const val = h('span', { class: 'set-val' }, fmt(b[key]));
        const set = (x, save) => { b[key] = Math.round((min + x * (max - min)) * 100) / 100; val.textContent = fmt(b[key]); V.bg.apply(); if (save) V.store.saveSettings(); };
        const s = ui.slider({ label, value: (b[key] - min) / (max - min), step: 0.02, format: (x) => fmt(min + x * (max - min)), onInput: (x) => set(x, false), onCommit: (x) => set(x, true) });
        s.el.classList.add('set-slider');
        return [s.el, val];
      };
      bgBox.append(
        row('Затемнение', 'Чем темнее фон, тем легче читать текст.', sl('Затемнение', 'dim', 0, 0.9, (x) => `${Math.round(x * 100)}%`)),
        row('Размытие', 'Размытый фон меньше отвлекает от обложек и текста.', sl('Размытие', 'blur', 0, 40, (x) => `${Math.round(x)} пикс.`)),
        row('Прозрачность панелей', 'Насколько фон просвечивает сквозь медиатеку и основную область.', sl('Прозрачность панелей', 'glass', 0, 1, (x) => `${Math.round(x * 100)}%`)));
    };
    renderBg();
    const offBg = V.bus.on('bg', () => { if (alive(bgBox, offBg) && V.bg.state().url !== bgUrl) renderBg(); });
    const motionRow = row('Анимации интерфейса', 'Карточки и строки появляются мягким каскадом при переходе в раздел. Выключите, если хочется мгновенного интерфейса.',
      ui.switch(V.settings.motion !== false, (on) => { V.settings.motion = on; V.store.saveSettings(); }, 'Анимации интерфейса'));
    const threadRow = row('Нить спектра над плеером', 'Тонкая живая линия музыки вдоль верхней кромки нижней панели — в акцентном цвете.',
      ui.switch(V.settings.thread !== false, (on) => { V.settings.thread = on; V.store.saveSettings(); if (V.motion) V.motion.remount(); }, 'Нить спектра над плеером'));
    box.append(h('section', { class: 'set-section', 'data-sec': 'look' }, h('h2', null, 'Оформление'), V.theme ? V.theme.row(row) : null, row('Акцентный цвет', 'Цвет кнопок, ползунков и активных элементов.', sw), dynRowBox, motionRow, threadRow, bgBox));
    // Обновления
    if (V.updates) box.append(V.updates.section(row));
    // Данные
    box.append(h('section', { class: 'set-section' }, h('h2', null, 'Данные'),
      row('Резервная копия библиотеки', 'Плейлисты, лайки и локальные файлы в одном JSON-файле.', [
        h('button', { class: 'btn btn-outline', onclick: async () => { try { const p = await V.api('exportLibrary', { library: V.lib, settings: { ...V.settings, session: null } }); if (p) V.toast('Библиотека сохранена', { type: 'ok' }); } catch (e) { V.toast(e.message, { type: 'err' }); } } }, 'Экспорт'),
        h('button', { class: 'btn btn-outline', onclick: async () => { try { const d = await V.api('importLibrary'); if (!d) return; const n = V.store.merge(d.library); V.toast(`Библиотека загружена: ${n} ${V.plural(n, ['плейлист', 'плейлиста', 'плейлистов'])}`, { type: 'ok' }); } catch (e) { V.toast(e.message, { type: 'err' }); } } }, 'Импорт')]),
      row('История прослушиваний', `${V.nTracks(V.lib.history.length)} в истории.`, h('button', { class: 'btn btn-outline', onclick: async () => { if (await ui.confirm({ title: 'Очистить историю?', text: 'Список недавно прослушанных треков будет удалён.', ok: 'Очистить' })) { V.store.clearHistory(); V.refresh(); } } }, 'Очистить')),
      (() => {
        const sw = ui.switch(false, (on) => V.perf.setInProcess(on), 'Обход ограничения кадров видеодрайвера');
        V.api('gpuMode').then((m) => { if (m && m.inProcess) { sw.classList.add('on'); sw.setAttribute('aria-checked', 'true'); } }).catch(() => {});
        return row('Обход ограничения кадров видеодрайвера', 'Если интерфейс дёргается, а монитор показывает 30 кадров/с при экране 60+ Гц: некоторые настройки драйвера (например, NVIDIA «Background Application Max Frame Rate») режут кадры Justify. Нужен перезапуск.', sw);
      })(),
      row('Диагностика плавности', 'Монитор кадров: показывает рывки, отдельно при прокрутке, и какой код их вызвал. Отчёт можно скопировать и прислать. Также Ctrl+Shift+D.', h('button', { class: 'btn btn-outline', onclick: () => V.perf.toggle() }, 'Открыть монитор')),
      row('Папка с данными', 'Здесь хранятся библиотека, обложки, кэш треков и модуль YouTube.', h('button', { class: 'btn btn-outline', onclick: () => V.api('openDataFolder') }, 'Открыть'))));
    // Горячие клавиши
    const keys = [['Пробел', 'Пауза / воспроизведение'], ['Ctrl + →  /  Ctrl + ←', 'Следующий / предыдущий трек'], ['Shift + →  /  Shift + ←', 'Перемотка на 5 секунд'], ['Ctrl + ↑  /  Ctrl + ↓', 'Громче / тише'],
      ['F', 'Визуализация на весь экран'], ['Ctrl + Shift + D', 'Монитор плавности'], ['Ctrl + K', 'Поиск'], ['Ctrl + V', 'Открыть ссылку из буфера обмена'], ['Ctrl + S', 'Перемешивание'], ['Ctrl + R', 'Режим повтора'], ['Ctrl + L', 'Лайк текущего трека'], ['Ctrl + E', 'Эквалайзер'], ['Ctrl + M', '«Моя волна»: включить / пауза'], ['Alt + ↑  /  Alt + ↓', '«Моя волна»: ещё такого / не то'], ['Alt + ←  /  Alt + →', 'Назад / вперёд'], ['Ctrl + =  /  Ctrl + −', 'Масштаб интерфейса']];
    box.append(h('section', { class: 'set-section' }, h('h2', null, 'Горячие клавиши'),
      h('div', { class: 'hotkeys' }, keys.map(([k, d]) => [h('span', null, k.split('  /  ').map((x, i) => [i ? ' / ' : '', ...x.split(' + ').map((y, j) => [j ? ' + ' : '', h('span', { class: 'kbd' }, y)])])), h('span', null, d)]))));
    box.append(h('section', { class: 'set-section' }, h('h2', null, 'О программе'),
      h('p', { class: 'd' }, `Justify ${V.appVersion || ''} — бесплатный музыкальный плеер. Музыка воспроизводится напрямую с сайтов Зайцев.нет, SoundCloud, YouTube и Audius; Justify ничего не хранит на своих серверах. Тексты песен — LRCLIB.`)));
    // Поддержать автора — в самом низу настроек. Ссылки — из package.json (V.funding).
    if (V.funding && V.funding.length) {
      box.append(h('section', { class: 'set-section set-support', 'data-sec': 'support' }, h('h2', null, 'Поддержать Justify'),
        h('div', { class: 'set-row' },
          h('div', null, h('div', { class: 't' }, 'Justify бесплатный и без рекламы'),
            h('div', { class: 'd' }, 'Если он вам нравится, можно поддержать автора любой суммой. Это помогает делать новые функции и держать всё бесплатным.')),
          h('div', { class: 'ctl' }, V.funding.map((f) => h('button', { class: 'btn btn-white', onclick: () => V.api('openExternal', { url: f.url }) }, icon('heartFill', 16), `Поддержать на ${f.name}`))))));
    }
  };
})();
