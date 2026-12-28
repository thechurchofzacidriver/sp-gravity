'use strict';
/* SP-GRAVITY — Multi-Topology Bass Engine (6 Distinct Bass Archetypes)
   Real separate envelopes:
   - Pitch Envelope (808/Donk/Pluck punch)
   - FM Index Envelope (true percussive UK Garage FM Donk / Organ Bass)
   - Filter + Formant Envelope (Acid 303 squelch / Neuro growl)
   - Amp Envelope (strictly gated, ZERO idle hum)
   Models: '808' | 'reese' | 'donk' | 'acid' | 'dub' | 'neuro' */
window.SP_BASS_ENGINE = (() => {
  const SCALES = {
    minor: [0,2,3,5,7,8,10],
    phrygian: [0,1,3,5,7,8,10],
    dorian: [0,2,3,5,7,9,10],
    pentatonic: [0,3,5,7,10],
    harmonic: [0,2,3,5,7,8,11]
  };
  const WOBBLE_RATES = [0.5, 1, 2, 3, 4];

  const MODELS = {
    '808': {
      name: '808 Sub',
      osc1: 'sine', osc2: 'triangle', osc2Lvl: 0.22, detune: 3, osc2Oct: 1,
      flt: 'lowpass', qBase: 0.9, cutScale: 0.48, envMult: 2.2,
      pitchPunchHz: 185, pitchDecay: 0.052,
      fmRatio: 2.0, fmPeak: 65, fmDecay: 0.06,
      formant: 0.08, chorus: 0.06, satMode: 1, subPeakMul: 1.35, ampDecayMul: 1.45,
      glideBase: 0.018, glideSlide: 0.135
    },
    reese: {
      name: 'Reese',
      osc1: 'sawtooth', osc2: 'sawtooth', osc2Lvl: 0.92, detune: 32, osc2Oct: 1,
      flt: 'lowpass', qBase: 2.4, cutScale: 1.05, envMult: 3.4,
      pitchPunchHz: 18, pitchDecay: 0.03,
      fmRatio: 1.5, fmPeak: 140, fmDecay: 0.22,
      formant: 0.28, chorus: 0.52, satMode: 2, subPeakMul: 0.95, ampDecayMul: 1.35,
      glideBase: 0.025, glideSlide: 0.18
    },
    donk: {
      name: 'FM Donk',
      osc1: 'sine', osc2: 'triangle', osc2Lvl: 0.26, detune: 4, osc2Oct: 2,
      flt: 'lowpass', qBase: 1.8, cutScale: 1.45, envMult: 4.2,
      pitchPunchHz: 95, pitchDecay: 0.028,
      fmRatio: 2.0, fmPeak: 920, fmDecay: 0.095,
      formant: 0.18, chorus: 0.16, satMode: 0, subPeakMul: 0.85, ampDecayMul: 0.62,
      glideBase: 0.005, glideSlide: 0.065
    },
    acid: {
      name: 'Acid 303',
      osc1: 'sawtooth', osc2: 'square', osc2Lvl: 0.32, detune: 5, osc2Oct: 1,
      flt: 'lowpass', qBase: 9.5, cutScale: 0.78, envMult: 9.5,
      pitchPunchHz: 0, pitchDecay: 0.01,
      fmRatio: 1.0, fmPeak: 90, fmDecay: 0.05,
      formant: 0.12, chorus: 0.05, satMode: 1, subPeakMul: 0.72, ampDecayMul: 0.72,
      glideBase: 0.006, glideSlide: 0.075
    },
    dub: {
      name: 'Dub Sub',
      osc1: 'triangle', osc2: 'sine', osc2Lvl: 0.55, detune: 6, osc2Oct: 0.5,
      flt: 'lowpass', qBase: 1.1, cutScale: 0.42, envMult: 1.6,
      pitchPunchHz: 32, pitchDecay: 0.045,
      fmRatio: 0.5, fmPeak: 25, fmDecay: 0.08,
      formant: 0.06, chorus: 0.10, satMode: 0, subPeakMul: 1.28, ampDecayMul: 1.55,
      glideBase: 0.022, glideSlide: 0.15
    },
    neuro: {
      name: 'Neuro',
      osc1: 'sawtooth', osc2: 'sawtooth', osc2Lvl: 0.88, detune: 28, osc2Oct: 1,
      flt: 'notch', qBase: 5.8, cutScale: 1.25, envMult: 6.2,
      pitchPunchHz: 42, pitchDecay: 0.036,
      fmRatio: 3.0, fmPeak: 420, fmDecay: 0.18,
      formant: 0.72, chorus: 0.46, satMode: 3, subPeakMul: 0.90, ampDecayMul: 1.10,
      glideBase: 0.014, glideSlide: 0.14
    }
  };

  function generatePattern(model = 'reese') {
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const seq = new Array(16).fill(null);
    const acc = new Array(16).fill(false);
    const sld = new Array(16).fill(false);

    if (model === '808') {
      seq[0] = 0; acc[0] = true;
      if (Math.random() < 0.85) { seq[6] = pick([0, 2, 3, 4]); sld[6] = Math.random() < 0.6; }
      seq[10] = pick([0, 3, 4, 5]); acc[10] = true;
      if (Math.random() < 0.7) { seq[14] = pick([2, 4, 6, 7]); sld[14] = true; }
    } else if (model === 'reese') {
      seq[0] = 0; acc[0] = true;
      seq[8] = pick([0, 2, 3, 5]); sld[8] = Math.random() < 0.65;
      if (Math.random() < 0.75) { seq[12] = pick([1, 3, 4, 6]); sld[12] = true; }
      if (Math.random() < 0.45) seq[14] = pick([0, 2]);
    } else if (model === 'donk') {
      const slots = [0, 3, 6, 10, 13, 14];
      slots.forEach((s, idx) => {
        if (s === 0 || Math.random() < 0.72) {
          seq[s] = idx === 0 ? 0 : pick([0, 2, 3, 4, 5, 7]);
          acc[s] = (s === 0 || s === 6 || s === 10) && Math.random() < 0.7;
          sld[s] = s === 13 && Math.random() < 0.5;
        }
      });
    } else if (model === 'acid') {
      const acidPool = [0, 0, 0, 2, 3, 4, 5, 7, 7];
      for (let i = 0; i < 16; i++) {
        if (i === 0 || Math.random() < 0.68) {
          seq[i] = i === 0 ? 0 : pick(acidPool);
          if (Math.random() < 0.34) acc[i] = true;
          else if (Math.random() < 0.28) sld[i] = true;
        }
      }
    } else if (model === 'dub') {
      seq[0] = 0; acc[0] = true;
      if (Math.random() < 0.85) seq[6] = pick([0, 3, 4]);
      if (Math.random() < 0.75) { seq[12] = pick([2, 4, 5]); sld[12] = Math.random() < 0.45; }
    } else {
      // neuro / wobble
      seq[0] = 0; acc[0] = true;
      seq[4] = pick([0, 1, 3, 6]); sld[4] = true;
      if (Math.random() < 0.8) { seq[8] = pick([0, 2, 4, 5]); acc[8] = true; }
      seq[11] = pick([1, 3, 6, 7]); sld[11] = true;
      if (Math.random() < 0.65) seq[14] = pick([0, 2, 4]);
    }
    return { seq, acc, sld };
  }

  function create(ctx, dest, satNode) {
    const out = ctx.createGain(); out.gain.value = 1.0;

    // Persistent continuous oscs gated strictly by amp (ZERO idle hum)
    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth';
    const osc2 = ctx.createOscillator(); osc2.type = 'sawtooth';
    const fmMod = ctx.createOscillator(); fmMod.type = 'sine';
    const fmGain = ctx.createGain(); fmGain.gain.value = 0;

    const mix = ctx.createGain(); mix.gain.value = 0.56;
    const osc2G = ctx.createGain(); osc2G.gain.value = 0.44;

    // Main dual-stage filter (selectable mode)
    const flt1 = ctx.createBiquadFilter(); flt1.type = 'lowpass';
    const flt2 = ctx.createBiquadFilter(); flt2.type = 'lowpass';
    flt1.frequency.value = 420; flt2.frequency.value = 480;

    // Parallel Resonant Formant / Liquid Vowel Peak filter
    const formantFlt = ctx.createBiquadFilter();
    formantFlt.type = 'bandpass';
    formantFlt.frequency.value = 680;
    formantFlt.Q.value = 4.2;
    const formantGain = ctx.createGain();
    formantGain.gain.value = 0.0;

    const fltSum = ctx.createGain(); fltSum.gain.value = 1.0;

    // Wobble LFO -> main filter detune + subtle formant sweep
    const wobLfo = ctx.createOscillator(); wobLfo.type = 'sine'; wobLfo.frequency.value = 2;
    const wobG = ctx.createGain(); wobG.gain.value = 0;
    const wobFormG = ctx.createGain(); wobFormG.gain.value = 0;
    wobLfo.connect(wobG);
    wobG.connect(flt1.detune);
    wobG.connect(flt2.detune);
    wobLfo.connect(wobFormG);
    wobFormG.connect(formantFlt.detune);

    // Highpassed Stereo Sub-Dimension Chorus (keeps <165Hz clean & mono!)
    const chHP = ctx.createBiquadFilter(); chHP.type = 'highpass'; chHP.frequency.value = 165;
    const chL = ctx.createDelay(0.05); chL.delayTime.value = 0.011;
    const chR = ctx.createDelay(0.05); chR.delayTime.value = 0.017;
    const chLfo = ctx.createOscillator(); chLfo.type = 'sine'; chLfo.frequency.value = 0.65;
    const chDepL = ctx.createGain(); chDepL.gain.value = 0.0022;
    const chDepR = ctx.createGain(); chDepR.gain.value = -0.0022;
    const chMerge = ctx.createChannelMerger(2);
    const chWet = ctx.createGain(); chWet.gain.value = 0.0;

    chLfo.connect(chDepL); chDepL.connect(chL.delayTime);
    chLfo.connect(chDepR); chDepR.connect(chR.delayTime);

    const panner = ctx.createStereoPanner(); panner.pan.value = 0;
    const panLfo = ctx.createOscillator(); panLfo.type = 'sine'; panLfo.frequency.value = 0.35;
    const panG = ctx.createGain(); panG.gain.value = 0;
    panLfo.connect(panG); panG.connect(panner.pan);

    const amp = ctx.createGain(); amp.gain.value = 0;

    // Wire oscillators -> filters
    fmMod.connect(fmGain);
    fmGain.connect(osc1.frequency);

    osc1.connect(mix);
    osc2.connect(osc2G); osc2G.connect(mix);

    // Serial main filter path + parallel formant path
    mix.connect(flt1); flt1.connect(flt2); flt2.connect(fltSum);
    mix.connect(formantFlt); formantFlt.connect(formantGain); formantGain.connect(fltSum);

    if (satNode) {
      fltSum.connect(satNode);
      satNode.connect(amp);
    } else {
      fltSum.connect(amp);
    }

    amp.connect(panner);
    panner.connect(out);

    amp.connect(chHP);
    chHP.connect(chL); chHP.connect(chR);
    chL.connect(chMerge, 0, 0);
    chR.connect(chMerge, 0, 1);
    chMerge.connect(chWet);
    chWet.connect(out);

    out.connect(dest);

    osc1.start(); osc2.start(); fmMod.start(); wobLfo.start(); panLfo.start(); chLfo.start();

    function midiToHz(midi) {
      return 440 * Math.pow(2, (midi - 69) / 12);
    }

    function degreeToHz(root, scaleName, deg, octOffset = 0) {
      const sc = SCALES[scaleName] || SCALES.minor;
      const len = sc.length;
      const oct = Math.floor(deg / len);
      const idx = ((deg % len) + len) % len;
      return midiToHz(36 + octOffset * 12 + root + oct * 12 + sc[idx]);
    }

    let curFltMode = 'lowpass';
    let curSatMode = 2;
    let curModel = 'reese';

    function update(v, bpm, gravity, fx, opts = {}) {
      const t = ctx.currentTime;
      const mKey = opts.model || curModel;
      curModel = MODELS[mKey] ? mKey : 'reese';
      const M = MODELS[curModel];

      if (osc1.type !== M.osc1) osc1.type = M.osc1;
      if (osc2.type !== M.osc2) osc2.type = M.osc2;

      const fMode = opts.fltMode || curFltMode;
      if (fMode !== curFltMode) {
        curFltMode = fMode;
        flt1.type = fMode;
        flt2.type = (fMode === 'notch') ? 'lowpass' : fMode;
      }

      const det = M.detune * (0.4 + v.harm.y * 1.1);
      osc1.detune.setTargetAtTime(-det, t, 0.03);
      osc2.detune.setTargetAtTime(det, t, 0.03);
      osc2G.gain.setTargetAtTime(Math.min(1.0, M.osc2Lvl * (0.45 + v.harm.y * 0.85)), t, 0.03);

      const gMod = gravity < 0 ? (1 - Math.abs(gravity) * 0.50) : (1 + gravity * 1.48);
      const cutFx = fx.drop ? 0.20 : (fx.breathe ? 0.55 + Math.sin(t * 4.8) * 0.34 : 1.0);
      const baseCut = Math.max(55, Math.min(16000, 62 * Math.pow(82, v.warm.x) * M.cutScale * gMod * cutFx));
      flt1.frequency.setTargetAtTime(baseCut, t, 0.03);
      flt2.frequency.setTargetAtTime(Math.min(17500, baseCut * (fMode === 'highpass' ? 0.88 : 1.16)), t, 0.03);
      flt1.Q.setTargetAtTime(Math.min(20, M.qBase + v.warm.y * 10.5), t, 0.03);

      // Parallel formant filter
      const formAmt = opts.formant ?? M.formant;
      formantFlt.frequency.setTargetAtTime(240 + v.harm.y * 1400 + (gravity > 0 ? gravity * 550 : 0), t, 0.04);
      formantFlt.Q.setTargetAtTime(2.5 + formAmt * 7.5, t, 0.04);
      formantGain.gain.setTargetAtTime(formAmt * 0.82, t, 0.04);

      // Stereo highpassed chorus
      const chAmt = opts.chorus ?? M.chorus;
      chWet.gain.setTargetAtTime(Math.min(0.68, chAmt * 0.68 + (gravity > 0 ? gravity * 0.20 : 0)), t, 0.05);

      const rIdx = Math.min(WOBBLE_RATES.length - 1, Math.floor(v.wob.y * WOBBLE_RATES.length));
      wobLfo.frequency.setTargetAtTime((bpm / 60) * WOBBLE_RATES[rIdx], t, 0.04);
      const wobDepth = (curModel === 'neuro' ? 3200 : 2400) * v.wob.x;
      wobG.gain.setTargetAtTime(wobDepth, t, 0.03);
      wobFormG.gain.setTargetAtTime(wobDepth * 0.48, t, 0.03);
      panG.gain.setTargetAtTime(v.wob.z * 0.72, t, 0.05);

      if (satNode && satNode.parameters) {
        const dP = satNode.parameters.get('drive');
        const wP = satNode.parameters.get('warmth');
        const mP = satNode.parameters.get('mode');
        const mxP = satNode.parameters.get('mix');
        if (opts.satMode !== undefined) curSatMode = opts.satMode;
        if (dP) dP.setValueAtTime(v.sub.y, t);
        if (wP) wP.setValueAtTime(Math.max(0.1, v.sub.z * 0.88), t);
        if (mP) mP.setValueAtTime(curSatMode, t);
        if (mxP) mxP.setValueAtTime(0.42 + v.sub.y * 0.58, t);
      }
    }

    function trigger(opts) {
      const { root, scale, deg, time, dur, v, gravity, timeScale = 1, isLive = false, accent = false, slide = false, model, fmOverride } = opts;
      const M = MODELS[model || curModel] || MODELS.reese;
      const subOct = v.sub.z > 0.58 ? -1 : 0;
      // midi: نت مطلق (کیبورد زنده / MIDI)؛ در غیر این صورت درجهٔ گام سکوئنسر
      const freq = (opts.midi !== undefined ? midiToHz(opts.midi + subOct * 12) : degreeToHz(root, scale, deg, subOct)) * timeScale;
      const glide = slide ? (M.glideSlide + v.pump.y * 0.12) : (M.glideBase + v.pump.y * 0.06);

      // --- 1) PITCH ENVELOPE (critical for 808 & FM Donk punch!) ---
      const punchHz = M.pitchPunchHz * (accent ? 1.25 : 1.0) * (slide ? 0.2 : 1.0);
      osc1.frequency.cancelScheduledValues(time);
      osc2.frequency.cancelScheduledValues(time);
      if (punchHz > 8 && !slide) {
        osc1.frequency.setValueAtTime(freq + punchHz, time);
        osc1.frequency.exponentialRampToValueAtTime(Math.max(8, freq), time + M.pitchDecay);
        osc2.frequency.setValueAtTime((freq + punchHz) * M.osc2Oct, time);
        osc2.frequency.exponentialRampToValueAtTime(Math.max(8, freq * M.osc2Oct), time + M.pitchDecay);
      } else {
        osc1.frequency.setTargetAtTime(freq, time, glide);
        osc2.frequency.setTargetAtTime(freq * M.osc2Oct, time, glide);
      }

      // --- 2) FM INDEX ENVELOPE (supports live optimizer fmOverride!) ---
      const activeFmRatio = (fmOverride && fmOverride.fmRatio) ? fmOverride.fmRatio : M.fmRatio;
      const activeFmPeak = (fmOverride && fmOverride.fmPeak !== undefined) ? fmOverride.fmPeak : M.fmPeak;
      const activeFmDecay = (fmOverride && fmOverride.fmDecay) ? fmOverride.fmDecay : M.fmDecay;
      fmMod.frequency.setTargetAtTime(freq * activeFmRatio, time, glide);
      const fmPeak = (activeFmPeak + v.harm.z * 320) * (accent ? 1.35 : 1.0);
      fmGain.gain.cancelScheduledValues(time);
      fmGain.gain.setValueAtTime(fmPeak, time);
      fmGain.gain.exponentialRampToValueAtTime(Math.max(0.5, v.harm.z * 45), time + Math.max(0.02, activeFmDecay));

      // --- 3) TRUE Phase-Locked Sub note (always hits at full punch!) ---
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      // ساب یک اکتاو پایین‌تر؛ اگر زیر محدودهٔ شنوایی برود، اکتاو بالا می‌رود (نه فرکانس اشتباه)
      let subTarget = freq * 0.5;
      while (subTarget < 28) subTarget *= 2;
      if (M.pitchPunchHz > 25 && !slide) {
        subOsc.frequency.setValueAtTime(subTarget + M.pitchPunchHz * 0.65, time);
        subOsc.frequency.exponentialRampToValueAtTime(subTarget, time + M.pitchDecay);
      } else {
        subOsc.frequency.setValueAtTime(subTarget, time);
      }
      const subG = ctx.createGain();
      const subPeak = (0.30 + v.sub.x * 0.58) * M.subPeakMul * (gravity < 0 ? 1.15 : 0.92) * (accent ? 1.18 : 1.0);
      const subRel = Math.max(0.10, (isLive ? 0.92 : dur * 1.15 * M.ampDecayMul) + v.pump.z * 0.36);
      subG.gain.setValueAtTime(0.0001, time);
      subG.gain.linearRampToValueAtTime(Math.min(1.0, subPeak), time + 0.004);
      subG.gain.exponentialRampToValueAtTime(0.0001, time + subRel);
      subOsc.connect(subG);
      subG.connect(out);
      subOsc.start(time);
      subOsc.stop(time + subRel + 0.04);

      // --- 4) Filter + Acid Accent Punch Envelope ---
      // انولوپ روی detune اعمال می‌شود تا برشِ پایه (گرانش، Free Fall، Horizon) پاک نشود
      const baseCut = Math.max(55, 62 * Math.pow(82, v.warm.x) * M.cutScale);
      const peakCut = Math.min(15500, baseCut * (1 + (v.warm.z * M.envMult) * (accent ? 1.45 : 1.0)));
      const envCents = 1200 * Math.log2(Math.max(1, peakCut / baseCut));
      flt1.detune.cancelScheduledValues(time);
      flt1.detune.setValueAtTime(0, time);
      flt1.detune.linearRampToValueAtTime(envCents, time + (accent ? 0.008 : 0.014));
      flt1.detune.linearRampToValueAtTime(0, time + 0.08 + v.pump.z * 0.38);

      // Acid-style resonance spike on Accent
      if (accent && M.qBase >= 5) {
        flt1.Q.cancelScheduledValues(time);
        flt1.Q.setValueAtTime(Math.min(22, M.qBase + v.warm.y * 10 + 4.5), time);
        flt1.Q.linearRampToValueAtTime(Math.min(20, M.qBase + v.warm.y * 10), time + 0.14);
      }

      // Parallel formant snap
      formantFlt.detune.cancelScheduledValues(time);
      formantFlt.detune.setValueAtTime(0, time);
      formantFlt.detune.linearRampToValueAtTime(1100, time + 0.03);
      formantFlt.detune.linearRampToValueAtTime(0, time + 0.16 + v.pump.z * 0.25);

      // --- 5) Gated Main Amp Envelope ---
      amp.gain.cancelScheduledValues(time);
      amp.gain.setTargetAtTime(accent ? 0.98 : 0.72, time, 0.005 + (gravity > 0.25 ? gravity * 0.12 : 0));
      if (!isLive) {
        amp.gain.setTargetAtTime(0.0, time + dur * 0.80 * M.ampDecayMul, Math.max(0.035, (dur + v.pump.z * 0.32) * 0.32 * M.ampDecayMul));
      }
    }

    function release(pumpZ = 0.4) {
      const t = ctx.currentTime;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setTargetAtTime(0.0, t, 0.04 + pumpZ * 0.22);
    }

    return { update, trigger, release, degreeToHz };
  }
  return { create, SCALES, MODELS, generatePattern };
})();
