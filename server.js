import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  initDatabase,
  getSettingsMap,
  formatEventRow,
  generateUniqueRefId,
  signEntryToken,
  verifyEntryToken,
} from './db.js';
import {
  loadEnvFile,
  buildUpiUri,
  generateQrDataUrl,
  dispatchRegistrationReceivedEmail,
  dispatchConfirmationEmail,
  syncToAppsScript,
  extractBankCsvMatches,
  toCsvCell,
  buildExcelXls,
} from './lib/services.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnvFile(path.join(__dirname, '.env'));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 3_500_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Request payload too large.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload.'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function createSessionToken(secret) {
  const exp = Date.now() + 1000 * 60 * 60 * 12;
  const nonce = crypto.randomBytes(8).toString('hex');
  const payload = `${exp}.${nonce}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifySessionToken(token, secret) {
  if (!token) return false;
  const parts = String(token).split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${expStr}.${nonce}`).digest('hex');
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[^\d+]/g, '').trim();
}

function isValidPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

function normalizePhone10(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
}

function normalizePersonKey(name, college) {
  const n = String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const c = String(college || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return n && c ? `${n}|${c}` : '';
}

function getContingentPricingConfig() {
  const deadlineMs = Date.parse('2027-01-15T23:59:59+05:30');
  const isEarlyBird = Date.now() <= deadlineMs;
  const packageFee = isEarlyBird ? 5000 : 5500;
  return {
    contingent_early_bird_fee: 5000,
    contingent_regular_fee: 5500,
    early_bird_deadline: '2027-01-15',
    is_early_bird: isEarlyBird,
    current_package_fee: packageFee,
    total_events_required: 8,
  };
}

function buildEntryScanUrl(origin, entryToken) {
  if (!entryToken) return '';
  const base = origin || 'https://naissance-2027.pages.dev';
  return `${base}/admin?scan=${encodeURIComponent(entryToken)}`;
}

function extractTokenOrRef(rawInput) {
  let s = String(rawInput || '').trim();
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      const qScan = u.searchParams.get('scan');
      if (qScan) s = qScan.trim();
    } catch {}
  }
  return s;
}

function findActiveParticipantConflicts(db, { collegeName, candidates, checkEmail = '', checkContactPhone = '', excludeRegId = 0 }) {
  const seenLocalPhones = new Map();
  const seenLocalKeys = new Map();
  for (const cand of candidates) {
    const p10 = normalizePhone10(cand.phone);
    if (p10) {
      if (seenLocalPhones.has(p10)) {
        return `Duplicate participant phone "${cand.phone}" (${cand.name} and ${seenLocalPhones.get(p10)}). A student cannot register for multiple events.`;
      }
      seenLocalPhones.set(p10, cand.name);
    }
    const key = normalizePersonKey(cand.name, collegeName);
    if (key) {
      if (seenLocalKeys.has(key)) {
        return `Participant "${cand.name}" is listed multiple times. Each person may participate in only one event.`;
      }
      seenLocalKeys.set(key, cand.name);
    }
  }

  const activeRegs = db
    .prepare(
      `SELECT id, ref_id, event_name, phone, email, college_name, registration_type
       FROM registrations
       WHERE payment_status IN ('PENDING_VERIFICATION', 'PAID') AND id != ?`,
    )
    .all(excludeRegId || 0);

  if (checkEmail) {
    const emailMatch = activeRegs.find(
      (r) => r.registration_type !== 'CONTINGENT' && String(r.email || '').toLowerCase() === checkEmail.toLowerCase(),
    );
    if (emailMatch) {
      return `Email "${checkEmail}" is already registered under ${emailMatch.event_name} (${emailMatch.ref_id}). One person can participate in only one event.`;
    }
  }

  const contactP10 = normalizePhone10(checkContactPhone);
  if (contactP10) {
    const phoneMatch = activeRegs.find(
      (r) => r.registration_type !== 'CONTINGENT' && normalizePhone10(r.phone) === contactP10,
    );
    if (phoneMatch) {
      return `Contact phone "${checkContactPhone}" is already registered under ${phoneMatch.event_name} (${phoneMatch.ref_id}). One person can participate in only one event.`;
    }
  }

  const activeMembers = db
    .prepare(
      `SELECT tm.name, tm.phone, r.ref_id, r.event_name, r.college_name
       FROM team_members tm
       JOIN registrations r ON r.id = tm.registration_id
       WHERE r.payment_status IN ('PENDING_VERIFICATION', 'PAID') AND r.id != ?`,
    )
    .all(excludeRegId || 0);

  const phoneIndex = new Map();
  const keyIndex = new Map();
  for (const r of activeRegs) {
    if (r.registration_type !== 'CONTINGENT') {
      const rp = normalizePhone10(r.phone);
      if (rp) phoneIndex.set(rp, { ref_id: r.ref_id, event_name: r.event_name, name: r.email });
    }
  }
  for (const m of activeMembers) {
    const mp = normalizePhone10(m.phone);
    if (mp) phoneIndex.set(mp, { ref_id: m.ref_id, event_name: m.event_name, name: m.name });
    const mk = normalizePersonKey(m.name, m.college_name);
    if (mk) keyIndex.set(mk, { ref_id: m.ref_id, event_name: m.event_name, name: m.name });
  }

  for (const cand of candidates) {
    const p10 = normalizePhone10(cand.phone);
    if (p10 && phoneIndex.has(p10)) {
      const hit = phoneIndex.get(p10);
      return `Phone number ${cand.phone} (${cand.name}) is already registered in ${hit.event_name} (${hit.ref_id}). One person cannot register for multiple events.`;
    }
    const key = normalizePersonKey(cand.name, collegeName);
    if (key && keyIndex.has(key)) {
      const hit = keyIndex.get(key);
      return `${cand.name} from ${collegeName} is already registered in ${hit.event_name} (${hit.ref_id}). One person cannot register for multiple events.`;
    }
  }
  if (contactP10 && phoneIndex.has(contactP10)) {
    const hit = phoneIndex.get(contactP10);
    return `Contact phone "${checkContactPhone}" is already registered in ${hit.event_name} (${hit.ref_id}). One person cannot register for multiple events.`;
  }
  return null;
}

function getRegistrationWithMembers(db, regRow) {
  if (!regRow) return null;
  const members = db
    .prepare('SELECT id, member_order, name, phone, college_year, is_leader FROM team_members WHERE registration_id = ? ORDER BY member_order ASC')
    .all(regRow.id);
  let contingentEvents = [];
  try {
    contingentEvents = JSON.parse(regRow.contingent_events_json || '[]');
  } catch {}
  return {
    ...regRow,
    registration_type: regRow.registration_type || 'TEAM',
    contingent_events: contingentEvents,
    members,
  };
}

