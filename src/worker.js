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
  return `data:image/png;base64,${generateQrPngBase64(text)}`;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32Bytes(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32Bytes(out.subarray(4, 8 + data.length)), false);
  return out;
}

function generateQrPngBase64(text) {
  const qr = QRCode.create(String(text), { errorCorrectionLevel: 'M' });
  const count = qr.modules.size;
  const margin = 3;
  const scale = 6;
  const imgSize = (count + margin * 2) * scale;
  const stride = imgSize + 1;
  const raw = new Uint8Array(stride * imgSize);

  for (let y = 0; y < imgSize; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0;
    const modY = Math.floor(y / scale) - margin;
    for (let x = 0; x < imgSize; x++) {
      const modX = Math.floor(x / scale) - margin;
      const dark = modX >= 0 && modX < count && modY >= 0 && modY < count && qr.modules.get(modY, modX);
      raw[rowOff + 1 + x] = dark ? 14 : 255;
    }
  }

  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < raw.length; i++) {
    s1 = (s1 + raw[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  const adler = ((s2 << 16) | s1) >>> 0;

  const chunks = [];
  const blockSize = 65535;
  for (let offset = 0; offset < raw.length; offset += blockSize) {
    const slice = raw.subarray(offset, Math.min(offset + blockSize, raw.length));
    const isLast = offset + slice.length >= raw.length ? 1 : 0;
    const blk = new Uint8Array(5 + slice.length);
    blk[0] = isLast;
    blk[1] = slice.length & 0xff;
    blk[2] = (slice.length >>> 8) & 0xff;
    blk[3] = (~slice.length) & 0xff;
    blk[4] = ((~slice.length) >>> 8) & 0xff;
    blk.set(slice, 5);
    chunks.push(blk);
  }

  const zlibLen = 2 + chunks.reduce((a, b) => a + b.length, 0) + 4;
  const zlib = new Uint8Array(zlibLen);
  zlib[0] = 0x78;
  zlib[1] = 0x01;
  let pos = 2;
  for (const c of chunks) {
    zlib.set(c, pos);
    pos += c.length;
  }
  new DataView(zlib.buffer).setUint32(pos, adler, false);

  const ihdr = new Uint8Array(13);
  const ihdrDv = new DataView(ihdr.buffer);
  ihdrDv.setUint32(0, imgSize, false);
  ihdrDv.setUint32(4, imgSize, false);
  ihdr[8] = 8; // 8-bit grayscale
  ihdr[9] = 0; // grayscale

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = pngChunk('IHDR', ihdr);
  const c2 = pngChunk('IDAT', zlib);
  const c3 = pngChunk('IEND', new Uint8Array(0));
  const png = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  png.set(sig, 0);
  png.set(c1, sig.length);
  png.set(c2, sig.length + c1.length);
  png.set(c3, sig.length + c1.length + c2.length);

  let bin = '';
  for (let i = 0; i < png.length; i += 8192) {
    bin += String.fromCharCode(...png.subarray(i, Math.min(i + 8192, png.length)));
  }
  return btoa(bin);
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
  return `${origin || 'https://naissance-2027.pages.dev'}/admin?scan=${encodeURIComponent(entryToken)}`;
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

async function findActiveParticipantConflicts(db, { collegeName, candidates, checkEmail = '', checkContactPhone = '', excludeRegId = 0 }) {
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

  const { results: activeRegs } = await db
    .prepare(
      `SELECT id, ref_id, event_name, phone, email, college_name, registration_type
       FROM registrations
       WHERE payment_status IN ('PENDING_VERIFICATION', 'PAID') AND id != ?`,
    )
    .bind(excludeRegId || 0)
    .all();

  if (checkEmail) {
    const emailMatch = (activeRegs || []).find(
      (r) => r.registration_type !== 'CONTINGENT' && String(r.email || '').toLowerCase() === checkEmail.toLowerCase(),
    );
    if (emailMatch) {
      return `Email "${checkEmail}" is already registered under ${emailMatch.event_name} (${emailMatch.ref_id}). One person can participate in only one event.`;
    }
  }

  const contactP10 = normalizePhone10(checkContactPhone);
  if (contactP10) {
    const phoneMatch = (activeRegs || []).find(
      (r) => r.registration_type !== 'CONTINGENT' && normalizePhone10(r.phone) === contactP10,
    );
    if (phoneMatch) {
      return `Contact phone "${checkContactPhone}" is already registered under ${phoneMatch.event_name} (${phoneMatch.ref_id}). One person can participate in only one event.`;
    }
  }

  const { results: activeMembers } = await db
    .prepare(
      `SELECT tm.name, tm.phone, r.ref_id, r.event_name, r.college_name
       FROM team_members tm
       JOIN registrations r ON r.id = tm.registration_id
       WHERE r.payment_status IN ('PENDING_VERIFICATION', 'PAID') AND r.id != ?`,
    )
    .bind(excludeRegId || 0)
    .all();

  const phoneIndex = new Map();
  const keyIndex = new Map();
  for (const r of activeRegs || []) {
    if (r.registration_type !== 'CONTINGENT') {
      const rp = normalizePhone10(r.phone);
      if (rp) phoneIndex.set(rp, { ref_id: r.ref_id, event_name: r.event_name, name: r.email });
    }
  }
  for (const m of activeMembers || []) {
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

function generateUniqueRefIdWorker() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[bytes[i] % alphabet.length];
  return `NAIS-2027-${code}`;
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

async function formatAllEventRows(db, evRows) {
  const [{ results: activeRows }, { results: paidRows }, { results: contingentRows }] = await Promise.all([
    db
      .prepare(
        `SELECT event_id, COUNT(*) AS cnt FROM registrations WHERE registration_type != 'CONTINGENT' AND payment_status IN ('PENDING_VERIFICATION', 'PAID') GROUP BY event_id`,
      )
      .all(),
    db
      .prepare(
        `SELECT event_id, COUNT(*) AS cnt FROM registrations WHERE registration_type != 'CONTINGENT' AND payment_status = 'PAID' GROUP BY event_id`,
      )
      .all(),
    db
      .prepare(
        `SELECT payment_status, contingent_events_json FROM registrations WHERE registration_type = 'CONTINGENT' AND payment_status IN ('PENDING_VERIFICATION', 'PAID')`,
      )
      .all(),
  ]);

  const activeMap = new Map();
  for (const r of activeRows || []) activeMap.set(r.event_id, Number(r.cnt) || 0);
  const paidMap = new Map();
  for (const r of paidRows || []) paidMap.set(r.event_id, Number(r.cnt) || 0);

  for (const cr of contingentRows || []) {
    try {
      const items = JSON.parse(cr.contingent_events_json || '[]');
      for (const hit of items) {
        const cnt = Math.max(1, Number(hit.team_count) || 1);
        activeMap.set(hit.event_id, (activeMap.get(hit.event_id) || 0) + cnt);
        if (cr.payment_status === 'PAID') {
          paidMap.set(hit.event_id, (paidMap.get(hit.event_id) || 0) + cnt);
        }
      }
    } catch {}
  }

  return (evRows || []).map((row) => {
    const regCount = activeMap.get(row.id) || 0;
    const paidCount = paidMap.get(row.id) || 0;
    return {
      ...row,
      coordinators: JSON.parse(row.coordinators_json || '[]'),
      registered_count: regCount,
      paid_count: paidCount,
      slots_remaining: Math.max(0, row.max_slots - regCount),
      total_prize_pool: row.prize_winner + row.prize_runner + row.prize_second_runner + row.prize_third_runner,
    };
  });
}

async function formatEventRow(db, row) {
  const [formatted] = await formatAllEventRows(db, [row]);
  return formatted;
}

async function getRegWithMembers(db, reg) {
  if (!reg) return null;
  const { results } = await db
    .prepare('SELECT id, member_order, name, phone, college_year, is_leader FROM team_members WHERE registration_id = ? ORDER BY member_order ASC')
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

function buildRegistrationReceivedHtml({ registration, members, settings }) {
  const memberRows = members
    .map(
      (m, idx) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #2b211c;color:#f7f1e8;">${idx + 1}. ${escapeHtml(m.name)}${
          m.is_leader ? ' <strong>[TEAM LEADER]</strong>' : ''
        }</td><td style="padding:8px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.phone || '—')}</td><td style="padding:8px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.college_year)}</td></tr>`,
    )
    .join('');

  const proofSummary = registration.utr_number
    ? `UTR: <code>${escapeHtml(registration.utr_number)}</code>`
    : 'Proof Screenshot Attached';

  return `<div style="background:#0a0709;padding:24px;font-family:Arial,sans-serif;color:#f7f1e8;">
    <div style="max-width:620px;margin:0 auto;background:#140e11;border:1px solid #442b1c;border-top:4px solid #ffb606;border-radius:14px;overflow:hidden;">
      <div style="padding:24px;background:linear-gradient(135deg,#1d1012,#120b0d);border-bottom:1px solid #2f2019;">
        <p style="margin:0 0 6px;color:#ffb606;font-size:12px;text-transform:uppercase;letter-spacing:0.12em;font-weight:700;">SDMIMD Mysuru · Thank You for Registering</p>
        <h1 style="margin:0;font-size:22px;color:#ffffff;">NAISSANCE 2027 — <span style="color:#ff8a3d;">the IGNITE: Beyond Business</span></h1>
        <p style="margin:6px 0 0;color:#d6c7b4;font-size:13px;">${escapeHtml(settings.fest_dates)}</p>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">
          Dear <strong>${escapeHtml(registration.contact_name)}</strong>, thank you for registering for <strong>${escapeHtml(registration.event_name)}</strong>! We have safely received your application details and payment proof (${proofSummary}).
        </p>
        <div style="background:#1c1317;border:1px solid #493022;border-radius:10px;padding:16px;text-align:center;margin:16px 0;">
          <div style="color:#ffb606;font-size:12px;font-weight:700;">YOUR REFERENCE ID</div>
          <div style="font-size:24px;font-weight:bold;margin:4px 0;color:#ffffff;">${escapeHtml(registration.ref_id)}</div>
          <div style="font-size:13px;color:#ffd166;margin-top:4px;">Status: Pending Organizer Verification</div>
          <div style="font-size:12px;color:#d6c7b4;margin-top:6px;">Once our team verifies your payment screenshot/UTR, you will receive a <strong>second email</strong> with your Welcome Note, Official Confirmed Entry Pass &amp; Unique Gate QR Code.</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">
          <tr><td style="padding:5px 0;color:#a89684;">Team / Contingent</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(registration.team_name)}</td></tr>
          <tr><td style="padding:5px 0;color:#a89684;">College</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(registration.college_name)} (${escapeHtml(registration.degree_level)})</td></tr>
          <tr><td style="padding:5px 0;color:#a89684;">Account Holder</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(registration.account_holder_name || '—')}</td></tr>
          <tr><td style="padding:5px 0;color:#a89684;">Bank Name</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(registration.bank_name || '—')}</td></tr>
          <tr><td style="padding:5px 0;color:#a89684;">Transferred Amount</td><td style="padding:5px 0;font-weight:600;text-align:right;">₹${Number(registration.claimed_amount ?? registration.expected_amount).toLocaleString('en-IN')} (${proofSummary})</td></tr>
        </table>
        <h3 style="margin:18px 0 8px;font-size:14px;color:#ffb606;">Submitted Participants (${members.length})</h3>
        <table style="width:100%;border-collapse:collapse;background:#191114;border-radius:8px;overflow:hidden;font-size:13px;">
          <tbody>${memberRows}</tbody>
        </table>
        <p style="margin:16px 0 0;font-size:12px;color:#d6c7b4;line-height:1.5;">
          Track status anytime at <a href="https://naissance-2027.pages.dev/track" style="color:#ffb606;">naissance-2027.pages.dev/track</a>.<br/>
          Enquiries: <strong>Darshan A S</strong> (+91 77950 54898) · <strong>Kavana S</strong> (+91 97311 53170)
        </p>
      </div>
    </div>
  </div>`;
}

function buildConfirmationHtml({ registration, members, settings, hasInlineQr = true }) {
  const memberRows = members
    .map(
      (m, idx) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #2b211c;color:#f7f1e8;">${idx + 1}. ${escapeHtml(m.name)}${
          m.is_leader ? ' <strong>[TEAM LEADER]</strong>' : ''
        }</td><td style="padding:8px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.phone || '—')}</td><td style="padding:8px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.college_year)}</td></tr>`,
    )
    .join('');

  const feeProofLabel = registration.utr_number ? `UTR: ${escapeHtml(registration.utr_number)}` : 'Screenshot Verified';

  return `<div style="background:#0a0709;padding:24px;font-family:Arial,sans-serif;color:#f7f1e8;">
    <div style="max-width:620px;margin:0 auto;background:#140e11;border:1px solid #442b1c;border-top:4px solid #ffb606;border-radius:14px;overflow:hidden;">
      <div style="padding:24px;background:linear-gradient(135deg,#1d1012,#120b0d);border-bottom:1px solid #2f2019;">
        <p style="margin:0 0 6px;color:#ffb606;font-size:12px;text-transform:uppercase;letter-spacing:0.12em;font-weight:700;">SDMIMD Mysuru · Verified &amp; Official Entry Pass</p>
        <h1 style="margin:0;font-size:22px;color:#ffffff;">NAISSANCE 2027 — <span style="color:#ff8a3d;">the IGNITE: Beyond Business</span></h1>
        <p style="margin:6px 0 0;color:#d6c7b4;font-size:13px;">${escapeHtml(settings.fest_dates)}</p>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">
          Dear <strong>${escapeHtml(registration.contact_name)}</strong>, welcome to <strong>NAISSANCE 2027 — the IGNITE: Beyond Business</strong> at SDMIMD, Mysuru! Your payment has been verified and your registration for <strong>${escapeHtml(registration.event_name)}</strong> is officially <strong>CONFIRMED</strong>.
        </p>
        <div style="background:#1c1317;border:1px solid #493022;border-radius:10px;padding:18px;text-align:center;margin:16px 0;">
          <div style="color:#ffb606;font-size:12px;font-weight:700;letter-spacing:0.08em;">UNIQUE GATE ENTRY QR PASS</div>
          <div style="font-size:24px;font-weight:bold;margin:4px 0;color:#ffffff;">${escapeHtml(registration.ref_id)}</div>
          ${
            hasInlineQr
              ? `<img src="cid:entrypassqr" alt="Entry Pass QR Code" width="200" height="200" style="display:block;margin:12px auto;border-radius:10px;border:8px solid #ffffff;background:#ffffff;" />`
              : `<div style="font-size:12px;color:#d6c7b4;">Token: <code>${escapeHtml(registration.entry_token)}</code></div>`
          }
          <p style="margin:8px 0 0;font-size:12px;color:#d6c7b4;">Present this unique Entry QR Pass (attached or above) + valid College ID cards at SDMIMD Gate before <strong>${escapeHtml(settings.reporting_time)}</strong>.</p>
        </div>
        <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">
          <tr><td style="padding:5px 0;color:#a89684;">Team / Contingent</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(registration.team_name)}</td></tr>
          <tr><td style="padding:5px 0;color:#a89684;">College</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(registration.college_name)} (${escapeHtml(registration.degree_level)})</td></tr>
          <tr><td style="padding:5px 0;color:#a89684;">Event / Package</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(registration.event_name)}</td></tr>
          <tr><td style="padding:5px 0;color:#a89684;">Account / Bank</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(registration.account_holder_name || '—')} · ${escapeHtml(registration.bank_name || '—')}</td></tr>
          <tr><td style="padding:5px 0;color:#a89684;">Verified Fee</td><td style="padding:5px 0;font-weight:600;text-align:right;">₹${Number(registration.claimed_amount ?? registration.expected_amount).toLocaleString('en-IN')} (${feeProofLabel})</td></tr>
        </table>
        <h3 style="margin:18px 0 8px;font-size:14px;color:#ffb606;">Confirmed Participants (${members.length})</h3>
        <table style="width:100%;border-collapse:collapse;background:#191114;border-radius:8px;overflow:hidden;font-size:13px;">
          <tbody>${memberRows}</tbody>
        </table>
        <div style="margin-top:18px;padding:14px 16px;background:#1a1215;border-left:3px solid #f97316;border-radius:6px;font-size:13px;color:#d6c7b4;line-height:1.55;">
          <strong style="color:#ffffff;">Welcome &amp; Reporting Guidelines:</strong><br/>
          • Report by <strong>${escapeHtml(settings.reporting_time)}</strong> (${escapeHtml(settings.fest_dates)}) with <strong>valid College ID cards</strong>.<br/>
          • <strong>Formal business attire</strong> is mandatory throughout the fest (Extra-Curricular events take place on Day 1 — 5 Feb 2027).<br/>
          • Carry your own <strong>laptops, chargers &amp; USB drives</strong> (except Extra-Curricular-only participants).<br/>
          • <strong>Breakfast, lunch, food coupons &amp; participation certificates</strong> are provided; off-campus accommodation can be coordinated via our team.<br/>
          • One event per student rule applies &amp; registration fees are non-refundable.<br/>
          • <strong>Venue:</strong> ${escapeHtml(settings.venue_address)} (<a href="${escapeHtml(settings.venue_maps_url || 'https://www.sdmimd.ac.in/')}" style="color:#ffb606;">Google Maps</a>)<br/>
          • <strong>Student Coordinators:</strong> Darshan A S (+91 77950 54898) · Kavana S (+91 97311 53170)
        </div>
      </div>
    </div>
  </div>`;
}

