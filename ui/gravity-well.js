'use strict';
/* SP-GRAVITY — Functional 3D Warped Spacetime Gravity-Well Renderer
   Supports both:
   - drawWell(): crisp compact 3D warped blue wireframe bowl for all 8 orbiting vector pads
   - drawHeroWell(): centerpiece live stage well with shaded Sphere A, Orbit Satellite B,
     radial audio-reactive waveform ripples, and full Gravity Well <-> AntiGravity Cone inversion.
   Zero per-frame allocations. */
window.SP_WELL_UI = (() => {
  const MINI_GRID = 10;
  const HERO_GRID = 20;

  function drawWell(ctx, w, h, val, color, gravity, t, energy, orbitOn) {
    ctx.clearRect(0, 0, w, h);

    // Subtle deep-space backdrop gradient
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, w * 0.7);
    bg.addColorStop(0, gravity > 0.15 ? 'rgba(18,52,96,0.42)' : 'rgba(12,26,64,0.46)');
    bg.addColorStop(1, 'rgba(3,6,18,0.92)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = val.x;
    const cy = 1 - val.y;
    const mass = 0.25 + val.z * 0.75;
    const sign = gravity > 0.08 ? -1 : 1; // positive gravity = inverted AntiGravity cone
    const depth = (0.28 + mass * 0.36 + energy * 0.16) * (0.45 + Math.abs(gravity) * 0.55) * sign;

    const proj = (u, v) => {
      const dx = u - cx;
      const dy = v - cy;
      const r2 = dx * dx + dy * dy;
      const warp = Math.exp(-r2 * (6.2 - val.z * 2.2)) * depth;
      const ripple = Math.sin(Math.sqrt(r2) * 18 - t * 6.0) * 0.025 * energy;
      // Gentle isometric perspective tilt
      const px = w * (0.06 + u * 0.88) + (v - 0.5) * w * 0.06 * (u - 0.5);
      const py = h * (0.14 + v * 0.72 + (warp + ripple) * 0.42);
      return [px, py];
    };

    ctx.lineWidth = 0.85;
    ctx.strokeStyle = gravity > 0.2
      ? 'rgba(34, 211, 238, 0.36)'
      : 'rgba(84, 162, 255, 0.36)';

    // Horizontal warped grid lines
    for (let j = 0; j <= MINI_GRID; j++) {
      const v = j / MINI_GRID;
      ctx.beginPath();
      for (let i = 0; i <= MINI_GRID; i++) {
        const [x, y] = proj(i / MINI_GRID, v);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Vertical warped grid lines
    for (let i = 0; i <= MINI_GRID; i++) {
      const u = i / MINI_GRID;
      ctx.beginPath();
      for (let j = 0; j <= MINI_GRID; j++) {
        const [x, y] = proj(u, j / MINI_GRID);
        if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Center shaded Sphere A
    const [sx, sy] = proj(cx, cy);
    const rad = Math.max(6, Math.min(13, 6.5 + val.z * 5.2 + energy * 2.5));

    const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, rad * 2.6);
    glow.addColorStop(0, color + 'CC');
    glow.addColorStop(0.5, color + '33');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy, rad * 2.6, 0, Math.PI * 2); ctx.fill();

    const sph = ctx.createRadialGradient(sx - rad * 0.32, sy - rad * 0.35, 1, sx, sy, rad);
    sph.addColorStop(0, '#FFFFFF');
    sph.addColorStop(0.35, color);
    sph.addColorStop(1, '#081028');
    ctx.fillStyle = sph;
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.fill();

    // Orbiting Satellite B
    if (orbitOn) {
      const ang = t * (1.8 + val.z * 1.4);
      const bx = sx + Math.cos(ang) * (rad + 10);
      const by = sy + Math.sin(ang) * (rad * 0.55 + 5);
      ctx.strokeStyle = 'rgba(255,255,255,0.32)';
      ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.ellipse(sx, sy, rad + 10, rad * 0.55 + 5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath(); ctx.arc(bx, by, 2.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawHeroWell(ctx, w, h, val, color, gravity, t, energy, orbitOn, tdBuf, label, modeTag) {
    ctx.clearRect(0, 0, w, h);

    // Deep cosmic vignette
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 12, w * 0.5, h * 0.5, Math.max(w, h) * 0.68);
    if (gravity > 0.15) {
      bg.addColorStop(0, 'rgba(14, 72, 118, 0.52)');
      bg.addColorStop(0.55, 'rgba(8, 22, 54, 0.82)');
      bg.addColorStop(1, 'rgba(2, 5, 14, 0.98)');
    } else if (gravity < -0.15) {
      bg.addColorStop(0, 'rgba(92, 48, 12, 0.42)');
      bg.addColorStop(0.55, 'rgba(14, 18, 44, 0.86)');
      bg.addColorStop(1, 'rgba(2, 5, 14, 0.98)');
    } else {
      bg.addColorStop(0, 'rgba(18, 42, 92, 0.48)');
      bg.addColorStop(0.58, 'rgba(6, 14, 36, 0.86)');
      bg.addColorStop(1, 'rgba(2, 5, 14, 0.98)');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = val.x;
    const cy = 1 - val.y;
    const sign = gravity > 0.06 ? -1 : 1; // Gravity pulls down into a well; AntiGravity expands upward into a cone
    const gMag = 0.58 + Math.abs(gravity) * 0.62;
    const mass = 0.35 + val.z * 0.65;
    const depth = (0.36 + mass * 0.44 + energy * 0.22) * gMag * sign;

    // 3D perspective mesh projection
    const proj = (u, v) => {
      const dx = u - cx;
      const dy = v - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const r2 = dx * dx + dy * dy;
      const well = Math.exp(-r2 * (5.2 - val.z * 2.0)) * depth;
      const wave = Math.sin(dist * 22 - t * 5.2) * (0.012 + energy * 0.048);
      // Perspective foreshortening
      const persp = 0.84 + v * 0.28;
      const px = w * 0.5 + (u - 0.5) * w * 0.92 * persp;
      const py = h * 0.16 + v * h * 0.68 + (well + wave) * h * 0.34;
      return [px, py];
    };

    // Draw outer horizon ring around the focal mass
    const [sx, sy] = proj(cx, cy);
    const ringR = Math.min(w, h) * (0.20 + val.z * 0.12 + energy * 0.06);
    ctx.strokeStyle = gravity > 0.12 ? 'rgba(34, 211, 238, 0.26)' : 'rgba(255, 176, 32, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(sx, sy, ringR * 1.45, ringR * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Draw warped blue/cyan spacetime wireframe mesh
    const meshColor = gravity > 0.18
      ? 'rgba(34, 211, 238, 0.44)'
      : (gravity < -0.18 ? 'rgba(255, 186, 84, 0.36)' : 'rgba(72, 168, 255, 0.42)');
    ctx.strokeStyle = meshColor;
    ctx.lineWidth = 0.95;

    for (let j = 0; j <= HERO_GRID; j++) {
      const v = j / HERO_GRID;
      ctx.beginPath();
      for (let i = 0; i <= HERO_GRID; i++) {
        const [x, y] = proj(i / HERO_GRID, v);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i <= HERO_GRID; i++) {
      const u = i / HERO_GRID;
      ctx.beginPath();
      for (let j = 0; j <= HERO_GRID; j++) {
        const [x, y] = proj(u, j / HERO_GRID);
        if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Live audio waveform ribbon threaded right through the Gravity Well
    if (tdBuf && tdBuf.length) {
      ctx.save();
      ctx.beginPath();
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = gravity > 0.15 ? 'rgba(34, 211, 238, 0.92)' : 'rgba(255, 200, 96, 0.88)';
      ctx.shadowColor = gravity > 0.15 ? '#22D3EE' : '#FFB020';
      ctx.shadowBlur = 10;
      const stepX = w / (tdBuf.length - 1);
      for (let i = 0; i < tdBuf.length; i++) {
        const s = (tdBuf[i] - 128) / 128;
        const x = i * stepX;
        const y = sy + s * h * 0.24;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Orbit ring + Satellite B (always visible on Hero Stage for depth!)
    const ang = t * (orbitOn ? 2.1 : 0.72);
    const orbitRx = ringR * 0.92;
    const orbitRy = ringR * 0.28;
    ctx.strokeStyle = 'rgba(215, 238, 255, 0.42)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(sx, sy, orbitRx, orbitRy, -0.06, 0, Math.PI * 2);
    ctx.stroke();

    // Central Shaded Sphere A (true physical focal mass)
    const rad = Math.max(18, Math.min(34, 18 + val.z * 13 + energy * 7));
    const halo = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad * 3.1);
    halo.addColorStop(0, color + 'AA');
    halo.addColorStop(0.35, color + '36');
    halo.addColorStop(1, 'transparent');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(sx, sy, rad * 3.1, 0, Math.PI * 2); ctx.fill();

    // Sphere drop shadow inside the well
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + rad * 0.72, rad * 0.95, rad * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    const sph = ctx.createRadialGradient(sx - rad * 0.34, sy - rad * 0.36, 2, sx, sy, rad);
    sph.addColorStop(0, '#FFFFFF');
    sph.addColorStop(0.28, color);
    sph.addColorStop(0.75, '#0F254A');
    sph.addColorStop(1, '#040916');
    ctx.fillStyle = sph;
    ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.fill();

    // Crisp meridian line on Sphere A
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.ellipse(sx, sy, rad * 0.55, rad, 0.25, 0, Math.PI * 2); ctx.stroke();

    // Label "A" subtle inside sphere
    ctx.fillStyle = 'rgba(4,8,20,0.82)';
    ctx.font = '800 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('A', sx, sy + 1);

    // Satellite B orbiting Sphere A
    const bx = sx + Math.cos(ang) * orbitRx;
    const by = sy + Math.sin(ang) * orbitRy;
    const bRad = 6.5 + energy * 2.5;
    const bSph = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, bRad);
    bSph.addColorStop(0, '#FFFFFF');
    bSph.addColorStop(0.5, '#38BDF8');
    bSph.addColorStop(1, '#081833');
    ctx.fillStyle = bSph;
    ctx.beginPath(); ctx.arc(bx, by, bRad, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#040916';
    ctx.font = '800 7px ui-monospace, monospace';
    ctx.fillText('B', bx, by + 0.5);

    // Subtle HUD corners inside hero canvas
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(230,242,255,0.86)';
    ctx.font = '700 12px Vazirmatn, sans-serif';
    if (label) ctx.fillText(label, w - 14, 12);

    ctx.textAlign = 'left';
    ctx.fillStyle = gravity > 0.12 ? '#22D3EE' : '#FFB020';
    ctx.font = '800 10px ui-monospace, monospace';
    if (modeTag) ctx.fillText(modeTag, 14, 14);
  }

  return { drawWell, drawHeroWell };
})();
