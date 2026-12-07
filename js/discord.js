'use strict';
// Статус в Discord: в профиле видно «Слушает Justify» — трек, исполнитель, обложка и время.
// Связь с клиентом Discord — в main/discord.js; здесь настройки и то, что сейчас играет.
(() => {
  const V = window.V;
  const D = (V.discord = {});
  const DEFAULTS = { on: true, clientId: '', cover: true, button: true, paused: false, eq: true, lyrics: false, dl: true };
  D.DEFAULTS = DEFAULTS;
  D.PORTAL = 'https://discord.com/developers/applications';
  const P = () => V.player;
  const call = (m, a) => V.api(m, a).catch(() => null);

  const S = () => {
    let s = V.settings.discord;
    if (!s || typeof s !== 'object') s = V.settings.discord = {};
    for (const k of Object.keys(DEFAULTS)) if (s[k] === undefined) s[k] = DEFAULTS[k];
    return s;
  };
  D.settings = S;

  let st = { state: 'off', error: '', user: null, builtin: false };
  D.status = () => st;
  const setStatus = (x) => {
    if (!x || typeof x !== 'object' || !x.state) return;
    st = x;
    V.bus.emit('discord', st);
  };
  V.bus.on('native:discord', setStatus);

  D.pushConfig = async () => {
    const s = S();
    setStatus(await call('discordConfig', { on: !!s.on, clientId: String(s.clientId || ''), cover: !!s.cover, button: !!s.button, paused: !!s.paused, eq: !!s.eq, lyrics: !!s.lyrics, dl: !!s.dl }));
  };
  D.set = (patch) => {
    Object.assign(S(), patch);
    if (patch.clientId !== undefined) S().clientId = String(patch.clientId || '').replace(/\D+/g, '');
    V.store.saveSettings();
    D.pushConfig().then(() => push(true));
    V.bus.emit('discord-settings');
  };
  D.reconnect = async () => { setStatus(await call('discordReconnect')); push(true); };
  D.validId = (id) => /^\d{15,22}$/.test(String(id || ''));

  // ---------- что сейчас играет ----------
  const https = (u, max) => (typeof u === 'string' && /^https:\/\/\S+$/i.test(u) && u.length <= max ? u : '');
  function payload() {
    const p = P();
    const t = p.current;
    if (!t) return null;
    const pl = p.playable || (t.src === 'meta' ? V.store.matchOf(t) : null);
    return {
      track: {
        title: t.title || '',
        artist: t.artist || '',
        album: t.album || '',
        cover: https(V.coverOf(t), 256),
        // Ссылка на исходный трек (Яндекс, Spotify, YouTube…), а если её нет — на найденный источник.
        link: https(t.link, 512) || https(pl && pl.link, 512),
      },
      playing: p.isPlaying(),
      pos: p.time() || 0,
      dur: p.duration() || t.duration || 0,
      lyric: S().lyrics ? lyricNow : '',
      context: contextOf(t, pl),
    };
  }
  // Подпись к значку: «Моя волна · Бодро» или откуда играет трек.
  function contextOf(t, pl) {
    if (V.wave && V.wave.isWave()) {
      const m = V.wave.state().mood;
      const mood = m && m !== 'any' && V.analysis && V.analysis.mood(m);
      return mood ? `Моя волна · ${mood.name}` : 'Моя волна';
    }
    const src = (pl && pl.src) || t.src;
    return (V.SOURCES[src] && V.SOURCES[src].name) || '';
  }

  // ---------- строка текста песни в статусе ----------
  // Discord принимает не больше 5 обновлений за 20 секунд — строку меняем не чаще раза в 4 секунды;
  // если строки идут быстрее, промежуточные пропускаем и показываем ту, что звучит сейчас.
  let lyricNow = '';
  let lyr = { id: null, lines: null };
  let lyricSentAt = 0;
  function loadLyrics(t) {
    if (!t || !S().lyrics || lyr.id === t.id) return;
    lyr = { id: t.id, lines: null };
    V.lyricsFor(t).then((r) => { if (lyr.id === t.id) lyr.lines = (r && r.synced) || []; }).catch(() => {});
  }
  function lyricTick() {
    const p = P();
    const t = p.current;
    if (!S().on || !S().lyrics || !t) { if (lyricNow) { lyricNow = ''; push(); } return; }
    if (lyr.id !== t.id) { lyricNow = ''; loadLyrics(t); return; }
    if (!lyr.lines || !lyr.lines.length || !p.isPlaying()) return;
    const now = (p.time() || 0) + 0.3;
    let line = '';
    for (const l of lyr.lines) { if (l.t <= now) line = l.text || ''; else break; }
    if (line === lyricNow || Date.now() - lyricSentAt < 4000) return;
    lyricNow = line;
    lyricSentAt = Date.now();
    push(true);
  }
  let timer = null;
  function push(now) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (S().on) call('discordUpdate', payload()); }, now ? 0 : 250);
  }
  D.push = push;
  D.lyricNow = () => lyricNow;
  V.bus.on('np', () => { lyricNow = ''; loadLyrics(P().current); push(); });
  V.bus.on('time', lyricTick);
  V.bus.on('player', () => push());
  V.bus.on('track', (id) => { const t = P().current; if (t && t.id === id) push(); });
  // Перемотка: время в статусе Discord считается от начала трека — сообщаем о скачке.
  let lastT = 0;
  let lastAt = 0;
  V.bus.on('time', () => {
    const p = P();
    const t = p.time() || 0;
    const now = Date.now();
    const jumped = lastAt && Math.abs(t - (lastT + (p.isPlaying() ? (now - lastAt) / 1000 : 0))) > 2;
    lastT = t;
    lastAt = now;
    if (jumped) push();
  });

  V.bus.on('ready', () => { S(); D.pushConfig().then(() => push(true)); });
})();
