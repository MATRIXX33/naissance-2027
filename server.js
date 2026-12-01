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

function getRegistrationWithMembers(db, regRow) {
  if (!regRow) return null;
  const members = db
    .prepare('SELECT id, member_order, name, college_year, is_leader FROM team_members WHERE registration_id = ? ORDER BY member_order ASC')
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

  async function approveRegistration(reg, { customFee, adminNote } = {}) {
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
    const entryQrDataUrl = await generateQrDataUrl(updated.entry_token, '#0e0708', '#ffffff');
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
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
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
        return sendJson(res, 200, { ok: true, settings, events, stats, venueQrDataUrl });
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
        const degreeLevel = String(body.degree_level || 'MIXED').trim().toUpperCase();
        const teamName = String(body.team_name || '').trim() || `${collegeName} Contingent`;
        const delegationNotes = String(body.delegation_notes || '').trim().slice(0, 500);
        const selectedRaw = Array.isArray(body.selected_events) ? body.selected_events : [];

        if (contactName.length < 2) return sendJson(res, 400, { ok: false, error: 'Contingent Head full name is required.' });
        if (!isValidPhone(phone)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid 10–15 digit phone number.' });
        if (!isValidEmail(email)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
        if (collegeName.length < 2) return sendJson(res, 400, { ok: false, error: 'College / institution name is required.' });
        if (!['PG', 'UG', 'MIXED'].includes(degreeLevel)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid contingent category.' });
        }
        if (selectedRaw.length === 0) {
          return sendJson(res, 400, { ok: false, error: 'Please select at least one event for your contingent.' });
        }

        const resolvedItems = [];
        const contingentMembers = [];
        let standardTotal = 0;
        let totalTeams = 0;

        for (const item of selectedRaw) {
          const evId = String(item?.event_id || '').trim();
          const teamCount = Math.max(1, Math.min(20, Number.parseInt(item?.team_count, 10) || 1));
          const evRow = db.prepare('SELECT * FROM events WHERE id = ?').get(evId);
          if (!evRow) return sendJson(res, 404, { ok: false, error: `Unknown arena "${evId}".` });
          const ev = formatEventRow(evRow, db);
          if (!ev.is_open) return sendJson(res, 400, { ok: false, error: `Registrations for ${ev.name} are closed.` });
          if (ev.slots_remaining < teamCount) {
            return sendJson(res, 400, { ok: false, error: `Only ${ev.slots_remaining} slot(s) remaining in ${ev.name}.` });
          }
          if (degreeLevel === 'UG' && ev.eligibility === 'PG') {
            return sendJson(res, 400, {
              ok: false,
              error: `${ev.name} is PG-only. Switch Contingent Type to "PG" or "Mixed (UG & PG)".`,
            });
          }

          const validatedTeams = [];
          if (Array.isArray(item.teams) && item.teams.length > 0) {
            if (item.teams.length !== teamCount) {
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
                const mYear = String(tMembers[mIdx]?.college_year || '').trim();
                if (mName.length < 2 || !mYear) {
                  return sendJson(res, 400, {
                    ok: false,
                    error: `Enter full name and college year for ${ev.name} Team #${tIdx + 1} Member #${mIdx + 1}.`,
                  });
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
                return sendJson(res, 400, { ok: false, error: `Select one Team Leader for ${ev.name} Team #${tIdx + 1}.` });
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
            degreeLevel,
            totalMembersCount,
            standardTotal,
            standardTotal,
            delegationNotes,
            JSON.stringify(resolvedItems),
            now,
            now,
          );

        const regId = info.lastInsertRowid;
        const insertMember = db.prepare(
          'INSERT INTO team_members (registration_id, member_order, name, college_year, is_leader) VALUES (?, ?, ?, ?, ?)',
        );
        if (contingentMembers.length > 0) {
          for (const m of contingentMembers) {
            insertMember.run(regId, m.member_order, m.name, m.college_year, m.is_leader);
          }
        } else {
          insertMember.run(regId, 1, contactName, `${degreeLevel} Contingent Head (${totalTeams} teams)`, 1);
        }

        const settings = getSettingsMap(db);
        const upiUri = buildUpiUri({
          vpa: settings.upi_vpa,
          payeeName: settings.upi_payee_name,
          amount: standardTotal,
          note: refId,
        });
        const upiQrDataUrl = standardTotal > 0 ? await generateQrDataUrl(upiUri, '#140c08', '#ffffff') : null;

        return sendJson(res, 201, {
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

        if (!Number.isInteger(memberCount) || memberCount < ev.min_members || memberCount > ev.max_members) {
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

        if (membersInput.length !== memberCount) {
          return sendJson(res, 400, { ok: false, error: `Please fill in details for all ${memberCount} team member(s).` });
        }

        const cleanedMembers = [];
        for (let i = 0; i < membersInput.length; i++) {
          const mName = String(membersInput[i]?.name || '').trim();
          const mYear = String(membersInput[i]?.college_year || '').trim();
          if (mName.length < 2) {
            return sendJson(res, 400, { ok: false, error: `Please enter full name for Team Member #${i + 1}.` });
          }
          if (!mYear) {
            return sendJson(res, 400, { ok: false, error: `Please select college year for Team Member #${i + 1}.` });
          }
          cleanedMembers.push({
            member_order: i + 1,
            name: mName,
            college_year: mYear,
            is_leader: i === leaderIndex ? 1 : 0,
          });
        }

        const leaderCount = cleanedMembers.filter((m) => m.is_leader === 1).length;
        if (leaderCount !== 1) {
          return sendJson(res, 400, { ok: false, error: 'Please select exactly one Team Leader.' });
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
          memberCount,
          ev.team_fee,
          expectedAmount,
          now,
          now,
        );
        const regId = info.lastInsertRowid;

        const insertMember = db.prepare(
          'INSERT INTO team_members (registration_id, member_order, name, college_year, is_leader) VALUES (?, ?, ?, ?, ?)',
        );
        for (const m of cleanedMembers) {
          insertMember.run(regId, m.member_order, m.name, m.college_year, m.is_leader);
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

        const isBulk = body.is_bulk_payment ? 1 : 0;
        const bulkNote = String(body.bulk_note || '').trim().slice(0, 240);
        const utrRaw = String(body.utr_number || '').trim();
        const utrClean = utrRaw.replace(/\s+/g, '').toUpperCase();
        const claimedAmountRaw = body.claimed_amount;
        const claimedAmount =
          claimedAmountRaw !== undefined && claimedAmountRaw !== null && claimedAmountRaw !== ''
            ? Math.max(0, Math.round(Number(claimedAmountRaw)))
            : reg.expected_amount;

        if (reg.expected_amount > 0 && (utrClean.length < 6 || utrClean.length > 32 || !/^[A-Z0-9_-]+$/.test(utrClean))) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Please enter a valid UPI Transaction / UTR Reference ID (at least 6 alphanumeric characters).',
          });
        }
        if (isBulk && bulkNote.length < 4) {
          return sendJson(res, 400, {
            ok: false,
            error: 'For bulk / negotiated transfers, please add a brief note (e.g., "Spoke to Darshan · 5 teams combined ₹1750").',
          });
        }

        if (reg.expected_amount > 0 && !isBulk) {
          const dup = db
            .prepare(
              `SELECT ref_id FROM registrations
               WHERE UPPER(utr_number) = ? AND payment_status != 'REJECTED' AND is_bulk_payment = 0 AND id != ?`,
            )
            .get(utrClean, reg.id);
          if (dup) {
            return sendJson(res, 409, {
              ok: false,
              error: `UTR ${utrClean} is already linked to ${dup.ref_id}. If you made one combined bulk payment for multiple teams, enable "Bulk / Negotiated Transfer" and add a coordinator note.`,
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

        const now = new Date().toISOString();
        const finalUtr = reg.expected_amount === 0 && !utrClean ? 'FREE-WAIVED' : utrClean;

        db.prepare(
          `UPDATE registrations
           SET utr_number = ?,
               claimed_amount = ?,
               is_bulk_payment = ?,
               bulk_note = ?,
               screenshot_data = ?,
               payment_status = 'PENDING_VERIFICATION',
               updated_at = ?
           WHERE id = ?`,
        ).run(finalUtr, claimedAmount, isBulk, bulkNote, screenshotRel, now, reg.id);

        const full = getRegistrationWithMembers(db, db.prepare('SELECT * FROM registrations WHERE id = ?').get(reg.id));
        await syncToAppsScript({ action: 'sync_registration', registration: full });

        return sendJson(res, 200, {
          ok: true,
          ref_id: reg.ref_id,
          payment_status: 'PENDING_VERIFICATION',
          utr_number: finalUtr,
          claimed_amount: claimedAmount,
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
        const entryQrDataUrl =
          full.payment_status === 'PAID' && full.entry_token
            ? await generateQrDataUrl(full.entry_token, '#0e0708', '#ffffff')
            : null;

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
          return sendJson(res, 200, { ok: true, ref_id: reg.ref_id, checked_in: Boolean(nextState), checked_in_at: now });
        }

        if (pathname === '/api/admin/verify-qr' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const input = String(body.token_or_ref || '').trim();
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
          if (eventFilter && eventFilter !== 'ALL') {
            query += ' AND event_id = ?';
            params.push(eventFilter);
          }
          if (catFilter === 'PG') {
            query += ` AND registration_type != 'CONTINGENT' AND degree_level = 'PG'`;
          } else if (catFilter === 'UG') {
            query += ` AND registration_type != 'CONTINGENT' AND degree_level = 'UG'`;
          } else if (catFilter === 'CONTINGENT') {
            query += ` AND registration_type = 'CONTINGENT'`;
          }
          query += ' ORDER BY created_at DESC';

          const rows = db.prepare(query).all(...params);
          const header =
            catFilter === 'CONTINGENT'
              ? [
                  'Ref ID', 'Payment Status', 'Delegation Track', 'Contingent Name', 'College',
                  'Contingent Head', 'Phone', 'Email', 'Total Participants', 'Selected Events',
                  'Teams & Members Breakdown', 'Standard Fee (INR)', 'Amount Transferred (INR)',
                  'UTR Number', 'Transfer Note', 'Checked In', 'Submitted At', 'Approved At',
                ]
              : [
                  'Ref ID', 'Category', 'Payment Status', 'Event Name', 'Team Name', 'College', 'Degree',
                  'Primary Contact Name', 'Phone', 'Email', 'Member Count', 'Team Leader',
                  'Member 1 Name', 'Member 1 Year',
                  'Member 2 Name', 'Member 2 Year',
                  'Member 3 Name', 'Member 3 Year',
                  'Member 4 Name', 'Member 4 Year',
                  'Member 5 Name', 'Member 5 Year',
                  'Member 6 Name', 'Member 6 Year',
                  'Standard Fee (INR)', 'Amount Transferred (INR)', 'UTR Number',
                  'Bulk Transfer', 'Notes', 'Entry Token', 'Checked In', 'Submitted At', 'Approved At',
                ];

          const dataRows = [];
          for (const row of rows) {
            const full = getRegistrationWithMembers(db, row);
            if (catFilter === 'CONTINGENT') {
              const rosterStr = full.members
                .map((m, idx) => `${idx + 1}. ${m.name} [${m.college_year}]${m.is_leader ? ' (Leader)' : ''}`)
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

          const prefix = catFilter === 'ALL' ? 'NAISSANCE-2027-Teams' : `NAISSANCE-2027-${catFilter}`;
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
          if (eventFilter && eventFilter !== 'ALL') {
            query += ' AND event_id = ?';
            params.push(eventFilter);
          }
          if (catFilter === 'PG') {
            query += ` AND registration_type != 'CONTINGENT' AND degree_level = 'PG'`;
          } else if (catFilter === 'UG') {
            query += ` AND registration_type != 'CONTINGENT' AND degree_level = 'UG'`;
          } else if (catFilter === 'CONTINGENT') {
            query += ` AND registration_type = 'CONTINGENT'`;
          }
          query += ' ORDER BY created_at DESC';

          const rows = db.prepare(query).all(...params);
          const header = [
            'Ref ID', 'Category', 'Payment Status', 'Event Name', 'Team Name', 'Participant #',
            'Participant Name', 'College Year / Roster', 'Role', 'College', 'Degree',
            'Primary Contact Phone', 'Primary Contact Email', 'Checked In', 'Submitted At',
          ];
          const dataRows = [];
          for (const row of rows) {
            const full = getRegistrationWithMembers(db, row);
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
                m.college_year,
                m.is_leader ? 'TEAM LEADER' : 'MEMBER',
                full.college_name,
                full.degree_level,
                full.phone,
                full.email,
                full.checked_in ? 'YES' : 'NO',
                full.created_at,
              ]);
            });
          }

          const prefix = catFilter === 'ALL' ? 'NAISSANCE-2027-Participants' : `NAISSANCE-2027-${catFilter}-Participants`;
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
