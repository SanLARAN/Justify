'use strict';
// Библиотека пользователя (лайки, плейлисты, локальные файлы, история) и настройки.
(() => {
  const V = window.V;
  const DEFAULTS = {
    sources: [{ id: 'zaycev', on: true }, { id: 'soundcloud', on: true }, { id: 'youtube', on: true }, { id: 'audius', on: true }],
    accent: '#1ed760',
    volume: 0.7,
    muted: false,
    shuffle: false,
    repeat: 'off',
    rightPanel: 'np',
    sbCollapsed: false,
    libSort: 'recent',
    libFilter: 'all',
    autoSkip: true,
    autoMatch: true,
    preload: true,
    cache: { on: true, limitMB: 2048 },
    eq: { on: false, bands: 6, preset: 'flat', custom: {}, preamp: 0 },
    bg: { url: null, kind: null, name: '', dim: 0.45, blur: 0, glass: 0.35 },
    dj: { mode: 'auto', style: 'auto', dur: 6, curve: 'equal', trim: true, skipFade: true, album: true, beat: true },
    wave: { char: 'mix', mood: 'any', act: 'any', lang: 'any' },
    island: { on: true, unfocused: false, duration: 4, pos: 'center', track: true, play: true, reduced: false },
    mediaKeys: false,
    discord: { on: true, clientId: '', cover: true, button: true, paused: false },
    session: null,
  };
  // tomb — когда сняли лайк или удалили плейлист: при синхронизации удаление побеждает более старую копию с другого устройства.
  const emptyLib = () => ({ version: 1, tracks: {}, liked: [], playlists: [], local: [], folders: [], history: [], searches: [], recent: {}, af: {}, moods: {}, mixPairs: {}, wave: { stats: {}, artists: {}, bans: {} }, tomb: { liked: {}, playlists: {} } });
  const KEEP = ['id', 'src', 'origin', 'title', 'artist', 'album', 'duration', 'cover', 'bigCover', 'link', 'znId', 'scId', 'ytId', 'auId', 'path', 'url', 'page',
    'explicit', 'uploader', 'bitrate', 'codec', 'folder', 'trackNo', 'disk', 'size', 'matchScore', 'nomatch', 'manual'];

  let likedSet = new Set();
  V.seen = new Map();
  V.matchCache = new Map();
  const S = (V.store = {});

  S.clean = (t) => {
    if (!t) return t;
    const o = {};
    for (const k of KEEP) { const v = t[k]; if (v !== undefined && v !== null && v !== '') o[k] = v; }
    if (t.match) o.match = S.clean({ ...t.match, match: undefined });
    return o;
  };

  S.init = (lib, settings) => {
    V.lib = Object.assign(emptyLib(), lib || {});
    if (!V.lib.recent || Array.isArray(V.lib.recent)) V.lib.recent = {};
    if (!V.lib.tomb || typeof V.lib.tomb !== 'object') V.lib.tomb = {};
    V.lib.tomb = { liked: V.lib.tomb.liked || {}, playlists: V.lib.tomb.playlists || {} };
    V.firstRun = !settings;
    V.settings = Object.assign({}, DEFAULTS, settings || {});
    // Вложенные настройки дополняем значениями по умолчанию (старые версии их не знали).
    for (const k of ['cache', 'eq', 'bg', 'dj', 'wave', 'island', 'discord']) {
      const v = V.settings[k];
      V.settings[k] = Object.assign({}, DEFAULTS[k], v && typeof v === 'object' ? v : {});
    }
    const known = new Set(V.settings.sources.map((s) => s.id));
    for (const s of DEFAULTS.sources) if (!known.has(s.id)) V.settings.sources.push({ ...s });
    V.settings.sources = V.settings.sources.filter((s) => V.SOURCES[s.id]);
    likedSet = new Set(V.lib.liked.map((x) => x.id));
    gc();
  };

  function gc() {
    const used = new Set();
    for (const x of V.lib.liked) used.add(x.id);
    for (const x of V.lib.local) used.add(x.id);
    for (const x of V.lib.history) used.add(x.id);
    for (const p of V.lib.playlists) for (const x of p.items) used.add(x.id);
    for (const id of Object.keys(V.lib.tracks)) if (!used.has(id)) delete V.lib.tracks[id];
  }

  // ---------- сохранение ----------
  const saveLib = V.debounce(() => V.api('saveLibrary', V.lib).catch((e) => console.error(e)), 700);
  const saveSet = V.debounce(() => V.api('saveSettings', V.settings).catch((e) => console.error(e)), 700);
  S.changed = (what, quiet = false) => { saveLib(); if (!quiet) V.bus.emit('lib', what); };
  // savedAt — для синхронизации: побеждают настройки, изменённые позже.
  S.saveSettings = ({ sync = true } = {}) => { if (sync) V.settings.savedAt = Date.now(); saveSet(); };
  S.flush = () => {
    saveLib.cancel();
    saveSet.cancel();
    try { window.native.saveSync('library', V.lib); window.native.saveSync('settings', V.settings); } catch (e) { console.error(e); }
  };

  // ---------- треки ----------
  S.track = (id) => V.lib.tracks[id] || V.seen.get(id) || null;
  S.see = (tracks) => {
    for (const t of tracks) if (t && t.id && !V.lib.tracks[t.id]) V.seen.set(t.id, t);
    if (V.seen.size > 8000) { let n = V.seen.size - 6000; for (const k of V.seen.keys()) { V.seen.delete(k); if (--n <= 0) break; } }
  };
  S.putTrack = (t) => {
    const prev = V.lib.tracks[t.id];
    const next = S.clean(t);
    if (prev) {
      if (prev.match && !next.match) { next.match = prev.match; next.matchScore = prev.matchScore; delete next.nomatch; }
      if (prev.nomatch && !next.match && !next.nomatch) next.nomatch = prev.nomatch;
      if (prev.bigCover && prev.cover) { next.cover = prev.cover; next.bigCover = true; }
    } else if (!next.match) {
      const mc = V.matchCache.get(t.id);
      if (mc && mc.track) { next.match = S.clean(mc.track); next.matchScore = mc.score; }
    }
    V.lib.tracks[t.id] = next;
    return next;
  };
  S.matchOf = (t) => {
    if (!t) return null;
    const lt = V.lib.tracks[t.id];
    return (lt && lt.match) || t.match || (V.matchCache.get(t.id) || {}).track || null;
  };
  S.setMatch = (id, match, score) => {
    V.matchCache.set(id, match ? { track: match, score } : null);
    const t = V.lib.tracks[id];
    if (t) {
      if (match) { t.match = S.clean(match); t.matchScore = score || 0; delete t.nomatch; } else { delete t.match; delete t.matchScore; t.nomatch = Date.now(); }
      S.changed('match', true);
    }
    V.bus.emit('track', id);
  };
  S.updateTrack = (id, patch) => {
    const t = V.lib.tracks[id];
    if (t) { Object.assign(t, patch); S.changed('track', true); }
    const s = V.seen.get(id);
    if (s) Object.assign(s, patch);
    V.bus.emit('track', id);
  };
  // Заменить трек во всей медиатеке (любимые, плейлисты, история) другим вариантом.
  S.replaceTrack = (oldId, nt) => {
    if (!nt || oldId === nt.id) return 0;
    S.putTrack(nt);
    let n = 0;
    const swap = (arr) => {
      const has = arr.some((x) => x.id === nt.id);
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].id !== oldId) continue;
        n++;
        if (has) arr.splice(i, 1); else arr[i] = { ...arr[i], id: nt.id };
      }
    };
    swap(V.lib.liked);
    for (const p of V.lib.playlists) swap(p.items);
    swap(V.lib.history);
    likedSet = new Set(V.lib.liked.map((x) => x.id));
    gc();
    S.changed('all');
    V.bus.emit('like', oldId);
    V.bus.emit('like', nt.id);
    return n;
  };
  S.sources = () => V.settings.sources.filter((s) => s.on).map((s) => s.id);

  // ---------- любимые ----------
  S.isLiked = (id) => likedSet.has(id);
  // После слияния медиатек (синхронизация аккаунта) — заново собрать индекс лайков и убрать лишнее.
  S.reindex = () => { likedSet = new Set(V.lib.liked.map((x) => x.id)); gc(); };
  S.likedCount = () => V.lib.liked.length;
  S.like = (tracks, on = true, { silent = false } = {}) => {
    let n = 0;
    if (on) {
      const add = [];
      const now = Date.now();
      for (const t of tracks) {
        if (!t || likedSet.has(t.id)) continue;
        S.putTrack(t);
        likedSet.add(t.id);
        add.push({ id: t.id, at: now - add.length });
      }
      n = add.length;
      if (n) V.lib.liked = add.concat(V.lib.liked);
    } else {
      const del = new Set(tracks.filter((t) => t && likedSet.has(t.id)).map((t) => t.id));
      n = del.size;
      if (n) { V.lib.liked = V.lib.liked.filter((x) => !del.has(x.id)); const now = Date.now(); del.forEach((id) => { likedSet.delete(id); V.lib.tomb.liked[id] = now; }); }
    }
    if (n) {
      S.changed('liked');
      if (!silent) V.toast(on ? (n > 1 ? `${V.nTracks(n)} добавлено в «Любимые треки»` : 'Добавлено в «Любимые треки»') : 'Удалено из «Любимых треков»', { type: on ? 'ok' : undefined });
    }
    for (const t of tracks) if (t) V.bus.emit('like', t.id);
    return n;
  };
  S.toggleLike = (t) => S.like([t], !S.isLiked(t.id));

  // ---------- плейлисты ----------
  S.playlist = (id) => V.lib.playlists.find((p) => p.id === id) || null;
  S.nextName = () => {
    let n = V.lib.playlists.length + 1;
    while (V.lib.playlists.some((p) => p.name === `Мой плейлист №${n}`)) n++;
    return `Мой плейлист №${n}`;
  };
  S.createPlaylist = ({ name, description = '', cover = null, tracks = [], source = null } = {}) => {
    const now = Date.now();
    const pl = { id: V.uid('pl_'), name: (name || '').trim() || S.nextName(), description, cover, items: [], created: now, updated: now, source };
    const seen = new Set();
    for (const t of tracks) {
      if (!t || seen.has(t.id)) continue;
      seen.add(t.id);
      S.putTrack(t);
      pl.items.push({ id: t.id, at: now });
    }
    V.lib.playlists.unshift(pl);
    S.touch(`pl:${pl.id}`);
    S.changed('playlists');
    return pl;
  };
  S.updatePlaylist = (id, patch) => {
    const pl = S.playlist(id);
    if (!pl) return;
    Object.assign(pl, patch, { updated: Date.now() });
    S.changed('playlists');
  };
  S.deletePlaylist = (id) => {
    V.lib.playlists = V.lib.playlists.filter((p) => p.id !== id);
    V.lib.tomb.playlists[id] = Date.now();
    delete V.lib.recent[`pl:${id}`];
    S.changed('playlists');
  };
  S.addToPlaylist = (id, tracks, { silent = false } = {}) => {
    const pl = S.playlist(id);
    if (!pl) return { added: 0, skipped: 0 };
    const have = new Set(pl.items.map((x) => x.id));
    let added = 0;
    let skipped = 0;
    const now = Date.now();
    for (const t of tracks) {
      if (!t) continue;
      if (have.has(t.id)) { skipped++; continue; }
      have.add(t.id);
      S.putTrack(t);
      pl.items.push({ id: t.id, at: now });
      added++;
    }
    pl.updated = now;
    S.touch(`pl:${id}`);
    S.changed('playlists');
    if (!silent) {
      if (added) V.toast(`${added > 1 ? V.nTracks(added) + ' добавлено' : 'Добавлено'} в «${pl.name}»${skipped ? ` (${skipped} уже ${V.plural(skipped, ['был', 'было', 'было'])} в плейлисте)` : ''}`, { type: 'ok' });
      else if (skipped) V.toast(skipped > 1 ? 'Эти треки уже есть в плейлисте' : 'Этот трек уже есть в плейлисте', { type: 'info' });
    }
    return { added, skipped };
  };
  S.removeFromPlaylist = (id, ids) => {
    const pl = S.playlist(id);
    if (!pl) return;
    const del = new Set(ids);
    pl.items = pl.items.filter((x) => !del.has(x.id));
    pl.updated = Date.now();
    S.changed('playlists');
    V.toast(del.size > 1 ? `${V.nTracks(del.size)} удалено из «${pl.name}»` : `Удалено из «${pl.name}»`);
  };
  S.moveInPlaylist = (id, ids, beforeId) => {
    const pl = S.playlist(id);
    if (!pl) return;
    const mv = new Set(ids);
    const moving = pl.items.filter((x) => mv.has(x.id));
    const rest = pl.items.filter((x) => !mv.has(x.id));
    let at = beforeId ? rest.findIndex((x) => x.id === beforeId) : rest.length;
    if (at < 0) at = rest.length;
    rest.splice(at, 0, ...moving);
    pl.items = rest;
    pl.updated = Date.now();
    S.changed('playlists');
  };
  S.playlistTracks = (pl) => pl.items.map((x) => V.lib.tracks[x.id]).filter(Boolean);

  // ---------- локальные файлы ----------
  S.addLocal = (tracks, folder) => {
    const have = new Set(V.lib.local.map((x) => x.id));
    const add = [];
    const now = Date.now();
    for (const t of tracks) {
      S.putTrack(t);
      if (!have.has(t.id)) { have.add(t.id); add.push({ id: t.id, at: now }); }
    }
    V.lib.local = add.concat(V.lib.local);
    if (folder && !V.lib.folders.includes(folder)) V.lib.folders.push(folder);
    S.touch('local');
    S.changed('local');
    return add.length;
  };
  S.removeLocal = (ids) => {
    const del = new Set(ids);
    V.lib.local = V.lib.local.filter((x) => !del.has(x.id));
    S.changed('local');
  };

  // ---------- история, поиск, «недавние» ----------
  S.pushHistory = (t) => {
    S.putTrack(t);
    V.lib.history = [{ id: t.id, at: Date.now() }, ...V.lib.history.filter((x) => x.id !== t.id)].slice(0, 200);
    S.changed('history', true);
    V.bus.emit('history');
  };
  S.clearHistory = () => { V.lib.history = []; gc(); S.changed('history'); };
  S.addSearch = (q) => {
    q = String(q || '').trim();
    if (!q || q.length > 200 || V.isUrlLike(q)) return;
    V.lib.searches = [q, ...V.lib.searches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12);
    S.changed('searches', true);
  };
  S.removeSearch = (q) => { V.lib.searches = V.lib.searches.filter((x) => x !== q); S.changed('searches', true); };
  S.touch = (key) => { V.lib.recent[key] = Date.now(); S.changed('recent', true); };

  // ---------- объединение библиотек (импорт файла) ----------
  S.merge = (lib) => {
    for (const [id, t] of Object.entries(lib.tracks || {})) if (!V.lib.tracks[id]) V.lib.tracks[id] = t;
    const likedIds = new Set(V.lib.liked.map((x) => x.id));
    for (const x of lib.liked || []) if (!likedIds.has(x.id)) { V.lib.liked.push(x); likedIds.add(x.id); likedSet.add(x.id); }
    const localIds = new Set(V.lib.local.map((x) => x.id));
    for (const x of lib.local || []) if (!localIds.has(x.id)) V.lib.local.push(x);
    for (const f of lib.folders || []) if (!V.lib.folders.includes(f)) V.lib.folders.push(f);
    let pls = 0;
    for (const p of lib.playlists || []) {
      if (V.lib.playlists.some((q) => q.id === p.id)) continue;
      V.lib.playlists.push(p);
      pls++;
    }
    S.changed('all');
    return pls;
  };
})();
