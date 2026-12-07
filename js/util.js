'use strict';
// Общие утилиты интерфейса: DOM, иконки, форматирование, события.
(() => {
  const V = (window.V = window.V || {});

  // ---------- события ----------
  const handlers = new Map();
  V.bus = {
    on(name, fn) { if (!handlers.has(name)) handlers.set(name, new Set()); handlers.get(name).add(fn); return () => handlers.get(name).delete(fn); },
    emit(name, data) { const s = handlers.get(name); if (s) for (const fn of [...s]) { try { fn(data); } catch (e) { console.error(name, e); } } },
  };

  // ---------- вызовы основного процесса ----------
  V.api = async (method, args) => {
    const r = await window.native.call(method, args);
    if (r && r.error) throw new Error(r.error);
    return r ? r.ok : undefined;
  };
  window.native.on((name, payload) => V.bus.emit(`native:${name}`, payload));

  // ---------- DOM ----------
  const SVGNS = 'http://www.w3.org/2000/svg';
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') { for (const s in v) { if (s.startsWith('--')) el.style.setProperty(s, v[s]); else el.style[s] = v[s]; } }
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'indeterminate') el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    for (const k of kids) {
      if (k === null || k === undefined || k === false || k === true) continue;
      if (Array.isArray(k)) add(el, k);
      else el.append(k instanceof Node ? k : String(k));
    }
    return el;
  }
  V.h = h;
  V.add = add;
  V.$ = (s, r = document) => r.querySelector(s);
  V.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  V.clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  // ---------- иконки (Material, 24×24) ----------
  const P = {
    home: 'M12 5.69l5 4.5V18h-2v-6H9v6H7v-7.81l5-4.5M12 3L2 12h3v8h6v-6h2v6h6v-8h3L12 3z',
    homeFill: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
    search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
    library: 'M4 3h2v18H4zM9 3h2v18H9zM14.4 3.9l1.9-.62 5.25 16.17-1.9.62z',
    browse: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15.5 13a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z',
    plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
    play: 'M8 5.14v13.72a1 1 0 0 0 1.5.86l11.04-6.86a1 1 0 0 0 0-1.72L9.5 4.28A1 1 0 0 0 8 5.14z',
    pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
    next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
    prev: 'M6 6h2v12H6zm3.5 6l8.5 6V6z',
    shuffle: 'M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
    repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
    repeatOne: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z',
    heart: 'M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z',
    heartFill: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
    volHigh: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
    volLow: 'M18.5 12A4.5 4.5 0 0 0 16 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z',
    volMute: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z',
    queue: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18A3 3 0 0 0 16 14a3 3 0 1 0 3 3V8h3V6h-5z',
    mic: 'M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z',
    nowPlaying: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H5V5h14v14zM10 8v8l6-4z',
    more: 'M6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm12 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm-6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    left: 'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z',
    right: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
    down: 'M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z',
    up: 'M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z',
    settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z',
    link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
    folder: 'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
    note: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z',
    clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
    check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
    tune: 'M5 3h2v9H5zM3 12h6v3.5H3zM5 15.5h2V21H5zM11 3h2v3h-2zM9 6h6v3.5H9zM11 9.5h2V21h-2zM17 3h2v8h-2zM15 11h6v3.5h-6zM17 14.5h2V21h-2z',
    image: 'M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2zM8.5 13.5l2.5 3 3.5-4.5 4.5 6H5l3.5-4.5z',
    bolt: 'M11 21h-1l1-7H7.5c-.88 0-.33-.75-.31-.78C8.48 10.94 10.42 7.54 13.01 3h1l-1 7h3.51c.4 0 .62.19.4.66C12.97 17.55 11 21 11 21z',
    trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
    edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
    external: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
    download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
    upload: 'M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z',
    refresh: 'M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
    info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
    warn: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
    error: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z',
    okCircle: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
    sort: 'M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z',
    list: 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z',
    playlistAdd: 'M14 10H2v2h12v-2zm0-4H2v2h12V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM2 16h8v-2H2v2z',
    queueAdd: 'M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z',
    playNext: 'M4 6h10v2H4zm0 4h10v2H4zm0 4h6v2H4zm12-4v4h-3l4 5 4-5h-3v-4z',
    copy: 'M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z',
    swap: 'M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z',
    import: 'M19 3H5a2 2 0 0 0-2 2v4h2V5h14v14H5v-4H3v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-8.01 13l1.41 1.41L17.81 12l-5.41-5.41-1.41 1.41L14 11H3v2h11l-3.01 3z',
    collapse: 'M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6 1.41-1.41zM4 6h2v12H4z',
    expand: 'M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41zM18 6h2v12h-2z',
    history: 'M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.95 8.95 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
    image: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
    fire: 'M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z',
    sparkle: 'M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z',
    keyboard: 'M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z',
    cloud: 'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z',
    eq: 'M7 18h2V6H7v12zm4 4h2V2h-2v20zm-8-8h2v-4H3v4zm12 4h2V6h-2v12zm4-8v4h2v-4h-2z',
    sun: 'M6.76 4.84l-1.8-1.79-1.41 1.41 1.79 1.79 1.42-1.41zM4 10.5H1v2h3v-2zm9-9.95h-2V3.5h2V.55zm7.45 3.91l-1.41-1.41-1.79 1.79 1.41 1.41 1.79-1.79zm-3.21 13.7l1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4zM20 10.5v2h3v-2h-3zm-8-5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm-1 16.95h2V19.5h-2v2.95zm-7.45-3.91l1.41 1.41 1.79-1.8-1.41-1.41-1.79 1.8z',
    drop: 'M12 2.2c-5.2 4.5-7.8 8.4-7.8 11.7 0 4.9 3.7 8 7.8 8s7.8-3.1 7.8-8c0-3.3-2.6-7.2-7.8-11.7z',
    thumbUp: 'M9 21h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.58 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2zM1 21h4V9H1v12z',
    thumbDown: 'M15 3H6c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z',
    mood: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z',
    dj: 'M2 12a6.5 6.5 0 1 0 13 0A6.5 6.5 0 1 0 2 12zm1.9 0a4.6 4.6 0 1 1 9.2 0 4.6 4.6 0 1 1-9.2 0zM9 12a6.5 6.5 0 1 0 13 0A6.5 6.5 0 1 0 9 12zm1.9 0a4.6 4.6 0 1 1 9.2 0 4.6 4.6 0 1 1-9.2 0z',
    wave: 's:M2 12c1.6 0 1.9-5 3.6-5s1.9 10 3.6 10 1.9-10 3.6-10 1.9 10 3.6 10 1.9-5 3.6-5',
    island: 'M8 7h8a5 5 0 0 1 0 10H8A5 5 0 0 1 8 7zm8.5 3.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z',
    grip: 'M9 4.5a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm6 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM9 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm6 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM9 16.3a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm6 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z',
    rocket: 'M12 2.5s4.5 2 4.5 8.5c0 1.6-.3 3-.8 4.2l2.3 2.3V21l-3.5-1.8h-5L6 21v-3.5l2.3-2.3c-.5-1.2-.8-2.6-.8-4.2 0-6.5 4.5-8.5 4.5-8.5zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    fs: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
  };
  const svgCache = new Map();
  V.icon = (name, size = 24, cls = '') => {
    const key = `${name}|${size}|${cls}`;
    let tpl = svgCache.get(key);
    if (!tpl) {
      tpl = document.createElementNS(SVGNS, 'svg');
      tpl.setAttribute('viewBox', '0 0 24 24');
      tpl.setAttribute('width', size);
      tpl.setAttribute('height', size);
      tpl.setAttribute('aria-hidden', 'true');
      tpl.setAttribute('class', `ic ${cls}`.trim());
      const p = document.createElementNS(SVGNS, 'path');
      const d = P[name] || P.note;
      // «s:» — значок рисуется линией, а не заливкой.
      if (d.startsWith('s:')) { p.setAttribute('d', d.slice(2)); p.setAttribute('style', 'fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round'); } else p.setAttribute('d', d);
      tpl.appendChild(p);
      svgCache.set(key, tpl);
    }
    return tpl.cloneNode(true);
  };
  // «Слушать / Пауза» одним значком: треугольник плавно перетекает в две полоски и обратно.
  // Форма задаётся CSS-свойством d (см. .pp-ic в styles.css), атрибут — запасной вариант.
  const PP = {
    pp1: ['M8.5 5.5L13.8 8.75L13.8 15.25L8.5 18.5Z', 'M6.8 5.5L9.6 5.5L9.6 18.5L6.8 18.5Z'],
    pp2: ['M13.8 8.75L19.1 12L19.1 12L13.8 15.25Z', 'M14.4 5.5L17.2 5.5L17.2 18.5L14.4 18.5Z'],
  };
  V.ppIcon = (on = false, size = 24) => {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size);
    s.setAttribute('height', size);
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', `ic pp-ic${on ? ' on' : ''}`);
    for (const c of ['pp1', 'pp2']) {
      const p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('class', c);
      p.setAttribute('d', PP[c][on ? 1 : 0]);
      s.appendChild(p);
    }
    return s;
  };
  V.ppSet = (btn, on, size = 24) => {
    const s = btn && btn.querySelector(':scope > .pp-ic');
    if (!s) { if (btn) btn.replaceChildren(V.ppIcon(on, size)); return; }
    if (s.classList.contains('on') === !!on) return;
    s.classList.toggle('on', !!on);
    for (const p of s.children) p.setAttribute('d', PP[p.getAttribute('class')][on ? 1 : 0]);
  };
  V.logoMark = (size = 18) => {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size);
    s.setAttribute('height', size);
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<rect x="3" y="9" width="3" height="6" rx="1.5"/><rect x="8" y="5" width="3" height="14" rx="1.5"/><rect x="13" y="7.5" width="3" height="9" rx="1.5"/><rect x="18" y="10" width="3" height="4" rx="1.5"/>';
    s.setAttribute('fill', 'currentColor');
    return s;
  };

  // ---------- форматирование ----------
  V.fmtTime = (sec) => {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = String(sec % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  };
  V.plural = (n, forms) => {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  };
  V.nTracks = (n) => `${n.toLocaleString('ru-RU')} ${V.plural(n, ['трек', 'трека', 'треков'])}`;
  V.fmtTotal = (sec) => {
    sec = Math.round(sec || 0);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h) return `${h} ч ${m} мин`;
    if (m) return `${m} мин ${sec % 60} с`;
    return `${sec} с`;
  };
  const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
  V.relDate = (ts) => {
    if (!ts) return '';
    const d = Date.now() - ts;
    const day = 864e5;
    if (d < 60e3) return 'только что';
    if (d < 3600e3) { const m = Math.floor(d / 60e3); return `${m} ${V.plural(m, ['минуту', 'минуты', 'минут'])} назад`; }
    if (d < day) { const hh = Math.floor(d / 3600e3); return `${hh} ${V.plural(hh, ['час', 'часа', 'часов'])} назад`; }
    if (d < 2 * day) return 'вчера';
    if (d < 7 * day) { const n = Math.floor(d / day); return `${n} ${V.plural(n, ['день', 'дня', 'дней'])} назад`; }
    if (d < 30 * day) { const n = Math.floor(d / (7 * day)); return `${n} ${V.plural(n, ['неделю', 'недели', 'недель'])} назад`; }
    return dateFmt.format(new Date(ts));
  };
  V.greeting = () => {
    const hr = new Date().getHours();
    if (hr >= 5 && hr < 12) return 'Доброе утро';
    if (hr >= 12 && hr < 18) return 'Добрый день';
    if (hr >= 18 && hr < 23) return 'Добрый вечер';
    return 'Доброй ночи';
  };
  V.uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  V.debounce = (fn, ms) => { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(t); fn(...a); }; d.cancel = () => clearTimeout(t); return d; };
  V.norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
  V.coll = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  V.isUrlLike = (s) => /^\s*(https?:\/\/|www\.)\S+$/i.test(s) || /^\s*(?:[a-z0-9-]+\.)+(?:ru|com|net|be|co|fm|me|io|link|fi|cc|org|app|page\.link)\/\S*\s*$/i.test(s);

  // ---------- источники ----------
  V.SOURCES = {
    zaycev: { name: 'Зайцев.нет', short: 'Зайцев', color: '#3d8cf0', letter: 'З', desc: 'Русская и зарубежная музыка в MP3 до 320 кбит/с. Быстро и без регистрации.' },
    soundcloud: { name: 'SoundCloud', short: 'SoundCloud', color: '#ff5500', letter: 'SC', desc: 'Миллионы треков, ремиксов и независимых артистов.' },
    youtube: { name: 'YouTube Music', short: 'YouTube', color: '#ff3b3b', letter: 'YT', desc: 'Почти любой трек. Для воспроизведения используется встроенный yt-dlp — первый запуск чуть дольше.' },
    audius: { name: 'Audius', short: 'Audius', color: '#cc0fe0', letter: 'Au', desc: 'Открытая платформа независимых музыкантов, всё бесплатно.' },
    local: { name: 'Локальный файл', short: 'Файл', color: '#9a9a9a' },
    url: { name: 'Ссылка', short: 'Ссылка', color: '#9a9a9a' },
    web: { name: 'Интернет', short: 'Интернет', color: '#2bb3a6' },
  };
  V.ORIGINS = {
    yandex: { name: 'Яндекс Музыка', color: '#ffcc00' },
    spotify: { name: 'Spotify', color: '#1ed760' },
    deezer: { name: 'Deezer', color: '#a238ff' },
    soundcloud: { name: 'SoundCloud', color: '#ff5500' },
    text: { name: 'Текст', color: '#9a9a9a' },
    ytmusic: { name: 'YouTube Music', color: '#ff3b3b' },
  };
  V.srcInfo = (t) => {
    if (!t) return V.SOURCES.url;
    if (t.src === 'meta') return V.ORIGINS[t.origin] || { name: 'Импорт', color: '#9a9a9a' };
    return V.SOURCES[t.src] || V.SOURCES.url;
  };

  // ---------- цвет обложки ----------
  const colorCache = new Map();
  function lum([r, g, b]) {
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  V.darken = (rgb, maxL = 0.12) => {
    let c = rgb.slice();
    for (let i = 0; i < 24 && lum(c) > maxL; i++) c = c.map((x) => x * 0.9);
    return `rgb(${c.map((x) => Math.round(x)).join(',')})`;
  };
  V.coverColor = async (url) => {
    if (!url) return null;
    if (colorCache.has(url)) return colorCache.get(url);
    const p = (async () => {
      const data = await V.api('imageData', { url });
      if (!data) return null;
      const img = new Image();
      img.src = data;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 24, 24);
      const px = ctx.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < px.length; i += 4) {
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
        const sat = mx ? (mx - mn) / mx : 0;
        const wt = 0.15 + sat * sat * 2 + (mx > 40 && mx < 240 ? 0.3 : 0);
        r += R * wt; g += G * wt; b += B * wt; w += wt;
      }
      let rgb = [r / w, g / w, b / w];
      // Немного усиливаем насыщенность, чтобы фон не был серым.
      const avg = (rgb[0] + rgb[1] + rgb[2]) / 3;
      rgb = rgb.map((x) => Math.max(0, Math.min(255, avg + (x - avg) * 1.35)));
      return rgb;
    })().catch(() => null);
    colorCache.set(url, p);
    return p;
  };
  V.hashColor = (s) => {
    let x = 0;
    for (const ch of String(s || '')) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
    const hue = x % 360;
    return `hsl(${hue} 45% 28%)`;
  };

  // ---------- всплывающие уведомления ----------
  V.toast = (text, opts = {}) => {
    const box = document.getElementById('toasts');
    const icon = opts.type === 'err' ? 'error' : opts.type === 'ok' ? 'okCircle' : opts.type === 'info' ? 'info' : null;
    const el = h('div', { class: `toast ${opts.type || ''}` }, icon && V.icon(icon, 20), h('span', null, text),
      opts.action && h('button', { class: 'act', onclick: () => { opts.action.fn(); close(); } }, opts.action.label));
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    let closed = false;
    function close() { if (closed) return; closed = true; el.classList.add('out'); setTimeout(() => el.remove(), 220); }
    setTimeout(close, opts.ms || (opts.type === 'err' ? 6000 : 3200));
    return close;
  };

  // ---------- подсказки ----------
  let tipTimer = null;
  let tipEl = null;
  const tip = () => document.getElementById('tooltip');
  function showTip(target) {
    const text = target.getAttribute('data-tip');
    if (!text) return;
    const t = tip();
    t.textContent = text;
    t.classList.add('show');
    const r = target.getBoundingClientRect();
    const tw = t.offsetWidth;
    const th = t.offsetHeight;
    let top = r.top - th - 8;
    if (top < 4) top = r.bottom + 8;
    let left = r.left + r.width / 2 - tw / 2;
    left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
    t.style.top = `${top}px`;
    t.style.left = `${left}px`;
  }
  function hideTip() { clearTimeout(tipTimer); tipEl = null; const t = tip(); if (t) t.classList.remove('show'); }
  document.addEventListener('mouseover', (e) => {
    if (e.buttons) { if (tipEl) hideTip(); return; }
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (el === tipEl) return;
    hideTip();
    if (!el) return;
    tipEl = el;
    tipTimer = setTimeout(() => { if (tipEl === el && document.contains(el)) showTip(el); }, 450);
  });
  document.addEventListener('mousedown', hideTip, true);
  document.addEventListener('wheel', hideTip, { passive: true, capture: true });
  V.hideTip = hideTip;
})();
