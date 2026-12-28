"""
SP-GRAVITY Multi-Window Spectral & Psychoacoustic Bass Optimizer
================================================================
A faithful offline DSP mirror of `engine/bass-synth.js` that discovers
musically coherent, punchy, sub-safe vector presets (`SP_SCENES` schema)
for all 6 SP-GRAVITY bass archetypes:
    808 | reese | donk | acid | dub | neuro

Key upgrades over naive single-FFT random search:
1. Exact SP-GRAVITY topology:
   - PolyBLEP anti-aliased osc1/osc2 + FM index envelope (fmRatio, fmPeak, fmDecay)
   - Pitch punch envelope + true phase-locked sine sub (freq * 0.5)
   - Dual-stage resonant lowpass/notch filter + parallel formant bandpass
   - Soft transformer/tape saturation (tanh)
2. 3-Window Temporal-Spectral Objective:
   - Attack (0..80 ms): transient punch & FM Donk/808 bite
   - Body   (80..350 ms): mid growl, Acid squelch, Reese movement
   - Tail   (350..700 ms): clean mono sub foundation (<110 Hz)
3. Psychoacoustic Penalties:
   - Sub-collapse penalty, harshness/aliasing penalty, crest-factor target
4. Two-Stage Optimization:
   - Stage 1: Stratified Latin Hypercube quasi-random screening
   - Stage 2: SciPy Nelder-Mead local refinement on top candidates
5. Direct Outputs:
   - JSON report (`smart_bank.json`) with spectral telemetry
   - Drop-in offline browser module (`smart-dice.js`) for `Shift+R`
   - Optional WAV previews (`--wav-dir`)

Usage:
    python3 sp_gravity_optimizer.py --samples 192 --top-k 3 --refine 40 \
        --out-json smart_bank.json --out-js smart-dice.js --wav-dir ./previews
"""

from __future__ import annotations

import argparse
import json
import math
import time
import wave
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from scipy.optimize import minimize
from scipy.signal import butter, sosfilt
from scipy.stats import qmc

# =====================================================================
# DSP Constants aligned with SP-GRAVITY
# =====================================================================
SR = 44100
DURATION = 0.72
N_SAMPLES = int(SR * DURATION)
F0_DEFAULT = 55.0  # A1 (deep club sub fundamental)

# Exact bass models mirrored from engine/bass-synth.js
MODELS: Dict[str, dict] = {
    "808": dict(
        name="808 Sub", osc1="sine", osc2="triangle", osc2Lvl=0.22, detune=3.0, osc2Oct=1.0,
        flt="lowpass", qBase=0.9, cutScale=0.48, envMult=2.2,
        pitchPunchHz=185.0, pitchDecay=0.052,
        fmRatio=2.0, fmPeak=65.0, fmDecay=0.06,
        formant=0.08, subPeakMul=1.35, ampDecayMul=1.45,
        gravity_anchor=-0.65, ratio_pool=[1.0, 2.0, 0.5, 3.0],
    ),
    "reese": dict(
        name="Reese", osc1="sawtooth", osc2="sawtooth", osc2Lvl=0.92, detune=32.0, osc2Oct=1.0,
        flt="lowpass", qBase=2.4, cutScale=1.05, envMult=3.4,
        pitchPunchHz=18.0, pitchDecay=0.03,
        fmRatio=1.5, fmPeak=140.0, fmDecay=0.22,
        formant=0.28, subPeakMul=0.95, ampDecayMul=1.35,
        gravity_anchor=-0.15, ratio_pool=[1.5, 2.0, 1.0, 0.5],
    ),
    "donk": dict(
        name="FM Donk", osc1="sine", osc2="triangle", osc2Lvl=0.26, detune=4.0, osc2Oct=2.0,
        flt="lowpass", qBase=1.8, cutScale=1.45, envMult=4.2,
        pitchPunchHz=95.0, pitchDecay=0.028,
        fmRatio=2.0, fmPeak=920.0, fmDecay=0.095,
        formant=0.18, subPeakMul=0.85, ampDecayMul=0.62,
        gravity_anchor=0.20, ratio_pool=[2.0, 3.0, 1.5, 4.0],
    ),
    "acid": dict(
        name="Acid 303", osc1="sawtooth", osc2="square", osc2Lvl=0.32, detune=5.0, osc2Oct=1.0,
        flt="lowpass", qBase=9.5, cutScale=0.78, envMult=9.5,
        pitchPunchHz=0.0, pitchDecay=0.01,
        fmRatio=1.0, fmPeak=90.0, fmDecay=0.05,
        formant=0.12, subPeakMul=0.72, ampDecayMul=0.72,
        gravity_anchor=0.05, ratio_pool=[1.0, 2.0, 1.5, 3.0],
    ),
    "dub": dict(
        name="Dub Sub", osc1="triangle", osc2="sine", osc2Lvl=0.55, detune=6.0, osc2Oct=0.5,
        flt="lowpass", qBase=1.1, cutScale=0.42, envMult=1.6,
        pitchPunchHz=32.0, pitchDecay=0.045,
        fmRatio=0.5, fmPeak=25.0, fmDecay=0.08,
        formant=0.06, subPeakMul=1.28, ampDecayMul=1.55,
        gravity_anchor=0.30, ratio_pool=[0.5, 1.0, 1.5],
    ),
    "neuro": dict(
        name="Neuro", osc1="sawtooth", osc2="sawtooth", osc2Lvl=0.88, detune=28.0, osc2Oct=1.0,
        flt="notch", qBase=5.8, cutScale=1.25, envMult=6.2,
        pitchPunchHz=42.0, pitchDecay=0.036,
        fmRatio=3.0, fmPeak=420.0, fmDecay=0.18,
        formant=0.72, subPeakMul=0.90, ampDecayMul=1.10,
        gravity_anchor=-0.05, ratio_pool=[3.0, 2.0, 1.5, 2.5, 4.0],
    ),
}

