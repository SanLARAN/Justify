'use strict';
// Свой фон приложения: картинка (JPG, PNG, WEBP, GIF) или видео (MP4, WEBM) под интерфейсом.
(() => {
  const V = window.V;
  const { h } = V;
  const B = (V.bg = {});
  const DEF = { url: null, kind: null, name: '', dim: 0.45, blur: 0, glass: 0.35 };
  B.IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'];
  B.VIDEO = ['mp4', 'webm', 'm4v', 'mov'];

  B.state = () => {
    let b = V.settings.bg;
    if (!b || typeof b !== 'object') b = V.settings.bg = { ...DEF };
    for (const k of Object.keys(DEF)) if (b[k] === undefined) b[k] = DEF[k];
    return b;
  };

  let layer = null;
  let media = null;
  let curUrl = null;
  let titleTransparent = null;
  const setTitleBar = (on) => {
    if (titleTransparent === on) return;
    titleTransparent = on;
    V.api('titleBar', { transparent: on || document.body.classList.contains('theme-glass') }).catch(() => {});
  };

  function playVideo() {
    if (!media || media.tagName !== 'VIDEO') return;
    if (document.hidden) media.pause();
    else media.play().catch(() => {});
  }
  document.addEventListener('visibilitychange', playVideo);

  B.apply = () => {
    const b = B.state();
    const root = document.documentElement.style;
    const on = !!b.url;
    document.body.classList.toggle('has-bg', on);
    root.setProperty('--bg-dim', String(Math.max(0, Math.min(0.95, b.dim))));
    root.setProperty('--bg-blur', `${Math.max(0, Math.min(60, b.blur))}px`);
    root.setProperty('--bg-scale', b.blur > 0 ? String(1 + Math.min(60, b.blur) / 400 + 0.02) : '1');
    root.setProperty('--glass', String(Math.max(0, Math.min(1, 1 - b.glass))));
    if (!on) {
      if (layer) { layer.remove(); layer = null; media = null; curUrl = null; }
      setTitleBar(false);
      return;
    }
    if (!layer) { layer = h('div', { class: 'bg-layer', 'aria-hidden': 'true' }); document.body.prepend(layer); }
    if (curUrl !== b.url) {
      curUrl = b.url;
      V.clear(layer);
      const onErr = () => {
        if (curUrl !== b.url) return;
        console.warn('Не удалось загрузить фон', b.url);
        V.toast('Не удалось загрузить фон — файл недоступен или повреждён', { type: 'err' });
        B.remove();
      };
      if (b.kind === 'video') {
        media = document.createElement('video');
        media.className = 'bg-media';
        media.muted = true;
        media.defaultMuted = true;
        media.loop = true;
        media.playsInline = true;
        media.preload = 'auto';
        media.disablePictureInPicture = true;
        media.setAttribute('muted', '');
        media.addEventListener('error', onErr);
        media.src = b.url;
        playVideo();
      } else {
        media = document.createElement('img');
        media.className = 'bg-media';
        media.alt = '';
        media.decoding = 'async';
        media.addEventListener('error', onErr);
        media.src = b.url;
      }
      layer.append(media, h('div', { class: 'bg-dim' }));
    }
    setTitleBar(true);
  };

  B.set = (patch) => {
    Object.assign(B.state(), patch);
    B.apply();
    V.store.saveSettings();
    V.bus.emit('bg');
  };
  async function use(p) {
    const r = await p;
    if (!r) return false;
    B.set({ url: r.url, kind: r.kind, name: r.name });
    return true;
  }
  B.pick = async () => {
    try { if (await use(V.api('pickBackground'))) V.toast('Фон обновлён', { type: 'ok' }); } catch (e) { V.toast(e.message, { type: 'err' }); }
  };
  B.fromPath = async (path) => {
    try { if (await use(V.api('backgroundFromPath', { path }))) V.toast('Фон обновлён', { type: 'ok', action: V.route.name !== 'settings' ? { label: 'Настроить', fn: () => V.go('settings', { section: 'look' }) } : null }); } catch (e) { V.toast(e.message, { type: 'err' }); }
  };
  B.remove = () => {
    B.set({ url: null, kind: null, name: '' });
    V.api('removeBackground').catch(() => {});
  };
  B.extOf = (p) => (/\.([a-z0-9]+)$/i.exec(String(p || '')) || [])[1]?.toLowerCase() || '';
  B.isImage = (p) => B.IMAGE.includes(B.extOf(p));
  B.isVideo = (p) => B.VIDEO.includes(B.extOf(p));

  // Миниатюра для настроек.
  B.preview = () => {
    const b = B.state();
    const box = h('div', { class: `bg-prev ${b.url ? '' : 'empty'}` });
    if (!b.url) box.append(V.icon('image', 28));
    else if (b.kind === 'video') {
      const v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.src = b.url;
      v.play().catch(() => {});
      box.append(v);
    } else box.append(h('img', { src: b.url, alt: '' }));
    return box;
  };
})();
