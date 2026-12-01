(() => {
  'use strict';

  /**
   * NAISSANCE 2027 — Interactive 3D Phoenix Sculpture & Orbital Flame Engine
   * Powers both the Home Hero Phoenix Showcase (never hidden behind countdown)
   * and the Theme Subpage interactive 3D Phoenix sculpture.
   */
  const mountPhoenixStage = (stageEl) => {
    if (!stageEl || stageEl.dataset.phoenixMounted === 'true') return;
    stageEl.dataset.phoenixMounted = 'true';

    const card = stageEl.querySelector('.phoenix-3d-frame') || stageEl;
    const canvas = stageEl.querySelector('.phoenix-3d-canvas');
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let targetRx = 0;
    let targetRy = 0;
    let curRx = 0;
    let curRy = 0;
    let pointerActive = false;
    let isVisible = true;
    let rafId = null;
    let t = Math.random() * 10;

    if (!prefersReduced) {
      stageEl.addEventListener('pointermove', (e) => {
        const r = stageEl.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        targetRy = nx * 16;
        targetRx = -ny * 12;
        pointerActive = true;
      });
      stageEl.addEventListener('pointerleave', () => {
        pointerActive = false;
      });
    }

    let ctx = null;
    let width = 0;
    let height = 0;
    const sparks = Array.from({ length: 44 }, (_, i) => ({
      angle: (i / 44) * Math.PI * 2,
      radius: 0.24 + Math.random() * 0.24,
      yOff: Math.random() * 2 - 1,
      speed: 0.008 + Math.random() * 0.014,
      rise: 0.003 + Math.random() * 0.005,
      size: 1.2 + Math.random() * 2.4,
      hue: i % 3 === 0 ? 14 : 38,
    }));

    const resize = () => {
      if (!canvas) return;
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(10, Math.floor(r.width));
      height = Math.max(10, Math.floor(r.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    if (canvas) {
      resize();
      window.addEventListener('resize', resize, { passive: true });
    }

    const drawFrame = () => {
      if (!isVisible || document.hidden) {
        rafId = null;
        return;
      }

      t += 0.018;
      if (!prefersReduced) {
        if (!pointerActive) {
          targetRy = Math.sin(t * 0.85) * 6.5;
          targetRx = Math.cos(t * 0.65) * 4.2;
        }
        curRx += (targetRx - curRx) * 0.08;
        curRy += (targetRy - curRy) * 0.08;
        card.style.transform = `perspective(1000px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
      }

      if (ctx && !prefersReduced) {
        ctx.clearRect(0, 0, width, height);
        const cx = width * 0.5;
        const cy = height * 0.52;
        const baseR = Math.min(width, height) * 0.38;

        // 3D tilted golden orbital rings framing the Phoenix
        for (let ringIdx = 0; ringIdx < 2; ringIdx++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ringIdx === 0 ? Math.sin(t * 0.4) * 0.18 - 0.28 : Math.cos(t * 0.35) * 0.18 + 0.32);
          ctx.scale(1, 0.34 + ringIdx * 0.08);
          ctx.beginPath();
          ctx.arc(0, 0, baseR * (1.02 + ringIdx * 0.16), 0, Math.PI * 2);
          ctx.strokeStyle = ringIdx === 0 ? 'rgba(255, 182, 6, 0.38)' : 'rgba(249, 115, 22, 0.24)';
          ctx.lineWidth = ringIdx === 0 ? 1.6 : 1.1;
          ctx.stroke();
          ctx.restore();
        }

        // Orbiting 3D flame embers ascending in perspective spiral
        for (const sp of sparks) {
          sp.angle += sp.speed;
          sp.yOff -= sp.rise;
          if (sp.yOff < -1.1) {
            sp.yOff = 1.05;
            sp.radius = 0.22 + Math.random() * 0.26;
          }
          const ox = Math.cos(sp.angle) * baseR * sp.radius * 2.1;
          const depth = Math.sin(sp.angle);
          const oy = sp.yOff * height * 0.42 + depth * 18;
          const scale = 0.72 + (depth + 1) * 0.35;
          const alpha = Math.max(0.1, (0.35 + (depth + 1) * 0.28) * (1 - Math.abs(sp.yOff) * 0.75));

          ctx.beginPath();
          ctx.fillStyle = `hsla(${sp.hue}, 98%, 64%, ${alpha.toFixed(2)})`;
          ctx.arc(cx + ox, cy + oy, sp.size * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    const startLoop = () => {
      if (!rafId && isVisible && !document.hidden && !prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
          if (isVisible) startLoop();
        },
        { threshold: 0.05 },
      ).observe(stageEl);
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) startLoop();
    });

    startLoop();
  };

  window.NaissancePhoenix3D = {
    mountAll: () => {
      document.querySelectorAll('.js-phoenix-stage').forEach(mountPhoenixStage);
    },
  };
})();
