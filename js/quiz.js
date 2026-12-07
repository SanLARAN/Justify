'use strict';
// Тест «Насколько хорошо ты знаешь друзей». Всё через аккаунт «Тише», без кодов:
//  • «Кто это слушает?» — вопросы по тому, что слушали друзья (сервер: justify_friends_listens + что застала панель «Друзья»);
//  • «Мой тест» — Justify собирает вопросы из вашей статистики и публикует их друзьям (justify_quiz_publish);
//  • «Тесты друзей» — тесты, которые опубликовали друзья; результат уходит автору (justify_quiz_submit).
// Свои прослушивания для чужих вопросов отправляются пачками (justify_listens_push), это можно выключить.
(() => {
  const V = window.V;
  const { h, icon, ui } = V;
  const Q = (V.quiz = {});
  const R = () => V.recap;
  const FX = () => V.fx;

  const MAX_TRACKS = 80;
  const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const keyOf = (title, artist) => `${V.norm(title).trim()}|${V.norm(artist).trim()}`;
  const nameOf = (f) => { if (!f) return 'Друг'; const d = String(f.display_name || '').trim(); return d && d !== 'Путник' ? d : f.handle ? `@${f.handle}` : d || 'Друг'; };
  const st = () => R() && R().data();
  const me = () => (V.account && V.account.state()) || {};
  const logged = () => !!me().loggedIn;
  const PAL = ['#050505', '#1c1c1c', '#4d4d4d'];
  const POP_ARTISTS = ['The Weeknd', 'Imagine Dragons', 'Billie Eilish', 'Eminem', 'Linkin Park', 'Miyagi & Andy Panda', 'Кино', 'Rammstein', 'Arctic Monkeys', 'Lana Del Rey',
    'Macan', 'Баста', 'Земфира', 'Coldplay', 'Queen', 'Drake', 'Тима Белорусских', 'Ariana Grande', 'Twenty One Pilots', 'Kanye West', 'Скриптонит', 'Король и Шут'];
  const POP_TRACKS = [['Blinding Lights', 'The Weeknd'], ['Believer', 'Imagine Dragons'], ['bad guy', 'Billie Eilish'], ['Numb', 'Linkin Park'], ['Группа крови', 'Кино'], ['Du hast', 'Rammstein'],
    ['Do I Wanna Know?', 'Arctic Monkeys'], ['Bohemian Rhapsody', 'Queen'], ['Мокрые кроссы', 'Тима Белорусских'], ['Yellow', 'Coldplay'], ['Lose Yourself', 'Eminem'], ['Summertime Sadness', 'Lana Del Rey'],
    ['Кукла колдуна', 'Король и Шут'], ['Привет', 'Скриптонит'], ['Stressed Out', 'Twenty One Pilots'], ['Хочешь?', 'Земфира']];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const httpsOr = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');

  // ---------- что слушают друзья: панель «Друзья» + сервер ----------
  V.bus.on('friends', () => {
    const s = st();
    if (!s || !V.friends) return;
    const d = V.friends.data();
    let changed = false;
    for (const f of d.friends || []) {
      const rec = s.friends[f.id] || (s.friends[f.id] = { tr: [], cur: '' });
      if (rec.name !== nameOf(f) || rec.handle !== f.handle) { rec.name = nameOf(f); rec.handle = f.handle; changed = true; }
      const l = d.listening.get(f.id);
      if (!l || !l.title) { if (rec.cur) { rec.cur = ''; changed = true; } continue; }
      const k = keyOf(l.title, l.artist);
      if (rec.cur === k) continue;
      rec.cur = k;
      const old = rec.tr.find((x) => x.k === k);
      if (old) { old.n++; old.at = Date.now(); if (l.cover) old.c = l.cover; }
      else rec.tr.unshift({ k, t: l.title, a: l.artist || '', c: l.cover || '', n: 1, at: Date.now() });
      rec.tr.sort((a, b) => b.at - a.at);
      rec.tr = rec.tr.slice(0, MAX_TRACKS);
      changed = true;
    }
    if (changed) R().save();
  });

  let remote = { at: 0, rows: [] };
  const loadRemote = async (force = false) => {
    if (!logged()) return remote;
    if (!force && Date.now() - remote.at < 60e3) return remote;
    try { remote = { at: Date.now(), rows: (await V.api('friendsListens', { limit: 80 })) || [] }; } catch (e) { console.warn('friendsListens', e); }
    return remote;
  };
  const friendPool = () => {
    const s = st();
    const current = V.friends ? V.friends.data().friends || [] : [];
    const byId = new Map();
    const get = (id, name, handle) => { let f = byId.get(id); if (!f) { f = { id, name: name || 'Друг', handle, tr: [], keys: new Set() }; byId.set(id, f); } return f; };
    for (const f of current) get(f.id, nameOf(f), f.handle);
    for (const r of remote.rows) {
      const f = get(r.user_id, nameOf(r), r.handle);
      const k = r.key || keyOf(r.title, r.artist);
      if (f.keys.has(k)) continue;
      f.keys.add(k); f.tr.push({ k, t: r.title, a: r.artist || '', c: httpsOr(r.cover), n: r.n || 1 });
    }
    const ids = new Set(current.map((f) => f.id));
    for (const [id, r] of Object.entries((s && s.friends) || {})) {
      if (current.length && !ids.has(id) && !byId.has(id)) continue;
      const f = get(id, r.name, r.handle);
      for (const x of r.tr || []) if (!f.keys.has(x.k)) { f.keys.add(x.k); f.tr.push(x); }
    }
    const all = [...byId.values()];
    return { all, known: all.filter((f) => f.tr.length) };
  };

  // Свои прослушивания — друзьям для их вопросов.
  const sharing = () => { const s = st(); return !s || !s.quiz || s.quiz.share !== false; };
  const outbox = () => { const s = st(); if (!s) return null; s.quiz = s.quiz || { results: [] }; return (s.quiz.out = s.quiz.out || []); };
  V.bus.on('play-counted', (t) => {
    if (!t || !t.title || !logged() || !sharing()) return;
    const out = outbox();
    if (!out) return;
    const k = keyOf(t.title, t.artist);
    const old = out.find((x) => x.k === k);
    if (old) old.n++;
    else out.push({ k, t: String(t.title).slice(0, 200), a: t.artist ? String(t.artist).slice(0, 200) : null, c: httpsOr(V.coverOf(t)) || null, l: httpsOr(t.link) || null, s: (t.match && t.match.src) || t.src || null, n: 1 });
    if (out.length > 80) out.splice(0, out.length - 80);
    R().save();
    flushSoon();
  });
  let flushing = false;
  const flush = async () => {
    const out = outbox();
    if (flushing || !out || !out.length || !logged() || !sharing()) return;
    flushing = true;
    const batch = out.slice(0, 80);
    try { await V.api('listensPush', { items: batch }); out.splice(0, batch.length); R().save(); } catch (e) { console.warn('listensPush', e); }
    flushing = false;
  };
  const flushSoon = V.debounce(flush, 90e3);
  V.bus.on('ready', () => setTimeout(flush, 15e3));
  window.addEventListener('beforeunload', () => { if (outbox() && outbox().length) flush(); });

  // ---------- «Кто это слушает?» ----------
  function friendQuestions(n = 10) {
    const { all, known } = friendPool();
    if (!known.length) return [];
    const qs = [];
    const used = new Set();
    const label = (x) => `${x.t}${x.a ? ` — ${x.a}` : ''}`;
    for (let guard = 0; qs.length < n && guard < n * 14; guard++) {
      const f = pick(known);
      const tr = pick(f.tr);
      if (used.has(`${f.id}|${tr.k}`)) continue;
      const others = all.filter((o) => o.id !== f.id && !o.keys.has(tr.k));
      const kind = Math.random();
      if (kind < 0.5 && others.length >= 2) {
        const opts = [f.name, ...shuffle(others).slice(0, 3).map((o) => o.name)];
        qs.push({ kind: 'who', q: 'Кто из друзей слушал этот трек?', sub: label(tr), cover: tr.c, o: opts, reveal: `Это был(а) ${f.name}` });
      } else {
        const decoy = shuffle([...known.filter((o) => o.id !== f.id).flatMap((o) => o.tr), ...POP_TRACKS.map(([t, a]) => ({ k: keyOf(t, a), t, a }))]).filter((x) => !f.keys.has(x.k));
        const seen = new Set([tr.k]);
        const opts = [tr];
        for (const x of decoy) { if (opts.length >= 4) break; if (!seen.has(x.k)) { seen.add(x.k); opts.push(x); } }
        if (opts.length < 3) continue;
        qs.push({ kind: 'what', q: `Что слушал(а) ${f.name}?`, sub: 'Один из треков — правда из истории друга', o: opts.map(label), covers: opts.map((x) => x.c || ''), reveal: tr.n > 1 ? `${f.name} включал(а) его ${tr.n} ${V.plural(tr.n, ['раз', 'раза', 'раз'])}` : null });
      }
      used.add(`${f.id}|${tr.k}`);
    }
    return qs;
  }

  // ---------- тест про себя ----------
  function myQuestions() {
    const qs = [];
    const year = String(new Date().getFullYear());
    const yr = R().agg(year);
    const mk = `${year}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    const mo = R().agg(mk);
    const base = yr.n >= 5 ? yr : mo;
    const label = base === yr ? 'в этом году' : 'в этом месяце';
    const artists = base.artists.map((x) => x.name);
    const add = (q, correct, decoys, sub) => {
      const seen = new Set([V.norm(correct)]);
      const o = [correct];
      for (const d of decoys) { if (o.length >= 4) break; const k = V.norm(d); if (d && !seen.has(k)) { seen.add(k); o.push(d); } }
      if (o.length >= 3) qs.push({ q, sub, o });
    };
    if (artists.length) add(`Кого я слушаю больше всего ${label}?`, artists[0], [...shuffle(artists.slice(3, 15)), ...shuffle(POP_ARTISTS)]);
    if (base.tracks.length) {
      const t = base.tracks[0].t;
      const decoys = shuffle(base.tracks.slice(4, 30)).map((x) => x.t.title);
      add(`Мой самый прослушиваемый трек ${label}?`, t.title, [...decoys, ...shuffle(POP_TRACKS).map((x) => x[0])], t.artist ? `Подсказка: исполнитель — ${R().mainArtist(t)}` : null);
    }
    if (mo.n) {
      const hrs = mo.s / 3600;
      const opts = ['Меньше 2 часов', '2–10 часов', '10–30 часов', 'Больше 30 часов'];
      const i = hrs < 2 ? 0 : hrs < 10 ? 1 : hrs < 30 ? 2 : 3;
      add('Сколько музыки я послушал(а) в этом месяце?', opts[i], opts.filter((_, k) => k !== i));
    }
    if (base.n >= 5) {
      const parts = Object.values(R().PART);
      const part = base.persona.partText;
      add('Когда я чаще всего слушаю музыку?', cap(part), parts.filter((x) => x !== part).map(cap));
    }
    const liked = [...V.lib.liked].sort((a, b) => b.at - a.at).map((x) => V.lib.tracks[x.id]).filter(Boolean);
    if (liked.length >= 2) {
      add('Какой трек я лайкнул(а) последним?', `${liked[0].title} — ${liked[0].artist || ''}`.replace(/ — $/, ''),
        [...shuffle(liked.slice(3, 40)), ...shuffle(POP_TRACKS).map(([t, a]) => ({ title: t, artist: a }))].map((t) => `${t.title} — ${t.artist || ''}`.replace(/ — $/, '')));
    }
    {
      const n = V.lib.liked.length;
      const opts = ['До 20', '21–100', '101–300', 'Больше 300'];
      const i = n <= 20 ? 0 : n <= 100 ? 1 : n <= 300 ? 2 : 3;
      add('Сколько у меня любимых треков?', opts[i], opts.filter((_, k) => k !== i));
    }
    if (liked.length >= 5) {
      const cnt = {};
      for (const t of liked) { const a = R().mainArtist(t); if (a) cnt[a] = (cnt[a] || 0) + 1; }
      const sorted = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
      if (sorted.length && (sorted.length === 1 || sorted[0][1] > sorted[1][1])) add('Кого больше всего в моих лайках?', sorted[0][0], [...shuffle(sorted.slice(2).map((x) => x[0])), ...shuffle(POP_ARTISTS)]);
    }
    const hist = V.historyTracks().slice(0, 15);
    if (hist.length) {
      const t = pick(hist);
      const mine = new Set(Object.values(V.lib.tracks).map((x) => keyOf(x.title, x.artist)));
      add('Что из этого я слушал(а) недавно?', `${t.title} — ${t.artist || ''}`.replace(/ — $/, ''),
        shuffle(POP_TRACKS).filter(([a, b]) => !mine.has(keyOf(a, b))).map(([a, b]) => `${a} — ${b}`));
    }
    {
      const n = V.lib.playlists.length;
      const opts = ['Ни одного', '1–3', '4–10', 'Больше 10'];
      const i = n === 0 ? 0 : n <= 3 ? 1 : n <= 10 ? 2 : 3;
      add('Сколько у меня плейлистов?', opts[i], opts.filter((_, k) => k !== i));
    }
    const src = Object.entries(base.src || {}).filter(([k]) => V.SOURCES[k]).sort((a, b) => b[1] - a[1]);
    if (src.length) {
      const name = (k) => V.SOURCES[k].short;
      add('Откуда я чаще всего слушаю музыку в Justify?', name(src[0][0]), ['zaycev', 'soundcloud', 'youtube', 'audius', 'local'].filter((k) => k !== src[0][0]).map(name));
    }
    return qs;
  }

  // ---------- результаты ----------
  const verdict = (pct) => pct === 100 ? ['Лучший друг на свете', 'Ни одной ошибки — вы знаете друзей лучше, чем они сами.']
    : pct >= 80 ? ['Знаешь как облупленных', 'Почти идеально: вы в курсе всех музыкальных вкусов.']
      : pct >= 60 ? ['Хороший друг', 'Вы неплохо знаете друзей, но есть пара сюрпризов.']
        : pct >= 40 ? ['Есть куда расти', 'Послушайте, что включают друзья, — и попробуйте снова.']
          : ['Вы точно знакомы?', 'Похоже, пора чаще заглядывать в панель «Друзья».'];
  function record(kind, title, score, total, points) {
    const s = st();
    if (!s) return;
    s.quiz.results.unshift({ kind, title, score, total, points, at: Date.now() });
    s.quiz.results = s.quiz.results.slice(0, 20);
    if (kind === 'friends') s.quiz.best = Math.max(s.quiz.best || 0, Math.round((score / total) * 100));
    R().save();
  }
  const toQuiz = () => (V.route && V.route.name === 'quiz' ? V.refresh() : V.go('quiz'));
  const ava = (name, size = 44, seed) => h('div', { class: 'qz-ava', style: { '--c': V.hashColor(seed || name), '--s': `${size}px` } },
    String(name || '?').replace(/^@/, '').trim().split(/[\s_]+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase());

  // ---------- прохождение: колода карточек в 3D ----------
  const TIME = 15;
  function play(view, questions, { title, kind, again, owner, sub }) {
    const qs = questions.map((x) => { const order = shuffle(x.o.map((_, i) => i)); return { ...x, opts: order.map((i) => x.o[i]), covs: x.covers ? order.map((i) => x.covers[i]) : null, a: order.indexOf(0) }; });
    let i = 0, score = 0, points = 0, combo = 0, best = 0, timer = 0, raf = 0, t0 = 0, locked = false, onKey = null;
    const answers = [];
    const stage = h('div', { class: 'qz-stage' });
    const stopAurora = FX().aurora(stage, { colors: PAL, dim: 1 });
    const cleanup = () => { clearTimeout(timer); cancelAnimationFrame(raf); if (onKey) document.removeEventListener('keydown', onKey, true); stopAurora(); };
    const exit = () => { cleanup(); toQuiz(); };
    const progress = h('div', { class: 'qz-progress' }, qs.map(() => h('i')));
    const pts = h('b', null, '0');
    const comboEl = h('div', { class: 'qz-combo' });
    const top = h('div', { class: 'qz-top' }, h('button', { class: 'icon-btn', 'aria-label': 'Выйти', 'data-tip': 'Выйти из теста', onclick: exit }, icon('close', 20)),
      h('div', { class: 'qz-top-t' }, h('span', null, title), sub ? h('small', null, sub) : null), progress, h('div', { class: 'qz-pts' }, pts, h('span', null, 'очков')), comboEl);
    const deck = h('div', { class: 'qz-deck' });
    const opts = h('div', { class: 'qz-opts' });
    V.add(stage, [top, h('div', { class: 'qz-arena' }, deck, opts)]);
    V.clear(view).append(stage);
    const sc = document.getElementById('main-scroll');
    if (sc) sc.scrollTo({ top: 0 });
    const obs = new MutationObserver(() => { if (!stage.isConnected) { cleanup(); obs.disconnect(); } });
    obs.observe(view.parentElement || document.body, { childList: true, subtree: true });

    const ring = () => h('div', { class: 'qz-timer' }, h('svg', { viewBox: '0 0 40 40', html: '<circle cx="20" cy="20" r="17" class="bg"/><circle cx="20" cy="20" r="17" class="fg" pathLength="100"/>' }), h('span', null, TIME));
    function cardFor(x, k) {
      const front = h('div', { class: 'qz-face front' },
        h('div', { class: 'qz-face-top' }, h('span', { class: 'qz-num' }, `${k + 1}/${qs.length}`), ring()),
        x.cover ? h('div', { class: 'qz-cover' }, h('img', { src: x.cover, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.currentTarget.parentElement.remove() })) : h('div', { class: 'qz-glyph' }, icon(x.kind === 'who' ? 'user' : x.kind === 'what' ? 'note' : 'sparkle', 40)),
        h('h2', { class: 'qz-q' }, x.q), x.sub ? h('div', { class: 'qz-sub' }, x.sub) : null);
      const back = h('div', { class: 'qz-face back' });
      return h('div', { class: 'qz-card3d' }, h('div', { class: 'qz-flip' }, front, back));
    }
    const ghosts = [h('div', { class: 'qz-ghost g1' }), h('div', { class: 'qz-ghost g2' })];
    deck.append(...ghosts);

    function next() {
      clearTimeout(timer); cancelAnimationFrame(raf);
      if (i >= qs.length) return finish();
      locked = false;
      const x = qs[i];
      [...progress.children].forEach((el, k) => { el.className = k < i ? (answers[k] ? 'ok' : 'bad') : k === i ? 'cur' : ''; });
      const old = deck.querySelector('.qz-card3d:not(.gone)');
      if (old) { old.classList.add('gone'); setTimeout(() => old.remove(), 700); }
      const card = cardFor(x, i);
      deck.append(card);
      ghosts.forEach((g) => g.classList.toggle('hide', i >= qs.length - (g.classList.contains('g1') ? 1 : 2)));
      V.clear(opts);
      x.opts.forEach((o, k) => {
        const cov = x.covs && x.covs[k];
        const b = FX().tilt(h('button', { class: 'qz-opt', style: { '--i': k }, onclick: () => answer(k) },
          h('span', { class: 'qz-letter' }, k + 1), cov ? h('img', { class: 'qz-opt-c', src: cov, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.currentTarget.remove() }) : null,
          h('span', { class: 'qz-opt-t' }, o)), { max: 8, scale: 1.02 });
        opts.append(b);
      });
      t0 = performance.now();
      const fg = card.querySelector('.qz-timer .fg'), num = card.querySelector('.qz-timer span');
      const tick = () => {
        const left = Math.max(0, TIME - (performance.now() - t0) / 1000);
        fg.style.strokeDashoffset = String(100 - (left / TIME) * 100);
        num.textContent = Math.ceil(left);
        card.classList.toggle('hurry', left < 5);
        if (left > 0 && !locked) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      timer = setTimeout(() => answer(-1), TIME * 1000);
    }
    function answer(k) {
      if (locked) return;
      locked = true;
      clearTimeout(timer); cancelAnimationFrame(raf);
      const x = qs[i];
      const ok = k === x.a;
      const left = Math.max(0, TIME - (performance.now() - t0) / 1000);
      answers.push(ok);
      let gain = 0;
      if (ok) { score++; combo++; best = Math.max(best, combo); gain = Math.round((100 + (left / TIME) * 100) * (1 + Math.min(combo - 1, 4) * 0.25)); points += gain; } else combo = 0;
      FX().count(pts, points, { ms: 600 });
      comboEl.textContent = combo >= 2 ? `×${combo} серия` : '';
      comboEl.classList.toggle('on', combo >= 2);
      [...opts.children].forEach((b, n) => { b.disabled = true; if (n === x.a) b.classList.add('right'); else if (n === k) b.classList.add('wrong'); else b.classList.add('dim'); });
      const card = deck.querySelector('.qz-card3d:not(.gone)');
      const back = card.querySelector('.back');
      V.add(back, [h('div', { class: `qz-verdict ${ok ? 'ok' : 'bad'}` }, icon(ok ? 'check' : k < 0 ? 'clock' : 'close', 46)),
        h('div', { class: 'qz-back-t' }, ok ? (combo >= 3 ? 'В точку! Серия!' : 'Верно!') : k < 0 ? 'Время вышло' : 'Мимо'),
        ok ? h('div', { class: 'qz-gain' }, `+${gain}`) : null,
        h('div', { class: 'qz-back-a' }, x.opts[x.a]), x.reveal ? h('div', { class: 'qz-back-s' }, x.reveal) : null]);
      card.classList.add('flipped', ok ? 'ok' : 'bad');
      stage.classList.remove('flash-ok', 'flash-bad'); void stage.offsetWidth; stage.classList.add(ok ? 'flash-ok' : 'flash-bad');
      timer = setTimeout(() => { i++; next(); }, ok ? 1300 : 2000);
    }
    onKey = (e) => {
      if (!stage.isConnected) return;
      if (e.target && /input|textarea/i.test(e.target.tagName)) return;
      const n = '1234'.indexOf(e.key);
      if (n >= 0 && n < (qs[i] ? qs[i].opts.length : 0)) { e.preventDefault(); answer(n); }
      else if (e.key === 'Escape') { e.preventDefault(); exit(); }
    };
    document.addEventListener('keydown', onKey, true);

    function finish() {
      clearTimeout(timer); cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey, true);
      [...progress.children].forEach((el, k) => { el.className = answers[k] ? 'ok' : 'bad'; });
      const pct = Math.round((score / qs.length) * 100);
      const [vt, vd] = verdict(pct);
      record(kind, title, score, qs.length, points);
      let sent = null;
      if (owner) sent = V.api('quizSubmit', { owner, score, total: qs.length, answers }).then(() => true).catch((e) => { V.toast(e.message, { type: 'err' }); return false; });
      const text = owner ? `Я прошёл(ла) тест «${title}» в Justify: ${score} из ${qs.length} (${pct}%) — «${vt}»!`
        : `Мой результат в тесте «Насколько хорошо ты знаешь друзей» в Justify: ${score} из ${qs.length} (${pct}%), ${points} очков — «${vt}»!`;
      const res = h('div', { class: 'qz-result' },
        h('div', { class: 'qz-trophy', style: { '--p': pct } },
          h('div', { class: 'qz-trophy-ring' }), h('div', { class: 'qz-trophy-in' }, FX().count(h('b', null, '0'), pct, { ms: 1400, fmt: (n) => `${Math.round(n)}%` }), h('span', null, `${score} из ${qs.length}`))),
        h('h2', null, FX().kinetic(vt)), h('p', null, vd),
        h('div', { class: 'qz-stats' },
          h('div', null, h('b', null, points.toLocaleString('ru-RU')), h('span', null, 'очков')),
          h('div', null, h('b', null, best), h('span', null, 'лучшая серия')),
          h('div', null, h('b', null, `${score}/${qs.length}`), h('span', null, 'верных'))),
        owner ? h('div', { class: 'qz-sent' }, icon('check', 16), 'Результат отправлен другу') : null,
        h('div', { class: 'qz-btns' },
          again ? h('button', { class: 'btn btn-primary btn-lg', onclick: () => { cleanup(); again(); } }, icon('refresh', 18), 'Ещё раз') : null,
          h('button', { class: 'btn btn-outline', onclick: () => { V.api('copyText', { text }); V.toast('Результат скопирован — отправьте его друзьям', { type: 'ok' }); } }, icon('copy', 18), 'Поделиться'),
          h('button', { class: 'btn btn-ghost', onclick: exit }, 'К тестам')));
      if (sent) sent.then((ok) => { const el = res.querySelector('.qz-sent'); if (el && !ok) el.remove(); });
      const arena = stage.querySelector('.qz-arena');
      V.clear(arena).append(res);
      if (pct >= 60) setTimeout(() => FX().confetti(stage, { n: pct === 100 ? 200 : 120, colors: [getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#1ed760', '#ffffff', '#b3b3b3'] }), 300);
    }
    next();
  }

  // ---------- экран ----------
  let feed = null;
  const loadFeed = async () => { if (!logged()) return (feed = null); try { feed = await V.api('quizFeed'); } catch (e) { feed = { error: e.message }; } return feed; };

  function orbit(names) {
    const list = names.slice(0, 8);
    return h('div', { class: 'qz-orbit', 'aria-hidden': 'true' },
      h('div', { class: 'qz-orbit-core' }, h('div', { class: 'qz-orbit-q' }, '?')),
      h('div', { class: 'qz-orbit-ring', style: { '--n': list.length || 1 } }, list.map((n, i) => h('div', { class: 'qz-orbit-i', style: { '--i': i } }, ava(n.name, 56, n.seed)))));
  }

  V.views.quiz = (view) => {
    const fakeNames = ['Аня', 'Макс', 'Лиза', 'Денис', 'Катя', 'Игорь'].map((n) => ({ name: n, seed: n }));
    const pool0 = friendPool();
    const hero = h('div', { class: 'hero qz-hero', style: { '--hc': '#3a3a3a' } },
      h('div', { class: 'qz-hero-scene' }, orbit(pool0.all.length ? pool0.all.map((f) => ({ name: f.name, seed: f.handle || f.id })) : fakeNames)),
      h('div', { class: 'info qz-hero-in' }, h('div', { class: 'kind' }, 'Тест'),
        h('h1', { class: 'rc-title' }, FX().kinetic('Насколько хорошо'), h('br'), FX().kinetic('ты знаешь друзей?')),
        h('p', { class: 'desc' }, 'Угадывайте, кто что слушает, проходите тесты друзей и узнайте, кто знает вас лучше всех.')));
    FX().parallax(hero, 14);
    const wrap = h('div', { class: 'hero-body qz-wrap', style: { '--hc': '#3a3a3a' } });
    V.setSticky({ color: '#3a3a3a' });
    V.setSticky({ title: 'Тест о друзьях', threshold: () => hero.offsetHeight - 64 });
    view.append(hero, wrap);

    if (!logged()) {
      wrap.append(FX().tilt(h('div', { class: 'qz-login', 'data-reveal': '' }, h('div', { class: 'qz-login-ic' }, icon('user', 30)),
        h('div', null, h('b', null, 'Войдите в аккаунт «Тише»'), h('span', null, 'Тесты работают через друзей из игры «Тише»: войдите тем же аккаунтом, и всё появится само.')),
        h('button', { class: 'btn btn-white', onclick: () => V.go('settings') }, 'Войти')), { max: 4 }));
      renderLocal(wrap);
      FX().reveal(view);
      return;
    }
    const body = h('div', { class: 'qz-body' }, h('div', { class: 'qz-loading' }, ui.spinner()));
    wrap.append(body);
    Promise.all([loadFeed(), loadRemote(true)]).then(() => { if (!body.isConnected) return; V.clear(body); render(body, view); FX().reveal(view); });
  };

  const startFriends = (view) => {
    const qs = friendQuestions(10);
    if (qs.length < 3) { V.toast('Пока мало данных: друзья должны послушать музыку в Justify — тогда появятся вопросы', { type: 'info' }); return; }
    play(view, qs, { title: 'Кто это слушает?', sub: 'по истории друзей', kind: 'friends', again: () => startFriends(view) });
  };
  const startFriendQuiz = async (view, f) => {
    try {
      const z = await V.api('quizGet', { owner: f.user_id });
      const qs = (z && z.questions) || [];
      if (qs.length < 3) { V.toast('В тесте слишком мало вопросов', { type: 'info' }); return; }
      const who = nameOf(f);
      play(view, qs, { title: `Насколько хорошо ты знаешь ${who}?`, sub: z.title || null, kind: 'friend', owner: f.user_id, again: () => startFriendQuiz(view, f) });
    } catch (e) { V.toast(e.message, { type: 'err' }); }
  };
  async function publishMine(btn) {
    const qs = myQuestions();
    if (qs.length < 4) { V.toast('Пока мало данных: послушайте музыку и полайкайте треки — тогда тест получится интереснее', { type: 'info' }); return; }
    if (btn) btn.disabled = true;
    try {
      const myName = (me().profile && nameOf(me().profile)) || 'меня';
      await V.api('quizPublish', { title: `Тест про ${myName}`, questions: shuffle(qs).slice(0, 10).map((x) => ({ q: x.q, sub: x.sub || undefined, o: x.o })) });
      V.toast('Тест опубликован — друзья увидят его в Justify', { type: 'ok' });
      toQuiz();
    } catch (e) { V.toast(e.message, { type: 'err' }); if (btn) btn.disabled = false; }
  }

  function render(body, view) {
    const { all, known } = friendPool();
    const fq = friendQuestions(10);
    const canFriends = fq.length >= 3;
    const s = st();
    const best = s && s.quiz.best;
    const err = feed && feed.error;
    if (err) body.append(h('div', { class: 'rc-note' }, icon('warn', 16), `Не удалось загрузить тесты: ${err}`));

    // Режимы.
    const mode = (cls, ic, kicker, title, text, act, note, i) => FX().tilt(h('div', { class: `qz-mode ${cls}`, 'data-reveal': '', style: { '--i': i } },
      h('div', { class: 'qz-mode-ic' }, icon(ic, 26)), h('div', { class: 'qz-mode-k' }, kicker), h('h3', null, title), h('p', null, text), note ? h('div', { class: 'qz-note' }, note) : null, h('div', { class: 'qz-mode-act' }, act)), { max: 6 });
    const mine = feed && feed.mine;
    const shareSw = ui.switch(sharing(), (on) => { const x = st(); if (!x) return; x.quiz.share = !!on; R().save(); if (on) flush(); else V.api('quizClear').then(() => V.toast('История для друзей удалена', { type: 'ok' })).catch(() => {}); }, 'Делиться историей прослушиваний с друзьями');
    body.append(h('div', { class: 'qz-modes' },
      mode('a', 'sparkle', 'Игра', 'Кто это слушает?', 'Угадайте по трекам, кто из друзей что включал. Быстрые ответы и серии дают больше очков.',
        h('button', { class: 'btn btn-primary', disabled: !canFriends || null, onclick: () => startFriends(view) }, icon('play', 18), 'Играть'),
        !all.length ? 'Добавьте друзей в панели «Друзья».' : !canFriends ? `Пока мало данных: друзья должны послушать музыку в Justify 1.7.1+. Есть история у ${known.length} из ${all.length}.` : best ? `Лучший результат: ${best}%` : `${fq.length} ${V.plural(fq.length, ['вопрос', 'вопроса', 'вопросов'])} по истории ${known.length} ${V.plural(known.length, ['друга', 'друзей', 'друзей'])}`, 0),
      mode('b', 'edit', 'Про меня', mine ? 'Ваш тест опубликован' : 'Тест про меня',
        mine ? `${mine.n} ${V.plural(mine.n, ['вопрос', 'вопроса', 'вопросов'])} · обновлён ${V.relDate(Date.parse(mine.updated_at))}. Друзья видят его во вкладке «Тесты друзей».` : 'Justify сам соберёт вопросы из вашей статистики: любимый исполнитель, трек месяца, когда вы слушаете музыку. Друзья пройдут его прямо в приложении.',
        h('div', { class: 'qz-mode-btns' }, (() => { const b = h('button', { class: 'btn btn-white', onclick: () => publishMine(b) }, icon(mine ? 'refresh' : 'plus', 18), mine ? 'Обновить вопросы' : 'Опубликовать тест'); return b; })(),
          mine ? h('button', { class: 'btn btn-outline', onclick: () => previewMine() }, 'Посмотреть') : null),
        null, 1)));
    body.append(h('div', { class: 'qz-share', 'data-reveal': '' }, shareSw, h('span', null, 'Друзья видят последние треки, которые вы дослушали, — из них строятся вопросы «Кто это слушает?». Выключите, чтобы скрыть и удалить историю.')));

    // Тесты друзей.
    const fr = (feed && feed.friends) || [];
    body.append(ui.section('Тесты друзей', fr.length ? h('div', { class: 'qz-friends' }, fr.map((f, i) => {
      const my = f.my;
      const pct = my ? Math.round((my.score / my.total) * 100) : null;
      return FX().tilt(h('div', { class: `qz-fcard ${my ? 'done' : 'new'}`, 'data-reveal': '', style: { '--i': i, '--c': V.hashColor(f.handle || f.user_id) }, role: 'button', tabindex: 0, onclick: () => startFriendQuiz(view, f), onkeydown: (e) => { if (e.key === 'Enter') startFriendQuiz(view, f); } },
        h('div', { class: 'qz-fcard-top' }, ava(nameOf(f), 56, f.handle || f.user_id), my ? h('div', { class: 'qz-badge', style: { '--p': pct } }, `${pct}%`) : h('div', { class: 'qz-badge new' }, 'Новый')),
        h('div', { class: 'qz-fcard-n ellipsis' }, nameOf(f)), h('div', { class: 'qz-fcard-s' }, `${f.n} ${V.plural(f.n, ['вопрос', 'вопроса', 'вопросов'])} · прошли ${f.passed}`),
        h('div', { class: 'qz-fcard-go' }, my ? (my.fresh ? 'Пройти ещё раз' : 'Тест обновился — пройти') : 'Пройти тест', icon('right', 16))), { max: 8 });
    })) : h('div', { class: 'qz-empty', 'data-reveal': '' }, icon('user', 22), all.length ? 'Друзья ещё не опубликовали тесты. Опубликуйте свой — и позовите их!' : 'Добавьте друзей из «Тише» в панели «Друзья», и здесь появятся их тесты.')));

    // Кто знает меня лучше всех.
    const board = (feed && feed.board) || [];
    if (mine) {
      body.append(ui.section('Кто знает вас лучше всех', board.length ? h('div', { class: 'qz-board', 'data-reveal': '' }, board.slice(0, 10).map((b, i) => h('div', { class: `qz-brow ${i < 3 ? `p${i + 1}` : ''}`, style: { '--i': i, '--p': b.pct } },
        h('div', { class: 'qz-brank' }, i + 1), ava(nameOf(b), 40, b.handle || b.user_id), h('div', { class: 'qz-bname ellipsis' }, nameOf(b)), h('div', { class: 'qz-bbar' }, h('i')), h('div', { class: 'qz-bpct' }, `${b.pct}%`))))
        : h('div', { class: 'qz-empty', 'data-reveal': '' }, icon('clock', 22), 'Пока никто не прошёл ваш тест. Расскажите друзьям — он уже ждёт их в Justify.')));
    }
    renderLocal(body);
  }

  function renderLocal(body) {
    const res = (st() && st().quiz.results) || [];
    if (!res.length) return;
    body.append(ui.section('Ваши результаты', h('div', { class: 'qz-results' }, res.slice(0, 8).map((r, i) => {
      const pct = Math.round((r.score / r.total) * 100);
      return h('div', { class: 'qz-res', 'data-reveal': '', style: { '--i': i } }, h('div', { class: 'qz-res-p', style: { '--p': pct } }, h('span', null, `${pct}%`)),
        h('div', { class: 'qz-res-m' }, h('div', { class: 'ellipsis' }, r.title), h('span', null, `${r.score} из ${r.total}${r.points ? ` · ${r.points.toLocaleString('ru-RU')} очков` : ''} · ${V.relDate(r.at)}`)));
    }))));
  }

  async function previewMine() {
    try {
      const z = await V.api('quizGet', { owner: me().user && me().user.id }).catch(() => null);
      const qs = (z && z.questions) || myQuestions().slice(0, 10);
      ui.modal({ title: 'Ваш тест', label: 'Ваш тест', wide: true,
        body: h('ol', { class: 'qz-made-list' }, qs.map((x) => h('li', null, h('b', null, x.q), h('span', null, ` — ${x.o[0]}`)))),
        foot: [h('button', { class: 'btn btn-outline', onclick: () => V.api('quizClear').then(() => { V.toast('Тест удалён', { type: 'ok' }); ui.topModal() && ui.topModal().close(); toQuiz(); }).catch((e) => V.toast(e.message, { type: 'err' })) }, icon('trash', 18), 'Удалить тест')] });
    } catch (e) { V.toast(e.message, { type: 'err' }); }
  }

  // ---------- уведомление о новых тестах друзей ----------
  V.bus.on('ready', () => setTimeout(async () => {
    if (!logged()) return;
    const f = await loadFeed();
    const s = st();
    if (!f || f.error || !s) return;
    s.quiz.seenQuiz = s.quiz.seenQuiz || {};
    const fresh = (f.friends || []).find((x) => !x.my && s.quiz.seenQuiz[x.user_id] !== x.updated_at);
    if (!fresh) return;
    s.quiz.seenQuiz[fresh.user_id] = fresh.updated_at; R().save();
    V.toast(`${nameOf(fresh)} опубликовал(а) тест о себе`, { ms: 12000, action: { label: 'Пройти', fn: () => V.go('quiz') } });
  }, 9000));

  // ---------- точки входа ----------
  Q.banner = () => h('button', { class: 'fr-quiz', onclick: () => V.go('quiz') }, icon('sparkle', 18),
    h('div', null, h('b', null, 'Насколько хорошо ты знаешь друзей?'), h('span', null, 'Тесты друзей и «Кто это слушает?»')), icon('right', 16));
  Q.promo = () => h('div', { class: 'rc-quiz', role: 'button', tabindex: 0, onclick: () => V.go('quiz') }, h('div', { class: 'rc-promo-ic' }, icon('user', 28)),
    h('div', null, h('b', null, 'Насколько хорошо ты знаешь друзей?'), h('span', null, 'Угадайте, кто что слушает, или опубликуйте тест про себя')), h('button', { class: 'btn btn-white' }, 'Пройти тест'));
  Q.data = { friendQuestions, myQuestions, friendPool, loadRemote, flush };
})();
