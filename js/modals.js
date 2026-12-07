'use strict';
// Модальные окна: импорт (ссылка, Яндекс Музыка, текст), добавление по ссылке, сведения плейлиста, выбор источника, токен Яндекса.
(() => {
  const V = window.V;
  const { h, icon } = V;
  const ui = V.ui;
  const P = () => V.player;
  const M = (V.modals = {});
  const clean = (t) => V.store.clean(t);
  const KIND = { playlist: 'Плейлист', album: 'Альбом', track: 'Трек', likes: 'Лайки', artist: 'Исполнитель' };
  const SERVICES = [['Яндекс Музыка', '#ffcc00'], ['Spotify', '#1ed760'], ['SoundCloud', '#ff5500'], ['YouTube', '#ff3b3b'], ['Deezer', '#a238ff'], ['Зайцев.нет', '#3d8cf0'], ['Audius', '#cc0fe0'], ['Bandcamp', '#4fa3c7']];
  const YA_OAUTH = 'https://oauth.yandex.ru/authorize?response_type=token&client_id=23cabbbdc6cd418abb4b39c32c41195d';
  const plPlural = (n) => `${n.toLocaleString('ru-RU')} ${V.plural(n, ['плейлист', 'плейлиста', 'плейлистов'])}`;
  const totalDur = (tracks) => tracks.reduce((a, t) => a + (t.duration || 0), 0);
  const countLine = (tracks) => { const d = totalDur(tracks); return `${V.nTracks(tracks.length)}${d ? `, ${V.fmtTotal(d)}` : ''}`; };
  const errBox = (text, ...actions) => h('div', null,
    h('p', { class: 'err-text', role: 'alert' }, icon('error', 18), h('span', null, text)),
    actions.length ? h('div', { class: 'btn-row' }, actions) : null);
  const svcList = () => h('div', { class: 'svc-list' }, SERVICES.map(([n, c]) => h('span', { class: 'svc-pill', style: { '--b': c } }, h('i'), n)));
  const cancelBtn = (md, label = 'Отмена') => h('button', { class: 'btn btn-ghost', onclick: () => md.close() }, label);

  // Список треков для предпросмотра.
  function trackRows(tracks, max = 100) {
    const box = h('div', { class: 'plist' });
    tracks.slice(0, max).forEach((t, i) => box.append(h('div', { class: 'pr' },
      h('span', { class: 'n' }, i + 1), ui.trackThumb(t),
      h('div', { style: { minWidth: 0 } }, h('div', { class: 't ellipsis' }, t.title), h('div', { class: 's ellipsis' }, t.artist || 'Исполнитель не указан')),
      h('span', { class: 's' }, t.duration ? V.fmtTime(t.duration) : ''))));
    if (tracks.length > max) box.append(h('div', { class: 'hint', style: { padding: '4px 8px 8px', margin: 0 } }, `…и ещё ${V.nTracks(tracks.length - max)}`));
    return box;
  }
  function preview(r, max = 100) {
    return h('div', null,
      h('div', { class: 'preview' }, ui.thumb(r.cover || V.coverOf(r.tracks.find((t) => V.coverOf(t))), {}),
        h('div', { style: { minWidth: 0 } },
          h('div', { class: 's' }, `${KIND[r.kind] || 'Ссылка'} · ${r.serviceName || 'Интернет'}`),
          h('div', { class: 't ellipsis' }, r.title || r.tracks[0].title),
          h('div', { class: 's' }, countLine(r.tracks)))),
      trackRows(r.tracks, max));
  }

  // Поле ссылки с загрузкой и прогрессом.
  function linkLoader({ value = '', onResolved, onReset, errorActions } = {}) {
    const input = h('input', { class: 'input', type: 'text', value, spellcheck: 'false', autocomplete: 'off', placeholder: 'https://music.yandex.ru/users/…/playlists/…', 'aria-label': 'Ссылка на плейлист, альбом или трек' });
    const btn = h('button', { class: 'btn btn-white', onclick: () => load() }, 'Загрузить');
    const status = h('div', { 'aria-live': 'polite' });
    let token = 0;
    let busy = false;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); load(); } });
    input.addEventListener('input', () => { if (!busy && status.firstChild) status.replaceChildren(); });
    async function load() {
      const url = input.value.trim();
      if (!url) { input.focus(); return; }
      if (!V.isUrlLike(url)) { status.replaceChildren(errBox('Это не похоже на ссылку. Скопируйте адрес плейлиста, альбома или трека из браузера или приложения.')); return; }
      const my = ++token;
      busy = true;
      btn.disabled = true;
      onReset && onReset();
      const txt = h('span', null, 'Загружаем ссылку…');
      status.replaceChildren(h('div', { class: 'match-progress', style: { marginTop: '16px' } }, ui.spinner(), txt));
      const off = V.bus.on('native:import-progress', (p) => { if (my === token && p && p.total) txt.textContent = `Загружаем треки: ${p.done.toLocaleString('ru-RU')} из ${p.total.toLocaleString('ru-RU')}`; });
      try {
        const r = await V.api('resolveLink', { url });
        if (my !== token) return;
        if (!r || !r.tracks || !r.tracks.length) throw new Error('По этой ссылке не нашлось треков');
        status.replaceChildren();
        onResolved(r);
      } catch (e) {
        if (my === token) status.replaceChildren(errBox(e.message || String(e), ...((errorActions && errorActions(e)) || [])));
      } finally {
        off();
        if (my === token) { busy = false; btn.disabled = false; }
      }
    }
    return { el: h('div', null, h('div', { class: 'input-row' }, input, btn), status), input, load, cancel: () => { token++; } };
  }
  // Если в буфере обмена ссылка — подставляем её, а ссылку музыкального сервиса сразу загружаем.
  const MUSIC_URL = /(music\.yandex\.|spotify\.com|soundcloud\.com|on\.soundcloud|youtube\.com|youtu\.be|deezer\.(com|page\.link)|zaycev\.net|audius\.co|bandcamp\.com)/i;
  function prefill(input, load) {
    V.api('readClipboard').then((t) => {
      t = String(t || '').trim();
      if (!t || t.length > 2000 || input.value || !V.isUrlLike(t) || !input.isConnected) return;
      input.value = t;
      input.select();
      if (load && MUSIC_URL.test(t)) load();
    }).catch(() => {});
  }

  // Куда сохранить импортированные треки.
  function destPicker(r) {
    const pls = V.lib.playlists;
    const st = { mode: r.kind === 'likes' || r.tracks.length === 1 ? 'liked' : 'new', name: r.title || '', plId: pls[0] ? pls[0].id : null };
    const box = h('div');
    const nameInput = h('input', { class: 'input', value: st.name, maxlength: 100, placeholder: 'Название плейлиста', 'aria-label': 'Название плейлиста', oninput: (e) => { st.name = e.target.value; } });
    const sel = pls.length ? h('select', { class: 'input', 'aria-label': 'Плейлист', onchange: (e) => { st.plId = e.target.value; } }, pls.map((p) => h('option', { value: p.id }, p.name))) : null;
    function render() {
      V.clear(box);
      const chip = (id, label) => h('button', { class: `chip ${st.mode === id ? 'on' : ''}`, 'aria-pressed': st.mode === id ? 'true' : 'false', onclick: () => { st.mode = id; render(); if (id === 'new') nameInput.focus(); } }, label);
      box.append(h('div', { class: 'field', style: { marginTop: '20px', marginBottom: '4px' } }, h('div', { class: 'label' }, 'Куда добавить'),
        h('div', { class: 'seg', style: { marginBottom: '12px' } }, chip('new', 'Новый плейлист'), chip('liked', 'Любимые треки'), pls.length ? chip('pl', 'Существующий плейлист') : null),
        st.mode === 'new' ? nameInput : st.mode === 'pl' ? sel : h('p', { class: 'hint', style: { margin: 0 } }, 'Треки появятся в разделе «Любимые треки».')));
    }
    render();
    return { el: box, st };
  }
  function applyImport(r, st) {
    const tracks = r.tracks;
    if (st.mode === 'liked') {
      const n = V.store.like(tracks, true, { silent: true });
      V.toast(n ? `${V.nTracks(n)} — в «Любимых треках»` : 'Все эти треки уже в «Любимых»', { type: 'ok' });
      V.bgMatch.add(tracks);
      V.go('liked');
      return;
    }
    if (st.mode === 'pl' && st.plId && V.store.playlist(st.plId)) {
      V.store.addToPlaylist(st.plId, tracks);
      V.bgMatch.add(tracks);
      V.go('playlist', { id: st.plId });
      return;
    }
    const pl = V.store.createPlaylist({
      name: (st.name || '').trim() || r.title, description: r.description || '', cover: r.cover || null, tracks,
      source: r.url ? { service: r.service, url: r.url } : r.service ? { service: r.service } : null,
    });
    V.toast(`Плейлист «${pl.name}» сохранён: ${V.nTracks(pl.items.length)}`, { type: 'ok' });
    V.bgMatch.add(tracks);
    V.go('playlist', { id: pl.id });
  }

  // ================= Импорт =================
  M.import = ({ tab = 'link', url = '' } = {}) => {
    let cur = ['link', 'yandex', 'text'].includes(tab) ? tab : 'link';
    let cleanup = [];
    const md = ui.modal({ title: 'Перенос музыки в Justify', wide: true, onClose: () => cleanup.forEach((f) => f()) });
    const seg = h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Способ импорта' });
    const content = h('div');
    md.setBody(seg, content);
    const TABS = [['link', 'По ссылке', 'link'], ['yandex', 'Яндекс Музыка', 'cloud'], ['text', 'Текстом', 'list']];
    const go = (id) => { if (cur !== id) { cur = id; render(); } };
    function render() {
      cleanup.forEach((f) => f());
      cleanup = [];
      V.clear(seg);
      for (const [id, label, ic] of TABS) seg.append(h('button', { class: `chip ${cur === id ? 'on' : ''}`, role: 'tab', 'aria-selected': cur === id ? 'true' : 'false', onclick: () => go(id) }, icon(ic, 18), label));
      V.clear(content);
      md.setFoot();
      ({ link: linkTab, yandex: yandexTab, text: textTab })[cur](md, content, (f) => cleanup.push(f), { url, go });
      url = '';
      const f = content.querySelector('input:not([type=checkbox]), textarea');
      if (f) setTimeout(() => f.focus(), 40);
    }
    render();
    return md;
  };

  function linkTab(md, box, onCleanup, { url, go }) {
    let res = null;
    let dest = null;
    const resultBox = h('div');
    const intro = h('div', null,
      h('p', { class: 'hint', style: { marginTop: '12px' } }, 'Подойдёт ссылка на плейлист, альбом, трек или исполнителя:'), svcList(),
      h('p', { class: 'hint', style: { marginTop: '16px' } }, 'Музыку из ВКонтакте и Apple Music можно перенести текстом — скопируйте список треков на вкладку «Текстом».'));
    const importBtn = h('button', { class: 'btn btn-primary', disabled: true, onclick: () => { if (!res) return; const r = res; md.close(); applyImport(r, dest.st); } }, 'Импортировать');
    const loader = linkLoader({
      value: url,
      onReset: () => { res = null; V.clear(resultBox); importBtn.disabled = true; importBtn.textContent = 'Импортировать'; intro.style.display = ''; },
      errorActions: (e) => (/Текстом/.test(e.message) ? [h('button', { class: 'btn btn-outline', onclick: () => go('text') }, 'Импорт текстом')] : /войд|авториз|закрыт|приватн/i.test(e.message) ? [h('button', { class: 'btn btn-outline', onclick: () => go('yandex') }, 'Войти в Яндекс Музыку')] : []),
      onResolved: (r) => {
        res = r;
        intro.style.display = 'none';
        dest = destPicker(r);
        V.add(resultBox, [preview(r),
          r.tracks.some((t) => t.src === 'meta') ? h('p', { class: 'hint' }, `Justify сохранит список треков из ${r.serviceName}, а сами треки найдёт в бесплатных источниках: Зайцев.нет, SoundCloud, YouTube и Audius.`) : null,
          dest.el]);
        importBtn.disabled = false;
        importBtn.textContent = r.tracks.length > 1 ? `Импортировать ${V.nTracks(r.tracks.length)}` : 'Добавить трек';
      },
    });
    onCleanup(loader.cancel);
    box.append(h('div', { class: 'field', style: { marginBottom: 0 } }, h('label', null, 'Ссылка'), loader.el), intro, resultBox);
    md.setFoot(cancelBtn(md), importBtn);
    if (url) loader.load(); else prefill(loader.input, loader.load);
  }

  function yandexTab(md, box, onCleanup) {
    let alive = true;
    onCleanup(() => { alive = false; });
    const render = (st) => {
      if (!alive || md.closed) return;
      V.clear(box);
      md.setFoot();
      if (!st || !st.loggedIn) renderLogin(); else renderLibrary(st);
    };
    function renderLogin() {
      const loginBtn = h('button', { class: 'btn btn-white', onclick: async () => {
        loginBtn.disabled = true;
        try { const r = await V.api('yandexLogin'); V.toast(r.login ? `Готово! Вы вошли как ${r.login}` : 'Вход выполнен', { type: 'ok' }); if (r.warning) V.toast(`Не удалось проверить аккаунт: ${r.warning}`, { type: 'err' }); render(r); } catch (e) { if (!/отмен/i.test(e.message)) V.toast(e.message, { type: 'err' }); } finally { loginBtn.disabled = false; }
      } }, 'Войти через Яндекс');
      box.append(
        h('div', { class: 'orig' }, h('div', { class: 'ya-mark' }, 'Я'), h('div', { style: { minWidth: 0 } },
          h('div', { class: 'ya-title' }, 'Перенесите медиатеку из Яндекс Музыки'),
          h('div', { class: 'muted' }, 'Все ваши плейлисты и «Мне нравится» — в пару кликов.'))),
        h('ul', { class: 'steps' },
          h('li', null, 'Войдите в аккаунт Яндекса — откроется официальная страница входа, Justify не видит ваш пароль.'),
          h('li', null, 'Отметьте плейлисты, которые хотите перенести.'),
          h('li', null, 'Justify сохранит списки треков и найдёт каждый трек в бесплатных источниках.')),
        h('div', { class: 'btn-row' }, loginBtn, h('button', { class: 'btn btn-outline', onclick: () => M.yandexToken((r) => render(r)) }, 'Войти по токену')),
        h('p', { class: 'hint', style: { marginTop: '16px' } }, 'Публичный плейлист можно перенести и без входа — вставьте ссылку на вкладке «По ссылке».'));
    }
    async function renderLibrary(st) {
      const head = h('div', { class: 'orig' }, h('div', { class: 'ya-mark' }, 'Я'),
        h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { class: 'ya-title ellipsis' }, st.login ? `Аккаунт ${st.login}` : 'Вы вошли в Яндекс'), h('div', { class: 'muted' }, 'Выберите, что перенести в Justify')),
        h('button', { class: 'btn btn-ghost', onclick: async () => render(await V.api('yandexLogout')) }, 'Выйти'));
      const listBox = h('div', null, h('div', { class: 'center-load', style: { padding: '40px' } }, ui.spinner('lg')));
      box.append(head, listBox);
      let lib;
      try { lib = await V.api('yandexLibrary'); } catch (e) {
        if (!alive || !listBox.isConnected) return;
        V.clear(listBox);
        listBox.append(errBox(e.message, h('button', { class: 'btn btn-white', onclick: () => render(st) }, 'Повторить'), h('button', { class: 'btn btn-outline', onclick: () => M.yandexToken((r) => render(r)) }, 'Ввести другой токен')));
        return;
      }
      if (!alive || !listBox.isConnected) return;
      V.clear(listBox);
      const acc = lib.account || {};
      const owner = (uid) => (String(uid) === String(acc.uid) && acc.login && /^[\w.-]+$/.test(acc.login) ? acc.login : uid);
      const exists = (url) => V.lib.playlists.find((p) => p.source && p.source.url === url) || null;
      const items = [];
      if (lib.likedCount) items.push({ liked: true, title: 'Мне нравится', count: lib.likedCount, url: `https://music.yandex.ru/users/${owner(acc.uid)}/playlists/3` });
      for (const p of lib.playlists || []) items.push({ uid: p.uid, kind: p.kind, title: p.title, count: p.count, cover: p.cover, url: `https://music.yandex.ru/users/${owner(p.uid)}/playlists/${p.kind}` });
      for (const it of items) { it.ex = exists(it.url); it.on = !it.ex; }
      if (!items.length) {
        listBox.append(ui.empty({ ic: 'playlistAdd', title: 'В аккаунте пока нет плейлистов', text: 'Здесь появятся ваши плейлисты и «Мне нравится» из Яндекс Музыки.' }));
        md.setFoot(cancelBtn(md, 'Закрыть'));
        return;
      }
      let likedToFav = true;
      let busy = false;
      const runBtn = h('button', { class: 'btn btn-primary', onclick: () => run() });
      const countEl = h('span', { class: 'left' });
      const allBtn = h('button', { class: 'btn btn-ghost', style: { marginLeft: 'auto' }, onclick: () => { const on = !items.every((x) => x.on); items.forEach((x) => { x.on = on; }); renderList(); } });
      const list = h('div', { class: 'ya-list', role: 'list' });
      const progressBox = h('div', { 'aria-live': 'polite' });
      const favOpt = items[0].liked ? h('label', { class: 'check', style: { marginTop: '12px' } },
        h('input', { type: 'checkbox', checked: true, onchange: (e) => { likedToFav = e.target.checked; } }),
        h('span', null, '«Мне нравится» добавить в «Любимые треки» Justify')) : null;
      function update() {
        const n = items.filter((x) => x.on).length;
        const tracks = items.filter((x) => x.on).reduce((a, x) => a + (x.count || 0), 0);
        countEl.textContent = n ? `Выбрано: ${plPlural(n)}, ${V.nTracks(tracks)}` : 'Ничего не выбрано';
        runBtn.textContent = n ? `Перенести (${n})` : 'Перенести';
        runBtn.disabled = !n || busy;
        allBtn.textContent = items.every((x) => x.on) ? 'Снять выбор' : 'Выбрать все';
        allBtn.disabled = busy;
      }
      function renderList() {
        V.clear(list);
        for (const it of items) {
          const cb = h('input', { type: 'checkbox', checked: it.on, disabled: busy, 'aria-label': it.title, onchange: (e) => { it.on = e.target.checked; update(); } });
          list.append(h('label', { class: 'ya-item', role: 'listitem' }, cb,
            it.liked ? ui.specialThumb('liked', 48) : ui.thumb(it.cover, { ic: 'note' }),
            h('div', { style: { minWidth: 0 } }, h('div', { class: 't ellipsis' }, it.title), h('div', { class: 's ellipsis' }, it.ex ? `Уже в медиатеке — добавятся только новые треки` : it.liked ? 'Ваши лайки' : 'Плейлист')),
            h('span', { class: 's' }, V.nTracks(it.count || 0))));
        }
        update();
      }
      renderList();
      listBox.append(h('div', { class: 'ya-bar' }, h('span', { class: 'label', style: { margin: 0 } }, `Найдено: ${plPlural(items.length)}`), allBtn), list, favOpt, progressBox);
      md.setFoot(countEl, cancelBtn(md), runBtn);

      async function run() {
        const chosen = items.filter((x) => x.on);
        if (!chosen.length || busy) return;
        busy = true;
        renderList();
        if (favOpt) favOpt.querySelector('input').disabled = true;
        const bar = h('div');
        const ptxt = h('div', { class: 'hint' });
        progressBox.replaceChildren(ptxt, h('div', { class: 'progress-line' }, bar));
        let curItem = null;
        const setP = (i, frac = 0) => bar.style.setProperty('--p', `${Math.round(((i + frac) / chosen.length) * 100)}%`);
        const off = V.bus.on('native:import-progress', (p) => {
          if (!curItem || !p || !p.total) return;
          ptxt.textContent = `«${curItem.title}»: загружаем треки ${p.done.toLocaleString('ru-RU')} из ${p.total.toLocaleString('ru-RU')}`;
          setP(chosen.indexOf(curItem), p.done / p.total);
        });
        const all = [];
        const errors = [];
        let made = 0;
        let added = 0;
        let firstRoute = null;
        for (let i = 0; i < chosen.length; i++) {
          curItem = chosen[i];
          ptxt.textContent = `«${curItem.title}» — ${i + 1} из ${chosen.length}…`;
          setP(i);
          try {
            const r = await V.api('yandexImport', curItem.liked ? { liked: true } : { uid: curItem.uid, kind: curItem.kind });
            const tracks = r.tracks || [];
            all.push(...tracks);
            if (curItem.liked && likedToFav) {
              added += V.store.like(tracks, true, { silent: true });
              firstRoute = firstRoute || ['liked'];
            } else {
              const ex = exists(curItem.url);
              if (ex) { added += V.store.addToPlaylist(ex.id, tracks, { silent: true }).added; firstRoute = firstRoute || ['playlist', { id: ex.id }]; } else {
                const pl = V.store.createPlaylist({ name: curItem.liked ? 'Мне нравится (Яндекс Музыка)' : r.title || curItem.title, description: r.description || '', cover: curItem.liked ? null : r.cover || curItem.cover || null, tracks, source: { service: 'yandex', url: curItem.url } });
                made++;
                added += pl.items.length;
                firstRoute = firstRoute || ['playlist', { id: pl.id }];
              }
            }
          } catch (e) { errors.push(`«${curItem.title}»: ${e.message}`); }
        }
        off();
        setP(chosen.length);
        V.bgMatch.add(all);
        busy = false;
        if (errors.length && errors.length === chosen.length) {
          progressBox.replaceChildren(errBox(errors[0]));
          renderList();
          return;
        }
        md.close();
        V.toast(`Готово: ${made ? `${plPlural(made)}, ` : ''}${V.nTracks(added)} перенесено из Яндекс Музыки`, { type: 'ok', ms: 5000 });
        if (errors.length) V.toast(`Не удалось перенести ${errors.length > 1 ? `${errors.length} плейлиста` : errors[0]}`, { type: 'err' });
        if (firstRoute) V.go(...firstRoute);
      }
    }
    render(null);
    box.append(h('div', { class: 'center-load', style: { padding: '40px' } }, ui.spinner('lg')));
    V.api('yandexStatus').then(render).catch(() => render(null));
  }

  function fromM3u(text) {
    if (!/#EXTINF/i.test(text)) return text;
    const out = [];
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^#EXTINF:\s*(-?\d+)[^,]*,(.*)$/i);
      if (m && m[2].trim()) out.push(`${m[2].trim()}${+m[1] > 0 ? ` ${V.fmtTime(+m[1])}` : ''}`);
    }
    return out.join('\n');
  }
  function textTab(md, box) {
    const ta = h('textarea', { class: 'input', spellcheck: 'false', 'aria-label': 'Список треков', placeholder: 'Каждый трек — с новой строки, например:\nКино — Группа крови\nМонеточка - Каждый раз\nThe Weeknd – Blinding Lights 3:20' });
    const name = h('input', { class: 'input', maxlength: 100, value: 'Мой список треков', 'aria-label': 'Название плейлиста' });
    let nameTouched = false;
    name.addEventListener('input', () => { nameTouched = true; });
    const prev = h('div', { 'aria-live': 'polite' });
    let parsed = [];
    const createBtn = h('button', { class: 'btn btn-primary', disabled: true, onclick: () => {
      if (!parsed.length) return;
      const tracks = parsed;
      const pl = V.store.createPlaylist({ name: name.value.trim() || 'Мой список треков', tracks, source: { service: 'text' } });
      V.bgMatch.add(tracks);
      md.close();
      V.toast(`Плейлист «${pl.name}» создан: ${V.nTracks(pl.items.length)}`, { type: 'ok' });
      V.go('playlist', { id: pl.id });
    } }, 'Создать плейлист');
    function update() {
      V.clear(prev);
      if (parsed.length) prev.append(h('div', { class: 'label', style: { marginTop: '4px' } }, `Распознано: ${V.nTracks(parsed.length)}`), trackRows(parsed, 60));
      else if (ta.value.trim()) prev.append(h('p', { class: 'hint' }, 'Пока не удалось распознать ни одного трека.'));
      createBtn.disabled = !parsed.length;
      createBtn.textContent = parsed.length ? `Создать плейлист (${parsed.length})` : 'Создать плейлист';
    }
    let seq = 0;
    const parse = V.debounce(async () => {
      const text = fromM3u(ta.value);
      const my = ++seq;
      if (!text.trim()) { parsed = []; update(); return; }
      let r = [];
      try { r = await V.api('parseText', { text }); } catch {}
      if (my !== seq) return;
      parsed = r || [];
      update();
    }, 250);
    ta.addEventListener('input', () => parse());
    const fileIn = h('input', { type: 'file', accept: '.txt,.csv,.tsv,.m3u,.m3u8,text/plain', style: { display: 'none' }, onchange: async () => {
      const f = fileIn.files[0];
      if (!f) return;
      try { ta.value = fromM3u(await f.text()); } catch (e) { V.toast(`Не удалось прочитать файл: ${e.message}`, { type: 'err' }); return; }
      if (!nameTouched) name.value = f.name.replace(/\.[^.]+$/, '').slice(0, 100);
      fileIn.value = '';
      parse.flush();
    } });
    box.append(
      h('div', { class: 'field' }, h('label', null, 'Список треков'), ta,
        h('p', { class: 'hint' }, 'Формат «Исполнитель — Название», можно с номерами и длительностью. Подойдёт текст из ВКонтакте, Apple Music, таблицы (CSV) или плейлиста M3U.')),
      h('div', { class: 'field' }, h('label', null, 'Название плейлиста'), name),
      prev, fileIn);
    md.setFoot(h('button', { class: 'btn btn-outline', style: { marginRight: 'auto' }, onclick: () => fileIn.click() }, icon('upload', 18), 'Загрузить файл'), cancelBtn(md), createBtn);
  }

  // ================= Добавить по ссылке в плейлист =================
  M.addLink = ({ playlistId } = {}) => {
    const pl = V.store.playlist(playlistId);
    if (!pl) return;
    let res = null;
    const resultBox = h('div');
    const addBtn = h('button', { class: 'btn btn-primary', disabled: true, onclick: () => {
      if (!res) return;
      V.store.addToPlaylist(pl.id, res.tracks);
      V.bgMatch.add(res.tracks);
      md.close();
    } }, 'Добавить');
    const loader = linkLoader({
      onReset: () => { res = null; V.clear(resultBox); addBtn.disabled = true; addBtn.textContent = 'Добавить'; },
      onResolved: (r) => { res = r; resultBox.append(preview(r, 50)); addBtn.disabled = false; addBtn.textContent = r.tracks.length > 1 ? `Добавить ${V.nTracks(r.tracks.length)}` : 'Добавить трек'; },
    });
    const md = ui.modal({
      title: 'Добавить по ссылке', onClose: () => loader.cancel(),
      body: [h('p', { class: 'muted', style: { marginTop: 0 } }, `В плейлист «${pl.name}». Подойдёт ссылка на трек, альбом или плейлист из Яндекс Музыки, Spotify, SoundCloud, YouTube, Deezer, Зайцев.нет или прямая ссылка на аудиофайл.`), loader.el, resultBox],
      foot: [h('button', { class: 'btn btn-ghost', onclick: () => md.close() }, 'Отмена'), addBtn],
    });
    prefill(loader.input, loader.load);
  };

  // ================= Сведения о плейлисте =================
  M.editPlaylist = (plArg) => {
    const pl = V.store.playlist(plArg.id) || plArg;
    let cover = pl.cover || null;
    const coverBox = h('div', { class: 'ed-cover', role: 'button', tabindex: 0, 'aria-label': 'Выбрать обложку' });
    function renderCover() {
      V.clear(coverBox);
      coverBox.append(cover ? ui.thumb(cover, { size: 180 }) : ui.playlistCover({ ...pl, cover: null }, 180), h('div', { class: 'ov' }, icon('edit', 40), h('span', null, cover ? 'Изменить фото' : 'Выбрать фото')));
    }
    const pick = async () => { try { const u = await V.api('pickImage'); if (u) { cover = u; renderCover(); } } catch (e) { V.toast(e.message, { type: 'err' }); } };
    coverBox.addEventListener('click', (e) => {
      if (cover) ui.menu([{ label: 'Сменить фото', icon: 'image', onClick: pick }, { label: 'Удалить фото', icon: 'trash', onClick: () => { cover = null; renderCover(); } }], { x: e.clientX, y: e.clientY });
      else pick();
    });
    coverBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    renderCover();
    const name = h('input', { class: 'input', value: pl.name, maxlength: 100, placeholder: 'Добавьте название', 'aria-label': 'Название' });
    const desc = h('textarea', { class: 'input', maxlength: 300, placeholder: 'Добавьте описание (необязательно)', 'aria-label': 'Описание' });
    desc.value = pl.description || '';
    const err = h('div');
    const save = () => {
      const n = name.value.trim();
      if (!n) { err.replaceChildren(errBox('Введите название плейлиста.')); name.focus(); return; }
      V.store.updatePlaylist(pl.id, { name: n, description: desc.value.trim(), cover });
      md.close();
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    const md = ui.modal({
      title: 'Изменение сведений',
      body: [h('div', { class: 'ed-grid' }, coverBox, h('div', { class: 'ed-fields' }, name, desc)), err,
        h('p', { class: 'hint', style: { marginBottom: 0 } }, 'Обложка и описание хранятся только на вашем компьютере.')],
      foot: [h('button', { class: 'btn btn-ghost', onclick: () => md.close() }, 'Отмена'), h('button', { class: 'btn btn-white', onclick: save }, 'Сохранить')],
    });
    setTimeout(() => { name.focus(); name.select(); }, 40);
  };

  // ================= Выбор источника =================
  M.chooseSource = (track) => {
    const lt = V.lib.tracks[track.id] || track;
    const isMeta = lt.src === 'meta';
    const inLib = !!V.lib.tracks[track.id];
    const curMatch = () => (isMeta ? V.store.matchOf(lt) : lt);
    let token = 0;
    const input = h('input', { class: 'input', spellcheck: 'false', placeholder: 'Исполнитель и название', 'aria-label': 'Поисковый запрос' });
    const btn = h('button', { class: 'btn btn-white', onclick: () => run(input.value.trim()) }, 'Найти');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(input.value.trim()); } });
    const results = h('div', { 'aria-live': 'polite' });
    const origin = V.srcInfo(lt);
    const m0 = curMatch();
    const orig = h('div', { class: 'orig' }, ui.trackThumb(lt),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { class: 'ya-title ellipsis' }, lt.title),
        h('div', { class: 'muted ellipsis' }, [lt.artist, lt.album].filter(Boolean).join(' · ') || 'Исполнитель не указан'),
        h('div', { class: 'muted ellipsis', style: { marginTop: '2px' } }, isMeta
          ? `Из ${origin.name}${lt.duration ? ` · ${V.fmtTime(lt.duration)}` : ''}${m0 ? ` · сейчас играет с ${V.srcInfo(m0).name}` : ''}`
          : `Сейчас: ${origin.name}${lt.duration ? ` · ${V.fmtTime(lt.duration)}` : ''}`)));
    const md = ui.modal({
      title: isMeta ? 'Выбор источника' : 'Другие источники', wide: true, onClose: () => { token++; },
      body: [orig, h('div', { class: 'field', style: { margin: '16px 0 0' } }, h('div', { class: 'input-row' }, input, btn)), results],
      foot: [isMeta ? h('button', { class: 'btn btn-outline', style: { marginRight: 'auto' }, onclick: () => auto() }, icon('refresh', 18), 'Подобрать автоматически') : null,
        h('button', { class: 'btn btn-ghost', onclick: () => md.close() }, 'Закрыть')],
    });
    async function run(query) {
      const my = ++token;
      btn.disabled = true;
      results.replaceChildren(h('div', { class: 'center-load', style: { padding: '40px' } }, ui.spinner('lg')));
      try {
        const r = await V.api('candidates', { track: clean(lt), sources: V.store.sources(), query: query || undefined });
        if (my !== token) return;
        if (!input.value) input.value = r.query || '';
        renderResults(r);
      } catch (e) { if (my === token) results.replaceChildren(errBox(e.message)); } finally { if (my === token) btn.disabled = false; }
    }
    function renderResults(r) {
      V.clear(results);
      const cur = curMatch();
      if (!r.sources.length) { results.append(errBox('Все источники выключены — включите их в настройках.')); return; }
      let any = false;
      for (const s of r.sources) {
        const info = V.SOURCES[s.source] || { name: s.source, color: '#888' };
        const sec = h('div', { class: 'cand-src' }, h('h4', null, h('i', { style: { '--b': info.color } }), info.name));
        if (s.error) sec.append(h('div', { class: 'hint', style: { margin: '0 8px' } }, `Источник не ответил: ${s.error}`));
        else if (!s.items.length) sec.append(h('div', { class: 'hint', style: { margin: '0 8px' } }, 'Ничего не найдено'));
        for (const c of s.items) { any = true; sec.append(candRow(c, cur)); }
        results.append(sec);
      }
      if (!any) results.prepend(h('p', { class: 'hint' }, 'Ничего не нашлось. Попробуйте изменить запрос — например, убрать лишние слова из названия.'));
    }
    function candRow(c, cur) {
      const t = c.track;
      const isCur = !!(cur && cur.id === t.id);
      const sc = Math.max(0, Math.min(100, Math.round(c.score || 0)));
      const cls = sc >= 72 ? 'good' : sc >= 55 ? 'mid' : '';
      const label = isMeta ? 'Выбрать' : inLib ? 'Заменить' : 'Слушать';
      return h('div', { class: `cand ${isCur ? 'cur' : ''}`, ondblclick: () => choose(c) },
        ui.trackThumb(t),
        h('div', { style: { minWidth: 0 } }, h('div', { class: 't ellipsis' }, t.title), h('div', { class: 's ellipsis' }, [t.artist, t.album].filter(Boolean).join(' · ') || '—')),
        h('span', { class: `score ${cls}`, 'data-tip': 'Совпадение с оригиналом по названию, исполнителю и длительности' }, `${sc}%`),
        h('span', { class: 'd' }, t.duration ? V.fmtTime(t.duration) : '—'),
        h('div', { class: 'cand-acts' },
          h('button', { class: 'icon-btn', 'aria-label': `Прослушать «${t.title}»`, 'data-tip': 'Прослушать', onclick: (e) => { e.stopPropagation(); P().fromManual = true; P().load(t); } }, icon('play', 20)),
          t.link ? h('button', { class: 'icon-btn', 'aria-label': `Открыть на сайте ${V.srcInfo(t).name}`, 'data-tip': 'Открыть на сайте', onclick: (e) => { e.stopPropagation(); V.api('openExternal', { url: t.link }); } }, icon('external', 18)) : null,
          isCur ? h('span', { class: 'cand-cur' }, icon('check', 18), 'Выбран')
            : h('button', { class: 'btn btn-outline btn-sm', onclick: (e) => { e.stopPropagation(); choose(c); } }, label)));
    }
    function reloadIfCurrent(t) {
      if (P().current && P().current.id === lt.id) { P().load(isMeta ? P().current : t, { startAt: 0 }); return true; }
      return false;
    }
    function choose(c) {
      const t = c.track;
      if (isMeta) {
        V.store.setMatch(lt.id, t, c.score);
        if (!reloadIfCurrent(t)) V.toast(`Источник выбран: ${V.srcInfo(t).name}`, { type: 'ok' });
      } else if (inLib) {
        const n = V.store.replaceTrack(lt.id, t);
        const swap = (x) => (x && x.id === lt.id ? t : x);
        P().queue = P().queue.map(swap);
        P().manual = P().manual.map(swap);
        if (!reloadIfCurrent(t)) V.toast(`Трек заменён${n > 1 ? ` (${n} ${V.plural(n, ['место', 'места', 'мест'])} в медиатеке)` : ''}`, { type: 'ok' });
      } else {
        P().fromManual = true;
        P().load(t);
      }
      md.close();
    }
    async function auto() {
      const my = ++token;
      results.replaceChildren(h('div', { class: 'center-load', style: { padding: '40px' } }, ui.spinner('lg')));
      try {
        const r = await V.api('match', { track: clean(lt), sources: V.store.sources() });
        if (my !== token) return;
        if (!r) { results.replaceChildren(errBox('Автоматически подобрать не получилось — выберите вариант вручную.')); setTimeout(() => { if (my === token) run(input.value.trim()); }, 1500); return; }
        V.store.setMatch(lt.id, r.track, r.score);
        if (!reloadIfCurrent(r.track)) V.toast(`Источник выбран: ${V.srcInfo(r.track).name}`, { type: 'ok' });
        md.close();
      } catch (e) { if (my === token) results.replaceChildren(errBox(e.message)); }
    }
    run();
  };

  // ================= Токен Яндекса =================
  M.yandexToken = (cb) => {
    const input = h('input', { class: 'input', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'Токен или адрес страницы с access_token', 'aria-label': 'Токен Яндекса' });
    const err = h('div');
    const saveBtn = h('button', { class: 'btn btn-white', onclick: () => save() }, 'Войти');
    async function save() {
      const v = input.value.trim();
      if (!v) { input.focus(); return; }
      saveBtn.disabled = true;
      err.replaceChildren();
      try {
        const r = await V.api('yandexSetToken', { token: v });
        md.close();
        V.toast(r.login ? `Готово! Вы вошли как ${r.login}` : 'Токен сохранён', { type: 'ok' });
        if (r.warning) V.toast(`Не удалось проверить токен: ${r.warning}`, { type: 'err' });
        cb && cb(r);
      } catch (e) { err.replaceChildren(errBox(e.message)); saveBtn.disabled = false; }
    }
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    const md = ui.modal({
      title: 'Вход по токену',
      body: [
        h('p', { class: 'muted', style: { marginTop: 0 } }, 'Если окно входа не открывается, токен можно получить в обычном браузере:'),
        h('ol', { class: 'steps' },
          h('li', null, 'Откройте ', h('button', { class: 'inline-link', onclick: () => V.api('openExternal', { url: YA_OAUTH }) }, 'страницу авторизации Яндекса'), ' и войдите в аккаунт.'),
          h('li', null, 'Браузер перейдёт на страницу Яндекс Музыки — скопируйте её адрес целиком.'),
          h('li', null, 'Вставьте адрес (или только значение access_token) в поле ниже.')),
        h('div', { class: 'field', style: { marginBottom: 0 } }, input), err,
        h('p', { class: 'hint' }, 'Токен хранится в зашифрованном виде только на этом компьютере.')],
      foot: [h('button', { class: 'btn btn-ghost', onclick: () => md.close() }, 'Отмена'), saveBtn],
    });
  };
})();
