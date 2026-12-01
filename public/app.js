(() => {
  'use strict';

  const FEST_START_ISO = '2027-02-05T08:30:00+05:30';
  const FEST_END_ISO = '2027-02-06T18:30:00+05:30';

  const state = {
    events: [],
    settings: {},
    selectedEvent: null,
    activeFilter: 'all',
    searchQuery: '',
    currentWizardStep: 1,
    contingentStep: 1,
    contingentCart: new Map(), // event_id -> team_count
    currentDraft: null,
    lastSubmittedContact: '',
    screenshotDataUrl: '',
    memberDrafts: [],
    dialogEventId: null,
  };

  const el = (id) => document.getElementById(id);

  const escapeHtml = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const formatInr = (num) => `₹${Number(num || 0).toLocaleString('en-IN')}`;

  /* -------------------------------------------------------------------------
     1. Theme & Mobile Navigation Drawer
     ------------------------------------------------------------------------- */
  const initThemeToggle = () => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    const btn = el('theme-toggle');
    if (!meta || !btn) return;
    const apply = (mode) => {
      meta.content = mode;
      btn.setAttribute('aria-label', mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      try {
        localStorage.setItem('naissance-color-scheme', mode);
      } catch {}
    };
    apply(meta.content === 'light' ? 'light' : 'dark');
    btn.addEventListener('click', () => apply(meta.content === 'light' ? 'dark' : 'light'));
  };

  const initMobileNav = () => {
    const btn = el('nav-toggle-btn');
    const nav = el('primary-nav');
    if (!btn || !nav) return;
    btn.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.querySelectorAll('a').forEach((a) =>
      a.addEventListener('click', () => {
        nav.classList.remove('is-open');
        btn.setAttribute('aria-expanded', 'false');
      }),
    );
  };

  /* -------------------------------------------------------------------------
     2. Continuous Ambient Ember Canvas (Hero Background — No Pause Symbol)
     ------------------------------------------------------------------------- */
  const initEmberCanvas = () => {
    const canvas = el('ember-canvas');
    if (!canvas) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let pointerX = 0.5;
    let rafId = null;
    let isHeroVisible = true;

    const resize = () => {
      const rect = canvas.parentElement.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = width;
      canvas.height = height;
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });

    const sparks = Array.from({ length: 58 }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 1.1 + Math.random() * 2.6,
      speedY: 0.0007 + Math.random() * 0.0018,
      drift: (Math.random() - 0.5) * 0.0008,
      alpha: 0.25 + Math.random() * 0.7,
      hue: Math.random() > 0.35 ? 36 : 12,
    }));

    const renderFrame = () => {
      if (!isHeroVisible || document.hidden) {
        rafId = null;
        return;
      }
      ctx.clearRect(0, 0, width, height);
      const wind = (pointerX - 0.5) * 0.0009;
      for (const s of sparks) {
        s.y -= s.speedY;
        s.x += s.drift + wind + Math.sin(s.y * 14) * 0.00025;
        if (s.y < -0.04) {
          s.y = 1.04;
          s.x = Math.random();
        }
        if (s.x < 0) s.x = 1;
        if (s.x > 1) s.x = 0;
        ctx.beginPath();
        ctx.fillStyle = `hsla(${s.hue}, 96%, 62%, ${s.alpha})`;
        ctx.arc(s.x * width, s.y * height, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (!rafId && isHeroVisible && !document.hidden) rafId = window.requestAnimationFrame(renderFrame);
    };

    canvas.closest('.hero')?.addEventListener(
      'pointermove',
      (e) => {
        const r = canvas.getBoundingClientRect();
        if (r.width > 0) pointerX = (e.clientX - r.left) / r.width;
      },
      { passive: true },
    );

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(
        (entries) => {
          isHeroVisible = entries[0]?.isIntersecting ?? true;
          if (isHeroVisible) startLoop();
        },
        { threshold: 0.05 },
      ).observe(canvas);
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) startLoop();
    });

    startLoop();
  };

  /* -------------------------------------------------------------------------
     3. GSAP Motion & Interactive Campus Slider
     ------------------------------------------------------------------------- */
  const initGsapAnimations = () => {
    if (!window.gsap) return;
    const gsap = window.gsap;
    if (window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();

    mm.add('(prefers-reduced-motion: no-preference)', () => {
      if (document.querySelector('.hero-wordmark')) {
        const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration: 0.75 } });
        tl.from('.eyebrow-pill', { opacity: 0, y: 14 })
          .from('.hero-year-line', { opacity: 0, y: 16 }, '-=0.55')
          .from('.hero-wordmark', { opacity: 0, y: 22, scale: 0.97 }, '-=0.58')
          .from('.hero-theme-line', { opacity: 0, y: 14 }, '-=0.55')
          .from('.hero-lead', { opacity: 0, y: 14 }, '-=0.55')
          .from('.hero-metrics-bento .metric-tile', { opacity: 0, y: 12, stagger: 0.06, duration: 0.45 }, '-=0.5')
          .from('.hero-actions .btn', { opacity: 0, y: 12, stagger: 0.07, duration: 0.4 }, '-=0.4')
          .from('.phoenix-3d-stage', { opacity: 0, scale: 0.96, y: 18, duration: 0.7 }, '-=0.7')
          .from('.hero-telemetry-card', { opacity: 0, y: 20, duration: 0.65 }, '-=0.55');
      }

      const counterEl = el('prize-counter');
      if (counterEl) {
        const obj = { val: 0 };
        gsap.to(obj, {
          val: 300000,
          duration: 1.4,
          delay: 0.25,
          ease: 'power2.out',
          onUpdate: () => {
            counterEl.textContent = Math.round(obj.val).toLocaleString('en-IN');
          },
        });
      }

      document.querySelectorAll('.js-magnetic').forEach((btn) => {
        const xTo = gsap.quickTo(btn, 'x', { duration: 0.35, ease: 'power2.out' });
        const yTo = gsap.quickTo(btn, 'y', { duration: 0.35, ease: 'power2.out' });
        btn.addEventListener('pointermove', (e) => {
          const r = btn.getBoundingClientRect();
          xTo((e.clientX - r.left - r.width / 2) * 0.2);
          yTo((e.clientY - r.top - r.height / 2) * 0.2);
        });
        btn.addEventListener('pointerleave', () => {
          xTo(0);
          yTo(0);
        });
      });

      if (window.ScrollTrigger) {
        gsap.utils.toArray('.js-reveal').forEach((sec) => {
          gsap.from(sec, {
            opacity: 0,
            y: 18,
            duration: 0.48,
            ease: 'power2.out',
            scrollTrigger: { trigger: sec, start: 'top 90%', once: true },
          });
        });
      }
    });
  };

  const initCampusSlider = () => {
    const slider = el('campus-slider');
    const track = el('campus-slides-track');
    if (!slider || !track) return;

    const slides = [...track.querySelectorAll('.campus-slide')];
    const dots = [...slider.querySelectorAll('.slider-dot')];
    const prevBtn = el('campus-prev-btn');
    const nextBtn = el('campus-next-btn');
    if (!slides.length) return;

    let current = 0;
    let timer = null;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const goTo = (idx) => {
      current = (idx + slides.length) % slides.length;
      track.style.transform = `translateX(-${current * 100}%)`;
      slides.forEach((s, i) => s.classList.toggle('is-active', i === current));
      dots.forEach((d, i) => d.classList.toggle('is-active', i === current));
    };

    const startAuto = () => {
      if (prefersReduced || timer) return;
      timer = window.setInterval(() => goTo(current + 1), 4500);
    };

    const stopAuto = () => {
      if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    prevBtn?.addEventListener('click', () => {
      stopAuto();
      goTo(current - 1);
      startAuto();
    });
    nextBtn?.addEventListener('click', () => {
      stopAuto();
      goTo(current + 1);
      startAuto();
    });
    dots.forEach((dot) =>
      dot.addEventListener('click', () => {
        stopAuto();
        goTo(Number(dot.dataset.slide || 0));
        startAuto();
      }),
    );

    slider.addEventListener('mouseenter', stopAuto);
    slider.addEventListener('mouseleave', startAuto);
    slider.addEventListener('focusin', stopAuto);
    slider.addEventListener('focusout', startAuto);

    let touchStartX = 0;
    slider.addEventListener(
      'touchstart',
      (e) => {
        touchStartX = e.changedTouches?.[0]?.clientX || 0;
        stopAuto();
      },
      { passive: true },
    );
    slider.addEventListener(
      'touchend',
      (e) => {
        const dx = (e.changedTouches?.[0]?.clientX || 0) - touchStartX;
        if (Math.abs(dx) > 40) goTo(dx < 0 ? current + 1 : current - 1);
        startAuto();
      },
      { passive: true },
    );

    goTo(0);
    startAuto();
  };

  /* -------------------------------------------------------------------------
     4b. Accessible Inline Validation & Error Summary Helper (ui-ux-pro-max)
     ------------------------------------------------------------------------- */
  const initAccessibleValidation = () => {
    const announcer = document.createElement('div');
    announcer.setAttribute('aria-live', 'polite');
    announcer.className = 'visually-hidden';
    document.body.append(announcer);
    let announceTimer;
    let announcedField;

    const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports?.('selector(:user-invalid)');
    const dirtyMap = new WeakMap();
    const flagged = new WeakSet();
    const announced = new WeakSet();

    const linkError = (node, shown) => {
      const errorId = node.dataset?.error;
      if (!errorId) return;
      const ids = (node.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) node.setAttribute('aria-describedby', ids.join(' '));
      else node.removeAttribute('aria-describedby');
    };

    const announceError = (node) => {
      const errEl = el(node.dataset?.error);
      if (!errEl) return;
      const labelText = node.labels?.[0]?.textContent?.replace('*', '').trim() || '';
      clearTimeout(announceTimer);
      announcer.textContent = '';
      announcedField = node;
      announceTimer = setTimeout(() => {
        announcer.textContent = `${labelText ? `${labelText}: ` : ''}${errEl.textContent.trim()}`;
      }, 400);
    };

    const syncAria = (node, shouldAnnounce = false) => {
      if (!node?.matches?.('input, select, textarea')) return;
      let isInvalid = false;
      if (supportsUserInvalid) {
        isInvalid = node.matches(':user-invalid');
      } else {
        const st = dirtyMap.get(node);
        if (st?.hasBlurred) {
          isInvalid = !node.validity.valid;
          node.classList.toggle('user-invalid-fallback', isInvalid);
          node.classList.toggle('user-valid-fallback', !isInvalid);
        }
      }
      if (isInvalid) {
        if (shouldAnnounce && !announced.has(node)) {
          announceError(node);
          announced.add(node);
        }
        node.setAttribute('aria-invalid', 'true');
        linkError(node, true);
        flagged.add(node);
      } else if (flagged.has(node) || node.getAttribute('aria-invalid') !== 'true') {
        node.setAttribute('aria-invalid', 'false');
        linkError(node, false);
        flagged.delete(node);
        announced.delete(node);
        if (announcedField === node) {
          clearTimeout(announceTimer);
          announcer.textContent = '';
        }
      }
    };

    document.querySelectorAll('input, select, textarea').forEach((n) => n.setAttribute('aria-invalid', 'false'));
    document.addEventListener('blur', (e) => {
      const t = e.target;
      if (!t?.matches?.('input, select, textarea')) return;
      const st = dirtyMap.get(t) || { hasBlurred: false };
      st.hasBlurred = true;
      dirtyMap.set(t, st);
      syncAria(t, true);
    }, true);
    document.addEventListener('input', (e) => {
      if (e.target?.matches?.('input, select, textarea')) syncAria(e.target, false);
    });
    document.addEventListener('change', (e) => {
      if (e.target?.matches?.('input, select, textarea')) syncAria(e.target, true);
    }, true);
    document.addEventListener('invalid', (e) => {
      dirtyMap.set(e.target, { hasBlurred: true });
      syncAria(e.target, false);
    }, true);
  };

  /* -------------------------------------------------------------------------
     4. Countdown & Calendar (.ics)
     ------------------------------------------------------------------------- */
  const initCountdown = () => {
    if (!el('cd-days')) return;
    const targetMs = Date.parse(FEST_START_ISO);
    const pad = (n) => String(Math.max(0, n)).padStart(2, '0');
    const tick = () => {
      const diff = Math.max(0, targetMs - Date.now());
      const sec = Math.floor(diff / 1000);
      el('cd-days').textContent = String(Math.floor(sec / 86400));
      el('cd-hours').textContent = pad(Math.floor((sec % 86400) / 3600));
      el('cd-mins').textContent = pad(Math.floor((sec % 3600) / 60));
      el('cd-secs').textContent = pad(sec % 60);
    };
    tick();
    window.setInterval(tick, 1000);
  };

  const downloadCalendarInvite = () => {
    const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//SDMIMD//NAISSANCE 2027//EN',
      'BEGIN:VEVENT',
      'UID:naissance-2027@sdmimd.ac.in',
      `DTSTAMP:${stamp(new Date().toISOString())}`,
      `DTSTART:${stamp(FEST_START_ISO)}`,
      `DTEND:${stamp(FEST_END_ISO)}`,
      'SUMMARY:NAISSANCE 2027 — IGNITE: Beyond Business (SDMIMD Mysuru)',
      'LOCATION:SDMIMD, No. 1, Chamundi Hill Road, Siddarthanagar Post, Mysuru 570011',
      'DESCRIPTION:Flagship annual management & cultural fest at SDMIMD Mysuru. Reporting time 8:30 AM.',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'NAISSANCE-2027-SDMIMD.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  /* -------------------------------------------------------------------------
     5. Event Brief Modal & Whole-Card Clickable Grid (12 Unique Animations)
     ------------------------------------------------------------------------- */
  const initEventDialog = () => {
    const dialog = el('event-dialog');
    if (!dialog) return;

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let downOutside = false;
      dialog.addEventListener('pointerdown', (e) => (downOutside = isOutside(e)));
      dialog.addEventListener('pointerup', (e) => {
        if (downOutside && isOutside(e)) dialog.close();
      });
    }

    dialog.addEventListener('close', () => {
      const c = el('dlg-theme-canvas');
      if (c && c._naissanceCleanup) c._naissanceCleanup();
      dialog.returnValue = '';
      if (state.lastModalOpener?.focus) {
        state.lastModalOpener.focus();
        state.lastModalOpener = null;
      }
    });

    el('dlg-register-btn')?.addEventListener('click', () => {
      const id = state.dialogEventId;
      dialog.close();
      if (id) window.location.href = `/register?event=${encodeURIComponent(id)}`;
    });
  };

  const openEventDialog = (eventId) => {
    const ev = state.events.find((x) => x.id === eventId);
    const dialog = el('event-dialog');
    if (!ev || !dialog) return;

    state.lastModalOpener = document.activeElement;
    state.dialogEventId = ev.id;
    const isMgmt = ev.category === 'management';
    el('dlg-badge').textContent = isMgmt ? 'Management Arena · PG Exclusive' : 'Extra-Curricular Arena · UG & PG · Day 1';
    el('dlg-title').textContent = `${ev.name} — ${ev.subtitle}`;
    el('dlg-tagline').textContent = ev.tagline;
    el('dlg-description').textContent = ev.description;
    el('dlg-team-size').textContent =
      ev.min_members === ev.max_members
        ? ev.min_members === 1
          ? 'Individual (1)'
          : `${ev.min_members} Participants`
        : `${ev.min_members}–${ev.max_members} Participants`;
    el('dlg-fee').textContent = `${formatInr(ev.team_fee)} / team`;
    el('dlg-eligibility').textContent = ev.eligibility === 'PG' ? 'PG Students Only' : 'UG & PG Open';
    el('dlg-day').textContent = ev.day_label;
    el('dlg-notes').textContent = ev.notes;

    const podiumTiers = [
      { label: 'Winner', val: ev.prize_winner },
      { label: 'Runner', val: ev.prize_runner },
      { label: '2nd Runner', val: ev.prize_second_runner },
      { label: '3rd Runner', val: ev.prize_third_runner },
    ].filter((t) => t.val > 0);

    el('dlg-podium').innerHTML = podiumTiers
      .map((t) => `<div class="podium-tier"><span>${t.label}</span><strong>${formatInr(t.val)}</strong></div>`)
      .join('');

    el('dlg-coords-list').innerHTML = ev.coordinators
      .map(
        (c) =>
          `<li><strong>${escapeHtml(c.name)}</strong><br><a href="tel:${escapeHtml(c.phone.replace(/\s+/g, ''))}">${escapeHtml(c.phone)}</a></li>`,
      )
      .join('');

    const regBtn = el('dlg-register-btn');
    if (!ev.is_open || ev.slots_remaining <= 0) {
      regBtn.disabled = true;
      regBtn.textContent = ev.is_open ? 'Slots Full' : 'Registration Closed';
    } else {
      regBtn.disabled = false;
      regBtn.textContent = `Register in ${ev.name} →`;
    }

    dialog.showModal();
    dialog.querySelector('.dialog-close')?.focus();

    const dlgCanvas = el('dlg-theme-canvas');
    if (dlgCanvas && window.NaissanceVisuals) {
      window.requestAnimationFrame(() => window.NaissanceVisuals.mountEventVisual(dlgCanvas, ev.id));
    }
  };

  const renderEventsGrid = () => {
    const grid = el('events-grid');
    if (!grid) return;

    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.events.filter((ev) => {
      if (state.activeFilter !== 'all' && ev.category !== state.activeFilter) return false;
      if (!q) return true;
      const hay = [ev.name, ev.subtitle, ev.tagline, ev.description, ev.coordinators.map((c) => c.name).join(' ')]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="inline-alert inline-alert--warn">No arenas match "${escapeHtml(state.searchQuery)}". Try clearing your search or switching tabs.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((ev) => {
        const isMgmt = ev.category === 'management';
        const themeTag = window.NaissanceVisuals?.getThemeLabel(ev.id) || ev.subtitle;
        const teamLabel =
          ev.min_members === ev.max_members
            ? ev.min_members === 1
              ? 'Individual (1)'
              : `${ev.min_members} Members`
            : `${ev.min_members}–${ev.max_members} Members`;
        const closed = !ev.is_open || ev.slots_remaining <= 0;

        return `
        <article class="event-card" data-event-id="${escapeHtml(ev.id)}">
          <div class="card-art-strip">
            <canvas class="card-theme-canvas" data-visual-id="${escapeHtml(ev.id)}"></canvas>
            <div class="card-art-scrim"></div>
            <span class="card-theme-label">${escapeHtml(themeTag)}</span>
            <span class="badge ${isMgmt ? 'badge--mgmt' : 'badge--extra'}">
              ${isMgmt ? 'PG · Management' : 'UG & PG · Day 1'}
            </span>
            <span class="badge badge--fee">${formatInr(ev.team_fee)} / team</span>
          </div>

          <div>
            <h3 class="event-title">
              ${escapeHtml(ev.name)}
              <span class="event-domain">${escapeHtml(ev.subtitle)}</span>
            </h3>
          </div>

          <p class="event-tagline">${escapeHtml(ev.tagline)}</p>

          <div class="event-meta-list">
            <div class="event-meta-row"><span>Team Size</span><strong>${teamLabel}</strong></div>
            <div class="event-meta-row"><span>Prize Pool</span><strong>${escapeHtml(ev.prize_summary)}</strong></div>
            <div class="event-meta-row"><span>Availability</span><strong>${
              closed ? 'Closed' : `${ev.slots_remaining} / ${ev.max_slots} left`
            }</strong></div>
          </div>

          <div class="event-card-actions">
            <button type="button" class="btn btn-secondary js-view-event" data-event-id="${escapeHtml(ev.id)}" aria-label="View brief and contacts for ${escapeHtml(ev.name)}">Brief &amp; Contacts</button>
            <button type="button" class="btn btn-fire js-pick-event" data-event-id="${escapeHtml(ev.id)}" ${closed ? 'disabled' : ''}>
              ${closed ? 'Closed' : 'Register →'}
            </button>
          </div>
        </article>`;
      })
      .join('');

    grid.querySelectorAll('.event-card').forEach((card) => {
      const evId = card.dataset.eventId;

      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--spot-x', `${e.clientX - r.left}px`);
        card.style.setProperty('--spot-y', `${e.clientY - r.top}px`);
      });

      const canvas = card.querySelector('.card-theme-canvas');
      if (canvas && window.NaissanceVisuals) {
        window.NaissanceVisuals.mountEventVisual(canvas, evId);
      }
    });

    grid.querySelectorAll('.js-view-event').forEach((btn) =>
      btn.addEventListener('click', () => openEventDialog(btn.dataset.eventId)),
    );

    grid.querySelectorAll('.js-pick-event').forEach((btn) =>
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.location.href = `/register?event=${encodeURIComponent(btn.dataset.eventId)}`;
      }),
    );
  };

  /* -------------------------------------------------------------------------
     6. Registration Page (PG · UG · CONTINGENT Bulk Delegation)
     ------------------------------------------------------------------------- */
  const getRegistrationMode = () => document.querySelector('input[name="degree_level"]:checked')?.value || 'PG';

  const syncModeUI = () => {
    if (!el('team-wizard-wrap')) return;
    const mode = getRegistrationMode();
    const isCont = mode === 'CONTINGENT';

    el('team-wizard-wrap').hidden = isCont;
    el('contingent-wizard-wrap').hidden = !isCont;
    el('payment-proof-form').hidden = true;
    el('stage3-confirmation').hidden = true;

    if (isCont) {
      el('sum-specs-team').hidden = true;
      el('live-roster-heading').textContent = 'Selected Contingent Events';
      el('sum-fee-label').textContent = 'Calculated Total Fee';
      setContingentStep(state.contingentStep);
      renderContingentEventsList();
      updateContingentSummary();
    } else {
      el('sum-specs-team').hidden = false;
      el('live-roster-heading').textContent = 'Live Squad Roster';
      el('sum-fee-label').textContent = 'Fixed Event Fee';
      setWizardStep(state.currentWizardStep);
      renderQuickArenaPicker();
      syncEligibilityBanner();
      updateSummaryPanel();
      if (state.selectedEvent) {
        renderMemberRows(Number.parseInt(el('reg-member-count')?.value || '1', 10) || state.selectedEvent.min_members);
      }
    }
  };

  /* --- Contingent Mode Handlers --- */
  const setContingentStep = (step) => {
    state.contingentStep = step;
    el('contingent-form').hidden = step >= 3;
    el('payment-proof-form').hidden = step !== 3;
    el('stage3-confirmation').hidden = step !== 4;

    if (step <= 2) {
      el('cont-step-1').hidden = step !== 1;
      el('cont-step-2').hidden = step !== 2;
    }

    [1, 2, 3].forEach((n) => {
      const li = el(`cstep-ind-${n}`);
      if (!li) return;
      li.classList.remove('is-active', 'is-done');
      if (n < Math.min(3, step)) li.classList.add('is-done');
      else if (n === Math.min(3, step)) li.classList.add('is-active');
    });
  };

  const renderContingentEventsList = () => {
    const container = el('contingent-events-list');
    if (!container) return;
    const track = el('cont-degree-type')?.value || 'MIXED';

    const visible = state.events.filter((ev) => {
      if (track === 'UG' && ev.eligibility === 'PG') return false;
      return true;
    });

    // Drop ineligible selections if user switched to UG
    for (const [evId] of state.contingentCart) {
      if (!visible.some((v) => v.id === evId)) state.contingentCart.delete(evId);
    }

    container.innerHTML = visible
      .map((ev) => {
        const closed = !ev.is_open || ev.slots_remaining <= 0;
        const count = state.contingentCart.get(ev.id) || 0;
        const checked = count > 0;
        return `
        <div class="contingent-event-row ${checked ? 'is-picked' : ''}" data-ev-id="${escapeHtml(ev.id)}">
          <label class="contingent-event-check">
            <input type="checkbox" class="js-cont-chk" data-ev-id="${escapeHtml(ev.id)}" ${checked ? 'checked' : ''} ${closed ? 'disabled' : ''}>
            <span>
              <strong>${escapeHtml(ev.name)} · ${escapeHtml(ev.subtitle)}</strong>
              <span class="contingent-event-meta">
                ${ev.eligibility === 'PG' ? 'PG Only' : 'UG & PG'} · ${formatInr(ev.team_fee)} / team · ${
                  closed ? 'Closed' : `${ev.slots_remaining} slots left`
                }
              </span>
            </span>
          </label>
          <div class="stepper-ctrl">
            <button type="button" class="js-cont-dec" data-ev-id="${escapeHtml(ev.id)}" aria-label="Decrease teams" ${!checked ? 'disabled' : ''}>−</button>
            <span>${checked ? `${count} ${count === 1 ? 'team' : 'teams'}` : formatInr(ev.team_fee)}</span>
            <button type="button" class="js-cont-inc" data-ev-id="${escapeHtml(ev.id)}" aria-label="Increase teams" ${closed ? 'disabled' : ''}>+</button>
          </div>
        </div>`;
      })
      .join('');

    container.querySelectorAll('.js-cont-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.evId;
        if (chk.checked) state.contingentCart.set(id, state.contingentCart.get(id) || 1);
        else state.contingentCart.delete(id);
        renderContingentEventsList();
        updateContingentSummary();
      });
    });

    container.querySelectorAll('.js-cont-dec').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.evId;
        const cur = state.contingentCart.get(id) || 0;
        if (cur <= 1) state.contingentCart.delete(id);
        else state.contingentCart.set(id, cur - 1);
        renderContingentEventsList();
        updateContingentSummary();
      }),
    );

    container.querySelectorAll('.js-cont-inc').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.evId;
        const ev = state.events.find((x) => x.id === id);
        const cur = state.contingentCart.get(id) || 0;
        const max = Math.min(20, ev?.slots_remaining || 20);
        if (cur < max) state.contingentCart.set(id, cur + 1);
        renderContingentEventsList();
        updateContingentSummary();
      }),
    );
  };

  const updateContingentSummary = () => {
    let total = 0;
    let teams = 0;
    const lines = [];

    for (const [evId, count] of state.contingentCart) {
      const ev = state.events.find((x) => x.id === evId);
      if (!ev) continue;
      const sub = ev.team_fee * count;
      total += sub;
      teams += count;
      lines.push({ name: ev.name, count, sub });
    }

    if (el('cont-count-label')) {
      el('cont-count-label').textContent = `${lines.length} arena${lines.length === 1 ? '' : 's'} · ${teams} team${teams === 1 ? '' : 's'}`;
    }
    if (el('cont-total-display')) el('cont-total-display').textContent = formatInr(total);

    el('sum-category-badge').className = 'badge badge--fee';
    el('sum-category-badge').textContent = 'CONTINGENT BULK ORDER';
    el('sum-event-title').textContent = lines.length ? `${lines.length} Arenas · ${teams} Teams` : 'Pick Contingent Events';
    el('sum-event-tagline').textContent = 'Bulk delegation fee auto-calculated. Negotiate package directly with organizers.';
    el('live-team-name').textContent = el('cont-team-name')?.value?.trim() || el('cont-college')?.value?.trim() || 'Your College Contingent';
    el('live-degree').textContent = `${el('cont-degree-type')?.value || 'MIXED'} BULK`;
    el('sum-final-fee').textContent = formatInr(total);

    const list = el('live-roster-list');
    if (list) {
      list.innerHTML = lines.length
        ? lines.map((l) => `<li><span><strong>${escapeHtml(l.name)}</strong> × ${l.count}</span><strong>${formatInr(l.sub)}</strong></li>`).join('')
        : `<li class="hint">Check one or more events on the right to build your contingent package.</li>`;
    }
    el('sum-coordinators-box').hidden = true;
  };

  /* --- PG / UG Team Mode Helpers --- */
  const renderQuickArenaPicker = () => {
    const container = el('quick-arena-picker');
    if (!container) return;
    const deg = getRegistrationMode();
    const visibleEvents = state.events.filter((ev) => deg === 'PG' || ev.eligibility !== 'PG');

    container.innerHTML = visibleEvents
      .map((ev) => {
        const selected = state.selectedEvent?.id === ev.id;
        const closed = !ev.is_open || ev.slots_remaining <= 0;
        return `
        <button type="button" class="arena-chip-btn ${selected ? 'is-selected' : ''}" data-event-id="${escapeHtml(ev.id)}" ${
          closed ? 'disabled' : ''
        }>
          <strong>${escapeHtml(ev.name)}</strong>
          <span>${escapeHtml(ev.subtitle)} · ${formatInr(ev.team_fee)}</span>
        </button>`;
      })
      .join('');

    container.querySelectorAll('.arena-chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        el('reg-event').value = btn.dataset.eventId;
        handleEventSelectionChange();
      });
    });
  };

  const syncEligibilityBanner = () => {
    const warn = el('eligibility-warning');
    const ev = state.selectedEvent;
    const deg = getRegistrationMode();
    if (!warn || !ev || deg === 'CONTINGENT') {
      if (warn) warn.hidden = true;
      return true;
    }
    if (ev.eligibility === 'PG' && deg !== 'PG') {
      warn.hidden = false;
      warn.textContent = `Eligibility Alert: ${ev.name} (${ev.subtitle}) is exclusively for Postgraduate (PG) students. Switch to PG above or pick an Extra-Curricular arena (Elevate, Resonance, Parallax, Mind Spark).`;
      return false;
    }
    warn.hidden = true;
    return true;
  };

  const syncLiveDossierRoster = () => {
    const list = el('live-roster-list');
    if (!list || getRegistrationMode() === 'CONTINGENT') return;
    const rows = [...document.querySelectorAll('#members-container .member-row')];
    const leaderIdx = Number.parseInt(document.querySelector('input[name="leader_index"]:checked')?.value || '0', 10);

    el('live-team-name').textContent = el('reg-team-name')?.value?.trim() || 'Your Squad Name';
    el('live-degree').textContent = getRegistrationMode();

    if (!rows.length) {
      list.innerHTML = `<li class="hint">Add your squad in Step 3 to preview members &amp; Team Leader.</li>`;
      return;
    }
    list.innerHTML = rows
      .map((row, idx) => {
        const name = row.querySelector('.js-member-name')?.value?.trim() || `Member #${idx + 1}`;
        const year = row.querySelector('.js-member-year')?.value || '';
        const isLeader = idx === leaderIdx;
        return `<li><span>${idx + 1}. <strong>${escapeHtml(name)}</strong>${
          isLeader ? ' <span class="badge badge--extra" style="font-size:0.66rem;padding:0.12rem 0.45rem;">Leader</span>' : ''
        }</span><span class="hint">${escapeHtml(year.split('/')[0].trim())}</span></li>`;
      })
      .join('');
  };

  const updateSummaryPanel = () => {
    if (getRegistrationMode() === 'CONTINGENT') return;
    const ev = state.selectedEvent;
    el('live-degree').textContent = getRegistrationMode();
    if (!ev) {
      el('dossier-banner-img').src = 'assets/arena-management.jpg';
      el('sum-category-badge').textContent = 'Select an Arena';
      el('sum-event-title').textContent = 'No Arena Selected';
      el('sum-event-tagline').textContent = 'Choose an arena on Step 1.';
      el('sum-eligibility').textContent = '—';
      el('sum-day').textContent = '—';
      el('sum-team-size').textContent = '—';
      el('sum-prizes').textContent = '—';
      el('sum-slots').textContent = '—';
      el('sum-final-fee').textContent = '₹0';
      el('sum-coordinators-box').hidden = true;
      syncLiveDossierRoster();
      return;
    }

    const isMgmt = ev.category === 'management';
    el('dossier-banner-img').src = isMgmt ? 'assets/arena-management.jpg' : 'assets/arena-cultural.jpg';
    el('sum-category-badge').className = `badge ${isMgmt ? 'badge--mgmt' : 'badge--extra'}`;
    el('sum-category-badge').textContent = isMgmt ? 'PG · Management Arena' : 'UG & PG · Day 1';
    el('sum-event-title').textContent = `${ev.name} (${ev.subtitle})`;
    el('sum-event-tagline').textContent = ev.tagline;
    el('sum-eligibility').textContent = ev.eligibility === 'PG' ? 'PG Exclusively' : 'UG & PG Open';
    el('sum-day').textContent = ev.day_label;
    el('sum-team-size').textContent =
      ev.min_members === ev.max_members
        ? ev.min_members === 1
          ? '1 (Individual)'
          : `${ev.min_members} Members`
        : `${ev.min_members}–${ev.max_members} Members`;
    el('sum-prizes').textContent = ev.prize_summary;
    el('sum-slots').textContent = `${ev.slots_remaining} / ${ev.max_slots} open`;
    el('sum-final-fee').textContent = formatInr(ev.team_fee);

    el('sum-coordinators-list').innerHTML = ev.coordinators
      .map(
        (c) =>
          `<li><strong>${escapeHtml(c.name)}</strong> · <a href="tel:${escapeHtml(c.phone.replace(/\s+/g, ''))}">${escapeHtml(c.phone)}</a></li>`,
      )
      .join('');
    el('sum-coordinators-box').hidden = false;
    syncLiveDossierRoster();
  };

  const captureMemberDrafts = () => {
    const rows = document.querySelectorAll('#members-container .member-row');
    const captured = [];
    rows.forEach((row) => {
      captured.push({
        name: row.querySelector('.js-member-name')?.value || '',
        college_year: row.querySelector('.js-member-year')?.value || '',
      });
    });
    if (captured.length > 0) state.memberDrafts = captured;
  };

  const renderMemberRows = (count) => {
    captureMemberDrafts();
    const container = el('members-container');
    if (!container) return;

    const currentLeader =
      Number.parseInt(document.querySelector('input[name="leader_index"]:checked')?.value || '0', 10) || 0;
    const leaderIdx = currentLeader < count ? currentLeader : 0;
    const deg = getRegistrationMode();
    const syncFirst = el('sync-member-one')?.checked;
    const contactNameVal = el('reg-name')?.value?.trim() || '';

    const yearOptions =
      deg === 'PG'
        ? ['1st Year PG / MBA / PGDM', '2nd Year PG / MBA / PGDM', '1st Year UG', '2nd Year UG', '3rd Year UG', '4th Year UG']
        : ['1st Year UG', '2nd Year UG', '3rd Year UG', '4th Year UG', '1st Year PG', '2nd Year PG'];

    let html = '';
    for (let i = 0; i < count; i++) {
      const saved = state.memberDrafts[i] || {};
      const valName = i === 0 && syncFirst && contactNameVal ? contactNameVal : saved.name || '';
      const valYear = saved.college_year || yearOptions[0];

      html += `
      <div class="member-row" data-index="${i}">
        <span class="member-badge">#${i + 1}</span>
        <div class="field" style="margin-block-end:0;">
          <label for="member-name-${i}">Full Name <span class="req" aria-hidden="true">*</span></label>
          <input type="text" id="member-name-${i}" class="js-member-name" required minlength="2" maxlength="100" value="${escapeHtml(valName)}">
        </div>
        <div class="field" style="margin-block-end:0;">
          <label for="member-year-${i}">College Year <span class="req" aria-hidden="true">*</span></label>
          <select id="member-year-${i}" class="js-member-year" required>
            ${yearOptions
              .map((y) => `<option value="${escapeHtml(y)}" ${valYear === y ? 'selected' : ''}>${escapeHtml(y)}</option>`)
              .join('')}
          </select>
        </div>
        <label class="leader-pill" for="leader-radio-${i}">
          <input type="radio" id="leader-radio-${i}" name="leader_index" value="${i}" ${i === leaderIdx ? 'checked' : ''}>
          <span>Team Leader</span>
        </label>
      </div>`;
    }

    container.innerHTML = html;
    container.querySelectorAll('input, select').forEach((inp) => {
      inp.addEventListener('input', syncLiveDossierRoster);
      inp.addEventListener('change', syncLiveDossierRoster);
    });

    const m0 = el('member-name-0');
    if (m0) {
      m0.addEventListener('input', () => {
        if (el('sync-member-one')?.checked && m0.value.trim() !== el('reg-name').value.trim()) {
          el('sync-member-one').checked = false;
        }
      });
    }
    syncLiveDossierRoster();
  };

  const handleEventSelectionChange = () => {
    const select = el('reg-event');
    if (!select) return;
    const ev = state.events.find((x) => x.id === select.value) || null;
    state.selectedEvent = ev;

    const countSelect = el('reg-member-count');
    const ruleHint = el('roster-rule-hint');
    const teamInput = el('reg-team-name');

    if (!ev) {
      countSelect.innerHTML = '<option value="1">1</option>';
      countSelect.disabled = true;
      ruleHint.textContent = 'Select an arena in Step 1 to configure squad slots.';
      renderMemberRows(1);
    } else {
      let opts = '';
      for (let n = ev.min_members; n <= ev.max_members; n++) {
        opts += `<option value="${n}">${n} ${n === 1 ? 'Participant (Solo)' : 'Participants'}</option>`;
      }
      countSelect.innerHTML = opts;
      countSelect.disabled = ev.min_members === ev.max_members;
      countSelect.value = String(ev.min_members);
      ruleHint.textContent =
        ev.min_members === ev.max_members
          ? `${ev.name} requires exactly ${ev.min_members} participant(s). Choose your Team Leader.`
          : `${ev.name} allows ${ev.min_members}–${ev.max_members} participants. Choose how many are coming and mark one Team Leader.`;

      if (ev.max_members === 1) {
        const person = el('reg-name').value.trim();
        if (!teamInput.value.trim() || teamInput.dataset.autoSolo === 'true') {
          teamInput.value = person ? `${person} (Solo)` : 'Solo Contender';
          teamInput.dataset.autoSolo = 'true';
        }
      } else if (teamInput.dataset.autoSolo === 'true') {
        teamInput.value = '';
        delete teamInput.dataset.autoSolo;
      }
      renderMemberRows(ev.min_members);
    }

    renderQuickArenaPicker();
    syncEligibilityBanner();
    updateSummaryPanel();
  };

  const setWizardStep = (stepNum) => {
    state.currentWizardStep = stepNum;
    if (!el('registration-form')) return;

    el('registration-form').hidden = stepNum >= 4;
    el('payment-proof-form').hidden = stepNum !== 4;
    el('stage3-confirmation').hidden = stepNum !== 5;

    [1, 2, 3].forEach((s) => {
      const pane = el(`wiz-step-${s}`);
      if (pane) pane.hidden = s !== stepNum;
    });

    const activeStepVisual = Math.min(4, stepNum);
    [1, 2, 3, 4].forEach((n) => {
      const li = el(`step-ind-${n}`);
      if (!li) return;
      li.classList.remove('is-active', 'is-done');
      li.removeAttribute('aria-current');
      if (n < stepNum) li.classList.add('is-done');
      else if (n === activeStepVisual) {
        li.classList.add('is-active');
        li.setAttribute('aria-current', 'step');
      }
    });

    const progress = el('wizard-progress-fill');
    if (progress) progress.style.transform = `scaleX(${Math.min(1, stepNum / 4)})`;
  };

  const validateControlsIn = (container) => {
    const controls = [...container.querySelectorAll('input, select, textarea')];
    for (const c of controls) {
      if (!c.checkValidity()) {
        c.reportValidity?.();
        c.focus();
        return false;
      }
    }
    return true;
  };

  const openPaymentStep = (draftData, isContingent) => {
    state.currentDraft = { ...draftData, isContingent };

    el('pay-ref-id').textContent = draftData.ref_id;
    el('pay-note-ref').textContent = draftData.ref_id;
    el('pay-amount-display').textContent = formatInr(draftData.expected_amount);
    el('pay-payee-name').textContent = draftData.upi_payee_name;
    el('pay-upi-vpa').textContent = draftData.upi_vpa;
    el('pay-claimed-amt').value = String(draftData.expected_amount);
    el('upi-deep-link').href = draftData.upi_uri;

    el('contingent-negotiate-box').hidden = !isContingent;
    el('cont-std-total-note').textContent = formatInr(draftData.standard_fee);
    el('pay-amount-label').textContent = isContingent ? 'Calculated / Negotiated Amount' : 'Fixed Event Fee';
    el('pay-is-bulk').checked = Boolean(isContingent);
    el('bulk-note-wrap').hidden = !isContingent;
    el('pay-bulk-note').required = Boolean(isContingent);

    if (draftData.upi_qr_data_url) {
      el('upi-qr-wrapper').hidden = false;
      el('upi-qr-img').src = draftData.upi_qr_data_url;
    } else {
      el('upi-qr-wrapper').hidden = true;
    }
    el('stage2-error-summary').hidden = true;

    if (isContingent) setContingentStep(3);
    else setWizardStep(4);
  };

  const initWizardHandlers = () => {
    if (!el('registration-form')) return;

    document.querySelectorAll('input[name="degree_level"]').forEach((r) => {
      r.addEventListener('change', syncModeUI);
    });

    el('reg-event').addEventListener('change', handleEventSelectionChange);
    el('reg-member-count').addEventListener('change', (e) => renderMemberRows(Number.parseInt(e.target.value, 10) || 1));

    el('reg-name').addEventListener('input', () => {
      const val = el('reg-name').value.trim();
      if (el('sync-member-one').checked && el('member-name-0')) el('member-name-0').value = val;
      if (el('reg-team-name').dataset.autoSolo === 'true') el('reg-team-name').value = val ? `${val} (Solo)` : 'Solo Contender';
      syncLiveDossierRoster();
    });

    el('reg-team-name').addEventListener('input', () => {
      delete el('reg-team-name').dataset.autoSolo;
      syncLiveDossierRoster();
    });

    el('sync-member-one').addEventListener('change', (e) => {
      if (e.target.checked && el('member-name-0')) {
        el('member-name-0').value = el('reg-name').value.trim();
        syncLiveDossierRoster();
      }
    });

    el('to-step-2-btn').addEventListener('click', () => {
      if (!validateControlsIn(el('wiz-step-1'))) return;
      if (!syncEligibilityBanner()) {
        el('deg-pg').focus();
        return;
      }
      setWizardStep(2);
    });
    el('back-to-step-1-btn').addEventListener('click', () => setWizardStep(1));
    el('to-step-3-btn').addEventListener('click', () => {
      if (!validateControlsIn(el('wiz-step-2'))) return;
      setWizardStep(3);
    });
    el('back-to-step-2-btn').addEventListener('click', () => setWizardStep(2));

    // Team Submit -> Initiate
    el('registration-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBanner = el('stage1-error-summary');
      errBanner.hidden = true;
      if (!validateControlsIn(el('wiz-step-3'))) {
        errBanner.hidden = false;
        errBanner.textContent = 'Please complete every team member name and year.';
        return;
      }

      const memberRows = [...document.querySelectorAll('#members-container .member-row')];
      const members = memberRows.map((row) => ({
        name: row.querySelector('.js-member-name')?.value?.trim() || '',
        college_year: row.querySelector('.js-member-year')?.value || '',
      }));
      const leaderIndex = Number.parseInt(document.querySelector('input[name="leader_index"]:checked')?.value || '0', 10);

      const payload = {
        website_trap: el('website-trap').value,
        contact_name: el('reg-name').value.trim(),
        phone: el('reg-phone').value.trim(),
        email: el('reg-email').value.trim(),
        college_name: el('reg-college').value.trim(),
        degree_level: getRegistrationMode(),
        event_id: el('reg-event').value,
        team_name: el('reg-team-name').value.trim(),
        member_count: members.length,
        members,
        leader_index: leaderIndex,
      };

      const btn = el('proceed-payment-btn');
      btn.disabled = true;
      const prev = btn.textContent;
      btn.textContent = 'Generating UPI QR...';

      try {
        const resp = await fetch('/api/registrations/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          errBanner.hidden = false;
          errBanner.textContent = data.error || 'Could not initiate registration.';
          return;
        }
        state.lastSubmittedContact = payload.email;
        openPaymentStep(data, false);
      } catch {
        errBanner.hidden = false;
        errBanner.textContent = 'Network error connecting to registration server.';
      } finally {
        btn.disabled = false;
        btn.textContent = prev;
      }
    });

    /* --- Contingent Form Handlers --- */
    el('cont-degree-type')?.addEventListener('change', () => {
      renderContingentEventsList();
      updateContingentSummary();
    });
    el('cont-team-name')?.addEventListener('input', updateContingentSummary);
    el('cont-college')?.addEventListener('input', updateContingentSummary);

    el('cont-to-step2-btn')?.addEventListener('click', () => {
      const err = el('cont-step1-err');
      err.hidden = true;
      if (state.contingentCart.size === 0) {
        err.hidden = false;
        err.textContent = 'Please select at least one event for your college contingent.';
        err.focus();
        return;
      }
      setContingentStep(2);
    });

    el('cont-back-step1-btn')?.addEventListener('click', () => setContingentStep(1));

    el('contingent-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = el('cont-step2-err');
      err.hidden = true;
      if (!validateControlsIn(el('cont-step-2'))) return;

      const selected_events = [];
      for (const [event_id, team_count] of state.contingentCart) {
        selected_events.push({ event_id, team_count });
      }

      const payload = {
        website_trap: el('website-trap')?.value || '',
        college_name: el('cont-college').value.trim(),
        team_name: el('cont-team-name').value.trim(),
        contact_name: el('cont-head-name').value.trim(),
        phone: el('cont-phone').value.trim(),
        email: el('cont-email').value.trim(),
        degree_level: el('cont-degree-type').value,
        delegation_notes: el('cont-notes').value.trim(),
        selected_events,
      };

      const btn = el('cont-proceed-pay-btn');
      btn.disabled = true;
      const prev = btn.textContent;
      btn.textContent = 'Calculating Package & Generating UPI QR...';

      try {
        const resp = await fetch('/api/registrations/contingent/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          err.hidden = false;
          err.textContent = data.error || 'Could not initiate contingent registration.';
          return;
        }
        state.lastSubmittedContact = payload.email;
        if (payload.delegation_notes) el('pay-bulk-note').value = payload.delegation_notes;
        openPaymentStep(data, true);
      } catch {
        err.hidden = false;
        err.textContent = 'Network error connecting to registration server.';
      } finally {
        btn.disabled = false;
        btn.textContent = prev;
      }
    });

    /* --- Shared Payment Proof Form --- */
    let qrTimer = null;
    el('pay-claimed-amt')?.addEventListener('input', () => {
      const amt = Math.max(0, Math.round(Number(el('pay-claimed-amt').value || 0)));
      el('pay-amount-display').textContent = formatInr(amt);
      if (!state.currentDraft) return;
      window.clearTimeout(qrTimer);
      qrTimer = window.setTimeout(async () => {
        try {
          const resp = await fetch(
            `/api/public/upi-qr?amount=${encodeURIComponent(amt)}&ref=${encodeURIComponent(state.currentDraft.ref_id)}`,
          );
          const d = await resp.json();
          if (d.ok) {
            el('upi-deep-link').href = d.upi_uri;
            if (amt > 0 && d.upi_qr_data_url) {
              el('upi-qr-wrapper').hidden = false;
              el('upi-qr-img').src = d.upi_qr_data_url;
            }
          }
        } catch {}
      }, 320);
    });

    el('copy-upi-btn').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(el('pay-upi-vpa').textContent);
        el('copy-upi-btn').textContent = 'Copied!';
        setTimeout(() => (el('copy-upi-btn').textContent = 'Copy'), 1800);
      } catch {}
    });

    el('pay-is-bulk').addEventListener('change', (e) => {
      const checked = e.target.checked;
      el('bulk-note-wrap').hidden = !checked;
      el('pay-bulk-note').required = checked;
    });

    el('pay-screenshot').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 2_000_000) {
        el('stage2-error-summary').hidden = false;
        el('stage2-error-summary').textContent = 'Screenshot must be smaller than 2 MB.';
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        state.screenshotDataUrl = String(reader.result || '');
        el('screenshot-preview-img').src = state.screenshotDataUrl;
        el('screenshot-preview-wrap').hidden = false;
      };
      reader.readAsDataURL(file);
    });

    el('clear-shot-btn').addEventListener('click', () => {
      state.screenshotDataUrl = '';
      el('pay-screenshot').value = '';
      el('screenshot-preview-wrap').hidden = true;
    });

    el('back-to-stage1-btn').addEventListener('click', () => {
      if (state.currentDraft?.isContingent) setContingentStep(2);
      else setWizardStep(3);
    });

    el('payment-proof-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const errBanner = el('stage2-error-summary');
      errBanner.hidden = true;

      if (!form.checkValidity()) {
        form.querySelector(':invalid')?.focus();
        errBanner.hidden = false;
        errBanner.textContent = 'Please enter your UPI Transaction / UTR ID (and negotiation note if checked).';
        return;
      }

      const btn = el('submit-proof-btn');
      btn.disabled = true;
      const prev = btn.textContent;
      btn.textContent = 'Submitting Payment Proof...';

      try {
        const resp = await fetch('/api/registrations/submit-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref_id: state.currentDraft.ref_id,
            utr_number: el('pay-utr').value.trim(),
            claimed_amount: Number(el('pay-claimed-amt').value),
            is_bulk_payment: el('pay-is-bulk').checked,
            bulk_note: el('pay-bulk-note').value.trim(),
            screenshot_data_url: state.screenshotDataUrl,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          errBanner.hidden = false;
          errBanner.textContent = data.error || 'Could not submit payment proof.';
          return;
        }

        el('conf-ref-id').textContent = data.ref_id;
        el('conf-event-name').textContent = state.currentDraft.event_name;
        el('conf-team-name').textContent = state.currentDraft.team_name;
        el('conf-utr').textContent = data.utr_number;
        el('track-this-reg-link').href = `/track?ref=${encodeURIComponent(data.ref_id)}&contact=${encodeURIComponent(state.lastSubmittedContact)}`;

        if (state.currentDraft.isContingent) setContingentStep(4);
        else setWizardStep(5);
      } catch {
        errBanner.hidden = false;
        errBanner.textContent = 'Network error submitting payment reference.';
      } finally {
        btn.disabled = false;
        btn.textContent = prev;
      }
    });

    el('register-another-btn').addEventListener('click', () => {
      el('payment-proof-form').reset();
      state.screenshotDataUrl = '';
      el('screenshot-preview-wrap').hidden = true;
      el('bulk-note-wrap').hidden = true;
      state.contingentCart.clear();
      syncModeUI();
      if (getRegistrationMode() === 'CONTINGENT') setContingentStep(1);
      else setWizardStep(1);
    });
  };

  /* -------------------------------------------------------------------------
     7. Registration Status Lookup (/track)
     ------------------------------------------------------------------------- */
  const runPassLookup = async () => {
    const ref = el('track-ref')?.value.trim();
    const contact = el('track-contact')?.value.trim();
    const errBox = el('track-error');
    const outBox = el('track-result');
    if (!errBox || !outBox) return;

    errBox.hidden = true;
    outBox.innerHTML = '';
    if (!ref || !contact) {
      errBox.hidden = false;
      errBox.textContent = 'Enter both your Reference ID and registered Email or Phone.';
      return;
    }

    const btn = el('track-submit-btn');
    btn.disabled = true;
    try {
      const resp = await fetch(
        `/api/registrations/track?ref=${encodeURIComponent(ref)}&contact=${encodeURIComponent(contact)}`,
      );
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        errBox.hidden = false;
        errBox.textContent = data.error || 'Could not locate registration.';
        return;
      }

      const r = data.registration;
      const v = data.venue;
      const isPaid = r.payment_status === 'PAID';
      const isRejected = r.payment_status === 'REJECTED';
      const pillClass = isPaid
        ? 'pass-status-pill--paid'
        : isRejected
          ? 'pass-status-pill--rejected'
          : 'pass-status-pill--pending';
      const pillLabel = isPaid ? 'Verified & Confirmed' : isRejected ? 'Payment Rejected' : 'Pending Verification';

      const membersHtml = r.members
        .map(
          (m, idx) =>
            `<li><span>${idx + 1}. <strong>${escapeHtml(m.name)}</strong>${
              m.is_leader ? ' <span class="badge badge--extra">Leader</span>' : ''
            }</span><span>${escapeHtml(m.college_year)}</span></li>`,
        )
        .join('');

      outBox.innerHTML = `
      <article class="entry-pass-card">
        <div class="pass-banner">
          <div>
            <span class="section-kicker">NAISSANCE 2027 · SDMIMD Mysuru</span>
            <h3 style="margin:0;font-family:var(--font-display);font-size:1.35rem;">${escapeHtml(r.ref_id)} — ${escapeHtml(r.team_name)}</h3>
          </div>
          <span class="pass-status-pill ${pillClass}">${pillLabel}</span>
        </div>

        <div class="pass-body">
          <div>
            <p style="margin:0 0 0.75rem 0;">
              <strong>Entry:</strong> ${escapeHtml(r.event_name)}<br>
              <strong>College:</strong> ${escapeHtml(r.college_name)} (${escapeHtml(r.degree_level)})<br>
              <strong>UTR Ref:</strong> <code>${escapeHtml(r.utr_number || '—')}</code> ·
              <strong>Amount:</strong> ${formatInr(r.claimed_amount ?? r.expected_amount)}
            </p>
            ${
              r.admin_note
                ? `<div class="inline-alert ${isRejected ? 'inline-alert--error' : 'inline-alert--ok'}">Organizer Note: ${escapeHtml(r.admin_note)}</div>`
                : ''
            }
            <h4 style="margin:0.85rem 0 0.25rem 0;">Registered Contacts / Squad (${r.members.length})</h4>
            <ul class="pass-members-list">${membersHtml}</ul>
            ${
              isPaid
                ? `<div class="wizard-actions no-print" style="margin-block-start:1rem;">
                    <button type="button" class="btn btn-fire" id="print-pass-btn">Print Confirmation (PDF)</button>
                   </div>`
                : ''
            }
          </div>

          ${
            isPaid && r.entry_qr_data_url
              ? `<div class="pass-qr-box">
                  <strong style="display:block;font-size:0.82rem;margin-block-end:0.4rem;">GATE CHECK-IN QR</strong>
                  <img src="${r.entry_qr_data_url}" alt="Official NAISSANCE 2027 Entry QR Code" width="190" height="190">
                  <code>${escapeHtml(r.entry_token)}</code>
                  <p style="margin:0.45rem 0 0;font-size:0.76rem;">Report by ${escapeHtml(v.reporting_time)} · ${escapeHtml(v.dates)}</p>
                </div>`
              : `<div class="pass-qr-box" style="background:var(--bg-elevated);color:var(--ink-700);border-style:dashed;">
                  <strong>Verification In Progress</strong>
                  <p class="hint" style="max-width:200px;margin:0.5rem auto 0;">Confirmation updates once organizers click Verified.</p>
                </div>`
          }
        </div>
      </article>`;

      el('print-pass-btn')?.addEventListener('click', () => window.print());
    } catch {
      errBox.hidden = false;
      errBox.textContent = 'Network error checking registration status.';
    } finally {
      btn.disabled = false;
    }
  };

  /* -------------------------------------------------------------------------
     8. Bootstrap & Init Across All Subpages
     ------------------------------------------------------------------------- */
  const applyRegisterQueryParams = () => {
    if (!el('registration-form')) return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode')?.toUpperCase();
    const eventId = params.get('event');

    if (mode === 'CONTINGENT' && el('deg-contingent')) {
      el('deg-contingent').checked = true;
    } else if (mode === 'UG' && el('deg-ug')) {
      el('deg-ug').checked = true;
    } else if (mode === 'PG' && el('deg-pg')) {
      el('deg-pg').checked = true;
    }

    if (eventId) {
      const ev = state.events.find((x) => x.id === eventId);
      if (ev) {
        if (ev.eligibility === 'PG' && el('deg-pg')) el('deg-pg').checked = true;
        if (el('reg-event')) el('reg-event').value = ev.id;
        handleEventSelectionChange();
      }
    }
    syncModeUI();
  };

  const refreshBootstrap = async () => {
    try {
      const resp = await fetch('/api/public/bootstrap');
      const data = await resp.json();
      if (!data.ok) return;

      state.events = data.events || [];
      state.settings = data.settings || {};

      if (el('hero-event-count')) el('hero-event-count').textContent = `${state.events.length} Flagship`;
      if (el('stat-teams')) el('stat-teams').textContent = String(data.stats?.confirmed_teams ?? 0);
      if (el('stat-participants')) el('stat-participants').textContent = String(data.stats?.total_participants ?? 0);
      if (data.venueQrDataUrl && el('venue-qr-img')) el('venue-qr-img').src = data.venueQrDataUrl;

      if (el('reg-event')) {
        const currentVal = el('reg-event').value;
        const mgmt = state.events.filter((e) => e.category === 'management');
        const extra = state.events.filter((e) => e.category === 'extracurricular');

        el('reg-event').innerHTML = `
          <option value="">-- Choose one NAISSANCE 2027 arena --</option>
          <optgroup label="Management Events (PG Exclusive · Days 1 & 2)">
            ${mgmt
              .map(
                (ev) =>
                  `<option value="${escapeHtml(ev.id)}" ${!ev.is_open || ev.slots_remaining <= 0 ? 'disabled' : ''}>${escapeHtml(ev.name)} · ${escapeHtml(ev.subtitle)} (${formatInr(ev.team_fee)})</option>`,
              )
              .join('')}
          </optgroup>
          <optgroup label="Extra-Curricular Events (UG & PG · Day 1)">
            ${extra
              .map(
                (ev) =>
                  `<option value="${escapeHtml(ev.id)}" ${!ev.is_open || ev.slots_remaining <= 0 ? 'disabled' : ''}>${escapeHtml(ev.name)} · ${escapeHtml(ev.subtitle)} (${formatInr(ev.team_fee)})</option>`,
              )
              .join('')}
          </optgroup>`;
        if (currentVal) el('reg-event').value = currentVal;
        applyRegisterQueryParams();
      }

      renderEventsGrid();
    } catch {
      if (el('events-grid')) {
        el('events-grid').innerHTML =
          '<div class="inline-alert inline-alert--error">Could not load arenas. Please refresh the page.</div>';
      }
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    initMobileNav();
    initEmberCanvas();
    initGsapAnimations();
    window.NaissancePhoenix3D?.mountAll();
    initCountdown();
    initCampusSlider();
    initAccessibleValidation();
    initEventDialog();
    initWizardHandlers();

    el('add-calendar-btn')?.addEventListener('click', downloadCalendarInvite);

    document.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeFilter = btn.dataset.filter || 'all';
        document.querySelectorAll('.filter-btn').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderEventsGrid();
      });
    });

    el('event-search')?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderEventsGrid();
    });

    if (el('track-form')) {
      const p = new URLSearchParams(window.location.search);
      if (p.get('ref')) el('track-ref').value = p.get('ref');
      if (p.get('contact')) el('track-contact').value = p.get('contact');
      if (p.get('ref') && p.get('contact')) runPassLookup();

      el('track-form').addEventListener('submit', (e) => {
        e.preventDefault();
        runPassLookup();
      });
    }

    refreshBootstrap();
  });
})();
