'use strict';
// Каркас приложения: маршрутизация, «липкая» шапка, свои файлы, перетаскивание, горячие клавиши, запуск.
(() => {
  const V = window.V;
  const { h, icon } = V;
  const ui = V.ui;
  const P = () => V.player;
  const $ = (id) => document.getElementById(id);
  const scroller = () => $('main-scroll');

  // ================= Маршрутизация =================
  V.route = { name: '', params: {} };
  let backStack = [];
  let fwdStack = [];
  const cleanParams = (p) => {
    const o = {};
    for (const k of Object.keys(p || {}).sort()) if (p[k] !== undefined && p[k] !== null && p[k] !== '') o[k] = p[k];
    return o;
  };
  const sameRoute = (a, b) => a.name === b.name && JSON.stringify(a.params) === JSON.stringify(b.params);
  V.go = (name, params = {}, { replace = false } = {}) => {
    if (!V.views[name]) name = 'home';
    const next = { name, params: cleanParams(params) };
    if (sameRoute(next, V.route)) { if (!replace) scroller().scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (!replace && V.route.name) {
      backStack.push({ ...V.route, scroll: scroller().scrollTop });
      if (backStack.length > 80) backStack.shift();
      fwdStack = [];
    }
    V.route = next;
    render(0, false, 'fwd');
  };
  V.back = () => {
    if (!backStack.length) return;
    fwdStack.push({ ...V.route, scroll: scroller().scrollTop });
    const r = backStack.pop();
    V.route = { name: r.name, params: r.params };
    render(r.scroll, false, 'back');
  };
  V.forward = () => {
    if (!fwdStack.length) return;
    backStack.push({ ...V.route, scroll: scroller().scrollTop });
    const r = fwdStack.pop();
    V.route = { name: r.name, params: r.params };
    render(r.scroll, false, 'fwd');
  };
  V.canBack = () => backStack.length > 0;
  V.canForward = () => fwdStack.length > 0;
  V.refresh = () => render(scroller().scrollTop, true);
  V.forgetRoute = (pred) => { backStack = backStack.filter((r) => !pred(r)); fwdStack = fwdStack.filter((r) => !pred(r)); };

  let userScrolled = false;
  function restoreScroll(top) {
    const sc = scroller();
    sc.scrollTop = top;
    if (!top || sc.scrollTop >= top - 4) return;
    const route = V.route;
    userScrolled = false;
    let n = 0;
    const tick = () => {
      if (V.route !== route || userScrolled) return;
      sc.scrollTop = top;
      if (sc.scrollTop >= top - 4 || ++n > 25) return;
      setTimeout(tick, 80);
    };
    setTimeout(tick, 80);
  }
  function render(scrollTop = 0, isRefresh = false, dir = '') {
    ui.closeMenus();
    V.hideTip();
    let old = $('view');
    const ae = document.activeElement;
    const focusKey = isRefresh && ae && old.contains(ae) && ae.matches('input, textarea') ? ae.getAttribute('aria-label') || ae.placeholder || '' : null;
    const selRange = focusKey !== null ? [ae.selectionStart, ae.selectionEnd] : null;
    resetSticky();
    const view = h('div', { class: 'view', id: 'view', 'data-route': V.route.name });
    old.replaceWith(view);
    V.bus.emit('route', V.route.name);
    try {
      V.views[V.route.name](view, { ...V.route.params });
    } catch (e) {
      console.error(e);
      V.clear(view);
      view.append(ui.empty({ ic: 'error', title: 'Что-то пошло не так', text: e.message, actions: [h('button', { class: 'btn btn-white', onclick: () => V.go('home') }, 'На главную')] }));
    }
    restoreScroll(scrollTop);
    if (focusKey !== null) {
      const el = [...view.querySelectorAll('input, textarea')].find((x) => (x.getAttribute('aria-label') || x.placeholder || '') === focusKey);
      if (el) { el.focus(); try { el.setSelectionRange(selRange[0], selRange[1]); } catch {} }
    }
    onScroll();
    V.renderTopbar();
    renderSidebar();
    V.renderPlayerbar();
  }
  const scheduleRefresh = V.debounce(() => V.refresh(), 60);

  // ================= «Липкая» шапка =================
  let sticky = null;
  function resetSticky() {
    sticky = null;
    const s = $('main-sticky');
    V.clear(s);
    s.classList.remove('show');
    s.style.removeProperty('--sticky');
  }
  V.setSticky = (cfg) => {
    if (!cfg) { resetSticky(); return; }
    const rebuild = 'title' in cfg || 'ctx' in cfg || 'onPlay' in cfg;
    sticky = { ...(sticky || {}), ...cfg };
    if (rebuild) buildSticky(); else paintSticky();
    onScroll();
  };
  function paintSticky() {
    const s = $('main-sticky');
    if (sticky && sticky.color) s.style.setProperty('--sticky', `color-mix(in srgb, ${sticky.color} 70%, #000)`);
    else s.style.removeProperty('--sticky');
  }
  function buildSticky() {
    const s = $('main-sticky');
    V.clear(s);
    paintSticky();
    if (!sticky || !sticky.title) return;
    const key = sticky.ctx && sticky.ctx.key;
    const on = !!(key && P().inContext(key) && P().isPlaying());
    V.add(s, [
      sticky.onPlay ? h('button', { class: `fab md ${on ? 'playing' : ''}`, 'data-ctx': key || null, 'aria-label': on ? 'Пауза' : 'Слушать', onclick: () => sticky && sticky.onPlay && sticky.onPlay() }, V.ppIcon(on, 26)) : null,
      h('div', { class: 't ellipsis' }, sticky.title),
    ]);
  }
  function onScroll() {
    const s = $('main-sticky');
    const sc = scroller();
    let show = false;
    if (sticky && sticky.title) {
      const th = typeof sticky.threshold === 'function' ? sticky.threshold() : sticky.threshold || 240;
      show = sc.scrollTop > Math.max(40, th);
    }
    s.classList.toggle('show', show);
  }

  // ================= Перерисовка панелей =================
  function renderSidebar() {
    const sb = $('sidebar');
    const ae = document.activeElement;
    const inSb = !!(ae && sb.contains(ae) && ae.tagName === 'INPUT');
    const pos = inSb ? ae.selectionStart : 0;
    V.renderSidebar();
    if (inSb) {
      const i = sb.querySelector('input');
      if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch {} }
    }
  }
  let sbKey = '';
  V.bus.on('player', () => {
    V.renderPlayerbar();
    V.renderRight(false);
    const k = `${P().context && P().context.key}|${P().isPlaying()}`;
    if (k !== sbKey) { sbKey = k; renderSidebar(); }
    if (!P().current) document.title = 'Justify';
  });
  V.bus.on('track', (id) => {
    if (P().current && P().current.id === id) { V.renderPlayerbar(); V.renderRight(true); }
  });
  const REFRESH_ON = { liked: ['liked', 'all'], playlist: ['playlists', 'all'], local: ['local', 'all'], history: ['history', 'all'], home: ['playlists', 'all'], settings: ['all'], search: ['all'] };
  V.bus.on('lib', (what) => {
    renderSidebar();
    if ((REFRESH_ON[V.route.name] || ['all']).includes(what)) scheduleRefresh();
  });
  V.bus.on('history', () => { if (V.route.name === 'history') scheduleRefresh(); });

  // ================= Плейлисты =================
  V.newPlaylist = (opts = {}) => {
    const pl = V.store.createPlaylist(opts);
    V.go('playlist', { id: pl.id });
    return pl;
  };
  V.deletePlaylist = async (pl) => {
    if (!(await ui.confirm({ title: 'Удалить из медиатеки?', text: `Плейлист «${pl.name}» будет удалён из медиатеки. Треки останутся в «Любимых», если вы их лайкали.`, ok: 'Удалить' }))) return;
    const idx = V.lib.playlists.findIndex((p) => p.id === pl.id);
    const copy = JSON.parse(JSON.stringify(V.lib.playlists[idx] || pl));
    const wasOpen = V.route.name === 'playlist' && V.route.params.id === pl.id;
    V.store.deletePlaylist(pl.id);
    V.forgetRoute((r) => r.name === 'playlist' && r.params.id === pl.id);
    if (wasOpen) V.go('home', {}, { replace: true });
    V.toast(`Плейлист «${pl.name}» удалён`, {
      ms: 6000,
      action: { label: 'Вернуть', fn: () => {
        if (V.store.playlist(copy.id)) return;
        V.lib.playlists.splice(Math.max(0, Math.min(idx, V.lib.playlists.length)), 0, copy);
        V.store.changed('playlists');
        if (wasOpen) V.go('playlist', { id: copy.id });
      } },
    });
  };
  V.refreshFromSource = async (pl) => {
    if (!pl.source || !pl.source.url) return;
    const close = V.toast(`Обновляем «${pl.name}»…`, { ms: 120000 });
    try {
      const r = await V.api('resolveLink', { url: pl.source.url });
      close();
      if (!V.store.playlist(pl.id)) return;
      const { added } = V.store.addToPlaylist(pl.id, r.tracks || [], { silent: true });
      V.bgMatch.add(r.tracks || []);
      V.toast(added ? `Добавлено новых треков: ${added}` : 'Новых треков нет — плейлист актуален', { type: 'ok' });
    } catch (e) {
      close();
      V.toast(`Не удалось обновить плейлист: ${e.message}`, { type: 'err' });
    }
  };
  V.goContext = () => {
    const c = P().context;
    const t = P().current;
    if (!c) { if (t && t.artist) V.go('search', { q: t.artist.split(',')[0].trim() }); return; }
    switch (c.type) {
      case 'playlist': if (V.store.playlist(c.id)) V.go('playlist', { id: c.id }); else V.toast('Плейлист удалён', { type: 'info' }); return;
      case 'liked': V.go('liked'); return;
      case 'wave': V.go('home'); return;
      case 'local': V.go('local'); return;
      case 'history': V.go('history'); return;
      case 'smart': V.go('smart', { id: c.key.slice(6) }); return;
      case 'genre': V.go('genre', { id: c.key.slice(6) }); return;
      case 'chart': V.go('chart', { kind: c.key.slice(6) }); return;
      case 'link': V.go('search', { q: c.key.slice(5) }); return;
      case 'search': {
        const [, s, ...rest] = c.key.split(':');
        V.go('search', { q: rest.join(':'), tab: V.SOURCES[s] ? s : undefined });
        return;
      }
      default: if (t && t.artist) V.go('search', { q: t.artist.split(',')[0].trim() });
    }
  };

  // ================= Свои файлы =================
  async function addScanned(tracks, { playlistId = null, folder = null, dirs = [] } = {}) {
    if (!tracks.length) { V.toast('Не нашли аудиофайлов. Подходят MP3, M4A, AAC, FLAC, OGG, OPUS, WAV и WEBM.', { type: 'err' }); return; }
    const added = V.store.addLocal(tracks, folder);
    let newDirs = false;
    for (const d of dirs) if (!V.lib.folders.includes(d)) { V.lib.folders.push(d); newDirs = true; }
    if (newDirs) V.store.changed('local');
    const pl = playlistId && V.store.playlist(playlistId);
    if (pl) V.store.addToPlaylist(pl.id, tracks);
    else V.toast(added ? `${V.nTracks(added)} — в «Локальных файлах»` : 'Эти файлы уже есть в медиатеке', { type: 'ok', action: V.route.name !== 'local' ? { label: 'Открыть', fn: () => V.go('local') } : null });
  }
  V.addFiles = async ({ playlistId } = {}) => {
    try { const r = await V.api('pickAudio'); if (r) await addScanned(r.tracks || [], { playlistId }); } catch (e) { V.toast(e.message, { type: 'err' }); }
  };
  V.addFolder = async () => {
    try { const r = await V.api('pickFolder'); if (r) await addScanned(r.tracks || [], { folder: r.folder }); } catch (e) { V.toast(e.message, { type: 'err' }); }
  };
  V.dropFiles = async (files, playlistId = null) => {
    const paths = [...files].map((f) => window.native.pathForFile(f)).filter(Boolean);
    if (!paths.length) { V.toast('Не удалось прочитать перетащенные файлы', { type: 'err' }); return; }
    const dirs = paths.filter((p) => !/\.[a-z0-9]{1,5}$/i.test(p));
    try { const r = await V.api('scanPaths', { paths }); await addScanned(r.tracks || [], { playlistId, dirs }); } catch (e) { V.toast(e.message, { type: 'err' }); }
  };
  V.rescanFolders = async () => {
    const folders = V.lib.folders.slice();
    if (!folders.length) return;
    const close = V.toast('Пересканируем папки…', { ms: 120000 });
    try {
      const r = await V.api('scanPaths', { paths: folders });
      const local = V.localTracks();
      const exists = await V.api('checkFiles', { paths: local.map((t) => t.path || '') });
      const gone = local.filter((t, i) => t.path && !exists[i]).map((t) => t.id);
      const added = (r.tracks || []).length ? V.store.addLocal(r.tracks) : 0;
      if (gone.length) V.store.removeLocal(gone);
      close();
      V.toast(added || gone.length ? `Новых файлов: ${added}${gone.length ? `, убрано отсутствующих: ${gone.length}` : ''}` : 'Изменений нет — всё актуально', { type: 'ok' });
    } catch (e) {
      close();
      V.toast(e.message, { type: 'err' });
    }
  };
  let scanToast = null;
  V.bus.on('native:scan', (p) => {
    if (!p || !p.total || p.total < 10) return;
    if (!scanToast) { scanToast = h('div', { class: 'toast' }, icon('folder', 20), h('span')); $('toasts').append(scanToast); }
    scanToast.lastChild.textContent = `Читаем файлы: ${p.done.toLocaleString('ru-RU')} из ${p.total.toLocaleString('ru-RU')}`;
    if (p.done >= p.total) {
      const el = scanToast;
      scanToast = null;
      setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 220); }, 500);
    }
  });

  // ================= Перетаскивание файлов и ссылок =================
  let dz = null;
  let dzTimer = null;
  const isUriDrag = (dt) => dt && !dt.types.includes('Files') && dt.types.includes('text/uri-list');
  function showDropzone(kind) {
    const pl = V.route.name === 'playlist' && V.store.playlist(V.route.params.id);
    const key = `${kind}|${pl ? pl.id : ''}`;
    if (dz && dz.dataset.key === key) return;
    V.hideDropzone();
    const bg = kind === 'bg';
    dz = h('div', { class: 'dropzone', 'data-key': key },
      icon(kind === 'link' ? 'link' : bg ? 'image' : 'upload', 48),
      h('div', { class: 't' }, kind === 'link' ? 'Отпустите, чтобы открыть ссылку' : bg ? 'Отпустите, чтобы сделать фоном' : pl ? `Добавить в «${pl.name}»` : 'Отпустите, чтобы добавить музыку'),
      h('div', { class: 's' }, kind === 'link' ? 'Плейлист, альбом или трек из любого сервиса' : bg ? 'Картинка или видео станет фоном приложения. Затемнение и размытие — в настройках.' : 'Файлы и папки появятся в «Локальных файлах». Можно перетащить прямо на плейлист в медиатеке.'));
    document.body.append(dz);
  }
  // Картинки (и видео на странице настроек) становятся фоном приложения.
  const bgDrag = (dt) => {
    const items = [...(dt.items || [])].filter((i) => i.kind === 'file');
    if (items.length !== 1) return false;
    const t = items[0].type || '';
    return /^image\//.test(t) || (V.route.name === 'settings' && /^video\//.test(t));
  };
  V.hideDropzone = () => { clearTimeout(dzTimer); if (dz) { dz.remove(); dz = null; } };
  document.addEventListener('dragover', (e) => {
    const dt = e.dataTransfer;
    if (!dt || V.drag) return;
    const files = dt.types.includes('Files');
    if (!files && !isUriDrag(dt)) return;
    e.preventDefault();
    dt.dropEffect = files ? 'copy' : 'link';
    showDropzone(files ? (bgDrag(dt) ? 'bg' : 'files') : 'link');
    clearTimeout(dzTimer);
    dzTimer = setTimeout(V.hideDropzone, 160);
  });
  document.addEventListener('drop', (e) => {
    V.hideDropzone();
    const dt = e.dataTransfer;
    if (!dt || V.drag) return;
    if (dt.files && dt.files.length) {
      e.preventDefault();
      if (dt.files.length === 1) {
        const p = window.native.pathForFile(dt.files[0]);
        if (p && /\.zip$/i.test(p) && V.updates) { V.updates.fromPath(p); return; }
        if (p && (V.bg.isImage(p) || (V.route.name === 'settings' && V.bg.isVideo(p)))) { V.bg.fromPath(p); return; }
      }
      V.dropFiles(dt.files, V.route.name === 'playlist' ? V.route.params.id : null);
      return;
    }
    const url = (dt.getData('text/uri-list') || dt.getData('text/plain') || '').split(/\r?\n/).find((l) => l && !l.startsWith('#'));
    if (url && V.isUrlLike(url.trim())) { e.preventDefault(); V.go('search', { q: url.trim() }); }
  });

  // ================= Горячие клавиши =================
  async function pasteLink() {
    try {
      const t = String((await V.api('readClipboard')) || '').trim();
      if (t && t.length < 2000 && V.isUrlLike(t)) V.go('search', { q: t });
      else V.toast('В буфере обмена нет ссылки', { type: 'info' });
    } catch {}
  }
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const t = e.target;
    const typing = !!t && (t.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !['checkbox', 'radio', 'range', 'button'].includes(t.type)));
    const ctrl = e.ctrlKey || e.metaKey;
    const blocked = !!ui.topModal() || !!document.querySelector('.menu') || !!(V.setup && V.setup.isOpen());
    if (ctrl && !e.shiftKey && !e.altKey && (e.code === 'KeyK' || e.code === 'KeyF')) { if (!blocked) { e.preventDefault(); V.focusSearch(); } return; }
    // «Моя волна»: Ctrl+M — включить или поставить на паузу, Alt+↑ — «Ещё такого», Alt+↓ — «Не то».
    if (ctrl && !e.shiftKey && !e.altKey && e.code === 'KeyM') { if (!blocked) { e.preventDefault(); V.wave.toggle(); } return; }
    if (e.altKey && !ctrl && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { if (!blocked && !typing && V.wave.isWave() && P().current) { e.preventDefault(); if (e.key === 'ArrowUp') V.wave.more(P().current); else V.wave.dislike(P().current); } return; }
    if (e.altKey && !ctrl && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { if (!blocked && !typing) { e.preventDefault(); if (e.key === 'ArrowLeft') V.back(); else V.forward(); } return; }
    if (typing || blocked) return;
    if (e.code === 'Space' && !ctrl && !e.altKey) { e.preventDefault(); P().toggle(); return; }
    if (e.code === 'KeyF' && !ctrl && !e.altKey && !e.shiftKey) { e.preventDefault(); V.wave.fullscreen(); return; }
    if (ctrl && !e.shiftKey && !e.altKey) {
      if (e.key === 'ArrowRight') { e.preventDefault(); P().next(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); P().prev(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); P().setVolume(Math.round(Math.min(1, P().volume() + 0.1) * 20) / 20); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); P().setVolume(Math.round(Math.max(0, P().volume() - 0.1) * 20) / 20); return; }
      if (e.code === 'KeyS') { e.preventDefault(); P().setShuffle(!P().shuffle); V.toast(P().shuffle ? 'Перемешивание включено' : 'Перемешивание выключено'); return; }
      if (e.code === 'KeyR') { e.preventDefault(); P().cycleRepeat(); V.toast({ off: 'Повтор выключен', all: 'Повторять всё', one: 'Повторять трек' }[P().repeat]); return; }
      if (e.code === 'KeyL') { e.preventDefault(); if (P().current) V.store.toggleLike(P().current); return; }
      if (e.code === 'KeyE') { e.preventDefault(); V.eq.open(); return; }
      if (e.code === 'KeyN') { e.preventDefault(); V.newPlaylist(); return; }
      if (e.code === 'KeyV') { e.preventDefault(); pasteLink(); return; }
    }
    if (e.shiftKey && !ctrl && !e.altKey) {
      if (e.key === 'ArrowRight') { e.preventDefault(); P().seekBy(5); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); P().seekBy(-5); return; }
    }
    if (e.key === 'Escape' && V.route.name === 'lyrics') V.back();
  });
  // Боковые кнопки мыши «назад/вперёд».
  window.addEventListener('mouseup', (e) => {
    if (e.button === 3) { e.preventDefault(); V.back(); }
    if (e.button === 4) { e.preventDefault(); V.forward(); }
  });

  // ================= Прочее =================
  window.addEventListener('offline', () => V.toast('Нет подключения к интернету — доступны только свои файлы', { type: 'err' }));
  window.addEventListener('online', () => V.toast('Подключение восстановлено', { type: 'ok' }));
  window.addEventListener('beforeunload', () => { try { P().persistNow(); V.store.flush(); } catch (e) { console.error(e); } });
  window.addEventListener('error', (e) => console.error('Ошибка интерфейса', e.message));
  window.addEventListener('unhandledrejection', (e) => console.error('Необработанная ошибка', e.reason));

  function fatal(e) {
    document.body.replaceChildren(h('div', { class: 'center-load', style: { height: '100vh', textAlign: 'center' } },
      h('div', null, h('h2', null, 'Не удалось запустить Justify'), h('p', { class: 'muted' }, String((e && e.message) || e)),
        h('button', { class: 'btn btn-white', onclick: () => location.reload() }, 'Перезапустить'))));
  }

  async function boot() {
    let d;
    try { d = await V.api('init'); } catch (e) { fatal(e); return; }
    V.store.init(d.library, d.settings);
    if (V.recap) V.recap.init(d.stats);
    V.appVersion = d.version;
    V.funding = d.funding || [];
    V.platform = d.platform;
    document.documentElement.dataset.platform = d.platform || '';
    V.applyAccent(V.settings.accent);
    V.bg.apply();
    V.api('cacheConfig', { enabled: V.settings.cache.on, limitMB: V.settings.cache.limitMB }).catch(() => {});
    P().restore();
    scroller().addEventListener('scroll', onScroll, { passive: true });
    scroller().addEventListener('wheel', () => { userScrolled = true; }, { passive: true });
    V.renderTopbar();
    renderSidebar();
    V.renderPlayerbar();
    V.renderRight();
    V.go('home', {}, { replace: true });
    // Продолжаем подбор источников для импортированных треков, если прошлый запуск не успел.
    setTimeout(() => {
      const pending = Object.values(V.lib.tracks).filter((t) => t.src === 'meta' && !t.match && !t.nomatch);
      if (pending.length) V.bgMatch.add(pending);
    }, 4000);
    V.bus.emit('ready');
    // Первый запуск — короткая настройка: вкус, источники волны, переходы и цвет.
    if (!V.settings.setupDone && V.setup) V.setup.open({ first: V.firstRun });
  }
  boot();
})();
