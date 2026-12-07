'use strict';
// Анализ треков: громкость, тишина в начале и конце, затухание, темп и первая доля, тональность,
// «яркость» и плотность звука. Из этого получаются настроение трека (для «Любимых» и «Моей волны»)
// и план DJ-перехода. Аудио декодируется в браузере, а вся математика идёт в фоновом потоке.
(() => {
  const V = window.V;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const AN = (V.analysis = {});
  const VERSION = 2;

  AN.MOODS = [
    { id: 'aggressive', name: 'Агрессивное', color: '#ff453a', ic: 'fire' },
    { id: 'energetic', name: 'Бодрое', color: '#ff9f0a', ic: 'bolt' },
    { id: 'happy', name: 'Весёлое', color: '#ffd60a', ic: 'sun' },
    { id: 'dance', name: 'Танцевальное', color: '#bf5af2', ic: 'eq' },
    { id: 'calm', name: 'Спокойное', color: '#64d2ff', ic: 'cloud' },
    { id: 'sad', name: 'Грустное', color: '#7d7aff', ic: 'drop' },
  ];
  const MOOD = new Map(AN.MOODS.map((m) => [m.id, m]));
  AN.mood = (id) => MOOD.get(id) || null;

  // ---------- фоновый поток с расчётами ----------
  const WORKER = String.raw`
'use strict';
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      const half = len >> 1;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
const hann = (n) => { const w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); return w; };
const pct = (arr, q) => { if (!arr.length) return -120; const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; };
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) {
  const n = a.length; let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; sa += x * x; sb += y * y; }
  return s / Math.sqrt(sa * sb + 1e-12);
}
function analyze(x, sr) {
  const dur = x.length / sr;
  // 1. Громкость по кадрам 46 мс: тишина, динамика, затухание.
  const H1 = 1024;
  const nF = Math.floor(x.length / H1);
  const db = new Float32Array(nF);
  for (let i = 0; i < nF; i++) {
    let s = 0;
    for (let j = i * H1, e = j + H1; j < e; j++) s += x[j] * x[j];
    db[i] = 10 * Math.log10(s / H1 + 1e-12);
  }
  const p95all = pct(db, 0.95);
  const thr = Math.max(-58, p95all - 42);
  let i0 = 0; while (i0 < nF && db[i0] < thr) i0++;
  let i1 = nF - 1; while (i1 > i0 && db[i1] < thr) i1--;
  if (i1 - i0 < 20) throw new Error('слишком тихо или коротко');
  const s0 = i0 * H1 / sr;
  const s1 = (i1 + 1) * H1 / sr;
  const body = db.subarray(i0, i1 + 1);
  let pw = 0; for (const v of body) pw += Math.pow(10, v / 10);
  const loud = 10 * Math.log10(pw / body.length + 1e-12);
  const p10 = pct(body, 0.1), p50 = pct(body, 0.5), p95 = pct(body, 0.95);
  let j = i1; while (j > i0 && db[j] < p50 - 6) j--;
  const fo = (i1 - j) * H1 / sr;
  let k = i0; while (k < i1 && db[k] < p50 - 6) k++;
  const fi = (k - i0) * H1 / sr;

  // 2. Спектр центральной части (до 120 с): яркость, шумность, бас, новизна для темпа.
  const N = 1024, HOP = 512, fps = sr / HOP;
  const a0 = i0 * H1, a1 = (i1 + 1) * H1;
  const span = Math.min(a1 - a0, Math.round(120 * sr));
  const st = a0 + Math.max(0, Math.floor((a1 - a0 - span) / 2));
  const frames = Math.max(0, Math.floor((span - N) / HOP));
  const win = hann(N);
  const re = new Float64Array(N), im = new Float64Array(N);
  const nb = N / 2;
  const binHz = sr / N;
  const prev = new Float32Array(nb);
  const nov = new Float32Array(frames);
  const fE = new Float32Array(frames);
  const fC = new Float32Array(frames), fF = new Float32Array(frames), fB = new Float32Array(frames), fH = new Float32Array(frames);
  const kMax = Math.min(nb - 1, Math.round(8000 / binHz));
  const kBass = Math.round(150 / binHz), kHigh = Math.round(4000 / binHz), kFlux = Math.min(nb - 1, Math.round(6000 / binHz));
  for (let f = 0; f < frames; f++) {
    const off = st + f * HOP;
    for (let i = 0; i < N; i++) { re[i] = x[off + i] * win[i]; im[i] = 0; }
    fft(re, im);
    let sm = 0, sf = 0, sl = 0, e = 0, eb = 0, eh = 0, flux = 0;
    for (let q = 1; q <= kMax; q++) {
      const m = Math.sqrt(re[q] * re[q] + im[q] * im[q]);
      const p = m * m;
      sm += m; sf += q * binHz * m; sl += Math.log(m + 1e-9); e += p;
      if (q <= kBass) eb += p;
      if (q >= kHigh) eh += p;
      if (q <= kFlux) { const lm = Math.log(1 + 100 * m); const d = lm - prev[q]; if (d > 0) flux += d; prev[q] = lm; }
    }
    fE[f] = e; nov[f] = flux;
    fC[f] = sm > 0 ? sf / sm : 0;
    fF[f] = sm > 0 ? Math.exp(sl / kMax) / (sm / kMax) : 0;
    fB[f] = e > 0 ? eb / e : 0;
    fH[f] = e > 0 ? eh / e : 0;
  }
  let eMax = 0; for (const e of fE) if (e > eMax) eMax = e;
  let wS = 0, cen = 0, flat = 0, bass = 0, high = 0;
  for (let f = 0; f < frames; f++) {
    if (fE[f] < eMax * 1e-4) continue;
    const w = Math.sqrt(fE[f]);
    wS += w; cen += w * fC[f]; flat += w * fF[f]; bass += w * fB[f]; high += w * fH[f];
  }
  if (wS > 0) { cen /= wS; flat /= wS; bass /= wS; high /= wS; }

  // 3. Темп: автокорреляция кривой новизны с мягким предпочтением 120 BPM.
  const L = Math.round(fps * 0.5);
  const nv = new Float32Array(frames);
  let acc = 0;
  const cs = new Float64Array(frames + 1);
  for (let f = 0; f < frames; f++) { acc += nov[f]; cs[f + 1] = acc; }
  for (let f = 0; f < frames; f++) {
    const lo = Math.max(0, f - L), hi = Math.min(frames, f + L + 1);
    const m = (cs[hi] - cs[lo]) / (hi - lo);
    nv[f] = Math.max(0, nov[f] - m);
  }
  // Сглаживаем кривую: при дробном периоде (в кадрах) удары иначе делятся между соседними задержками,
  // и темп ошибочно получается вдвое медленнее.
  const SM = [0.06, 0.24, 0.4, 0.24, 0.06];
  const nvs = new Float32Array(frames);
  for (let f = 0; f < frames; f++) { let s = 0; for (let q = -2; q <= 2; q++) { const g = f + q; if (g >= 0 && g < frames) s += SM[q + 2] * nv[g]; } nvs[f] = s; }
  let r0 = 0; for (let f = 0; f < frames; f++) r0 += nvs[f] * nvs[f];
  const lagMin = Math.floor(fps * 60 / 200), lagMax = Math.ceil(fps * 60 / 55);
  const ac = new Float64Array(lagMax * 2 + 2);
  for (let lag = 1; lag < ac.length && lag < frames; lag++) {
    let s = 0;
    for (let f = 0; f + lag < frames; f++) s += nvs[f] * nvs[f + lag];
    ac[lag] = s / (frames - lag);
  }
  const r0n = r0 / Math.max(1, frames);
  let best = 0, bestS = -1;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    const bpm = 60 * fps / lag;
    const w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    const s2 = 2 * lag < ac.length ? ac[2 * lag] : 0;
    const s = w * (ac[lag] + 0.5 * s2);
    if (s > bestS) { bestS = s; best = lag; }
  }
  let lagF = best;
  if (best > lagMin && best < lagMax) {
    const y0 = ac[best - 1], y1 = ac[best], y2 = ac[best + 1];
    const den = y0 - 2 * y1 + y2;
    if (den < 0) lagF = best + 0.5 * (y0 - y2) / den;
  }
  const bpm = lagF > 0 ? 60 * fps / lagF : 0;
  const pulse = r0n > 0 ? Math.max(0, ac[best] / r0n) : 0;
  // Фаза доли: где на сетке с этим периодом сильнее всего удары.
  let ph = 0, phS = -1;
  for (let p = 0; p < Math.ceil(lagF); p++) {
    let s = 0;
    for (let t = p; t < frames; t += lagF) s += nv[Math.round(t)] || 0;
    if (s > phS) { phS = s; ph = p; }
  }
  const period = lagF / fps;
  const tPh = (st + ph * HOP + N / 2) / sr;
  const b0 = period > 0 ? s0 + (((tPh - s0) % period) + period) % period : s0;
  // Плотность событий: пики новизны выше порога.
  let mean = 0, sd = 0;
  for (const v of nv) mean += v;
  mean /= Math.max(1, frames);
  for (const v of nv) sd += (v - mean) * (v - mean);
  sd = Math.sqrt(sd / Math.max(1, frames));
  let peaks = 0, last = -10;
  for (let f = 1; f < frames - 1; f++) {
    if (nv[f] > mean + 0.6 * sd && nv[f] >= nv[f - 1] && nv[f] > nv[f + 1] && f - last >= 3) { peaks++; last = f; }
  }
  const onsets = peaks / Math.max(1, frames / fps);

  // 4. Тональность: хромаграмма по длинным окнам и профили Крумхансла.
  const NK = 4096, HK = 4096;
  const kf = Math.max(0, Math.floor((span - NK) / HK));
  const winK = hann(NK);
  const reK = new Float64Array(NK), imK = new Float64Array(NK);
  const chroma = new Float64Array(12);
  const bk = sr / NK;
  const q0 = Math.ceil(55 / bk), q1 = Math.min(NK / 2 - 1, Math.floor(2000 / bk));
  const pcs = new Int8Array(q1 + 1);
  for (let q = q0; q <= q1; q++) pcs[q] = ((Math.round(69 + 12 * Math.log2(q * bk / 440)) % 12) + 12) % 12;
  for (let f = 0; f < kf; f++) {
    const off = st + f * HK;
    for (let i = 0; i < NK; i++) { reK[i] = x[off + i] * winK[i]; imK[i] = 0; }
    fft(reK, imK);
    let fr = 0;
    const tmp = new Float64Array(12);
    for (let q = q0; q <= q1; q++) { const m = Math.sqrt(reK[q] * reK[q] + imK[q] * imK[q]); tmp[pcs[q]] += m; fr += m; }
    if (fr > 0) for (let c = 0; c < 12; c++) chroma[c] += tmp[c] / fr;
  }
  let key = 0, mode = 1, ks = -1, bMaj = -1, bMin = -1;
  for (let r = 0; r < 12; r++) {
    const rot = Array.from({ length: 12 }, (_, i) => chroma[(i + r) % 12]);
    const cM = corr(rot, MAJ), cm = corr(rot, MIN);
    if (cM > bMaj) bMaj = cM;
    if (cm > bMin) bMin = cm;
    if (cM > ks) { ks = cM; key = r; mode = 1; }
    if (cm > ks) { ks = cm; key = r; mode = 0; }
  }
  return {
    d: dur, l: loud, dy: p95 - p10, s0, s1, fo, fi,
    c: cen, f: flat, ba: bass, hi: high,
    bpm, pu: pulse, b0, o: onsets,
    k: key, m: mode, ks, mm: bMaj - bMin,
  };
}
onmessage = (e) => {
  const { id, data, sr } = e.data;
  try { postMessage({ id, f: analyze(data, sr) }); } catch (err) { postMessage({ id, error: String((err && err.message) || err) }); }
};
`;
  let worker = null;
  let wid = 0;
  const waiting = new Map();
  function getWorker() {
    if (worker) return worker;
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.error) w.reject(new Error(e.data.error)); else w.resolve(e.data.f);
    };
    worker.onerror = (e) => { console.warn('Анализ: ошибка потока', e.message); for (const w of waiting.values()) w.reject(new Error('поток анализа упал')); waiting.clear(); worker = null; };
    return worker;
  }
  const crunch = (data, sr) => new Promise((resolve, reject) => {
    const id = ++wid;
    waiting.set(id, { resolve, reject });
    getWorker().postMessage({ id, data, sr }, [data.buffer]);
  });
  AN.crunch = crunch;

  // ---------- декодирование ----------
  const SR = 22050;
  async function decode(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 20000) throw new Error('файл слишком маленький');
    const ac = new OfflineAudioContext(1, 1, SR);
    const ab = await ac.decodeAudioData(buf);
    if (ab.duration > 15 * 60) throw new Error('слишком длинный трек');
    const n = ab.length;
    const out = new Float32Array(n);
    const ch = ab.numberOfChannels;
    for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i]; }
    if (ch > 1) for (let i = 0; i < n; i++) out[i] /= ch;
    return { data: out, sr: ab.sampleRate };
  }
  AN.decode = decode;

  // ---------- хранение ----------
  const store = () => { if (!V.lib.af || typeof V.lib.af !== 'object') V.lib.af = {}; return V.lib.af; };
  const memo = new Map();
  const r2 = (x, n = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : 0);
  function pack(f) {
    return { v: VERSION, at: Date.now(), d: r2(f.d, 1), l: r2(f.l, 1), dy: r2(f.dy, 1), s0: r2(f.s0), s1: r2(f.s1), fo: r2(f.fo, 1), fi: r2(f.fi, 1),
      c: Math.round(f.c), f: r2(f.f, 3), ba: r2(f.ba, 3), hi: r2(f.hi, 3), bpm: r2(f.bpm, 1), pu: r2(f.pu, 3), b0: r2(f.b0, 3), o: r2(f.o), k: f.k, m: f.m, ks: r2(f.ks), mm: r2(f.mm, 3) };
  }
  AN.get = (t) => {
    if (!t || !t.id) return null;
    const f = store()[t.id] || memo.get(t.id);
    if (!f || f.err || f.v !== VERSION) return null;
    if (f.e === undefined) Object.defineProperty(f, 'e', { value: energy(f), enumerable: false, writable: true });
    return f;
  };
  AN.has = (t) => !!AN.get(t);
  AN.failed = (t) => { const f = t && (store()[t.id] || memo.get(t.id)); return !!(f && f.err && Date.now() - f.at < 7 * 864e5); };
  function save(t, f, persist) {
    const box = persist ? store() : null;
    if (box) {
      box[t.id] = f;
      const ids = Object.keys(box);
      if (ids.length > 6000) ids.sort((a, b) => (box[a].at || 0) - (box[b].at || 0)).slice(0, ids.length - 6000).forEach((id) => delete box[id]);
      V.store.changed('analysis', true);
    } else {
      memo.set(t.id, f);
      if (memo.size > 800) memo.delete(memo.keys().next().value);
    }
  }
  const inLibrary = (t) => !!(V.lib.tracks[t.id]);

  // ---------- настроение ----------
  const nz = (x, lo, hi) => clamp((x - lo) / (hi - lo));
  function energy(f) {
    return clamp(0.45 * nz(f.l, -24, -7) + 0.25 * nz(f.o, 0.8, 5) + 0.15 * nz(f.c, 700, 3200) + 0.15 * nz(f.f, 0.05, 0.32));
  }
  AN.energy = energy;
  const KW = {
    aggressive: /metal|hardcore|\bcore\b|thrash|deathcore|grind|dubstep|\bdrill\b|phonk|\brage\b|scream|\bhate\b|\bwar\b|агресс|ярост|ненавист|злост|(?:^|[^а-яё])зл(?:ой|ая|ые)(?![а-яё])|войн/i,
    energetic: /energy|power|\brun\b|workout|\bgym\b|\bdrive\b|speed|\bfire\b|бег|драйв|энерги|бодр|огонь|скорост/i,
    happy: /happy|\bjoy|sunshine|summer|smile|\bfun\b|good vibes|весел|счаст|солнц|(?:^|[^а-яё])лето|улыб|радост|праздн/i,
    dance: /dance|disco|\bhouse\b|techno|\bclub\b|remix|\bedm\b|groove|funk|танц|диско|клуб|ремикс|дискотек/i,
    calm: /\bcalm|chill|relax|ambient|\bsleep|piano|acoustic|lo-?fi|meditat|\brain\b|спокой|релакс|(?:^|[^а-яё])сон(?![а-яё])|колыбел|медитац|тишин|дожд|акустик/i,
    sad: /\bsad\b|\bcry|tears|alone|lonely|broken|\bpain\b|miss you|goodbye|slowed|грус|печал|слез|одиноч|(?:^|[^а-яё])боль|прощ|тоск|разбит|плач/i,
  };
  // Громкость частично выравниваем по медиатеке: у современного мастеринга и старых записей разный уровень,
  // поэтому «тихий» трек — тихий относительно того, что вы обычно слушаете.
  let loudRef = null;
  function libLoud() {
    const box = store();
    const ids = Object.keys(box);
    if (loudRef && loudRef.n === ids.length) return loudRef.med;
    const ls = [];
    for (const id of ids) { const f = box[id]; if (f && !f.err && f.v === VERSION && Number.isFinite(f.l)) ls.push(f.l); }
    let med = -18;
    if (ls.length >= 8) { ls.sort((x, y) => x - y); med = ls[Math.floor(ls.length / 2)]; }
    loudRef = { n: ids.length, med };
    return med;
  }
  // Веса подобраны на размеченной музыке разных жанров. Лучше всего различаются агрессивное, весёлое,
  // танцевальное и спокойное; бодрое с агрессивным и спокойное с грустным — соседи, поэтому трек
  // с близкими оценками попадает в оба фильтра (см. AN.moodsOf).
  AN.scores = (t, f = AN.get(t)) => {
    const out = {};
    if (f) {
      const l = f.l - 0.6 * clamp(libLoud() + 18, -6, 8);
      const conf = nz(f.pu, 0.25, 0.55); // насколько можно верить темпу: без чёткой пульсации — к середине
      const nL = nz(l, -26, -8);
      const nT = nz(f.bpm, 65, 170) * conf + 0.35 * (1 - conf);
      const nO = nz(f.o, 0.8, 5.5);
      const nC = nz(f.c, 500, 2500);
      const nF = nz(f.f, 0.02, 0.45);
      const nP = nz(f.pu, 0.2, 0.8);
      const maj = clamp(0.5 + (f.mm || 0) * 3);
      const nB = nz(f.ba, 0.02, 0.8);
      const nD = nz(f.dy, 5, 25);
      const half = f.bpm > 150 ? f.bpm / 2 : f.bpm;
      const dT = conf * Math.max(Math.exp(-Math.pow((f.bpm - 124) / 16, 2)), 0.8 * Math.exp(-Math.pow((half - 124) / 16, 2)));
      out.aggressive = 0.3 * nF + 0.22 * nL + 0.16 * nC + 0.12 * nB + 0.1 * (1 - nD) + 0.1 * (1 - maj);
      out.energetic = 0.32 * nP + 0.22 * nL + 0.18 * nO + 0.16 * nF + 0.12 * nT;
      out.happy = 0.42 * maj + 0.22 * nP + 0.14 * nO + 0.12 * (1 - nF) + 0.1 * nT;
      out.dance = 0.28 * nO + 0.26 * nP + 0.18 * nB + 0.16 * dT + 0.12 * nL;
      out.calm = 0.22 * (1 - nC) + 0.2 * (1 - nF) + 0.18 * (1 - nO) + 0.16 * (1 - nL) + 0.1 * (1 - nT) + 0.14 * maj;
      out.sad = 0.26 * (1 - maj) + 0.2 * (1 - nL) + 0.16 * (1 - nB) + 0.12 * (1 - nO) + 0.1 * (1 - nP) + 0.08 * (1 - nT) + 0.08 * nD;
    }
    const text = t ? `${t.title || ''} ${t.artist || ''} ${t.album || ''} ${t.genre || ''}`.replace(/ё/gi, 'е') : '';
    for (const m of AN.MOODS) {
      const base = out[m.id] !== undefined ? out[m.id] : null;
      const kw = KW[m.id].test(text) ? 0.12 : 0;
      out[m.id] = base === null ? (kw ? 0.5 + kw : 0) : clamp(base + kw);
    }
    return out;
  };
  const manual = () => { if (!V.lib.moods || typeof V.lib.moods !== 'object') V.lib.moods = {}; return V.lib.moods; };
  AN.manualMood = (t) => (t ? manual()[t.id] || null : null);
  // Основное настроение: ручная отметка, иначе — по анализу звука.
  AN.moodOf = (t) => {
    if (!t) return null;
    const m = manual()[t.id];
    if (m) return m;
    const f = AN.get(t);
    if (!f) return null;
    const sc = AN.scores(t, f);
    let best = null;
    for (const k of Object.keys(sc)) if (!best || sc[k] > sc[best]) best = k;
    return best;
  };
  // Настроения для фильтров: основное и второе, если оценки почти равны (трек «на границе»).
  AN.moodsOf = (t) => {
    if (!t) return [];
    const m = manual()[t.id];
    if (m) return [m];
    const f = AN.get(t);
    if (!f) return [];
    const sc = AN.scores(t, f);
    const ids = Object.keys(sc).sort((a, b) => sc[b] - sc[a]);
    return sc[ids[1]] >= sc[ids[0]] - 0.05 ? ids.slice(0, 2) : ids.slice(0, 1);
  };
  AN.setMood = (tracks, id) => {
    const box = manual();
    for (const t of tracks) { if (!t) continue; if (id) box[t.id] = id; else delete box[t.id]; }
    V.store.changed('moods', true);
    V.bus.emit('analysis', { ids: tracks.map((t) => t && t.id) });
  };
  // Сравнение двух треков по звучанию (для «Моей волны»): 0 — непохожи, 1 — очень похожи.
  AN.similar = (a, b) => {
    const fa = AN.get(a);
    const fb = AN.get(b);
    if (!fa || !fb) return null;
    const d = Math.abs(energy(fa) - energy(fb)) * 1.4 + Math.abs(nz(fa.bpm, 65, 170) - nz(fb.bpm, 65, 170)) * 0.6 + Math.abs(nz(fa.c, 700, 3200) - nz(fb.c, 700, 3200)) * 0.5 + Math.abs((fa.m || 0) - (fb.m || 0)) * 0.25;
    return clamp(1 - d / 1.6);
  };
  const KEYS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const CAMELOT_MAJ = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
  const CAMELOT_MIN = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];
  AN.keyName = (f) => (f ? `${KEYS[f.k] || '?'}${f.m ? '' : 'm'} · ${(f.m ? CAMELOT_MAJ : CAMELOT_MIN)[f.k] || ''}` : '');

  // ---------- очередь анализа ----------
  const jobs = new Map();
  const queue = [];
  let running = 0;
  const MAX = 2;
  function pump() {
    while (running < MAX && queue.length) {
      const j = queue.shift();
      if (j.cancelled) continue;
      running++;
      run(j).then(j.resolve, j.reject).finally(() => { running--; jobs.delete(j.t.id); pump(); });
    }
  }
  async function playableOf(t, net) {
    if (t.src !== 'meta') return t;
    const m = V.store.matchOf(t);
    if (m) return m;
    if (!net) return null;
    return V.player.resolve(t);
  }
  async function run(j) {
    const { t, net } = j;
    const pl = await playableOf(t, net);
    if (!pl) throw new Error('нет источника');
    const r = await V.api('analysisUrl', { track: V.store.clean(pl), net: !!net });
    if (!r || !r.url) throw new Error('нет файла');
    const { data, sr } = await decode(r.url);
    const f = pack(await crunch(data, sr));
    save(t, f, inLibrary(t) || j.persist);
    V.bus.emit('analysis', { ids: [t.id] });
    return f;
  }
  // net: можно ли качать трек из сети (иначе — только кэш и локальные файлы).
  AN.analyze = (t, { net = false, front = false, persist = false } = {}) => {
    if (!t || !t.id) return Promise.resolve(null);
    if (AN.get(t)) return Promise.resolve(AN.get(t));
    const have = jobs.get(t.id);
    if (have) { if (net) have.net = true; return have.p; }
    const j = { t, net, persist, cancelled: false };
    j.p = new Promise((resolve, reject) => { j.resolve = resolve; j.reject = reject; });
    j.p.catch((e) => {
      if (j.cancelled) return;
      // Не удалось — запоминаем, чтобы не пытаться снова каждый раз (повтор через неделю).
      if (net || /декод|слишком|тихо|HTTP 4/.test(e.message)) save(t, { v: VERSION, err: String(e.message).slice(0, 60), at: Date.now() }, inLibrary(t));
    });
    jobs.set(t.id, j);
    if (front) queue.unshift(j); else queue.push(j);
    pump();
    return j.p;
  };
  AN.busy = () => running > 0 || queue.length > 0;

  // Массовый анализ (кнопка «Определить настроение» в «Любимых»).
  let bulk = null;
  AN.bulk = () => bulk;
  AN.runBulk = (tracks) => {
    if (bulk) return bulk;
    const list = tracks.filter((t) => t && !AN.get(t) && !AN.failed(t) && t.src !== 'url');
    if (!list.length) return null;
    const b = (bulk = { total: list.length, done: 0, failed: 0, cancelled: false, cancel: () => { b.cancelled = true; for (const t of list) { const j = jobs.get(t.id); if (j && queue.includes(j)) { j.cancelled = true; queue.splice(queue.indexOf(j), 1); jobs.delete(t.id); } } finish(); } });
    const finish = () => { if (bulk === b) { bulk = null; V.bus.emit('analysis-progress', b); V.bus.emit('analysis', { ids: [] }); } };
    V.bus.emit('analysis-progress', b);
    let left = list.length;
    for (const t of list) {
      AN.analyze(t, { net: true }).then(() => {}, () => { b.failed++; }).finally(() => {
        if (b.cancelled) return;
        b.done++;
        left--;
        V.bus.emit('analysis-progress', b);
        if (!left) finish();
      });
    }
    return b;
  };

  // ---------- автоматический анализ ----------
  // Играющий трек: как только он целиком оказался в кэше (или это локальный файл) — анализируем.
  let startTimer = null;
  AN.onStart = (track, playable) => {
    clearTimeout(startTimer);
    if (!track || AN.get(track) || AN.failed(track)) return;
    let tries = 0;
    const attempt = () => {
      if (!V.player.isCurrent(track) || AN.get(track)) return;
      tries++;
      const local = playable && (playable.src === 'local');
      V.api('analysisUrl', { track: V.store.clean(playable), net: false }).then((r) => {
        if (r && r.url) AN.analyze(track, { front: true }).catch(() => {});
        else if (tries < 6 && !local) startTimer = setTimeout(attempt, tries * 15000);
      }).catch(() => {});
    };
    startTimer = setTimeout(attempt, playable && playable.src === 'local' ? 800 : 6000);
  };
  // Следующий трек скачан в кэш — анализируем заранее, чтобы DJ-переход знал его темп и тишину.
  AN.onPrefetch = (track, playable) => {
    if (!track || AN.get(track) || AN.failed(track)) return;
    let tries = 0;
    const attempt = () => {
      tries++;
      V.api('analysisUrl', { track: V.store.clean(playable), net: false }).then((r) => {
        if (r && r.url) AN.analyze(track, { persist: true }).catch(() => {});
        else if (tries < 5) setTimeout(attempt, 8000 * tries);
      }).catch(() => {});
    };
    setTimeout(attempt, 3000);
  };
  // В простое понемногу анализируем то, что уже лежит на диске (кэш и локальные файлы).
  let idleTimer = null;
  function idle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(async () => {
      if (!V.lib || AN.busy() || bulk) { idle(); return; }
      const cand = [...V.lib.liked.map((x) => V.lib.tracks[x.id]), ...V.lib.local.map((x) => V.lib.tracks[x.id])].filter((t) => t && !AN.get(t) && !AN.failed(t)).slice(0, 40);
      for (const t of cand) {
        try {
          const pl = t.src === 'meta' ? V.store.matchOf(t) : t;
          if (!pl) continue;
          const r = await V.api('analysisUrl', { track: V.store.clean(pl), net: false });
          if (r && r.url) { await AN.analyze(t).catch(() => {}); break; }
        } catch {}
      }
      idle();
    }, 25000);
  }
  V.bus.on('ready', () => idle());
})();
