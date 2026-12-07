'use strict';
// Justify Web Static — версия без сервера (GitHub Pages).
// Музыка: Audius напрямую из браузера (открытый API с CORS). Тексты: LRCLIB.
// Библиотека и настройки — в localStorage браузера.
(() => {
  if (window.native) return;
  window.JUSTIFY_WEB = true;
  window.JUSTIFY_STATIC = true;

  // iPhone/iPad — включаем liquid glass
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) document.documentElement.dataset.os = 'ios';

  const AU = 'https://api.audius.co/v1';
  const APP = 'JustifyPlayer';
  const au = async (p, query = {}) => {
    const u = new URL(`${AU}${p}`);
    u.searchParams.set('app_name', APP);
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
    const r = await fetch(u);
    if (!r.ok) throw new Error(`Audius: HTTP ${r.status}`);
    return r.json();
  };
  const mapTrack = (t) => {
    if (!t || !t.id) return null;
    const art = t.artwork || {};
    return {
      id: `au:${t.id}`, src: 'audius', auId: t.id,
      title: t.title || 'Без названия',
      artist: (t.user && t.user.name) || 'Audius',
      duration: Math.round(t.duration || 0),
      cover: art['480x480'] || art['1000x1000'] || art['150x150'] || null,
      link: t.permalink ? `https://audius.co${t.permalink}` : 'https://audius.co',
      playable: t.is_streamable !== false && !t.is_delete && !(t.access && t.access.stream === false),
    };
  };
  const auSearch = async (q, limit = 25) => {
    const d = await au('/tracks/search', { query: q, limit: limit + 10 });
    return (d.data || []).map(mapTrack).filter((t) => t && t.playable).slice(0, limit);
  };
  const auTrending = async (limit = 30) => {
    const d = await au('/tracks/trending', { limit });
    return (d.data || []).map(mapTrack).filter((t) => t && t.playable);
  };
  const ls = {
    get: (k) => { try { const v = localStorage.getItem(`justify:${k}`); return v ? JSON.parse(v) : null; } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(`justify:${k}`, JSON.stringify(v)); } catch {} },
  };
  const trendCache = { at: 0, data: null };
  const trending = async () => {
    if (Date.now() - trendCache.at < 10 * 60e3 && trendCache.data) return trendCache.data;
    trendCache.data = await auTrending(40);
    trendCache.at = Date.now();
    return trendCache.data;
  };

  const METHODS = {
    // ---------- библиотека и настройки: localStorage ----------
    init: async () => ({
      library: ls.get('library'), settings: ls.get('settings'), stats: ls.get('stats'),
      version: '1.9.0-web', platform: 'web', funding: [],
      yandex: { loggedIn: false }, ytdlp: { status: 'off' },
      static: true, sources: ['audius'],
    }),
    saveLibrary: (lib) => (ls.set('library', lib), true),
    saveSettings: (s) => (ls.set('settings', s), true),
    saveStats: (s) => (ls.set('stats', s), true),
    // ---------- музыка: Audius ----------
    search: async ({ q, limit = 25 }) => auSearch(String(q || '').trim(), limit),
    searchPlaylists: async ({ q, limit = 12 }) => {
      const d = await au('/playlists/search', { query: String(q || ''), limit });
      return (d.data || []).map((p) => ({
        kind: 'playlist', src: 'audius', id: `aupl:${p.id}`,
        title: p.playlist_name || 'Плейлист', owner: (p.user && p.user.name) || 'Audius',
        count: p.track_count || 0,
        cover: (p.artwork && (p.artwork['480x480'] || p.artwork['150x150'])) || '',
        url: p.permalink ? `https://audius.co${p.permalink}` : '',
      })).filter((p) => p.url);
    },
    stream: async ({ track }) => ({
      type: 'direct',
      url: `${AU}/tracks/${encodeURIComponent(track.auId || String(track.id).replace(/^au:/, ''))}/stream?app_name=${APP}`,
      ttl: 4 * 60e3,
    }),
    chart: () => trending(),
    homeSc: async () => ({ bySeed: [], trending: await trending() }),
    genre: async () => trending(),
    trackDetails: async ({ track }) => {
      const d = await au(`/tracks/${encodeURIComponent(track.auId || String(track.id).replace(/^au:/, ''))}`);
      return { track: mapTrack(d.data) };
    },
    resolveLink: async ({ url }) => {
      const d = await au('/resolve', { url: String(url || '') });
      const obj = d.data;
      if (!obj) throw new Error('В веб-версии открываются только ссылки Audius');
      if (Array.isArray(obj)) return { kind: 'playlist', service: 'audius', title: 'Audius', tracks: obj.map(mapTrack).filter(Boolean) };
      if (obj.playlist_name) {
        const tr = await au(`/playlists/${obj.id}/tracks`);
        const art = obj.artwork || {};
        return { kind: 'playlist', service: 'audius', title: obj.playlist_name, cover: art['480x480'] || null, tracks: (tr.data || []).map(mapTrack).filter((t) => t && t.playable) };
      }
      const t = mapTrack(obj);
      return { kind: 'track', service: 'audius', title: t.title, cover: t.cover, tracks: [t] };
    },
    // ---------- тексты: LRCLIB ----------
    lyrics: async ({ track }) => {
      try {
        const u = new URL('https://lrclib.net/api/search');
        u.searchParams.set('q', `${track.artist} ${track.title}`.trim());
        const r = await fetch(u);
        const arr = await r.json();
        const hit = (arr || []).find((x) => x.syncedLyrics) || arr && arr[0];
        if (!hit) return { none: true };
        if (hit.instrumental) return { instrumental: true };
        if (hit.syncedLyrics) {
          const synced = [];
          for (const line of hit.syncedLyrics.split(/\r?\n/)) {
            const m = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s?(.*)$/);
            if (m) synced.push({ t: +m[1] * 60 + +m[2], text: m[3].trim() });
          }
          if (synced.length) return { synced, source: 'LRCLIB' };
        }
        if (hit.plainLyrics) return { plain: hit.plainLyrics, source: 'LRCLIB' };
        return { none: true };
      } catch { return { none: true }; }
    },
    // ---------- утилиты, которые можно честно эмулировать ----------
    copyText: async ({ text }) => { try { await navigator.clipboard.writeText(String(text || '')); return true; } catch { return false; } },
    readClipboard: async () => { try { return await navigator.clipboard.readText(); } catch { return ''; } },
    openExternal: ({ url }) => { window.open(String(url || ''), '_blank', 'noopener'); return true; },
    exportLibrary: async () => {
      const blob = new Blob([JSON.stringify(ls.get('library') || {}, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'justify-library.json';
      a.click();
      return true;
    },
  };
  const NOOP_TRUE = ['cacheConfig', 'cacheTrack', 'prefetch', 'warm', 'warmMany', 'listensPush', 'mediaKeys', 'cacheForget', 'checkFiles', 'miniMode', 'ytdlpUpdate', 'proxySet'];
  for (const m of NOOP_TRUE) METHODS[m] = async () => true;
  const EMPTY = {
    ytmRadio: [], scRelated: [], ytmMood: { mood: '', tracks: [] }, candidates: [], analysisUrl: null,
    proxyGet: { mode: 'direct' }, proxyTest: { results: [] }, gpuInfo: {}, ytdlpStatus: { status: 'off' },
    offlineStatus: { count: 0, bytes: 0 }, updateState: null, cacheConfig: null, quizFeed: { items: [] },
  };

  window.native = {
    call: async (method, args) => {
      try {
        if (METHODS[method]) return { ok: (await METHODS[method](args || {})) ?? null };
        if (method in EMPTY) return { ok: EMPTY[method] };
        return { error: `В веб-версии недоступно: ${method}` };
      } catch (e) {
        return { error: String((e && e.message) || e) };
      }
    },
    on: () => () => {},
    saveSync: (name, data) => ls.set(`sync:${name}`, data),
    pathForFile: () => '',
    platform: 'web',
  };
})();
