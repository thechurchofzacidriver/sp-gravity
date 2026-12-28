'use strict';
/* SP-GRAVITY — Cosmic Ambient Drone / Dark Pad Layer
   Scale-locked Root + Fifth + Octave harmonic bed, highpassed at 190Hz so
   it NEVER muddies the sub/kick. Swells organically under ANTIGRAVITY. */
window.SP_DRONE = (() => {
  const SCALES = {
    minor: [0,2,3,5,7,8,10],
    phrygian: [0,1,3,5,7,8,10],
    dorian: [0,2,3,5,7,9,10],
    pentatonic: [0,3,5,7,10],
    harmonic: [0,2,3,5,7,8,11]
  };

  function midiToHz(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function create(ctx, dest, fxSend) {
    const out = ctx.createGain();
    out.gain.value = 0.0; // Strictly silent until user raises Drone level or ANTIGRAVITY swells

    // Anti-mud highpass keeps sub completely clean for 808/Reese/Kick
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 195; hp.Q.value = 0.7;

    // Warm dark lowpass shaped by Gravity/AntiGravity
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 920; lp.Q.value = 1.4;

    // Slow breathing filter LFO
    const breatheLfo = ctx.createOscillator();
    breatheLfo.type = 'sine'; breatheLfo.frequency.value = 0.14;
    const breatheG = ctx.createGain();
    breatheG.gain.value = 280;
    breatheLfo.connect(breatheG);
    breatheG.connect(lp.frequency);

    // 4 detuned stereo voices: Root (L/R), Fifth, Octave
    const ratios = [
      { semis: 0,  det: -9,  pan: -0.65, type: 'sawtooth', gain: 0.24 },
      { semis: 0,  det:  9,  pan:  0.65, type: 'sawtooth', gain: 0.24 },
      { semis: 7,  det: -5,  pan: -0.35, type: 'triangle', gain: 0.28 },
      { semis: 12, det:  7,  pan:  0.35, type: 'triangle', gain: 0.18 }
    ];

    const voices = ratios.map(r => {
      const osc = ctx.createOscillator();
      osc.type = r.type;
      osc.detune.value = r.det;
      osc.frequency.value = midiToHz(48 + r.semis);
      const vg = ctx.createGain(); vg.gain.value = r.gain;
      const pn = ctx.createStereoPanner(); pn.pan.value = r.pan;
      osc.connect(vg); vg.connect(pn); pn.connect(hp);
      osc.start();
      return { osc, semis: r.semis };
    });

    hp.connect(lp);
    lp.connect(out);
    const duckG = ctx.createGain();
    out.connect(duckG);
    duckG.connect(dest);
    if (fxSend) duckG.connect(fxSend);
    breatheLfo.start();

    let lastRoot = -1;
    let lastScale = '';

    function update(opts) {
      const { root = 0, scale = 'minor', level = 0, gravity = 0, active = false, t = ctx.currentTime } = opts;
      if (root !== lastRoot || scale !== lastScale) {
        lastRoot = root;
        lastScale = scale;
        const sc = SCALES[scale] || SCALES.minor;
        const fifth = sc.length > 4 ? sc[4] : 7;
        const baseMidi = 48 + root; // C3..B3 range
        voices.forEach((v, idx) => {
          const semi = idx === 2 ? fifth : v.semis;
          v.osc.frequency.setTargetAtTime(midiToHz(baseMidi + semi), t, 0.28);
        });
      }
      // Swell slightly in AntiGravity when drone is enabled
      const gBoost = gravity > 0 ? gravity * 0.28 : -Math.abs(gravity) * 0.10;
      const targetGain = active ? Math.max(0, Math.min(0.62, level * 0.48 + gBoost * level)) : 0;
      out.gain.setTargetAtTime(targetGain, t, 0.18);

      const lpTarget = Math.max(320, Math.min(3600, 680 + level * 1400 + (gravity > 0 ? gravity * 1100 : -Math.abs(gravity) * 280)));
      lp.frequency.setTargetAtTime(lpTarget, t, 0.2);
    }

    // گین جدا برای داک تا سطح پد با هر کیک به‌تدریج کم نشود
    function duck(time, depth = 0.45) {
      duckG.gain.cancelScheduledValues(time);
      duckG.gain.setTargetAtTime(1 - depth, time, 0.012);
      duckG.gain.setTargetAtTime(1, time + 0.14, 0.16);
    }

    return { update, duck };
  }

  return { create };
})();
