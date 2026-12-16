(() => {
  'use strict';

  const state = {
    dashboard: null,
    csvMatchedRefs: [],
  };

  const el = (id) => document.getElementById(id);
  const formatInr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
  const escapeHtml = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const showToast = (msg, isError = false) => {
    const t = el('admin-toast');
    t.hidden = false;
    t.className = `inline-alert ${isError ? 'inline-alert--error' : 'inline-alert--ok'}`;
    t.textContent = msg;
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => (t.hidden = true), 5000);
  };

  const initThemeToggle = () => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    const btn = el('theme-toggle');
    if (!meta || !btn) return;
    btn.addEventListener('click', () => {
      const next = meta.content === 'light' ? 'dark' : 'light';
      meta.content = next;
      try {
        localStorage.setItem('naissance-color-scheme', next);
      } catch {}
    });
  };

  const initAdminDialog = () => {
    const dlg = el('admin-dialog');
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
    dlg.addEventListener('close', () => (dlg.returnValue = ''));
  };

  const openModal = (title, bodyHtml, footerButtons = []) => {
    el('adlg-title').textContent = title;
    el('adlg-body').innerHTML = bodyHtml;
    const footer = el('adlg-footer');
    footer.innerHTML = `<form method="dialog"><button type="submit" class="btn btn-ghost">Close</button></form>`;
    for (const btnCfg of footerButtons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn ${btnCfg.className || 'btn-fire'}`;
      b.textContent = btnCfg.label;
      b.addEventListener('click', () => btnCfg.onClick(el('admin-dialog')));
      footer.appendChild(b);
    }
    el('admin-dialog').showModal();
  };

  const checkAuthAndLoad = async () => {
    const resp = await fetch('/api/admin/me');
    const data = await resp.json();
    if (data.authenticated) {
      el('admin-login-view').hidden = true;
      el('admin-dashboard-view').hidden = false;
      el('admin-logout-btn').hidden = false;
      await loadDashboard();
    } else {
      el('admin-login-view').hidden = false;
      el('admin-dashboard-view').hidden = true;
      el('admin-logout-btn').hidden = true;
    }
  };

  const loadDashboard = async () => {
    const resp = await fetch('/api/admin/dashboard');
    if (resp.status === 401) {
      el('admin-login-view').hidden = false;
      el('admin-dashboard-view').hidden = true;
      return;
    }
    const data = await resp.json();
    if (!data.ok) {
      showToast(data.error || 'Could not load dashboard.', true);
      return;
    }
    state.dashboard = data;
    renderDashboard();
  };

  const renderDashboard = () => {
    const { kpis, events, settings, outbox } = state.dashboard;
    el('kpi-pending').textContent = String(kpis.pending_count);
    el('kpi-paid').textContent = String(kpis.paid_count);
    el('kpi-participants').textContent = String(kpis.total_participants_paid);
    el('kpi-rev').textContent = formatInr(kpis.verified_revenue);
    el('kpi-pending-rev').textContent = formatInr(kpis.pending_revenue);
    el('kpi-checked').textContent = String(kpis.checked_in_count);

    const evOpts = events
      .map((e, idx) => `<option value="${escapeHtml(e.id)}">${idx + 1}. ${escapeHtml(e.name)} — ${escapeHtml(e.subtitle)}</option>`)
      .join('');
    const prevQEv = el('q-event-filter').value;
    el('q-event-filter').innerHTML = `<option value="ALL">All Arenas</option>${evOpts}`;
    if (prevQEv) el('q-event-filter').value = prevQEv;

    if (el('exp-event')) {
      const prevExpEv = el('exp-event').value;
      el('exp-event').innerHTML = `<option value="ALL">All Arenas</option>${evOpts}`;
      if (prevExpEv) el('exp-event').value = prevExpEv;
    }

    el('set-upi-vpa').value = settings.upi_vpa || '';
    el('set-upi-name').value = settings.upi_payee_name || '';

    renderQueueTable();
    renderEventsAdminTable(events);
    renderOutboxTable(outbox);
  };

  const renderQueueTable = () => {
    const statusSel = el('q-status-filter');
    const statusFilter = statusSel.value;
    const catFilter = el('exp-category')?.value || el('q-category-filter')?.value || 'ALL';
    const eventFilter = el('exp-event')?.value || el('q-event-filter').value || 'ALL';
    const q = el('q-search').value.trim().toLowerCase();

    if (el('exp-status-badge')) {
      const statusText = statusSel.options[statusSel.selectedIndex]?.text || statusFilter;
      el('exp-status-badge').textContent = `Status Filter: ${statusText}`;
    }

    const makeExportUrl = (base, format) => {
      const p = new URLSearchParams();
      if (statusFilter !== 'ALL') p.set('status', statusFilter);
      if (eventFilter !== 'ALL') p.set('eventId', eventFilter);
      if (catFilter !== 'ALL') p.set('category', catFilter);
      p.set('format', format);
      return `${base}?${p.toString()}`;
    };

    if (el('export-teams-xls')) el('export-teams-xls').href = makeExportUrl('/api/admin/export-teams.csv', 'xls');
    if (el('export-teams-csv')) el('export-teams-csv').href = makeExportUrl('/api/admin/export-teams.csv', 'csv');
    if (el('export-participants-xls')) el('export-participants-xls').href = makeExportUrl('/api/admin/export-participants.csv', 'xls');
    if (el('export-participants-csv')) el('export-participants-csv').href = makeExportUrl('/api/admin/export-participants.csv', 'csv');

    const rows = (state.dashboard?.registrations || []).filter((r) => {
      if (statusFilter !== 'ALL' && r.payment_status !== statusFilter) return false;
      const rCat = r.registration_type === 'CONTINGENT' ? 'CONTINGENT' : r.degree_level;
      if (catFilter !== 'ALL' && rCat !== catFilter) return false;
      if (eventFilter !== 'ALL') {
        const matchPrimary = r.event_id === eventFilter;
        const matchCont =
          r.registration_type === 'CONTINGENT' &&
          Array.isArray(r.contingent_events) &&
          r.contingent_events.some((ce) => ce.event_id === eventFilter);
        if (!matchPrimary && !matchCont) return false;
      }
      if (!q) return true;
      const hay = [
        r.ref_id,
        r.utr_number,
        r.account_holder_name,
        r.bank_name,
        r.team_name,
        r.contact_name,
        r.phone,
        r.email,
        r.college_name,
        r.event_name,
        r.members.map((m) => `${m.name} ${m.phone || ''}`).join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const tbody = el('queue-tbody');
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="hint" style="text-align:center;padding:2rem;">No registrations match the current filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map((r) => {
        const badgeCls =
          r.payment_status === 'PAID'
            ? 'pass-status-pill--paid'
            : r.payment_status === 'REJECTED'
              ? 'pass-status-pill--rejected'
              : 'pass-status-pill--pending';
        const membersHtml = r.members
          .map(
            (m) =>
              `<div>${escapeHtml(m.name)}${m.phone ? ` · <small class="hint">${escapeHtml(m.phone)}</small>` : ''} <span class="hint">(${escapeHtml(m.college_year)})</span>${
                m.is_leader ? ' <span class="badge badge--extra">Leader</span>' : ''
              }</div>`,
          )
          .join('');
        const isContingent = r.registration_type === 'CONTINGENT' || (Array.isArray(r.contingent_events) && r.contingent_events.length > 0);
        const contingentHtml = isContingent && Array.isArray(r.contingent_events)
          ? `<div style="margin-block-start:0.45rem;font-size:0.78rem;color:var(--ink-700);">
              ${r.contingent_events.map((ce) => `• ${escapeHtml(ce.event_name)} ×${ce.team_count} (${formatInr(ce.subtotal)})`).join('<br>')}
             </div>`
          : '';

        return `
        <tr>
          <td>
            <strong>${escapeHtml(r.ref_id)}</strong><br>
            <span class="pass-status-pill ${badgeCls}" style="font-size:0.7rem;padding:0.15rem 0.5rem;display:inline-block;margin-block:0.35rem;">${escapeHtml(r.payment_status)}</span>
            ${isContingent ? '<br><span class="badge badge--fee" style="margin-block-start:0.2rem;">PG CONTINGENT</span>' : ''}
            ${r.checked_in ? '<br><span class="badge badge--extra">Checked-In</span>' : ''}
            <div class="hint">${new Date(r.created_at).toLocaleString()}</div>
          </td>
          <td>
            <strong>${escapeHtml(r.event_name)}</strong><br>
            Team: <strong>${escapeHtml(r.team_name)}</strong><br>
            <span class="hint">${escapeHtml(r.college_name)} (${escapeHtml(r.degree_level)})</span><br>
            <span class="hint">${escapeHtml(r.contact_name)} · ${escapeHtml(r.phone)}<br>${escapeHtml(r.email)}</span>
            ${contingentHtml}
          </td>
          <td>${membersHtml}</td>
          <td>
            <div>${isContingent ? 'Individual Sum' : 'Std Event Fee'}: ${formatInr(r.standard_fee)}</div>
            <div><strong>Amount Transferred: ${formatInr(r.claimed_amount ?? r.expected_amount)}</strong></div>
            ${r.account_holder_name ? `<div class="hint">Sender: ${escapeHtml(r.account_holder_name)} (${escapeHtml(r.bank_name || '—')})</div>` : ''}
            <div>UTR: <code>${escapeHtml(r.utr_number || '—')}</code></div>
            ${
              r.is_bulk_payment
                ? `<span class="badge badge--mgmt" style="margin-block-start:0.25rem;">CONTINGENT PACKAGE</span><div class="hint">${escapeHtml(r.bulk_note)}</div>`
                : ''
            }
            ${r.admin_note ? `<div class="hint" style="margin-block-start:0.25rem;">Note: ${escapeHtml(r.admin_note)}</div>` : ''}
          </td>
          <td>
            <div class="action-stack">
              ${
                r.has_screenshot || r.screenshot_data
                  ? `<button type="button" class="btn-tiny js-view-shot" data-ref="${escapeHtml(r.ref_id)}">View Proof</button>`
                  : ''
              }
              ${
                r.payment_status !== 'PAID'
                  ? `<button type="button" class="btn-tiny btn-ok js-quick-approve" data-ref="${escapeHtml(r.ref_id)}">Verified ✓</button>
                     <button type="button" class="btn-tiny js-custom-approve" data-ref="${escapeHtml(r.ref_id)}">Edit Amount &amp; Verify</button>`
                  : `<button type="button" class="btn-tiny js-toggle-checkin" data-ref="${escapeHtml(r.ref_id)}">${
                      r.checked_in ? 'Undo Check-In' : 'Mark Checked-In'
                    }</button>`
              }
              ${
                r.payment_status !== 'REJECTED'
                  ? `<button type="button" class="btn-tiny btn-danger js-reject-reg" data-ref="${escapeHtml(r.ref_id)}">Reject</button>`
                  : ''
              }
            </div>
          </td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('.js-view-shot').forEach((b) =>
      b.addEventListener('click', () => {
        const ref = b.dataset.ref;
        openModal(
          `Payment Proof — ${ref}`,
          `<img src="/api/admin/screenshot/${encodeURIComponent(ref)}" alt="Payment screenshot for ${escapeHtml(ref)}" style="max-inline-size:100%;border-radius:10px;">`,
        );
      }),
    );

    tbody.querySelectorAll('.js-quick-approve').forEach((b) =>
      b.addEventListener('click', async () => {
        if (b.dataset.busy === '1') return;
        b.dataset.busy = '1';
        const prevText = b.textContent;
        b.disabled = true;
        b.textContent = 'Verifying...';
        try {
          const ok = await approveRef(b.dataset.ref, {});
          if (!ok) {
            b.disabled = false;
            b.textContent = prevText;
          }
        } finally {
          b.dataset.busy = '0';
        }
      }),
    );

    tbody.querySelectorAll('.js-custom-approve').forEach((b) =>
      b.addEventListener('click', () => {
        const reg = state.dashboard.registrations.find((x) => x.ref_id === b.dataset.ref);
        if (!reg) return;
        openModal(
          `Verify & Edit Payment Amount — ${reg.ref_id}`,
          `<div class="field"><label for="m-custom-fee">Verified Received Amount (₹)</label>
             <input type="number" id="m-custom-fee" min="0" value="${Number(reg.claimed_amount ?? reg.expected_amount)}"></div>
           <div class="field"><label for="m-admin-note">Organizer Note</label>
             <input type="text" id="m-admin-note" value="${escapeHtml(reg.admin_note || reg.bulk_note || '')}" placeholder="e.g., Verified via Federal Bank statement"></div>`,
          [
            {
              label: 'Verify & Issue Entry Pass',
              onClick: async (dlg) => {
                const fee = el('m-custom-fee').value;
                const note = el('m-admin-note').value;
                dlg.close();
                await approveRef(reg.ref_id, { custom_fee: fee, admin_note: note });
              },
            },
          ],
        );
      }),
    );

    tbody.querySelectorAll('.js-reject-reg').forEach((b) =>
      b.addEventListener('click', () => {
        const ref = b.dataset.ref;
        openModal(
          `Reject Registration — ${ref}`,
          `<div class="field"><label for="m-reject-reason">Reason for Rejection</label>
             <input type="text" id="m-reject-reason" value="UTR not found in bank statement. Please contact organizers."></div>`,
          [
            {
              label: 'Confirm Reject',
              className: 'btn-danger',
              onClick: async (dlg) => {
                const reason = el('m-reject-reason').value;
                dlg.close();
                const resp = await fetch(`/api/admin/registrations/${encodeURIComponent(ref)}/reject`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ admin_note: reason }),
                });
                const d = await resp.json();
                if (d.ok) {
                  showToast(`${ref} marked as REJECTED.`);
                  await loadDashboard();
                } else {
                  showToast(d.error || 'Reject failed.', true);
                }
              },
            },
          ],
        );
      }),
    );

    tbody.querySelectorAll('.js-toggle-checkin').forEach((b) =>
      b.addEventListener('click', async () => {
        const ref = b.dataset.ref;
        const resp = await fetch(`/api/admin/registrations/${encodeURIComponent(ref)}/checkin`, { method: 'POST' });
        const d = await resp.json();
        if (d.ok) {
          showToast(`${ref} ${d.checked_in ? 'checked in at gate' : 'check-in reverted'}.`);
          await loadDashboard();
        } else {
          showToast(d.error || 'Check-in update failed.', true);
        }
      }),
    );
  };

  const approveRef = async (refId, body) => {
    try {
      const resp = await fetch(`/api/admin/registrations/${encodeURIComponent(refId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await resp.json().catch(() => ({}));
      if (resp.ok && d.ok) {
        const hit = state.dashboard?.registrations?.find((x) => x.ref_id === refId);
        if (hit) hit.payment_status = 'PAID';
        renderQueueTable();
        showToast(`${refId} VERIFIED! Entry Pass & Email #2 dispatched.`);
        loadDashboard();
        return true;
      }
      showToast(d.error || 'Verification failed. Please try again.', true);
      return false;
    } catch {
      showToast('Network issue verifying payment. Please try again.', true);
      return false;
    }
  };

  const renderEventsAdminTable = (events) => {
    const tbody = el('events-admin-tbody');
    tbody.innerHTML = events
      .map(
        (ev) => `
      <tr data-event-id="${escapeHtml(ev.id)}">
        <td><strong>${escapeHtml(ev.name)}</strong><div class="hint">${escapeHtml(ev.subtitle)} · ${ev.registered_count} active</div></td>
        <td><input type="number" class="js-ev-fee" min="0" value="${ev.team_fee}" style="min-inline-size:95px;"></td>
        <td><input type="number" class="js-ev-min" min="1" value="${ev.min_members}" style="min-inline-size:70px;"></td>
        <td><input type="number" class="js-ev-max" min="1" value="${ev.max_members}" style="min-inline-size:70px;"></td>
        <td><input type="number" class="js-ev-slots" min="1" value="${ev.max_slots}" style="min-inline-size:80px;"></td>
        <td>
          <select class="js-ev-open" style="min-inline-size:100px;">
            <option value="1" ${ev.is_open ? 'selected' : ''}>Open</option>
            <option value="0" ${!ev.is_open ? 'selected' : ''}>Closed</option>
          </select>
        </td>
        <td><button type="button" class="btn-tiny btn-ok js-save-event">Save</button></td>
      </tr>`,
      )
      .join('');

    tbody.querySelectorAll('.js-save-event').forEach((b) =>
      b.addEventListener('click', async () => {
        const tr = b.closest('tr');
        const id = tr.dataset.eventId;
        const payload = {
          team_fee: Number(tr.querySelector('.js-ev-fee').value),
          min_members: Number(tr.querySelector('.js-ev-min').value),
          max_members: Number(tr.querySelector('.js-ev-max').value),
          max_slots: Number(tr.querySelector('.js-ev-slots').value),
          is_open: tr.querySelector('.js-ev-open').value === '1',
        };
        const resp = await fetch(`/api/admin/events/${encodeURIComponent(id)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const d = await resp.json();
        if (d.ok) {
          showToast(`Updated ${d.event.name} settings!`);
          await loadDashboard();
        } else {
          showToast(d.error || 'Could not save event.', true);
        }
      }),
    );
  };

  const renderOutboxTable = (outbox) => {
    const tbody = el('outbox-tbody');
    if (!outbox.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="hint">No confirmation emails dispatched yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = outbox
      .map(
        (m) => `
      <tr>
        <td><strong>${escapeHtml(m.ref_id)}</strong><div class="hint">${new Date(m.created_at).toLocaleString()}</div></td>
        <td>${escapeHtml(m.recipient_email)}</td>
        <td>${escapeHtml(m.subject)}</td>
        <td><code>${escapeHtml(m.delivery_status)}</code>${m.error_message ? `<div class="hint">${escapeHtml(m.error_message)}</div>` : ''}</td>
        <td><button type="button" class="btn-tiny js-preview-email" data-id="${m.id}">Preview HTML</button></td>
      </tr>`,
      )
      .join('');

    tbody.querySelectorAll('.js-preview-email').forEach((b) =>
      b.addEventListener('click', () => {
        const msg = state.dashboard.outbox.find((x) => String(x.id) === b.dataset.id);
        if (!msg) return;
        openModal(
          `Email Preview — ${msg.ref_id}`,
          `<iframe title="Email HTML preview" style="inline-size:100%;block-size:480px;border:1px solid var(--border-soft);border-radius:8px;" srcdoc="${escapeHtml(
            msg.html_body,
          )}"></iframe>`,
        );
      }),
    );
  };

  document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    initAdminDialog();

    el('toggle-passcode-btn').addEventListener('click', (e) => {
      const inp = el('admin-passcode');
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      e.currentTarget.setAttribute('aria-pressed', showing ? 'false' : 'true');
      e.currentTarget.textContent = showing ? 'Show' : 'Hide';
    });

    el('admin-login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = el('admin-login-err');
      err.hidden = true;
      const resp = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: el('admin-passcode').value }),
      });
      const d = await resp.json();
      if (!resp.ok || !d.ok) {
        err.hidden = false;
        err.textContent = d.error || 'Login failed.';
        return;
      }
      el('admin-passcode').value = '';
      await checkAuthAndLoad();
    });

    el('admin-logout-btn').addEventListener('click', async () => {
      await fetch('/api/admin/logout', { method: 'POST' });
      await checkAuthAndLoad();
    });

    el('refresh-dash-btn').addEventListener('click', loadDashboard);

    document.querySelectorAll('.admin-tabs [role="tab"]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        document.querySelectorAll('.admin-tabs [role="tab"]').forEach((t) => {
          const on = t === tab;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        ['queue', 'csv', 'events', 'gate'].forEach((id) => {
          el(`tab-${id}`).hidden = id !== target;
        });
      });
    });

    el('q-status-filter').addEventListener('change', renderQueueTable);
    el('q-category-filter')?.addEventListener('change', () => {
      if (el('exp-category')) el('exp-category').value = el('q-category-filter').value;
      renderQueueTable();
    });
    el('q-event-filter').addEventListener('change', () => {
      if (el('exp-event')) el('exp-event').value = el('q-event-filter').value;
      renderQueueTable();
    });
    el('exp-category')?.addEventListener('change', () => {
      if (el('q-category-filter')) el('q-category-filter').value = el('exp-category').value;
      renderQueueTable();
    });
    el('exp-event')?.addEventListener('change', () => {
      if (el('q-event-filter')) el('q-event-filter').value = el('exp-event').value;
      renderQueueTable();
    });
    el('q-search').addEventListener('input', renderQueueTable);

    el('csv-file-input').addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => (el('csv-raw-text').value = String(reader.result || ''));
      reader.readAsText(f);
    });

    el('run-csv-match-btn').addEventListener('click', async () => {
      const resp = await fetch('/api/admin/csv-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv_text: el('csv-raw-text').value }),
      });
      const d = await resp.json();
      if (!d.ok) {
        showToast(d.error || 'Scan failed.', true);
        return;
      }
      state.csvMatchedRefs = d.matches.filter((m) => m.amount_matched).map((m) => m.ref_id);
      const approveBtn = el('approve-all-matched-btn');
      approveBtn.hidden = state.csvMatchedRefs.length === 0;
      approveBtn.textContent = `Approve ${state.csvMatchedRefs.length} Exact-Matched Team(s)`;

      el('csv-match-results').innerHTML =
        d.matches.length === 0
          ? `<div class="inline-alert inline-alert--warn">Scanned ${d.total_lines_scanned} row(s) — 0 pending UTR matches found.</div>`
          : `<div class="inline-alert inline-alert--ok">Found <strong>${d.matched_count}</strong> UTR match(es) across ${d.total_lines_scanned} statement line(s).</div>
             <table class="data-table"><thead><tr><th>Ref ID</th><th>Team</th><th>UTR</th><th>Amount Match</th><th>CSV Excerpt</th></tr></thead><tbody>
             ${d.matches
               .map(
                 (m) =>
                   `<tr><td><strong>${escapeHtml(m.ref_id)}</strong></td><td>${escapeHtml(m.team_name)} (${escapeHtml(
                     m.event_name,
                   )})</td><td><code>${escapeHtml(m.utr_number)}</code></td><td>${
                     m.amount_matched
                       ? `<span class="badge badge--extra">${formatInr(m.claimed_amount)} Match</span>`
                       : `<span class="badge badge--mgmt">Verify (${formatInr(m.claimed_amount)})</span>`
                   }</td><td><code>${escapeHtml(m.csv_excerpt)}</code></td></tr>`,
               )
               .join('')}
             </tbody></table>`;
    });

    el('approve-all-matched-btn').addEventListener('click', async () => {
      if (!state.csvMatchedRefs.length) return;
      const resp = await fetch('/api/admin/bulk-approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref_ids: state.csvMatchedRefs }),
      });
      const d = await resp.json();
      if (d.ok) {
        showToast(`Bulk verified ${d.approved_count} team(s) & generated Entry QR Passes!`);
        el('approve-all-matched-btn').hidden = true;
        el('csv-match-results').innerHTML = '';
        await loadDashboard();
      }
    });

    el('settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const resp = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          upi_vpa: el('set-upi-vpa').value,
          upi_payee_name: el('set-upi-name').value,
        }),
      });
      const d = await resp.json();
      if (d.ok) {
        showToast('UPI Settings updated live!');
        await loadDashboard();
      } else {
        showToast(d.error || 'Failed to update settings.', true);
      }
    });

    el('gate-verify-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const resp = await fetch('/api/admin/verify-qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token_or_ref: el('gate-token-input').value.trim() }),
      });
      const d = await resp.json();
      const out = el('gate-verify-result');
      if (!resp.ok || !d.ok) {
        out.innerHTML = `<div class="inline-alert inline-alert--error">${escapeHtml(d.error || 'Pass invalid.')}</div>`;
        return;
      }
      const r = d.registration;
      out.innerHTML = `
        <div class="inline-alert inline-alert--ok">
          <strong>PASS VALID ${d.signature_verified ? '(Cryptographic QR Verified)' : ''}</strong> — ${escapeHtml(r.ref_id)} · ${escapeHtml(r.team_name)} (${escapeHtml(r.event_name)})
        </div>
        <p><strong>College:</strong> ${escapeHtml(r.college_name)} · <strong>Participants (${r.members.length}):</strong> ${r.members
          .map((m) => `${escapeHtml(m.name)}${m.is_leader ? ' [LEADER]' : ''}`)
          .join(', ')}</p>
        <button type="button" class="btn ${r.checked_in ? 'btn-secondary' : 'btn-fire'}" id="gate-checkin-now">
          ${r.checked_in ? `Checked-In (${new Date(r.checked_in_at).toLocaleTimeString()}) — Undo` : 'Confirm Gate Entry Check-In'}
        </button>`;
      el('gate-checkin-now').addEventListener('click', async () => {
        await fetch(`/api/admin/registrations/${encodeURIComponent(r.ref_id)}/checkin`, { method: 'POST' });
        el('gate-verify-form').dispatchEvent(new Event('submit'));
        await loadDashboard();
      });
    });

    /* --- Phone Camera Live Gate QR Scanner (jsQR) --- */
    let camStream = null;
    let scanRaf = null;
    const stopGateCam = () => {
      if (scanRaf) window.cancelAnimationFrame(scanRaf);
      scanRaf = null;
      camStream?.getTracks().forEach((t) => t.stop());
      camStream = null;
      if (el('gate-cam-box')) el('gate-cam-box').hidden = true;
      if (el('gate-cam-stop-btn')) el('gate-cam-stop-btn').hidden = true;
      if (el('gate-cam-btn')) el('gate-cam-btn').hidden = false;
    };

    el('gate-cam-stop-btn')?.addEventListener('click', stopGateCam);
    el('gate-cam-btn')?.addEventListener('click', async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof window.jsQR !== 'function') {
        showToast('Camera QR scanner unavailable in this browser — paste token manually.', true);
        return;
      }
      try {
        camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const video = el('gate-video');
        const canvas = el('gate-scan-canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        video.srcObject = camStream;
        await video.play();
        el('gate-cam-box').hidden = false;
        el('gate-cam-stop-btn').hidden = false;
        el('gate-cam-btn').hidden = true;

        const tickScan = () => {
          if (!camStream) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const hit = window.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
            if (hit?.data) {
              el('gate-token-input').value = hit.data;
              stopGateCam();
              el('gate-verify-form').dispatchEvent(new Event('submit'));
              return;
            }
          }
          scanRaf = window.requestAnimationFrame(tickScan);
        };
        scanRaf = window.requestAnimationFrame(tickScan);
      } catch {
        showToast('Could not access camera. Allow camera permission in browser settings.', true);
      }
    });

    checkAuthAndLoad().then(() => {
      const pScan = new URLSearchParams(window.location.search).get('scan');
      if (pScan && !el('admin-dashboard-view').hidden) {
        document.querySelector('.admin-tabs [data-tab="gate"]')?.click();
        el('gate-token-input').value = pScan;
        el('gate-verify-form').dispatchEvent(new Event('submit'));
      }
    });
  });
})();