# Target multi-window spectral energy profiles: [sub(30-110), low_mid(110-350), growl(350-1200), air(1200-8000)]
TARGET_PROFILES: Dict[str, dict] = {
    "808": dict(
        attack=np.array([0.62, 0.25, 0.10, 0.03]),
        body=np.array([0.82, 0.13, 0.04, 0.01]),
        tail=np.array([0.92, 0.06, 0.015, 0.005]),
        crest_target_db=10.5, max_flatness=0.12,
    ),
    "reese": dict(
        attack=np.array([0.36, 0.30, 0.24, 0.10]),
        body=np.array([0.40, 0.30, 0.22, 0.08]),
        tail=np.array([0.52, 0.28, 0.15, 0.05]),
        crest_target_db=8.5, max_flatness=0.22,
    ),
    "donk": dict(
        attack=np.array([0.20, 0.28, 0.38, 0.14]),
        body=np.array([0.46, 0.28, 0.20, 0.06]),
        tail=np.array([0.78, 0.15, 0.05, 0.02]),
        crest_target_db=11.5, max_flatness=0.18,
    ),
    "acid": dict(
        attack=np.array([0.18, 0.24, 0.40, 0.18]),
        body=np.array([0.28, 0.26, 0.34, 0.12]),
        tail=np.array([0.56, 0.26, 0.14, 0.04]),
        crest_target_db=10.0, max_flatness=0.20,
    ),
    "dub": dict(
        attack=np.array([0.70, 0.22, 0.06, 0.02]),
        body=np.array([0.84, 0.12, 0.03, 0.01]),
        tail=np.array([0.93, 0.055, 0.01, 0.005]),
        crest_target_db=10.0, max_flatness=0.10,
    ),
    "neuro": dict(
        attack=np.array([0.24, 0.24, 0.34, 0.18]),
        body=np.array([0.28, 0.24, 0.34, 0.14]),
        tail=np.array([0.48, 0.26, 0.19, 0.07]),
        crest_target_db=8.0, max_flatness=0.26,
    ),
}

# Temporal windows (seconds)
WINDOWS = {
    "attack": (0.000, 0.080),
    "body":   (0.080, 0.350),
    "tail":   (0.350, 0.700),
}
WINDOW_WEIGHTS = {"attack": 0.38, "body": 0.36, "tail": 0.26}

# Optimization parameter bounds:
# [sub_x, sub_y, sub_z, warm_x, warm_y, warm_z, harm_x, harm_y, harm_z, fm_peak_scale, fm_decay_scale]
PARAM_NAMES = [
    "sub_x", "sub_y", "sub_z",
    "warm_x", "warm_y", "warm_z",
    "harm_x", "harm_y", "harm_z",
    "fm_peak_scale", "fm_decay_scale",
]
BOUNDS_LO = np.array([0.25, 0.12, 0.18, 0.12, 0.10, 0.15, 0.12, 0.10, 0.10, 0.45, 0.50])
BOUNDS_HI = np.array([0.98, 0.88, 0.90, 0.92, 0.86, 0.90, 0.94, 0.90, 0.92, 1.80, 1.75])


