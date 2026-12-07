'use strict';
// Быстрая настройка: открывается при первом запуске и по кнопке в «Настройках».
// Четыре коротких шага: вкус → откуда брать треки → звук и вид → «Слушать».
(() => {
  const V = window.V;
  const { h, icon } = V;
  const W = () => V.wave;
  const ui = () => V.ui;
  const SU = (V.setup = {});
  let inst = null;

  const LANGS = [
    { id: 'any', name: 'И ту и другую' },
    { id: 'ru', name: 'Русскую' },
    { id: 'foreign', name: 'Зарубежную' },
  ];
  const LANG_D = {
    any: 'Волна смешивает русские и зарубежные треки.',
    ru: 'Волна будет ставить только треки на русском. Это легко поменять кнопкой «Язык» под «Моей волной».',
    foreign: 'Волна будет ставить только зарубежные треки. Это легко поменять кнопкой «Язык» под «Моей волной».',
    instr: 'Сейчас волна ставит музыку без слов.',
  };
  const STEPS = [
    { id: 'taste', title: 'Что вы любите слушать?', d: 'Отметьте жанры и пару исполнителей — «Моя волна» начнёт с них, а дальше подстроится под ваши лайки и пропуски.' },
    { id: 'src', title: 'Откуда брать треки', d: 'Чем выше источник, тем больше из него треков в «Моей волне». Перетащите строку за ручку или нажмите стрелки, ненужное — выключите.' },
    { id: 'sound', title: 'Как будет звучать Justify', d: 'Переходы между треками, островок и цвет. Всё это потом есть в «Настройках».' },
    { id: 'done', title: 'Всё готово', d: 'Поменять настройки можно в любой момент: кнопки под «Моей волной» на главной или «Настройки» → «Быстрая настройка».' },
  ];
  const DJ_IC = { off: 'next', fade: 'swap', auto: 'dj' };

  const grp = (title, d, ...body) => h('section', { class: 'su-grp' }, h('h2', { class: 'su-h' }, title), d ? h('p', { class: 'su-d' }, d) : null, ...body);
  const mainSrc = () => V.settings.sources.find((s) => s.on) || V.settings.sources[0];

  // Главный источник поиска и воспроизведения: переносим выбранный наверх списка из «Настроек».
  const mainSourcePicker = (rerender) => {
    const top = mainSrc();
    return h('div', { class: 'wv-chips', role: 'radiogroup', 'aria-label': 'Главный источник' }, V.settings.sources.map((s) => {
      const info = V.SOURCES[s.id];
      const on = !!top && top.id === s.id;
      return h('button', {
        class: `wv-chip ${on ? 'on' : ''}`, role: 'radio', 'aria-checked': on ? 'true' : 'false',
        onclick: () => {
          const arr = V.settings.sources;
          const [x] = arr.splice(arr.findIndex((y) => y.id === s.id), 1);
          x.on = true;
          arr.unshift(x);
          V.store.saveSettings();
          V.bus.emit('sources');
          rerender();
        },
      }, h('i', { class: 'su-dot', style: { background: info.color } }), info.name);
    }));
  };

  const djCards = (rerender) => {
    const d = V.dj.state();
    return h('div', { class: 'su-cards', role: 'radiogroup', 'aria-label': 'Переходы между треками' }, V.dj.MODES.map((m) => {
      const on = d.mode === m.id;
      return h('button', {
        class: `su-card ${on ? 'on' : ''}`, role: 'radio', 'aria-checked': on ? 'true' : 'false',
        onclick: () => { V.dj.set({ mode: m.id }); rerender(); },
      },
      h('div', { class: 'su-card-h' }, h('span', { class: 'su-card-ic' }, icon(DJ_IC[m.id] || 'dj', 20)), h('span', { class: 'n' }, m.name),
        m.id === 'auto' ? h('span', { class: 'su-badge' }, 'Советуем') : null,
        h('span', { class: 'su-radio' }, on ? icon('check', 14) : null)),
      h('div', { class: 'su-card-d' }, m.desc));
    }));
  };

  const accentPicker = (rerender) => h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Акцентный цвет' }, (V.ACCENTS || []).map(([c, n]) => h('button', {
    class: `swatch ${V.settings.accent === c ? 'on' : ''}`, style: { '--c': c }, role: 'radio', 'aria-checked': V.settings.accent === c ? 'true' : 'false', 'aria-label': n, 'data-tip': n,
    onclick: () => { V.settings.accent = c; V.applyAccent(c); V.store.saveSettings(); rerender(); },
  })));

  SU.isOpen = () => !!inst;

  SU.open = ({ first = false, step = 0 } = {}) => {
    if (inst) return inst;
    if (ui().closeMenus) ui().closeMenus();
    V.hideTip && V.hideTip();
    const app = document.getElementById('app');
    const prevFocus = document.activeElement;
    let i = Math.max(0, Math.min(STEPS.length - 1, step | 0));
    let dir = 0;
    let closed = false;

    const cv = h('canvas', { class: 'su-waves', 'aria-hidden': 'true' });
    const skip = h('button', { class: 'btn btn-ghost su-skip', onclick: () => close() }, 'Пропустить');
    const topbar = h('div', { class: 'su-top' },
      h('div', { class: 'su-logo' }, h('span', { class: 'logo-mark' }, V.logoMark(18)), 'Justify'),
      h('div', { class: 'spacer' }), skip);
    const body = h('div', { class: 'su-body' });
    const scroller = h('div', { class: 'su-scroll' }, body);
    const back = h('button', { class: 'btn btn-ghost su-back', onclick: () => go(i - 1) }, icon('left', 20), 'Назад');
    const dots = h('div', { class: 'su-dots', role: 'tablist', 'aria-label': 'Шаги настройки' });
    const next = h('button', { class: 'btn btn-white btn-lg su-next', onclick: () => (i < STEPS.length - 1 ? go(i + 1) : finish()) });
    const foot = h('div', { class: 'su-foot' }, h('div', { class: 'su-foot-l' }, back), dots, h('div', { class: 'su-foot-r' }, next));
    const el = h('div', { class: 'setup', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Быстрая настройка Justify' }, cv, topbar, scroller, foot);

    const playBig = () => body.querySelector('.su-play');
    const stopWaves = W().wavesOn(cv, el, { anchor: playBig, cy: 0.86, height: 300, calm: true });

    function stepTaste(rerender) {
      const s = W().state ? W().state() : V.settings.wave;
      return [
        grp('Какую музыку вы слушаете?', LANG_D[s.lang] || LANG_D.any,
          W().chipGroup(LANGS, s.lang, (id) => { W().set({ lang: id }); rerender(); }, { label: 'Какую музыку вы слушаете' })),
        h('div', { class: 'su-grp' }, W().tasteEditor({})),
      ];
    }
    function stepSrc(rerender) {
      const ed = W().sourcesEditor({});
      return [
        h('div', { class: 'su-grp' }, ed,
          h('div', { class: 'su-under' },
            h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { W().set({ srcs: W().defaultSrcs() }); ed.refresh(); } }, icon('refresh', 16), 'Вернуть как было'))),
        grp('Главный источник музыки', 'Где Justify ищет треки в первую очередь и откуда воспроизводит импортированные плейлисты. Поиск всё равно идёт по всем источникам.',
          mainSourcePicker(rerender)),
      ];
    }
    function stepSound(rerender) {
      const isOn = !!(V.island && V.island.settings().on);
      return [
        grp('Переходы между треками', null, djCards(rerender)),
        grp('Островок', null, h('div', { class: 'su-row' },
          h('span', { class: 'su-row-ic' }, icon('island', 22)),
          h('div', { class: 'su-row-t' }, h('div', { class: 't' }, 'Показывать островок'),
            h('div', { class: 'd' }, 'Когда Justify свёрнут, у верхнего края экрана на пару секунд появляется плашка в стиле Dynamic Island: что играет, пауза, следующий трек.')),
          V.island ? h('button', { class: 'btn btn-ghost btn-sm', disabled: !isOn, onclick: () => V.island.preview() }, 'Показать') : null,
          V.island ? ui().switch(isOn, (on) => { V.island.set({ on }); rerender(); }, 'Показывать островок') : null)),
        grp('Акцентный цвет', 'Цвет кнопок, ползунков и волн.', accentPicker(rerender)),
      ];
    }
    function stepDone() {
      const s = W().state();
      const av = W().availability();
      const srcs = W().enabledSrcs().filter((id) => !av[id]);
      const names = srcs.slice(0, 3).map((id) => (W().srcInfo(id) || {}).name).filter(Boolean);
      const order = W().enabledSrcs().slice(0, 3).map((id) => (W().srcInfo(id) || {}).name).filter(Boolean);
      const onlyPop = srcs.length > 0 && srcs.every((id) => id === 'charts');
      const m = mainSrc();
      const lang = { any: 'Русская и зарубежная', ru: 'Только русская', foreign: 'Только зарубежная', instr: 'Без слов' }[s.lang] || '';
      const sum = (ic, k, v, to) => h('button', { class: 'su-sum', onclick: () => go(to), 'aria-label': `${k}: ${v}. Изменить` },
        h('span', { class: 'su-sum-ic' }, icon(ic, 18)), h('span', { class: 'k' }, k), h('span', { class: 'v' }, v), h('span', { class: 'e' }, 'Изменить'));
      const emptyLib = !V.lib.liked.length && !V.lib.playlists.length && !V.lib.local.length;
      return [
        h('div', { class: 'su-final' },
          h('button', { class: 'su-play', 'aria-label': 'Слушать «Мою волну»', onclick: () => finish('wave') }, icon('play', 40)),
          h('div', { class: 'su-final-t' }, 'Слушать «Мою волну»'),
          h('div', { class: 'su-final-d' }, onlyPop ? 'Начнём с популярного, а после первых лайков волна подстроится под вас'
            : srcs.length ? `Сначала — ${names.join(', ').toLowerCase()}${srcs.length > 3 ? ' и другое' : ''}` : 'Бесконечный поток музыки под ваш вкус'),
          emptyLib ? h('button', { class: 'btn btn-outline su-import', onclick: () => finish('import') }, icon('import', 18), 'Перенести плейлисты из Яндекс Музыки, Spotify и других') : null),
        h('div', { class: 'su-sums' },
          sum('heart', 'Ваш вкус', [lang, s.genres.length || s.artists.length ? W().tasteSummary() : 'жанры и артисты не выбраны'].filter(Boolean).join(' · '), 0),
          sum('wave', 'Откуда брать треки', order.length ? `${order.join(' → ')}${W().enabledSrcs().length > 3 ? ' → …' : ''}` : 'Ничего не выбрано', 1),
          sum('search', 'Главный источник', m ? V.SOURCES[m.id].name : '—', 1),
          sum('dj', 'Переходы', V.dj.summary(), 2),
          sum('island', 'Островок', V.island && V.island.settings().on ? 'Включён' : 'Выключен', 2)),
      ];
    }

    function render(focusTitle = true) {
      const st = STEPS[i];
      const rerender = () => {
        const y = scroller.scrollTop;
        render(false);
        scroller.scrollTop = y;
      };
      const content = st.id === 'taste' ? stepTaste(rerender) : st.id === 'src' ? stepSrc(rerender) : st.id === 'sound' ? stepSound(rerender) : stepDone();
      const title = h('h1', { class: 'su-title', tabindex: -1 }, i === 0 && first ? 'Добро пожаловать в Justify' : st.title);
      const lead = i === 0 && first ? 'Пара быстрых вопросов — и «Моя волна» сразу заиграет то, что вам нравится. Любой шаг можно пропустить.' : st.d;
      const stepEl = h('div', { class: `su-step ${dir > 0 ? 'fwd' : dir < 0 ? 'bwd' : ''}` },
        h('div', { class: 'su-kicker' }, `Шаг ${i + 1} из ${STEPS.length}`),
        title,
        i === 0 && first ? h('div', { class: 'su-sub' }, STEPS[0].title) : null,
        lead ? h('p', { class: 'su-lead' }, lead) : null,
        ...content);
      el.classList.toggle('final', st.id === 'done');
      V.clear(body).append(stepEl);
      back.style.visibility = i > 0 ? 'visible' : 'hidden';
      skip.style.visibility = st.id === 'done' ? 'hidden' : 'visible';
      V.clear(next).append(...(st.id === 'done' ? ['Перейти в Justify'] : ['Далее', icon('right', 20)]));
      V.clear(dots).append(...STEPS.map((x, j) => h('button', {
        class: `su-dot-b ${j === i ? 'on' : ''} ${j < i ? 'past' : ''}`, role: 'tab', 'aria-selected': j === i ? 'true' : 'false', 'aria-label': `Шаг ${j + 1}: ${x.title}`, 'data-tip': x.title, onclick: () => go(j),
      })));
      if (focusTitle) setTimeout(() => { if (title.isConnected) title.focus({ preventScroll: true }); }, 0);
      dir = 0;
    }
    function go(j) {
      if (j < 0 || j >= STEPS.length || j === i) return;
      dir = j > i ? 1 : -1;
      i = j;
      scroller.scrollTop = 0;
      render();
    }
    function finish(then) {
      close();
      if (then === 'wave') { V.go('home'); setTimeout(() => W().start(), 60); } else if (then === 'import') V.modals.import();
    }
    function onKey(e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (ui().topModal() || document.querySelector('.menu')) return;
      e.preventDefault();
      close();
    }
    function close() {
      if (closed) return;
      closed = true;
      inst = null;
      V.settings.setupDone = Date.now();
      V.store.saveSettings();
      document.removeEventListener('keydown', onKey);
      if (app) app.inert = false;
      el.classList.add('out');
      setTimeout(() => { stopWaves(); el.remove(); }, 260);
      if (prevFocus && prevFocus.isConnected && prevFocus.focus) prevFocus.focus({ preventScroll: true });
      V.bus.emit('setup', { done: true });
      // Открыты «Настройки» — показываем то, что поменяли в быстрой настройке.
      if (V.route && V.route.name === 'settings' && V.refresh) V.refresh();
    }
    render();
    document.body.append(el);
    if (app) app.inert = true;
    document.addEventListener('keydown', onKey);
    inst = { close, go, el };
    return inst;
  };
  SU.close = () => { if (inst) inst.close(); };
})();
