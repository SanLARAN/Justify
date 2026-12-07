'use strict';
// Автообновление: состояние из main-процесса, уведомление о скачанной версии и раздел «Обновления» в настройках.
(() => {
  const V = window.V;
  const { h } = V;
  const subs = new Set();
  let S = null;
  let told = '';
  let toldErr = '';
  const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} МБ` : `${Math.max(1, Math.round(b / 1024))} КБ`);
  const when = (t) => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const call = async (m, a) => { try { return await V.api(m, a); } catch (e) { V.toast(e.message, { type: 'err' }); return null; } };
  const install = () => call('updateInstall');
  const toSettings = () => V.go('settings', { section: 'updates' });

  function apply(s) {
    if (!s || !s.phase) return;
    S = s;
    subs.forEach((fn) => { try { fn(S); } catch (e) { console.error(e); } });
    document.documentElement.classList.toggle('upd-ready', s.phase === 'ready');
    if (s.phase === 'ready' && s.pending && told !== s.pending.version) {
      told = s.pending.version;
      V.toast(`Justify ${s.pending.version} готов — обновится при следующем запуске`, { type: 'info', ms: 15000, action: { label: 'Перезапустить', fn: install } });
    }
    if (s.phase === 'error' && s.lastError && toldErr !== s.lastError) {
      toldErr = s.lastError;
      V.toast(`Не удалось установить обновление: ${s.lastError}`, { type: 'err', ms: 10000, action: V.route && V.route.name === 'settings' ? null : { label: 'Подробнее', fn: toSettings } });
    }
    const rb = s.rolledBack;
    if (rb && rb.at && Date.now() - rb.at < 10 * 60e3 && localStorage.getItem('justify-upd-rb') !== String(rb.at)) {
      localStorage.setItem('justify-upd-rb', String(rb.at));
      V.toast(rb.auto ? `Justify ${rb.from} не смог запуститься — вернули версию ${rb.to}` : `Вернули версию ${rb.to}`, { type: rb.auto ? 'err' : 'ok', ms: 9000 });
    }
  }
  V.bus.on('native:update', apply);
  V.api('updateState').then(apply, () => {});

  // ---------- раздел настроек ----------
  function section(row) {
    const ui = V.ui;
    const icon = V.icon;
    const stBox = h('div');
    const sec = h('section', { class: 'set-section', 'data-sec': 'updates' }, h('h2', null, 'Обновления'), stBox);
    const btn = (cls, ic, text, fn, dis) => h('button', { class: `btn ${cls}`, disabled: !!dis, onclick: fn }, ic && icon(ic, 16), text);
    const render = () => {
      V.clear(stBox);
      if (!S) return;
      const L = S.latest;
      const pct = S.total ? Math.min(100, Math.round((S.got / S.total) * 100)) : 0;
      const checked = S.lastCheck ? ` Проверено ${when(S.lastCheck)}.` : '';
      const check = btn('btn-outline', 'refresh', 'Проверить', () => call('updateCheck'), !S.feedLabel);
      let d = '';
      let ctl = check;
      let bad = false;
      switch (S.phase) {
        case 'checking': d = 'Проверяю, нет ли новой версии…'; ctl = btn('btn-outline', 'refresh', 'Проверяю…', null, true); break;
        case 'latest': d = `У тебя последняя версия.${checked}`; break;
        case 'available': d = `Доступна версия ${L.version}${L.size ? ` · ${size(L.size)}` : ''}.`; ctl = btn('btn-white', 'download', 'Скачать', () => call('updateDownload')); break;
        case 'skipped': d = `Версия ${L.version} пропущена: после неё Justify вернулся к ${S.version}.`; ctl = btn('btn-outline', 'download', 'Всё равно скачать', () => call('updateDownload')); break;
        case 'downloading': d = `Скачиваю ${L ? L.version : 'обновление'}… ${S.total ? `${pct}% из ${size(S.total)}` : size(S.got || 0)}`; ctl = btn('btn-outline', null, 'Отмена', () => call('updateCancel')); break;
        case 'verifying': d = 'Проверяю и распаковываю архив…'; ctl = btn('btn-outline', null, 'Подождите…', null, true); break;
        case 'installing': d = 'Устанавливаю обновление…'; ctl = btn('btn-outline', null, 'Подождите…', null, true); break;
        case 'ready': d = `Версия ${S.pending.version} скачана и установится при следующем запуске.`; ctl = btn('btn-white', 'refresh', 'Перезапустить и обновить', install, !S.canInstall); if (!S.canInstall) d += ` ${S.whyNot}.`; break;
        case 'manual': d = S.error; bad = true; ctl = L && L.page ? btn('btn-outline', 'external', 'Страница релиза', () => V.api('openExternal', { url: L.page })) : check; break;
        case 'error': d = S.error || 'Что-то пошло не так'; bad = true;
          ctl = S.pending ? [btn('btn-outline', 'folder', 'Папка Justify', () => call('updateOpenFolder')), btn('btn-white', 'refresh', 'Повторить', install)] : check; break;
        case 'nofeed': d = 'Источник обновлений не настроен — укажи его ниже.'; break;
        default: d = S.feedLabel ? `Обновления приходят из ${S.feedLabel}.${checked}` : 'Источник обновлений не настроен — укажи его ниже.';
      }
      const desc = h('div', { class: `d${bad ? ' upd-bad' : ''}` }, d);
      stBox.append(h('div', { class: 'set-row upd-main' },
        h('div', null, h('div', { class: 't' }, `Justify ${S.version}`), desc,
          S.phase === 'downloading' && h('div', { class: 'progress-line', style: { '--p': `${pct}%` } }, h('div'))),
        h('div', { class: 'ctl' }, ctl)));
      const nv = S.pending || (L && L.newer ? L : null);
      if (nv && nv.notes) {
        stBox.append(h('details', { class: 'upd-notes', open: S.phase === 'ready' || S.phase === 'available' ? '' : null },
          h('summary', null, `Что нового в ${nv.version}`), h('div', { class: 'upd-text' }, nv.notes.replace(/^#+\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1'))));
      }
      if (S.rollback) {
        stBox.append(row('Вернуть предыдущую версию', `Если с ${S.version} что-то не так, Justify вернётся к ${S.rollback.version} и перезапустится.`,
          btn('btn-outline', 'history', 'Откатить', async () => {
            if (await ui.confirm({ title: `Вернуть Justify ${S.rollback.version}?`, text: 'Justify перезапустится. Библиотека и настройки не пострадают.', ok: 'Откатить' })) call('updateRollback');
          })));
      }
    };
    // Постоянные строки строятся один раз, чтобы перерисовка статуса не сбивала ввод.
    let built = false;
    const buildStatic = () => {
      built = true;
      const autoSw = ui.switch(!!S.auto, (on) => call('updateConfig', { auto: on }), 'Обновлять автоматически');
      const feedIn = h('input', { class: 'input upd-feed', type: 'text', spellcheck: 'false', autocomplete: 'off', value: S.feed || '',
        placeholder: S.defaultFeed || 'владелец/репозиторий', 'aria-label': 'Источник обновлений' });
      const saveFeed = async () => {
        const r = await call('updateConfig', { feed: feedIn.value });
        if (!r) return;
        V.toast(r.feedLabel ? `Источник обновлений: ${r.feedLabel}` : 'Источник обновлений не задан', { type: 'ok' });
        if (r.feedLabel) call('updateCheck');
      };
      feedIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveFeed(); });
      sec.append(
        row('Обновлять автоматически', 'Justify сам проверяет обновления, скачивает их в фоне и ставит при следующем запуске. Если новая версия не запустится, вернётся прежняя.', autoSw),
        row('Источник обновлений', `Репозиторий GitHub с релизами (владелец/репозиторий) или ссылка на manifest.json.${S.defaultFeed ? ` По умолчанию — ${S.defaultFeed}.` : ''}`,
          [feedIn, btn('btn-outline', null, 'Сохранить', saveFeed)]),
        row('Установить из файла', 'Если архив обновления (…-update.zip) уже скачан — выбери его или просто перетащи в окно Justify.', btn('btn-outline', 'folder', 'Выбрать архив', () => call('updateFromFile'))));
    };
    const fn = () => {
      if (!sec.isConnected) { subs.delete(fn); return; }
      render();
      if (!built && S) buildStatic();
    };
    subs.add(fn);
    render();
    if (S) buildStatic(); else V.api('updateState').then(apply, () => {});
    return sec;
  }

  // Архив обновления, перетащенный в окно или выбранный в настройках.
  const fromPath = (p) => call('updateFromPath', { path: p });
  V.updates = { get state() { return S; }, on: (fn) => { subs.add(fn); return () => subs.delete(fn); }, section, install, fromPath };
})();
