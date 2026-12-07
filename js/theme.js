'use strict';
// Стиль оформления: «Классический» (тёмный, как Spotify) или «Liquid Glass» — полупрозрачные стеклянные панели
// с размытием, бликами по краю и мягкими цветными пятнами позади, которые подстраиваются под обложку трека.
(() => {
  const V = window.V;
  const { h } = V;
  const T = (V.theme = {});
  T.LIST = [
    { id: 'classic', name: 'Классический', d: 'Тёмный, как раньше.' },
    { id: 'glass', name: 'Liquid Glass', d: 'Стеклянные панели с размытием и бликами, фон за ними меняет цвет вслед за обложкой. Со своим фоном (ниже) выглядит ещё лучше.' },
  ];
  const cur = () => (T.LIST.some((x) => x.id === V.settings.theme) ? V.settings.theme : 'classic');
  T.current = cur;

  T.apply = () => {
    const glass = cur() === 'glass';
    document.body.classList.toggle('theme-glass', glass);
    // Кнопки окна Windows поверх стекла — прозрачные; со своим фоном bg.js делает то же самое.
    V.api('titleBar', { transparent: glass || document.body.classList.contains('has-bg') }).catch(() => {});
    if (glass) tint();
  };
  T.set = (id) => {
    V.settings.theme = id;
    V.store.saveSettings();
    T.apply();
    V.bus.emit('theme');
  };

  // Цвета пятен за стеклом — от обложки текущего трека.
  let lastCover = '';
  async function tint() {
    if (cur() !== 'glass') return;
    const t = V.player && V.player.current;
    const cover = t ? V.coverOf(t) : '';
    if (cover === lastCover) return;
    lastCover = cover;
    const root = document.documentElement.style;
    let rgb = null;
    try { rgb = cover ? await V.coverColor(cover) : null; } catch {}
    if (cover !== lastCover) return;
    if (rgb) root.setProperty('--amb1', `rgb(${rgb.join(',')})`);
    else root.removeProperty('--amb1');
  }
  V.bus.on('np', () => tint());
  V.bus.on('track-change', () => tint());

  T.row = (row) => {
    const box = h('div');
    const render = () => {
      V.clear(box);
      const c = cur();
      box.append(row('Стиль', (T.LIST.find((x) => x.id === c) || T.LIST[0]).d,
        h('div', { class: 'eq-seg' }, T.LIST.map((x) => h('button', { class: `seg-b ${c === x.id ? 'on' : ''}`, onclick: () => { T.set(x.id); render(); } }, x.name)))));
    };
    render();
    return box;
  };

  V.bus.on('ready', () => T.apply());
})();
