'use strict';
/* SP-GRAVITY v9 — سیاه‌چاله، غبار کیهانی، پرتاب کره، ضبط WAV، خروجی MIDI،
   ذخیرهٔ خودکار، Undo/Redo، لینک اشتراک، ابزارهای لمسی سکوئنسر و Tap Tempo.
   به state و توابع اسکریپت اصلی index.html تکیه دارد. */
(() => {
  const $ = id => document.getElementById(id);
  const DRUM_KEYS = ['kick', 'snare', 'rim', 'ch', 'oh', 'perc'];
  const STORE = 'sp_gravity_session_v9';

  /* ---------- جلوه‌های تصویری روی چاه مرکزی ---------- */
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fxc = document.createElement('canvas');
  fxc.className = 'fx-layer';
  const fx = fxc.getContext('2d');
  const N = reduceMotion ? 0 : 150;
  const P = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), vx: 0, vy: 0, s: 0.5 + Math.random() * 1.6 }));
  const kicks = [], waves = [];
  let hole = null; // { t0, riser, gain, releasing }

  window.SP_FX_VISUAL = { kick: time => { kicks.push(time); if (kicks.length > 32) kicks.shift(); } };

  function drawFx() {
    requestAnimationFrame(drawFx);
    const host = fxc.parentElement;
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (fxc.width !== Math.floor(w * dpr) || fxc.height !== Math.floor(h * dpr)) {
      fxc.width = Math.floor(w * dpr); fxc.height = Math.floor(h * dpr);
    }
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fx.clearRect(0, 0, w, h);

    const v = state.vectors[state.focusedVec];
    // موقعیت تقریبی کره (همان تصویرسازی drawHeroWell)
    const persp = 0.84 + (1 - v.y) * 0.28;
    const sx = w * 0.5 + (v.x - 0.5) * w * 0.92 * persp;
    const sy = Math.min(h - 8, h * 0.16 + (1 - v.y) * h * 0.68 + (state.gravity > 0.06 ? -1 : 1) * h * 0.14);
    const holding = hole && !hole.releasing;
    const hx = holding ? w / 2 : sx, hy = holding ? h / 2 : sy;
    const depth = holding ? Math.min(1, (audioCtx.currentTime - hole.t0) / 4) : 0;

    while (audioCtx && kicks.length && kicks[0] <= audioCtx.currentTime) {
      kicks.shift(); waves.push({ x: hx, y: hy, r: 14, a: 0.5 });
    }

    const pull = holding ? 0.5 + depth * 1.6 : -state.gravity * 0.22 + 0.06;
    const lift = state.gravity > 0 ? -state.gravity * 0.035 : 0;
    for (const p of P) {
      let px = p.x * w, py = p.y * h;
      const dx = hx - px, dy = hy - py, d = Math.hypot(dx, dy) + 14;
      p.vx += (dx / d) * pull * 0.09 + (-dy / d) * (holding ? 0.16 : 0.025);
      p.vy += (dy / d) * pull * 0.09 + (dx / d) * (holding ? 0.16 : 0.025) + lift;
      p.vx *= 0.96; p.vy *= 0.96;
      const boost = 1 + state.energy * 1.8;
      px += p.vx * boost; py += p.vy * boost;
      if (d < (holding ? 20 + depth * 26 : 24) || px < -6 || px > w + 6 || py < -6 || py > h + 6) {
        if (Math.random() < 0.5) { px = Math.random() * w; py = Math.random() < 0.5 ? 0 : h; }
        else { px = Math.random() < 0.5 ? 0 : w; py = Math.random() * h; }
        p.vx = p.vy = 0;
      }
      p.x = px / w; p.y = py / h;
      fx.strokeStyle = state.gravity > 0.12 ? 'rgba(125,230,255,0.75)' : (state.gravity < -0.12 ? 'rgba(255,196,110,0.75)' : 'rgba(190,215,255,0.6)');
      fx.lineWidth = p.s;
      fx.beginPath(); fx.moveTo(px - p.vx * 3, py - p.vy * 3); fx.lineTo(px + 0.5, py); fx.stroke();
    }

    for (let i = waves.length - 1; i >= 0; i--) {
      const s = waves[i];
      s.r += 6; s.a *= 0.91;
      fx.strokeStyle = `rgba(160,220,255,${s.a.toFixed(3)})`;
      fx.lineWidth = 2;
      fx.beginPath(); fx.ellipse(s.x, s.y, s.r * 1.5, s.r * 0.6, 0, 0, Math.PI * 2); fx.stroke();
      if (s.a < 0.03) waves.splice(i, 1);
    }

    if (holding) {
      const R = 16 + depth * Math.min(w, h) * 0.24;
      const g = fx.createRadialGradient(hx, hy, R * 0.6, hx, hy, R * 2.6);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.36, 'rgba(255,170,60,0.85)');
      g.addColorStop(0.5, 'rgba(167,90,250,0.45)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      fx.fillStyle = g;
      fx.beginPath(); fx.arc(hx, hy, R * 2.6, 0, Math.PI * 2); fx.fill();
      fx.fillStyle = '#000';
      fx.beginPath(); fx.arc(hx, hy, R, 0, Math.PI * 2); fx.fill();
      fx.save(); fx.translate(hx, hy); fx.rotate(performance.now() / 260);
      fx.strokeStyle = 'rgba(255,225,170,0.9)'; fx.lineWidth = 2;
      fx.beginPath(); fx.arc(0, 0, R * 1.18, 0, Math.PI * 1.35); fx.stroke();
      fx.restore();
    }
  }

  /* ---------- سیاه‌چاله: نگه دار تا همه‌چیز فرو بریزد، رها کن تا منفجر شود ---------- */
  let wantHole = false;
  async function holeStart() {
    if (wantHole) return;
    wantHole = true;
    await initAudio();
    if (!wantHole || (hole && !hole.releasing)) return;
    const c = audioCtx, t = c.currentTime;
    autoMix.holeLP.frequency.cancelScheduledValues(t);
    autoMix.holeLP.frequency.setValueAtTime(18000, t);
    autoMix.holeLP.frequency.exponentialRampToValueAtTime(170, t + 4);
    // رایزر نویزی که فیلتر کل میکس روی آن اثر ندارد
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3.5;
    bp.frequency.setValueAtTime(260, t); bp.frequency.exponentialRampToValueAtTime(8500, t + 4);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.26, t + 4);
    src.connect(bp); bp.connect(g); g.connect(autoMix.glue); src.start(t);
    hole = { t0: t, src, g, releasing: false };
    $('holeBtn').classList.add('active'); $('holeBtn').setAttribute('aria-pressed', 'true');
    document.body.classList.add('in-hole');
  }

  function holeRelease(cancel = false) {
    wantHole = false;
    if (!hole || hole.releasing) return;
    const h = hole, c = audioCtx, now = c.currentTime;
    h.releasing = true;
    // انفجار روی ضرب بعدی (کوانتیزه) وقتی سکوئنسر در حال پخش است
    let t = now + 0.02;
    if (state.playing) {
      const s16 = 60 / state.bpm / 4;
      const toBeat = (4 - (curStep % 4)) % 4;
      const beat = nextNoteTime + toBeat * s16;
      if (beat > now && beat - now < 1) t = beat;
    }
    setTimeout(() => {
      document.body.classList.remove('in-hole');
      $('holeBtn').classList.remove('active'); $('holeBtn').setAttribute('aria-pressed', 'false');
      if (hole === h) hole = null;
      if (!cancel) waves.push({ x: fxc.clientWidth / 2, y: fxc.clientHeight / 2, r: 10, a: 1 }, { x: fxc.clientWidth / 2, y: fxc.clientHeight / 2, r: 60, a: 0.8 });
      P.forEach(p => { const a = Math.random() * Math.PI * 2, s = 4 + Math.random() * 9; p.x = 0.5; p.y = 0.5; p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s; });
    }, Math.max(0, (t - now) * 1000));

    const f = autoMix.holeLP.frequency;
    if (f.cancelAndHoldAtTime) f.cancelAndHoldAtTime(t - 0.01); else f.cancelScheduledValues(t - 0.01);
    f.setValueAtTime(20000, t);
    h.g.gain.cancelScheduledValues(now);
    h.g.gain.setTargetAtTime(0.0001, t, 0.02);
    h.src.stop(t + 0.3);
    if (cancel) return;

    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(36, t + 0.5);
    const og = c.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(0.95, t + 0.006); og.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    o.connect(og); og.connect(autoMix.glue); o.start(t); o.stop(t + 1.25);
    const n = c.createBufferSource(); n.buffer = h.src.buffer; n.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3200;
    const ng = c.createGain(); ng.gain.setValueAtTime(0.28, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    n.connect(hp); hp.connect(ng); ng.connect(autoMix.glue); ng.connect(space.input); n.start(t); n.stop(t + 1.55);
  }

  /* ---------- پرتاب کره: رها کن تا در چاه بچرخد ---------- */
  function bindFling() {
    const pad = $('heroPad');
    let trail = [], raf = null, down = false;
    const norm = e => { const r = pad.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width), y: clamp(1 - (e.clientY - r.top) / r.height), t: performance.now() }; };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = null; };
    pad.addEventListener('pointerdown', e => { stop(); down = !midiLearnMode; trail = [norm(e)]; });
    pad.addEventListener('pointermove', e => { if (down) { trail.push(norm(e)); if (trail.length > 5) trail.shift(); } });
    pad.addEventListener('pointercancel', () => { down = false; });
    pad.addEventListener('pointerup', () => {
      if (!down) return; down = false;
      const id = state.focusedVec;
      if (trail.length < 3 || state.orbits[id] || state.locks[id] || performance.now() - trail[trail.length - 1].t > 90) return;
      const a = trail[0], b = trail[trail.length - 1], dt = Math.max(16, b.t - a.t) / 16.7;
      let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
      if (Math.hypot(vx, vy) < 0.016) return;
      const step = () => {
        const v = state.vectors[id];
        const g = Math.max(0, -state.gravity); // گرانش منفی کره را پایین می‌کشد
        vy -= g * 0.0012;
        let x = v.x + vx, y = v.y + vy;
        if (x < 0 || x > 1) { vx *= -0.86; x = clamp(x); }
        if (y < 0 || y > 1) { vy *= -0.86; y = clamp(y); }
        v.x = x; v.y = y;
        vx *= 0.988; vy *= 0.988;
        updateVecUI(id); syncParams();
        raf = Math.hypot(vx, vy) > 0.0025 && !state.orbits[id] ? requestAnimationFrame(step) : null;
      };
      raf = requestAnimationFrame(step);
    });
    // هر تغییر سراسری پرتاب را متوقف می‌کند
    ['sceneRow', 'diceBtn', 'morphSlider'].forEach(i => $(i).addEventListener('pointerdown', stop));
  }

  /* ---------- نشست: ذخیره، بازیابی، Undo ---------- */
  const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const r3 = v => Math.round(v * 1000) / 1000;

  function serialize() {
    const E = state.engine, vec = {};
    VECTORS.forEach(v => { const a = state.vectors[v.id]; vec[v.id] = [r3(a.x), r3(a.y), r3(a.z)]; });
    return {
      v: 9, bpm: state.bpm, sw: state.swing, root: state.root, scale: state.scale, kit: state.kit, g: r3(state.gravity), vec,
      bass: state.bassSeq, acc: state.bassAcc.map(Number), sld: state.bassSlide.map(Number),
      dr: DRUM_KEYS.map(k => state.drumsSeq[k].map(x => (x ? 1 : 0))), mute: Object.keys(state.mutes).filter(k => state.mutes[k]),
      e: { m: E.model, sat: E.satMode, flt: E.fltMode, fo: r3(E.formant), ch: r3(E.chorus), dd: E.delayDiv, dn: r3(E.drone), fm: E.fmOverride }
    };
  }

  // ورودی می‌تواند از لینک دیگران باشد؛ همه‌چیز پیش از اعمال اعتبارسنجی می‌شود
  function apply(d) {
    if (!d || d.v !== 9 || !Array.isArray(d.bass) || d.bass.length !== 16 || !Array.isArray(d.dr)) return false;
    const E = d.e || {};
    state.bpm = Math.round(num(d.bpm, 65, 175, 132));
    state.swing = Math.round(num(d.sw, 0, 60, 28));
    state.root = Math.round(num(d.root, 0, 11, 0));
    state.scale = Object.prototype.hasOwnProperty.call(SP_BASS_ENGINE.SCALES, d.scale) ? d.scale : 'minor';
    state.kit = ['garage', 'hiphop', 'dub', 'break'].includes(d.kit) ? d.kit : 'garage';
    state.gravity = num(d.g, -1, 1, 0);
    VECTORS.forEach(v => { const a = (d.vec && d.vec[v.id]) || []; state.vectors[v.id] = { x: num(a[0], 0, 1, 0.5), y: num(a[1], 0, 1, 0.5), z: num(a[2], 0, 1, 0.5) }; updateVecUI(v.id); });
    state.bassSeq = d.bass.map(x => (Number.isInteger(x) && x >= 0 && x <= 7 ? x : null));
    state.bassAcc = state.bassSeq.map((_, i) => !!(d.acc && d.acc[i]));
    state.bassSlide = state.bassSeq.map((_, i) => !!(d.sld && d.sld[i]));
    DRUM_KEYS.forEach((k, n) => { state.drumsSeq[k] = Array.from({ length: 16 }, (_, i) => (d.dr[n] && d.dr[n][i] ? 1 : 0)); });
    setModel(Object.prototype.hasOwnProperty.call(SP_BASS_ENGINE.MODELS, E.m) ? E.m : 'reese');
    Object.assign(state.engine, {
      satMode: Math.round(num(E.sat, 0, 3, state.engine.satMode)),
      fltMode: ['lowpass', 'bandpass', 'highpass', 'notch'].includes(E.flt) ? E.flt : state.engine.fltMode,
      formant: num(E.fo, 0, 1, state.engine.formant), chorus: num(E.ch, 0, 1, state.engine.chorus),
      delayDiv: SP_SPACE.DIVS.some(x => x.id === E.dd) ? E.dd : '3/16', drone: num(E.dn, 0, 1, 0),
      fmOverride: E.fm ? { fmRatio: num(E.fm.fmRatio, 0.25, 8, 2), fmPeak: num(E.fm.fmPeak, 0, 2000, 100), fmDecay: num(E.fm.fmDecay, 0.02, 1, 0.1) } : null
    });
    syncEngineUI();
    const mutes = Array.isArray(d.mute) ? d.mute : [];
    document.querySelectorAll('.seq-row .mute-btn').forEach((b, i) => {
      const k = TRACKS[i].id; state.mutes[k] = mutes.includes(k);
      b.classList.toggle('muted', state.mutes[k]); b.setAttribute('aria-pressed', String(state.mutes[k]));
    });
    $('bpmRange').value = state.bpm; $('bpmVal').textContent = state.bpm;
    $('swingRange').value = state.swing; $('swingVal').textContent = state.swing + '%';
    $('rootSelect').value = state.root; $('scaleSelect').value = state.scale; $('kitSelect').value = state.kit;
    $('gravityRange').value = Math.round(state.gravity * 100); updateGravityBadge();
    $('activeSceneLbl').textContent = 'پچ من';
    document.querySelectorAll('.scene-btn, .scene-ai-btn').forEach(b => b.classList.remove('active'));
    renderSeq(); syncParams();
    return true;
  }

  let past = [], future = [], current = '', pointerHeld = false;
  // مقایسه برای Undo: هنگام روشن بودن مدار، بردارها نادیده گرفته می‌شوند
  const key = s => { const o = JSON.parse(s); if (Object.values(state.orbits).some(Boolean)) delete o.vec; return JSON.stringify(o); };
  function commit() {
    if (pointerHeld) return;
    const s = JSON.stringify(serialize());
    if (current && key(s) !== key(current)) { past.push(current); if (past.length > 60) past.shift(); future = []; }
    if (s !== current) { current = s; try { localStorage.setItem(STORE, s); } catch (e) {} }
    $('undoBtn').disabled = !past.length; $('redoBtn').disabled = !future.length;
  }
  function travel(from, to) {
    commit();
    if (!from.length) return;
    to.push(current); current = from.pop(); apply(JSON.parse(current));
    try { localStorage.setItem(STORE, current); } catch (e) {}
    $('undoBtn').disabled = !past.length; $('redoBtn').disabled = !future.length;
  }
  const undo = () => travel(past, future), redo = () => travel(future, past);

  const encode = o => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const decode = s => JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/')));

  async function share() {
    const url = location.href.split('#')[0] + '#p=' + encode(serialize());
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'SP-GRAVITY', url });
      else { await navigator.clipboard.writeText(url); toast('🔗 لینک این پچ کپی شد'); }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      history.replaceState(null, '', url); toast('لینک در نوار آدرس قرار گرفت');
    }
  }

  function restore() {
    let done = false;
    const m = /^#p=([\w-]+)$/.exec(location.hash);
    if (m) {
      try { done = apply(decode(m[1])); } catch (e) {}
      if (done) { toast('پچ اشتراکی بارگذاری شد'); history.replaceState(null, '', location.pathname + location.search); }
    }
    if (!done) { try { const s = localStorage.getItem(STORE); if (s) done = apply(JSON.parse(s)); } catch (e) {} }
    current = JSON.stringify(serialize());
  }

  /* ---------- دانلود ---------- */
  function download(bytes, name, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');

  /* ---------- خروجی MIDI (برای FL Studio و هر DAW) ---------- */
  function buildMidi(bars = 4) {
    const PPQ = 480, S16 = PPQ / 4;
    const at = i => i * S16 + (i % 2 ? Math.round((state.swing / 100) * S16 * 0.55) : 0);
    const vlq = n => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
    const chunk = (id, data) => [...id].map(c => c.charCodeAt(0)).concat([data.length >>> 24 & 255, data.length >>> 16 & 255, data.length >>> 8 & 255, data.length & 255], data);
    const track = (name, ev) => {
      ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const out = [0, 0xff, 0x03, name.length, ...[...name].map(c => c.charCodeAt(0))];
      let last = 0;
      ev.forEach(([t, , ...msg]) => { out.push(...vlq(t - last), ...msg); last = t; });
      out.push(0, 0xff, 0x2f, 0);
      return chunk('MTrk', out);
    };
    const sc = SP_BASS_ENGINE.SCALES[state.scale], oct = state.vectors.sub.z > 0.58 ? -12 : 0;
    const bassEv = [], drumEv = [];
    const note = (list, ch, t, len, n, vel) => { list.push([t, 1, 0x90 | ch, n, vel], [t + len, 0, 0x80 | ch, n, 0]); };
    const GM = { kick: 36, snare: 38, rim: 37, ch: 42, oh: 46, perc: 63 };
    for (let bar = 0; bar < bars; bar++) {
      const base = bar * 16 * S16;
      for (let i = 0; i < 16; i++) {
        const d = state.bassSeq[i];
        if (d !== null && !state.mutes.bass) {
          const n = 36 + oct + state.root + Math.floor(d / sc.length) * 12 + sc[d % sc.length];
          // نت قبل از اسلاید تا کمی پس از شروع آن ادامه می‌یابد (برای Portamento)
          let j = i + 1; while (j < 16 && state.bassSeq[j] === null) j++;
          const slideNext = j < 16 && state.bassSlide[j];
          const len = slideNext ? at(j) - at(i) + 30 : Math.round(S16 * 0.85);
          note(bassEv, 0, base + at(i), len, n, state.bassAcc[i] ? 120 : 92);
        }
        DRUM_KEYS.forEach(k => {
          if (state.drumsSeq[k][i] && !state.mutes[k]) note(drumEv, 9, base + at(i), S16 / 2, GM[k], (k === 'ch' && i % 2) ? 74 : (i % 4 === 0 ? 112 : 96));
        });
      }
    }
    const us = Math.round(60000000 / state.bpm);
    const tempo = track('SP-GRAVITY', [[0, 0, 0xff, 0x51, 3, us >> 16 & 255, us >> 8 & 255, us & 255]]);
    const head = chunk('MThd', [0, 1, 0, 3, PPQ >> 8, PPQ & 255]);
    return new Uint8Array(head.concat(tempo, track('Bass', bassEv), track('Drums', drumEv)));
  }

  /* ---------- ضبط اجرا ---------- */
  let rec = null;
  function toWav(buf) {
    const ch = Math.min(2, buf.numberOfChannels), n = buf.length, sr = buf.sampleRate;
    const view = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); view.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, ch, true);
    view.setUint32(24, sr, true); view.setUint32(28, sr * ch * 2, true); view.setUint16(32, ch * 2, true); view.setUint16(34, 16, true);
    str(36, 'data'); view.setUint32(40, n * ch * 2, true);
    const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { view.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true); o += 2; }
    return view.buffer;
  }
  async function toggleRecord() {
    const btn = $('recBtn');
    if (rec) { if (rec.mr.state === 'recording') rec.mr.stop(); return; }
    await initAudio();
    if (rec) return;
    if (!window.MediaRecorder) { toast('این مرورگر از ضبط پشتیبانی نمی‌کند'); return; }
    const dest = audioCtx.createMediaStreamDestination();
    autoMix.output.connect(dest);
    const mr = new MediaRecorder(dest.stream, { audioBitsPerSecond: 320000 });
    const parts = [], t0 = Date.now();
    const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); btn.textContent = `■ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (s >= 600) mr.stop(); };
    mr.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    mr.onstop = async () => {
      clearInterval(rec.timer); autoMix.output.disconnect(dest); rec = null;
      btn.classList.remove('active'); btn.textContent = '● ضبط';
      const blob = new Blob(parts, { type: mr.mimeType });
      toast('در حال ساخت فایل…');
      try {
        const audio = await audioCtx.decodeAudioData(await blob.arrayBuffer());
        download(toWav(audio), `sp-gravity-${stamp()}.wav`, 'audio/wav');
        toast('✔ فایل WAV ذخیره شد');
      } catch (e) {
        download(blob, `sp-gravity-${stamp()}.${mr.mimeType.includes('mp4') ? 'm4a' : 'webm'}`, mr.mimeType);
        toast('✔ ضبط ذخیره شد');
      }
    };
    rec = { mr, timer: setInterval(tick, 500) };
    mr.start(1000); btn.classList.add('active'); tick();
  }

  /* ---------- ابزارهای سکوئنسر (لمسی) و Tap Tempo ---------- */
  function bindSeqTools() {
    const grid = $('seqGrid');
    let tool = 'note';
    $('toolSeg').addEventListener('click', e => {
      const b = e.target.closest('[data-tool]'); if (!b) return;
      tool = b.dataset.tool;
      $('toolSeg').querySelectorAll('button').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    });
    grid.addEventListener('click', e => {
      const b = e.target.closest('.step-btn[data-track="bass"]');
      if (!b || tool === 'note' || e.shiftKey) return;
      e.stopPropagation();
      const i = Number(b.dataset.step);
      if (state.bassSeq[i] === null) state.bassSeq[i] = 0;
      if (tool === 'acc') { state.bassAcc[i] = !state.bassAcc[i]; if (state.bassAcc[i]) state.bassSlide[i] = false; }
      else state.bassSlide[i] = !state.bassSlide[i];
      renderSeq();
    }, true);
    grid.addEventListener('wheel', e => {
      const b = e.target.closest('.step-btn[data-track="bass"]');
      if (!b) return;
      const i = Number(b.dataset.step), d = state.bassSeq[i];
      if (d === null) return;
      e.preventDefault();
      state.bassSeq[i] = Math.max(0, Math.min(7, d + (e.deltaY < 0 ? 1 : -1)));
      renderSeq();
    }, { passive: false });
  }

  let taps = [];
  function tapTempo() {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now); if (taps.length > 5) taps.shift();
    if (taps.length < 2) return;
    const bpm = Math.round(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
    state.bpm = Math.max(65, Math.min(175, bpm));
    $('bpmRange').value = state.bpm; $('bpmVal').textContent = state.bpm; syncParams();
  }

  window.SP_EXTRAS = { serialize, apply, buildMidi, toWav };

  window.addEventListener('load', () => {
    $('heroPad').appendChild(fxc);
    requestAnimationFrame(drawFx);
    bindFling(); bindSeqTools();

    const hb = $('holeBtn');
    hb.addEventListener('pointerdown', e => { hb.setPointerCapture(e.pointerId); holeStart(); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => hb.addEventListener(n, () => holeRelease()));
    hb.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); e.stopPropagation(); holeStart(); } });
    hb.addEventListener('keyup', e => { if (e.key === 'Enter' || e.code === 'Space') holeRelease(); });
    hb.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
        else if (e.code === 'KeyY') { e.preventDefault(); redo(); }
        return;
      }
      if (e.code === 'KeyQ' && !e.repeat && !e.altKey && e.target.tagName !== 'SELECT') holeStart();
    });
    window.addEventListener('keyup', e => { if (e.code === 'KeyQ') holeRelease(); });
    window.addEventListener('blur', () => holeRelease(true));

    $('undoBtn').addEventListener('click', undo);
    $('redoBtn').addEventListener('click', redo);
    $('shareBtn').addEventListener('click', share);
    $('midiOutBtn').addEventListener('click', () => { download(buildMidi(), `sp-gravity-${state.bpm}bpm-${stamp()}.mid`, 'audio/midi'); toast('✔ فایل MIDI (۴ میزان) ذخیره شد'); });
    $('recBtn').addEventListener('click', toggleRecord);
    $('bpmTap').addEventListener('click', tapTempo);
    $('playFab').addEventListener('click', togglePlay);
    new MutationObserver(() => { $('playFab').textContent = state.playing ? '■' : '▶'; })
      .observe($('playBtn'), { childList: true, characterData: true, subtree: true });

    // اسکریپت اصلی در همین رویداد load ساخته می‌شود (ثبت زودتر = اجرای زودتر)
    restore();
    window.addEventListener('pointerdown', () => { pointerHeld = true; }, true);
    ['pointerup', 'pointercancel'].forEach(n => window.addEventListener(n, () => { pointerHeld = false; setTimeout(commit, 30); }, true));
    setInterval(commit, 600);
    window.addEventListener('pagehide', () => { pointerHeld = false; commit(); });

    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => resizeAll());
      ro.observe($('heroPad')); ro.observe($('orbitRail'));
    }
  });
})();
