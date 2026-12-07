'use strict';
// Текст песни: перевод на русский под каждой строкой и «Поделиться строкой» — картинка с обложкой
// и выбранными строками (1080×1350, удобно для мессенджеров и историй), в буфер обмена или в файл.
// Перевод — main/translate.js (Google, запасной MyMemory), каждая песня переводится один раз.
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const LX = (V.lyricsX = {});
  const P = () => V.player;

  // ---------- перевод ----------
  const trCache = new Map(); // track.id → Promise<{ lines, same, provider } | { error }>
  LX.translate = (t, lines) => {
    if (trCache.has(t.id)) return trCache.get(t.id);
    const p = V.api('lyricsTranslate', { track: V.store.clean(t), lines }).catch((e) => ({ error: e.message }));
    trCache.set(t.id, p);
    p.then((r) => { if (r && r.error) trCache.delete(t.id); });
    return p;
  };
  const trOn = () => V.settings.lyricsTranslate === true;

  // Подключить к странице текста: панель кнопок, перевод под строками, меню строк.
  // lineEls — элементы строк (по одной на строку текста), texts — их текст.
  LX.attach = (box, t, lineEls, texts, { after } = {}) => {
    const trBtn = h('button', { class: `lyr-tool ${trOn() ? 'on' : ''}`, 'aria-pressed': trOn() ? 'true' : 'false', 'data-tip': 'Перевод на русский под каждой строкой' }, icon('swap', 16), h('span', null, 'Перевод'));
    const shareBtn = h('button', { class: 'lyr-tool', 'data-tip': 'Картинка с обложкой и строкой — отправить друзьям' }, icon('upload', 16), h('span', null, 'Поделиться'));
    const note = h('span', { class: 'lyr-note', 'aria-live': 'polite' });
    const bar = h('div', { class: 'lyr-bar' }, trBtn, shareBtn, note);
    (after || box.firstChild) ? (after || box.firstChild).after(bar) : box.prepend(bar);
    const cur = () => {
      const now = P().time();
      let idx = -1;
      lineEls.forEach((e, i) => { if (e.dataset.t !== undefined && Number(e.dataset.t) <= now + 0.25) idx = i; });
      return Math.max(0, idx);
    };
    shareBtn.addEventListener('click', () => LX.share(t, texts, cur()));

    let shown = false;
    const clear = () => { box.querySelectorAll('.lyr-tr').forEach((x) => x.remove()); shown = false; };
    const show = async () => {
      if (shown) return;
      trBtn.classList.add('busy');
      note.textContent = 'Переводим…';
      const r = await LX.translate(t, texts);
      trBtn.classList.remove('busy');
      if (!box.isConnected || !trOn()) { note.textContent = ''; return; }
      if (r.error) { note.textContent = r.error; return; }
      if (r.same) { note.textContent = 'Текст уже на русском'; return; }
      lineEls.forEach((e, i) => { const tr = r.lines && r.lines[i]; if (tr && tr !== texts[i]) e.append(h('span', { class: 'lyr-tr' }, tr)); });
      shown = true;
      note.textContent = `Перевод: ${r.provider}`;
    };
    trBtn.addEventListener('click', () => {
      V.settings.lyricsTranslate = !trOn();
      V.store.saveSettings();
      trBtn.classList.toggle('on', trOn());
      trBtn.setAttribute('aria-pressed', trOn() ? 'true' : 'false');
      if (trOn()) show(); else { clear(); note.textContent = ''; }
    });
    if (trOn()) show();

    // Правый клик по строке: поделиться или скопировать.
    lineEls.forEach((e, i) => {
      if (!texts[i]) return;
      e.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ui.menu([
          { label: 'Поделиться строкой', icon: 'upload', onClick: () => LX.share(t, texts, i) },
          { label: 'Скопировать строку', icon: 'copy', onClick: () => { V.api('copyText', { text: texts[i] }); V.toast('Строка скопирована', { type: 'ok' }); } },
        ], { x: ev.clientX, y: ev.clientY });
      });
    });
  };

  // ---------- картинка ----------
  const W = 1080;
  const H = 1350;
  const PAD = 96;
  const FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
  const loadImg = (src) => new Promise((res) => { if (!src) { res(null); return; } const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  function wrap(g, text, maxW) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const out = [];
    let line = '';
    for (const w of words) {
      const tryLine = line ? `${line} ${w}` : w;
      if (g.measureText(tryLine).width <= maxW || !line) line = tryLine;
      else { out.push(line); line = w; }
    }
    if (line) out.push(line);
    return out;
  }
  const ellipsize = (g, s, maxW) => { let x = String(s || ''); if (g.measureText(x).width <= maxW) return x; while (x.length > 1 && g.measureText(`${x}…`).width > maxW) x = x.slice(0, -1); return `${x.trim()}…`; };
  function roundRect(g, x, y, w, hh, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  async function render(cv, { t, lines, trs, style, cover }) {
    const g = cv.getContext('2d');
    cv.width = W;
    cv.height = H;
    // фон
    g.fillStyle = '#0b0b0c';
    g.fillRect(0, 0, W, H);
    if (style === 'cover' && cover) {
      g.save();
      g.filter = 'blur(70px) saturate(1.35) brightness(.62)';
      const s = Math.max(W / cover.width, H / cover.height) * 1.25;
      g.drawImage(cover, (W - cover.width * s) / 2, (H - cover.height * s) / 2, cover.width * s, cover.height * s);
      g.restore();
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, 'rgba(0,0,0,.15)');
      grd.addColorStop(1, 'rgba(0,0,0,.55)');
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
    }
    // обложка и подпись
    const CS = 200;
    g.save();
    roundRect(g, PAD, PAD, CS, CS, 22);
    g.clip();
    if (cover) g.drawImage(cover, PAD, PAD, CS, CS);
    else { g.fillStyle = '#2c2c2e'; g.fillRect(PAD, PAD, CS, CS); }
    g.restore();
    const tx = PAD + CS + 36;
    const tw = W - tx - PAD;
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff';
    g.font = `800 46px ${FONT}`;
    g.fillText(ellipsize(g, t.title || 'Без названия', tw), tx, PAD + CS / 2 - 6);
    g.fillStyle = 'rgba(255,255,255,.72)';
    g.font = `500 34px ${FONT}`;
    g.fillText(ellipsize(g, t.artist || '', tw), tx, PAD + CS / 2 + 44);
    // строки текста: самый крупный размер, при котором всё помещается
    const top = PAD + CS + 110;
    const bottom = H - PAD - 90;
    const maxW = W - PAD * 2;
    let size = 84;
    let layout = null;
    for (; size >= 40; size -= 4) {
      g.font = `800 ${size}px ${FONT}`;
      const blocks = lines.map((l) => wrap(g, l, maxW));
      g.font = `500 ${Math.round(size * 0.46)}px ${FONT}`;
      const trBlocks = trs ? trs.map((x) => (x ? wrap(g, x, maxW) : [])) : null;
      const lh = size * 1.12;
      const tlh = size * 0.46 * 1.3;
      let hgt = 0;
      blocks.forEach((b, i) => { hgt += b.length * lh + (trBlocks && trBlocks[i].length ? trBlocks[i].length * tlh + size * 0.18 : 0) + (i < blocks.length - 1 ? size * 0.42 : 0); });
      if (hgt <= bottom - top) { layout = { blocks, trBlocks, lh, tlh, hgt }; break; }
    }
    if (!layout) { size = 40; g.font = `800 40px ${FONT}`; layout = { blocks: lines.map((l) => wrap(g, l, maxW).slice(0, 3)), trBlocks: null, lh: 45, tlh: 0, hgt: 0 }; }
    let y = top + Math.max(0, (bottom - top - layout.hgt) / 2) + size * 0.9;
    layout.blocks.forEach((b, i) => {
      g.font = `800 ${size}px ${FONT}`;
      g.fillStyle = '#fff';
      for (const ln of b) { g.fillText(ln, PAD, y); y += layout.lh; }
      if (layout.trBlocks && layout.trBlocks[i].length) {
        y += size * 0.18 - layout.lh + layout.tlh;
        g.font = `500 ${Math.round(size * 0.46)}px ${FONT}`;
        g.fillStyle = 'rgba(255,255,255,.68)';
        for (const ln of layout.trBlocks[i]) { g.fillText(ln, PAD, y); y += layout.tlh; }
        y += layout.lh - layout.tlh;
      }
      y += size * 0.42;
    });
    // подпись внизу
    g.font = `700 28px ${FONT}`;
    g.fillStyle = 'rgba(255,255,255,.62)';
    g.fillText('Justify', PAD, H - PAD + 8);
  }

  LX.share = async (t, texts, at = 0) => {
    const idxs = texts.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
    if (!idxs.length) { V.toast('В этом тексте нечего показать', { type: 'info' }); return; }
    let pick = new Set([idxs.includes(at) ? at : idxs.find((i) => i >= at) ?? idxs[0]]);
    let style = 'cover';
    let withTr = false;
    let trLines = null;
    const coverUrl = V.coverOf(t);
    const dataUrl = coverUrl ? await V.api('imageData', { url: coverUrl }).catch(() => null) : null;
    const cover = await loadImg(dataUrl);
    const cv = h('canvas', { class: 'shr-cv', 'aria-label': 'Предпросмотр картинки' });
    const chips = h('div', { class: 'shr-lines', role: 'group', 'aria-label': 'Строки на картинке' });
    const styleSeg = h('div', { class: 'eq-seg' });
    const trSw = h('label', { class: 'shr-tr' });
    const hint = h('div', { class: 'd shr-hint' }, 'До 4 строк. Нажмите на строку, чтобы добавить или убрать её.');
    const redraw = () => render(cv, { t, lines: [...pick].sort((a, b) => a - b).map((i) => texts[i]), trs: withTr && trLines ? [...pick].sort((a, b) => a - b).map((i) => trLines[i] || '') : null, style, cover });
    const paintChips = () => {
      const centre = [...pick][0];
      const from = Math.max(0, Math.min(...pick, centre) - 4);
      const to = Math.min(texts.length - 1, Math.max(...pick, centre) + 4);
      V.clear(chips);
      for (let i = from; i <= to; i++) {
        if (!texts[i]) continue;
        const on = pick.has(i);
        chips.append(h('button', { class: `shr-line ${on ? 'on' : ''}`, 'aria-pressed': on ? 'true' : 'false', onclick: () => {
          if (on && pick.size > 1) pick.delete(i);
          else if (!on) { if (pick.size >= 4) { V.toast('На картинку помещается до 4 строк', { type: 'info' }); return; } pick.add(i); }
          paintChips(); redraw();
        } }, texts[i]));
      }
    };
    const paintStyle = () => {
      V.clear(styleSeg).append(...[['cover', 'Обложка'], ['dark', 'Тёмная']].map(([id, name]) => h('button', { class: `seg-b ${style === id ? 'on' : ''}`, onclick: () => { style = id; paintStyle(); redraw(); } }, name)));
    };
    const trBox = h('input', { type: 'checkbox' });
    trBox.addEventListener('change', async () => {
      withTr = trBox.checked;
      if (withTr && !trLines) {
        const r = await LX.translate(t, texts);
        if (r.error || r.same || !r.lines) { V.toast(r.error || 'Текст уже на русском', { type: 'info' }); trBox.checked = false; withTr = false; return; }
        trLines = r.lines;
      }
      redraw();
    });
    trSw.append(trBox, h('span', null, 'С переводом'));
    const name = `${t.artist || ''} — ${t.title || ''}`.trim();
    const copyBtn = h('button', { class: 'btn btn-white', onclick: async () => {
      try { await V.api('imageCopy', { dataUrl: cv.toDataURL('image/png') }); V.toast('Картинка скопирована — вставьте её в чат (Ctrl+V)', { type: 'ok' }); md.close(); } catch (e) { V.toast(e.message, { type: 'err' }); }
    } }, icon('copy', 16), 'Копировать картинку');
    const saveBtn = h('button', { class: 'btn btn-outline', onclick: async () => {
      try { const p = await V.api('imageSave', { dataUrl: cv.toDataURL('image/png'), name }); if (p) { V.toast('Картинка сохранена', { type: 'ok', action: { label: 'Показать', fn: () => V.api('showInFolder', { path: p }) } }); md.close(); } } catch (e) { V.toast(e.message, { type: 'err' }); }
    } }, icon('download', 16), 'Сохранить…');
    const md = ui.modal({
      title: 'Поделиться строкой',
      wide: true,
      body: h('div', { class: 'shr' }, h('div', { class: 'shr-prev' }, cv),
        h('div', { class: 'shr-side' }, h('div', { class: 't' }, 'Строки'), hint, chips, h('div', { class: 't' }, 'Стиль'), styleSeg, trSw)),
      foot: [saveBtn, copyBtn],
    });
    paintChips();
    paintStyle();
    await redraw();
  };
})();
