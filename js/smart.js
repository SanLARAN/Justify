'use strict';
// Умные подборки: собираются сами из того, что уже знает Justify, — лайков, истории,
// статистики «Моей волны» (дослушал / пропустил) и журнала итогов месяца. Ничего не хранят:
// пересчитываются при открытии, поэтому всегда свежие.
(() => {
  const { h, icon, ui } = V;
  const DAY = 864e5;
  const SM = (V.smart = {});
  const tr = (id) => V.store.track(id) || (V.recap && V.recap.data() && V.recap.data().meta && V.recap.data().meta[id]) || null;
  const stats = () => (V.lib.wave && V.lib.wave.stats) || {};
  const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

  const LISTS = [
    {
      id: 'fresh', name: 'Новое за месяц', ic: 'sparkle', color: '#14806a',
      desc: 'Всё, что вы лайкнули или добавили в плейлисты за последние 30 дней.',
      build() {
        const since = Date.now() - 30 * DAY;
        const best = new Map();
        const put = (id, at) => { if (at >= since && (!best.has(id) || best.get(id) < at)) best.set(id, at); };
        for (const x of V.lib.liked) put(x.id, x.at || 0);
        for (const pl of V.lib.playlists) for (const x of pl.items || []) put(x.id, x.at || 0);
        return [...best].sort((a, b) => b[1] - a[1]).map(([id, at]) => ({ id, at }));
      },
    },
    {
      id: 'top', name: 'Топ месяца', ic: 'fire', color: '#c2410c',
      desc: 'Чаще всего слушали за этот и прошлый месяц.',
      build() {
        const st = V.recap && V.recap.data();
        if (!st || !st.months) return [];
        const now = new Date();
        const keys = [monthKey(now), monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1))];
        const sum = new Map();
        keys.forEach((k, i) => {
          const m = st.months[k];
          if (!m || !m.t) return;
          for (const [id, v] of Object.entries(m.t)) sum.set(id, (sum.get(id) || 0) + (v[0] || 0) * (i ? 0.6 : 1));
        });
        return [...sum].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 50).map(([id]) => ({ id, at: 0 }));
      },
    },
    {
      id: 'forgotten', name: 'Забытые любимые', ic: 'history', color: '#6d4bc4',
      desc: 'Любимые треки, которые вы не включали больше двух месяцев.',
      build() {
        const cut = Date.now() - 60 * DAY;
        const heard = new Map(V.lib.history.map((x) => [x.id, x.at]));
        const s = stats();
        return V.lib.liked
          .filter((x) => (x.at || 0) < cut && Math.max(heard.get(x.id) || 0, (s[x.id] && s[x.id].t) || 0) < cut)
          .sort((a, b) => (a.at || 0) - (b.at || 0))
          .map((x) => ({ id: x.id, at: x.at || 0 }));
      },
    },
    {
      id: 'skipped', name: 'Часто пропускаю', ic: 'thumbDown', color: '#4b5563',
      desc: 'Треки, которые вы чаще переключаете, чем дослушиваете. Повод почистить плейлисты.',
      build() {
        const s = stats();
        return Object.entries(s).filter(([, v]) => v && v.s >= 2 && v.s > (v.p || 0))
          .sort((a, b) => (b[1].s - (b[1].p || 0)) - (a[1].s - (a[1].p || 0)))
          .slice(0, 100).map(([id, v]) => ({ id, at: v.t || 0 }));
      },
    },
  ];

  // Сайдбар перерисовывается часто — кэшируем подсчёт на несколько секунд.
  let memo = { at: 0, key: '', val: null };
  SM.lists = () => {
    const key = `${V.lib.liked.length}|${V.lib.playlists.length}|${V.lib.history[0] && V.lib.history[0].at}|${Object.keys(stats()).length}`;
    if (memo.val && memo.key === key && Date.now() - memo.at < 15000) return memo.val;
    const val = LISTS.map((l) => {
      let items = [];
      try { items = l.build().filter((x) => tr(x.id)); } catch (e) { console.warn('Умная подборка', l.id, e); }
      return { ...l, items };
    });
    memo = { at: Date.now(), key, val };
    return val;
  };
  SM.thumb = (l, size = 48) => h('div', { class: 'thumb smart', style: { width: `${size}px`, height: `${size}px`, '--sc': l.color } }, icon(l.ic, Math.round(size * 0.42)));
  SM.ctx = (l) => ({ type: 'smart', key: `smart:${l.id}`, name: l.name });
  SM.tracks = (id) => { const l = SM.lists().find((x) => x.id === id); return l ? l.items.map((x) => tr(x.id)).filter(Boolean) : []; };

  V.views.smart = (view, { id } = {}) => {
    memo.at = 0;
    const l = SM.lists().find((x) => x.id === id) || null;
    if (!l) { view.append(ui.empty({ ic: 'warn', title: 'Подборка не найдена' })); return; }
    const items = l.items;
    V.collection(view, {
      key: `smart:${l.id}`, kindLabel: 'Умная подборка', title: l.name, color: l.color, desc: l.desc,
      art: SM.thumb(l, 232), tracks: items.map((x) => tr(x.id)), items, context: SM.ctx(l), kind: 'smart',
      customLabel: 'По умолчанию', sorts: ['custom', 'title', 'artist', 'duration'],
      empty: ui.empty({ ic: l.ic, title: 'Пока пусто', text: `${l.desc} Слушайте музыку — подборка наполнится сама.` }),
    });
  };
})();
