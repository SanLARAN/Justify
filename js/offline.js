'use strict';
// Загрузки для офлайна: «Скачать» у плейлиста и «Любимых треков». Треки скачиваются целиком в кэш
// и закрепляются там: лимит кэша их не вытесняет, «Очистить кэш» не удаляет. Играют без интернета.
// Новые треки в скачанном плейлисте докачиваются сами. Список скачанного — свой на каждом устройстве.
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const O = (V.offline = {});
  const P = () => V.player;
  const LS = 'justify.offline';

  const list = () => { try { const x = JSON.parse(localStorage.getItem(LS) || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
  const save = (l) => { try { localStorage.setItem(LS, JSON.stringify([...new Set(l)])); } catch {} };
  O.isOn = (key) => list().includes(key);

  function tracksOf(key) {
    if (key === 'liked') return V.likedTracks();
    if (key.startsWith('pl:')) { const pl = V.store.playlist(key.slice(3)); return pl ? V.store.playlistTracks(pl) : []; }
    return [];
  }
  const playableOf = (t) => (t.src === 'meta' ? V.store.matchOf(t) : t);
  const keyOf = (pl) => (pl && pl.src && pl.id && !['local', 'url', 'meta'].includes(pl.src) ? `${pl.src}|${pl.id}` : null);

  // Что закрепить: все известные источники треков во всех скачанных подборках.
  function pinKeys() {
    const keys = new Set();
    for (const k of list()) for (const t of tracksOf(k)) { const key = keyOf(playableOf(t)); if (key) keys.add(key); }
    return [...keys];
  }
  const syncPins = V.debounce(() => V.api('offlinePin', { keys: pinKeys() }).catch(() => {}), 800);

  // ---------- состояние подборок ----------
  const status = new Map(); // key -> { total, done, failed, running }
  O.status = (key) => status.get(key) || null;
  const emit = (key) => V.bus.emit('offline', key);

  async function refresh(key) {
    const ts = tracksOf(key).filter((t) => t.src !== 'local');
    const keys = ts.map((t) => keyOf(playableOf(t)));
    const have = await V.api('offlineStatus', { keys: keys.map((k) => k || '') }).catch(() => keys.map(() => false));
    const prev = status.get(key) || {};
    const done = have.filter(Boolean).length;
    status.set(key, { ...prev, total: ts.length, done, missing: ts.filter((t, i) => !have[i]) });
    emit(key);
    return status.get(key);
  }

  // ---------- очередь ----------
  const queue = [];
  let workers = 0;
  function enqueue(key, tracks) {
    for (const t of tracks) if (!queue.some((q) => q.t.id === t.id && q.key === key)) queue.push({ key, t });
    const s = status.get(key) || {};
    status.set(key, { ...s, running: true, failed: 0 });
    emit(key);
    while (workers < 2 && queue.length) work();
  }
  async function work() {
    workers++;
    try {
      while (queue.length) {
        const { key, t } = queue.shift();
        if (!O.isOn(key)) continue;
        let ok = false;
        try {
          const pl = await P().resolve(t); // импортированные треки: сначала подбираем источник
          if (pl && pl.src !== 'local') {
            syncPins();
            const r = await V.api('offlineDownload', { track: V.store.clean(pl) });
            ok = !!(r && (r.ok || r.skip));
          } else ok = !!pl;
        } catch { ok = false; }
        const s = status.get(key) || { total: 0, done: 0 };
        if (ok) s.done = Math.min(s.total || Infinity, (s.done || 0) + 1);
        else s.failed = (s.failed || 0) + 1;
        if (!queue.some((q) => q.key === key)) s.running = false;
        status.set(key, s);
        emit(key);
      }
    } finally { workers--; }
  }

  O.download = async (key) => {
    save([...list(), key]);
    syncPins();
    const s = await refresh(key);
    if (s.missing.length) enqueue(key, s.missing);
    else V.toast('Всё уже скачано', { type: 'ok' });
  };
  O.remove = async (key) => {
    save(list().filter((k) => k !== key));
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].key === key) queue.splice(i, 1);
    status.delete(key);
    await V.api('offlinePin', { keys: pinKeys() }).catch(() => {});
    emit(key);
  };
  O.clearAll = async () => {
    save([]);
    queue.length = 0;
    status.clear();
    const r = await V.api('offlineClear');
    V.bus.emit('offline', '*');
    return r;
  };

  // Новые треки в скачанных подборках — докачиваем; удалённые — открепляем.
  const recheck = V.debounce(async () => {
    syncPins();
    for (const k of list()) {
      if (k.startsWith('pl:') && !V.store.playlist(k.slice(3))) { save(list().filter((x) => x !== k)); continue; }
      const s = await refresh(k);
      if (s.missing.length && !s.running) enqueue(k, s.missing);
    }
  }, 5000);
  V.bus.on('lib', (what) => { if (list().length && ['liked', 'playlists', 'all', 'playlist', 'track'].includes(what)) recheck(); });

  // ---------- кнопка в шапке подборки ----------
  O.button = (key) => {
    const btn = h('button', { class: 'icon-btn off-btn' });
    const paint = () => {
      const on = O.isOn(key);
      const s = status.get(key);
      btn.classList.toggle('on', on);
      btn.replaceChildren();
      if (on && s && s.running) {
        btn.append(h('span', { class: 'off-ring', style: { '--p': s.total ? s.done / s.total : 0 } }), h('span', { class: 'off-n' }, `${s.done}/${s.total}`));
        btn.setAttribute('aria-label', `Скачиваем: ${s.done} из ${s.total}`);
        btn.dataset.tip = `Скачиваем: ${s.done} из ${s.total}`;
      } else if (on) {
        const missing = s ? (s.total || 0) - (s.done || 0) : 0;
        btn.append(icon('download', 28));
        const tip = !s ? 'Скачано' : missing > 0 ? `Скачано ${s.done} из ${s.total} — нажмите, чтобы докачать или удалить` : 'Скачано: играет без интернета';
        btn.setAttribute('aria-label', tip);
        btn.dataset.tip = tip;
      } else {
        btn.append(icon('download', 28));
        btn.setAttribute('aria-label', 'Скачать');
        btn.dataset.tip = 'Скачать: треки будут играть без интернета';
      }
    };
    btn.addEventListener('click', (e) => {
      if (!O.isOn(key)) { O.download(key); return; }
      const s = status.get(key) || {};
      ui.menuAt(e.currentTarget, [
        { label: s.running ? `Скачиваем: ${s.done || 0} из ${s.total || 0}` : `Скачано: ${s.done || 0} из ${s.total || 0}`, header: true },
        !s.running && (s.total || 0) > (s.done || 0) && { label: 'Докачать', icon: 'download', onClick: () => O.download(key) },
        { label: 'Удалить загрузку', icon: 'trash', onClick: async () => { if (await ui.confirm({ title: 'Удалить загрузку?', text: 'Треки останутся в плейлисте, но без интернета играть не будут. Сами файлы станут обычным кэшем.', ok: 'Удалить' })) O.remove(key); } },
      ].filter(Boolean));
    });
    paint();
    if (O.isOn(key) && !status.get(key)) refresh(key);
    const off = V.bus.on('offline', (k) => { if (!btn.isConnected) { off && off(); return; } if (k === key || k === '*') paint(); });
    return btn;
  };

  V.bus.on('ready', () => { if (list().length) { syncPins(); recheck(); } });
})();
