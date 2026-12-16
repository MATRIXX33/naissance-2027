(() => {
  'use strict';

  const FEST_START_ISO = '2027-02-05T08:30:00+05:30';

  const state = {
    events: [],
    settings: {},
    pricing: {
      contingent_early_bird_fee: 5000,
      contingent_regular_fee: 5500,
      is_early_bird: true,
      current_package_fee: 5000,
      total_events_required: 12,
    },
    selectedEvent: null,
    activeFilter: 'all',
    searchQuery: '',
    currentWizardStep: 1,
    contingentStep: 1,
    contingentCart: new Map(), // event_id -> team_count
    contingentTeamDrafts: {}, // `${eventId}:${teamIndex}` -> { team_name, member_count, leader_index, members: [] }
    currentDraft: null,
    lastSubmittedContact: '',
    screenshotDataUrl: '',
    memberDrafts: [],
    dialogEventId: null,
    lastModalOpener: null,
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
  const eventBannerPath = (eventId) => `assets/events/${encodeURIComponent(eventId)}.webp`;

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
     2. Continuous Ambient Ember Canvas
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

    canvas.closest('.hero, .theme-phoenix-card')?.addEventListener(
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
     3. GSAP Classic Motion & Smooth Campus Slider
     ------------------------------------------------------------------------- */
  const initGsapAnimations = () => {
    if (!window.gsap) return;
    const gsap = window.gsap;
    if (window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();

    mm.add('(prefers-reduced-motion: no-preference)', () => {
      if (document.querySelector('.hero-wordmark')) {
        const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration: 0.8 } });
        tl.from('.eyebrow-pill', { opacity: 0, y: 14 })
          .from('.hero-year-line', { opacity: 0, y: 16 }, '-=0.55')
          .from('.hero-wordmark', { opacity: 0, y: 24, scale: 0.97 }, '-=0.58')
          .from('.hero-theme-line', { opacity: 0, y: 14 }, '-=0.55')
          .from('.hero-lead', { opacity: 0, y: 14 }, '-=0.55')
          .from('.hero-metrics-bento .metric-tile', { opacity: 0, y: 12, stagger: 0.06, duration: 0.45 }, '-=0.5')
          .from('.hero-actions .btn', { opacity: 0, y: 12, stagger: 0.07, duration: 0.4 }, '-=0.4')
          .from('.hero-telemetry-card', { opacity: 0, y: 22, scale: 0.97, duration: 0.65 }, '-=0.65');
      }

      const counterEl = el('prize-counter');
      if (counterEl) {
        const obj = { val: 0 };
        gsap.to(obj, {
          val: Number(counterEl.dataset.target) || 344000,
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
        if (document.querySelector('.parallax-bg')) {
          gsap.to('.parallax-bg', {
            yPercent: 10,
            ease: 'none',
            scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.5 },
          });
        }
        gsap.utils.toArray('.js-reveal').forEach((sec) => {
          gsap.from(sec, {
            opacity: 0,
            y: 16,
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
    slider.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches?.[0]?.clientX || 0;
      stopAuto();
    }, { passive: true });
    slider.addEventListener('touchend', (e) => {
      const dx = (e.changedTouches?.[0]?.clientX || 0) - touchStartX;
      if (Math.abs(dx) > 40) goTo(dx < 0 ? current + 1 : current - 1);
      startAuto();
    }, { passive: true });

    goTo(0);
    startAuto();
  };

  /* -------------------------------------------------------------------------
     4. Countdown & Accessible Validation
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
      const ids = (node.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errorId);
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
     5. Event Brief Modal & Whole-Card Static 2D Art Grid (Zero Availability)
     ------------------------------------------------------------------------- */
  const initEventDialog = () => {
    const setupBackdropClose = (dlg, onCloseExtra) => {
      if (!dlg) return;
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        const isOutside = (e) => {
          const r = dlg.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let downOutside = false;
        dlg.addEventListener('pointerdown', (e) => (downOutside = isOutside(e)));
        dlg.addEventListener('pointerup', (e) => {
          if (downOutside && isOutside(e)) dlg.close();
        });
      }
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
        onCloseExtra?.();
      });
    };

    const dialog = el('event-dialog');
    setupBackdropClose(dialog, () => {
      if (state.lastModalOpener?.focus) {
        state.lastModalOpener.focus();
        state.lastModalOpener = null;
      }
    });

    const condDialog = el('contingent-conditions-dialog');
    setupBackdropClose(condDialog);
    el('cont-conditions-btn')?.addEventListener('click', () => condDialog?.showModal());

    el('dlg-register-btn')?.addEventListener('click', () => {
      const id = state.dialogEventId;
      dialog?.close();
      if (id) window.location.href = `/register?event=${encodeURIComponent(id)}#register`;
    });
  };

  const openEventDialog = (eventId) => {
    const ev = state.events.find((x) => x.id === eventId);
    const dialog = el('event-dialog');
    if (!ev || !dialog) return;

    state.lastModalOpener = document.activeElement;
    state.dialogEventId = ev.id;
    const isMgmt = ev.category === 'management';
    el('dlg-banner-img').src = eventBannerPath(ev.id);
    el('dlg-banner-img').alt = `${ev.name} — ${ev.subtitle}`;
    el('dlg-badge').textContent = isMgmt ? 'Academic · PG Only' : 'Non-Academic · UG & PG · 5 Feb 2027';
    el('dlg-title').textContent = `${ev.name} — ${ev.subtitle}`;
    el('dlg-tagline').textContent = ev.tagline;
    el('dlg-description').textContent = ev.description;
    el('dlg-team-size').textContent =
      ev.min_members === ev.max_members
        ? ev.min_members === 1
          ? 'Solo (1 Participant)'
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
    if (!ev.is_open) {
      regBtn.disabled = true;
      regBtn.textContent = 'Registration Closed';
    } else {
      regBtn.disabled = false;
      regBtn.textContent = `Register in ${ev.name} →`;
    }

    dialog.showModal();
    dialog.querySelector('.dialog-close')?.focus();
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
        const teamLabel =
          ev.min_members === ev.max_members
            ? ev.min_members === 1
              ? 'Solo (1)'
              : `${ev.min_members} Members`
            : `${ev.min_members}–${ev.max_members} Members`;
        const closed = !ev.is_open;

        return `
        <article class="event-card" data-event-id="${escapeHtml(ev.id)}">
          <div class="card-art-strip">
            <img src="${eventBannerPath(ev.id)}" alt="" width="600" height="600" loading="lazy" class="card-art-img">
            <span class="event-flame-fx" aria-hidden="true"></span>
            <div class="card-art-scrim"></div>
            <span class="badge ${isMgmt ? 'badge--mgmt' : 'badge--extra'}">
              ${isMgmt ? 'PG · Academic' : 'UG & PG · Non-Academic'}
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
            <div class="event-meta-row"><span>Schedule</span><strong>${escapeHtml(ev.day_label)}</strong></div>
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

    if (window.matchMedia?.('(hover: hover)').matches) {
      grid.querySelectorAll('.event-card').forEach((card) => {
        card.addEventListener('pointermove', (e) => {
          const r = card.getBoundingClientRect();
          card.style.setProperty('--spot-x', `${e.clientX - r.left}px`);
          card.style.setProperty('--spot-y', `${e.clientY - r.top}px`);
        });
      });
    }

    grid.querySelectorAll('.event-card').forEach((card) =>
      card.addEventListener('click', (e) => {
        if (e.target.closest('.js-pick-event')) return;
        openEventDialog(card.dataset.eventId);
      }),
    );

    grid.querySelectorAll('.js-view-event').forEach((btn) =>
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openEventDialog(btn.dataset.eventId);
      }),
    );

    grid.querySelectorAll('.js-pick-event').forEach((btn) =>
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.location.href = `/register?event=${encodeURIComponent(btn.dataset.eventId)}#register`;
      }),
    );
  };

  /* -------------------------------------------------------------------------
     6. Registration Page (PG · UG · CONTINGENT with Free Steps & Per-Team Roster)
     ------------------------------------------------------------------------- */
  const getRegistrationMode = () => document.querySelector('input[name="degree_level"]:checked')?.value || 'PG';

  const renderEventSelectDropdown = () => {
    const input = el('reg-event');
    if (!input) return false;
    const deg = getRegistrationMode();
    const isPG = deg === 'PG';
    const currentVal = input.value;

    const permitted = state.events.filter((ev) => isPG || ev.eligibility !== 'PG');

    if (el('hint-event')) {
      el('hint-event').textContent = isPG
        ? 'Tap an event card below (8 Academic + 4 Non-Academic). Use Contingent above to bundle all 8 Academic events.'
        : 'UG teams can choose from the Non-Academic events on 5th Feb 2027 below (Elevate, Resonance, Parallax, Mind Spark).';
    }

    const stillAllowed = currentVal && permitted.some((ev) => ev.id === currentVal);
    if (stillAllowed) {
      input.value = currentVal;
      return false;
    }
    input.value = '';
    return Boolean(currentVal);
  };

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
      el('sum-fee-label').textContent = 'Package Total';
      syncRegPocBar();
      setContingentStep(state.contingentStep);
      renderContingentEventsList();
      if (state.contingentStep === 2) renderContingentTeamRosters();
      updateContingentSummary();
    } else {
      el('sum-specs-team').hidden = false;
      el('live-roster-heading').textContent = 'Live Squad Roster';
      el('sum-fee-label').textContent = 'Fixed Event Fee';
      if (el('sum-strike-fee')) el('sum-strike-fee').hidden = true;
      if (el('sum-savings-note')) el('sum-savings-note').hidden = true;
      const clearedSelection = renderEventSelectDropdown();
      setWizardStep(state.currentWizardStep);
      if (clearedSelection) {
        handleEventSelectionChange();
      } else {
        renderQuickArenaPicker();
        syncEligibilityBanner();
        updateSummaryPanel();
        if (state.selectedEvent) {
          renderMemberRows(Number.parseInt(el('reg-member-count')?.value || '1', 10) || state.selectedEvent.min_members);
        }
      }
    }
  };

  /* --- Contingent Mode: PG-Only Multi-Event Cart + Package Discount & Per-Team Rosters --- */
  const captureContingentTeamDrafts = () => {
    document.querySelectorAll('.contingent-team-card').forEach((card) => {
      const key = card.dataset.teamKey;
      if (!key) return;
      const tName = card.querySelector('.js-ct-name')?.value || '';
      const mCount = Number.parseInt(card.querySelector('.js-ct-count')?.value || '1', 10) || 1;
      const leaderIdx = Number.parseInt(card.querySelector('.js-ct-leader:checked')?.value || '0', 10) || 0;
      const members = [...card.querySelectorAll('.js-ct-member-row')].map((row) => ({
        name: row.querySelector('.js-ct-m-name')?.value || '',
        phone: row.querySelector('.js-ct-m-phone')?.value || '',
        college_year: row.querySelector('.js-ct-m-year')?.value || '',
      }));
      state.contingentTeamDrafts[key] = { team_name: tName, member_count: mCount, leader_index: leaderIdx, members };
    });
  };

  const renderContingentTeamRosters = () => {
    captureContingentTeamDrafts();
    const container = el('contingent-teams-container');
    if (!container) return;

    if (state.contingentCart.size === 0) {
      container.innerHTML = `<div class="inline-alert inline-alert--warn">No events picked yet. Click Step 01 above to pick your contingent arenas.</div>`;
      return;
    }

    const yearOpts = ['1st Year PG / MBA / PGDM', '2nd Year PG / MBA / PGDM'];
    const collegeLabel = el('cont-college')?.value?.trim() || 'Contingent';

    let html = '';
    for (const [evId, teamCount] of state.contingentCart) {
      const ev = state.events.find((x) => x.id === evId);
      if (!ev) continue;

      for (let t = 0; t < teamCount; t++) {
        const key = `${evId}:${t}`;
        const draft = state.contingentTeamDrafts[key] || {};
        const count = Math.max(ev.min_members, Math.min(ev.max_members, draft.member_count || ev.min_members));
        const leaderIdx = (draft.leader_index || 0) < count ? draft.leader_index || 0 : 0;
        const defaultTeamName = `${collegeLabel} - ${ev.name}${teamCount > 1 ? ` #${t + 1}` : ''}`;
        const tNameVal = draft.team_name || defaultTeamName;

        let sizeOpts = '';
        for (let n = ev.min_members; n <= ev.max_members; n++) {
          sizeOpts += `<option value="${n}" ${n === count ? 'selected' : ''}>${n} ${n === 1 ? 'Participant' : 'Participants'}</option>`;
        }

        let memberRowsHtml = '';
        for (let m = 0; m < count; m++) {
          const mSaved = draft.members?.[m] || {};
          const yVal = mSaved.college_year || yearOpts[0];
          const radioName = `ct_leader_${evId}_${t}`;
          memberRowsHtml += `
          <div class="member-row js-ct-member-row">
            <span class="member-badge">#${m + 1}</span>
            <div class="field" style="margin-block-end:0;">
              <label for="ct-mn-${key}-${m}">Full Name <span class="req">*</span></label>
              <input type="text" id="ct-mn-${key}-${m}" class="js-ct-m-name" required minlength="2" maxlength="100" value="${escapeHtml(mSaved.name || '')}">
            </div>
            <div class="field" style="margin-block-end:0;">
              <label for="ct-mp-${key}-${m}">Phone No. <span class="req">*</span></label>
              <input type="tel" id="ct-mp-${key}-${m}" class="js-ct-m-phone" inputmode="tel" required pattern="[\\+\\d\\s\\-\\(\\)]{10,18}" placeholder="10-digit mobile" value="${escapeHtml(mSaved.phone || '')}">
            </div>
            <div class="field" style="margin-block-end:0;">
              <label for="ct-my-${key}-${m}">College Year <span class="req">*</span></label>
              <select id="ct-my-${key}-${m}" class="js-ct-m-year" required>
                ${yearOpts.map((y) => `<option value="${escapeHtml(y)}" ${yVal === y ? 'selected' : ''}>${escapeHtml(y)}</option>`).join('')}
              </select>
            </div>
            <label class="leader-pill" for="ct-ld-${key}-${m}">
              <input type="radio" id="ct-ld-${key}-${m}" name="${escapeHtml(radioName)}" class="js-ct-leader" value="${m}" ${m === leaderIdx ? 'checked' : ''}>
              <span>Team Leader</span>
            </label>
          </div>`;
        }

        html += `
        <article class="contingent-team-card" data-team-key="${escapeHtml(key)}" data-ev-id="${escapeHtml(ev.id)}" data-team-idx="${t}">
          <div class="contingent-team-head">
            <h4>${escapeHtml(ev.name)} (${escapeHtml(ev.subtitle)})${teamCount > 1 ? ` — Team #${t + 1}` : ''}</h4>
            <div style="min-inline-size:170px;">
              <select class="js-ct-count" aria-label="Member count for ${escapeHtml(ev.name)} team ${t + 1}" ${ev.min_members === ev.max_members ? 'disabled' : ''}>
                ${sizeOpts}
              </select>
            </div>
          </div>
          <div class="field" style="margin-block-end:0.35rem;">
            <label for="ct-tname-${key}">Team Name <span class="req">*</span></label>
            <input type="text" id="ct-tname-${key}" class="js-ct-name" required minlength="2" maxlength="80" value="${escapeHtml(tNameVal)}">
          </div>
          <div class="members-container">${memberRowsHtml}</div>
        </article>`;
      }
    }

    container.innerHTML = html;
    container.querySelectorAll('.js-ct-count').forEach((sel) => {
      sel.addEventListener('change', () => {
        renderContingentTeamRosters();
      });
    });
  };

  const setContingentStep = (step) => {
    state.contingentStep = step;
    if (!el('contingent-form')) return;

    el('contingent-form').hidden = step >= 3;
    el('payment-proof-form').hidden = step !== 3;
    el('stage3-confirmation').hidden = step !== 4;

    if (step <= 2) {
      el('cont-step-1').hidden = step !== 1;
      el('cont-step-2').hidden = step !== 2;
      if (step === 2) renderContingentTeamRosters();
    }

    [1, 2, 3].forEach((n) => {
      const li = el(`cstep-ind-${n}`);
      if (!li) return;
      li.classList.remove('is-active', 'is-done');
      if (n < Math.min(3, step)) li.classList.add('is-done');
      else if (n === Math.min(3, step)) li.classList.add('is-active');
    });
  };

  const syncContingentRowUI = (evId) => {
    const container = el('contingent-events-list');
    if (!container) return;
    const row = container.querySelector(`.contingent-event-row[data-ev-id="${evId}"]`);
    const ev = state.events.find((x) => x.id === evId);
    if (!row || !ev) return;

    const count = state.contingentCart.get(evId) || 0;
    const checked = count > 0;
    row.classList.toggle('is-picked', checked);
    const chk = row.querySelector('.js-cont-chk');
    if (chk) chk.checked = checked;
    const dec = row.querySelector('.js-cont-dec');
    if (dec) dec.disabled = !checked;
    const labelSpan = row.querySelector('.js-cont-count-label');
    if (labelSpan) labelSpan.textContent = checked ? `${count} ${count === 1 ? 'team' : 'teams'}` : formatInr(ev.team_fee);
  };

  const getAcademicEvents = () => state.events.filter((ev) => ev.category === 'management' && ev.eligibility === 'PG');

  const renderContingentEventsList = () => {
    const container = el('contingent-events-list');
    if (!container) return;

    const academicEvents = getAcademicEvents();
    if (container.dataset.rendered === 'true') {
      academicEvents.forEach((ev) => syncContingentRowUI(ev.id));
      return;
    }

    container.innerHTML = academicEvents
      .map((ev) => {
        const closed = !ev.is_open;
        const count = state.contingentCart.get(ev.id) || 0;
        const checked = count > 0;
        const sizeLabel =
          ev.min_members === ev.max_members
            ? ev.min_members === 1
              ? 'Solo'
              : `${ev.min_members} members/team`
            : `${ev.min_members}–${ev.max_members} members/team`;

        return `
        <div class="contingent-event-row ${checked ? 'is-picked' : ''}" data-ev-id="${escapeHtml(ev.id)}">
          <label class="contingent-event-check">
            <input type="checkbox" class="js-cont-chk" data-ev-id="${escapeHtml(ev.id)}" ${checked ? 'checked' : ''} ${closed ? 'disabled' : ''}>
            <span>
              <strong>${escapeHtml(ev.name)} · ${escapeHtml(ev.subtitle)}</strong>
              <span class="contingent-event-meta">
                Academic · PG Only · ${sizeLabel} · ${formatInr(ev.team_fee)} / team
              </span>
            </span>
          </label>
          <div class="stepper-ctrl">
            <button type="button" class="js-cont-dec" data-ev-id="${escapeHtml(ev.id)}" aria-label="Decrease teams" ${!checked ? 'disabled' : ''}>−</button>
            <span class="js-cont-count-label">${checked ? `${count} ${count === 1 ? 'team' : 'teams'}` : formatInr(ev.team_fee)}</span>
            <button type="button" class="js-cont-inc" data-ev-id="${escapeHtml(ev.id)}" aria-label="Increase teams" ${closed ? 'disabled' : ''}>+</button>
          </div>
        </div>`;
      })
      .join('');

    container.dataset.rendered = 'true';

    container.addEventListener('change', (e) => {
      const chk = e.target.closest('.js-cont-chk');
      if (!chk) return;
      const id = chk.dataset.evId;
      if (chk.checked) state.contingentCart.set(id, state.contingentCart.get(id) || 1);
      else state.contingentCart.delete(id);
      syncContingentRowUI(id);
      if (state.contingentStep === 2) renderContingentTeamRosters();
      updateContingentSummary();
    });

    container.addEventListener('click', (e) => {
      const dec = e.target.closest('.js-cont-dec');
      if (dec) {
        const id = dec.dataset.evId;
        const cur = state.contingentCart.get(id) || 0;
        if (cur <= 1) state.contingentCart.delete(id);
        else state.contingentCart.set(id, cur - 1);
        syncContingentRowUI(id);
        if (state.contingentStep === 2) renderContingentTeamRosters();
        updateContingentSummary();
        return;
      }
      const inc = e.target.closest('.js-cont-inc');
      if (inc) {
        const id = inc.dataset.evId;
        const cur = state.contingentCart.get(id) || 0;
        if (cur < 20) state.contingentCart.set(id, cur + 1);
        syncContingentRowUI(id);
        if (state.contingentStep === 2) renderContingentTeamRosters();
        updateContingentSummary();
      }
    });
  };

  const syncRegPocBar = () => {
    const barEl = el('reg-poc-bar');
    const labelEl = el('reg-poc-label');
    const listEl = el('reg-poc-list');
    if (!barEl || !labelEl || !listEl) return;

    const mode = getRegistrationMode();
    const ev = mode === 'CONTINGENT' ? null : state.selectedEvent;

    if (!ev || !Array.isArray(ev.coordinators) || ev.coordinators.length === 0) {
      barEl.hidden = true;
      listEl.innerHTML = '';
      return;
    }

    barEl.hidden = false;
    labelEl.textContent = `Event Coordinators · ${ev.name}`;
    listEl.innerHTML = ev.coordinators
      .map(
        (c) =>
          `<a href="tel:${escapeHtml(c.phone.replace(/\s+/g, ''))}" class="poc-chip poc-chip--event"><strong>${escapeHtml(c.name)}</strong> <span>${escapeHtml(c.phone)}</span></a>`,
      )
      .join('');
  };

  const updateContingentSummary = () => {
    let individualTotal = 0;
    let teams = 0;
    const lines = [];
    const academicEvents = getAcademicEvents();
    const totalEvents = academicEvents.length || 8;

    for (const [evId, count] of state.contingentCart) {
      const ev = academicEvents.find((x) => x.id === evId);
      if (!ev) {
        state.contingentCart.delete(evId);
        continue;
      }
      const sub = ev.team_fee * count;
      individualTotal += sub;
      teams += count;
      lines.push({ name: ev.name, count, sub });
    }

    const missingEvents = academicEvents.filter((ev) => ev.is_open && !state.contingentCart.has(ev.id));
    const missingSum = missingEvents.reduce((acc, ev) => acc + ev.team_fee, 0);
    const projectedAllTotal = individualTotal + missingSum;

    const packageFee = state.pricing?.current_package_fee || 5000;
    const isEarly = state.pricing?.is_early_bird !== false;
    const isAll8 = academicEvents.length > 0 && lines.length >= academicEvents.length;
    const payable = isAll8 ? packageFee : individualTotal;
    const savings = Math.max(0, projectedAllTotal - packageFee);

    if (el('cont-count-label')) {
      el('cont-count-label').textContent = `${lines.length} of ${totalEvents} Academic events · ${teams} team${teams === 1 ? '' : 's'}`;
    }

    const banner = el('contingent-package-banner');
    const contStrike = el('cont-strike-total');
    const sumStrike = el('sum-strike-fee');
    const sumSavings = el('sum-savings-note');

    if (lines.length === 0) {
      if (banner) banner.hidden = true;
      if (contStrike) contStrike.hidden = true;
      if (sumStrike) sumStrike.hidden = true;
      if (sumSavings) sumSavings.hidden = true;
      if (el('cont-summary-label')) el('cont-summary-label').textContent = 'Payable Total';
    } else if (isAll8) {
      if (contStrike) {
        contStrike.textContent = formatInr(individualTotal);
        contStrike.hidden = false;
      }
      if (sumStrike) {
        sumStrike.textContent = formatInr(individualTotal);
        sumStrike.hidden = false;
      }
      if (sumSavings) {
        sumSavings.textContent = `All 8 Academic Unlocked · Save ${formatInr(Math.max(0, individualTotal - packageFee))}`;
        sumSavings.hidden = false;
      }
      if (el('cont-summary-label')) {
        el('cont-summary-label').textContent = isEarly ? 'Early Bird Contingent Fee (Till Jan 15)' : 'Regular Contingent Fee';
      }
      if (banner) {
        banner.hidden = false;
        banner.innerHTML = `
          <h4>All 8 Academic Events Selected — PG Contingent Package Applied!</h4>
          <p style="margin:0;font-size:0.9rem;color:var(--ink-700);">
            Individual Sum: <s>${formatInr(individualTotal)}</s> → Discounted Package Fee: <strong>${formatInr(packageFee)}</strong>.
            Your college saves <strong>${formatInr(Math.max(0, individualTotal - packageFee))}</strong>!
          </p>`;
      }
    } else {
      if (contStrike) contStrike.hidden = true;
      if (sumStrike) sumStrike.hidden = true;
      if (sumSavings) sumSavings.hidden = true;
      if (el('cont-summary-label')) el('cont-summary-label').textContent = `Selected ${lines.length} Event${lines.length === 1 ? '' : 's'} Payable`;
      if (banner) {
        banner.hidden = false;
        const remainCnt = missingEvents.length;
        const compareMsg =
          individualTotal >= packageFee
            ? `Pay <strong>${formatInr(individualTotal - packageFee)} LESS</strong> right now! Add the remaining <strong>${remainCnt}</strong> Academic event${remainCnt === 1 ? '' : 's'} (worth ${formatInr(missingSum)}) to unlock the full 8-event package for <s>${formatInr(projectedAllTotal)}</s> <strong>${formatInr(packageFee)}</strong> and save <strong>${formatInr(savings)}</strong>!`
            : `Add the remaining <strong>${remainCnt}</strong> Academic event${remainCnt === 1 ? '' : 's'} (worth ${formatInr(missingSum)}) for just <strong>${formatInr(packageFee - individualTotal)}</strong> more to get all 8 Academic events for <s>${formatInr(projectedAllTotal)}</s> <strong>${formatInr(packageFee)}</strong> and save <strong>${formatInr(savings)}</strong>!`;
        banner.innerHTML = `
          <h4>Selected ${lines.length} of ${totalEvents} Academic Events · Total: ${formatInr(individualTotal)}</h4>
          <p style="margin:0 0 0.65rem 0;font-size:0.88rem;color:var(--ink-700);">
            ${compareMsg}<br>
            <small class="hint">Regular Contingent: ₹5,500 · Early Bird: <strong>₹5,000</strong> (valid till Jan 15th only).</small>
          </p>
          <button type="button" id="cont-select-all-btn" class="btn btn-fire" style="min-block-size:40px;font-size:0.84rem;">
            Add Remaining ${remainCnt} Academic Events &amp; Unlock ${formatInr(packageFee)} →
          </button>`;
        el('cont-select-all-btn')?.addEventListener('click', () => {
          for (const ev of missingEvents) state.contingentCart.set(ev.id, 1);
          renderContingentEventsList();
          if (state.contingentStep === 2) renderContingentTeamRosters();
          updateContingentSummary();
        });
      }
    }

    if (el('cont-total-display')) el('cont-total-display').textContent = formatInr(payable);

    el('sum-category-badge').className = 'badge badge--fee';
    el('sum-category-badge').textContent = 'PG CONTINGENT (8 ACADEMIC)';
    el('sum-event-title').textContent = lines.length ? `${lines.length}/${totalEvents} Academic · ${teams} Teams` : 'Pick Academic Events';
    el('sum-event-tagline').textContent = 'PG-exclusive 8 Academic events college package.';
    el('live-team-name').textContent = el('cont-team-name')?.value?.trim() || el('cont-college')?.value?.trim() || 'Your PG Contingent';
    el('live-degree').textContent = 'PG CONTINGENT';
    el('sum-final-fee').textContent = formatInr(payable);
    if (el('mob-pill-mode')) el('mob-pill-mode').textContent = 'PG CONTINGENT';
    if (el('mob-pill-title')) el('mob-pill-title').textContent = lines.length ? `${lines.length}/${totalEvents} Academic · ${teams} Teams` : 'Pick Academic Events';
    if (el('mob-pill-fee')) el('mob-pill-fee').textContent = formatInr(payable);

    const list = el('live-roster-list');
    if (list) {
      list.innerHTML = lines.length
        ? lines.map((l) => `<li><span><strong>${escapeHtml(l.name)}</strong> × ${l.count}</span><strong>${formatInr(l.sub)}</strong></li>`).join('')
        : `<li class="hint">Pick one or more Academic events on Step 01 to calculate your total.</li>`;
    }
    el('sum-coordinators-box').hidden = true;
    syncRegPocBar();
  };

  /* --- PG / UG Team Mode Helpers --- */
  const renderQuickArenaPicker = () => {
    const container = el('quick-arena-picker');
    if (!container) return;
    const deg = getRegistrationMode();
    const isPG = deg === 'PG';
    const visibleEvents = state.events.filter((ev) => isPG || ev.eligibility !== 'PG');
    const selectedId = state.selectedEvent?.id || el('reg-event')?.value || '';

    if (container.dataset.mode === deg && container.dataset.count === String(visibleEvents.length)) {
      container.querySelectorAll('.arena-chip-btn').forEach((btn) => {
        const isSel = btn.dataset.eventId === selectedId;
        btn.classList.toggle('is-selected', isSel);
        btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      });
      return;
    }

    const renderGroup = (title, list) => {
      if (!list.length) return '';
      return `
        <div class="arena-group-heading">${escapeHtml(title)}</div>
        ${list
          .map((ev) => {
            const selected = selectedId === ev.id;
            const closed = !ev.is_open;
            const sizeShort =
              ev.min_members === ev.max_members
                ? ev.min_members === 1
                  ? 'Solo'
                  : `${ev.min_members} members`
                : `${ev.min_members}–${ev.max_members} members`;
            return `
            <button type="button" class="arena-chip-btn ${selected ? 'is-selected' : ''}" data-event-id="${escapeHtml(ev.id)}" aria-pressed="${selected ? 'true' : 'false'}" ${
              closed ? 'disabled' : ''
            }>
              <span class="arena-chip-top">
                <strong>${escapeHtml(ev.name)}</strong>
                <span class="arena-chip-dot" aria-hidden="true"></span>
              </span>
              <span class="arena-chip-sub">${escapeHtml(ev.subtitle)}</span>
              <span class="arena-chip-meta">${escapeHtml(sizeShort)} · <b>${formatInr(ev.team_fee)}</b></span>
            </button>`;
          })
          .join('')}`;
    };

    const mgmt = visibleEvents.filter((ev) => ev.category === 'management');
    const extra = visibleEvents.filter((ev) => ev.category === 'extracurricular');

    container.innerHTML = isPG
      ? renderGroup('Academic Events · 5–6 Feb 2027 (PG Only)', mgmt) +
        renderGroup('Non-Academic Events · 5 Feb 2027 (UG & PG)', extra)
      : renderGroup('Non-Academic Events · 5 Feb 2027 (UG Eligible)', extra);

    container.dataset.mode = deg;
    container.dataset.count = String(visibleEvents.length);

    if (container.dataset.bound !== 'true') {
      container.dataset.bound = 'true';
      container.addEventListener('click', (e) => {
        const btn = e.target.closest('.arena-chip-btn');
        if (!btn || btn.disabled) return;
        el('reg-event').value = btn.dataset.eventId;
        handleEventSelectionChange();
      });
    }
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
      list.innerHTML = `<li class="hint">Add your squad in Step 03 to preview members &amp; Team Leader.</li>`;
      return;
    }
    const isElevate = state.selectedEvent?.id === 'elevate';
    list.innerHTML = rows
      .map((row, idx) => {
        const fallbackRole = isElevate ? (idx === 0 ? 'Team Leader' : 'Deputy Leader') : `Member #${idx + 1}`;
        const name = row.querySelector('.js-member-name')?.value?.trim() || fallbackRole;
        const year = row.querySelector('.js-member-year')?.value || '';
        const isLeader = isElevate ? idx === 0 : idx === leaderIdx;
        const roleBadge = isLeader
          ? ' <span class="badge badge--extra" style="font-size:0.66rem;padding:0.12rem 0.45rem;">Leader</span>'
          : isElevate && idx === 1
            ? ' <span class="badge badge--fee" style="font-size:0.66rem;padding:0.12rem 0.45rem;">Deputy</span>'
            : '';
        return `<li><span>${idx + 1}. <strong>${escapeHtml(name)}</strong>${roleBadge}</span><span class="hint">${escapeHtml(year.split('/')[0].trim())}</span></li>`;
      })
      .join('');
  };

  const updateSummaryPanel = () => {
    if (getRegistrationMode() === 'CONTINGENT') return;
    const ev = state.selectedEvent;
    const deg = getRegistrationMode();
    el('live-degree').textContent = deg;
    if (!ev) {
      el('dossier-banner-img').src = 'assets/arena-management.jpg';
      el('sum-category-badge').textContent = 'Select an Arena';
      el('sum-event-title').textContent = 'No Arena Selected';
      el('sum-event-tagline').textContent = 'Choose an arena on Step 01.';
      el('sum-eligibility').textContent = '—';
      el('sum-day').textContent = '—';
      el('sum-team-size').textContent = '—';
      el('sum-prizes').textContent = '—';
      el('sum-final-fee').textContent = '₹0';
      if (el('mob-pill-mode')) el('mob-pill-mode').textContent = `${deg} TEAM`;
      if (el('mob-pill-title')) el('mob-pill-title').textContent = 'Choose an Arena';
      if (el('mob-pill-fee')) el('mob-pill-fee').textContent = '₹0';
      if (el('mobile-arena-info')) {
        el('mobile-arena-info').innerHTML = '';
        el('mobile-arena-info').hidden = true;
      }
      el('sum-coordinators-box').hidden = true;
      syncRegPocBar();
      syncLiveDossierRoster();
      return;
    }

    const isMgmt = ev.category === 'management';
    const sizeText =
      ev.min_members === ev.max_members
        ? ev.min_members === 1
          ? 'Solo (1 Participant)'
          : `${ev.min_members} Members`
        : `${ev.min_members}–${ev.max_members} Members`;
    el('dossier-banner-img').src = eventBannerPath(ev.id);
    el('sum-category-badge').className = `badge ${isMgmt ? 'badge--mgmt' : 'badge--extra'}`;
    el('sum-category-badge').textContent = isMgmt ? 'PG · Academic Event' : 'UG & PG · Non-Academic';
    el('sum-event-title').textContent = `${ev.name} (${ev.subtitle})`;
    el('sum-event-tagline').textContent = ev.tagline;
    el('sum-eligibility').textContent = ev.eligibility === 'PG' ? 'PG Exclusively' : 'UG & PG Open';
    el('sum-day').textContent = ev.day_label;
    el('sum-team-size').textContent = sizeText;
    el('sum-prizes').textContent = ev.prize_summary;
    el('sum-final-fee').textContent = formatInr(ev.team_fee);
    if (el('mob-pill-mode')) el('mob-pill-mode').textContent = isMgmt ? 'PG · ACADEMIC' : `${deg} · NON-ACADEMIC`;
    if (el('mob-pill-title')) el('mob-pill-title').textContent = `${ev.name} (${ev.subtitle})`;
    if (el('mob-pill-fee')) el('mob-pill-fee').textContent = formatInr(ev.team_fee);
    if (el('mobile-arena-info')) {
      el('mobile-arena-info').innerHTML = `<strong>${escapeHtml(sizeText)}</strong> · ${escapeHtml(ev.day_label)} · ${escapeHtml(ev.prize_summary)}`;
      el('mobile-arena-info').hidden = false;
    }

    el('sum-coordinators-list').innerHTML = ev.coordinators
      .map(
        (c) =>
          `<li><strong>${escapeHtml(c.name)}</strong> · <a href="tel:${escapeHtml(c.phone.replace(/\s+/g, ''))}">${escapeHtml(c.phone)}</a></li>`,
      )
      .join('');
    el('sum-coordinators-box').hidden = false;
    syncRegPocBar();
    syncLiveDossierRoster();
  };

  const captureMemberDrafts = () => {
    const rows = document.querySelectorAll('#members-container .member-row');
    const captured = [];
    rows.forEach((row) => {
      captured.push({
        name: row.querySelector('.js-member-name')?.value || '',
        phone: row.querySelector('.js-member-phone')?.value || '',
        college_year: row.querySelector('.js-member-year')?.value || '',
      });
    });
    if (captured.length > 0) state.memberDrafts = captured;
  };

  const renderMemberRows = (count) => {
    captureMemberDrafts();
    const container = el('members-container');
    if (!container) return;

    const isElevate = state.selectedEvent?.id === 'elevate';
    const rowCount = isElevate ? 2 : count;
    const currentLeader = isElevate
      ? 0
      : Number.parseInt(document.querySelector('input[name="leader_index"]:checked')?.value || '0', 10) || 0;
    const leaderIdx = currentLeader < rowCount ? currentLeader : 0;
    const deg = getRegistrationMode();
    const syncFirst = el('sync-member-one')?.checked;
    const contactNameVal = el('reg-name')?.value?.trim() || '';
    const contactPhoneVal = el('reg-phone')?.value?.trim() || '';

    const yearOptions =
      deg === 'PG'
        ? ['1st Year PG / MBA / PGDM', '2nd Year PG / MBA / PGDM', '1st Year UG', '2nd Year UG', '3rd Year UG', '4th Year UG']
        : ['1st Year UG', '2nd Year UG', '3rd Year UG', '4th Year UG'];

    let html = '';
    for (let i = 0; i < rowCount; i++) {
      const saved = state.memberDrafts[i] || {};
      const valName = i === 0 && syncFirst && contactNameVal ? contactNameVal : saved.name || '';
      const valPhone = i === 0 && syncFirst && contactPhoneVal ? contactPhoneVal : saved.phone || '';
      const valYear = saved.college_year || yearOptions[0];
      const badgeLabel = isElevate ? (i === 0 ? 'Leader' : 'Deputy') : `#${i + 1}`;
      const nameLabel = isElevate ? (i === 0 ? 'Team Leader Name' : 'Deputy Leader Name') : 'Full Name';
      const phoneLabel = isElevate ? (i === 0 ? 'Leader Phone' : 'Deputy Leader Phone') : 'Phone No.';
      const roleCellHtml = isElevate
        ? i === 0
          ? `<label class="leader-pill" for="leader-radio-0"><input type="radio" id="leader-radio-0" name="leader_index" value="0" checked><span>Team Leader</span></label>`
          : `<span class="leader-pill" style="cursor:default;opacity:0.88;"><span>Deputy Leader</span></span>`
        : `<label class="leader-pill" for="leader-radio-${i}"><input type="radio" id="leader-radio-${i}" name="leader_index" value="${i}" ${i === leaderIdx ? 'checked' : ''}><span>Team Leader</span></label>`;

      html += `
      <div class="member-row" data-index="${i}">
        <span class="member-badge">${escapeHtml(badgeLabel)}</span>
        <div class="field" style="margin-block-end:0;">
          <label for="member-name-${i}">${escapeHtml(nameLabel)} <span class="req" aria-hidden="true">*</span></label>
          <input type="text" id="member-name-${i}" class="js-member-name" required minlength="2" maxlength="100" value="${escapeHtml(valName)}">
        </div>
        <div class="field" style="margin-block-end:0;">
          <label for="member-phone-${i}">${escapeHtml(phoneLabel)} <span class="req" aria-hidden="true">*</span></label>
          <input type="tel" id="member-phone-${i}" class="js-member-phone" inputmode="tel" required pattern="[\\+\\d\\s\\-\\(\\)]{10,18}" placeholder="10-digit mobile" value="${escapeHtml(valPhone)}">
        </div>
        <div class="field" style="margin-block-end:0;">
          <label for="member-year-${i}">College Year <span class="req" aria-hidden="true">*</span></label>
          <select id="member-year-${i}" class="js-member-year" required>
            ${yearOptions
              .map((y) => `<option value="${escapeHtml(y)}" ${valYear === y ? 'selected' : ''}>${escapeHtml(y)}</option>`)
              .join('')}
          </select>
        </div>
        ${roleCellHtml}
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
    const countBox = countSelect?.closest('.member-count-box');
    const ruleHint = el('roster-rule-hint');
    const teamInput = el('reg-team-name');

    if (!ev) {
      if (countBox) countBox.hidden = false;
      countSelect.innerHTML = '<option value="1">1</option>';
      countSelect.disabled = true;
      ruleHint.textContent = 'Select an event in Step 01 to configure squad details.';
      renderMemberRows(1);
    } else if (ev.id === 'elevate') {
      if (countBox) countBox.hidden = true;
      countSelect.innerHTML = '<option value="2">2 (Leader &amp; Deputy Leader)</option>';
      countSelect.disabled = true;
      countSelect.value = '2';
      ruleHint.textContent =
        'ELEVATE teams perform with 4–6 members. Enter only your Team Name plus Team Leader and Deputy Leader contact details below.';
      if (teamInput.dataset.autoSolo === 'true') {
        teamInput.value = '';
        delete teamInput.dataset.autoSolo;
      }
      el('reg-event')?.closest('.field')?.classList.remove('is-invalid');
      el('err-event')?.classList.remove('is-visible');
      renderMemberRows(2);
    } else {
      if (countBox) countBox.hidden = false;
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
      el('reg-event')?.closest('.field')?.classList.remove('is-invalid');
      el('err-event')?.classList.remove('is-visible');
      renderMemberRows(ev.min_members);
    }

    if (ev && el('err-event')) {
      el('err-event').classList.remove('is-visible');
      el('reg-event')?.closest('.field')?.classList.remove('is-invalid');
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
      li.querySelector('button')?.removeAttribute('aria-current');
      if (n < stepNum) li.classList.add('is-done');
      else if (n === activeStepVisual) {
        li.classList.add('is-active');
        li.querySelector('button')?.setAttribute('aria-current', 'step');
      }
    });

    const progress = el('wizard-progress-fill');
    if (progress) progress.style.transform = `scaleX(${Math.min(1, stepNum / 4)})`;
  };

  const findFirstInvalidStepAndFocus = () => {
    for (const s of [1, 2, 3]) {
      const pane = el(`wiz-step-${s}`);
      if (!pane) continue;
      if (s === 1 && !el('reg-event')?.value) {
        setWizardStep(1);
        el('err-event')?.classList.add('is-visible');
        el('reg-event')?.closest('.field')?.classList.add('is-invalid');
        el('quick-arena-picker')?.querySelector('.arena-chip-btn')?.focus();
        return 1;
      }
      const controls = [...pane.querySelectorAll('input, select, textarea')];
      for (const c of controls) {
        if (!c.checkValidity()) {
          setWizardStep(s);
          c.reportValidity?.();
          c.focus();
          return s;
        }
      }
    }
    if (!syncEligibilityBanner()) {
      setWizardStep(1);
      el('deg-pg')?.focus();
      return 1;
    }
    return 0;
  };

  const openPaymentStep = (draftData, isContingent) => {
    state.currentDraft = { ...draftData, isContingent };

    el('pay-ref-id').textContent = draftData.ref_id;
    el('pay-note-ref').textContent = draftData.ref_id;
    el('pay-amount-display').textContent = formatInr(draftData.expected_amount);
    if (el('pay-strike-amt')) {
      if (isContingent && draftData.is_package_discount && draftData.standard_fee > draftData.expected_amount) {
        el('pay-strike-amt').textContent = formatInr(draftData.standard_fee);
        el('pay-strike-amt').hidden = false;
      } else {
        el('pay-strike-amt').hidden = true;
      }
    }
    el('pay-payee-name').textContent = draftData.upi_payee_name || 'SDM Institute of Management Development';
    el('pay-upi-vpa').textContent = draftData.upi_vpa || 'br94862c@fbl';
    el('pay-claimed-amt').value = String(draftData.expected_amount);
    el('upi-deep-link').href = draftData.upi_uri;

    if (el('bank-acct-name')) el('bank-acct-name').textContent = draftData.bank_account_name || 'SDM Institute of Management Development';
    if (el('bank-acct-no')) el('bank-acct-no').textContent = draftData.bank_account_no || '16890100038823';
    if (el('bank-branch-name')) el('bank-branch-name').textContent = draftData.bank_branch || 'The Federal Bank Limited, Jayalakshmipuram, Mysuru';
    if (el('bank-ifsc-code')) el('bank-ifsc-code').textContent = draftData.bank_ifsc || 'FDRL0001689';

    el('pay-amount-label').textContent = isContingent
      ? draftData.is_package_discount
        ? 'PG Contingent Package Fee'
        : 'PG Contingent Total'
      : 'Fixed Event Fee';
    if (el('bulk-note-wrap')) {
      el('bulk-note-wrap').hidden = !isContingent;
    }

    if (draftData.upi_qr_data_url) {
      el('upi-qr-wrapper').hidden = false;
      el('upi-qr-img').src = draftData.upi_qr_data_url;
    } else if (Number(draftData.expected_amount) > 0) {
      el('upi-qr-wrapper').hidden = false;
      fetch(`/api/public/upi-qr?amount=${encodeURIComponent(draftData.expected_amount)}&note=${encodeURIComponent(draftData.ref_id)}`)
        .then((r) => r.json())
        .then((qrRes) => {
          if (qrRes?.ok && qrRes.qrDataUrl) el('upi-qr-img').src = qrRes.qrDataUrl;
        })
        .catch(() => {});
    } else {
      el('upi-qr-wrapper').hidden = true;
    }
    el('stage2-error-summary').hidden = true;

    if (isContingent) setContingentStep(3);
    else setWizardStep(4);
  };

  const initiateTeamRegistration = async () => {
    const errBanner = el('stage1-error-summary');
    errBanner.hidden = true;

    const badStep = findFirstInvalidStepAndFocus();
    if (badStep > 0) {
      if (badStep === 3) {
        errBanner.hidden = false;
        errBanner.textContent = 'Please complete every team member name, 10-digit phone number, and college year.';
      }
      return;
    }

    const memberRows = [...document.querySelectorAll('#members-container .member-row')];
    const members = memberRows.map((row) => ({
      name: row.querySelector('.js-member-name')?.value?.trim() || '',
      phone: row.querySelector('.js-member-phone')?.value?.trim() || '',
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
        setWizardStep(3);
        errBanner.hidden = false;
        errBanner.textContent = data.error || 'Could not initiate registration.';
        errBanner.focus();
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
  };

  const initiateContingentRegistration = async () => {
    const err = el('cont-step2-err');
    err.hidden = true;

    if (state.contingentCart.size === 0) {
      setContingentStep(1);
      el('cont-step1-err').hidden = false;
      el('cont-step1-err').textContent = 'Please select at least one event for your PG contingent.';
      el('cont-step1-err').focus();
      return;
    }

    setContingentStep(2);
    const controls = [...el('cont-step-2').querySelectorAll('input, select, textarea')];
    for (const c of controls) {
      if (!c.checkValidity()) {
        c.reportValidity?.();
        c.focus();
        return;
      }
    }

    captureContingentTeamDrafts();
    const selected_events = [];
    for (const [event_id, team_count] of state.contingentCart) {
      const teams = [];
      for (let t = 0; t < team_count; t++) {
        const draft = state.contingentTeamDrafts[`${event_id}:${t}`];
        if (!draft || !draft.members?.length) {
          err.hidden = false;
          err.textContent = 'Please fill all team names, members, phones, and Team Leaders for every selected arena.';
          err.focus();
          return;
        }
        teams.push({
          team_name: draft.team_name.trim(),
          leader_index: draft.leader_index,
          members: draft.members.map((m) => ({
            name: m.name.trim(),
            phone: m.phone.trim(),
            college_year: m.college_year,
          })),
        });
      }
      selected_events.push({ event_id, team_count, teams });
    }

    const payload = {
      website_trap: el('website-trap')?.value || '',
      college_name: el('cont-college').value.trim(),
      team_name: el('cont-team-name').value.trim(),
      contact_name: el('cont-head-name').value.trim(),
      phone: el('cont-phone').value.trim(),
      email: el('cont-email').value.trim(),
      degree_level: 'PG',
      delegation_notes: el('cont-notes').value.trim(),
      selected_events,
    };

    const btn = el('cont-proceed-pay-btn');
    btn.disabled = true;
    const prev = btn.textContent;
    btn.textContent = 'Generating Package UPI QR...';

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
        err.focus();
        return;
      }
      state.lastSubmittedContact = payload.email;
      if (el('pay-bulk-note')) {
        el('pay-bulk-note').value = payload.delegation_notes || `${payload.team_name || payload.college_name} PG Contingent`;
      }
      openPaymentStep(data, true);
    } catch {
      err.hidden = false;
      err.textContent = 'Network error connecting to registration server.';
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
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

    el('reg-phone').addEventListener('input', () => {
      const val = el('reg-phone').value.trim();
      if (el('sync-member-one').checked && el('member-phone-0')) el('member-phone-0').value = val;
    });

    el('reg-team-name').addEventListener('input', () => {
      delete el('reg-team-name').dataset.autoSolo;
      syncLiveDossierRoster();
    });

    el('sync-member-one').addEventListener('change', (e) => {
      if (e.target.checked) {
        if (el('member-name-0')) el('member-name-0').value = el('reg-name').value.trim();
        if (el('member-phone-0')) el('member-phone-0').value = el('reg-phone').value.trim();
        syncLiveDossierRoster();
      }
    });

    // FREE FRONT & BACK TEAM NAVIGATION (Step tabs + Next/Back buttons)
    document.querySelectorAll('.js-team-step-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = Number(tab.dataset.step || 1);
        if (target <= 3) setWizardStep(target);
        else if (state.currentDraft && !state.currentDraft.isContingent) setWizardStep(4);
        else initiateTeamRegistration();
      });
    });

    el('to-step-2-btn').addEventListener('click', () => setWizardStep(2));
    el('back-to-step-1-btn').addEventListener('click', () => setWizardStep(1));
    el('to-step-3-btn').addEventListener('click', () => setWizardStep(3));
    el('back-to-step-2-btn').addEventListener('click', () => setWizardStep(2));

    el('registration-form').addEventListener('submit', (e) => {
      e.preventDefault();
      initiateTeamRegistration();
    });

    /* --- Contingent Form Handlers (Free Front & Back Navigation) --- */
    document.querySelectorAll('.js-cont-step-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = Number(tab.dataset.cstep || 1);
        if (target <= 2) setContingentStep(target);
        else if (state.currentDraft && state.currentDraft.isContingent) setContingentStep(3);
        else initiateContingentRegistration();
      });
    });

    el('cont-degree-type')?.addEventListener('change', () => {
      renderContingentEventsList();
      renderContingentTeamRosters();
      updateContingentSummary();
    });
    el('cont-team-name')?.addEventListener('input', updateContingentSummary);
    el('cont-college')?.addEventListener('input', updateContingentSummary);

    el('cont-to-step2-btn')?.addEventListener('click', () => setContingentStep(2));
    el('cont-back-step1-btn')?.addEventListener('click', () => setContingentStep(1));

    el('contingent-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      initiateContingentRegistration();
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

    const wireCopy = (btnId, targetId) => {
      el(btnId)?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(el(targetId).textContent);
          el(btnId).textContent = 'Copied!';
          setTimeout(() => (el(btnId).textContent = 'Copy'), 1800);
        } catch {}
      });
    };
    wireCopy('copy-upi-btn', 'pay-upi-vpa');
    wireCopy('copy-acct-btn', 'bank-acct-no');
    wireCopy('copy-ifsc-btn', 'bank-ifsc-code');

    const compressScreenshotFile = (file) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read selected image file.'));
        reader.onload = () => {
          const rawUrl = String(reader.result || '');
          const img = new Image();
          img.onerror = () => {
            if (rawUrl.length <= 1_800_000) resolve(rawUrl);
            else reject(new Error('Screenshot image is too large or unsupported.'));
          };
          img.onload = () => {
            const maxDim = 1200;
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(rawUrl);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const compressed = canvas.toDataURL('image/jpeg', 0.78);
            resolve(compressed.length < rawUrl.length ? compressed : rawUrl);
          };
          img.src = rawUrl;
        };
        reader.readAsDataURL(file);
      });

    el('pay-screenshot').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 10_000_000) {
        el('stage2-error-summary').hidden = false;
        el('stage2-error-summary').textContent = 'Screenshot file must be smaller than 10 MB.';
        e.target.value = '';
        return;
      }
      try {
        const dataUrl = await compressScreenshotFile(file);
        if (dataUrl.length > 1_800_000) {
          el('stage2-error-summary').hidden = false;
          el('stage2-error-summary').textContent = 'Compressed screenshot exceeds 1.8 MB limit. Please crop or pick a smaller image.';
          e.target.value = '';
          return;
        }
        state.screenshotDataUrl = dataUrl;
        el('screenshot-preview-img').src = state.screenshotDataUrl;
        el('screenshot-preview-wrap').hidden = false;
        el('screenshot-dropzone')?.classList.add('has-file');
        if (el('shot-file-name')) el('shot-file-name').textContent = `Attached: ${file.name}`;
        el('err-screenshot')?.classList.remove('is-visible');
        el('stage2-error-summary').hidden = true;
      } catch (err) {
        el('stage2-error-summary').hidden = false;
        el('stage2-error-summary').textContent = err?.message || 'Could not process screenshot.';
        e.target.value = '';
      }
    });

    el('clear-shot-btn').addEventListener('click', () => {
      state.screenshotDataUrl = '';
      el('pay-screenshot').value = '';
      el('screenshot-preview-wrap').hidden = true;
      el('screenshot-dropzone')?.classList.remove('has-file');
      if (el('shot-file-name')) el('shot-file-name').textContent = 'Tap here to attach your UPI payment screenshot';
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

      if (!state.screenshotDataUrl) {
        errBanner.hidden = false;
        errBanner.textContent = 'Please upload your UPI payment screenshot before submitting.';
        el('err-screenshot')?.classList.add('is-visible');
        el('pay-screenshot')?.focus();
        return;
      }

      if (!form.checkValidity()) {
        form.querySelector(':invalid')?.focus();
        errBanner.hidden = false;
        errBanner.textContent = 'Please complete Account Holder Name, Bank Name, and mandatory Payment Screenshot.';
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
            account_holder_name: el('pay-acct-holder').value.trim(),
            bank_name: el('pay-bank-name').value.trim(),
            utr_number: el('pay-utr').value.trim(),
            claimed_amount: Number(el('pay-claimed-amt').value),
            is_bulk_payment: Boolean(state.currentDraft?.isContingent),
            bulk_note: el('pay-bulk-note')?.value?.trim() || '',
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
        el('conf-utr').textContent = data.utr_number ? `UTR: ${data.utr_number}` : 'Payment Screenshot Submitted';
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
      state.currentDraft = null;
      el('screenshot-preview-wrap').hidden = true;
      el('bulk-note-wrap').hidden = true;
      state.contingentCart.clear();
      state.contingentTeamDrafts = {};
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
              m.phone ? ` <small class="hint">(${escapeHtml(m.phone)})</small>` : ''
            }${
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
              ${r.account_holder_name ? `<strong>Bank Sender:</strong> ${escapeHtml(r.account_holder_name)} (${escapeHtml(r.bank_name || '—')})<br>` : ''}
              <strong>UTR Ref:</strong> <code>${escapeHtml(r.utr_number || '—')}</code> ·
              <strong>Amount Transferred:</strong> ${formatInr(r.claimed_amount ?? r.expected_amount)}
            </p>
            ${
              r.admin_note
                ? `<div class="inline-alert ${isRejected ? 'inline-alert--error' : 'inline-alert--ok'}">Organizer Note: ${escapeHtml(r.admin_note)}</div>`
                : ''
            }
            <h4 style="margin:0.85rem 0 0.25rem 0;">Registered Squad (${r.members.length})</h4>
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
    const ugCard = el('deg-ug')?.closest('.radio-card');
    const modeHint = document.querySelector('.mode-intro-hint');

    if (mode === 'CONTINGENT' && el('deg-contingent')) {
      el('deg-contingent').checked = true;
    } else if (mode === 'UG' && el('deg-ug')) {
      el('deg-ug').checked = true;
    } else if (mode === 'PG' && el('deg-pg')) {
      el('deg-pg').checked = true;
    }

    let lockedAcademicOnly = false;
    if (eventId) {
      const ev = state.events.find((x) => x.id === eventId);
      if (ev && !(mode === 'UG' && ev.eligibility === 'PG')) {
        if (ev.eligibility === 'PG') {
          if (el('deg-pg')) el('deg-pg').checked = true;
          lockedAcademicOnly = true;
        }
        renderEventSelectDropdown();
        if (el('reg-event')) el('reg-event').value = ev.id;
        handleEventSelectionChange();
      }
    }

    if (ugCard) ugCard.hidden = lockedAcademicOnly;
    if (modeHint && lockedAcademicOnly) {
      modeHint.innerHTML =
        'This is a Postgraduate Academic event. Choose <strong>PG</strong> to register this team or <strong>Contingent</strong> to bundle all 8 Academic events.';
    }
    syncModeUI();
  };

  const initBrochureViewer = () => {
    const canvas = el('brochure-canvas');
    if (!canvas) return;
    const prevBtn = el('brochure-prev');
    const nextBtn = el('brochure-next');
    const labelEl = el('brochure-page-label');
    const fallbackEl = el('brochure-fallback');
    const statusEl = el('brochure-status-msg');
    let tries = 0;

    const startLoad = () => {
      const pdfjs = window.pdfjsLib;
      if (!pdfjs) {
        tries += 1;
        if (tries < 15) {
          setTimeout(startLoad, 250);
          return;
        }
        if (statusEl) {
          statusEl.textContent = 'Inline viewer unavailable on this network. Open or download the full 25-page PDF below.';
        }
        return;
      }
      pdfjs.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

      let pdfDoc = null;
      let pageNum = 1;
      let rendering = false;

      const renderPage = async (num) => {
        if (!pdfDoc || rendering || num < 1 || num > pdfDoc.numPages) return;
        rendering = true;
        try {
          const page = await pdfDoc.getPage(num);
          pageNum = num;
          const stageWidth = Math.max(280, Math.min(820, (canvas.parentElement?.clientWidth || 760) - 36));
          const unscaled = page.getViewport({ scale: 1 });
          const cssScale = stageWidth / unscaled.width;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const viewport = page.getViewport({ scale: cssScale * dpr });

          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = `${Math.floor(unscaled.width * cssScale)}px`;
          canvas.style.height = `${Math.floor(unscaled.height * cssScale)}px`;

          const ctx = canvas.getContext('2d');
          await page.render({ canvasContext: ctx, viewport }).promise;
          canvas.hidden = false;
          if (fallbackEl) fallbackEl.hidden = true;
          if (labelEl) labelEl.textContent = `Page ${pageNum} / ${pdfDoc.numPages}`;
          if (prevBtn) prevBtn.disabled = pageNum <= 1;
          if (nextBtn) nextBtn.disabled = pageNum >= pdfDoc.numPages;
        } finally {
          rendering = false;
        }
      };

      pdfjs
        .getDocument('assets/NAISSANCE-2027-Official-Brochure.pdf')
        .promise.then((doc) => {
          pdfDoc = doc;
          renderPage(1);
        })
        .catch(() => {
          if (statusEl) statusEl.textContent = 'Use the buttons below to open or download the 25-page brochure PDF.';
        });

      prevBtn?.addEventListener('click', () => {
        if (pdfDoc && pageNum > 1) renderPage(pageNum - 1);
      });
      nextBtn?.addEventListener('click', () => {
        if (pdfDoc && pageNum < pdfDoc.numPages) renderPage(pageNum + 1);
      });
    };

    startLoad();
  };

  const refreshBootstrap = async () => {
    try {
      const resp = await fetch('/api/public/bootstrap');
      const data = await resp.json();
      if (!data.ok) return;

      state.events = data.events || [];
      state.settings = data.settings || {};
      if (data.pricing) state.pricing = data.pricing;

      if (el('hero-event-count')) el('hero-event-count').textContent = `${state.events.length} Arenas`;
      if (data.venueQrDataUrl && el('venue-qr-img')) el('venue-qr-img').src = data.venueQrDataUrl;

      if (el('reg-event')) {
        renderEventSelectDropdown();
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
    initCountdown();
    initCampusSlider();
    initAccessibleValidation();
    initBrochureViewer();
    initEventDialog();
    initWizardHandlers();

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
