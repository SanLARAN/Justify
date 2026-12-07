'use strict';
// Голосовое управление «Джасти»: «Джасти, что сейчас играет?», «Джасти, включи Кино — Группа крови»,
// «Джасти, пауза / дальше / назад / громче / тише / лайк». Ответ показывается в чёлке (островке).
// Распознавание — офлайн, Vosk (vendor/vosk.js, WebAssembly) с маленькой русской моделью из main/voice.js.
// Звук с микрофона не покидает компьютер.
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const VO = (V.voice = {});
  const P = () => V.player;
  const DEFAULTS = { on: false, duck: true };
  const S = () => {
    let s = V.settings.voice;
    if (!s || typeof s !== 'object') s = V.settings.voice = {};
    for (const k of Object.keys(DEFAULTS)) if (s[k] === undefined) s[k] = DEFAULTS[k];
    return s;
  };
  VO.settings = S;

  // state: off | loading | download | idle (ждём «Джасти») | command (слушаем команду) | error
  let st = { state: 'off', progress: 0, error: '', heard: '' };
  const set = (p) => { st = { ...st, ...p }; V.bus.emit('voice', st); };
  VO.state = () => st;

  // ---------- слово-активатор ----------
  // «Джасти» нет в словаре русской модели, поэтому она пишет его созвучными словами.
  // Нормализуем текст и ищем такое слово в начале фразы (или где угодно в коротком хвосте).
  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Проверено на синтезированной речи: модель слышит «Джасти» как «джастин» или «джесси».
  const WAKE = [/^д?ж[аеэ]с?т[иые]н?$/, /^джасти/, /^джаст[иыае]?$/, /^ж[аеэ]сти$/, /^джес?ти$/, /^дж[аеи]сти[кн]?$/, /^джастин[ауе]?$/,
    /^дж[еэа]сс?и$/, /^дж[еэ]сси[кн]?$/, /^дж[еэа]сс$/, /^частей$/, /^джастифай$/, /^justy|^justi/];
  const isWake = (w) => WAKE.some((re) => re.test(w));
  // Двухсловные варианты: «джа сти», «жа сти», «да сти».
  function findWake(words) {
    for (let i = 0; i < Math.min(words.length, 4); i++) {
      if (isWake(words[i])) return { at: i, len: 1 };
      if (i + 1 < words.length && /^(д?ж[аеэ]|да|дж[аеэ]с?)$/.test(words[i]) && /^с?т[иые]$/.test(words[i + 1])) return { at: i, len: 2 };
    }
    return null;
  }
  VO.findWake = (text) => { const w = norm(text).split(' ').filter(Boolean); const f = findWake(w); return f ? { rest: w.slice(f.at + f.len).join(' ') } : null; };

  // ---------- команды ----------
  const ACTIONS = [
    { re: /(что|кто|какой|какая).{0,12}(играет|звучит|поет|трек|песня|сейчас)|что это за (песня|трек)|^что сейчас$/, run: nowPlaying },
    { re: /^(включи|поставь|найди|сыграй|запусти|играй|хочу|давай)\s+(.{2,})$/, run: (m) => playQuery(m[2]) },
    { re: /^(пауза|стоп|останови|выключи|замолчи|тихо)( музыку)?$/, run: () => cmd('pause', 'Пауза') },
    { re: /^(продолжи|продолжай|играй|включи|воспроизведи|плей)( музыку)?$/, run: () => cmd('play', 'Продолжаю') },
    { re: /(следующ|дальше|переключи|пропусти|скип|другую)/, run: () => cmd('next', 'Следующий трек') },
    { re: /(предыдущ|назад|верни|прошл)/, run: () => cmd('prev', 'Предыдущий трек') },
    { re: /(громче|погромче|прибавь)/, run: () => vol(+0.15) },
    { re: /(тише|потише|убавь)/, run: () => vol(-0.15) },
    { re: /(лайк|нравится|в любимые|сохрани|запомни)/, run: like },
    { re: /(моя волна|мою волну|волну)/, run: wave },
  ];
  async function handle(text) {
    const t = norm(text);
    if (!t) { say({ icon: 'mic', text: 'Не расслышал — ', strong: 'повторите' }); return false; }
    for (const a of ACTIONS) {
      const m = t.match(a.re);
      if (m) { try { await a.run(m, t); } catch (e) { say({ icon: 'mic', text: 'Не получилось: ', strong: e.message }); } return true; }
    }
    // Без глагола — считаем, что назвали песню: «Джасти, Кино Группа крови».
    if (t.split(' ').length >= 2) { await playQuery(t); return true; }
    say({ icon: 'mic', text: 'Не понял: ', strong: `«${t}»` });
    return false;
  }
  VO.handle = handle;

  const say = (label, track = null) => (V.island && V.island.say ? V.island.say({ label, track: track || P().current || { title: 'Джасти', artist: '«что сейчас играет», «включи …», «дальше»' } }) : null);
  function nowPlaying() {
    const t = P().current;
    if (!t) return say({ icon: 'note', text: 'Сейчас ничего не играет' }, { title: 'Тишина', artist: 'Скажите «Джасти, включи …»' });
    return say({ icon: 'note', text: P().isPlaying() ? 'Сейчас играет' : 'На паузе' }, t);
  }
  function cmd(action, text) {
    P().command(action, 'voice');
    setTimeout(() => say({ icon: action === 'next' ? 'skip' : action === 'prev' ? 'prev' : 'note', text }), action === 'next' || action === 'prev' ? 900 : 100);
  }
  function vol(d) {
    const v = Math.max(0, Math.min(1, (P().volume() || 0) + d));
    duckBase = null;
    P().setVolume(v);
    say({ icon: 'note', text: `Громкость ${Math.round(v * 100)}%` });
  }
  function like() {
    const t = P().current;
    if (!t) return say({ icon: 'heart', text: 'Сейчас ничего не играет' });
    if (!V.store.isLiked(t.id)) V.store.toggleLike(t);
    return say({ icon: 'heart', text: 'В любимых: ' }, t);
  }
  function wave() {
    if (V.wave && V.wave.start) V.wave.start();
    say({ icon: 'wave', text: 'Включаю «Мою волну»' });
  }

  // Поиск по всем включённым источникам и воспроизведение лучшего совпадения.
  const SPEED = ['zaycev', 'soundcloud', 'youtube', 'audius']; // при равной точности — что быстрее стартует
  async function playQuery(q) {
    q = q.replace(/\s+(пожалуйста|плиз)$/, '').trim();
    say({ icon: 'search', text: 'Ищу: ', strong: `«${q}»` }, { title: q, artist: 'Поиск по всем источникам…' });
    const sources = V.store.sources();
    const lists = await Promise.all(sources.map((s) => V.api('search', { source: s, q, limit: 6 }).then((r) => ({ s, r: r || [] }), () => ({ s, r: [] }))));
    const words = norm(q).split(' ').filter((w) => w.length >= 3);
    const tr = (x) => (V.translit ? V.translit(x) : x);
    const score = (t, i) => {
      const hay = norm(`${t.artist} ${t.title}`);
      const hayT = tr(hay);
      const hit = words.filter((w) => hay.includes(w) || hayT.includes(tr(w))).length;
      return (words.length ? hit / words.length : 0.5) - i * 0.04;
    };
    const all = [];
    for (const { s, r } of lists) r.forEach((t, i) => all.push({ t, s, sc: score(t, i) }));
    if (!all.length) return say({ icon: 'search', text: 'Ничего не нашёл: ', strong: `«${q}»` });
    all.sort((a, b) => b.sc - a.sc || SPEED.indexOf(a.s) - SPEED.indexOf(b.s));
    const best = all[0].t;
    const rest = all.slice(1).map((x) => x.t).filter((t) => t.id !== best.id).slice(0, 15);
    P().playList([best, ...rest], 0, { type: 'voice', key: `voice:${q}`, name: `По голосу: «${q}»` });
    say({ icon: 'note', text: 'Включаю' }, best);
    return true;
  }
  VO.playQuery = playQuery;

  // ---------- приглушение музыки, пока говорите ----------
  let duckBase = null;
  let duckTimer = null;
  function duck(on) {
    if (!S().duck) return;
    clearTimeout(duckTimer);
    if (on) {
      if (duckBase === null && P().isPlaying()) { duckBase = P().volume(); P().setVolume(Math.min(duckBase, 0.15)); }
      duckTimer = setTimeout(() => duck(false), 8000);
    } else if (duckBase !== null) {
      P().setVolume(duckBase);
      duckBase = null;
    }
  }

  // ---------- распознавание ----------
  let model = null;
  let rec = null;
  let audio = null; // { ctx, stream, src, proc }
  let cmdUntil = 0;
  let cmdTimer = null;

  function loadVosk() {
    if (window.Vosk) return Promise.resolve(window.Vosk);
    return new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = 'vendor/vosk.js';
      sc.onload = () => (window.Vosk ? resolve(window.Vosk) : reject(new Error('модуль распознавания не загрузился')));
      sc.onerror = () => reject(new Error('модуль распознавания не загрузился'));
      document.head.appendChild(sc);
    });
  }
  async function ensureModel() {
    if (model) return model;
    let ms = await V.api('voiceState');
    if (!ms.ready) {
      set({ state: 'download', progress: 0 });
      ms = await V.api('voiceDownload');
    }
    set({ state: 'loading' });
    const Vosk = await loadVosk();
    model = await Vosk.createModel(ms.url);
    return model;
  }

  function onPartial(text) {
    if (!text || st.state === 'off') return;
    if (Date.now() < cmdUntil) return;
    const w = VO.findWake(text);
    if (w) { duck(true); if (st.state !== 'command') { set({ state: 'command', heard: '' }); say({ icon: 'mic', text: 'Слушаю…' }, { title: w.rest || 'Говорите', artist: '«что сейчас играет», «включи …», «дальше»' }); } }
  }
  async function onFinal(text) {
    if (!text || st.state === 'off') return;
    set({ heard: text });
    const w = VO.findWake(text);
    let command = null;
    if (w && w.rest) command = w.rest;
    else if (w) { // только «Джасти» — ждём команду следующей фразой
      cmdUntil = Date.now() + 7000;
      set({ state: 'command' });
      duck(true);
      say({ icon: 'mic', text: 'Слушаю…' }, { title: 'Говорите', artist: '«что сейчас играет», «включи …», «дальше»' });
      clearTimeout(cmdTimer);
      cmdTimer = setTimeout(() => { if (st.state === 'command') { set({ state: 'idle' }); duck(false); } }, 7000);
      return;
    } else if (Date.now() < cmdUntil) command = norm(text);
    if (!command) { if (st.state === 'command') set({ state: 'idle' }); return; }
    cmdUntil = 0;
    clearTimeout(cmdTimer);
    duck(false);
    set({ state: 'idle' });
    await handle(command);
  }
  VO._feed = (text, final = true) => (final ? onFinal(text) : onPartial(text)); // для проверки без микрофона

  async function start() {
    if (rec) return;
    set({ state: 'loading', error: '' });
    try {
      await ensureModel();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      rec = new model.KaldiRecognizer(ctx.sampleRate);
      rec.on('result', (m) => onFinal(m.result && m.result.text));
      rec.on('partialresult', (m) => onPartial(m.result && m.result.partial));
      proc.onaudioprocess = (e) => { try { rec && rec.acceptWaveform(e.inputBuffer); } catch {} };
      src.connect(proc);
      proc.connect(ctx.destination);
      audio = { ctx, stream, src, proc };
      set({ state: 'idle' });
    } catch (e) {
      stop(true);
      const msg = /Permission|NotAllowed/i.test(e.name || e.message) ? 'нет доступа к микрофону (Параметры Windows → Конфиденциальность → Микрофон)'
        : /NotFound|Devices/i.test(e.name || e.message) ? 'микрофон не найден' : e.message;
      set({ state: 'error', error: msg });
    }
  }
  function stop(keepError = false) {
    if (audio) {
      try { audio.proc.disconnect(); audio.src.disconnect(); } catch {}
      try { audio.stream.getTracks().forEach((t) => t.stop()); } catch {}
      try { audio.ctx.close(); } catch {}
      audio = null;
    }
    if (rec) { try { rec.remove(); } catch {} rec = null; }
    duck(false);
    if (!keepError) set({ state: 'off', error: '' });
  }
  VO.enable = async (on) => {
    S().on = !!on;
    V.store.saveSettings();
    if (on) await start(); else stop();
  };
  // Проверка распознавания на готовом звуке (AudioBuffer) — без микрофона.
  VO._recognize = async (buf) => {
    await ensureModel();
    const r = new model.KaldiRecognizer(buf.sampleRate);
    const out = [];
    await new Promise((resolve) => {
      r.on('result', (m) => { if (m.result && m.result.text) out.push(m.result.text); });
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i += 4096) r.acceptWaveformFloat(ch.slice(i, i + 4096), buf.sampleRate);
      r.on('result', () => {});
      setTimeout(() => { r.retrieveFinalResult(); setTimeout(resolve, 1500); }, 500);
    });
    r.remove();
    return out.join(' | ');
  };
  V.bus.on('native:voice-model', (p) => {
    if (p.state === 'downloading') set({ state: 'download', progress: p.progress || 0 });
    else if (p.state === 'preparing') set({ state: 'download', progress: 1 });
    else if (p.state === 'error') set({ state: 'error', error: p.message });
  });

  // ---------- раздел настроек ----------
  VO.section = (row) => {
    const sec = h('section', { class: 'set-section', 'data-sec': 'voice' }, h('h2', null, 'Голос «Джасти»'),
      h('p', { class: 'd' }, 'Скажите «Джасти, что сейчас играет?» — ответ появится в чёлке у верхнего края экрана. Распознавание работает без интернета, звук с микрофона не покидает компьютер.'));
    const box = h('div');
    sec.append(box);
    const desc = () => {
      if (st.state === 'download') return `Скачиваем модель распознавания речи (около 45 МБ, один раз)… ${Math.round((st.progress || 0) * 100)}%`;
      if (st.state === 'loading') return 'Загружаем распознавание…';
      if (st.state === 'error') return `Не работает: ${st.error}`;
      if (st.state === 'idle') return `Слушаю «Джасти»…${st.heard ? ` Последнее услышанное: «${st.heard}»` : ''}`;
      if (st.state === 'command') return 'Слушаю команду…';
      return 'Микрофон выключен.';
    };
    const render = () => {
      V.clear(box);
      const d = h('div', { class: `d ${st.state === 'error' ? 'bad' : ''}` }, desc());
      box.append(
        h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, 'Голосовое управление'), d),
          h('div', { class: 'ctl' }, ui.switch(!!S().on, (on) => VO.enable(on), 'Голосовое управление'))),
        row('Приглушать музыку, пока вы говорите', 'После слова «Джасти» музыка становится тише, чтобы команду было лучше слышно.', ui.switch(!!S().duck, (on) => { S().duck = !!on; V.store.saveSettings(); }, 'Приглушать музыку')),
        h('details', { class: 'dc-how px-how' }, h('summary', null, 'Что можно сказать'),
          h('ul', { class: 'steps' },
            h('li', null, '«Джасти, что сейчас играет?» — название и исполнитель в чёлке.'),
            h('li', null, '«Джасти, включи Кино Группа крови» — найдёт во всех источниках и включит.'),
            h('li', null, '«Джасти, пауза» / «продолжи» / «дальше» / «назад».'),
            h('li', null, '«Джасти, громче» / «тише» / «лайк» / «моя волна».'),
            h('li', null, 'Можно сначала сказать «Джасти», дождаться «Слушаю…» в чёлке и потом команду. С колонками на полной громкости микрофон слышит музыку — в наушниках срабатывает надёжнее.'))));
    };
    render();
    const off = V.bus.on('voice', () => { if (!document.contains(sec)) { off && off(); return; } const d = box.querySelector('.set-row .d'); if (d) { d.textContent = desc(); d.classList.toggle('bad', st.state === 'error'); } });
    return sec;
  };

  V.bus.on('ready', () => { if (S().on) start(); });
})();
