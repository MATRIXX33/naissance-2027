(() => {
  'use strict';

  /**
   * NAISSANCE 2027 — 12 Unique Theme-Based Dynamic Event Visuals
   * Each of the 12 competitive arenas renders its own procedural, continuous
   * interactive canvas animation tailored to its exact domain and theme.
   */

  const THEMES = {
    ignis: {
      bg: ['#19090d', '#330f0a'],
      primary: '#ffb606',
      secondary: '#f97316',
      glow: 'rgba(255, 182, 6, 0.34)',
      label: 'Crucible Crown · Leadership',
    },
    'beyond-paradigm': {
      bg: ['#0d0c1d', '#1c1229'],
      primary: '#fbbf24',
      secondary: '#a855f7',
      glow: 'rgba(168, 85, 247, 0.32)',
      label: 'Orbital Synergy · Boardroom',
    },
    'venture-verse': {
      bg: ['#08131f', '#142336'],
      primary: '#38bdf8',
      secondary: '#ffb606',
      glow: 'rgba(56, 189, 248, 0.3)',
      label: 'Launch Vector · Ventures',
    },
    aureon: {
      bg: ['#081812', '#172312'],
      primary: '#facc15',
      secondary: '#34d399',
      glow: 'rgba(52, 211, 153, 0.28)',
      label: 'Sovereign Bullion · Finance',
    },
    'the-ascension': {
      bg: ['#1f0b17', '#2d111a'],
      primary: '#fb7185',
      secondary: '#ffb606',
      glow: 'rgba(251, 113, 133, 0.32)',
      label: 'Brand Prism · Marketing',
    },
    ignyx: {
      bg: ['#120e1e', '#1e162e'],
      primary: '#f59e0b',
      secondary: '#60a5fa',
      glow: 'rgba(96, 165, 250, 0.3)',
      label: 'Talent Syndicate · HR',
    },
    glitchx: {
      bg: ['#07161a', '#0c1d24'],
      primary: '#22d3ee',
      secondary: '#f97316',
      glow: 'rgba(34, 211, 238, 0.32)',
      label: 'Signal Matrix · Analytics',
    },
    'wolfs-redemption': {
      bg: ['#1a080c', '#290c10'],
      primary: '#ef4444',
      secondary: '#ffd15c',
      glow: 'rgba(239, 68, 68, 0.32)',
      label: 'Apex Sonar · Business Quiz',
    },
    elevate: {
      bg: ['#1f0821', '#2c0b1e'],
      primary: '#e879f9',
      secondary: '#ffb606',
      glow: 'rgba(232, 121, 249, 0.34)',
      label: 'Kinetic Ribbons · Dance',
    },
    resonance: {
      bg: ['#180b1f', '#240f21'],
      primary: '#f472b6',
      secondary: '#fde047',
      glow: 'rgba(244, 114, 182, 0.32)',
      label: 'Harmonic Waves · Singing',
    },
    parallax: {
      bg: ['#0e1418', '#1d1f24'],
      primary: '#fbbf24',
      secondary: '#94a3b8',
      glow: 'rgba(251, 191, 36, 0.3)',
      label: 'Aperture Iris · Photography',
    },
    'mind-spark': {
      bg: ['#120f0b', '#211810'],
      primary: '#fde68a',
      secondary: '#f97316',
      glow: 'rgba(253, 230, 138, 0.28)',
      label: '64-Square Horizon · Chess',
    },
  };

  function drawScene(ctx, w, h, id, t, px, py) {
    const theme = THEMES[id] || THEMES.ignis;
    const cx = w * 0.5 + (px - 0.5) * 14;
    const cy = h * 0.52 + (py - 0.5) * 10;
    const minDim = Math.min(w, h);

    // Rich gradient atmosphere
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, theme.bg[0]);
    bgGrad.addColorStop(1, theme.bg[1]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle radial spotlight behind center visual
    const rad = ctx.createRadialGradient(cx, cy, 4, cx, cy, minDim * 0.75);
    rad.addColorStop(0, theme.glow);
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();

    if (id === 'ignis') {
      // Molten Sovereign Crown hovering over rising crucible flame rings
      for (let i = 0; i < 4; i++) {
        const phase = ((t * 0.55 + i * 0.25) % 1);
        const r = minDim * (0.14 + phase * 0.32);
        ctx.beginPath();
        ctx.ellipse(cx, cy + minDim * (0.24 - phase * 0.42), r, r * 0.28, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 182, 6, ${(1 - phase) * 0.65})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      // 3D Crown silhouette rotating slightly
      const sway = Math.sin(t * 1.4) * 0.14;
      ctx.translate(cx, cy - minDim * 0.04);
      ctx.rotate(sway);
      const cw = minDim * 0.42;
      const ch = minDim * 0.26;
      ctx.beginPath();
      ctx.moveTo(-cw, ch * 0.5);
      ctx.lineTo(-cw * 1.12, -ch * 0.35);
      ctx.lineTo(-cw * 0.48, ch * 0.08);
      ctx.lineTo(0, -ch * 0.72);
      ctx.lineTo(cw * 0.48, ch * 0.08);
      ctx.lineTo(cw * 1.12, -ch * 0.35);
      ctx.lineTo(cw, ch * 0.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 182, 6, 0.22)';
      ctx.fill();
      ctx.strokeStyle = '#ffd15c';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      // Rising sparks
      for (let s = 0; s < 14; s++) {
        const yP = ((t * 0.4 + s * 0.19) % 1);
        const sx = Math.sin(s * 2.1 + t * 2) * minDim * 0.34;
        const sy = ch * 0.6 - yP * minDim * 0.72;
        ctx.beginPath();
        ctx.fillStyle = `rgba(255, 210, 92, ${(1 - yP) * 0.85})`;
        ctx.arc(sx, sy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'beyond-paradigm') {
      // Interlocking 3D Gyroscopic Boardroom Rings + Shifting Synergy Core
      for (let r = 0; r < 3; r++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * (0.45 + r * 0.22) * (r % 2 === 0 ? 1 : -1));
        ctx.scale(1, 0.42 + Math.abs(Math.sin(t * 0.7 + r)) * 0.32);
        ctx.beginPath();
        ctx.arc(0, 0, minDim * (0.28 + r * 0.08), 0, Math.PI * 2);
        ctx.strokeStyle = r === 1 ? theme.secondary : theme.primary;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      // Rotating triangle synergy nodes
      const polyR = minDim * 0.18;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = t * 0.9 + (i * Math.PI * 2) / 3;
        const vx = cx + Math.cos(a) * polyR;
        const vy = cy + Math.sin(a) * polyR;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.strokeStyle = '#fff3c4';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (id === 'venture-verse') {
      // Perspective Startup Blueprint Grid + Orbital Rocket Trajectory
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1;
      for (let g = -4; g <= 4; g++) {
        ctx.beginPath();
        ctx.moveTo(cx + g * 18, cy + minDim * 0.08);
        ctx.lineTo(cx + g * 48, h);
        ctx.stroke();
      }
      for (let row = 0; row < 4; row++) {
        const ry = cy + minDim * (0.1 + row * 0.11);
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(w, ry);
        ctx.stroke();
      }
      // Ascending golden Venture Trajectory curve
      ctx.beginPath();
      ctx.moveTo(w * 0.15, h * 0.8);
      ctx.quadraticCurveTo(cx, cy + 10, w * 0.82, h * 0.2);
      ctx.strokeStyle = theme.secondary;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const prog = (t * 0.35) % 1;
      const u = 1 - prog;
      const dotX = u * u * (w * 0.15) + 2 * u * prog * cx + prog * prog * (w * 0.82);
      const dotY = u * u * (h * 0.8) + 2 * u * prog * (cy + 10) + prog * prog * (h * 0.2);
      ctx.beginPath();
      ctx.fillStyle = '#ffffff';
      ctx.arc(dotX, dotY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.strokeStyle = theme.primary;
      ctx.arc(dotX, dotY, 10 + Math.sin(t * 5) * 2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (id === 'aureon') {
      // Finance Sovereign Market Pulse + Candlestick Bars + Gold Bullion Ring
      const bars = 12;
      const barW = (w * 0.72) / bars;
      for (let b = 0; b < bars; b++) {
        const bx = w * 0.14 + b * barW + barW * 0.25;
        const wave = Math.sin(t * 2.1 + b * 0.65) * 0.5 + 0.5;
        const bh = minDim * (0.15 + wave * 0.45);
        const by = h * 0.8 - bh;
        ctx.fillStyle = b % 3 === 0 ? 'rgba(52, 211, 153, 0.35)' : 'rgba(250, 204, 21, 0.28)';
        ctx.fillRect(bx, by, barW * 0.5, bh);
        ctx.fillStyle = b % 3 === 0 ? '#34d399' : '#facc15';
        ctx.fillRect(bx, by, barW * 0.5, 3);
      }
      // Sovereign Rotating Ring
      ctx.beginPath();
      ctx.arc(cx, cy - 4, minDim * 0.24, t, t + Math.PI * 1.45);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy - 4, minDim * 0.16, -t * 1.3, -t * 1.3 + Math.PI * 1.2);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else if (id === 'the-ascension') {
      // Marketing Refraction Prism + Expanding Cultural Sonar Waves
      for (let k = 0; k < 4; k++) {
        const p = (t * 0.45 + k * 0.25) % 1;
        ctx.beginPath();
        ctx.arc(cx, cy, minDim * (0.1 + p * 0.48), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(251, 113, 133, ${(1 - p) * 0.6})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      // Sweeping spotlight ray
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.sin(t * 0.9) * 0.55);
      const rayGrad = ctx.createLinearGradient(0, 0, minDim * 0.6, 0);
      rayGrad.addColorStop(0, 'rgba(255, 182, 6, 0.55)');
      rayGrad.addColorStop(1, 'rgba(251, 113, 133, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(minDim * 0.7, -minDim * 0.24);
      ctx.lineTo(minDim * 0.7, minDim * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // Central Prism Diamond
      const pr = minDim * 0.16;
      ctx.beginPath();
      ctx.moveTo(cx, cy - pr);
      ctx.lineTo(cx + pr * 0.85, cy);
      ctx.lineTo(cx, cy + pr);
      ctx.lineTo(cx - pr * 0.85, cy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 182, 6, 0.28)';
      ctx.fill();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (id === 'ignyx') {
      // HR Talent Syndicate Constellation Network
      const nodes = [];
      for (let n = 0; n < 7; n++) {
        const a = (n / 7) * Math.PI * 2 + t * 0.35;
        const r = n === 0 ? 0 : minDim * (0.28 + Math.sin(t * 1.4 + n) * 0.06);
        nodes.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.65 });
      }
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.42)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          if (i === 0 || (j - i) === 1 || (i === 1 && j === nodes.length - 1)) {
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }
      nodes.forEach((nd, idx) => {
        ctx.beginPath();
        ctx.fillStyle = idx === 0 ? '#f59e0b' : '#93c5fd';
        ctx.arc(nd.x, nd.y, idx === 0 ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (id === 'glitchx') {
      // Business Analytics Data Stream + Glitch Scanline Wave
      for (let row = 0; row < 3; row++) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 6) {
          const glitchOffset = Math.sin(t * 7 + row * 2) > 0.92 && Math.abs(x - cx) < 55 ? 9 : 0;
          const y = cy + Math.sin(x * 0.04 + t * (2.2 + row * 0.8) + row) * (minDim * 0.16) + glitchOffset;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = row === 0 ? '#22d3ee' : row === 1 ? '#f97316' : 'rgba(255,255,255,0.4)';
        ctx.lineWidth = row === 0 ? 2.2 : 1.5;
        ctx.stroke();
      }
      // Sliding glitch slices
      const sliceY = ((t * 48) % h);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.fillRect(0, sliceY, w, 2);
    } else if (id === 'wolfs-redemption') {
      // Corporate Quiz Radar Sweep + Lightning Impulse + Twin Wolf Eyes
      ctx.beginPath();
      ctx.arc(cx, cy, minDim * 0.34, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const sweep = t * 1.8;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sweep) * minDim * 0.36, cy + Math.sin(sweep) * minDim * 0.36);
      ctx.strokeStyle = '#ffd15c';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Piercing Angular Wolf Eyes / Buzzer Spark
      const eyeOffset = minDim * 0.14;
      const pulse = 0.75 + Math.sin(t * 4) * 0.25;
      [-1, 1].forEach((dir) => {
        ctx.beginPath();
        ctx.moveTo(cx + dir * eyeOffset * 0.4, cy);
        ctx.lineTo(cx + dir * eyeOffset * 1.35, cy - minDim * 0.08);
        ctx.lineTo(cx + dir * eyeOffset * 1.15, cy + minDim * 0.04);
        ctx.closePath();
        ctx.fillStyle = `rgba(255, 209, 92, ${pulse})`;
        ctx.fill();
      });
    } else if (id === 'elevate') {
      // Group Dance Flowing Silk Ribbons + Rhythm Equalizer
      for (let rib = 0; rib < 3; rib++) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) {
          const y =
            cy +
            Math.sin(x * 0.025 + t * 2.4 + rib * 1.4) * minDim * 0.22 +
            Math.cos(x * 0.015 - t * 1.5) * minDim * 0.08;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rib === 0 ? '#e879f9' : rib === 1 ? '#ffb606' : '#fb7185';
        ctx.lineWidth = 2.6 - rib * 0.5;
        ctx.stroke();
      }
      // Subtle stage equalizer at bottom
      for (let i = 0; i < 16; i++) {
        const bh = 6 + Math.abs(Math.sin(t * 4.5 + i * 0.7)) * 16;
        ctx.fillStyle = 'rgba(255, 182, 6, 0.35)';
        ctx.fillRect(w * 0.1 + i * ((w * 0.8) / 16), h - bh, ((w * 0.8) / 16) * 0.6, bh);
      }
    } else if (id === 'resonance') {
      // Singing Dual Harmonic Acoustic Wave + Concentric Sound Rings
      for (let r = 1; r <= 3; r++) {
        const rr = minDim * (0.12 * r + Math.sin(t * 3 - r) * 0.02);
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(244, 114, 182, ${0.45 - r * 0.1})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      // Dual voice waves
      [0, Math.PI].forEach((phase, idx) => {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 6) {
          const env = Math.sin((x / w) * Math.PI);
          const y = cy + Math.sin(x * 0.055 + t * 3.2 + phase) * minDim * 0.24 * env;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = idx === 0 ? '#fde047' : '#f472b6';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      });
    } else if (id === 'parallax') {
      // Photography Breathing Shutter Aperture + Shifting Parallax Viewfinder Frame
      const blades = 6;
      const openAmt = 0.38 + Math.sin(t * 1.4) * 0.14;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.35);
      const R = minDim * 0.34;
      for (let i = 0; i < blades; i++) {
        const a1 = (i / blades) * Math.PI * 2;
        const a2 = a1 + (Math.PI * 2) / blades;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a1) * R * openAmt, Math.sin(a1) * R * openAmt);
        ctx.lineTo(Math.cos(a1) * R, Math.sin(a1) * R);
        ctx.lineTo(Math.cos(a2) * R * 0.85, Math.sin(a2) * R * 0.85);
        ctx.closePath();
        ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
      // Rule-of-thirds parallax reticles shifting with mouse
      const shiftX = (px - 0.5) * 18;
      const shiftY = (py - 0.5) * 12;
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(cx - minDim * 0.45 + shiftX, cy - minDim * 0.34 + shiftY, minDim * 0.9, minDim * 0.68);
    } else if (id === 'mind-spark') {
      // Perspective 64-Square Illuminated Chess Horizon + Tactical Move Arc
      const cols = 8;
      const rows = 4;
      for (let r = 0; r < rows; r++) {
        const y0 = cy - minDim * 0.04 + (r / rows) * (minDim * 0.46);
        const y1 = cy - minDim * 0.04 + ((r + 1) / rows) * (minDim * 0.46);
        const spread0 = 0.38 + (r / rows) * 0.42;
        const spread1 = 0.38 + ((r + 1) / rows) * 0.42;
        for (let c = 0; c < cols; c++) {
          const f0 = c / cols - 0.5;
          const f1 = (c + 1) / cols - 0.5;
          const highlight = Math.floor(t * 2) % 8 === c && r === 1;
          ctx.beginPath();
          ctx.moveTo(cx + f0 * w * spread0, y0);
          ctx.lineTo(cx + f1 * w * spread0, y0);
          ctx.lineTo(cx + f1 * w * spread1, y1);
          ctx.lineTo(cx + f0 * w * spread1, y1);
          ctx.closePath();
          const isLight = (r + c) % 2 === 0;
          ctx.fillStyle = highlight
            ? 'rgba(249, 115, 22, 0.72)'
            : isLight
              ? 'rgba(253, 230, 138, 0.24)'
              : 'rgba(15, 10, 8, 0.55)';
          ctx.fill();
        }
      }
      // Illuminated tactical move arc above board
      ctx.beginPath();
      ctx.moveTo(cx - minDim * 0.26, cy + minDim * 0.14);
      ctx.quadraticCurveTo(cx, cy - minDim * 0.38, cx + minDim * 0.26, cy + minDim * 0.06);
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      const pulseX = cx + minDim * 0.26;
      const pulseY = cy + minDim * 0.06;
      ctx.beginPath();
      ctx.fillStyle = '#f97316';
      ctx.arc(pulseX, pulseY, 4 + Math.sin(t * 5) * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  const mountEventVisual = (canvas, eventId) => {
    if (!canvas) return;
    if (canvas._naissanceCleanup) canvas._naissanceCleanup();

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let width = 320;
    let height = 140;
    let ctx = canvas.getContext('2d');
    let px = 0.5;
    let py = 0.5;
    let t = Math.random() * 12;
    let isVisible = true;
    let rafId = null;

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(40, Math.floor(r.width || canvas.parentElement?.clientWidth || 320));
      height = Math.max(40, Math.floor(r.height || canvas.parentElement?.clientHeight || 140));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (prefersReduced && ctx) drawScene(ctx, width, height, eventId, 1.5, 0.5, 0.5);
    };

    resize();

    const host = canvas.closest('.event-card, .dialog-art-header') || canvas;
    const onMove = (e) => {
      const r = host.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        px = (e.clientX - r.left) / r.width;
        py = (e.clientY - r.top) / r.height;
      }
    };
    const onLeave = () => {
      px = 0.5;
      py = 0.5;
    };

    if (!prefersReduced) {
      host.addEventListener('pointermove', onMove, { passive: true });
      host.addEventListener('pointerleave', onLeave, { passive: true });
    }

    const tick = () => {
      if (!isVisible || document.hidden || !document.contains(canvas)) {
        rafId = null;
        return;
      }
      t += 0.022;
      if (ctx) drawScene(ctx, width, height, eventId, t, px, py);
      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (!prefersReduced && !rafId && isVisible && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    let observer = null;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
          if (isVisible) start();
        },
        { threshold: 0.02 },
      );
      observer.observe(canvas);
    }

    window.addEventListener('resize', resize, { passive: true });
    if (prefersReduced && ctx) {
      drawScene(ctx, width, height, eventId, 1.5, 0.5, 0.5);
    } else {
      start();
    }

    canvas._naissanceCleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
    };
  };

  window.NaissanceVisuals = {
    THEMES,
    mountEventVisual,
    getThemeLabel: (eventId) => THEMES[eventId]?.label || 'NAISSANCE Arena',
  };
})();
