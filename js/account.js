'use strict';
// Аккаунт «Тише» в Justify: вход тем же ником (или почтой) и паролем, что в игре,
// синхронизация медиатеки и настроек между устройствами и «Слушает…» для друзей по игре.
// Сеть — в main/cloud.js; здесь слияние медиатек, расписание синхронизации и раздел настроек.
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const A = (V.account = {});
  const P = () => V.player;

  let st = { loggedIn: false };
  let sync = { state: 'idle', at: 0, error: '' };
  A.state = () => st;
  A.syncState = () => sync;
  const setSync = (p) => { sync = { ...sync, ...p }; V.bus.emit('account-sync', sync); };
  const shareOn = () => !V.settings.account || V.settings.account.share !== false;

  // ---------- что синхронизируем ----------
  const LIB_KEYS = ['tracks', 'liked', 'playlists', 'history', 'searches', 'recent', 'wave', 'taste', 'moods', 'tomb'];
  // Настройки, которые принадлежат устройству: фон (путь к файлу), кэш, громкость, раскладка окна, медиаклавиши.
  const SET_SKIP = new Set(['session', 'bg', 'cache', 'volume', 'muted', 'rightPanel', 'sbCollapsed', 'mediaKeys', 'savedAt']);
  const TOMB_DAYS = 120;

  function buildPayload() {
    const lib = {};
    for (const k of LIB_KEYS) if (V.lib[k] !== undefined) lib[k] = V.lib[k];
    // Локальные файлы есть только на этом компьютере — их треки и пути не отправляем.
    lib.tracks = {};
    for (const [id, t] of Object.entries(V.lib.tracks || {})) if (t && t.src !== 'local') lib.tracks[id] = t;
    const settings = {};
    for (const [k, v] of Object.entries(V.settings)) if (!SET_SKIP.has(k)) settings[k] = v;
    return { v: 1, lib, settings, settingsAt: V.settings.savedAt || 0 };
  }
  // Короткий отпечаток, чтобы не отправлять то, что уже на сервере.
  function hashOf(obj) {
    const s = JSON.stringify(obj);
    let a = 0x811c9dc5;
    let b = 0;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (b * 31 + c) | 0; }
    return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${s.length.toString(36)}`;
  }

  const maxMap = (x = {}, y = {}) => { const o = { ...x }; for (const [k, v] of Object.entries(y || {})) if (!(o[k] >= v)) o[k] = v; return o; };
  const pruneTomb = (m) => { const cut = Date.now() - TOMB_DAYS * 864e5; for (const k of Object.keys(m)) if (m[k] < cut) delete m[k]; return m; };

  // Слияние: объединяем, при споре побеждает более свежее; удаление побеждает более старую копию.
  function mergeRemote(R) {
    const L = V.lib;
    const r = (R && R.lib) || {};
    const tomb = { liked: pruneTomb(maxMap(L.tomb.liked, r.tomb && r.tomb.liked)), playlists: pruneTomb(maxMap(L.tomb.playlists, r.tomb && r.tomb.playlists)) };
    L.tomb = tomb;
    for (const [id, t] of Object.entries(r.tracks || {})) {
      const l = L.tracks[id];
      if (!l) L.tracks[id] = t;
      else if (!l.match && t.match) { l.match = t.match; l.matchScore = t.matchScore; delete l.nomatch; }
    }
    const newer = (list, at = 'at') => {
      const m = new Map();
      for (const x of list) { if (!x || !x.id) continue; const p = m.get(x.id); if (!p || (x[at] || 0) > (p[at] || 0)) m.set(x.id, x); }
      return [...m.values()];
    };
    L.liked = newer([...L.liked, ...(r.liked || [])]).filter((x) => !(tomb.liked[x.id] >= (x.at || 0))).sort((a, b) => (b.at || 0) - (a.at || 0));
    // Плейлисты: порядок как у себя, новые — в начало; из двух версий — с более поздним «updated».
    const pm = new Map(L.playlists.map((p) => [p.id, p]));
    const fresh = [];
    for (const p of r.playlists || []) {
      const l = pm.get(p.id);
      if (!l) fresh.push(p);
      else if ((p.updated || 0) > (l.updated || 0)) pm.set(p.id, p);
    }
    L.playlists = [...fresh, ...L.playlists.map((p) => pm.get(p.id))].filter((p) => p && !(tomb.playlists[p.id] >= (p.updated || 0)));
    L.history = newer([...L.history, ...(r.history || [])]).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 200);
    L.searches = [...new Set([...(L.searches || []), ...(r.searches || [])])].slice(0, 12);
    L.recent = maxMap(L.recent, r.recent);
    L.moods = { ...(r.moods || {}), ...(L.moods || {}) };
    if (r.wave && typeof r.wave === 'object') {
      const w = L.wave || (L.wave = {});
      for (const [k, v] of Object.entries(r.wave)) w[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...v, ...(w[k] || {}) } : w[k] !== undefined ? w[k] : v;
    }
    if (r.taste && (!L.taste || !Object.keys(L.taste).length)) L.taste = r.taste;
    let settingsTaken = false;
    if (R.settings && (R.settingsAt || 0) > (V.settings.savedAt || 0)) {
      for (const [k, v] of Object.entries(R.settings)) if (!SET_SKIP.has(k)) V.settings[k] = v;
      V.settings.savedAt = R.settingsAt;
      V.store.saveSettings({ sync: false });
      try { V.applyAccent && V.applyAccent(V.settings.accent); } catch {}
      for (const ev of ['eq', 'dj-settings', 'wave', 'island-settings', 'discord-settings', 'sources']) V.bus.emit(ev);
      settingsTaken = true;
    }
    V.store.reindex();
    return settingsTaken;
  }

  // ---------- синхронизация ----------
  const metaKey = () => `justify.sync.${st.user && st.user.id}`;
  const meta = () => { try { return JSON.parse(localStorage.getItem(metaKey()) || '{}'); } catch { return {}; } };
  const setMeta = (m) => { try { localStorage.setItem(metaKey(), JSON.stringify(m)); } catch {} };
  let running = null;
  let again = false;
  let applying = false;

  A.syncNow = async ({ quiet = true } = {}) => {
    if (!st.loggedIn) return false;
    if (running) { again = true; return running; }
    running = (async () => {
      setSync({ state: 'syncing', error: '' });
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const remote = await V.api('accountPull');
          const m = meta();
          let changedHere = false;
          let settingsTaken = false;
          if (remote.payload && remote.version !== m.version) {
            applying = true;
            try { settingsTaken = mergeRemote(remote.payload); } finally { applying = false; }
            changedHere = true;
          }
          const payload = buildPayload();
          const hash = hashOf(payload);
          if (changedHere) { V.store.changed('all'); V.refresh && V.refresh(); }
          if (settingsTaken && !quiet) V.toast('Настройки взяты с другого устройства', { type: 'info' });
          if (remote.version && hash === m.hash && remote.version === m.version) { setMeta({ ...m, at: Date.now() }); break; }
          if (remote.payload && hash === hashOf(remote.payload)) { setMeta({ version: remote.version, hash, at: Date.now() }); break; }
          const r = await V.api('accountPush', { payload, base: remote.version || 0 });
          if (r.ok) { setMeta({ version: r.version, hash, at: Date.now() }); break; }
          // Конфликт: за это время другое устройство успело записать — берём его версию и сливаем ещё раз.
        }
        setSync({ state: 'ok', at: Date.now(), error: '' });
        return true;
      } catch (e) {
        setSync({ state: 'error', error: e.message });
        if (!quiet) V.toast(`Синхронизация не удалась: ${e.message}`, { type: 'err' });
        return false;
      } finally {
        running = null;
        if (again) { again = false; schedule(5000); }
      }
    })();
    return running;
  };

  let syncTimer = null;
  function schedule(ms = 30000) {
    if (!st.loggedIn || applying) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => A.syncNow(), ms);
  }
  // Любое изменение медиатеки или настроек — синхронизация через 30 секунд тишины.
  const wrap = (name) => { const orig = V.store[name]; V.store[name] = (...a) => { const r = orig(...a); if (!applying) schedule(); return r; }; };
  wrap('changed');
  wrap('saveSettings');
  setInterval(() => { if (st.loggedIn && !running) A.syncNow(); }, 10 * 60e3);

  // ---------- вход и выход ----------
  const setState = (x, manual = false) => {
    const was = st.loggedIn;
    st = x || { loggedIn: false };
    V.bus.emit('account', st);
    if (st.loggedIn && !was) { A.syncNow({ quiet: !manual }); pushNp(true); }
    if (!st.loggedIn) { clearTimeout(syncTimer); setSync({ state: 'idle', at: 0, error: '' }); }
  };
  V.bus.on('native:account', setState);
  A.login = async (login, password) => { setState(await V.api('accountLogin', { login, password }), true); return st; };
  A.logout = async () => {
    if (st.loggedIn) await A.syncNow().catch(() => {});
    setState(await V.api('accountLogout'));
  };

  // ---------- «Слушает…» для друзей по игре ----------
  let lastSig = '';
  let lastSent = 0;
  let npTimer = null;
  function npPayload() {
    const p = P();
    const t = p && p.current;
    if (!t || p.state === 'error' || p.state === 'loading') return null;
    const pl = p.playable || (t.src === 'meta' ? V.store.matchOf(t) : t);
    const https = (u) => (typeof u === 'string' && /^https:\/\/\S+$/i.test(u) ? u : null);
    return {
      state: p.isPlaying() ? 'playing' : 'paused',
      title: t.title || '', artist: t.artist || '', album: t.album || '',
      cover: https(V.coverOf(t)),
      link: https(t.link) || https(pl && pl.link),
      source: (pl && pl.src) || t.src,
      duration: p.duration() || t.duration || 0,
      position: p.time() || 0,
      id: t.id,
    };
  }
  function pushNp(force = false) {
    clearTimeout(npTimer);
    npTimer = setTimeout(() => {
      if (!st.loggedIn) return;
      const np = shareOn() ? npPayload() : null;
      const sig = np ? `${np.id}|${np.state}` : 'stopped';
      // Сервер считает запись устаревшей через 3 минуты — пока играет, обновляем раз в минуту.
      if (!force && sig === lastSig && (sig === 'stopped' || Date.now() - lastSent < 60e3)) return;
      if (!np && lastSig === 'stopped' && !force) return;
      lastSig = sig;
      lastSent = Date.now();
      V.api('accountNowPlaying', { np: np || { state: 'stopped' } }).catch(() => { lastSig = ''; });
    }, force ? 0 : 1500);
  }
  A.pushNp = pushNp;
  A._merge = mergeRemote; // для проверки слияния
  A._payload = buildPayload;
  V.bus.on('np', () => pushNp());
  V.bus.on('player', () => pushNp());
  setInterval(() => { if (st.loggedIn && P() && P().isPlaying()) pushNp(); }, 60e3);
  window.addEventListener('beforeunload', () => { if (st.loggedIn && lastSig !== 'stopped') V.api('accountNowPlaying', { np: { state: 'stopped' } }).catch(() => {}); });

  // ---------- раздел настроек ----------
  const ago = (t) => {
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return 'только что';
    if (s < 3600) return `${Math.round(s / 60)} мин назад`;
    return new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  };
  A.section = (row) => {
    const sec = h('section', { class: 'set-section', 'data-sec': 'account' }, h('h2', null, 'Аккаунт «Тише»'),
      h('p', { class: 'd' }, 'Один аккаунт для игры «Тише» и Justify: лайки, плейлисты, история и настройки переносятся между компьютером и телефоном, а друзья по игре видят, что вы слушаете.'));
    const box = h('div');
    sec.append(box);
    const render = () => {
      V.clear(box);
      if (!st.loggedIn) {
        const loginIn = h('input', { class: 'input', type: 'text', autocomplete: 'username', spellcheck: 'false', placeholder: 'Ник в игре или почта', 'aria-label': 'Ник или почта' });
        const passIn = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', placeholder: 'Пароль', 'aria-label': 'Пароль' });
        const hint = h('div', { class: 'd dc-hint' });
        const btn = h('button', { class: 'btn btn-white' }, 'Войти');
        const go = async () => {
          if (!loginIn.value.trim() || !passIn.value) { hint.textContent = 'Введите ник (или почту) и пароль.'; hint.classList.add('bad'); return; }
          btn.disabled = true;
          btn.textContent = 'Входим…';
          hint.textContent = '';
          try {
            await A.login(loginIn.value, passIn.value);
            V.toast(`Вы вошли как ${(st.profile && st.profile.display_name) || st.user.email}`, { type: 'ok' });
          } catch (e) {
            hint.textContent = e.message;
            hint.classList.add('bad');
            btn.disabled = false;
            btn.textContent = 'Войти';
          }
        };
        btn.addEventListener('click', go);
        for (const el of [loginIn, passIn]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
        box.append(h('div', { class: 'set-row px-addr-row' },
          h('div', { style: { minWidth: 0, flex: 1 } }, h('div', { class: 't' }, 'Вход'),
            h('div', { class: 'd' }, 'Тот же ник и пароль, что в «Тише». Если входите в игру через Google — сначала задайте там пароль.'),
            h('div', { class: 'input-row px-in' }, loginIn, passIn, btn), hint,
            h('div', { class: 'd acc-reg' }, 'Нет аккаунта? ',
              h('a', { href: '#', onclick: (e) => { e.preventDefault(); V.api('openExternal', { url: st.gameUrl || 'https://sanlaran.github.io/pinterest/' }); } }, 'Зарегистрируйтесь в игре «Тише»'),
              ' — и войдите здесь.'))));
        return;
      }
      const name = (st.profile && st.profile.display_name) || st.user.email;
      const handle = st.profile && st.profile.handle ? `@${st.profile.handle}` : '';
      const syncD = h('div', { class: 'd' });
      const syncBtn = h('button', { class: 'btn btn-outline', onclick: () => A.syncNow({ quiet: false }) }, icon('refresh', 16), 'Синхронизировать');
      const paint = () => {
        syncD.textContent = sync.state === 'syncing' ? 'Синхронизируем…'
          : sync.state === 'error' ? `Не удалось: ${sync.error}`
          : sync.at ? `Всё синхронизировано · ${ago(sync.at)}` : 'Ещё не синхронизировали';
        syncD.classList.toggle('bad', sync.state === 'error');
        syncBtn.disabled = sync.state === 'syncing';
      };
      paint();
      const off = V.bus.on('account-sync', () => { if (!document.contains(syncD)) { off && off(); return; } paint(); });
      box.append(
        row(`Вы вошли как ${name}`, [handle, st.user.email].filter(Boolean).join(' · '),
          h('button', { class: 'btn btn-ghost', onclick: async (e) => { e.currentTarget.disabled = true; await A.logout().catch((err) => V.toast(err.message, { type: 'err' })); } }, 'Выйти')),
        h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, 'Синхронизация'), syncD), h('div', { class: 'ctl' }, syncBtn)),
        row('Показывать друзьям в «Тише», что я слушаю', 'Трек, исполнитель и обложка видны только друзьям по игре. На паузе — «на паузе», после закрытия Justify статус исчезает.',
          ui.switch(shareOn(), (on) => { V.settings.account = { ...(V.settings.account || {}), share: !!on }; V.store.saveSettings(); pushNp(true); }, 'Показывать друзьям, что я слушаю')));
    };
    render();
    const off = V.bus.on('account', () => { if (!document.contains(sec)) { off && off(); return; } render(); });
    return sec;
  };

  V.bus.on('ready', async () => {
    try { setState(await V.api('accountState')); } catch {}
  });
})();
