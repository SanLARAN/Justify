'use strict';
// Компоненты интерфейса: обложки, карточки, список треков, меню, модальные окна, ползунки.
(() => {
  const V = window.V;
  const { h, icon } = V;
  const UI = (V.ui = {});
  const layer = () => document.getElementById('layer');

  // ---------- обложки ----------
  UI.thumb = (src, { size, cls = '', ic = 'note', round = false } = {}) => {
    const el = h('div', { class: `thumb ${cls} ${round ? 'round' : ''}`.trim(), style: size ? { width: `${size}px`, height: `${size}px` } : null });
    const icSize = size ? Math.max(16, Math.round(size * 0.42)) : 24;
    if (src) {
      const img = h('img', { src, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' });
      img.onerror = () => { img.remove(); el.append(icon(ic, icSize)); };
      el.append(img);
    } else el.append(icon(ic, icSize));
    return el;
  };
  UI.trackThumb = (t, size) => UI.thumb(V.coverOf(t), { size });
  UI.img = (src, ic = 'note', icSize = 40) => {
    if (!src) return icon(ic, icSize);
    const img = h('img', { src, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' });
    img.onerror = () => img.replaceWith(icon(ic, icSize));
    return img;
  };
  UI.playlistCover = (pl, size) => {
    if (pl.cover) return UI.thumb(pl.cover, { size });
    const covers = [];
    for (const x of pl.items) {
      const t = V.lib.tracks[x.id];
      const c = V.coverOf(t);
      if (c && !covers.includes(c)) covers.push(c);
      if (covers.length >= 4) break;
    }
    if (covers.length >= 4) {
      const el = h('div', { class: 'thumb mosaic', style: size ? { width: `${size}px`, height: `${size}px` } : null });
      covers.slice(0, 4).forEach((c) => { const img = h('img', { src: c, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', draggable: 'false' }); img.onerror = () => { img.style.visibility = 'hidden'; }; el.append(img); });
      return el;
    }
    return UI.thumb(covers[0] || null, { size });
  };
  UI.specialThumb = (kind, size = 48) => {
    const map = { liked: ['liked', 'heartFill'], local: ['local', 'folder'], history: ['history', 'history'] };
    const [cls, ic] = map[kind];
    return h('div', { class: `thumb ${cls}`, style: { width: `${size}px`, height: `${size}px` } }, icon(ic, Math.round(size * 0.42)));
  };

  // ---------- плашка источника ----------
  UI.badge = (t) => {
    if (!t) return null;
    if (t.src === 'meta') {
      const m = V.store.matchOf(t);
      const o = V.ORIGINS[t.origin] || { name: 'Импорт', color: '#9a9a9a' };
      const lt = V.lib.tracks[t.id] || t;
      if (m) {
        const s = V.SOURCES[m.src] || V.SOURCES.url;
        return h('span', { class: 'badge', style: { '--b': s.color }, 'data-tip': `Импортировано из: ${o.name}. Играет из: ${s.name}` }, s.short);
      }
      if (lt.nomatch) return h('span', { class: 'badge', style: { '--b': '#f3727f' }, 'data-tip': 'Не нашли в бесплатных источниках — нажмите, чтобы выбрать вручную' }, 'Не найден');
      return h('span', { class: 'badge', style: { '--b': o.color }, 'data-tip': `Импортировано из: ${o.name}. Источник подберётся автоматически` }, o.name);
    }
    const s = V.SOURCES[t.src] || V.SOURCES.url;
    return h('span', { class: 'badge', style: { '--b': s.color } }, s.short);
  };

  // ---------- кнопки ----------
  UI.likeBtn = (t, size = 16) => {
    const on = V.store.isLiked(t.id);
    const b = h('button', {
      class: `icon-btn like ${on ? 'on' : ''}`, dataset: { like: t.id },
      'aria-label': on ? 'Удалить из «Любимых треков»' : 'Добавить в «Любимые треки»',
      'data-tip': on ? 'Удалить из «Любимых треков»' : 'Добавить в «Любимые треки»',
      onclick: (e) => { e.stopPropagation(); V.store.toggleLike(t); },
    }, icon(on ? 'heartFill' : 'heart', size));
    b.dataset.size = size;
    return b;
  };
  V.bus.on('like', (id) => {
    const on = V.store.isLiked(id);
    for (const b of document.querySelectorAll(`[data-like="${CSS.escape(id)}"]`)) {
      const was = b.classList.contains('on');
      b.classList.toggle('on', on);
      const label = on ? 'Удалить из «Любимых треков»' : 'Добавить в «Любимые треки»';
      b.setAttribute('aria-label', label);
      b.setAttribute('data-tip', label);
      b.replaceChildren(icon(on ? 'heartFill' : 'heart', Number(b.dataset.size) || 16));
      // Сердечко «лопается» с кольцом, как в Apple Music; снятие лайка — короткое сжатие.
      if (was !== on) {
        b.classList.remove('pop', 'unpop');
        void b.offsetWidth;
        b.classList.add(on ? 'pop' : 'unpop');
        clearTimeout(b._popT);
        b._popT = setTimeout(() => b.classList.remove('pop', 'unpop'), 800);
      }
    }
  });
  UI.fab = (opts = {}) => {
    const playing = !!opts.playing;
    return h('button', {
      class: `fab ${opts.size || ''} ${playing ? 'playing' : ''}`, 'aria-label': playing ? 'Пауза' : 'Слушать',
      onclick: (e) => { e.stopPropagation(); opts.onClick && opts.onClick(e); },
    }, V.ppIcon(playing, opts.size === 'sm' ? 16 : opts.size === 'md' ? 22 : 26));
  };
  UI.eq = (paused) => h('span', { class: `eq ${paused ? 'paused' : ''}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));
  UI.spinner = (cls = '') => h('div', { class: `spinner ${cls}`, role: 'progressbar', 'aria-label': 'Загрузка' });
  UI.empty = ({ ic = 'note', title, text, actions } = {}) => h('div', { class: 'empty' },
    h('div', { class: 'ic-wrap' }, icon(ic, 32)), title && h('h2', null, title), text && h('p', null, text), actions && h('div', { class: 'acts' }, actions));
  UI.section = (title, body, { more, moreLabel = 'Показать все', sub, onTitle } = {}) => h('section', { class: 'section' },
    h('div', { class: 'section-head' },
      h('h2', { class: `section-title ${onTitle || more ? 'link' : ''}`, onclick: onTitle || more || null }, title),
      more && h('button', { class: 'section-more', onclick: more }, moreLabel)),
    sub && h('p', { class: 'section-sub' }, sub),
    body);
  UI.skelRows = (n = 5) => h('div', null, Array.from({ length: n }, () => h('div', { class: 'skel-row' }, h('div', { class: 'skel a' }), h('div', null, h('div', { class: 'skel b' }), h('div', { class: 'skel b2' })), h('div', { class: 'skel c' }))));
  UI.skelCards = (n = 8) => h('div', { class: 'cards' }, Array.from({ length: n }, () => h('div', { class: 'card' }, h('div', { class: 'art skel' }), h('div', { class: 'skel', style: { height: '14px', width: '70%', marginTop: '10px' } }), h('div', { class: 'skel', style: { height: '12px', width: '45%', marginTop: '8px' } }))));

  // ---------- карточки ----------
  UI.trackCards = (tracks, context, { wrap = false } = {}) => {
    V.store.see(tracks);
    const box = h('div', { class: `cards ${wrap ? 'wrap' : ''}` });
    tracks.forEach((t, i) => {
      const playing = P().isCurrent(t) && P().isPlaying();
      const card = h('div', {
        class: `card ${P().isCurrent(t) ? 'playing' : ''}`, dataset: { id: t.id }, draggable: 'true',
        onclick: () => playOrToggle(tracks, i, context),
        oncontextmenu: (e) => { e.preventDefault(); UI.trackMenu([t], { x: e.clientX, y: e.clientY }, { context }); },
        ondragstart: (e) => UI.dragTracks(e, [t]),
        onmouseenter: () => P().warm(t),
        onmouseleave: () => P().unwarm(),
      },
      h('div', { class: 'art' }, UI.img(V.coverOf(t)), UI.fab({ size: 'md', playing, onClick: () => playOrToggle(tracks, i, context) })),
      h('div', { class: 't ellipsis' }, t.title),
      h('div', { class: 's' }, t.artist));
      box.append(card);
    });
    return box;
  };
  UI.card = ({ title, sub, cover, round, onOpen, onPlay, playing, oncontextmenu }) => h('div', { class: 'card', onclick: onOpen, oncontextmenu },
    h('div', { class: `art ${round ? 'round' : ''}` }, cover, onPlay && UI.fab({ size: 'md', playing, onClick: onPlay })),
    h('div', { class: 't ellipsis' }, title), sub && h('div', { class: 's' }, sub));

  const P = () => V.player;
  function playOrToggle(tracks, i, context) {
    const t = tracks[i];
    if (P().isCurrent(t) && (!context || P().inContext(context.key))) { P().toggle(); return; }
    P().playList(tracks, i, context);
  }
  UI.playOrToggle = playOrToggle;

  // ---------- перетаскивание ----------
  UI.dragTracks = (e, tracks) => {
    V.drag = { tracks };
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('application/x-justify', String(tracks.length));
    const ghost = h('div', { style: { position: 'fixed', top: '-100px', left: '0', padding: '8px 16px', background: '#282828', color: '#fff', borderRadius: '4px', font: '600 14px var(--font)', whiteSpace: 'nowrap' } },
      tracks.length > 1 ? V.nTracks(tracks.length) : `${tracks[0].title} — ${tracks[0].artist}`);
    document.body.append(ghost);
    e.dataTransfer.setDragImage(ghost, 10, 10);
    setTimeout(() => ghost.remove(), 0);
  };
  document.addEventListener('dragend', () => { V.drag = null; document.querySelectorAll('.drop,.drop-before,.drop-after').forEach((el) => el.classList.remove('drop', 'drop-before', 'drop-after')); });

  // ---------- список треков ----------
  // opts: tracks, items, context, playlistId, kind ('playlist'|'liked'|'local'|'list'), cols ('full'|'no-added'|'no-album'|'mini'),
  //       reorder (bool), numbered, onEmpty
  UI.trackList = (opts) => {
    const { tracks, items, context, playlistId, kind = 'list', cols = 'no-added', reorder = false } = opts;
    V.store.see(tracks);
    const root = h('div', { class: `tl ${cols === 'full' ? '' : cols}`, role: 'grid', 'aria-label': 'Треки' });
    const showAdded = cols === 'full';
    const showAlbum = cols !== 'no-album' && cols !== 'mini';
    if (opts.header !== false) {
      root.append(h('div', { class: 'tl-head', role: 'row' },
        h('div', { class: 'c-num' }, '#'), h('div', null, 'Название'),
        showAlbum && h('div', { class: 'c-album' }, 'Источник и альбом'),
        showAdded && h('div', { class: 'c-added' }, 'Дата добавления'),
        h('div'), h('div', { class: 'r', 'data-tip': 'Длительность' }, icon('clock', 16)), h('div')));
    }
    const body = h('div', { role: 'rowgroup' });
    root.append(body);
    const sel = new Set();
    let anchor = -1;
    const rows = [];

    function row(t, i) {
      const lt = V.lib.tracks[t.id] || t;
      const cur = P().isCurrent(t);
      const el = h('div', {
        class: `tr ${cur ? 'playing' : ''} ${lt.src === 'meta' && lt.nomatch && !V.store.matchOf(lt) ? 'dim' : ''}`,
        role: 'row', draggable: 'true', dataset: { i, id: t.id },
      },
      h('div', { class: 'num' },
        cur && P().isPlaying() ? UI.eq(P().state !== 'playing') : h('span', { class: 'n' }, i + 1),
        h('button', { class: 'play', 'aria-label': `Слушать «${t.title}»`, tabindex: -1 }, icon(cur && P().state === 'playing' ? 'pause' : 'play', 16))),
      h('div', { class: 'title-cell' },
        opts.covers !== false && UI.trackThumb(lt),
        h('div', { class: 'ellipsis', style: { minWidth: 0 } },
          h('div', { class: 'tt' }, h('span', null, t.title), t.explicit && h('span', { class: 'explicit', 'data-tip': 'Ненормативная лексика', 'aria-label': 'Ненормативная лексика' }, 'E')),
          h('div', { class: 'ta' }, cols === 'mini' || cols === 'no-album' ? [UI.badge(lt), ' '] : null, h('span', null, t.artist)))),
      showAlbum && h('div', { class: 'alb' }, UI.badge(lt), t.album && h('span', { class: 'ellipsis' }, t.album)),
      showAdded && h('div', { class: 'added ellipsis' }, items && items[i] ? V.relDate(items[i].at) : ''),
      UI.likeBtn(t),
      h('div', { class: 'dur' }, t.duration ? V.fmtTime(t.duration) : '—'),
      h('button', { class: 'icon-btn more', 'aria-label': `Действия с «${t.title}»`, 'data-tip': 'Ещё' }, icon('more', 16)));
      if (sel.has(i)) el.classList.add('sel');
      return el;
    }

    let rendered = 0;
    const CHUNK = 150;
    let sentinel = null;
    let io = null;
    function renderMore() {
      const end = Math.min(tracks.length, rendered + CHUNK);
      const frag = document.createDocumentFragment();
      for (let i = rendered; i < end; i++) { const r = row(tracks[i], i); rows[i] = r; frag.append(r); }
      body.append(frag);
      rendered = end;
      if (rendered < tracks.length) {
        if (!sentinel) {
          sentinel = h('div', { style: { height: '1px' } });
          root.append(sentinel);
          io = new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) renderMore(); }, { rootMargin: '1200px' });
          io.observe(sentinel);
        }
      } else if (sentinel) { io.disconnect(); sentinel.remove(); sentinel = null; }
    }
    renderMore();
    if (!tracks.length && opts.emptyText) root.append(h('div', { class: 'tl-empty' }, opts.emptyText));

    const selTracks = () => [...sel].sort((a, b) => a - b).map((i) => tracks[i]).filter(Boolean);
    function setSel(list) {
      for (const i of sel) rows[i] && rows[i].classList.remove('sel');
      sel.clear();
      for (const i of list) { sel.add(i); rows[i] && rows[i].classList.add('sel'); }
    }
    const play = (i) => {
      const t = tracks[i];
      if (lt(t).src === 'meta' && lt(t).nomatch && !V.store.matchOf(t)) { V.modals.chooseSource(t); return; }
      playOrToggle(tracks, i, context);
    };
    const lt = (t) => V.lib.tracks[t.id] || t;

    // Наведение на строку: заранее готовим поток, чтобы трек стартовал быстрее.
    let hovered = -1;
    body.addEventListener('mouseover', (e) => {
      const r = e.target.closest('.tr');
      const i = r ? Number(r.dataset.i) : -1;
      if (i === hovered) return;
      hovered = i;
      if (i >= 0 && tracks[i]) P().warm(tracks[i]); else P().unwarm();
    });
    body.addEventListener('mouseleave', () => { hovered = -1; P().unwarm(); });
    body.addEventListener('click', (e) => {
      const r = e.target.closest('.tr');
      if (!r) return;
      const i = Number(r.dataset.i);
      if (e.target.closest('.play')) { play(i); return; }
      if (e.target.closest('.more')) {
        if (!sel.has(i)) setSel([i]);
        const b = e.target.closest('.more').getBoundingClientRect();
        UI.trackMenu(selTracks(), { x: b.left, y: b.bottom + 4, alignRight: b.right }, { context, playlistId, kind });
        return;
      }
      if (e.target.closest('.badge') && lt(tracks[i]).nomatch) { V.modals.chooseSource(tracks[i]); return; }
      if (e.target.closest('button')) return;
      if (e.shiftKey && anchor >= 0) {
        const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)];
        setSel(Array.from({ length: b - a + 1 }, (_, k) => a + k));
      } else if (e.ctrlKey || e.metaKey) {
        if (sel.has(i)) { sel.delete(i); r.classList.remove('sel'); } else { sel.add(i); r.classList.add('sel'); }
        anchor = i;
      } else { setSel([i]); anchor = i; }
    });
    body.addEventListener('dblclick', (e) => {
      const r = e.target.closest('.tr');
      if (!r || e.target.closest('button')) return;
      play(Number(r.dataset.i));
    });
    body.addEventListener('contextmenu', (e) => {
      const r = e.target.closest('.tr');
      if (!r) return;
      e.preventDefault();
      const i = Number(r.dataset.i);
      if (!sel.has(i)) { setSel([i]); anchor = i; }
      UI.trackMenu(selTracks(), { x: e.clientX, y: e.clientY }, { context, playlistId, kind });
    });
    body.addEventListener('dragstart', (e) => {
      const r = e.target.closest('.tr');
      if (!r) return;
      const i = Number(r.dataset.i);
      if (!sel.has(i)) { setSel([i]); anchor = i; }
      UI.dragTracks(e, selTracks());
      V.drag.from = { playlistId, reorder };
    });
    if (reorder && playlistId) {
      let over = null;
      body.addEventListener('dragover', (e) => {
        if (!V.drag || !V.drag.from || V.drag.from.playlistId !== playlistId) return;
        const r = e.target.closest('.tr');
        if (!r) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = r.getBoundingClientRect();
        const after = e.clientY > rect.top + rect.height / 2;
        if (over && over !== r) over.classList.remove('drop-before', 'drop-after');
        over = r;
        r.classList.toggle('drop-after', after);
        r.classList.toggle('drop-before', !after);
      });
      body.addEventListener('dragleave', (e) => { const r = e.target.closest('.tr'); if (r && !r.contains(e.relatedTarget)) r.classList.remove('drop-before', 'drop-after'); });
      body.addEventListener('drop', (e) => {
        if (!V.drag || !V.drag.from || V.drag.from.playlistId !== playlistId) return;
        const r = e.target.closest('.tr');
        if (!r) return;
        e.preventDefault();
        const i = Number(r.dataset.i);
        const after = r.classList.contains('drop-after');
        r.classList.remove('drop-before', 'drop-after');
        const ids = V.drag.tracks.map((t) => t.id);
        let beforeIdx = after ? i + 1 : i;
        while (beforeIdx < tracks.length && ids.includes(tracks[beforeIdx].id)) beforeIdx++;
        const beforeId = beforeIdx < tracks.length ? tracks[beforeIdx].id : null;
        V.store.moveInPlaylist(playlistId, ids, beforeId);
      });
    }
    root.tabIndex = -1;
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setSel([]);
      if (e.key === 'Enter' && sel.size) play([...sel][0]);
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size && playlistId) V.store.removeFromPlaylist(playlistId, selTracks().map((t) => t.id));
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); while (rendered < tracks.length) renderMore(); setSel(tracks.map((_, i) => i)); }
    });
    root.refreshRow = (id) => {
      rows.forEach((r, i) => {
        if (!r || tracks[i].id !== id) return;
        const nr = row(tracks[i], i);
        r.replaceWith(nr);
        rows[i] = nr;
      });
    };
    root.markPlaying = () => {
      rows.forEach((r, i) => {
        if (!r) return;
        const cur = P().isCurrent(tracks[i]);
        if (cur || r.classList.contains('playing')) {
          const nr = row(tracks[i], i);
          r.replaceWith(nr);
          rows[i] = nr;
        }
      });
    };
    root.classList.add('track-list');
    return root;
  };
  // Обновление строк при смене трека/лайков/подбора.
  V.bus.on('track', (id) => { for (const tl of document.querySelectorAll('.track-list')) tl.refreshRow && tl.refreshRow(id); });
  let lastMark = '';
  V.bus.on('player', () => {
    const key = `${P().current && P().current.id}|${P().state}`;
    if (key === lastMark) return;
    lastMark = key;
    for (const tl of document.querySelectorAll('.track-list')) tl.markPlaying && tl.markPlaying();
    for (const c of document.querySelectorAll('.card[data-id]')) {
      const cur = P().current && P().current.id === c.dataset.id;
      c.classList.toggle('playing', !!cur);
      const fab = c.querySelector('.fab');
      if (fab) {
        const on = cur && P().isPlaying();
        fab.classList.toggle('playing', !!on);
        V.ppSet(fab, !!on, 22);
      }
    }
  });

  // ---------- меню ----------
  let openMenus = [];
  UI.closeMenus = () => { openMenus.forEach((m) => m.remove()); openMenus = []; document.removeEventListener('mousedown', outside, true); };
  function outside(e) { if (!openMenus.some((m) => m.contains(e.target))) UI.closeMenus(); }
  function buildMenu(items, level) {
    const m = h('div', { class: 'menu', role: 'menu' });
    let subTimer = null;
    for (const it of items) {
      if (!it) continue;
      if (it.sep) { m.append(h('div', { class: 'menu-sep', role: 'separator' })); continue; }
      if (it.label && it.header) { m.append(h('div', { class: 'menu-label' }, it.label)); continue; }
      if (it.el) { m.append(it.el); continue; }
      const b = h('button', { class: `menu-item ${it.on ? 'on' : ''}`, role: 'menuitem', disabled: !!it.disabled },
        it.icon ? icon(it.icon, 16) : it.on !== undefined ? (it.on ? icon('check', 16, 'check') : h('span', { style: { width: '16px' } })) : null,
        h('span', { class: 'lbl' }, it.label),
        it.sub && icon('right', 16, 'chev'));
      if (it.sub) {
        const openSub = () => {
          openMenus.slice(level + 1).forEach((x) => x.remove());
          openMenus = openMenus.slice(0, level + 1);
          const sm = buildMenu(typeof it.sub === 'function' ? it.sub() : it.sub, level + 1);
          layer().append(sm);
          openMenus.push(sm);
          const r = b.getBoundingClientRect();
          place(sm, { x: r.right - 4, y: r.top - 4, flipX: r.left + 4 });
        };
        b.addEventListener('mouseenter', () => { clearTimeout(subTimer); subTimer = setTimeout(openSub, 120); });
        b.addEventListener('click', (e) => { e.stopPropagation(); openSub(); });
      } else {
        b.addEventListener('mouseenter', () => {
          clearTimeout(subTimer);
          subTimer = setTimeout(() => { openMenus.slice(level + 1).forEach((x) => x.remove()); openMenus = openMenus.slice(0, level + 1); }, 150);
        });
        b.addEventListener('click', (e) => { e.stopPropagation(); UI.closeMenus(); it.onClick && it.onClick(); });
      }
      m.append(b);
    }
    m.addEventListener('keydown', (e) => {
      const btns = [...m.querySelectorAll('.menu-item:not(:disabled)')];
      const idx = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (btns[idx + 1] || btns[0]).focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); (btns[idx - 1] || btns[btns.length - 1]).focus(); }
      if (e.key === 'ArrowRight' && document.activeElement && document.activeElement.querySelector('.chev')) document.activeElement.click();
      if (e.key === 'ArrowLeft' && level > 0) { m.remove(); openMenus.pop(); }
    });
    return m;
  }
  function place(m, { x, y, flipX, alignRight }) {
    const w = m.offsetWidth;
    const hh = m.offsetHeight;
    let left = alignRight !== undefined ? alignRight - w : x;
    if (left + w > window.innerWidth - 8) left = flipX !== undefined ? flipX - w : window.innerWidth - w - 8;
    left = Math.max(8, left);
    let top = y;
    if (top + hh > window.innerHeight - 8) top = Math.max(8, window.innerHeight - hh - 8);
    m.style.left = `${left}px`;
    m.style.top = `${top}px`;
  }
  UI.menu = (items, at) => {
    UI.closeMenus();
    V.hideTip();
    const m = buildMenu(items, 0);
    layer().append(m);
    openMenus.push(m);
    place(m, at);
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    const first = m.querySelector('.menu-item:not(:disabled), input');
    if (at.focus !== false && first && first.tagName === 'INPUT') first.focus();
    return m;
  };
  UI.menuAt = (btn, items) => { const r = btn.getBoundingClientRect(); return UI.menu(items, { x: r.left, y: r.bottom + 6 }); };
  window.addEventListener('blur', () => UI.closeMenus());
  window.addEventListener('resize', () => UI.closeMenus());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openMenus.length) { e.stopPropagation(); UI.closeMenus(); } }, true);
  document.addEventListener('scroll', (e) => { if (!openMenus.some((m) => m === e.target || m.contains(e.target))) UI.closeMenus(); }, true);

  // Подменю «Добавить в плейлист».
  UI.playlistSub = (tracks) => () => {
    const items = [{ label: 'Новый плейлист', icon: 'plus', onClick: () => { const pl = V.store.createPlaylist({ tracks }); V.toast(`Создан плейлист «${pl.name}»`, { type: 'ok' }); } }];
    const pls = [...V.lib.playlists].sort((a, b) => (V.lib.recent[`pl:${b.id}`] || b.updated || 0) - (V.lib.recent[`pl:${a.id}`] || a.updated || 0));
    if (pls.length) items.push({ sep: true });
    for (const p of pls.slice(0, 30)) items.push({ label: p.name, onClick: () => V.store.addToPlaylist(p.id, tracks) });
    return items;
  };

  // Контекстное меню трека(ов).
  UI.trackMenu = (tracks, at, { context, playlistId, kind } = {}) => {
    if (!tracks.length) return;
    const one = tracks.length === 1 ? tracks[0] : null;
    const lt = one ? V.lib.tracks[one.id] || one : null;
    const allLiked = tracks.every((t) => V.store.isLiked(t.id));
    const playable = one ? (one.src === 'meta' ? V.store.matchOf(one) : one) : null;
    const items = [
      { label: 'Добавить в очередь', icon: 'queueAdd', onClick: () => P().enqueue(tracks) },
      { label: 'Воспроизвести следующим', icon: 'playNext', onClick: () => P().playNext(tracks) },
      { sep: true },
      { label: 'Добавить в плейлист', icon: 'playlistAdd', sub: UI.playlistSub(tracks) },
      allLiked
        ? { label: 'Удалить из «Любимых треков»', icon: 'heartFill', onClick: () => V.store.like(tracks, false) }
        : { label: 'Добавить в «Любимые треки»', icon: 'heart', onClick: () => V.store.like(tracks, true) },
      playlistId && { label: tracks.length > 1 ? 'Удалить из этого плейлиста' : 'Удалить из этого плейлиста', icon: 'trash', onClick: () => V.store.removeFromPlaylist(playlistId, tracks.map((t) => t.id)) },
      kind === 'local' && { label: 'Убрать из «Локальных файлов»', icon: 'trash', onClick: () => V.store.removeLocal(tracks.map((t) => t.id)) },
      one && { sep: true },
      one && lt.src !== 'local' && lt.src !== 'url' && { label: lt.src === 'meta' ? 'Выбрать источник…' : 'Найти в других источниках…', icon: 'swap', onClick: () => V.modals.chooseSource(one) },
      one && playable && playable.link && { label: `Открыть на сайте ${V.srcInfo(playable).name}`, icon: 'external', onClick: () => V.api('openExternal', { url: playable.link }) },
      one && lt.src === 'meta' && lt.link && { label: `Открыть в ${V.srcInfo(lt).name}`, icon: 'external', onClick: () => V.api('openExternal', { url: lt.link }) },
      one && lt.src === 'local' && { label: 'Показать в папке', icon: 'folder', onClick: () => V.api('showInFolder', { path: lt.path }) },
      one && (playable || lt).link && { label: 'Копировать ссылку', icon: 'copy', onClick: () => { V.api('copyText', { text: (playable || lt).link }); V.toast('Ссылка скопирована'); } },
      one && { label: 'Искать похожее', icon: 'search', onClick: () => V.go('search', { q: one.artist.split(',')[0] }) },
      one && V.wave && { label: 'Моя волна по треку', icon: 'wave', onClick: () => V.wave.startFrom(one) },
      V.analysis && { label: 'Настроение', icon: 'mood', sub: () => moodItems(tracks) },
      one && V.wave && V.wave.isWave() && P().isCurrent(one) && { label: 'Не нравится', icon: 'thumbDown', onClick: () => V.wave.dislike(one) },
    ];
    return UI.menu(items.filter(Boolean), at);
  };
  // Ручная отметка настроения (для фильтра в «Любимых» и «Моей волны»).
  function moodItems(tracks) {
    const AN = V.analysis;
    const one = tracks.length === 1 ? tracks[0] : null;
    const manual = one ? AN.manualMood(one) : null;
    const auto = one && !manual ? AN.moodOf(one) : null;
    return [
      { label: one ? 'Настроение трека' : `Настроение: ${V.nTracks(tracks.length)}`, header: true },
      ...AN.MOODS.map((m) => ({ label: auto === m.id ? `${m.name} — по звуку` : m.name, on: manual === m.id || auto === m.id, onClick: () => { AN.setMood(tracks, m.id); V.toast(`Настроение: ${m.name}`, { type: 'ok' }); } })),
      { sep: true },
      { label: 'Определять по звуку', on: !manual && !!one, disabled: !!one && !manual, onClick: () => AN.setMood(tracks, null) },
    ];
  }
  V.moodMenu = (tracks, btn) => UI.menuAt(btn, moodItems(tracks));

  // ---------- модальные окна ----------
  const modals = [];
  UI.modal = ({ title, body, foot, wide = false, onClose, label } = {}) => {
    UI.closeMenus();
    const bd = h('div', { class: 'backdrop' });
    const bodyEl = h('div', { class: 'modal-body' }, body);
    const footEl = h('div', { class: 'modal-foot' }, foot);
    const m = h('div', { class: `modal ${wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label || title },
      h('div', { class: 'modal-head' }, h('h2', null, title), h('button', { class: 'icon-btn', 'aria-label': 'Закрыть', 'data-tip': 'Закрыть', onclick: () => close() }, icon('close'))),
      bodyEl, footEl);
    if (!foot) { footEl.style.display = 'none'; bodyEl.classList.add('pad-b'); }
    bd.append(m);
    layer().append(bd);
    let downOnBd = false;
    bd.addEventListener('mousedown', (e) => { downOnBd = e.target === bd; });
    bd.addEventListener('mouseup', (e) => { if (downOnBd && e.target === bd) close(); downOnBd = false; });
    const prevFocus = document.activeElement;
    const api = {
      el: m, body: bodyEl,
      setBody: (...kids) => { V.clear(bodyEl); V.add(bodyEl, kids); },
      setFoot: (...kids) => { V.clear(footEl); V.add(footEl, kids); const has = kids.flat().filter(Boolean).length > 0; footEl.style.display = has ? '' : 'none'; bodyEl.classList.toggle('pad-b', !has); },
      close,
      closed: false,
    };
    function close() {
      if (api.closed) return;
      api.closed = true;
      // Плавное закрытие: окно чуть уменьшается и растворяется. Клики сквозь него уже проходят.
      bd.classList.add('closing');
      bd.setAttribute('inert', '');
      bd.setAttribute('aria-hidden', 'true');
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) bd.remove();
      else setTimeout(() => bd.remove(), 200);
      const i = modals.indexOf(api);
      if (i >= 0) modals.splice(i, 1);
      onClose && onClose();
      if (prevFocus && document.contains(prevFocus)) try { prevFocus.focus(); } catch {}
    }
    modals.push(api);
    setTimeout(() => { const f = m.querySelector('input:not([type=checkbox]), textarea') || m.querySelector('.modal-foot .btn-primary, .modal-foot .btn-white'); if (f) f.focus(); }, 30);
    return api;
  };
  UI.topModal = () => modals[modals.length - 1] || null;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modals.length && !openMenus.length) { e.preventDefault(); modals[modals.length - 1].close(); } });
  UI.confirm = ({ title, text, ok = 'Удалить', danger = true }) => new Promise((resolve) => {
    let res = false;
    const md = UI.modal({
      title, body: h('p', { class: 'muted', style: { margin: '0 0 8px', fontSize: '15px' } }, text),
      foot: [h('button', { class: 'btn btn-ghost', onclick: () => md.close() }, 'Отмена'), h('button', { class: `btn ${danger ? 'btn-primary' : 'btn-white'}`, onclick: () => { res = true; md.close(); } }, ok)],
      onClose: () => resolve(res),
    });
  });

  // ---------- ползунок ----------
  UI.slider = ({ value = 0, onInput, onCommit, label, step = 0.05, format } = {}) => {
    const fill = h('div', { class: 'fill' });
    const buf = h('div', { class: 'buf' });
    const knob = h('div', { class: 'knob' });
    const el = h('div', { class: 'slider', role: 'slider', tabindex: 0, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('div', { class: 'rail' }, buf, fill), knob);
    let v = value;
    let dragging = false;
    const paint = (x) => { el.style.setProperty('--p', `${(x * 100).toFixed(3)}%`); el.setAttribute('aria-valuenow', Math.round(x * 100)); if (format) el.setAttribute('aria-valuetext', format(x)); };
    const fromEvent = (e) => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      el.setPointerCapture(e.pointerId);
      el.classList.add('drag');
      v = fromEvent(e); paint(v); onInput && onInput(v);
    });
    el.addEventListener('pointermove', (e) => { if (!dragging) return; v = fromEvent(e); paint(v); onInput && onInput(v); });
    const end = () => { if (!dragging) return; dragging = false; el.classList.remove('drag'); onCommit && onCommit(v); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', (e) => {
      let d = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') d = step;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') d = -step;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      v = Math.max(0, Math.min(1, v + d)); paint(v); onInput && onInput(v); onCommit && onCommit(v);
    });
    paint(v);
    return {
      el,
      set: (x) => { if (!dragging) { v = Math.max(0, Math.min(1, x || 0)); paint(v); } },
      buffer: (x) => { buf.style.width = `${Math.max(0, Math.min(1, x)) * 100}%`; },
      get dragging() { return dragging; },
    };
  };

  UI.switch = (on, onChange, label) => {
    const b = h('button', { class: `switch ${on ? 'on' : ''}`, role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label });
    b.addEventListener('click', () => { const nv = !b.classList.contains('on'); b.classList.toggle('on', nv); b.setAttribute('aria-checked', nv ? 'true' : 'false'); onChange(nv); });
    return b;
  };
})();