# =====================================================================
# Anti-aliased oscillators & SP-GRAVITY bass synthesis mirror
# =====================================================================
def _polyblep(phase: np.ndarray, dt: np.ndarray) -> np.ndarray:
    """2-sample PolyBLEP residual for anti-aliased discontinuities."""
    out = np.zeros_like(phase)
    m1 = phase < dt
    t1 = phase[m1] / (dt[m1] + 1e-12)
    out[m1] = t1 + t1 - t1 * t1 - 1.0
    m2 = phase > (1.0 - dt)
    t2 = (phase[m2] - 1.0) / (dt[m2] + 1e-12)
    out[m2] = t2 * t2 + t2 + t2 + 1.0
    return out


def _render_osc(kind: str, freq_hz: np.ndarray, fm_hz: np.ndarray | None = None) -> np.ndarray:
    """Render phase-continuous waveform matching WebAudio OscillatorNode types."""
    inst_f = freq_hz if fm_hz is None else np.clip(freq_hz + fm_hz, 18.0, SR * 0.45)
    dt = inst_f / SR
    phase = np.cumsum(dt) % 1.0
    if kind == "sine":
        return np.sin(2.0 * np.pi * phase)
    if kind == "triangle":
        return 2.0 * np.abs(2.0 * phase - 1.0) - 1.0
    if kind == "sawtooth":
        raw = 2.0 * phase - 1.0
        return raw - _polyblep(phase, dt)
    if kind == "square":
        raw = np.where(phase < 0.5, 1.0, -1.0)
        p2 = (phase + 0.5) % 1.0
        return raw + _polyblep(phase, dt) - _polyblep(p2, dt)
    return np.sin(2.0 * np.pi * phase)


def _apply_dynamic_filter(sig: np.ndarray, cutoff_env: np.ndarray, mode: str = "lowpass", q: float = 1.5) -> np.ndarray:
    """Fast chunked zero-allocation-style SOS approximation of the resonant filter sweep."""
    # Evaluate in 48-sample blocks (~1.1 ms) with smooth 2-pole Butterworth/bandpass stages
    # for high-speed offline scoring while preserving envelope sweep character.
    out = np.empty_like(sig)
    blk = 256
    nyq = SR * 0.5
    zi = None
    for s in range(0, len(sig), blk):
        e = min(len(sig), s + blk)
        fc = float(np.clip(cutoff_env[s], 45.0, nyq * 0.88)) / nyq
        if mode == "notch":
            bw = max(0.01, min(0.35, fc / max(1.0, q * 0.45)))
            lo, hi = max(0.002, fc - bw * 0.5), min(0.95, fc + bw * 0.5)
            if hi <= lo + 0.004:
                out[s:e] = sig[s:e]
                continue
            sos = butter(2, [lo, hi], btype="bandstop", output="sos")
        else:
            sos = butter(2, fc, btype="lowpass", output="sos")
        if zi is None or zi.shape[0] != sos.shape[0]:
            out[s:e] = sosfilt(sos, sig[s:e])
        else:
            out[s:e], zi = sosfilt(sos, sig[s:e], zi=zi)
    return out


