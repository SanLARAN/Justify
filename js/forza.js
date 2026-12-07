'use strict';
// Режим «Forza Horizon 6»: звук Justify уходит станцией в игровое радио (через мод FH6 Universal Radio,
// см. main/forza.js), а управление во время езды — глобальными горячими клавишами.
(() => {
  const { h, icon } = V;
  const P = () => V.player;
  const F = (V.forza = { status: null });
  const S = () => (V.settings.forza = { on: false, mod: 'Ctrl+Alt', ...(V.settings.forza || {}) });
  const MODS = ['Ctrl+Alt', 'Ctrl+Shift', 'Ctrl+Alt+Shift'];
  const KEYS = [['→', 'Следующий трек'], ['←', 'Предыдущий трек'], ['Пробел', 'Пауза / продолжить'], ['↑  /  ↓', 'Следующий / предыдущий плейлист'], ['L', 'Лайк'], ['W', 'Включить «Мою волну»']];

  // ---------- отвод звука ----------
  let tap = null;
  let streaming = false;
  let autoPaused = 0;
  const send = (buf) => {
    if (!streaming) return;
    V.api('forzaPcm', { b: new Uint8Array(buf), sr: V.eq.sampleRate() }).catch(() => {});
  };
  let tapping = null;
  const tapOn = () => (tapping = tapping || tapOnce().finally(() => { tapping = null; }));
  async function tapOnce() {
    if (tap) return true;
    if (!V.eq.ensure() || !V.eq.master()) return false;
    const ctx = V.eq.context();
    let node;
    try {
      // Загрузка ворклета с file:// в некоторых сборках Chromium зависает — ждём не дольше 3 с.
      await Promise.race([ctx.audioWorklet.addModule('js/forza-worklet.js'), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000))]);
      node = new AudioWorkletNode(ctx, 'justify-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = (e) => send(e.data);
    } catch (err) {
      // Запасной путь без AudioWorklet: обработка в основном потоке, чуть менее стабильна.
      console.warn('Forza: AudioWorklet недоступен, ScriptProcessor', err && err.message);
      node = ctx.createScriptProcessor(2048, 2, 2);
      node.onaudioprocess = (e) => {
        const ib = e.inputBuffer;
        const L = ib.getChannelData(0);
        const R = ib.numberOfChannels > 1 ? ib.getChannelData(1) : L;
        const out = new Int16Array(L.length * 2);
        for (let i = 0; i < L.length; i++) {
          const l = Math.max(-1, Math.min(1, L[i])), r = Math.max(-1, Math.min(1, R[i]));
          out[i * 2] = l < 0 ? l * 0x8000 : l * 0x7fff;
          out[i * 2 + 1] = r < 0 ? r * 0x8000 : r * 0x7fff;
        }
        send(out.buffer);
      };
    }
    const sink = ctx.createGain();
    sink.gain.value = 0;
    V.eq.master().connect(node);
    node.connect(sink);
    sink.connect(ctx.destination);
    tap = { node, sink };
    if (V.player.applyVolume) V.player.applyVolume();
    return true;
  }
  function tapOff() {
    if (!tap) return;
    try { V.eq.master().disconnect(tap.node); } catch {}
    try { tap.node.disconnect(); tap.sink.disconnect(); } catch {}
    if (tap.node.port) tap.node.port.onmessage = null;
    tap = null;
  }

  // Игра подключилась к потоку — звук только в игре. Отключилась надолго (пауза в моде, выход из игры) —
  // ставим Justify на паузу, чтобы музыка не заиграла внезапно из колонок. Переподключилась почти сразу —
  // это «следующий» со стороны мода (быстрый поворот ручки радио, кнопка пропуска): переключаем трек.
  let dropTimer = null;
  let dropAt = 0;
  function setStreaming(on) {
    if (streaming === on) return;
    streaming = on;
    if (on) {
      V.eq.localOut(false);
      V.eq.resume();
      pushMeta();
      if (dropTimer) { clearTimeout(dropTimer); dropTimer = null; if (Date.now() - dropAt < 2500 && P().current) P().next(false, 'next'); return; }
      if (autoPaused && Date.now() - autoPaused < 30 * 60e3 && P().current) P().play();
      autoPaused = 0;
      return;
    }
    dropAt = Date.now();
    clearTimeout(dropTimer);
    dropTimer = setTimeout(() => {
      dropTimer = null;
      if (streaming) return;
      V.eq.localOut(true);
      if (P().state === 'playing' || P().state === 'loading') { P().pause(); autoPaused = Date.now(); }
    }, 2500);
  }
  V.bus.on('native:forza', (st) => {
    F.status = st;
    setStreaming(!!(st && st.on && st.streaming));
    V.bus.emit('forza', st);
  });

  // ---------- что играет — на карточку радио в игре ----------
  function pushMeta(t = P().current) {
    if (!S().on) return;
    V.api('forzaMeta', t ? { artist: t.artist || '', title: t.title || 'Без названия' } : { artist: 'Justify', title: 'Ничего не играет' }).catch(() => {});
  }
  V.bus.on('np', ({ track } = {}) => pushMeta(track));

  // ---------- плейлисты ----------
  F.collections = () => {
    const list = [{ key: 'wave', name: 'Моя волна' }];
    if (V.lib.liked.length) list.push({ key: 'liked', name: 'Любимые треки' });
    const pls = [...V.lib.playlists].filter((p) => p.items && p.items.length)
      .sort((a, b) => (V.lib.recent[`pl:${b.id}`] || b.updated || 0) - (V.lib.recent[`pl:${a.id}`] || a.updated || 0));
    for (const pl of pls) list.push({ key: `pl:${pl.id}`, name: pl.name, pl });
    return list;
  };
  F.play = (c) => {
    if (!c) return false;
    if (c.key === 'wave') { V.wave.start(); return true; }
    const tracks = c.key === 'liked' ? V.likedTracks() : V.store.playlistTracks(c.pl);
    if (!tracks.length) return false;
    P().playList(tracks, P().shuffle ? -1 : 0, c.key === 'liked' ? V.ctx.liked() : V.ctx.playlist(c.pl));
    return true;
  };
  const curKey = () => { const c = P().context; return c ? (c.type === 'wave' ? 'wave' : c.key) : ''; };
  let pick = null;
  let pickTimer = null;
  const say = (label, title, artist, cover = '') => { if (V.island && V.island.say) V.island.say({ label, track: { title, artist, cover } }); };
  function cycle(dir) {
    const list = F.collections();
    if (!list.length) return;
    if (pick === null) { const i = list.findIndex((c) => c.key === curKey()); pick = i < 0 ? (dir > 0 ? -1 : 0) : i; }
    pick = (pick + dir + list.length) % list.length;
    const c = list[pick];
    say({ icon: 'note', text: 'Плейлист: ', strong: c.name }, c.name, `${pick + 1} из ${list.length} · включится через секунду`, c.pl ? V.coverOf(V.lib.tracks[c.pl.items[0] && c.pl.items[0].id]) || '' : '');
    V.api('forzaMeta', { artist: `Плейлист ${pick + 1}/${list.length}`, title: c.name }).catch(() => {});
    clearTimeout(pickTimer);
    // Листаем без спешки: включаем, когда человек остановился на плейлисте.
    pickTimer = setTimeout(() => { pick = null; if (!F.play(c)) { say({ icon: 'note', text: 'Пусто: ', strong: c.name }, c.name, 'В плейлисте нет треков'); pushMeta(); } }, 1100);
  }
  V.bus.on('native:forza-key', ({ action } = {}) => {
    if (action === 'plNext') return cycle(1);
    if (action === 'plPrev') return cycle(-1);
    if (action === 'wave') { V.wave.start(); return; }
    if (action === 'like') {
      const t = P().current;
      if (!t) return;
      V.store.toggleLike(t);
      const liked = V.store.isLiked(t.id);
      say({ icon: 'note', text: liked ? 'Добавлено в любимые' : 'Убрано из любимых' }, t.title || 'Без названия', t.artist || '', V.coverOf(t) || '');
      return;
    }
    P().command(action, 'forza');
  });

  // ---------- включение ----------
  async function apply() {
    const s = S();
    try {
      if (s.on) await tapOn(); else { streaming = false; autoPaused = 0; clearTimeout(dropTimer); dropTimer = null; V.eq.localOut(true); tapOff(); }
      F.status = await V.api('forzaConfig', { on: s.on, mod: s.mod });
      if (s.on) pushMeta();
      V.bus.emit('forza', F.status);
    } catch (e) { V.toast(`Forza: ${e.message}`, { type: 'err' }); }
    return F.status;
  }
  F.set = (patch) => { Object.assign(S(), patch); V.store.saveSettings(); return apply(); };
  F.cast = async () => {
    try { F.status = await V.api('forzaCast'); V.toast('Станция Justify включена в радио игры', { type: 'ok' }); V.bus.emit('forza', F.status); }
    catch (e) { V.toast(/ECONNREFUSED|timeout/i.test(e.message) ? 'Мод радио не отвечает — игра с модом FH6 Universal Radio должна быть запущена' : e.message, { type: 'err' }); }
  };
  V.bus.on('ready', () => { if (S().on) apply(); });

  // ---------- раздел настроек ----------
  F.section = (row) => {
    const box = h('div');
    const render = () => {
      V.clear(box);
      const s = S();
      const st = F.status || {};
      const sub = h('div', { class: `set-sub ${s.on ? '' : 'off'}` });
      const state = !s.on ? '' : st.streaming ? 'Музыка идёт в игру. Колонки Justify молчат, звук — через радио машины.'
        : st.mod ? 'Мод найден, ждём, пока игра включит станцию Justify (Streamer Mode → станция радио).'
          : 'Игра с модом не запущена. Как только запустится — Justify сам подключится к её радио.';
      const seg = h('div', { class: 'eq-seg' }, MODS.map((m) => h('button', { class: `seg-b ${s.mod === m ? 'on' : ''}`, onclick: () => F.set({ mod: m }).then(render) }, m.replace(/\+/g, ' + '))));
      const failed = st.failed && st.failed.length ? h('div', { class: 'd', style: { color: 'var(--warn, #f5a623)' } }, `Заняты другой программой: ${st.failed.join(', ')}. Выберите другое сочетание.`) : null;
      const cur = curKey();
      const pls = h('select', { class: 'input', 'aria-label': 'Плейлист для поездки', onchange: (e) => { const c = F.collections().find((x) => x.key === e.target.value); if (c && !F.play(c)) V.toast('В плейлисте нет треков', { type: 'info' }); } },
        h('option', { value: '', disabled: true, selected: !F.collections().some((c) => c.key === cur) }, 'Выберите плейлист…'),
        F.collections().map((c) => h('option', { value: c.key, selected: c.key === cur }, c.name)));
      sub.append(
        row('Состояние', state, h('button', { class: 'btn btn-outline', disabled: !s.on, onclick: () => F.cast() }, icon('refresh', 16), 'Подключить радио')),
        row('Что слушать в поездке', 'Сменить плейлист можно и прямо в игре горячими клавишами — название покажется на карточке радио.', pls),
        row('Сочетание клавиш', 'Клавиши работают поверх игры. Если какое-то сочетание конфликтует с управлением машиной — выберите другое.', seg),
        failed,
        h('div', { class: 'hotkeys' }, KEYS.map(([k, d]) => [h('span', null, k.split('  /  ').map((x, i) => [i ? ' / ' : '', ...`${s.mod}+${x}`.split('+').map((y, j) => [j ? ' + ' : '', h('span', { class: 'kbd' }, y.trim())])])), h('span', null, d)])));
      box.append(
        row('Музыка Justify в Forza Horizon 6', 'Justify становится станцией игрового радио: звук смешивается с игрой как настоящее радио, а на карточке станции видно исполнителя и название. Нужен бесплатный мод FH6 Universal Radio; в игре: Аудио → Streamer Mode — вкл, Radio DJ — выкл.',
          ui().switch(!!s.on, (on) => F.set({ on }).then(render), 'Музыка Justify в Forza Horizon 6')),
        sub,
        h('div', { class: 'd', style: { marginTop: '8px' } }, 'Мод FH6 Universal Radio (github.com/g0ldyy/fh6-universal-radio) ставится в папку игры рядом с forzahorizon6.exe; станция Justify уже прописана в его настройках. Быстрый поворот ручки радио туда-обратно в игре тоже переключает трек.'));
    };
    const ui = () => V.ui;
    render();
    const off = V.bus.on('forza', () => { if (!document.contains(box)) { off(); return; } render(); });
    return h('section', { class: 'set-section', 'data-sec': 'forza' }, h('h2', null, 'Forza Horizon 6'), box);
  };
})();
