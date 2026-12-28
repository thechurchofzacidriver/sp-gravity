'use strict';
/* SP-GRAVITY — Procedural Drum Engine (4 Kits)
   Kits: 'garage' (UK Garage 2-Step) | 'hiphop' (808 Boom) | 'dub' (Deep Dub) | 'break' (Crisp Jungle/Break)
   Layered analog transient click + soft body saturation + velocity & stereo perc panning. */
window.SP_DRUMS = (() => {
  function create(ctx, dest, fxSend) {
    const len = Math.floor(ctx.sampleRate * 1.1);
    const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;

    // Gentle soft-clipper curve for punchier analog kick body
    const kCurve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      kCurve[i] = Math.tanh(x * 1.65);
    }
    const kickSat = ctx.createWaveShaper();
    kickSat.curve = kCurve;
    kickSat.connect(dest);

    let percPanIdx = 0;

    function trigger(type, time, opts = {}) {
      const kit = opts.kit || 'garage';
      const punch = opts.punch ?? 0.8;
      const snap = opts.snap ?? 0.72;
      const hatMix = opts.hatMix ?? 0.68;
      const timeScale = opts.timeScale ?? 1.0;
      const vel = opts.vel ?? 1.0;

      if (type === 'kick') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const f0 = (kit === 'hiphop' ? 148 : kit === 'garage' ? 176 : kit === 'break' ? 195 : 122) * timeScale;
        const f1 = (kit === 'hiphop' ? 37 : kit === 'garage' ? 46 : kit === 'break' ? 54 : 41) * timeScale;
        const dec = kit === 'hiphop' ? 0.46 : kit === 'garage' ? 0.24 : kit === 'break' ? 0.19 : 0.38;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f0, time);
        osc.frequency.exponentialRampToValueAtTime(f1, time + (kit === 'break' ? 0.045 : 0.062));
        g.gain.setValueAtTime(0.001, time);
        g.gain.linearRampToValueAtTime((0.46 + punch * 0.62) * vel, time + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0008, time + dec);
        osc.connect(g); g.connect(kickSat);
        osc.start(time); osc.stop(time + dec + 0.04);

        // Layered transient click
        const clk = ctx.createBufferSource(); clk.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
        bp.frequency.value = kit === 'break' ? 4200 : (kit === 'garage' ? 3400 : 2200);
        bp.Q.value = 1.6;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime((0.18 + punch * 0.24) * vel, time);
        cg.gain.exponentialRampToValueAtTime(0.001, time + 0.015);
        clk.connect(bp); bp.connect(cg); cg.connect(dest);
        clk.start(time); clk.stop(time + 0.022);
      } else if (type === 'snare') {
        const src = ctx.createBufferSource(); src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
        bp.frequency.value = (kit === 'break' ? 3200 : kit === 'garage' ? 2500 : 1850) * timeScale;
        bp.Q.value = kit === 'break' ? 1.1 : 0.85;
        const ng = ctx.createGain();
        const dec = kit === 'break' ? 0.12 : (kit === 'garage' ? 0.14 : 0.22);
        ng.gain.setValueAtTime((0.20 + snap * 0.50) * vel, time);
        ng.gain.exponentialRampToValueAtTime(0.001, time + dec);
        src.connect(bp); bp.connect(ng); ng.connect(dest);
        if (fxSend) ng.connect(fxSend);
        src.start(time); src.stop(time + dec + 0.03);

        const body = ctx.createOscillator(); body.type = 'triangle';
        body.frequency.setValueAtTime((kit === 'break' ? 265 : kit === 'garage' ? 230 : 178) * timeScale, time);
        body.frequency.exponentialRampToValueAtTime(96 * timeScale, time + 0.065);
        const bg = ctx.createGain();
        bg.gain.setValueAtTime((0.22 + snap * 0.28) * vel, time);
        bg.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
        body.connect(bg); bg.connect(dest);
        body.start(time); body.stop(time + 0.13);
      } else if (type === 'rim') {
        const osc = ctx.createOscillator(); osc.type = 'triangle';
        osc.frequency.setValueAtTime((kit === 'garage' ? 910 : kit === 'break' ? 1120 : 640) * timeScale, time);
        osc.frequency.exponentialRampToValueAtTime(220 * timeScale, time + 0.032);
        const g = ctx.createGain();
        g.gain.setValueAtTime((0.16 + snap * 0.30) * vel, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
        osc.connect(g); g.connect(dest);
        if (fxSend) g.connect(fxSend);
        osc.start(time); osc.stop(time + 0.065);
      } else if (type === 'ch' || type === 'oh') {
        const src = ctx.createBufferSource(); src.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass';
        hp.frequency.value = (type === 'ch' ? 7800 : 5900) * timeScale;
        const g = ctx.createGain();
        const dec = type === 'ch' ? 0.044 : (kit === 'break' ? 0.18 : 0.24);
        g.gain.setValueAtTime((0.07 + hatMix * 0.26) * (type === 'oh' ? 0.85 : 1) * vel, time);
        g.gain.exponentialRampToValueAtTime(0.0008, time + dec);
        src.connect(hp); hp.connect(g); g.connect(dest);
        src.start(time); src.stop(time + dec + 0.02);
      } else if (type === 'perc') {
        const osc = ctx.createOscillator(); osc.type = 'sine';
        osc.frequency.setValueAtTime((kit === 'break' ? 390 : 280) * timeScale, time);
        osc.frequency.exponentialRampToValueAtTime(108 * timeScale, time + 0.09);
        const g = ctx.createGain();
        g.gain.setValueAtTime((0.16 + punch * 0.22) * vel, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
        const pn = ctx.createStereoPanner();
        pn.pan.value = ((percPanIdx++ % 3) - 1) * 0.48;
        osc.connect(g); g.connect(pn); pn.connect(dest);
        if (fxSend) pn.connect(fxSend);
        osc.start(time); osc.stop(time + 0.16);
      }
    }

    return { trigger };
  }
  return { create };
})();