def synthesize_bass(model_key: str, params: np.ndarray, fm_ratio: float, f0: float = F0_DEFAULT) -> np.ndarray:
    """Synthesize a single note using the exact SP-GRAVITY bass-synth.js topology."""
    M = MODELS[model_key]
    sub_x, sub_y, sub_z, warm_x, warm_y, warm_z, harm_x, harm_y, harm_z, fm_ps, fm_ds = params
    t = np.arange(N_SAMPLES, dtype=np.float64) / SR

    # Octave choice mirrors bass-synth.js: `subOct = v.sub.z > 0.58 ? -1 : 0`
    freq = f0 * (0.5 if sub_z > 0.58 else 1.0)
    freq = max(freq, 36.7)  # keep fundamental cleanly reproducible on club subs

    # 1) Pitch punch envelope
    if M["pitchPunchHz"] > 8.0:
        f_env = freq + M["pitchPunchHz"] * np.exp(-t / max(0.008, M["pitchDecay"]))
    else:
        f_env = np.full(N_SAMPLES, freq)

    # 2) FM index envelope -> modulates osc1 frequency
    fm_mod_freq = np.full(N_SAMPLES, freq * fm_ratio)
    fm_mod = _render_osc("sine", fm_mod_freq)
    fm_peak = (M["fmPeak"] * fm_ps + harm_z * 320.0)
    fm_dec = max(0.015, M["fmDecay"] * fm_ds)
    fm_env = fm_peak * np.exp(-t / fm_dec)
    fm_hz = fm_mod * fm_env

    # 3) Main oscillators (osc1 + detuned osc2)
    det_ratio = 2.0 ** ((M["detune"] * (0.4 + harm_y * 1.1)) / 1200.0)
    osc1 = _render_osc(M["osc1"], f_env / det_ratio, fm_hz=fm_hz)
    osc2 = _render_osc(M["osc2"], f_env * det_ratio * M["osc2Oct"])
    osc2_lvl = min(1.0, M["osc2Lvl"] * (0.45 + harm_y * 0.85))
    mix = 0.56 * (osc1 + osc2_lvl * osc2)

    # 4) Dual-stage filter sweep
    base_cut = max(55.0, 62.0 * (82.0 ** warm_x) * M["cutScale"])
    peak_cut = min(15500.0, base_cut * (1.0 + warm_z * M["envMult"]))
    cut_env = base_cut + (peak_cut - base_cut) * np.exp(-t / (0.08 + 0.16 * sub_z))
    q_eff = min(20.0, M["qBase"] + warm_y * 10.5)
    flt_sig = _apply_dynamic_filter(mix, cut_env, mode=M["flt"], q=q_eff)

    # 5) Parallel formant resonance tint (fast bandpass approximation)
    f_form = np.clip(240.0 + harm_y * 1400.0, 180.0, 4200.0)
    nyq = SR * 0.5
    bw = max(0.02, f_form / (3.0 * nyq))
    lo, hi = max(0.004, f_form / nyq - bw * 0.5), min(0.95, f_form / nyq + bw * 0.5)
    if hi > lo + 0.005:
        sos_f = butter(2, [lo, hi], btype="bandpass", output="sos")
        form_sig = sosfilt(sos_f, mix) * (M["formant"] * 0.55)
    else:
        form_sig = 0.0

    # 6) Transformer soft saturation + gated amp envelope
    drive = 1.0 + sub_y * 2.2
    main_chain = np.tanh((flt_sig + form_sig) * drive) / math.tanh(drive)
    amp_env = (1.0 - np.exp(-t / 0.005)) * np.exp(-t / (0.34 * M["ampDecayMul"]))
    main_out = main_chain * amp_env * 0.78

    # 7) True phase-locked sine sub (mirrors bass-synth.js step 3)
    sub_target = max(27.5, freq * (1.0 if freq < 45.0 else 0.5))
    sub_f_env = (
        sub_target + M["pitchPunchHz"] * 0.65 * np.exp(-t / max(0.008, M["pitchDecay"]))
        if M["pitchPunchHz"] > 25.0 else np.full(N_SAMPLES, sub_target)
    )
    sub_osc = _render_osc("sine", sub_f_env)
    sub_peak = (0.30 + sub_x * 0.58) * M["subPeakMul"]
    sub_env = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / (0.42 * M["ampDecayMul"]))
    sub_out = sub_osc * sub_env * min(1.0, sub_peak)

    y = main_out + sub_out
    peak = np.max(np.abs(y)) + 1e-9
    return (y / peak * 0.94) if peak > 0.94 else y


# =====================================================================
# Multi-window spectral + psychoacoustic scoring
# =====================================================================
def _window_features(seg: np.ndarray) -> Tuple[np.ndarray, float]:
    """Return normalized 4-band energy [sub, low_mid, growl, air] & spectral flatness."""
    win = np.hanning(len(seg))
    mag = np.abs(np.fft.rfft(seg * win)) + 1e-12
    freqs = np.fft.rfftfreq(len(seg), 1.0 / SR)
    pwr = mag ** 2

    bands = [
        (30.0, 110.0),
        (110.0, 350.0),
        (350.0, 1200.0),
        (1200.0, 8000.0),
    ]
    e = np.array([pwr[(freqs >= lo) & (freqs < hi)].sum() for lo, hi in bands], dtype=np.float64)
    e = e / (e.sum() + 1e-12)

    # Spectral flatness in mid-high region (penalizes metallic/noisy aliasing)
    mh = (freqs >= 350.0) & (freqs < 8000.0)
    spec_mh = mag[mh]
    flatness = float(np.exp(np.mean(np.log(spec_mh))) / (np.mean(spec_mh) + 1e-12))
    return e, flatness


