/**
 * NAISSANCE 2027 — Cloudflare Workers + Cloudflare D1 (SQLite) + Optional R2 Backend
 * Serves static frontend assets via env.ASSETS and implements the full Option 2 API.
 */
import QRCode from 'qrcode';

const encoder = new TextEncoder();

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toCsvCell(val) {
  const s = String(val ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildExcelXls(sheetTitle, headers, rows) {
  const th = headers
    .map(
      (h) =>
        `<th style="background:#1c1317;color:#ffb606;font-weight:bold;border:1px solid #442b1c;padding:6px 10px;">${escapeHtml(h)}</th>`,
    )
    .join('');
  const body = rows
    .map(
      (row) =>
        `<tr>${row
          .map((cell) => {
            const raw = String(cell ?? '');
            const isNum = /^\d+(\.\d+)?$/.test(raw) && raw.length <= 7;
            const style = isNum
              ? 'border:1px solid #d6c7b4;padding:5px 8px;'
              : 'border:1px solid #d6c7b4;padding:5px 8px;mso-number-format:"\\@";';
            return `<td style="${style}">${escapeHtml(raw)}</td>`;
          })
          .join('')}</tr>`,
    )
    .join('');

  return `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${escapeHtml(sheetTitle.slice(0, 30))}</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head>
<body><table border="1" cellspacing="0" cellpadding="4"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></body></html>`;
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualStr(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function createSessionToken(secret) {
  const exp = Date.now() + 1000 * 60 * 60 * 12;
  const nonce = crypto.randomUUID().slice(0, 12);
  const payload = `${exp}.${nonce}`;
  const sig = await hmacHex(secret, payload);
  return `${payload}.${sig}`;
}

async function verifySessionToken(token, secret) {
  if (!token) return false;
  const parts = String(token).split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = await hmacHex(secret, `${expStr}.${nonce}`);
  return timingSafeEqualStr(sig, expected);
}

async function signEntryToken(refId, eventId, secret) {
  const sig = (await hmacHex(secret, `${refId}|${eventId}`)).slice(0, 12).toUpperCase();
  return `NAIS27:${refId}:${eventId.toUpperCase()}:${sig}`;
}

async function verifyEntryToken(token, secret) {
  const parts = String(token || '').trim().split(':');
  if (parts.length !== 4 || parts[0] !== 'NAIS27') return { valid: false };
  const [, refId, eventUpper, sig] = parts;
  const expected = (await signEntryToken(refId, eventUpper.toLowerCase(), secret)).split(':')[3];
  return { valid: timingSafeEqualStr(sig, expected), refId, eventId: eventUpper.toLowerCase() };
}

function parseCookies(req) {
  const header = req.headers.get('Cookie') || '';
  const out = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim());
  }
  return out;
}

async function generateQrDataUrl(text) {
  const svg = await QRCode.toString(String(text), {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 320,
    color: { dark: '#140c08', light: '#ffffff' },
  });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildUpiUri({ vpa, payeeName, amount, note }) {
  const params = new URLSearchParams({
    pa: String(vpa || '').trim(),
    pn: String(payeeName || 'NAISSANCE 2027').trim(),
    am: Math.max(0, Number(amount) || 0).toFixed(2),
    cu: 'INR',
    tn: String(note || 'NAISSANCE 2027').trim().slice(0, 60),
  });
  return `upi://pay?${params.toString()}`;
}

async function getSettingsMap(db) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const r of results || []) map[r.key] = r.value;
  return map;
}

async function formatEventRow(db, row) {
  const active = await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM registrations WHERE event_id = ? AND registration_type != 'CONTINGENT' AND payment_status IN ('PENDING_VERIFICATION', 'PAID')`,
    )
    .bind(row.id)
    .first();
  const paid = await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM registrations WHERE event_id = ? AND registration_type != 'CONTINGENT' AND payment_status = 'PAID'`,
    )
    .bind(row.id)
    .first();
  let regCount = active?.cnt || 0;
  let paidCount = paid?.cnt || 0;

  const { results: contingentRows } = await db
    .prepare(
      `SELECT payment_status, contingent_events_json FROM registrations WHERE registration_type = 'CONTINGENT' AND payment_status IN ('PENDING_VERIFICATION', 'PAID')`,
    )
    .all();
  for (const cr of contingentRows || []) {
    try {
      const items = JSON.parse(cr.contingent_events_json || '[]');
      const hit = items.find((x) => x.event_id === row.id);
      if (hit) {
        const cnt = Math.max(1, Number(hit.team_count) || 1);
        regCount += cnt;
        if (cr.payment_status === 'PAID') paidCount += cnt;
      }
    } catch {}
  }

  return {
    ...row,
    coordinators: JSON.parse(row.coordinators_json || '[]'),
    registered_count: regCount,
    paid_count: paidCount,
    slots_remaining: Math.max(0, row.max_slots - regCount),
    total_prize_pool: row.prize_winner + row.prize_runner + row.prize_second_runner + row.prize_third_runner,
  };
}

async function getRegWithMembers(db, reg) {
  if (!reg) return null;
  const { results } = await db
    .prepare('SELECT id, member_order, name, college_year, is_leader FROM team_members WHERE registration_id = ? ORDER BY member_order ASC')
    .bind(reg.id)
    .all();
  let contingentEvents = [];
  try {
    contingentEvents = JSON.parse(reg.contingent_events_json || '[]');
  } catch {}
  return {
    ...reg,
    registration_type: reg.registration_type || 'TEAM',
    contingent_events: contingentEvents,
    members: results || [],
  };
}

