'use strict';
// Пояснения Genius справа от текста песни. Строки с пояснением помечены точкой; пока песня играет,
// панель сама показывает пояснение к звучащей строке. Клик по строке закрепляет её пояснение на 15 с.
// В начале и между пояснениями — «О песне». С включённым «Переводом» пояснения тоже на русском.
// Данные — main/genius.js (через сервер Justify; ключ Genius в приложении не хранится).
(() => {
  const V = window.V;
  const { h, icon } = V;
  const GN = (V.genius = {});
  const on = () => V.settings.lyricsNotes !== false;
  const trOn = () => V.settings.lyricsTranslate === true;

  // Сравнение строк текста с фрагментами Genius: без регистра, знаков и лишних пробелов.
  const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // fragment → номера строк. Фрагмент может занимать несколько строк; припев — повторяться.
  function mapLines(texts, notes) {
    const nl = texts.map(norm);
    const byLine = new Array(texts.length).fill(-1);
    const lines = notes.map(() => []);
    notes.forEach((n, k) => {
      const parts = String(n.fragment).split(/\n+/).map(norm).filter((p) => p.length >= 4);
      for (const p of parts) {
        nl.forEach((l, i) => {
          if (!l || byLine[i] !== -1) return;
          if (l === p || (p.length >= 8 && l.includes(p)) || (l.length >= 8 && p.includes(l))) { byLine[i] = k; lines[k].push(i); }
        });
      }
    });
    return { byLine, lines };
  }

  const paras = (text) => String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => h('p', null, p));

  // box — страница текста; lineEls/texts — строки (как для lyricsX). Возвращает { setLine(i) } для синхронного текста.
  GN.attach = (box, t, lineEls, texts, { bar } = {}) => {
    const ctl = { setLine: () => {} };
    if (!t) return ctl;
    const aside = h('aside', { class: 'lyr-notes', 'aria-label': 'Пояснения Genius' });
    const card = h('div', { class: 'ln-card' });
    aside.append(card);
    const btn = h('button', { class: `lyr-tool ${on() ? 'on' : ''}`, 'aria-pressed': on() ? 'true' : 'false', 'data-tip': 'Пояснения к строкам с Genius — справа от текста' }, icon('info', 16), h('span', null, 'Пояснения'));
    if (bar) bar.insertBefore(btn, bar.querySelector('.lyr-note'));

    let data = null; // { song, about, notes, tr }
    let map = null;
    let cur = -2; // -1 — «О песне», k — пояснение
    let pinnedAt = 0;
    let showOrig = false;
    let token = 0;

    const setOn = (v) => {
      box.classList.toggle('with-notes', v && !!data);
      aside.hidden = !v;
      lineEls.forEach((e) => e.classList.toggle('ann', v && !!map && map.byLine[lineEls.indexOf(e)] !== -1));
    };

    const head = () => h('div', { class: 'ln-head' },
      h('span', { class: 'ln-brand' }, 'Genius'),
      h('span', { class: 'ln-title' }, 'Пояснения'),
      data && data.song ? h('button', { class: 'ln-ext', 'aria-label': 'Открыть песню на Genius', 'data-tip': 'Открыть на Genius', onclick: () => V.api('openExternal', { url: data.song.url }) }, icon('external', 16)) : null);


    function render() {
      const n = data.notes;
      const k = cur;
      const tr = trOn() && !showOrig && data.tr;
      const nav = n.length ? h('div', { class: 'ln-nav' },
        h('button', { class: 'ln-nb', 'aria-label': 'Предыдущее пояснение', disabled: k <= (data.about || !n.length ? -1 : 0), onclick: () => go(k - 1) }, icon('left', 18)),
        h('span', { class: 'ln-count' }, k >= 0 ? `${k + 1} из ${n.length}` : `${n.length} ${V.plural(n.length, ['пояснение', 'пояснения', 'пояснений'])}`),
        h('button', { class: 'ln-nb', 'aria-label': 'Следующее пояснение', disabled: k >= n.length - 1, onclick: () => go(k + 1) }, icon('right', 18))) : null;
      let body;
      if (k < 0) {
        const about = tr && data.tr.about ? data.tr.about : data.about;
        body = h('div', { class: 'ln-body' },
          h('div', { class: 'ln-kicker' }, 'О песне'),
          about ? h('div', { class: 'ln-text' }, ...paras(about)) : h('div', { class: 'ln-text muted' }, h('p', null, n.length ? 'Строки с пояснениями отмечены точкой. Пояснение появится здесь, когда строка зазвучит, или нажмите на неё.' : 'На Genius нет пояснений к строкам этой песни.')));
      } else {
        const note = n[k];
        const text = tr && data.tr.bodies[k] ? data.tr.bodies[k] : note.body;
        body = h('div', { class: 'ln-body' },
          h('blockquote', { class: 'ln-frag' }, note.fragment),
          h('div', { class: 'ln-text' }, ...paras(text)),
          h('div', { class: 'ln-meta' },
            note.verified ? h('span', { class: 'ln-badge' }, icon('okCircle', 14), 'От артиста') : null,
            note.votes ? h('span', { class: 'ln-votes', 'data-tip': 'Оценка на Genius' }, icon('up', 14), String(note.votes)) : null,
            h('button', { class: 'ln-link', onclick: () => V.api('openExternal', { url: note.url || data.song.url }) }, 'На Genius')));
      }
      const foot = data.tr && trOn() ? h('div', { class: 'ln-foot' },
        h('button', { class: 'ln-link', onclick: () => { showOrig = !showOrig; render(); } }, showOrig ? 'Показать перевод' : 'Оригинал'),
        h('span', null, `Перевод: ${data.tr.provider}`)) : null;
      card.replaceChildren(head(), body, nav || '', foot || '');
      card.classList.remove('swap');
      void card.offsetWidth;
      card.classList.add('swap');
      lineEls.forEach((e, i) => e.classList.toggle('ann-on', k >= 0 && map.byLine[i] === k));
    }
    function go(k, { pin = true } = {}) {
      if (!data) return;
      k = Math.max(data.about || !data.notes.length ? -1 : 0, Math.min(data.notes.length - 1, k));
      if (pin) pinnedAt = Date.now();
      if (k === cur) return;
      cur = k;
      render();
    }

    async function load() {
      const my = ++token;
      box.classList.add('with-notes');
      card.replaceChildren(head(), h('div', { class: 'ln-skel', 'aria-label': 'Ищем пояснения на Genius' }, h('i'), h('i'), h('i'), h('i')));
      let r;
      try { r = await V.api('lyricsNotes', { track: V.store.clean(t), tr: trOn() }); } catch (e) { r = { error: e.message }; }
      if (my !== token || !box.isConnected) return;
      // Пояснений нет или сервер не ответил — панель не занимает место, причина в подсказке кнопки.
      const quiet = (msg) => { data = null; aside.hidden = true; box.classList.remove('with-notes'); box.classList.add('notes-empty'); btn.dataset.tip = msg; btn.classList.add('dim'); };
      if (r.error) { quiet(`Пояснения: ${r.error}`); return; }
      if (r.none || (!r.notes.length && !r.about)) { quiet('На Genius нет пояснений к этой песне'); return; }
      data = r;
      aside.hidden = false;
      btn.dataset.tip = 'Пояснения к строкам с Genius — справа от текста';
      btn.classList.remove('dim');
      box.classList.remove('notes-empty');
      map = mapLines(texts, r.notes);
      cur = -2;
      go(-1, { pin: false });
      setOn(on());
    }

    btn.addEventListener('click', () => {
      V.settings.lyricsNotes = !on();
      V.store.saveSettings();
      btn.classList.toggle('on', on());
      btn.setAttribute('aria-pressed', on() ? 'true' : 'false');
      if (on() && !data && !box.classList.contains('notes-empty')) load(); else setOn(on());
      if (!on()) box.classList.remove('with-notes');
    });
    // Перевод включили или выключили — пояснения перерисовать (и при необходимости перевести).
    const trBtn = bar && [...bar.querySelectorAll('.lyr-tool')].find((b) => /Перевод/.test(b.textContent));
    if (trBtn) trBtn.addEventListener('click', () => { if (on() && data) { showOrig = false; if (trOn() && !data.tr) load(); else render(); } });

    lineEls.forEach((e, i) => e.addEventListener('click', () => { if (map && on() && map.byLine[i] !== -1) go(map.byLine[i]); }));
    box.append(aside);
    if (on()) load(); else aside.hidden = true;

    ctl.setLine = (i) => {
      if (!data || !on() || !map || Date.now() - pinnedAt < 15000) return;
      const k = i >= 0 ? map.byLine[i] : -1;
      if (k !== -1 && k !== undefined) go(k, { pin: false });
    };
    return ctl;
  };
})();