async function syncAppsScript(env, payload) {
  let primary = { status: 'NOT_CONFIGURED' };
  const jobs = [];
  if (env.APPS_SCRIPT_WEBHOOK_URL) {
    jobs.push(
      fetch(env.APPS_SCRIPT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({ secret: env.APPS_SCRIPT_SECRET || '', ...payload }),
      })
        .then(async (resp) => {
          const d = await resp.json().catch(() => ({}));
          primary = { status: d.ok ? d.email_status || 'SYNCED' : 'ERROR', error: d.ok ? '' : d.error || 'Webhook error' };
        })
        .catch((err) => {
          primary = { status: 'ERROR', error: err.message || 'Timeout' };
        }),
    );
  }
  if (env.APPS_SCRIPT_EVENTS_WEBHOOK_URL && payload.registration) {
    jobs.push(
      fetch(env.APPS_SCRIPT_EVENTS_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          secret: env.APPS_SCRIPT_EVENTS_SECRET || env.APPS_SCRIPT_SECRET || '',
          action: 'sync_events_only',
          registration: payload.registration,
        }),
      }).catch(() => {}),
    );
  }
  if (jobs.length) await Promise.allSettled(jobs);
  return primary;
}

export default {
  async fetch(request, env, ctx) {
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
      const events = await formatAllEventRows(db, evRows || []);
      const paidTeams = await db.prepare(`SELECT COUNT(*) AS c FROM registrations WHERE payment_status = 'PAID'`).first();
      const paidMembers = await db
        .prepare(`SELECT COALESCE(SUM(member_count), 0) AS s FROM registrations WHERE payment_status = 'PAID'`)
        .first();
      const venueQrDataUrl = await generateQrDataUrl(settings.venue_maps_url || 'https://www.sdmimd.ac.in/');
      const pricing = getContingentPricingConfig();

      return json({
        ok: true,
        settings,
        events,
        stats: {
          total_events: events.length,
          confirmed_teams: paidTeams?.c || 0,
          total_participants: paidMembers?.s || 0,
        },
        pricing,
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
      const degreeLevel = String(body.degree_level || 'PG').trim().toUpperCase();
      const teamName = String(body.team_name || '').trim() || `${collegeName} Contingent`;
      const delegationNotes = String(body.delegation_notes || '').trim().slice(0, 500);
      const selectedRaw = Array.isArray(body.selected_events) ? body.selected_events : [];

      if (contactName.length < 2) return json({ ok: false, error: 'Contingent Head full name required.' }, 400);
      if (phone.replace(/\D/g, '').length < 10) return json({ ok: false, error: 'Valid phone number required.' }, 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ ok: false, error: 'Valid email required.' }, 400);
      if (collegeName.length < 2) return json({ ok: false, error: 'College name required.' }, 400);
      if (degreeLevel !== 'PG') return json({ ok: false, error: 'Contingent registration is exclusively open to Postgraduate (PG) delegations.' }, 400);
      if (selectedRaw.length === 0) return json({ ok: false, error: 'Select at least one arena for your contingent.' }, 400);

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
        const evRow = await db.prepare('SELECT * FROM events WHERE id = ?').bind(evId).first();
        if (!evRow) return json({ ok: false, error: `Invalid arena "${evId}".` }, 404);
        const ev = await formatEventRow(db, evRow);
        if (ev.category !== 'management' || ev.eligibility !== 'PG') {
          return json(
            {
              ok: false,
              error: `${ev.name} is a Non-Academic event. PG Contingent applies only to the 8 Academic events; please register separately for Non-Academic events.`,
            },
            400,
          );
        }
        if (!ev.is_open) return json({ ok: false, error: `Registrations for ${ev.name} are closed.` }, 400);
        if (ev.slots_remaining < teamCount) {
          return json({ ok: false, error: `Only ${ev.slots_remaining} slot(s) remaining in ${ev.name}.` }, 400);
        }

        const validatedTeams = [];
        if (!Array.isArray(item.teams) || item.teams.length !== teamCount) {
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
            const mPhone = String(tMembers[mIdx]?.phone || '').trim();
            const mYear = String(tMembers[mIdx]?.college_year || '').trim();
            if (mName.length < 2 || mPhone.replace(/\D/g, '').length < 10 || !mYear) {
              return json({ ok: false, error: `Enter name, 10-digit phone, and college year for ${ev.name} Team #${tIdx + 1} Member #${mIdx + 1}.` }, 400);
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
            return json({ ok: false, error: `Select one Team Leader for ${ev.name} Team #${tIdx + 1}.` }, 400);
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

      const conflict = await findActiveParticipantConflicts(db, {
        collegeName,
        candidates: contingentMembers,
        excludeRegId: 0,
      });
      if (conflict) return json({ ok: false, error: conflict }, 409);

      const pricingCfg = getContingentPricingConfig();
      const isAllEvents = resolvedItems.length >= pricingCfg.total_events_required;
      const packagePayable = isAllEvents ? pricingCfg.current_package_fee : standardTotal;

      const totalMembersCount = contingentMembers.length || totalTeams;
      const summaryName = `CONTINGENT (${resolvedItems.length}/8 Academic · ${totalTeams} Team${totalTeams > 1 ? 's' : ''}): ${resolvedItems
        .map((x) => `${x.event_name} ×${x.team_count}`)
        .join(', ')}`.slice(0, 220);

      const refId = generateUniqueRefIdWorker();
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
          'PG',
          totalMembersCount,
          standardTotal,
          packagePayable,
          delegationNotes,
          JSON.stringify(resolvedItems),
          now,
          now,
        )
        .run();

      const regId = inserted.meta.last_row_id;
      for (const m of contingentMembers) {
        await db
          .prepare('INSERT INTO team_members (registration_id, member_order, name, phone, college_year, is_leader) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(regId, m.member_order, m.name, m.phone, m.college_year, m.is_leader)
          .run();
      }

      const settings = await getSettingsMap(db);
      const upiUri = buildUpiUri({
        vpa: settings.upi_vpa,
        payeeName: settings.upi_payee_name,
        amount: packagePayable,
        note: refId,
      });
      const upiQrDataUrl = packagePayable > 0 ? await generateQrDataUrl(upiUri) : null;

      return json(
        {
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
      const isElevateLeaderOnly = ev.id === 'elevate';
      const requiredRosterCount = isElevateLeaderOnly ? 2 : memberCount;
      if (isElevateLeaderOnly) {
        if (!Number.isInteger(memberCount) || (memberCount !== 2 && (memberCount < ev.min_members || memberCount > ev.max_members))) {
          return json({ ok: false, error: `Invalid team size for ${ev.name}.` }, 400);
        }
        if (membersInput.length !== 2) {
          return json({ ok: false, error: `${ev.name} requires Team Leader and Deputy Leader details (2 contacts).` }, 400);
        }
      } else {
        if (!Number.isInteger(memberCount) || memberCount < ev.min_members || memberCount > ev.max_members) {
          return json({ ok: false, error: `Invalid team size for ${ev.name}.` }, 400);
        }
        if (membersInput.length !== requiredRosterCount) return json({ ok: false, error: 'Complete all team member details.' }, 400);
      }

      const cleanedMembers = membersInput.map((m, i) => ({
        member_order: i + 1,
        name: String(m?.name || '').trim(),
        phone: String(m?.phone || '').trim(),
        college_year: String(m?.college_year || '').trim(),
        is_leader: i === leaderIndex ? 1 : 0,
      }));
      if (cleanedMembers.some((m) => m.name.length < 2 || m.phone.replace(/\D/g, '').length < 10 || !m.college_year)) {
        return json({ ok: false, error: 'Every team member needs a full name, 10-digit phone number, and college year.' }, 400);
      }
      if (cleanedMembers.filter((m) => m.is_leader === 1).length !== 1) {
        return json({ ok: false, error: 'Select exactly one Team Leader.' }, 400);
      }

      const conflict = await findActiveParticipantConflicts(db, {
        collegeName,
        checkEmail: email,
        checkContactPhone: phone,
        candidates: cleanedMembers,
        excludeRegId: 0,
      });
      if (conflict) return json({ ok: false, error: conflict }, 409);

      const refId = generateUniqueRefIdWorker();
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
          requiredRosterCount,
          ev.team_fee,
          ev.team_fee,
          now,
          now,
        )
        .run();

      const regId = inserted.meta.last_row_id;
      for (const m of cleanedMembers) {
        await db
          .prepare('INSERT INTO team_members (registration_id, member_order, name, phone, college_year, is_leader) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(regId, m.member_order, m.name, m.phone, m.college_year, m.is_leader)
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
          bank_account_name: settings.bank_account_name,
          bank_account_no: settings.bank_account_no,
          bank_branch: settings.bank_branch,
          bank_ifsc: settings.bank_ifsc,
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

      const isContingent = reg.registration_type === 'CONTINGENT';
      if (!isContingent && body.is_bulk_payment) {
        return json({ ok: false, error: 'Combined / Bulk Transfer is only supported in Contingent mode.' }, 400);
      }
      const isBulk = isContingent ? 1 : 0;
      const bulkNote = String(body.bulk_note || '').trim().slice(0, 240);
      const accountHolderName = String(body.account_holder_name || '').trim().slice(0, 120);
      const bankName = String(body.bank_name || '').trim().slice(0, 120);
      const utrClean = String(body.utr_number || '').trim().replace(/\s+/g, '').toUpperCase();
      const claimedAmount =
        body.claimed_amount !== undefined && body.claimed_amount !== ''
          ? Math.max(0, Math.round(Number(body.claimed_amount)))
          : reg.expected_amount;

      if (accountHolderName.length < 2) return json({ ok: false, error: 'Please enter the Bank Account Holder Name.' }, 400);
      if (bankName.length < 2) return json({ ok: false, error: 'Please enter the Bank Name used for transfer.' }, 400);
      if (utrClean && (utrClean.length < 4 || utrClean.length > 40 || !/^[A-Z0-9_-]+$/.test(utrClean))) {
        return json({ ok: false, error: 'If entering a UTR / UPI Transaction ID, use 4–40 alphanumeric characters (or leave blank and upload your screenshot).' }, 400);
      }

      const regFull = await getRegWithMembers(db, reg);
      const conflict = await findActiveParticipantConflicts(db, {
        collegeName: reg.college_name,
        checkEmail: isContingent ? '' : reg.email,
        checkContactPhone: isContingent ? '' : reg.phone,
        candidates: regFull.members,
        excludeRegId: reg.id,
      });
      if (conflict) return json({ ok: false, error: conflict }, 409);

      if (utrClean && reg.expected_amount > 0 && !isBulk) {
        const dup = await db
          .prepare(
            `SELECT ref_id FROM registrations WHERE UPPER(utr_number) = ? AND utr_number != '' AND payment_status != 'REJECTED' AND is_bulk_payment = 0 AND id != ?`,
          )
          .bind(utrClean, reg.id)
          .first();
        if (dup) {
          return json(
            { ok: false, error: `UTR ${utrClean} is already linked to ${dup.ref_id}. Each PG/UG team registration must have a unique UPI transaction ID.` },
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
      if (reg.expected_amount > 0 && !screenshotStored) {
        return json({ ok: false, error: 'Please upload your UPI payment screenshot or transaction receipt (mandatory).' }, 400);
      }

      const now = new Date().toISOString();
      await db
        .prepare(
          `UPDATE registrations SET utr_number = ?, claimed_amount = ?, account_holder_name = ?, bank_name = ?, is_bulk_payment = ?, bulk_note = ?, screenshot_data = ?, payment_status = 'PENDING_VERIFICATION', updated_at = ? WHERE id = ?`,
        )
        .bind(utrClean, claimedAmount, accountHolderName, bankName, isBulk, bulkNote, screenshotStored, now, reg.id)
        .run();

      const full = await getRegWithMembers(db, await db.prepare('SELECT * FROM registrations WHERE id = ?').bind(reg.id).first());
      const settings = await getSettingsMap(db);
      const subject = `[NAISSANCE 2027 Received] Application ${full.ref_id} — ${full.event_name}`;
      const htmlBody = buildRegistrationReceivedHtml({ registration: full, members: full.members, settings });
      const relay = await syncAppsScript(env, {
        action: 'registration_received_email',
        registration: full,
        email_subject: subject,
        email_html: htmlBody,
      });
      await db
        .prepare(
          `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at) VALUES (?, ?, ?, ?, ?, '', ?)`,
        )
        .bind(full.ref_id, full.email, subject, htmlBody, relay.status || 'QUEUED_PREVIEW', now)
        .run();

      return json({
        ok: true,
        ref_id: reg.ref_id,
        payment_status: 'PENDING_VERIFICATION',
        utr_number: utrClean,
        claimed_amount: claimedAmount,
        emailResult: relay,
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
      const entryQrPayload =
        full.payment_status === 'PAID' && full.entry_token ? buildEntryScanUrl(url.origin, full.entry_token) : null;
      const entryQrDataUrl = entryQrPayload ? await generateQrDataUrl(entryQrPayload) : null;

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
        const [{ results: evRows }, { results: regRows }, { results: allMembers }, { results: outbox }] = await Promise.all([
          db.prepare('SELECT * FROM events ORDER BY sort_order ASC').all(),
          db
            .prepare(
              `SELECT id, ref_id, event_id, event_name, team_name, contact_name, phone, email,
                      college_name, degree_level, member_count, standard_fee, expected_amount,
                      claimed_amount, utr_number, account_holder_name, bank_name, is_bulk_payment,
                      bulk_note, (CASE WHEN screenshot_data != '' THEN 1 ELSE 0 END) AS has_screenshot,
                      payment_status, entry_token, checked_in, checked_in_at, admin_note,
                      registration_type, contingent_events_json, approved_at, created_at, updated_at
               FROM registrations WHERE payment_status != 'DRAFT' ORDER BY created_at DESC`,
            )
            .all(),
          db
            .prepare(
              `SELECT tm.registration_id, tm.id, tm.member_order, tm.name, tm.phone, tm.college_year, tm.is_leader
               FROM team_members tm
               JOIN registrations r ON r.id = tm.registration_id
               WHERE r.payment_status != 'DRAFT'
               ORDER BY tm.member_order ASC`,
            )
            .all(),
          db
            .prepare(
              'SELECT id, ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at FROM email_outbox ORDER BY id DESC LIMIT 100',
            )
            .all(),
        ]);

        const events = await formatAllEventRows(db, evRows || []);
        const membersByReg = new Map();
        for (const m of allMembers || []) {
          const list = membersByReg.get(m.registration_id) || [];
          list.push(m);
          membersByReg.set(m.registration_id, list);
        }
        const registrations = (regRows || []).map((r) => {
          let contingentEvents = [];
          try {
            contingentEvents = JSON.parse(r.contingent_events_json || '[]');
          } catch {}
          return {
            ...r,
            has_screenshot: Boolean(r.has_screenshot),
            registration_type: r.registration_type || 'TEAM',
            contingent_events: contingentEvents,
            members: membersByReg.get(r.id) || [],
          };
        });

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
        const qrPayload = buildEntryScanUrl(url.origin, updated.entry_token);
        const qrPngBase64 = generateQrPngBase64(qrPayload);
        const htmlBody = buildConfirmationHtml({ registration: updated, members: updated.members, settings, hasInlineQr: true });

        const outIns = await db
          .prepare(
            `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at) VALUES (?, ?, ?, ?, 'DISPATCHING', '', ?)`,
          )
          .bind(updated.ref_id, updated.email, subject, htmlBody, now)
          .run();
        const outboxId = outIns.meta?.last_row_id;

        const dispatchWork = async () => {
          const relay = await syncAppsScript(env, {
            action: 'approve_and_email',
            registration: updated,
            email_subject: subject,
            email_html: htmlBody,
            qr_png_base64: qrPngBase64,
          });
          if (outboxId) {
            await db
              .prepare('UPDATE email_outbox SET delivery_status = ?, error_message = ? WHERE id = ?')
              .bind(relay.status || 'SYNCED', relay.error || '', outboxId)
              .run();
          }
          return relay;
        };

        if (ctx?.waitUntil) {
          ctx.waitUntil(dispatchWork());
          return json({ ok: true, registration: updated, emailResult: { status: 'DISPATCHING' } });
        }
        const relay = await dispatchWork();
        return json({ ok: true, registration: updated, emailResult: relay });
      }

      const rejectMatch = pathname.match(/^\/api\/admin\/registrations\/([^/]+)\/reject$/);
      if (rejectMatch && request.method === 'POST') {
        const refId = decodeURIComponent(rejectMatch[1]).toUpperCase();
        const reg = await db.prepare('SELECT * FROM registrations WHERE UPPER(ref_id) = ?').bind(refId).first();
        if (!reg) return json({ ok: false, error: 'Registration not found.' }, 404);
        const body = await request.json().catch(() => ({}));
        await db
          .prepare(`UPDATE registrations SET payment_status = 'REJECTED', admin_note = ?, updated_at = ? WHERE id = ?`)
          .bind(String(body.admin_note || 'UTR verification failed.'), new Date().toISOString(), reg.id)
          .run();
        const updated = await getRegWithMembers(db, await db.prepare('SELECT * FROM registrations WHERE id = ?').bind(reg.id).first());
        const syncJob = syncAppsScript(env, { action: 'sync_registration', registration: updated });
        if (ctx?.waitUntil) ctx.waitUntil(syncJob);
        else await syncJob;
        return json({ ok: true, ref_id: reg.ref_id, payment_status: 'REJECTED' });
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
        const updated = await getRegWithMembers(db, await db.prepare('SELECT * FROM registrations WHERE id = ?').bind(reg.id).first());
        const syncJob = syncAppsScript(env, { action: 'sync_registration', registration: updated });
        if (ctx?.waitUntil) ctx.waitUntil(syncJob);
        else await syncJob;
        return json({ ok: true, ref_id: reg.ref_id, checked_in: Boolean(next), checked_in_at: now });
      }

      if (pathname === '/api/admin/verify-qr' && request.method === 'POST') {
        const body = await request.json();
        const input = extractTokenOrRef(body.token_or_ref);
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
          const qrPayload = buildEntryScanUrl(url.origin, updated.entry_token);
          const qrPngBase64 = generateQrPngBase64(qrPayload);
          const htmlBody = buildConfirmationHtml({ registration: updated, members: updated.members, settings, hasInlineQr: true });
          const outIns = await db
            .prepare(
              `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at) VALUES (?, ?, ?, ?, 'DISPATCHING', '', ?)`,
            )
            .bind(updated.ref_id, updated.email, subject, htmlBody, now)
            .run();
          const outboxId = outIns.meta?.last_row_id;
          const job = async () => {
            const relay = await syncAppsScript(env, {
              action: 'approve_and_email',
              registration: updated,
              email_subject: subject,
              email_html: htmlBody,
              qr_png_base64: qrPngBase64,
            });
            if (outboxId) {
              await db
                .prepare('UPDATE email_outbox SET delivery_status = ?, error_message = ? WHERE id = ?')
                .bind(relay.status || 'SYNCED', relay.error || '', outboxId)
                .run();
            }
          };
          if (ctx?.waitUntil) ctx.waitUntil(job());
          else await job();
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
        const allFull = await Promise.all((rows || []).map((r) => getRegWithMembers(db, r)));
        const fullRows = allFull.filter((r) => {
          if (!eventFilter || eventFilter === 'ALL') return true;
          if (r.event_id === eventFilter) return true;
          if (r.registration_type === 'CONTINGENT' && Array.isArray(r.contingent_events)) {
            return r.contingent_events.some((ce) => ce.event_id === eventFilter);
          }
          return false;
        });

        if (pathname === '/api/admin/export-participants.csv') {
          const header = ['Ref ID', 'Category', 'Status', 'Event', 'Team Name', 'Participant #', 'Name', 'Phone', 'College Year / Roster', 'Role', 'College', 'Degree', 'Email', 'Account Holder Name', 'Bank Name', 'Checked In'];
          const dataRows = [];
          for (const r of fullRows) {
            const cat = r.registration_type === 'CONTINGENT' ? 'CONTINGENT' : r.degree_level;
            r.members.forEach((m, i) => {
              dataRows.push([r.ref_id, cat, r.payment_status, r.event_name, r.team_name, i + 1, m.name, m.phone || '', m.college_year, m.is_leader ? 'TEAM LEADER' : 'MEMBER', r.college_name, r.degree_level, r.email, r.account_holder_name || '', r.bank_name || '', r.checked_in ? 'YES' : 'NO']);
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
            ? ['Ref ID', 'Status', 'Delegation Track', 'Contingent Name', 'College', 'Contingent Head', 'Phone', 'Email', 'Total Participants', 'Selected Events', 'Teams & Members Breakdown', 'Standard Fee', 'Amount Transferred', 'Account Holder Name', 'Bank Name', 'UTR', 'Note', 'Checked In']
            : ['Ref ID', 'Category', 'Status', 'Event', 'Team Name', 'College', 'Degree', 'Contact', 'Phone', 'Email', 'Members', 'Leader', 'M1', 'M1 Phone', 'M1 Year', 'M2', 'M2 Phone', 'M2 Year', 'M3', 'M3 Phone', 'M3 Year', 'M4', 'M4 Phone', 'M4 Year', 'M5', 'M5 Phone', 'M5 Year', 'M6', 'M6 Phone', 'M6 Year', 'Fee', 'Paid', 'Account Holder Name', 'Bank Name', 'UTR', 'Bulk', 'Note', 'Checked In'];

        const dataRows = [];
        for (const r of fullRows) {
          if (catFilter === 'CONTINGENT') {
            const rosterStr = r.members.map((m, idx) => `${idx + 1}. ${m.name} (${m.phone || '-'}) [${m.college_year}]${m.is_leader ? ' (Leader)' : ''}`).join(' | ');
            dataRows.push([r.ref_id, r.payment_status, r.degree_level, r.team_name, r.college_name, r.contact_name, r.phone, r.email, r.member_count, r.event_name, rosterStr, r.standard_fee, r.claimed_amount ?? r.expected_amount, r.account_holder_name || '', r.bank_name || '', r.utr_number || '', [r.bulk_note, r.admin_note].filter(Boolean).join(' / '), r.checked_in ? 'YES' : 'NO']);
          } else {
            const leader = r.members.find((m) => m.is_leader) || r.members[0];
            const mc = [];
            for (let i = 0; i < 6; i++) {
              mc.push(r.members[i]?.name || '', r.members[i]?.phone || '', r.members[i]?.college_year || '');
            }
            dataRows.push([r.ref_id, r.registration_type === 'CONTINGENT' ? 'CONTINGENT' : r.degree_level, r.payment_status, r.event_name, r.team_name, r.college_name, r.degree_level, r.contact_name, r.phone, r.email, r.member_count, leader?.name || '', ...mc, r.standard_fee, r.claimed_amount ?? r.expected_amount, r.account_holder_name || '', r.bank_name || '', r.utr_number || '', r.is_bulk_payment ? 'YES' : 'NO', [r.bulk_note, r.admin_note].filter(Boolean).join(' / '), r.checked_in ? 'YES' : 'NO']);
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