function buildConfirmationHtml({ registration, members, settings }) {
  const memberRows = members
    .map(
      (m, idx) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #2b211c;color:#f7f1e8;">${idx + 1}. ${escapeHtml(m.name)}${
          m.is_leader ? ' <strong>[LEADER]</strong>' : ''
        }</td><td style="padding:8px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.college_year)}</td></tr>`,
    )
    .join('');

  return `<div style="background:#0a0709;padding:24px;font-family:Arial,sans-serif;color:#f7f1e8;">
    <div style="max-width:600px;margin:0 auto;background:#140e11;border:1px solid #442b1c;border-top:4px solid #ffb606;border-radius:14px;padding:24px;">
      <p style="color:#ffb606;font-size:12px;text-transform:uppercase;letter-spacing:0.12em;">SDMIMD Mysuru · Official Entry Pass</p>
      <h1 style="margin:4px 0 12px;color:#ffffff;">NAISSANCE 2027 — the IGNITE: Beyond Business</h1>
      <p>Dear <strong>${escapeHtml(registration.contact_name)}</strong>, your registration for <strong>${escapeHtml(registration.event_name)}</strong> is <strong>CONFIRMED</strong>.</p>
      <div style="background:#1c1317;border:1px solid #493022;border-radius:10px;padding:16px;text-align:center;margin:16px 0;">
        <div style="color:#ffb606;font-size:12px;">PASS REFERENCE ID</div>
        <div style="font-size:24px;font-weight:bold;margin:4px 0;">${escapeHtml(registration.ref_id)}</div>
        <div style="font-size:12px;color:#d6c7b4;">Token: <code>${escapeHtml(registration.entry_token)}</code></div>
      </div>
      <table style="width:100%;border-collapse:collapse;">${memberRows}</table>
      <p style="margin-top:16px;font-size:13px;color:#d6c7b4;">Report before <strong>${escapeHtml(settings.reporting_time)}</strong> (${escapeHtml(settings.fest_dates)}) at ${escapeHtml(settings.venue_address)}.</p>
    </div>
  </div>`;
}