def evaluate_patch(model_key: str, params: np.ndarray, fm_ratio: float) -> Tuple[float, dict]:
    """Score a patch using 3-window spectral distance + psychoacoustic penalties."""
    prof = TARGET_PROFILES[model_key]
    y = synthesize_bass(model_key, params, fm_ratio)

    total_loss = 0.0
    telemetry: dict = {}
    flat_max = 0.0

    for wname, (t0, t1) in WINDOWS.items():
        s0, s1 = int(t0 * SR), min(N_SAMPLES, int(t1 * SR))
        e, flat = _window_features(y[s0:s1])
        target = prof[wname]
        # L1 + cosine blend for sharp spectral matching
        l1 = float(np.sum(np.abs(e - target)))
        cos_sim = float(np.dot(e, target) / (np.linalg.norm(e) * np.linalg.norm(target) + 1e-12))
        total_loss += WINDOW_WEIGHTS[wname] * (0.65 * l1 + 0.35 * (1.0 - cos_sim))
        flat_max = max(flat_max, flat)
        telemetry[wname] = [round(float(v), 4) for v in e]

    # Crest factor penalty (ensures punchy dynamic shape, not brick-walled or ultra-thin)
    rms = float(np.sqrt(np.mean(y ** 2)) + 1e-9)
    peak = float(np.max(np.abs(y)) + 1e-9)
    crest_db = 20.0 * math.log10(peak / rms)
    crest_pen = 0.018 * abs(crest_db - prof["crest_target_db"])

    # Harshness / aliasing flatness penalty
    flat_pen = max(0.0, flat_max - prof["max_flatness"]) * 1.4

    # Sub-collapse safety penalty on tail
    tail_sub = telemetry["tail"][0]
    sub_pen = max(0.0, prof["tail"][0] * 0.65 - tail_sub) * 1.2

    loss = total_loss + crest_pen + flat_pen + sub_pen
    score = float(max(0.0, min(1.0, 1.0 - loss)))

    telemetry.update({
        "score": round(score, 4),
        "crest_db": round(crest_db, 2),
        "flatness": round(flat_max, 4),
    })
    return loss, telemetry


# =====================================================================
# Build full SP_SCENES-compatible vector payload
# =====================================================================
def _to_scene_entry(model_key: str, rank: int, params: np.ndarray, fm_ratio: float, tel: dict) -> dict:
    M = MODELS[model_key]
    p = [float(v) for v in params]
    sub_x, sub_y, sub_z, warm_x, warm_y, warm_z, harm_x, harm_y, harm_z, fm_ps, fm_ds = p

    # Derive complementary ambient/rhythm vectors coherent with gravity & model character
    g = M["gravity_anchor"]
    is_airy = model_key in ("dub", "donk")
    space_v = [
        round(0.58 if model_key == "dub" else (0.34 if is_airy else 0.28), 3),
        round(0.62 if model_key == "dub" else 0.30, 3),
        round(0.64 if model_key == "dub" else 0.36, 3),
    ]
    wob_v = [
        round(0.36 if model_key in ("neuro", "reese") else 0.14, 3),
        round(0.42 if model_key == "neuro" else 0.30, 3),
        round(0.52 if model_key in ("neuro", "reese") else 0.26, 3),
    ]
    pump_v = [round(min(0.82, 0.44 + sub_x * 0.28), 3), round(0.38 if model_key == "donk" else 0.50, 3), round(min(0.86, 0.42 + sub_z * 0.32), 3)]
    drums_v = [round(0.84 if model_key in ("808", "donk") else 0.78, 3), 0.74, round(0.44 if model_key == "reese" else 0.38, 3)]
    flow_v = [round(0.62 if model_key in ("donk", "acid") else 0.54, 3), 0.46, round(0.28 + max(0.0, g) * 0.35, 3)]

    return {
        "id": f"{model_key}_opt_{rank}",
        "model": model_key,
        "label": f"{M['name']} #{rank}",
        "gravity": round(float(g + (rank - 2) * 0.08), 3),
        "vecs": {
            "sub":   [round(sub_x, 3), round(sub_y, 3), round(sub_z, 3)],
            "warm":  [round(warm_x, 3), round(warm_y, 3), round(warm_z, 3)],
            "harm":  [round(harm_x, 3), round(harm_y, 3), round(harm_z, 3)],
            "space": space_v,
            "wob":   wob_v,
            "pump":  pump_v,
            "drums": drums_v,
            "flow":  flow_v,
        },
        "fm": {
            "fmRatio": fm_ratio,
            "fmPeak": round(M["fmPeak"] * fm_ps, 1),
            "fmDecay": round(M["fmDecay"] * fm_ds, 4),
        },
        "telemetry": tel,
    }


