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
    currentDraft: null,
    lastSubmittedContact: '',
    screenshotDataUrl: '',
    memberDrafts: [],
    dialogEventId: null,
    motionPaused: false,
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
     1. Theme & Motion Controls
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

  /* -------------------------------------------------------------------------
     2. Interactive Ember Spark Canvas (Respects Reduced Motion + Pause Toggle)
     ------------------------------------------------------------------------- */
  const initEmberCanvas = () => {
    const canvas = el('ember-canvas');
    const toggleBtn = el('motion-toggle');
    const iconPause = el('motion-icon-pause');
    const iconPlay = el('motion-icon-play');
    if (!canvas) return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      state.motionPaused = true;
      if (toggleBtn) toggleBtn.hidden = true;
      return;
    }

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
      if (state.motionPaused || !isHeroVisible || document.hidden) {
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

        const px = s.x * width;
        const py = s.y * height;
        ctx.beginPath();
        ctx.fillStyle = `hsla(${s.hue}, 96%, 62%, ${s.alpha})`;
        ctx.arc(px, py, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (!rafId && !state.motionPaused && isHeroVisible && !document.hidden) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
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

    toggleBtn?.addEventListener('click', () => {
      state.motionPaused = !state.motionPaused;
      if (state.motionPaused) {
        ctx.clearRect(0, 0, width, height);
        iconPause.hidden = true;
        iconPlay.hidden = false;
        toggleBtn.setAttribute('aria-label', 'Play background embers');
      } else {
        iconPause.hidden = false;
        iconPlay.hidden = true;
        toggleBtn.setAttribute('aria-label', 'Pause background embers');
        startLoop();
      }
    });

    startLoop();
  };

  /* -------------------------------------------------------------------------
     3. GSAP 3 + ScrollTrigger Choreography (Following UI/UX Pro Max Presets)
     ------------------------------------------------------------------------- */
  const initGsapAnimations = () => {
    if (!window.gsap) return;
    const gsap = window.gsap;
    if (window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      // Hero Staggered Entrance
      const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration: 0.8 } });
      tl.from('.eyebrow-pill', { opacity: 0, y: 16 })
        .from('.hero-year-line', { opacity: 0, y: 18 }, '-=0.55')
        .from('.hero-wordmark', { opacity: 0, y: 26, scale: 0.96 }, '-=0.6')
        .from('.hero-theme-line', { opacity: 0, y: 16 }, '-=0.55')
        .from('.hero-lead', { opacity: 0, y: 16 }, '-=0.55')
        .from('.hero-metrics-bento .metric-tile', { opacity: 0, y: 14, stagger: 0.07, duration: 0.5 }, '-=0.5')
        .from('.hero-actions .btn', { opacity: 0, y: 14, stagger: 0.08, duration: 0.45 }, '-=0.4')
        .from('.hero-telemetry-card', { opacity: 0, y: 24, scale: 0.97, duration: 0.7 }, '-=0.7');

      // Animated Prize Pool Counter (₹3,00,000)
      const counterEl = el('prize-counter');
      if (counterEl) {
        const obj = { val: 0 };
        gsap.to(obj, {
          val: 300000,
          duration: 1.5,
          delay: 0.3,
          ease: 'power2.out',
          onUpdate: () => {
            counterEl.textContent = Math.round(obj.val).toLocaleString('en-IN');
          },
        });
      }

      // Magnetic Pointer Micro-Interaction on Focal CTA (Clamped * 0.25)
      document.querySelectorAll('.js-magnetic').forEach((btn) => {
        const xTo = gsap.quickTo(btn, 'x', { duration: 0.35, ease: 'power2.out' });
        const yTo = gsap.quickTo(btn, 'y', { duration: 0.35, ease: 'power2.out' });
        const onMove = (e) => {
          const r = btn.getBoundingClientRect();
          xTo((e.clientX - r.left - r.width / 2) * 0.22);
          yTo((e.clientY - r.top - r.height / 2) * 0.22);
        };
        const onLeave = () => {
          xTo(0);
          yTo(0);
        };
        btn.addEventListener('pointermove', onMove);
        btn.addEventListener('pointerleave', onLeave);
      });

      if (window.ScrollTrigger) {
        // Subtle Background Parallax on Phoenix Artwork
        gsap.to('.parallax-bg', {
          yPercent: 10,
          ease: 'none',
          scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.5 },
        });

        // Section Heading Reveals
        gsap.utils.toArray('.js-reveal').forEach((sec) => {
          gsap.from(sec, {
            opacity: 0,
            y: 18,
            duration: 0.5,
            ease: 'power2.out',
            scrollTrigger: { trigger: sec, start: 'top 88%', once: true },
          });
        });

        // Bento Cards Stagger Reveal
        gsap.from('.bento-grid .bento-card', {
          opacity: 0,
          y: 24,
          duration: 0.55,
          stagger: 0.09,
          ease: 'power2.out',
          scrollTrigger: { trigger: '.bento-grid', start: 'top 85%', once: true },
        });
      }
    });
  };

  /* -------------------------------------------------------------------------
     4. Countdown & Calendar Export
     ------------------------------------------------------------------------- */
  const initCountdown = () => {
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
     5. Accessible Validation (modern-web-guidance)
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
      }, 500);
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

    document.addEventListener(
      'blur',
      (e) => {
        const t = e.target;
        if (!t?.matches?.('input, select, textarea')) return;
        const st = dirtyMap.get(t) || { hasInteracted: false, hasBlurred: false };
        st.hasBlurred = true;
        dirtyMap.set(t, st);
        syncAria(t, true);
      },
      true,
    );

    document.addEventListener('input', (e) => {
      const t = e.target;
      if (!t?.matches?.('input, select, textarea')) return;
      const st = dirtyMap.get(t) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      dirtyMap.set(t, st);
      syncAria(t, false);
    });

    document.addEventListener(
      'change',
      (e) => {
        const t = e.target;
        if (!t?.matches?.('input, select, textarea')) return;
        const st = dirtyMap.get(t) || { hasInteracted: false, hasBlurred: false };
        st.hasInteracted = true;
        st.hasBlurred = true;
        dirtyMap.set(t, st);
        syncAria(t, true);
      },
      true,
    );

    document.addEventListener(
      'invalid',
      (e) => {
        const t = e.target;
        dirtyMap.set(t, { hasInteracted: true, hasBlurred: true });
        announced.add(t);
        syncAria(t, false);
      },
      true,
    );
  };

  /* -------------------------------------------------------------------------
     6. Native Event Dossier Modal (<dialog closedby="any"> + Fallback)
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
      dialog.returnValue = '';
    });

    el('dlg-register-btn').addEventListener('click', () => {
      const id = state.dialogEventId;
      dialog.close();
      if (id) selectEventAndJump(id);
    });
  };

  const openEventDialog = (eventId) => {
    const ev = state.events.find((x) => x.id === eventId);
    const dialog = el('event-dialog');
    if (!ev || !dialog) return;

    state.dialogEventId = ev.id;
    const isMgmt = ev.category === 'management';
    el('dlg-banner-img').src = isMgmt ? 'assets/arena-management.jpg' : 'assets/arena-cultural.jpg';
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
  };

  /* -------------------------------------------------------------------------
     7. Dynamic Arenas Grid & Spotlight Interaction
     ------------------------------------------------------------------------- */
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
        const art = isMgmt ? 'assets/arena-management.jpg' : 'assets/arena-cultural.jpg';
        const teamLabel =
          ev.min_members === ev.max_members
            ? ev.min_members === 1
              ? 'Individual (1)'
              : `${ev.min_members} Members`
            : `${ev.min_members}–${ev.max_members} Members`;
        const closed = !ev.is_open || ev.slots_remaining <= 0;

        return `
        <article class="event-card">
          <div class="card-art-strip">
            <img src="${art}" alt="" width="640" height="360" loading="lazy" class="card-art-img">
            <div class="card-art-scrim"></div>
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
            <button type="button" class="btn btn-secondary js-view-event" data-event-id="${escapeHtml(ev.id)}">Brief &amp; Contacts</button>
            <button type="button" class="btn btn-fire js-pick-event" data-event-id="${escapeHtml(ev.id)}" ${closed ? 'disabled' : ''}>
              ${closed ? 'Closed' : 'Register →'}
            </button>
          </div>
        </article>`;
      })
      .join('');

    // Spotlight cursor tracking
    grid.querySelectorAll('.event-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--spot-x', `${e.clientX - r.left}px`);
        card.style.setProperty('--spot-y', `${e.clientY - r.top}px`);
      });
    });

    grid.querySelectorAll('.js-view-event').forEach((btn) =>
      btn.addEventListener('click', () => openEventDialog(btn.dataset.eventId)),
    );
    grid.querySelectorAll('.js-pick-event').forEach((btn) =>
      btn.addEventListener('click', () => selectEventAndJump(btn.dataset.eventId)),
    );

    if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      window.gsap.from('#events-grid .event-card', {
        opacity: 0,
        scale: 0.96,
        y: 16,
        duration: 0.4,
        stagger: { each: 0.04, from: 'start', grid: 'auto' },
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
    }
  };

  const renderQuickArenaPicker = () => {
    const container = el('quick-arena-picker');
    if (!container) return;
    const deg = getDegreeLevel();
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

  const selectEventAndJump = (eventId) => {
    const select = el('reg-event');
    const ev = state.events.find((x) => x.id === eventId);
    if (!select) return;
    if (ev?.eligibility === 'PG') {
      const pgRadio = el('deg-pg');
      if (pgRadio) pgRadio.checked = true;
    }
    setWizardStep(1);
    select.value = eventId;
    handleEventSelectionChange();
    el('register')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* -------------------------------------------------------------------------
     8. Live Squad Dossier & 4-Step Kinetic Wizard
     ------------------------------------------------------------------------- */
  const getDegreeLevel = () => document.querySelector('input[name="degree_level"]:checked')?.value || 'PG';

  const syncEligibilityBanner = () => {
    const warn = el('eligibility-warning');
    const ev = state.selectedEvent;
    const deg = getDegreeLevel();
    if (!warn || !ev) {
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
    if (!list) return;
    const rows = [...document.querySelectorAll('#members-container .member-row')];
    const leaderIdx = Number.parseInt(document.querySelector('input[name="leader_index"]:checked')?.value || '0', 10);

    el('live-team-name').textContent = el('reg-team-name')?.value?.trim() || 'Your Squad Name';
    el('live-degree').textContent = getDegreeLevel();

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
    const ev = state.selectedEvent;
    el('live-degree').textContent = getDegreeLevel();
    if (!ev) {
      el('dossier-banner-img').src = 'assets/arena-management.jpg';
      el('sum-category-badge').textContent = 'Select an Arena';
      el('sum-event-title').textContent = 'No Arena Selected';
      el('sum-event-tagline').textContent = 'Choose an arena on Step 1 or click Register on any card.';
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

    const cBox = el('sum-coordinators-box');
    el('sum-coordinators-list').innerHTML = ev.coordinators
      .map(
        (c) =>
          `<li><strong>${escapeHtml(c.name)}</strong> · <a href="tel:${escapeHtml(c.phone.replace(/\s+/g, ''))}">${escapeHtml(c.phone)}</a></li>`,
      )
      .join('');
    cBox.hidden = false;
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
    const deg = getDegreeLevel();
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
    const eventId = el('reg-event').value;
    const ev = state.events.find((x) => x.id === eventId) || null;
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

    const focusTarget =
      stepNum === 1
        ? el('wiz-title')
        : stepNum === 2
          ? el('wiz-title-2')
          : stepNum === 3
            ? el('wiz-title-3')
            : stepNum === 4
              ? el('pay-form-heading')
              : el('stage3-confirmation');

    if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const animNode = stepNum <= 3 ? el(`wiz-step-${stepNum}`) : stepNum === 4 ? el('payment-proof-form') : el('stage3-confirmation');
      if (animNode) {
        window.gsap.fromTo(animNode, { opacity: 0, x: 16 }, { opacity: 1, x: 0, duration: 0.3, ease: 'power2.out' });
      }
    }
    focusTarget?.focus({ preventScroll: true });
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

  const initWizardHandlers = () => {
    el('reg-event').addEventListener('change', handleEventSelectionChange);
    el('reg-member-count').addEventListener('change', (e) => renderMemberRows(Number.parseInt(e.target.value, 10) || 1));

    document.querySelectorAll('input[name="degree_level"]').forEach((r) => {
      r.addEventListener('change', () => {
        renderQuickArenaPicker();
        syncEligibilityBanner();
        updateSummaryPanel();
        if (state.selectedEvent) {
          renderMemberRows(Number.parseInt(el('reg-member-count').value, 10) || state.selectedEvent.min_members);
        }
      });
    });

    el('reg-name').addEventListener('input', () => {
      const val = el('reg-name').value.trim();
      if (el('sync-member-one').checked && el('member-name-0')) {
        el('member-name-0').value = val;
      }
      if (el('reg-team-name').dataset.autoSolo === 'true') {
        el('reg-team-name').value = val ? `${val} (Solo)` : 'Solo Contender';
      }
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

    // Wizard Step Navigation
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

    // Final Stage 1-3 Form Submit -> Initiate Draft + UPI QR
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
        degree_level: getDegreeLevel(),
        event_id: el('reg-event').value,
        team_name: el('reg-team-name').value.trim(),
        member_count: members.length,
        members,
        leader_index: leaderIndex,
      };

      const btn = el('proceed-payment-btn');
      btn.disabled = true;
      const prev = btn.textContent;
      btn.textContent = 'Generating UPI Payment QR...';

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

        state.currentDraft = data;
        state.lastSubmittedContact = payload.email;

        el('pay-ref-id').textContent = data.ref_id;
        el('pay-note-ref').textContent = data.ref_id;
        el('pay-amount-display').textContent = formatInr(data.expected_amount);
        el('pay-payee-name').textContent = data.upi_payee_name;
        el('pay-upi-vpa').textContent = data.upi_vpa;
        el('pay-claimed-amt').value = String(data.expected_amount);
        el('upi-deep-link').href = data.upi_uri;

        if (data.upi_qr_data_url) {
          el('upi-qr-wrapper').hidden = false;
          el('upi-qr-img').src = data.upi_qr_data_url;
        } else {
          el('upi-qr-wrapper').hidden = true;
        }

        el('stage2-error-summary').hidden = true;
        setWizardStep(4);
      } catch {
        errBanner.hidden = false;
        errBanner.textContent = 'Network error connecting to registration server.';
      } finally {
        btn.disabled = false;
        btn.textContent = prev;
      }
    });

    // Step 4 Helpers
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

    el('back-to-stage1-btn').addEventListener('click', () => setWizardStep(3));

    el('payment-proof-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const errBanner = el('stage2-error-summary');
      errBanner.hidden = true;

      if (!form.checkValidity()) {
        form.querySelector(':invalid')?.focus();
        errBanner.hidden = false;
        errBanner.textContent = 'Please enter your UPI Transaction / UTR ID (and Bulk note if Bulk Transfer is checked).';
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

        el('track-ref').value = data.ref_id;
        el('track-contact').value = state.lastSubmittedContact;

        setWizardStep(5);
        refreshBootstrap();
      } catch {
        errBanner.hidden = false;
        errBanner.textContent = 'Network error submitting payment reference.';
      } finally {
        btn.disabled = false;
        btn.textContent = prev;
      }
    });

    el('track-this-reg-btn').addEventListener('click', () => {
      el('track')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      runPassLookup();
    });

    el('register-another-btn').addEventListener('click', () => {
      el('payment-proof-form').reset();
      state.screenshotDataUrl = '';
      el('screenshot-preview-wrap').hidden = true;
      el('bulk-note-wrap').hidden = true;
      setWizardStep(1);
    });
  };

  /* -------------------------------------------------------------------------
     9. Pass Tracker & Official Entry Pass
     ------------------------------------------------------------------------- */
  const runPassLookup = async () => {
    const ref = el('track-ref').value.trim();
    const contact = el('track-contact').value.trim();
    const errBox = el('track-error');
    const outBox = el('track-result');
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
      const pillLabel = isPaid
        ? 'Verified & Confirmed'
        : isRejected
          ? 'Payment Rejected'
          : 'Pending Verification';

      const membersHtml = r.members
        .map(
          (m, idx) =>
            `<li><span>${idx + 1}. <strong>${escapeHtml(m.name)}</strong>${
              m.is_leader ? ' <span class="badge badge--extra">Team Leader</span>' : ''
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
              <strong>Arena:</strong> ${escapeHtml(r.event_name)}<br>
              <strong>College:</strong> ${escapeHtml(r.college_name)} (${escapeHtml(r.degree_level)})<br>
              <strong>UTR Ref:</strong> <code>${escapeHtml(r.utr_number || '—')}</code> ·
              <strong>Amount:</strong> ${formatInr(r.claimed_amount ?? r.expected_amount)}
            </p>
            ${
              r.admin_note
                ? `<div class="inline-alert ${isRejected ? 'inline-alert--error' : 'inline-alert--ok'}">Organizer Note: ${escapeHtml(r.admin_note)}</div>`
                : ''
            }
            ${
              !isPaid && !isRejected
                ? `<p class="hint">Once our Organizing Committee verifies your UPI transfer, your scannable College Entry QR Pass unlocks here and via confirmation email.</p>`
                : ''
            }
            <h4 style="margin:0.85rem 0 0.25rem 0;">Registered Squad (${r.members.length})</h4>
            <ul class="pass-members-list">${membersHtml}</ul>
            ${
              isPaid
                ? `<div class="wizard-actions no-print" style="margin-block-start:1rem;">
                    <button type="button" class="btn btn-fire" id="print-pass-btn">Print / Save Official Entry Pass (PDF)</button>
                   </div>`
                : ''
            }
          </div>

          ${
            isPaid && r.entry_qr_data_url
              ? `<div class="pass-qr-box">
                  <strong style="display:block;font-size:0.82rem;margin-block-end:0.4rem;">GATE CHECK-IN QR</strong>
                  <img src="${r.entry_qr_data_url}" alt="Official NAISSANCE 2027 Entry Pass QR Code" width="190" height="190">
                  <code>${escapeHtml(r.entry_token)}</code>
                  <p style="margin:0.45rem 0 0;font-size:0.76rem;">Report by ${escapeHtml(v.reporting_time)} · ${escapeHtml(v.dates)}</p>
                </div>`
              : `<div class="pass-qr-box" style="background:var(--bg-elevated);color:var(--ink-700);border-style:dashed;">
                  <strong>Entry QR Locked</strong>
                  <p class="hint" style="max-width:200px;margin:0.5rem auto 0;">Unlocks automatically once payment verification is approved.</p>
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
     10. Bootstrap & Init
     ------------------------------------------------------------------------- */
  const refreshBootstrap = async () => {
    try {
      const resp = await fetch('/api/public/bootstrap');
      const data = await resp.json();
      if (!data.ok) return;

      state.events = data.events || [];
      state.settings = data.settings || {};

      el('hero-event-count').textContent = `${state.events.length} Flagship`;
      el('stat-teams').textContent = String(data.stats?.confirmed_teams ?? 0);
      el('stat-participants').textContent = String(data.stats?.total_participants ?? 0);
      if (data.venueQrDataUrl && el('venue-qr-img')) el('venue-qr-img').src = data.venueQrDataUrl;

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

      renderQuickArenaPicker();
      renderEventsGrid();
    } catch {
      el('events-grid').innerHTML =
        '<div class="inline-alert inline-alert--error">Could not load arenas. Ensure server is running.</div>';
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    initEmberCanvas();
    initGsapAnimations();
    initCountdown();
    initAccessibleValidation();
    initEventDialog();
    initWizardHandlers();
    setWizardStep(1);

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

    document.querySelectorAll('.js-filter-jump').forEach((link) => {
      link.addEventListener('click', () => {
        const f = link.dataset.filter || 'all';
        const targetBtn = document.querySelector(`.filter-btn[data-filter="${f}"]`);
        targetBtn?.click();
      });
    });

    el('event-search')?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderEventsGrid();
    });

    el('track-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      runPassLookup();
    });

    refreshBootstrap();
  });
})();
