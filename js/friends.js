'use strict';
// Друзья — те же, что в игре «Тише» (общий аккаунт): кто что слушает в Justify, кто в игре или в сети,
// заявки в друзья и поиск по нику. Правая панель, кнопка в плеере. Данные — функции игры (hush_social,
// hush_friend_action, hush_search) и justify_friends_listening; база игры при этом не меняется.
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const F = (V.friends = {});
  const P = () => V.player;

  let data = { friends: [], requests: [], listening: new Map(), at: 0, error: '' };
  let loading = null;
  const me = () => (V.account && V.account.state()) || {};
  F.data = () => data;

  F.refresh = async (force = false) => {
    if (!me().loggedIn) { data = { friends: [], requests: [], listening: new Map(), at: 0, error: '' }; V.bus.emit('friends'); return data; }
    if (loading) return loading;
    if (!force && Date.now() - data.at < 10e3) return data;
    loading = (async () => {
      try {
        const [soc, lis] = await Promise.all([V.api('friendsSocial'), V.api('friendsListening').catch(() => [])]);
        data = {
          friends: (soc && soc.friends) || [],
          requests: (soc && soc.requests) || [],
          listening: new Map((lis || []).map((x) => [x.user_id, x])),
          at: Date.now(),
          error: '',
        };
      } catch (e) {
        data = { ...data, error: e.message, at: Date.now() };
      } finally { loading = null; }
      V.bus.emit('friends');
      return data;
    })();
    return loading;
  };
  const incoming = () => data.requests.filter((r) => r.recipient_id === (me().user && me().user.id));

  // ---------- статус ----------
  const GAME = { playing: { text: 'В игре «Тише»', tone: 'game' }, lobby: { text: 'В лобби «Тише»', tone: 'game' }, online: { text: 'В сети', tone: 'on' } };
  function statusOf(f) {
    const l = data.listening.get(f.id);
    if (l) return { tone: l.state === 'playing' ? 'music' : 'on', rank: l.state === 'playing' ? 0 : 3, l, text: `${l.state === 'paused' ? 'На паузе: ' : ''}${l.title}${l.artist ? ` — ${l.artist}` : ''}` };
    const g = GAME[f.state];
    if (g) return { tone: g.tone, rank: f.state === 'playing' ? 1 : f.state === 'lobby' ? 2 : 4, text: g.text };
    return { tone: 'off', rank: 9, text: 'Не в сети' };
  }
  const initials = (f) => String(f.display_name || f.handle || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const avatar = (f, st) => h('div', { class: 'fr-ava', style: { '--c': V.hashColor(f.handle || f.id) } }, initials(f), h('i', { class: `fr-dot ${st.tone}` }));

  async function act(action, args, okText) {
    try {
      const soc = await V.api('friendsAction', { action, ...args });
      if (soc) { data.friends = soc.friends || data.friends; data.requests = soc.requests || data.requests; }
      if (okText) V.toast(okText, { type: 'ok' });
    } catch (e) { V.toast(e.message, { type: 'err' }); }
    V.bus.emit('friends');
    F.refresh(true);
  }
  // Включить у себя то, что слушает друг: по ссылке, если она есть, иначе — поиском.
  async function listenToo(l) {
    const q = `${l.artist || ''} ${l.title || ''}`.trim();
    if (V.voice && V.voice.playQuery) return V.voice.playQuery(q);
    V.go('search', { q });
  }

  // ---------- панель ----------
  F.panel = (rp, closeBtn) => {
    const addBtn = h('button', { class: 'icon-btn', 'aria-label': 'Добавить друга', 'data-tip': 'Добавить друга по нику' }, icon('plus', 20));
    rp.append(h('div', { class: 'rp-head' }, h('div', { class: 't' }, 'Друзья'), me().loggedIn ? addBtn : null, closeBtn()));
    const sc = h('div', { class: 'rp-scroll fr' });
    rp.append(sc);
    if (!me().loggedIn) {
      sc.append(h('div', { class: 'rp-empty' }, h('h3', null, 'Друзья из «Тише»'),
        h('p', null, 'Войдите тем же аккаунтом, что в игре «Тише»: здесь появятся друзья — кто что слушает, кто в игре, а они увидят ваш трек.'),
        h('button', { class: 'btn btn-white', onclick: () => V.go('settings', { section: 'account' }) }, 'Войти')));
      return;
    }
    const searchBox = h('div', { class: 'fr-add', hidden: true });
    addBtn.addEventListener('click', () => { searchBox.hidden = !searchBox.hidden; if (!searchBox.hidden) searchBox.querySelector('input').focus(); });
    const sIn = h('input', { class: 'input', type: 'text', spellcheck: 'false', placeholder: 'Ник игрока, от 3 символов', 'aria-label': 'Ник игрока' });
    const sRes = h('div', { class: 'fr-results' });
    const doSearch = V.debounce(async () => {
      const q = sIn.value.trim();
      V.clear(sRes);
      if (q.replace(/^@/, '').length < 3) return;
      let list = [];
      try { list = await V.api('friendsSearch', { q }); } catch (e) { sRes.append(h('div', { class: 'd' }, e.message)); return; }
      if (!list.length) { sRes.append(h('div', { class: 'd' }, 'Никого не нашли')); return; }
      const friendIds = new Set(data.friends.map((f) => f.id));
      const sent = new Set(data.requests.map((r) => (r.sender_id === me().user.id ? r.recipient_id : r.sender_id)));
      for (const p of list) {
        sRes.append(h('div', { class: 'fr-row' }, avatar(p, { tone: 'off' }),
          h('div', { class: 'fr-meta' }, h('div', { class: 'fr-n ellipsis' }, p.display_name || p.handle), h('div', { class: 'fr-s ellipsis' }, `@${p.handle}`)),
          friendIds.has(p.id) ? h('span', { class: 'fr-tag' }, 'В друзьях')
            : sent.has(p.id) ? h('span', { class: 'fr-tag' }, 'Заявка есть')
              : h('button', { class: 'btn btn-white btn-sm', onclick: (e) => { e.currentTarget.disabled = true; act('request', { target: p.id }, `Заявка отправлена: @${p.handle}`); } }, 'Добавить')));
      }
    }, 350);
    sIn.addEventListener('input', doSearch);
    searchBox.append(sIn, sRes);
    const body = h('div');
    sc.append(searchBox, body);

    const render = () => {
      V.clear(body);
      // Как вас видят друзья.
      const t = P().current;
      const share = !V.settings.account || V.settings.account.share !== false;
      const meName = (me().profile && me().profile.display_name) || 'Вы';
      const myTone = !share ? 'off' : t && P().isPlaying() ? 'music' : 'on';
      body.append(h('div', { class: 'fr-me' }, avatar({ display_name: meName, handle: me().profile && me().profile.handle }, { tone: myTone }),
        h('div', { class: 'fr-meta' }, h('div', { class: 'fr-n ellipsis' }, `${meName} (вы)`),
          h('div', { class: 'fr-s ellipsis' }, !share ? 'Друзья не видят, что вы слушаете' : t ? `${P().isPlaying() ? '🎧 ' : 'На паузе: '}${t.title}${t.artist ? ` — ${t.artist}` : ''}` : 'Сейчас ничего не играет')),
        h('button', { class: 'icon-btn', 'aria-label': 'Настройки статуса', 'data-tip': 'Что видят друзья', onclick: () => V.go('settings', { section: 'account' }) }, icon('settings', 18))));
      if (V.quiz) body.append(V.quiz.banner());
      if (data.error) body.append(h('div', { class: 'src-error' }, icon('warn', 20), h('span', null, data.error)));
      // Заявки.
      const inc = incoming();
      const out = data.requests.filter((r) => r.sender_id === me().user.id);
      if (inc.length || out.length) {
        body.append(h('div', { class: 'fr-h' }, 'Заявки'));
        for (const r of inc) {
          body.append(h('div', { class: 'fr-row' }, avatar(r, { tone: 'off' }),
            h('div', { class: 'fr-meta' }, h('div', { class: 'fr-n ellipsis' }, r.display_name || r.handle), h('div', { class: 'fr-s ellipsis' }, `@${r.handle} · заявка вам`)),
            h('div', { class: 'fr-acts' },
              h('button', { class: 'btn btn-white btn-sm', onclick: () => act('accept', { request: r.id }, `Теперь вы друзья с @${r.handle}`) }, 'Принять'),
              h('button', { class: 'icon-btn', 'aria-label': 'Отклонить', 'data-tip': 'Отклонить', onclick: () => act('decline', { request: r.id }) }, icon('close', 18)))));
        }
        for (const r of out) {
          body.append(h('div', { class: 'fr-row' }, avatar(r, { tone: 'off' }),
            h('div', { class: 'fr-meta' }, h('div', { class: 'fr-n ellipsis' }, r.display_name || r.handle), h('div', { class: 'fr-s ellipsis' }, `@${r.handle} · ваша заявка`)),
            h('button', { class: 'btn btn-ghost btn-sm', onclick: () => act('cancel', { request: r.id }) }, 'Отменить')));
        }
      }
      // Друзья.
      const list = data.friends.map((f) => ({ f, st: statusOf(f) })).sort((a, b) => a.st.rank - b.st.rank || String(a.f.display_name || a.f.handle).localeCompare(String(b.f.display_name || b.f.handle), 'ru'));
      const online = list.filter((x) => x.st.tone !== 'off').length;
      body.append(h('div', { class: 'fr-h' }, data.friends.length ? `Друзья · ${online} из ${data.friends.length} в сети` : 'Друзья'));
      if (!data.friends.length) {
        body.append(h('div', { class: 'rp-empty' }, h('p', null, data.at ? 'Пока никого. Нажмите «+» вверху и найдите друга по нику из «Тише».' : 'Загружаем…')));
      }
      for (const { f, st } of list) {
        const menu = (e) => {
          e.preventDefault();
          e.stopPropagation();
          ui.menuAt(e.currentTarget.closest('.fr-row') || e.currentTarget, [
            { label: `@${f.handle}`, header: true },
            st.l && { label: 'Слушать то же', icon: 'play', onClick: () => listenToo(st.l) },
            st.l && st.l.link && { label: 'Открыть трек', icon: 'external', onClick: () => V.api('openExternal', { url: st.l.link }) },
            { sep: true },
            { label: 'Удалить из друзей', icon: 'trash', onClick: async () => { if (await ui.confirm({ title: `Удалить @${f.handle} из друзей?`, text: 'Вы перестанете видеть друг друга и в Justify, и в «Тише».', ok: 'Удалить' })) act('remove', { target: f.id }, 'Удалено из друзей'); } },
          ].filter(Boolean));
        };
        const row = h('div', { class: `fr-row ${st.l ? 'listening' : ''}`, oncontextmenu: menu, onclick: st.l ? () => listenToo(st.l) : null, 'data-tip': st.l ? 'Включить у себя' : null },
          avatar(f, st),
          h('div', { class: 'fr-meta' }, h('div', { class: 'fr-n ellipsis' }, f.display_name || f.handle),
            h('div', { class: `fr-s ellipsis ${st.tone}` }, st.l && st.l.state === 'playing' ? h('span', { class: 'fr-eq' }, h('i'), h('i'), h('i')) : null, st.text)),
          st.l && st.l.cover ? h('img', { class: 'fr-cover', src: st.l.cover, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.currentTarget.remove() }) : null,
          h('button', { class: 'icon-btn fr-more', 'aria-label': 'Ещё', onclick: menu }, icon('more', 18)));
        body.append(row);
      }
    };
    render();
    F.refresh();
    const offs = [V.bus.on('friends', () => { if (!sc.isConnected) { offs.forEach((o) => o && o()); return; } render(); })];
    const timer = setInterval(() => { if (!sc.isConnected) { clearInterval(timer); return; } F.refresh(true); }, 30e3);
  };

  // Значок на кнопке: сколько новых заявок.
  F.badge = () => incoming().length;
  setInterval(() => { if (me().loggedIn && V.settings.rightPanel !== 'friends') F.refresh(true); }, 90e3);
  V.bus.on('account', () => F.refresh(true));
  V.bus.on('friends', () => { if (V.renderPlayerbar) V.renderPlayerbar(); });
})();