def optimize_model(model_key: str, n_samples: int, top_k: int, refine_evals: int, seed: int) -> Tuple[List[dict], List[Tuple[dict, np.ndarray, float]]]:
    """Two-stage optimizer: Latin Hypercube screening -> Nelder-Mead polish."""
    M = MODELS[model_key]
    ratios = M["ratio_pool"]
    rng = np.random.default_rng(seed)

    # Stage 1: Stratified Latin Hypercube screening (dramatically better space coverage than uniform random)
    sampler = qmc.LatinHypercube(d=len(BOUNDS_LO), seed=seed)
    unit = sampler.random(n=n_samples)
    cands = qmc.scale(unit, BOUNDS_LO, BOUNDS_HI)

    scored = []
    for i in range(n_samples):
        r = ratios[i % len(ratios)]
        loss, tel = evaluate_patch(model_key, cands[i], r)
        scored.append((loss, cands[i], r, tel))
    scored.sort(key=lambda x: x[0])

    # Pick diverse seeds for Stage 2 (minimum normalized distance so top-K aren't clones)
    diverse_seeds = []
    span = BOUNDS_HI - BOUNDS_LO
    for item in scored:
        x_norm = (item[1] - BOUNDS_LO) / span
        if all(np.linalg.norm(x_norm - ((s[1] - BOUNDS_LO) / span)) > 0.28 for s in diverse_seeds):
            diverse_seeds.append(item)
        if len(diverse_seeds) >= top_k:
            break

    # Stage 2: Local Nelder-Mead refinement
    results = []
    wave_bundles = []
    for rank, (_, x0, r0, _) in enumerate(diverse_seeds, start=1):
        def obj(x: np.ndarray) -> float:
            xc = np.clip(x, BOUNDS_LO, BOUNDS_HI)
            return evaluate_patch(model_key, xc, r0)[0]

        if refine_evals > 0:
            res = minimize(
                obj, x0, method="Nelder-Mead",
                options={"maxfev": refine_evals, "xatol": 1e-2, "fatol": 1e-3},
            )
            x_best = np.clip(res.x, BOUNDS_LO, BOUNDS_HI)
        else:
            x_best = x0

        _, tel = evaluate_patch(model_key, x_best, r0)
        entry = _to_scene_entry(model_key, rank, x_best, r0, tel)
        results.append(entry)
        wave_bundles.append((entry, x_best, r0))

    results.sort(key=lambda d: d["telemetry"]["score"], reverse=True)
    return results, wave_bundles