async function syncAppsScript(env, payload) {
  if (!env.APPS_SCRIPT_WEBHOOK_URL) return { status: 'NOT_CONFIGURED' };
  try {
    const resp = await fetch(env.APPS_SCRIPT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.APPS_SCRIPT_SECRET || '', ...payload }),
    });
    const d = await resp.json().catch(() => ({}));
    return { status: d.ok ? d.email_status || 'SYNCED' : 'ERROR' };
  } catch (err) {
    return { status: 'ERROR', error: err.message };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const db = env.DB;
    const adminPasscode = env.ADMIN_PASSCODE || 'NAISSANCE2027';
    const appSecret = env.APP_SECRET || 'sdmimd-naissance-2027-secret';

    if (pathname === '/api/public/bootstrap' && request.method === 'GET') {
      const settings = await getSettingsMap(db);
      if (env.UPI_VPA && !settings.upi_vpa) settings.upi_vpa = env.UPI_VPA;
      if (env.UPI_PAYEE_NAME && !settings.upi_payee_name) settings.upi_payee_name = env.UPI_PAYEE_NAME;

      const { results: evRows } = await db.prepare('SELECT * FROM events ORDER BY sort_order ASC').all();
      const events = await Promise.all((evRows || []).map((r) => formatEventRow(db, r)));
      const paidTeams = await db.prepare(`SELECT COUNT(*) AS c FROM registrations WHERE payment_status = 'PAID'`).first();
      const paidMembers = await db
        .prepare(`SELECT COALESCE(SUM(member_count), 0) AS s FROM registrations WHERE payment_status = 'PAID'`)
        .first();
      const venueQrDataUrl = await generateQrDataUrl(settings.venue_maps_url || 'https://www.sdmimd.ac.in/');

      return json({
        ok: true,
        settings,
        events,
        stats: {
          total_events: events.length,
          confirmed_teams: paidTeams?.c || 0,
          total_participants: paidMembers?.s || 0,
        },
        venueQrDataUrl,
      });
    }

    if (pathname === '/api/public/upi-qr' && request.method === 'GET') {
      const settings = await getSettingsMap(db);
      const amount = Math.max(0, Math.round(Number(url.searchParams.get('amount') || 0)));
      const note = String(url.searchParams.get('ref') || 'NAISSANCE 2027').trim().slice(0, 60);
      const upiUri = buildUpiUri({
        vpa: settings.upi_vpa,
        payeeName: settings.upi_payee_name,
        amount,
        note,
      });
      const upiQrDataUrl = await generateQrDataUrl(upiUri);
      return json({ ok: true, amount, upi_uri: upiUri, upi_qr_data_url: upiQrDataUrl });
    }

    if (pathname === '/api/registrations/contingent/initiate' && request.method === 'POST') {
      const body = await request.json();
      if (body.website_trap) return json({ ok: false, error: 'Invalid submission.' }, 400);

      const contactName = String(body.contact_name || '').trim();
      const phone = String(body.phone || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const collegeName = String(body.college_name || '').trim();
      const degreeLevel = String(body.degree_level || 'MIXED').trim().toUpperCase();
      const teamName = String(body.team_name || '').trim() || `${collegeName} Contingent`;
      const delegationNotes = String(body.delegation_notes || '').trim().slice(0, 500);
      const selectedRaw = Array.isArray(body.selected_events) ? body.selected_events : [];

      if (contactName.length < 2) return json({ ok: false, error: 'Contingent Head full name required.' }, 400);
      if (phone.replace(/\D/g, '').length < 10) return json({ ok: false, error: 'Valid phone number required.' }, 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ ok: false, error: 'Valid email required.' }, 400);
      if (collegeName.length < 2) return json({ ok: false, error: 'College name required.' }, 400);
      if (!['PG', 'UG', 'MIXED'].includes(degreeLevel)) return json({ ok: false, error: 'Choose PG, UG, or MIXED contingent.' }, 400);
      if (selectedRaw.length === 0) return json({ ok: false, error: 'Select at least one arena for your contingent.' }, 400);

      const resolvedItems = [];
      const contingentMembers = [];
      let standardTotal = 0;
      let totalTeams = 0;

      for (const item of selectedRaw) {
        const evId = String(item?.event_id || '').trim();
        const teamCount = Math.max(1, Math.min(20, Number.parseInt(item?.team_count, 10) || 1));
        const evRow = await db.prepare('SELECT * FROM events WHERE id = ?').bind(evId).first();
        if (!evRow) return json({ ok: false, error: `Invalid arena "${evId}".` }, 404);
        const ev = await formatEventRow(db, evRow);
        if (!ev.is_open) return json({ ok: false, error: `Registrations for ${ev.name} are closed.` }, 400);
        if (ev.slots_remaining < teamCount) {
          return json({ ok: false, error: `Only ${ev.slots_remaining} slot(s) remaining in ${ev.name}.` }, 400);
        }
        if (degreeLevel === 'UG' && ev.eligibility === 'PG') {
          return json({ ok: false, error: `${ev.name} is PG-only. Switch Contingent Type to PG or Mixed.` }, 400);
        }

        const validatedTeams = [];
        if (Array.isArray(item.teams) && item.teams.length > 0) {
          if (item.teams.length !== teamCount) {
            return json({ ok: false, error: `Please complete all ${teamCount} team(s) for ${ev.name}.` }, 400);
          }
          for (let tIdx = 0; tIdx < item.teams.length; tIdx++) {
            const tObj = item.teams[tIdx] || {};
            const tName = String(tObj.team_name || '').trim() || `${teamName} - ${ev.name} #${tIdx + 1}`;
            const tMembers = Array.isArray(tObj.members) ? tObj.members : [];
            const tLeaderIdx = Number.parseInt(tObj.leader_index, 10) || 0;
            if (tMembers.length < ev.min_members || tMembers.length > ev.max_members) {
              return json({ ok: false, error: `${ev.name} Team #${tIdx + 1} requires ${ev.min_members} member(s).` }, 400);
            }
            const cleaned = [];
            for (let mIdx = 0; mIdx < tMembers.length; mIdx++) {
              const mName = String(tMembers[mIdx]?.name || '').trim();
              const mYear = String(tMembers[mIdx]?.college_year || '').trim();
              if (mName.length < 2 || !mYear) {
                return json({ ok: false, error: `Enter name and college year for ${ev.name} Team #${tIdx + 1} Member #${mIdx + 1}.` }, 400);
              }
              const isLead = mIdx === tLeaderIdx ? 1 : 0;
              cleaned.push({ name: mName, college_year: mYear, is_leader: isLead });
              contingentMembers.push({
                member_order: contingentMembers.length + 1,
                name: mName,
                college_year: `[${ev.name} · ${tName}] ${mYear}`,
                is_leader: isLead,
              });
            }
            if (cleaned.filter((m) => m.is_leader === 1).length !== 1) {
              return json({ ok: false, error: `Select one Team Leader for ${ev.name} Team #${tIdx + 1}.` }, 400);
            }
            validatedTeams.push({ team_name: tName, members: cleaned });
          }
        }

        const subtotal = ev.team_fee * teamCount;
        standardTotal += subtotal;
        totalTeams += teamCount;
        resolvedItems.push({
          event_id: ev.id,
          event_name: ev.name,
          subtitle: ev.subtitle,
          team_fee: ev.team_fee,
          team_count: teamCount,
          subtotal,
          teams: validatedTeams,
        });
      }

      const totalMembersCount = contingentMembers.length || totalTeams;
      const summaryName = `CONTINGENT (${resolvedItems.length} Arena${resolvedItems.length > 1 ? 's' : ''} · ${totalTeams} Team${totalTeams > 1 ? 's' : ''}): ${resolvedItems
        .map((x) => `${x.event_name} ×${x.team_count}`)
        .join(', ')}`.slice(0, 220);

      const refId = `NAIS-2027-${Math.floor(1000 + Math.random() * 9000)}`;
      const now = new Date().toISOString();
      const inserted = await db
        .prepare(
          `INSERT INTO registrations (
            ref_id, event_id, event_name, team_name, contact_name, phone, email,
            college_name, degree_level, member_count, standard_fee, expected_amount,
            is_bulk_payment, bulk_note, registration_type, contingent_events_json,
            payment_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'CONTINGENT', ?, 'DRAFT', ?, ?)`,
        )
        .bind(
          refId,
          resolvedItems[0].event_id,
          summaryName,
          teamName,
          contactName,
          phone,
          email,
          collegeName,
          degreeLevel,
          totalMembersCount,
          standardTotal,
          standardTotal,
          delegationNotes,
          JSON.stringify(resolvedItems),
          now,
          now,
        )
        .run();

      const regId = inserted.meta.last_row_id;
      if (contingentMembers.length > 0) {
        for (const m of contingentMembers) {
          await db
            .prepare('INSERT INTO team_members (registration_id, member_order, name, college_year, is_leader) VALUES (?, ?, ?, ?, ?)')
            .bind(regId, m.member_order, m.name, m.college_year, m.is_leader)
            .run();
        }
      } else {
        await db
          .prepare('INSERT INTO team_members (registration_id, member_order, name, college_year, is_leader) VALUES (?, 1, ?, ?, 1)')
          .bind(regId, contactName, `${degreeLevel} Contingent Head (${totalTeams} teams)`)
          .run();
      }

      const settings = await getSettingsMap(db);
      const upiUri = buildUpiUri({
        vpa: settings.upi_vpa,
        payeeName: settings.upi_payee_name,
        amount: standardTotal,
        note: refId,
      });
      const upiQrDataUrl = standardTotal > 0 ? await generateQrDataUrl(upiUri) : null;

      return json(
        {
          ok: true,
          registration_type: 'CONTINGENT',
          ref_id: refId,
          event_name: summaryName,
          team_name: teamName,
          selected_events: resolvedItems,
          total_teams: totalTeams,
          standard_fee: standardTotal,
          expected_amount: standardTotal,
          upi_vpa: settings.upi_vpa,
          upi_payee_name: settings.upi_payee_name,
          upi_uri: upiUri,
          upi_qr_data_url: upiQrDataUrl,
        },
        201,
      );
    }

    if (pathname === '/api/registrations/initiate' && request.method === 'POST') {
      const body = await request.json();
      if (body.website_trap) return json({ ok: false, error: 'Invalid submission.' }, 400);

      const evRow = await db.prepare('SELECT * FROM events WHERE id = ?').bind(String(body.event_id || '').trim()).first();
      if (!evRow) return json({ ok: false, error: 'Please select a valid NAISSANCE event.' }, 404);
      const ev = await formatEventRow(db, evRow);
      if (!ev.is_open) return json({ ok: false, error: `Registrations for ${ev.name} are closed.` }, 400);
      if (ev.slots_remaining <= 0) return json({ ok: false, error: `Slots for ${ev.name} are full.` }, 400);

      const contactName = String(body.contact_name || '').trim();
      const phone = String(body.phone || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const collegeName = String(body.college_name || '').trim();
      const degreeLevel = String(body.degree_level || '').trim().toUpperCase();
      const teamName = String(body.team_name || '').trim() || (ev.max_members === 1 ? `${contactName} (Solo)` : '');
      const memberCount = Number.parseInt(body.member_count, 10);
      const membersInput = Array.isArray(body.members) ? body.members : [];
      const leaderIndex = Number.parseInt(body.leader_index, 10);

      if (contactName.length < 2) return json({ ok: false, error: 'Primary contact name required.' }, 400);
      if (phone.replace(/\D/g, '').length < 10) return json({ ok: false, error: 'Valid phone number required.' }, 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ ok: false, error: 'Valid email required.' }, 400);
      if (collegeName.length < 2) return json({ ok: false, error: 'College name required.' }, 400);
      if (degreeLevel !== 'PG' && degreeLevel !== 'UG') return json({ ok: false, error: 'Choose PG or UG.' }, 400);
      if (ev.eligibility === 'PG' && degreeLevel !== 'PG') {
        return json({ ok: false, error: `${ev.name} is open exclusively to Postgraduate (PG) students.` }, 400);
      }
      if (!Number.isInteger(memberCount) || memberCount < ev.min_members || memberCount > ev.max_members) {
        return json({ ok: false, error: `Invalid team size for ${ev.name}.` }, 400);
      }
      if (membersInput.length !== memberCount) return json({ ok: false, error: 'Complete all team member details.' }, 400);

      const cleanedMembers = membersInput.map((m, i) => ({
        member_order: i + 1,
        name: String(m?.name || '').trim(),
        college_year: String(m?.college_year || '').trim(),
        is_leader: i === leaderIndex ? 1 : 0,
      }));
      if (cleanedMembers.some((m) => m.name.length < 2 || !m.college_year)) {
        return json({ ok: false, error: 'Every team member needs a full name and college year.' }, 400);
      }
      if (cleanedMembers.filter((m) => m.is_leader === 1).length !== 1) {
        return json({ ok: false, error: 'Select exactly one Team Leader.' }, 400);
      }

      const refId = `NAIS-2027-${Math.floor(1000 + Math.random() * 9000)}`;
      const now = new Date().toISOString();
      const inserted = await db
        .prepare(
          `INSERT INTO registrations (
            ref_id, event_id, event_name, team_name, contact_name, phone, email,
            college_name, degree_level, member_count, standard_fee, expected_amount,
            payment_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
        )
        .bind(
          refId,
          ev.id,
          `${ev.name} (${ev.subtitle})`,
          teamName,
          contactName,
          phone,
          email,
          collegeName,
          degreeLevel,
          memberCount,
          ev.team_fee,
          ev.team_fee,
          now,
          now,
        )
        .run();

      const regId = inserted.meta.last_row_id;
      for (const m of cleanedMembers) {
        await db
          .prepare('INSERT INTO team_members (registration_id, member_order, name, college_year, is_leader) VALUES (?, ?, ?, ?, ?)')
          .bind(regId, m.member_order, m.name, m.college_year, m.is_leader)
          .run();
      }

      const settings = await getSettingsMap(db);
      const upiUri = buildUpiUri({
        vpa: settings.upi_vpa,
        payeeName: settings.upi_payee_name,
        amount: ev.team_fee,
        note: refId,
      });
      const upiQrDataUrl = ev.team_fee > 0 ? await generateQrDataUrl(upiUri) : null;

      return json(
        {
          ok: true,
          ref_id: refId,
          event_name: `${ev.name} (${ev.subtitle})`,
          team_name: teamName,
          standard_fee: ev.team_fee,
          expected_amount: ev.team_fee,
          upi_vpa: settings.upi_vpa,
          upi_payee_name: settings.upi_payee_name,
          upi_uri: upiUri,
          upi_qr_data_url: upiQrDataUrl,
        },
        201,
      );
    }

    if (pathname === '/api/registrations/submit-payment' && request.method === 'POST') {
      const body = await request.json();
      const refId = String(body.ref_id || '').trim().toUpperCase();
      const reg = await db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').bind(refId).first();
      if (!reg) return json({ ok: false, error: 'Registration draft not found.' }, 404);
      if (reg.payment_status === 'PAID') return json({ ok: false, error: 'Already verified and PAID.' }, 400);

      const isBulk = body.is_bulk_payment ? 1 : 0;
      const bulkNote = String(body.bulk_note || '').trim().slice(0, 240);
      const utrClean = String(body.utr_number || '').trim().replace(/\s+/g, '').toUpperCase();
      const claimedAmount =
        body.claimed_amount !== undefined && body.claimed_amount !== ''
          ? Math.max(0, Math.round(Number(body.claimed_amount)))
          : reg.expected_amount;

      if (reg.expected_amount > 0 && (utrClean.length < 6 || !/^[A-Z0-9_-]+$/.test(utrClean))) {
        return json({ ok: false, error: 'Enter a valid UPI Transaction / UTR ID.' }, 400);
      }
      if (isBulk && bulkNote.length < 4) {
        return json({ ok: false, error: 'Please add a coordinator note for bulk / negotiated payment.' }, 400);
      }
      if (reg.expected_amount > 0 && !isBulk) {
        const dup = await db
          .prepare(
            `SELECT ref_id FROM registrations WHERE UPPER(utr_number) = ? AND payment_status != 'REJECTED' AND is_bulk_payment = 0 AND id != ?`,
          )
          .bind(utrClean, reg.id)
          .first();
        if (dup) {
          return json(
            { ok: false, error: `UTR ${utrClean} is already linked to ${dup.ref_id}. Enable Bulk Transfer if sharing one UTR.` },
            409,
          );
        }
      }

      let screenshotStored = reg.screenshot_data || '';
      if (body.screenshot_data_url) {
        const match = String(body.screenshot_data_url).match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!match) return json({ ok: false, error: 'Screenshot must be PNG, JPG, or WEBP.' }, 400);
        if (env.UPLOADS) {
          const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
          const bin = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
          const key = `${reg.ref_id}.${ext}`;
          await env.UPLOADS.put(key, bin, { httpMetadata: { contentType: match[1] } });
          screenshotStored = `r2:${key}`;
        } else {
          screenshotStored = String(body.screenshot_data_url).slice(0, 600000);
        }
      }

      const now = new Date().toISOString();
      await db
        .prepare(
          `UPDATE registrations SET utr_number = ?, claimed_amount = ?, is_bulk_payment = ?, bulk_note = ?, screenshot_data = ?, payment_status = 'PENDING_VERIFICATION', updated_at = ? WHERE id = ?`,
        )
        .bind(utrClean, claimedAmount, isBulk, bulkNote, screenshotStored, now, reg.id)
        .run();

      const full = await getRegWithMembers(db, await db.prepare('SELECT * FROM registrations WHERE id = ?').bind(reg.id).first());
      await syncAppsScript(env, { action: 'sync_registration', registration: full });

      return json({
        ok: true,
        ref_id: reg.ref_id,
        payment_status: 'PENDING_VERIFICATION',
        utr_number: utrClean,
        claimed_amount: claimedAmount,
      });
    }

    if (pathname === '/api/registrations/track' && request.method === 'GET') {
      const ref = String(url.searchParams.get('ref') || '').trim().toUpperCase();
      const contact = String(url.searchParams.get('contact') || '').trim();
      const reg = await db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').bind(ref).first();
      if (!reg) return json({ ok: false, error: `No registration found for "${ref}".` }, 404);

      const cLower = contact.toLowerCase();
      const cDigits = contact.replace(/\D/g, '');
      const rDigits = reg.phone.replace(/\D/g, '');
      if (cLower !== reg.email.toLowerCase() && !(cDigits.length >= 4 && rDigits.endsWith(cDigits))) {
        return json({ ok: false, error: 'Contact email or phone does not match this Reference ID.' }, 403);
      }

      const full = await getRegWithMembers(db, reg);
      const settings = await getSettingsMap(db);
      const entryQrDataUrl =
        full.payment_status === 'PAID' && full.entry_token ? await generateQrDataUrl(full.entry_token) : null;

      return json({
        ok: true,
        registration: { ...full, entry_qr_data_url: entryQrDataUrl },
        venue: {
          dates: settings.fest_dates,
          reporting_time: settings.reporting_time,
          address: settings.venue_address,
          maps_url: settings.venue_maps_url,
        },
      });
    }

    /* ---------------- ADMIN AUTH & ROUTES ---------------- */
    if (pathname === '/api/admin/login' && request.method === 'POST') {
      const body = await request.json();
      if (!timingSafeEqualStr(String(body.passcode || ''), adminPasscode)) {
        return json({ ok: false, error: 'Incorrect organizer passcode.' }, 401);
      }
      const token = await createSessionToken(appSecret);
      return json({ ok: true }, 200, {
        'Set-Cookie': `naissance_admin=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=43200`,
      });
    }

    if (pathname === '/api/admin/logout' && request.method === 'POST') {
      return json({ ok: true }, 200, { 'Set-Cookie': 'naissance_admin=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0' });
    }

    if (pathname === '/api/admin/me' && request.method === 'GET') {
      const cookies = parseCookies(request);
      return json({ ok: true, authenticated: await verifySessionToken(cookies.naissance_admin, appSecret) });
    }

    if (pathname.startsWith('/api/admin/')) {
      const cookies = parseCookies(request);
      if (!(await verifySessionToken(cookies.naissance_admin, appSecret))) {
        return json({ ok: false, error: 'Organizer login required.' }, 401);
      }

      if (pathname === '/api/admin/dashboard' && request.method === 'GET') {
        const settings = await getSettingsMap(db);
        const { results: evRows } = await db.prepare('SELECT * FROM events ORDER BY sort_order ASC').all();
        const events = await Promise.all((evRows || []).map((r) => formatEventRow(db, r)));
        const { results: regRows } = await db
          .prepare(`SELECT * FROM registrations WHERE payment_status != 'DRAFT' ORDER BY created_at DESC`)
          .all();
        const registrations = await Promise.all((regRows || []).map((r) => getRegWithMembers(db, r)));
        const { results: outbox } = await db
          .prepare('SELECT id, ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at FROM email_outbox ORDER BY id DESC LIMIT 100')
          .all();

        const kpis = {
          total_submitted: registrations.length,
          pending_count: registrations.filter((r) => r.payment_status === 'PENDING_VERIFICATION').length,
          paid_count: registrations.filter((r) => r.payment_status === 'PAID').length,
          rejected_count: registrations.filter((r) => r.payment_status === 'REJECTED').length,
          checked_in_count: registrations.filter((r) => r.checked_in === 1).length,
          total_participants_paid: registrations
            .filter((r) => r.payment_status === 'PAID')
            .reduce((a, r) => a + r.member_count, 0),
          verified_revenue: registrations
            .filter((r) => r.payment_status === 'PAID')
            .reduce((a, r) => a + Number(r.claimed_amount ?? r.expected_amount ?? 0), 0),
          pending_revenue: registrations
            .filter((r) => r.payment_status === 'PENDING_VERIFICATION')
            .reduce((a, r) => a + Number(r.claimed_amount ?? r.expected_amount ?? 0), 0),
        };
        return json({ ok: true, settings, events, registrations, outbox: outbox || [], kpis });
      }

      const approveMatch = pathname.match(/^\/api\/admin\/registrations\/([^/]+)\/approve$/);
      if (approveMatch && request.method === 'POST') {
        const refId = decodeURIComponent(approveMatch[1]).toUpperCase();
        const reg = await db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').bind(refId).first();
        if (!reg) return json({ ok: false, error: 'Registration not found.' }, 404);
        const body = await request.json().catch(() => ({}));
        const now = new Date().toISOString();
        const token = reg.entry_token || (await signEntryToken(reg.ref_id, reg.event_id, appSecret));
        const finalFee =
          body.custom_fee !== undefined && body.custom_fee !== ''
            ? Math.max(0, Math.round(Number(body.custom_fee)))
            : Number(reg.claimed_amount ?? reg.expected_amount);
        const note = body.admin_note !== undefined ? String(body.admin_note).trim() : reg.admin_note || '';

        await db
          .prepare(
            `UPDATE registrations SET payment_status = 'PAID', claimed_amount = ?, entry_token = ?, admin_note = ?, approved_at = COALESCE(approved_at, ?), updated_at = ? WHERE id = ?`,
          )
          .bind(finalFee, token, note, now, now, reg.id)
          .run();

        const updated = await getRegWithMembers(db, await db.prepare('SELECT * FROM registrations WHERE id = ?').bind(reg.id).first());
        const settings = await getSettingsMap(db);
        const subject = `[NAISSANCE 2027 Confirmed] Entry Pass ${updated.ref_id} — ${updated.event_name}`;
        const htmlBody = buildConfirmationHtml({ registration: updated, members: updated.members, settings });
        const relay = await syncAppsScript(env, {
          action: 'approve_and_email',
          registration: updated,
          email_subject: subject,
          email_html: htmlBody,
        });
        await db
          .prepare(
            `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at) VALUES (?, ?, ?, ?, ?, '', ?)`,
          )
          .bind(updated.ref_id, updated.email, subject, htmlBody, relay.status || 'QUEUED_PREVIEW', now)
          .run();

        return json({ ok: true, registration: updated, emailResult: relay });
      }

      const rejectMatch = pathname.match(/^\/api\/admin\/registrations\/([^/]+)\/reject$/);
      if (rejectMatch && request.method === 'POST') {
        const refId = decodeURIComponent(rejectMatch[1]).toUpperCase();
        const body = await request.json().catch(() => ({}));
        await db
          .prepare(`UPDATE registrations SET payment_status = 'REJECTED', admin_note = ?, updated_at = ? WHERE UPPER(ref_id) = ?`)
          .bind(String(body.admin_note || 'UTR verification failed.'), new Date().toISOString(), refId)
          .run();
        return json({ ok: true, ref_id: refId, payment_status: 'REJECTED' });
      }

      const checkinMatch = pathname.match(/^\/api\/admin\/registrations\/([^/]+)\/checkin$/);
      if (checkinMatch && request.method === 'POST') {
        const refId = decodeURIComponent(checkinMatch[1]).toUpperCase();
        const reg = await db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').bind(refId).first();
        if (!reg || reg.payment_status !== 'PAID') return json({ ok: false, error: 'Only PAID passes can check in.' }, 400);
        const next = reg.checked_in ? 0 : 1;
        const now = next ? new Date().toISOString() : null;
        await db
          .prepare('UPDATE registrations SET checked_in = ?, checked_in_at = ?, updated_at = ? WHERE id = ?')
          .bind(next, now, new Date().toISOString(), reg.id)
          .run();
        return json({ ok: true, ref_id: reg.ref_id, checked_in: Boolean(next), checked_in_at: now });
      }

      if (pathname === '/api/admin/verify-qr' && request.method === 'POST') {
        const body = await request.json();
        const input = String(body.token_or_ref || '').trim();
        let ref = input.toUpperCase();
        let signatureVerified = false;
        if (input.startsWith('NAIS27:')) {
          const v = await verifyEntryToken(input, appSecret);
          if (!v.valid) return json({ ok: false, error: 'Invalid Entry QR signature.' }, 400);
          ref = v.refId;
          signatureVerified = true;
        }
        const reg = await db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').bind(ref).first();
        if (!reg || reg.payment_status !== 'PAID') return json({ ok: false, error: 'Pass not found or not PAID.' }, 400);
        return json({ ok: true, signature_verified: signatureVerified, registration: await getRegWithMembers(db, reg) });
      }

      if (pathname === '/api/admin/csv-match' && request.method === 'POST') {
        const body = await request.json();
        const lines = String(body.csv_text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const { results: pending } = await db
          .prepare(`SELECT * FROM registrations WHERE payment_status = 'PENDING_VERIFICATION' ORDER BY created_at ASC`)
          .all();
        const matches = [];
        for (const reg of pending || []) {
          const utr = String(reg.utr_number || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
          if (utr.length < 6) continue;
          for (let i = 0; i < lines.length; i++) {
            const up = lines[i].toUpperCase();
            if (up.includes(utr)) {
              const amt = String(reg.claimed_amount ?? reg.expected_amount);
              matches.push({
                ref_id: reg.ref_id,
                team_name: reg.team_name,
                event_name: reg.event_name,
                utr_number: reg.utr_number,
                claimed_amount: reg.claimed_amount ?? reg.expected_amount,
                amount_matched: up.includes(amt),
                csv_excerpt: lines[i].slice(0, 140),
              });
              break;
            }
          }
        }
        return json({ ok: true, total_lines_scanned: lines.length, matched_count: matches.length, matches });
      }

      if (pathname === '/api/admin/bulk-approve' && request.method === 'POST') {
        const body = await request.json();
        const refs = Array.isArray(body.ref_ids) ? body.ref_ids : [];
        const settings = await getSettingsMap(db);
        const approvedRefs = [];
        for (const rawRef of refs) {
          const reg = await db
            .prepare(`SELECT * FROM registrations WHERE UPPER(ref_id) = ? AND payment_status = 'PENDING_VERIFICATION'`)
            .bind(String(rawRef).toUpperCase())
            .first();
          if (!reg) continue;
          const now = new Date().toISOString();
          const token = reg.entry_token || (await signEntryToken(reg.ref_id, reg.event_id, appSecret));
          await db
            .prepare(
              `UPDATE registrations SET payment_status = 'PAID', claimed_amount = COALESCE(claimed_amount, expected_amount), entry_token = ?, admin_note = ?, approved_at = COALESCE(approved_at, ?), updated_at = ? WHERE id = ?`,
            )
            .bind(token, String(body.admin_note || 'Approved via Bank CSV UTR Auto-Match'), now, now, reg.id)
            .run();
          const updated = await getRegWithMembers(db, await db.prepare('SELECT * FROM registrations WHERE id = ?').bind(reg.id).first());
          const subject = `[NAISSANCE 2027 Confirmed] Entry Pass ${updated.ref_id} — ${updated.event_name}`;
          const htmlBody = buildConfirmationHtml({ registration: updated, members: updated.members, settings });
          const relay = await syncAppsScript(env, {
            action: 'approve_and_email',
            registration: updated,
            email_subject: subject,
            email_html: htmlBody,
          });
          await db
            .prepare(
              `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at) VALUES (?, ?, ?, ?, ?, '', ?)`,
            )
            .bind(updated.ref_id, updated.email, subject, htmlBody, relay.status || 'QUEUED_PREVIEW', now)
            .run();
          approvedRefs.push(updated.ref_id);
        }
        return json({ ok: true, approved_count: approvedRefs.length, approved_refs: approvedRefs });
      }

      const eventMatch = pathname.match(/^\/api\/admin\/events\/([^/]+)$/);
      if (eventMatch && request.method === 'POST') {
        const id = decodeURIComponent(eventMatch[1]);
        const body = await request.json();
        await db
          .prepare(`UPDATE events SET team_fee = ?, min_members = ?, max_members = ?, max_slots = ?, is_open = ? WHERE id = ?`)
          .bind(
            Math.max(0, Math.round(Number(body.team_fee))),
            Math.max(1, Math.round(Number(body.min_members))),
            Math.max(1, Math.round(Number(body.max_members))),
            Math.max(1, Math.round(Number(body.max_slots))),
            body.is_open ? 1 : 0,
            id,
          )
          .run();
        const updated = await formatEventRow(db, await db.prepare('SELECT * FROM events WHERE id = ?').bind(id).first());
        return json({ ok: true, event: updated });
      }

      if (pathname === '/api/admin/settings' && request.method === 'POST') {
        const body = await request.json();
        for (const k of ['upi_vpa', 'upi_payee_name']) {
          if (body[k]) {
            await db
              .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
              .bind(k, String(body[k]).trim())
              .run();
          }
        }
        return json({ ok: true, settings: await getSettingsMap(db) });
      }

      const shotMatch = pathname.match(/^\/api\/admin\/screenshot\/([^/]+)$/);
      if (shotMatch && request.method === 'GET') {
        const refId = decodeURIComponent(shotMatch[1]).toUpperCase();
        const reg = await db.prepare('SELECT screenshot_data FROM registrations WHERE UPPER(ref_id) = ?').bind(refId).first();
        if (!reg?.screenshot_data) return new Response('Not found', { status: 404 });
        if (reg.screenshot_data.startsWith('r2:') && env.UPLOADS) {
          const obj = await env.UPLOADS.get(reg.screenshot_data.slice(3));
          if (!obj) return new Response('Not found', { status: 404 });
          return new Response(obj.body, { headers: { 'Content-Type': obj.httpMetadata?.contentType || 'image/png' } });
        }
        if (reg.screenshot_data.startsWith('data:')) {
          const [meta, b64] = reg.screenshot_data.split(',');
          const mime = meta.slice(5).split(';')[0];
          const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          return new Response(bin, { headers: { 'Content-Type': mime } });
        }
        return new Response('Not found', { status: 404 });
      }

      if ((pathname === '/api/admin/export-teams.csv' || pathname === '/api/admin/export-participants.csv') && request.method === 'GET') {
        const statusFilter = url.searchParams.get('status');
        const eventFilter = url.searchParams.get('eventId');
        const catFilter = String(url.searchParams.get('category') || 'ALL').toUpperCase();
        const fmt = String(url.searchParams.get('format') || 'csv').toLowerCase();

        let sql = `SELECT * FROM registrations WHERE payment_status != 'DRAFT'`;
        const binds = [];
        if (statusFilter && statusFilter !== 'ALL') {
          sql += ' AND payment_status = ?';
          binds.push(statusFilter);
        }
        if (eventFilter && eventFilter !== 'ALL') {
          sql += ' AND event_id = ?';
          binds.push(eventFilter);
        }
        if (catFilter === 'PG') {
          sql += ` AND registration_type != 'CONTINGENT' AND degree_level = 'PG'`;
        } else if (catFilter === 'UG') {
          sql += ` AND registration_type != 'CONTINGENT' AND degree_level = 'UG'`;
        } else if (catFilter === 'CONTINGENT') {
          sql += ` AND registration_type = 'CONTINGENT'`;
        }
        sql += ' ORDER BY created_at DESC';

        const stmt = db.prepare(sql);
        const { results: rows } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
        const fullRows = await Promise.all((rows || []).map((r) => getRegWithMembers(db, r)));

        if (pathname === '/api/admin/export-participants.csv') {
          const header = ['Ref ID', 'Category', 'Status', 'Event', 'Team Name', 'Participant #', 'Name', 'College Year / Roster', 'Role', 'College', 'Degree', 'Phone', 'Email', 'Checked In'];
          const dataRows = [];
          for (const r of fullRows) {
            const cat = r.registration_type === 'CONTINGENT' ? 'CONTINGENT' : r.degree_level;
            r.members.forEach((m, i) => {
              dataRows.push([r.ref_id, cat, r.payment_status, r.event_name, r.team_name, i + 1, m.name, m.college_year, m.is_leader ? 'TEAM LEADER' : 'MEMBER', r.college_name, r.degree_level, r.phone, r.email, r.checked_in ? 'YES' : 'NO']);
            });
          }
          const prefix = catFilter === 'ALL' ? 'NAISSANCE-2027-Participants' : `NAISSANCE-2027-${catFilter}-Participants`;
          if (fmt === 'xls') {
            return new Response(buildExcelXls('Participants', header, dataRows), {
              headers: { 'Content-Type': 'application/vnd.ms-excel; charset=utf-8', 'Content-Disposition': `attachment; filename="${prefix}.xls"` },
            });
          }
          const lines = [header.map(toCsvCell).join(','), ...dataRows.map((dr) => dr.map(toCsvCell).join(','))];
          return new Response('\uFEFF' + lines.join('\r\n'), {
            headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${prefix}.csv"` },
          });
        }

        const header =
          catFilter === 'CONTINGENT'
            ? ['Ref ID', 'Status', 'Delegation Track', 'Contingent Name', 'College', 'Contingent Head', 'Phone', 'Email', 'Total Participants', 'Selected Events', 'Teams & Members Breakdown', 'Standard Fee', 'Amount Transferred', 'UTR', 'Note', 'Checked In']
            : ['Ref ID', 'Category', 'Status', 'Event', 'Team Name', 'College', 'Degree', 'Contact', 'Phone', 'Email', 'Members', 'Leader', 'M1', 'M1 Year', 'M2', 'M2 Year', 'M3', 'M3 Year', 'M4', 'M4 Year', 'M5', 'M5 Year', 'M6', 'M6 Year', 'Fee', 'Paid', 'UTR', 'Bulk', 'Note', 'Checked In'];

        const dataRows = [];
        for (const r of fullRows) {
          if (catFilter === 'CONTINGENT') {
            const rosterStr = r.members.map((m, idx) => `${idx + 1}. ${m.name} [${m.college_year}]${m.is_leader ? ' (Leader)' : ''}`).join(' | ');
            dataRows.push([r.ref_id, r.payment_status, r.degree_level, r.team_name, r.college_name, r.contact_name, r.phone, r.email, r.member_count, r.event_name, rosterStr, r.standard_fee, r.claimed_amount ?? r.expected_amount, r.utr_number || '', [r.bulk_note, r.admin_note].filter(Boolean).join(' / '), r.checked_in ? 'YES' : 'NO']);
          } else {
            const leader = r.members.find((m) => m.is_leader) || r.members[0];
            const mc = [];
            for (let i = 0; i < 6; i++) {
              mc.push(r.members[i]?.name || '', r.members[i]?.college_year || '');
            }
            dataRows.push([r.ref_id, r.registration_type === 'CONTINGENT' ? 'CONTINGENT' : r.degree_level, r.payment_status, r.event_name, r.team_name, r.college_name, r.degree_level, r.contact_name, r.phone, r.email, r.member_count, leader?.name || '', ...mc, r.standard_fee, r.claimed_amount ?? r.expected_amount, r.utr_number || '', r.is_bulk_payment ? 'YES' : 'NO', [r.bulk_note, r.admin_note].filter(Boolean).join(' / '), r.checked_in ? 'YES' : 'NO']);
          }
        }
        const prefix = catFilter === 'ALL' ? 'NAISSANCE-2027-Teams' : `NAISSANCE-2027-${catFilter}`;
        if (fmt === 'xls') {
          return new Response(buildExcelXls(catFilter === 'ALL' ? 'All Registrations' : `${catFilter} Registrations`, header, dataRows), {
            headers: { 'Content-Type': 'application/vnd.ms-excel; charset=utf-8', 'Content-Disposition': `attachment; filename="${prefix}.xls"` },
          });
        }
        const lines = [header.map(toCsvCell).join(','), ...dataRows.map((dr) => dr.map(toCsvCell).join(','))];
        return new Response('\uFEFF' + lines.join('\r\n'), {
          headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${prefix}.csv"` },
        });
      }
    }

    const assetResp = await env.ASSETS.fetch(request);
    if (assetResp.status === 404 && !pathname.includes('.')) {
      const htmlUrl = new URL(url);
      htmlUrl.pathname = pathname === '/' ? '/index.html' : `${pathname.replace(/\/+$/, '')}.html`;
      const fallback = await env.ASSETS.fetch(new Request(htmlUrl, request));
      if (fallback.status !== 404) return fallback;
    }
    return assetResp;
  },
};