export function createAppServer(options = {}) {
  const publicDir = options.publicDir || path.join(__dirname, 'public');
  const uploadsDir = options.uploadsDir || path.join(__dirname, 'uploads');
  const dbPath = options.dbPath || path.join(__dirname, 'naissance.db');
  const adminPasscode = options.adminPasscode || process.env.ADMIN_PASSCODE || 'NAISSANCE2027';
  const appSecret = options.appSecret || process.env.APP_SECRET || 'sdmimd-naissance-2027-secret';

  fs.mkdirSync(uploadsDir, { recursive: true });

  const db = initDatabase(dbPath, {
    upiVpa: options.upiVpa || process.env.UPI_VPA,
    upiPayeeName: options.upiPayeeName || process.env.UPI_PAYEE_NAME,
  });

  function isAdminAuthenticated(req) {
    const cookies = parseCookies(req);
    return verifySessionToken(cookies.naissance_admin, appSecret);
  }

  async function approveRegistration(reg, { customFee, adminNote, origin } = {}) {
    const settings = getSettingsMap(db);
    const now = new Date().toISOString();
    const token = reg.entry_token || signEntryToken(reg.ref_id, reg.event_id, appSecret);
    const finalFee =
      customFee !== undefined && customFee !== null && customFee !== ''
        ? Math.max(0, Math.round(Number(customFee)))
        : Number(reg.claimed_amount ?? reg.expected_amount);

    const noteToStore =
      adminNote !== undefined && adminNote !== null ? String(adminNote).trim() : reg.admin_note || '';

    db.prepare(
      `UPDATE registrations
       SET payment_status = 'PAID',
           claimed_amount = ?,
           entry_token = ?,
           admin_note = ?,
           approved_at = COALESCE(approved_at, ?),
           updated_at = ?
       WHERE id = ?`,
    ).run(finalFee, token, noteToStore, now, now, reg.id);

    const updated = getRegistrationWithMembers(db, db.prepare('SELECT * FROM registrations WHERE id = ?').get(reg.id));
    const entryQrPayload = buildEntryScanUrl(origin, updated.entry_token);
    const entryQrDataUrl = await generateQrDataUrl(entryQrPayload, '#0e0708', '#ffffff');
    const emailResult = await dispatchConfirmationEmail({
      db,
      registration: updated,
      members: updated.members,
      settings,
      entryQrDataUrl,
    });

    return { registration: updated, entryQrDataUrl, emailResult };
  }

  const server = http.createServer(async (req, res) => {
    try {
      const origin = `http://${req.headers.host || 'localhost'}`;
      const reqUrl = new URL(req.url || '/', origin);
      const pathname = reqUrl.pathname;

      /* ---------------- PUBLIC API ROUTES ---------------- */
      if (pathname === '/api/public/bootstrap' && req.method === 'GET') {
        const settings = getSettingsMap(db);
        const eventRows = db.prepare('SELECT * FROM events ORDER BY sort_order ASC').all();
        const events = eventRows.map((row) => formatEventRow(row, db));
        const stats = {
          total_events: events.length,
          confirmed_teams: db.prepare(`SELECT COUNT(*) AS c FROM registrations WHERE payment_status = 'PAID'`).get().c,
          total_participants:
            db.prepare(`SELECT COALESCE(SUM(member_count), 0) AS s FROM registrations WHERE payment_status = 'PAID'`).get().s,
        };
        const venueQrDataUrl = await generateQrDataUrl(settings.venue_maps_url, '#140c08', '#ffffff');
        const pricing = getContingentPricingConfig();
        return sendJson(res, 200, { ok: true, settings, events, stats, pricing, venueQrDataUrl });
      }

      if (pathname === '/api/public/upi-qr' && req.method === 'GET') {
        const settings = getSettingsMap(db);
        const amount = Math.max(0, Math.round(Number(reqUrl.searchParams.get('amount') || 0)));
        const note = String(reqUrl.searchParams.get('ref') || 'NAISSANCE 2027').trim().slice(0, 60);
        const upiUri = buildUpiUri({
          vpa: settings.upi_vpa,
          payeeName: settings.upi_payee_name,
          amount,
          note,
        });
        const upiQrDataUrl = await generateQrDataUrl(upiUri, '#140c08', '#ffffff');
        return sendJson(res, 200, { ok: true, amount, upi_uri: upiUri, upi_qr_data_url: upiQrDataUrl });
      }

      if (pathname === '/api/registrations/contingent/initiate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (body.website_trap) return sendJson(res, 400, { ok: false, error: 'Invalid submission.' });

        const contactName = String(body.contact_name || '').trim();
        const phone = String(body.phone || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const collegeName = String(body.college_name || '').trim();
        const degreeLevel = String(body.degree_level || 'PG').trim().toUpperCase();
        const teamName = String(body.team_name || '').trim() || `${collegeName} Contingent`;
        const delegationNotes = String(body.delegation_notes || '').trim().slice(0, 500);
        const selectedRaw = Array.isArray(body.selected_events) ? body.selected_events : [];

        if (contactName.length < 2) return sendJson(res, 400, { ok: false, error: 'Contingent Head full name is required.' });
        if (!isValidPhone(phone)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid 10–15 digit phone number.' });
        if (!isValidEmail(email)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
        if (collegeName.length < 2) return sendJson(res, 400, { ok: false, error: 'College / institution name is required.' });
        if (degreeLevel !== 'PG') {
          return sendJson(res, 400, { ok: false, error: 'Contingent registration is exclusively open to Postgraduate (PG) delegations.' });
        }
        if (selectedRaw.length === 0) {
          return sendJson(res, 400, { ok: false, error: 'Please select at least one event for your contingent.' });
        }

        const resolvedItems = [];
        const contingentMembers = [];
        const seenEventIds = new Set();
        let standardTotal = 0;
        let totalTeams = 0;

        for (const item of selectedRaw) {
          const evId = String(item?.event_id || '').trim();
          if (seenEventIds.has(evId)) continue;
          seenEventIds.add(evId);
          const teamCount = Math.max(1, Math.min(20, Number.parseInt(item?.team_count, 10) || 1));
          const evRow = db.prepare('SELECT * FROM events WHERE id = ?').get(evId);
          if (!evRow) return sendJson(res, 404, { ok: false, error: `Unknown arena "${evId}".` });
          const ev = formatEventRow(evRow, db);
          if (ev.category !== 'management' || ev.eligibility !== 'PG') {
            return sendJson(res, 400, {
              ok: false,
              error: `${ev.name} is a Non-Academic event. PG Contingent covers only the 8 Academic events; please register separately for Non-Academic events.`,
            });
          }
          if (!ev.is_open) return sendJson(res, 400, { ok: false, error: `Registrations for ${ev.name} are closed.` });
          if (ev.slots_remaining < teamCount) {
            return sendJson(res, 400, { ok: false, error: `Only ${ev.slots_remaining} slot(s) remaining in ${ev.name}.` });
          }

          const validatedTeams = [];
          if (!Array.isArray(item.teams) || item.teams.length !== teamCount) {
            return sendJson(res, 400, { ok: false, error: `Please complete all ${teamCount} team(s) for ${ev.name}.` });
          }
          for (let tIdx = 0; tIdx < item.teams.length; tIdx++) {
            const tObj = item.teams[tIdx] || {};
            const tName = String(tObj.team_name || '').trim() || `${teamName} - ${ev.name} #${tIdx + 1}`;
            const tMembers = Array.isArray(tObj.members) ? tObj.members : [];
            const tLeaderIdx = Number.parseInt(tObj.leader_index, 10) || 0;
            if (tMembers.length < ev.min_members || tMembers.length > ev.max_members) {
              return sendJson(res, 400, {
                ok: false,
                error: `${ev.name} Team #${tIdx + 1} requires ${ev.min_members}${ev.min_members === ev.max_members ? '' : `–${ev.max_members}`} member(s).`,
              });
            }
            const cleaned = [];
            for (let mIdx = 0; mIdx < tMembers.length; mIdx++) {
              const mName = String(tMembers[mIdx]?.name || '').trim();
              const mPhone = String(tMembers[mIdx]?.phone || '').trim();
              const mYear = String(tMembers[mIdx]?.college_year || '').trim();
              if (mName.length < 2 || !isValidPhone(mPhone) || !mYear) {
                return sendJson(res, 400, {
                  ok: false,
                  error: `Enter full name, 10-digit phone number, and college year for ${ev.name} Team #${tIdx + 1} Member #${mIdx + 1}.`,
                });
              }
              const isLead = mIdx === tLeaderIdx ? 1 : 0;
              cleaned.push({ name: mName, phone: mPhone, college_year: mYear, is_leader: isLead });
              contingentMembers.push({
                member_order: contingentMembers.length + 1,
                name: mName,
                phone: mPhone,
                college_year: `[${ev.name} · ${tName}] ${mYear}`,
                is_leader: isLead,
              });
            }
            if (cleaned.filter((m) => m.is_leader === 1).length !== 1) {
              return sendJson(res, 400, { ok: false, error: `Select one Team Leader for ${ev.name} Team #${tIdx + 1}.` });
            }
            validatedTeams.push({ team_name: tName, members: cleaned });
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

        const conflict = findActiveParticipantConflicts(db, {
          collegeName,
          candidates: contingentMembers,
          excludeRegId: 0,
        });
        if (conflict) return sendJson(res, 409, { ok: false, error: conflict });

        const pricingCfg = getContingentPricingConfig();
        const isAllEvents = resolvedItems.length >= pricingCfg.total_events_required;
        const packagePayable = isAllEvents ? pricingCfg.current_package_fee : standardTotal;

        const totalMembersCount = contingentMembers.length || totalTeams;
        const summaryName = `CONTINGENT (${resolvedItems.length}/8 Academic · ${totalTeams} Team${totalTeams > 1 ? 's' : ''}): ${resolvedItems
          .map((x) => `${x.event_name} ×${x.team_count}`)
          .join(', ')}`.slice(0, 220);

        const refId = generateUniqueRefId(db);
        const now = new Date().toISOString();
        const info = db
          .prepare(
            `INSERT INTO registrations (
              ref_id, event_id, event_name, team_name, contact_name, phone, email,
              college_name, degree_level, member_count, standard_fee, expected_amount,
              is_bulk_payment, bulk_note, registration_type, contingent_events_json,
              payment_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'CONTINGENT', ?, 'DRAFT', ?, ?)`,
          )
          .run(
            refId,
            resolvedItems[0].event_id,
            summaryName,
            teamName,
            contactName,
            phone,
            email,
            collegeName,
            'PG',
            totalMembersCount,
            standardTotal,
            packagePayable,
            delegationNotes,
            JSON.stringify(resolvedItems),
            now,
            now,
          );

        const regId = info.lastInsertRowid;
        const insertMember = db.prepare(
          'INSERT INTO team_members (registration_id, member_order, name, phone, college_year, is_leader) VALUES (?, ?, ?, ?, ?, ?)',
        );
        for (const m of contingentMembers) {
          insertMember.run(regId, m.member_order, m.name, m.phone, m.college_year, m.is_leader);
        }

        const settings = getSettingsMap(db);
        const upiUri = buildUpiUri({
          vpa: settings.upi_vpa,
          payeeName: settings.upi_payee_name,
          amount: packagePayable,
          note: refId,
        });
        const upiQrDataUrl = packagePayable > 0 ? await generateQrDataUrl(upiUri, '#140c08', '#ffffff') : null;

        return sendJson(res, 201, {
          ok: true,
          registration_type: 'CONTINGENT',
          ref_id: refId,
          event_name: summaryName,
          team_name: teamName,
          selected_events: resolvedItems,
          total_teams: totalTeams,
          is_package_discount: isAllEvents,
          is_early_bird: pricingCfg.is_early_bird,
          package_fee: pricingCfg.current_package_fee,
          standard_fee: standardTotal,
          expected_amount: packagePayable,
          savings: isAllEvents ? Math.max(0, standardTotal - packagePayable) : 0,
          upi_vpa: settings.upi_vpa,
          upi_payee_name: settings.upi_payee_name,
          bank_account_name: settings.bank_account_name,
          bank_account_no: settings.bank_account_no,
          bank_branch: settings.bank_branch,
          bank_ifsc: settings.bank_ifsc,
          upi_uri: upiUri,
          upi_qr_data_url: upiQrDataUrl,
        });
      }

      if (pathname === '/api/registrations/initiate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (body.website_trap) {
          return sendJson(res, 400, { ok: false, error: 'Invalid submission.' });
        }

        const eventId = String(body.event_id || '').trim();
        const evRow = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
        if (!evRow) return sendJson(res, 404, { ok: false, error: 'Please select a valid NAISSANCE event.' });
        const ev = formatEventRow(evRow, db);
        if (!ev.is_open) return sendJson(res, 400, { ok: false, error: `Registrations for ${ev.name} are currently closed.` });
        if (ev.slots_remaining <= 0) {
          return sendJson(res, 400, { ok: false, error: `All slots for ${ev.name} are currently full.` });
        }

        const contactName = String(body.contact_name || '').trim();
        const phone = String(body.phone || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const collegeName = String(body.college_name || '').trim();
        const degreeLevel = String(body.degree_level || '').trim().toUpperCase();
        const rawTeamName = String(body.team_name || '').trim();
        const memberCount = Number.parseInt(body.member_count, 10);
        const membersInput = Array.isArray(body.members) ? body.members : [];
        const leaderIndex = Number.parseInt(body.leader_index, 10);

        if (contactName.length < 2) return sendJson(res, 400, { ok: false, error: 'Primary contact name is required.' });
        if (!isValidPhone(phone)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid 10–15 digit phone number.' });
        if (!isValidEmail(email)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
        if (collegeName.length < 2) return sendJson(res, 400, { ok: false, error: 'College / institution name is required.' });
        if (degreeLevel !== 'PG' && degreeLevel !== 'UG') {
          return sendJson(res, 400, { ok: false, error: 'Please choose your degree category (PG or UG).' });
        }
        if (ev.eligibility === 'PG' && degreeLevel !== 'PG') {
          return sendJson(res, 400, {
            ok: false,
            error: `${ev.name} (${ev.subtitle}) is a Management Event open exclusively to Postgraduate (PG) students.`,
          });
        }

        const isElevateLeaderOnly = ev.id === 'elevate';
        const requiredRosterCount = isElevateLeaderOnly ? 2 : memberCount;
        if (isElevateLeaderOnly) {
          if (!Number.isInteger(memberCount) || (memberCount !== 2 && (memberCount < ev.min_members || memberCount > ev.max_members))) {
            return sendJson(res, 400, { ok: false, error: `Invalid team size for ${ev.name}.` });
          }
        } else if (!Number.isInteger(memberCount) || memberCount < ev.min_members || memberCount > ev.max_members) {
          return sendJson(res, 400, {
            ok: false,
            error: `${ev.name} requires ${
              ev.min_members === ev.max_members ? ev.min_members : `${ev.min_members}–${ev.max_members}`
            } team member(s).`,
          });
        }

        const teamName = rawTeamName || (ev.max_members === 1 ? `${contactName} (Solo)` : '');
        if (teamName.length < 2) {
          return sendJson(res, 400, { ok: false, error: 'Please enter a Team Name.' });
        }

        if (membersInput.length !== requiredRosterCount) {
          return sendJson(res, 400, {
            ok: false,
            error: isElevateLeaderOnly
              ? `${ev.name} requires Team Leader and Deputy Leader details (2 contacts).`
              : `Please fill in details for all ${memberCount} team member(s).`,
          });
        }

        const cleanedMembers = [];
        for (let i = 0; i < membersInput.length; i++) {
          const mName = String(membersInput[i]?.name || '').trim();
          const mPhone = String(membersInput[i]?.phone || '').trim();
          const mYear = String(membersInput[i]?.college_year || '').trim();
          if (mName.length < 2) {
            return sendJson(res, 400, { ok: false, error: `Please enter full name for Team Member #${i + 1}.` });
          }
          if (!isValidPhone(mPhone)) {
            return sendJson(res, 400, { ok: false, error: `Please enter a valid 10-digit phone number for Team Member #${i + 1}.` });
          }
          if (!mYear) {
            return sendJson(res, 400, { ok: false, error: `Please select college year for Team Member #${i + 1}.` });
          }
          cleanedMembers.push({
            member_order: i + 1,
            name: mName,
            phone: mPhone,
            college_year: mYear,
            is_leader: i === leaderIndex ? 1 : 0,
          });
        }

        const leaderCount = cleanedMembers.filter((m) => m.is_leader === 1).length;
        if (leaderCount !== 1) {
          return sendJson(res, 400, { ok: false, error: 'Please select exactly one Team Leader.' });
        }

        const conflict = findActiveParticipantConflicts(db, {
          collegeName,
          checkEmail: email,
          checkContactPhone: phone,
          candidates: cleanedMembers,
          excludeRegId: 0,
        });
        if (conflict) {
          return sendJson(res, 409, { ok: false, error: conflict });
        }

        const expectedAmount = Math.max(0, Number(ev.team_fee));
        const refId = generateUniqueRefId(db);
        const now = new Date().toISOString();

        const insertReg = db.prepare(`
          INSERT INTO registrations (
            ref_id, event_id, event_name, team_name, contact_name, phone, email,
            college_name, degree_level, member_count, standard_fee,
            expected_amount, payment_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)
        `);
        const info = insertReg.run(
          refId,
          ev.id,
          `${ev.name} (${ev.subtitle})`,
          teamName,
          contactName,
          phone,
          email,
          collegeName,
          degreeLevel,
          requiredRosterCount,
          ev.team_fee,
          expectedAmount,
          now,
          now,
        );
        const regId = info.lastInsertRowid;

        const insertMember = db.prepare(
          'INSERT INTO team_members (registration_id, member_order, name, phone, college_year, is_leader) VALUES (?, ?, ?, ?, ?, ?)',
        );
        for (const m of cleanedMembers) {
          insertMember.run(regId, m.member_order, m.name, m.phone, m.college_year, m.is_leader);
        }

        const settings = getSettingsMap(db);
        const upiUri = buildUpiUri({
          vpa: settings.upi_vpa,
          payeeName: settings.upi_payee_name,
          amount: expectedAmount,
          note: refId,
        });
        const upiQrDataUrl = expectedAmount > 0 ? await generateQrDataUrl(upiUri, '#140c08', '#ffffff') : null;

        return sendJson(res, 201, {
          ok: true,
          ref_id: refId,
          event_name: `${ev.name} (${ev.subtitle})`,
          team_name: teamName,
          standard_fee: ev.team_fee,
          expected_amount: expectedAmount,
          upi_vpa: settings.upi_vpa,
          upi_payee_name: settings.upi_payee_name,
          bank_account_name: settings.bank_account_name,
          bank_account_no: settings.bank_account_no,
          bank_branch: settings.bank_branch,
          bank_ifsc: settings.bank_ifsc,
          upi_uri: upiUri,
          upi_qr_data_url: upiQrDataUrl,
        });
      }

      if (pathname === '/api/registrations/submit-payment' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const refId = String(body.ref_id || '').trim().toUpperCase();
        const reg = db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').get(refId);
        if (!reg) return sendJson(res, 404, { ok: false, error: 'Registration draft not found.' });
        if (reg.payment_status === 'PAID') {
          return sendJson(res, 400, { ok: false, error: 'This registration is already verified and PAID.' });
        }

        const isContingent = reg.registration_type === 'CONTINGENT';
        if (!isContingent && body.is_bulk_payment) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Combined / Bulk Transfer is only supported in Contingent mode.',
          });
        }
        const isBulk = isContingent ? 1 : 0;
        const bulkNote = String(body.bulk_note || '').trim().slice(0, 240);
        const accountHolderName = String(body.account_holder_name || '').trim().slice(0, 120);
        const bankName = String(body.bank_name || '').trim().slice(0, 120);
        const utrRaw = String(body.utr_number || '').trim();
        const utrClean = utrRaw.replace(/\s+/g, '').toUpperCase();
        const claimedAmountRaw = body.claimed_amount;
        const claimedAmount =
          claimedAmountRaw !== undefined && claimedAmountRaw !== null && claimedAmountRaw !== ''
            ? Math.max(0, Math.round(Number(claimedAmountRaw)))
            : reg.expected_amount;

        if (accountHolderName.length < 2) {
          return sendJson(res, 400, { ok: false, error: 'Please enter the Bank Account Holder Name.' });
        }
        if (bankName.length < 2) {
          return sendJson(res, 400, { ok: false, error: 'Please enter the Bank Name used for transfer.' });
        }
        if (utrClean && (utrClean.length < 4 || utrClean.length > 40 || !/^[A-Z0-9_-]+$/.test(utrClean))) {
          return sendJson(res, 400, {
            ok: false,
            error: 'If entering a UTR / UPI Transaction ID, use 4–40 alphanumeric characters (or leave blank and attach your screenshot).',
          });
        }

        const regWithMembers = getRegistrationWithMembers(db, reg);
        const conflict = findActiveParticipantConflicts(db, {
          collegeName: reg.college_name,
          checkEmail: isContingent ? '' : reg.email,
          checkContactPhone: isContingent ? '' : reg.phone,
          candidates: regWithMembers.members,
          excludeRegId: reg.id,
        });
        if (conflict) {
          return sendJson(res, 409, { ok: false, error: conflict });
        }

        if (utrClean && reg.expected_amount > 0 && !isBulk) {
          const dup = db
            .prepare(
              `SELECT ref_id FROM registrations
               WHERE UPPER(utr_number) = ? AND utr_number != '' AND payment_status != 'REJECTED' AND is_bulk_payment = 0 AND id != ?`,
            )
            .get(utrClean, reg.id);
          if (dup) {
            return sendJson(res, 409, {
              ok: false,
              error: `UTR ${utrClean} is already linked to ${dup.ref_id}. Each PG/UG team registration must have a unique UPI transaction ID.`,
            });
          }
        }

        let screenshotRel = reg.screenshot_data || '';
        if (body.screenshot_data_url) {
          const match = String(body.screenshot_data_url).match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
          if (!match) {
            return sendJson(res, 400, { ok: false, error: 'Payment screenshot must be a valid PNG, JPG, or WEBP image.' });
          }
          const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
          const buf = Buffer.from(match[2], 'base64');
          if (buf.length > 2_000_000) {
            return sendJson(res, 400, { ok: false, error: 'Payment screenshot must be under 2 MB.' });
          }
          const filename = `${reg.ref_id}.${ext}`;
          fs.writeFileSync(path.join(uploadsDir, filename), buf);
          screenshotRel = filename;
        }

        if (reg.expected_amount > 0 && !screenshotRel) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Please upload your UPI payment screenshot or transaction receipt (mandatory).',
          });
        }

        const now = new Date().toISOString();
        const finalUtr = reg.expected_amount === 0 && !utrClean ? 'FREE-WAIVED' : utrClean;

        db.prepare(
          `UPDATE registrations
           SET utr_number = ?,
               claimed_amount = ?,
               account_holder_name = ?,
               bank_name = ?,
               is_bulk_payment = ?,
               bulk_note = ?,
               screenshot_data = ?,
               payment_status = 'PENDING_VERIFICATION',
               updated_at = ?
           WHERE id = ?`,
        ).run(finalUtr, claimedAmount, accountHolderName, bankName, isBulk, bulkNote, screenshotRel, now, reg.id);

        const full = getRegistrationWithMembers(db, db.prepare('SELECT * FROM registrations WHERE id = ?').get(reg.id));
        const settings = getSettingsMap(db);
        const receiptMailResult = await dispatchRegistrationReceivedEmail({
          db,
          registration: full,
          members: full.members,
          settings,
        });

        return sendJson(res, 200, {
          ok: true,
          ref_id: reg.ref_id,
          payment_status: 'PENDING_VERIFICATION',
          utr_number: finalUtr,
          claimed_amount: claimedAmount,
          emailResult: receiptMailResult,
        });
      }

      if (pathname === '/api/registrations/track' && req.method === 'GET') {
        const ref = String(reqUrl.searchParams.get('ref') || '').trim().toUpperCase();
        const contact = String(reqUrl.searchParams.get('contact') || '').trim();
        if (!ref) {
          return sendJson(res, 400, { ok: false, error: 'Please enter your Reference ID (e.g., NAIS-2027-1234).' });
        }
        const reg = db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').get(ref);
        if (!reg) {
          return sendJson(res, 404, { ok: false, error: `No registration found for Reference ID "${ref}".` });
        }

        const contactLower = contact.toLowerCase();
        const contactDigits = normalizePhone(contact).replace(/\D/g, '');
        const regPhoneDigits = normalizePhone(reg.phone).replace(/\D/g, '');
        const emailMatches = contactLower && contactLower === reg.email.toLowerCase();
        const phoneMatches =
          contactDigits.length >= 4 && (regPhoneDigits === contactDigits || regPhoneDigits.endsWith(contactDigits));

        if (!emailMatches && !phoneMatches) {
          return sendJson(res, 403, {
            ok: false,
            error: 'Please enter the registered Email Address (or Phone Number) matching this Reference ID to view your pass.',
          });
        }

        const full = getRegistrationWithMembers(db, reg);
        const settings = getSettingsMap(db);
        const entryQrPayload =
          full.payment_status === 'PAID' && full.entry_token ? buildEntryScanUrl(origin, full.entry_token) : null;
        const entryQrDataUrl = entryQrPayload ? await generateQrDataUrl(entryQrPayload, '#0e0708', '#ffffff') : null;

        return sendJson(res, 200, {
          ok: true,
          registration: {
            ref_id: full.ref_id,
            event_id: full.event_id,
            event_name: full.event_name,
            team_name: full.team_name,
            contact_name: full.contact_name,
            college_name: full.college_name,
            degree_level: full.degree_level,
            member_count: full.member_count,
            standard_fee: full.standard_fee,
            expected_amount: full.expected_amount,
            claimed_amount: full.claimed_amount,
            account_holder_name: full.account_holder_name,
            bank_name: full.bank_name,
            utr_number: full.utr_number,
            is_bulk_payment: Boolean(full.is_bulk_payment),
            payment_status: full.payment_status,
            entry_token: full.payment_status === 'PAID' ? full.entry_token : null,
            entry_qr_data_url: entryQrDataUrl,
            checked_in: Boolean(full.checked_in),
            checked_in_at: full.checked_in_at,
            admin_note: full.admin_note,
            approved_at: full.approved_at,
            created_at: full.created_at,
            members: full.members,
          },
          venue: {
            dates: settings.fest_dates,
            reporting_time: settings.reporting_time,
            address: settings.venue_address,
            maps_url: settings.venue_maps_url,
          },
        });
      }

      /* ---------------- ADMIN AUTH ROUTES ---------------- */
      if (pathname === '/api/admin/login' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const passcode = String(body.passcode || '');
        const passMatch =
          passcode.length === adminPasscode.length &&
          crypto.timingSafeEqual(Buffer.from(passcode), Buffer.from(adminPasscode));
        if (!passMatch) {
          return sendJson(res, 401, { ok: false, error: 'Incorrect organizer passcode.' });
        }
        const token = createSessionToken(appSecret);
        return sendJson(
          res,
          200,
          { ok: true },
          {
            'Set-Cookie': `naissance_admin=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=43200`,
          },
        );
      }

      if (pathname === '/api/admin/logout' && req.method === 'POST') {
        return sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': 'naissance_admin=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0' },
        );
      }

      if (pathname === '/api/admin/me' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, authenticated: isAdminAuthenticated(req) });
      }

      /* ---------------- PROTECTED ADMIN API ROUTES ---------------- */
      if (pathname.startsWith('/api/admin/')) {
        if (!isAdminAuthenticated(req)) {
          return sendJson(res, 401, { ok: false, error: 'Organizer login required.' });
        }

        if (pathname === '/api/admin/dashboard' && req.method === 'GET') {
          const settings = getSettingsMap(db);
          const events = db.prepare('SELECT * FROM events ORDER BY sort_order ASC').all().map((r) => formatEventRow(r, db));
          const regRows = db.prepare(`SELECT * FROM registrations WHERE payment_status != 'DRAFT' ORDER BY created_at DESC`).all();
          const registrations = regRows.map((r) => getRegistrationWithMembers(db, r));
          const outbox = db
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
              .reduce((acc, r) => acc + r.member_count, 0),
            verified_revenue: registrations
              .filter((r) => r.payment_status === 'PAID')
              .reduce((acc, r) => acc + Number(r.claimed_amount ?? r.expected_amount ?? 0), 0),
            pending_revenue: registrations
              .filter((r) => r.payment_status === 'PENDING_VERIFICATION')
              .reduce((acc, r) => acc + Number(r.claimed_amount ?? r.expected_amount ?? 0), 0),
          };

          return sendJson(res, 200, { ok: true, settings, events, registrations, outbox, kpis });
        }

        const approveMatch = pathname.match(/^\/api\/admin\/registrations\/([^/]+)\/approve$/);
        if (approveMatch && req.method === 'POST') {
          const refId = decodeURIComponent(approveMatch[1]).toUpperCase();
          const reg = db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').get(refId);
          if (!reg) return sendJson(res, 404, { ok: false, error: 'Registration not found.' });
          const body = await readJsonBody(req);
          const result = await approveRegistration(reg, {
            customFee: body.custom_fee,
            adminNote: body.admin_note,
            origin,
          });
          return sendJson(res, 200, { ok: true, ...result });
        }

        const rejectMatch = pathname.match(/^\/api\/admin\/registrations\/([^/]+)\/reject$/);
        if (rejectMatch && req.method === 'POST') {
          const refId = decodeURIComponent(rejectMatch[1]).toUpperCase();
          const reg = db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').get(refId);
          if (!reg) return sendJson(res, 404, { ok: false, error: 'Registration not found.' });
          const body = await readJsonBody(req);
          const reason = String(body.admin_note || 'UTR could not be matched in bank statement.').trim();
          const now = new Date().toISOString();

          db.prepare(
            `UPDATE registrations SET payment_status = 'REJECTED', admin_note = ?, updated_at = ? WHERE id = ?`,
          ).run(reason, now, reg.id);

          const full = getRegistrationWithMembers(db, db.prepare('SELECT * FROM registrations WHERE id = ?').get(reg.id));
          await syncToAppsScript({ action: 'sync_registration', registration: full });

          return sendJson(res, 200, { ok: true, ref_id: reg.ref_id, payment_status: 'REJECTED' });
        }

        const checkinMatch = pathname.match(/^\/api\/admin\/registrations\/([^/]+)\/checkin$/);
        if (checkinMatch && req.method === 'POST') {
          const refId = decodeURIComponent(checkinMatch[1]).toUpperCase();
          const reg = db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').get(refId);
          if (!reg) return sendJson(res, 404, { ok: false, error: 'Registration not found.' });
          if (reg.payment_status !== 'PAID') {
            return sendJson(res, 400, { ok: false, error: 'Only PAID registrations can check in at the gate.' });
          }
          const nextState = reg.checked_in ? 0 : 1;
          const now = nextState ? new Date().toISOString() : null;
          db.prepare('UPDATE registrations SET checked_in = ?, checked_in_at = ?, updated_at = ? WHERE id = ?').run(
            nextState,
            now,
            new Date().toISOString(),
            reg.id,
          );
          const full = getRegistrationWithMembers(db, db.prepare('SELECT * FROM registrations WHERE id = ?').get(reg.id));
          await syncToAppsScript({ action: 'sync_registration', registration: full });
          return sendJson(res, 200, { ok: true, ref_id: reg.ref_id, checked_in: Boolean(nextState), checked_in_at: now });
        }

        if (pathname === '/api/admin/verify-qr' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const input = extractTokenOrRef(body.token_or_ref);
          let targetRef = input.toUpperCase();
          let signatureVerified = false;

          if (input.startsWith('NAIS27:')) {
            const parsed = verifyEntryToken(input, appSecret);
            if (!parsed.valid) {
              return sendJson(res, 400, { ok: false, error: 'Invalid or tampered Entry Pass QR signature.' });
            }
            targetRef = parsed.refId;
            signatureVerified = true;
          }

          const reg = db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').get(targetRef);
          if (!reg) return sendJson(res, 404, { ok: false, error: 'No registration found for this code.' });
          if (reg.payment_status !== 'PAID') {
            return sendJson(res, 400, {
              ok: false,
              error: `Pass ${reg.ref_id} is ${reg.payment_status} — payment has NOT been approved yet.`,
            });
          }

          const full = getRegistrationWithMembers(db, reg);
          return sendJson(res, 200, { ok: true, signature_verified: signatureVerified, registration: full });
        }

        if (pathname === '/api/admin/csv-match' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const pending = db
            .prepare(`SELECT * FROM registrations WHERE payment_status = 'PENDING_VERIFICATION' ORDER BY created_at ASC`)
            .all();
          const result = extractBankCsvMatches(body.csv_text || '', pending);
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (pathname === '/api/admin/bulk-approve' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const refs = Array.isArray(body.ref_ids) ? body.ref_ids : [];
          const approved = [];
          for (const rawRef of refs) {
            const reg = db
              .prepare(`SELECT * FROM registrations WHERE UPPER(ref_id) = ? AND payment_status = 'PENDING_VERIFICATION'`)
              .get(String(rawRef).toUpperCase());
            if (reg) {
              const out = await approveRegistration(reg, {
                adminNote: body.admin_note || 'Approved via Bank CSV UTR Auto-Match',
                origin,
              });
              approved.push(out.registration.ref_id);
            }
          }
          return sendJson(res, 200, { ok: true, approved_count: approved.length, approved_refs: approved });
        }

        const eventMatch = pathname.match(/^\/api\/admin\/events\/([^/]+)$/);
        if (eventMatch && req.method === 'POST') {
          const id = decodeURIComponent(eventMatch[1]);
          const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
          if (!ev) return sendJson(res, 404, { ok: false, error: 'Event not found.' });
          const body = await readJsonBody(req);

          const teamFee = Math.max(0, Math.round(Number(body.team_fee ?? ev.team_fee)));
          const minMembers = Math.max(1, Math.round(Number(body.min_members ?? ev.min_members)));
          const maxMembers = Math.max(minMembers, Math.round(Number(body.max_members ?? ev.max_members)));
          const maxSlots = Math.max(1, Math.round(Number(body.max_slots ?? ev.max_slots)));
          const isOpen = body.is_open === undefined ? ev.is_open : body.is_open ? 1 : 0;

          db.prepare(
            `UPDATE events SET team_fee = ?, min_members = ?, max_members = ?, max_slots = ?, is_open = ? WHERE id = ?`,
          ).run(teamFee, minMembers, maxMembers, maxSlots, isOpen, id);

          const updated = formatEventRow(db.prepare('SELECT * FROM events WHERE id = ?').get(id), db);
          return sendJson(res, 200, { ok: true, event: updated });
        }

        if (pathname === '/api/admin/settings' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const allowed = ['upi_vpa', 'upi_payee_name', 'registration_deadline', 'reporting_time'];
          const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
          for (const k of allowed) {
            if (body[k] !== undefined) {
              const v = String(body[k]).trim();
              if (v) upsert.run(k, v);
            }
          }
          return sendJson(res, 200, { ok: true, settings: getSettingsMap(db) });
        }

        const shotMatch = pathname.match(/^\/api\/admin\/screenshot\/([^/]+)$/);
        if (shotMatch && req.method === 'GET') {
          const refId = decodeURIComponent(shotMatch[1]).toUpperCase();
          const reg = db.prepare('SELECT screenshot_data FROM registrations WHERE UPPER(ref_id) = ?').get(refId);
          if (!reg || !reg.screenshot_data) {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          const safeName = path.basename(reg.screenshot_data);
          const filePath = path.join(uploadsDir, safeName);
          if (!fs.existsSync(filePath)) {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          const ext = path.extname(safeName).toLowerCase();
          res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
          fs.createReadStream(filePath).pipe(res);
          return;
        }

        if ((pathname === '/api/admin/export-teams.csv' || pathname === '/api/admin/export.csv') && req.method === 'GET') {
          const statusFilter = reqUrl.searchParams.get('status');
          const eventFilter = reqUrl.searchParams.get('eventId');
          const catFilter = String(reqUrl.searchParams.get('category') || 'ALL').toUpperCase();
          const fmt = String(reqUrl.searchParams.get('format') || 'csv').toLowerCase();

          let query = `SELECT * FROM registrations WHERE payment_status != 'DRAFT'`;
          const params = [];
          if (statusFilter && statusFilter !== 'ALL') {
            query += ' AND payment_status = ?';
            params.push(statusFilter);
          }
          if (catFilter === 'PG') {
            query += ` AND registration_type != 'CONTINGENT' AND degree_level = 'PG'`;
          } else if (catFilter === 'UG') {
            query += ` AND registration_type != 'CONTINGENT' AND degree_level = 'UG'`;
          } else if (catFilter === 'CONTINGENT') {
            query += ` AND registration_type = 'CONTINGENT'`;
          }
          query += ' ORDER BY created_at DESC';

          const rawRows = db.prepare(query).all(...params);
          const rows = rawRows
            .map((row) => getRegistrationWithMembers(db, row))
            .filter((full) => {
              if (!eventFilter || eventFilter === 'ALL') return true;
              if (full.event_id === eventFilter) return true;
              if (full.registration_type === 'CONTINGENT' && Array.isArray(full.contingent_events)) {
                return full.contingent_events.some((ce) => ce.event_id === eventFilter);
              }
              return false;
            });

          const header =
            catFilter === 'CONTINGENT'
              ? [
                  'Ref ID', 'Payment Status', 'Delegation Track', 'Contingent Name', 'College',
                  'Contingent Head', 'Phone', 'Email', 'Total Participants', 'Selected Events',
                  'Teams & Members Breakdown', 'Standard Fee (INR)', 'Amount Transferred (INR)',
                  'Account Holder Name', 'Bank Name', 'UTR Number', 'Transfer Note', 'Checked In', 'Submitted At', 'Approved At',
                ]
              : [
                  'Ref ID', 'Category', 'Payment Status', 'Event Name', 'Team Name', 'College', 'Degree',
                  'Primary Contact Name', 'Phone', 'Email', 'Member Count', 'Team Leader',
                  'Member 1 Name', 'Member 1 Phone', 'Member 1 Year',
                  'Member 2 Name', 'Member 2 Phone', 'Member 2 Year',
                  'Member 3 Name', 'Member 3 Phone', 'Member 3 Year',
                  'Member 4 Name', 'Member 4 Phone', 'Member 4 Year',
                  'Member 5 Name', 'Member 5 Phone', 'Member 5 Year',
                  'Member 6 Name', 'Member 6 Phone', 'Member 6 Year',
                  'Standard Fee (INR)', 'Amount Transferred (INR)', 'Account Holder Name', 'Bank Name',
                  'UTR Number', 'Bulk Transfer', 'Notes', 'Entry Token', 'Checked In', 'Submitted At', 'Approved At',
                ];

          const dataRows = [];
          for (const full of rows) {
            if (catFilter === 'CONTINGENT') {
              const rosterStr = full.members
                .map((m, idx) => `${idx + 1}. ${m.name} (${m.phone || '-'}) [${m.college_year}]${m.is_leader ? ' (Leader)' : ''}`)
                .join(' | ');
              dataRows.push([
                full.ref_id,
                full.payment_status,
                full.degree_level,
                full.team_name,
                full.college_name,
                full.contact_name,
                full.phone,
                full.email,
                full.member_count,
                full.event_name,
                rosterStr,
                full.standard_fee,
                full.claimed_amount ?? full.expected_amount,
                full.account_holder_name || '',
                full.bank_name || '',
                full.utr_number || '',
                [full.bulk_note, full.admin_note].filter(Boolean).join(' / '),
                full.checked_in ? 'YES' : 'NO',
                full.created_at,
                full.approved_at || '',
              ]);
            } else {
              const leader = full.members.find((m) => m.is_leader) || full.members[0];
              const memberCols = [];
              for (let i = 0; i < 6; i++) {
                memberCols.push(full.members[i] ? full.members[i].name : '');
                memberCols.push(full.members[i] ? full.members[i].phone || '' : '');
                memberCols.push(full.members[i] ? full.members[i].college_year : '');
              }
              dataRows.push([
                full.ref_id,
                full.registration_type === 'CONTINGENT' ? 'CONTINGENT' : full.degree_level,
                full.payment_status,
                full.event_name,
                full.team_name,
                full.college_name,
                full.degree_level,
                full.contact_name,
                full.phone,
                full.email,
                full.member_count,
                leader ? `${leader.name} (${leader.college_year})` : '',
                ...memberCols,
                full.standard_fee,
                full.claimed_amount ?? full.expected_amount,
                full.account_holder_name || '',
                full.bank_name || '',
                full.utr_number || '',
                full.is_bulk_payment ? 'YES' : 'NO',
                [full.bulk_note, full.admin_note].filter(Boolean).join(' / '),
                full.entry_token || '',
                full.checked_in ? 'YES' : 'NO',
                full.created_at,
                full.approved_at || '',
              ]);
            }
          }

          const prefix = [
            'NAISSANCE-2027',
            catFilter === 'ALL' ? 'Teams' : catFilter,
            eventFilter && eventFilter !== 'ALL' ? eventFilter : null,
          ]
            .filter(Boolean)
            .join('-');
          if (fmt === 'xls') {
            res.writeHead(200, {
              'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
              'Content-Disposition': `attachment; filename="${prefix}.xls"`,
            });
            res.end(buildExcelXls(catFilter === 'ALL' ? 'All Registrations' : `${catFilter} Registrations`, header, dataRows));
            return;
          }
          const csvLines = [header.map(toCsvCell).join(','), ...dataRows.map((r) => r.map(toCsvCell).join(','))];
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${prefix}.csv"`,
          });
          res.end('\uFEFF' + csvLines.join('\r\n'));
          return;
        }

        if (pathname === '/api/admin/export-participants.csv' && req.method === 'GET') {
          const statusFilter = reqUrl.searchParams.get('status');
          const eventFilter = reqUrl.searchParams.get('eventId');
          const catFilter = String(reqUrl.searchParams.get('category') || 'ALL').toUpperCase();
          const fmt = String(reqUrl.searchParams.get('format') || 'csv').toLowerCase();

          let query = `SELECT * FROM registrations WHERE payment_status != 'DRAFT'`;
          const params = [];
          if (statusFilter && statusFilter !== 'ALL') {
            query += ' AND payment_status = ?';
            params.push(statusFilter);
          }
          if (catFilter === 'PG') {
            query += ` AND registration_type != 'CONTINGENT' AND degree_level = 'PG'`;
          } else if (catFilter === 'UG') {
            query += ` AND registration_type != 'CONTINGENT' AND degree_level = 'UG'`;
          } else if (catFilter === 'CONTINGENT') {
            query += ` AND registration_type = 'CONTINGENT'`;
          }
          query += ' ORDER BY created_at DESC';

          const rawRows = db.prepare(query).all(...params);
          const rows = rawRows
            .map((row) => getRegistrationWithMembers(db, row))
            .filter((full) => {
              if (!eventFilter || eventFilter === 'ALL') return true;
              if (full.event_id === eventFilter) return true;
              if (full.registration_type === 'CONTINGENT' && Array.isArray(full.contingent_events)) {
                return full.contingent_events.some((ce) => ce.event_id === eventFilter);
              }
              return false;
            });

          const header = [
            'Ref ID', 'Category', 'Payment Status', 'Event Name', 'Team Name', 'Participant #',
            'Participant Name', 'Participant Phone', 'College Year / Roster', 'Role', 'College', 'Degree',
            'Primary Contact Email', 'Account Holder Name', 'Bank Name', 'Checked In', 'Submitted At',
          ];
          const dataRows = [];
          for (const full of rows) {
            const cat = full.registration_type === 'CONTINGENT' ? 'CONTINGENT' : full.degree_level;
            full.members.forEach((m, idx) => {
              dataRows.push([
                full.ref_id,
                cat,
                full.payment_status,
                full.event_name,
                full.team_name,
                idx + 1,
                m.name,
                m.phone || '',
                m.college_year,
                m.is_leader ? 'TEAM LEADER' : 'MEMBER',
                full.college_name,
                full.degree_level,
                full.email,
                full.account_holder_name || '',
                full.bank_name || '',
                full.checked_in ? 'YES' : 'NO',
                full.created_at,
              ]);
            });
          }

          const prefix = [
            'NAISSANCE-2027',
            catFilter === 'ALL' ? null : catFilter,
            eventFilter && eventFilter !== 'ALL' ? eventFilter : null,
            'Participants',
          ]
            .filter(Boolean)
            .join('-');
          if (fmt === 'xls') {
            res.writeHead(200, {
              'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
              'Content-Disposition': `attachment; filename="${prefix}.xls"`,
            });
            res.end(buildExcelXls('Participants', header, dataRows));
            return;
          }
          const csvLines = [header.map(toCsvCell).join(','), ...dataRows.map((r) => r.map(toCsvCell).join(','))];
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${prefix}.csv"`,
          });
          res.end('\uFEFF' + csvLines.join('\r\n'));
          return;
        }

        return sendJson(res, 404, { ok: false, error: 'Admin endpoint not found.' });
      }

      /* ---------------- STATIC FILE SERVING ---------------- */
      let relPath = pathname === '/' ? '/index.html' : pathname;
      if (!path.extname(relPath)) {
        const htmlCandidate = path.resolve(publicDir, '.' + relPath + '.html');
        if (fs.existsSync(htmlCandidate) && fs.statSync(htmlCandidate).isFile()) {
          relPath = relPath + '.html';
        }
      }
      const resolved = path.resolve(publicDir, '.' + relPath);
      if (!resolved.startsWith(path.resolve(publicDir))) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(resolved).pipe(res);
    } catch (err) {
      const code = err.statusCode || 500;
      sendJson(res, code, { ok: false, error: err.message || 'Internal server error.' });
    }
  });

  server.db = db;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const PORT = Number(process.env.PORT || 3000);
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`\n🔥 NAISSANCE 2027 Portal running at http://localhost:${PORT}`);
    console.log(`🔐 Organizer Admin Portal:        http://localhost:${PORT}/admin.html`);
    console.log(`   Default Admin Passcode:        ${process.env.ADMIN_PASSCODE || 'NAISSANCE2027'}\n`);
  });
}