# =====================================================================
# Exporters (WAV + drop-in offline browser module)
# =====================================================================
def save_wav(path: Path, y: np.ndarray) -> None:
    y_f = np.asarray(y, dtype=np.float32)
    y_f = y_f / (np.max(np.abs(y_f)) + 1e-9) * 0.92
    pcm = (y_f * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def export_smart_dice_js(path: Path, bank: Dict[str, List[dict]], meta: dict) -> None:
    """Write a zero-dependency drop-in JS module (`window.SP_SMART_DICE`) for SP-GRAVITY."""
    bank_json = json.dumps(bank, ensure_ascii=False, indent=2)
    meta_json = json.dumps(meta, ensure_ascii=False)
    js_code = f"""'use strict';
/* =====================================================================
   SP-GRAVITY — Smart Preset Bank & Intelligent Shift+R Engine
   Auto-generated by sp_gravity_optimizer.py (zero external fetch!)
   Works 100% offline with sw.js when added to ASSETS.
   ===================================================================== */
window.SP_SMART_DICE = (() => {{
  const META = {meta_json};
  const BANK = {bank_json};

  // Anti-repeat ring buffer (keeps track of recently chosen patch IDs)
  const history = [];
  const MAX_HISTORY = 6;

  // Safe acoustic bounds per vector pad [x, y, z]
  const SAFE_BOUNDS = {{
    sub:   [[0.30, 0.96], [0.12, 0.85], [0.22, 0.88]],
    warm:  [[0.14, 0.90], [0.10, 0.84], [0.16, 0.88]],
    harm:  [[0.12, 0.92], [0.10, 0.88], [0.10, 0.90]],
    space: [[0.10, 0.88], [0.10, 0.86], [0.12, 0.90]],
    wob:   [[0.05, 0.72], [0.10, 0.82], [0.08, 0.75]],
    pump:  [[0.18, 0.86], [0.18, 0.82], [0.20, 0.92]],
    drums: [[0.42, 0.94], [0.32, 0.88], [0.16, 0.68]],
    flow:  [[0.26, 0.86], [0.22, 0.78], [0.14, 0.84]],
  }};

  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

  // Box-Muller Gaussian sample for controlled micro-mutation
  function gauss(std = 1) {{
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v) * std;
  }}

  function vecDistance(a, b) {{
    let s = 0;
    for (const k of Object.keys(a)) {{
      if (!b[k]) continue;
      const dx = (a[k].x ?? a[k][0]) - (b[k].x ?? b[k][0]);
      const dy = (a[k].y ?? a[k][1]) - (b[k].y ?? b[k][1]);
      const dz = (a[k].z ?? a[k][2]) - (b[k].z ?? b[k][2]);
      s += dx * dx + dy * dy + dz * dz;
    }}
    return Math.sqrt(s);
  }}

  /**
   * Pick the best smart anchor patch for the active model & gravity,
   * avoiding recent repeats and favoring acoustic diversity.
   */
  function pickAnchor(model = 'reese', gravity = 0, currentVecs = null) {{
    const pool = BANK[model] && BANK[model].length ? BANK[model] : BANK.reese;
    const weighted = pool.map(entry => {{
      const gFit = 1.0 - Math.min(1.0, Math.abs(entry.gravity - gravity) * 0.45);
      const repeatPenalty = history.includes(entry.id) ? 0.22 : 1.0;
      const novelty = currentVecs ? Math.min(1.0, vecDistance(currentVecs, entry.vecs) / 1.8) : 0.7;
      const w = (0.45 * entry.telemetry.score + 0.30 * gFit + 0.25 * novelty) * repeatPenalty;
      return {{ entry, w }};
    }});

    const total = weighted.reduce((acc, it) => acc + Math.max(0.01, it.w), 0);
    let r = Math.random() * total;
    let chosen = weighted[0].entry;
    for (const it of weighted) {{
      r -= Math.max(0.01, it.w);
      if (r <= 0) {{ chosen = it.entry; break; }}
    }}

    history.push(chosen.id);
    if (history.length > MAX_HISTORY) history.shift();
    return chosen;
  }}

  /**
   * Generate a musically safe, gravity-aware smart vector field.
   * Respects `locks` and applies gentle Gaussian mutation around an optimized anchor.
   */
  function generate({{ model = 'reese', gravity = 0, currentVecs = null, locks = {{}}, mutation = 0.065 }} = {{}}) {{
    const anchor = pickAnchor(model, gravity, currentVecs);
    const out = {{}};

    for (const [k, arr] of Object.entries(anchor.vecs)) {{
      if (locks[k] && currentVecs && currentVecs[k]) {{
        out[k] = {{ x: currentVecs[k].x, y: currentVecs[k].y, z: currentVecs[k].z }};
        continue;
      }}
      const b = SAFE_BOUNDS[k] || [[0.1, 0.9], [0.1, 0.9], [0.1, 0.9]];
      // Slight gravity pull: negative gravity tightens warmth/space & boosts sub
      const gShift = k === 'sub' ? -gravity * 0.06 : (k === 'space' ? gravity * 0.09 : gravity * 0.04);
      out[k] = {{
        x: clamp(arr[0] + gauss(mutation) + gShift, b[0][0], b[0][1]),
        y: clamp(arr[1] + gauss(mutation), b[1][0], b[1][1]),
        z: clamp(arr[2] + gauss(mutation) + (k === 'harm' ? gravity * 0.05 : 0), b[2][0], b[2][1]),
      }};
    }}

    return {{
      vecs: out,
      anchorId: anchor.id,
      label: anchor.label,
      score: anchor.telemetry.score,
      fm: anchor.fm,
    }};
  }}

  let morphRaf = null;
  /**
   * Smoothly interpolate current state.vectors -> targetVecs over `durationMs`
   * using cubic ease-out so live transitions never click or jump abruptly.
   */
  function animateTo({{ state, targetVecs, onFrame, onDone, durationMs = 240 }} = {{}}) {{
    if (morphRaf) cancelAnimationFrame(morphRaf);
    const startVecs = {{}};
    for (const k of Object.keys(targetVecs)) {{
      const cur = state.vectors[k];
      startVecs[k] = {{ x: cur.x, y: cur.y, z: cur.z }};
    }}
    const t0 = performance.now();
    function step(now) {{
      const p = Math.min(1, (now - t0) / durationMs);
      const ease = 1 - Math.pow(1 - p, 3);
      for (const k of Object.keys(targetVecs)) {{
        state.vectors[k].x = startVecs[k].x + (targetVecs[k].x - startVecs[k].x) * ease;
        state.vectors[k].y = startVecs[k].y + (targetVecs[k].y - startVecs[k].y) * ease;
        state.vectors[k].z = startVecs[k].z + (targetVecs[k].z - startVecs[k].z) * ease;
      }}
      if (onFrame) onFrame();
      if (p < 1) morphRaf = requestAnimationFrame(step);
      else {{ morphRaf = null; if (onDone) onDone(); }}
    }}
    morphRaf = requestAnimationFrame(step);
  }}

  return {{ META, BANK, generate, pickAnchor, animateTo }};
}})();
"""
    path.write_text(js_code, encoding="utf-8")


# =====================================================================
# CLI entry point
# =====================================================================
def main() -> None:
    ap = argparse.ArgumentParser(description="SP-GRAVITY multi-window spectral bass optimizer")
    ap.add_argument("--samples", type=int, default=160, help="Latin Hypercube samples per model")
    ap.add_argument("--top-k", type=int, default=3, help="Diverse optimized patches kept per model")
    ap.add_argument("--refine", type=int, default=35, help="Nelder-Mead evaluations per seed (0 to skip)")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out-json", type=str, default="smart_bank.json")
    ap.add_argument("--out-js", type=str, default="smart-dice.js")
    ap.add_argument("--wav-dir", type=str, default=None)
    args = ap.parse_args()

    t_start = time.time()
    bank: Dict[str, List[dict]] = {}
    wav_dir = Path(args.wav_dir) if args.wav_dir else None
    if wav_dir:
        wav_dir.mkdir(parents=True, exist_ok=True)

    print(f"SP-GRAVITY Optimizer | LHS={args.samples} | Top-K={args.top_k} | Refine={args.refine}\n")
    for idx, model_key in enumerate(MODELS):
        t0 = time.time()
        entries, bundles = optimize_model(
            model_key, n_samples=args.samples, top_k=args.top_k,
            refine_evals=args.refine, seed=args.seed + idx * 101,
        )
        bank[model_key] = entries
        best = entries[0]
        dt = time.time() - t0
        print(
            f"  [{model_key:5s}] best={best['telemetry']['score']:.4f} | "
            f"crest={best['telemetry']['crest_db']:5.2f} dB | "
            f"flat={best['telemetry']['flatness']:.3f} | "
            f"fmRatio={best['fm']['fmRatio']} | {dt:.2f}s"
        )
        if wav_dir:
            e_top, x_top, r_top = bundles[0]
            wav_path = wav_dir / f"{model_key}_best.wav"
            save_wav(wav_path, synthesize_bass(model_key, x_top, r_top))

    meta = {
        "generated_by": "sp_gravity_optimizer.py",
        "sr": SR,
        "duration_s": DURATION,
        "f0_hz": F0_DEFAULT,
        "samples_per_model": args.samples,
        "top_k": args.top_k,
        "refine_evals": args.refine,
        "models": list(MODELS.keys()),
    }

    out_json = Path(args.out_json)
    out_json.write_text(json.dumps({"meta": meta, "bank": bank}, ensure_ascii=False, indent=2), encoding="utf-8")

    out_js = Path(args.out_js)
    export_smart_dice_js(out_js, bank, meta)

    print(f"\nDone in {time.time() - t_start:.2f}s -> {out_json} & {out_js}")


if __name__ == "__main__":
    main()
