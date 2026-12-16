import fs from 'node:fs';
import QRCode from 'qrcode';
import nodemailer from 'nodemailer';

export function loadEnvFile(envPath) {
  const env = {};
  if (!fs.existsSync(envPath)) return env;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
  return env;
}

export function buildUpiUri({ vpa, payeeName, amount, note }) {
  const cleanVpa = String(vpa || '').trim();
  const cleanName = String(payeeName || 'NAISSANCE 2027').trim();
  const numericAmount = Math.max(0, Number(amount) || 0).toFixed(2);
  const cleanNote = String(note || 'NAISSANCE 2027 Registration').trim().slice(0, 60);

  const params = new URLSearchParams({
    pa: cleanVpa,
    pn: cleanName,
    am: numericAmount,
    cu: 'INR',
    tn: cleanNote,
  });
  return `upi://pay?${params.toString()}`;
}

export async function generateQrDataUrl(text, darkColor = '#140c08', lightColor = '#ffffff') {
  return QRCode.toDataURL(String(text), {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 340,
    color: { dark: darkColor, light: lightColor },
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildRegistrationReceivedHtml({ registration, members, settings }) {
  const memberRows = members
    .map(
      (m, idx) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #2b211c;color:#f7f1e8;">${idx + 1}. ${escapeHtml(m.name)}${
          m.is_leader
            ? ' <span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:#ffb606;color:#140c08;font-size:11px;font-weight:700;">TEAM LEADER</span>'
            : ''
        }</td>
        <td style="padding:10px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.phone || '—')}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.college_year)}</td>
      </tr>`,
    )
    .join('');

  return `
  <div style="background:#0a0709;padding:28px 16px;font-family:'Segoe UI',Arial,sans-serif;color:#f7f1e8;">
    <div style="max-width:620px;margin:0 auto;background:#140e11;border:1px solid #442b1c;border-top:4px solid #ffb606;border-radius:16px;overflow:hidden;">
      <div style="padding:26px 28px;background:linear-gradient(135deg,#1d1012,#120b0d);border-bottom:1px solid #2f2019;">
        <p style="margin:0 0 6px;color:#ffb606;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:700;">SDMIMD Mysuru · Registration Received</p>
        <h1 style="margin:0;font-size:24px;color:#ffffff;">NAISSANCE 2027 — <span style="color:#ff8a3d;">the IGNITE: Beyond Business</span></h1>
        <p style="margin:6px 0 0;color:#d6c7b4;font-size:14px;">${escapeHtml(settings.fest_dates)}</p>
      </div>
      <div style="padding:26px 28px;">
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">
          Dear <strong>${escapeHtml(registration.contact_name)}</strong>, thank you for registering for <strong>${escapeHtml(registration.event_name)}</strong>! We have received your registration details and payment proof (${registration.utr_number ? `UTR: <code>${escapeHtml(registration.utr_number)}</code>` : 'Proof Screenshot Attached'}).
        </p>

        <div style="background:#1c1317;border:1px solid #493022;border-radius:12px;padding:18px;margin:18px 0;text-align:center;">
          <div style="font-size:12px;color:#ffb606;letter-spacing:0.1em;text-transform:uppercase;font-weight:700;">Your Reference ID</div>
          <div style="font-size:26px;font-weight:800;color:#ffffff;letter-spacing:0.06em;margin:6px 0;">${escapeHtml(registration.ref_id)}</div>
          <p style="margin:6px 0 0;font-size:13px;color:#ffd166;">Status: Pending Organizer Verification</p>
          <p style="margin:6px 0 0;font-size:12px;color:#d6c7b4;">Once our team verifies your payment screenshot/UTR, you will receive a <strong>second email</strong> with your Welcome Note, Official Confirmed Entry Pass &amp; Unique Gate QR Code.</p>
        </div>

        <table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;">
          <tr><td style="padding:6px 0;color:#a89684;">Team / Contingent</td><td style="padding:6px 0;font-weight:600;text-align:right;">${escapeHtml(registration.team_name)}</td></tr>
          <tr><td style="padding:6px 0;color:#a89684;">College</td><td style="padding:6px 0;font-weight:600;text-align:right;">${escapeHtml(registration.college_name)} (${escapeHtml(registration.degree_level)})</td></tr>
          <tr><td style="padding:6px 0;color:#a89684;">Account Holder</td><td style="padding:6px 0;font-weight:600;text-align:right;">${escapeHtml(registration.account_holder_name || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:#a89684;">Bank Name</td><td style="padding:6px 0;font-weight:600;text-align:right;">${escapeHtml(registration.bank_name || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:#a89684;">Transferred Amount</td><td style="padding:6px 0;font-weight:600;text-align:right;">₹${Number(registration.claimed_amount ?? registration.expected_amount).toLocaleString('en-IN')} (${registration.utr_number ? `UTR: ${escapeHtml(registration.utr_number)}` : 'Proof Screenshot Attached'})</td></tr>
        </table>

        <h3 style="margin:20px 0 8px;font-size:15px;color:#ffb606;">Submitted Participants (${members.length})</h3>
        <table style="width:100%;border-collapse:collapse;background:#191114;border-radius:8px;overflow:hidden;font-size:13px;">
          <thead>
            <tr style="background:#26191e;text-align:left;">
              <th style="padding:10px 12px;color:#ffb606;">Participant</th>
              <th style="padding:10px 12px;color:#ffb606;">Phone</th>
              <th style="padding:10px 12px;color:#ffb606;">Year</th>
            </tr>
          </thead>
          <tbody>${memberRows}</tbody>
        </table>
        <p style="margin:18px 0 0;font-size:12px;color:#d6c7b4;line-height:1.5;">
          Track your verification status anytime at <a href="https://naissance-2027.pages.dev/track" style="color:#ffb606;">naissance-2027.pages.dev/track</a>.<br/>
          Enquiries: <strong>Darshan A S</strong> (+91 77950 54898) · <strong>Kavana S</strong> (+91 97311 53170)
        </p>
      </div>
    </div>
  </div>`;
}

export function buildConfirmationHtml({ registration, members, settings, hasInlineQr }) {
  const memberRows = members
    .map(
      (m, idx) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #2b211c;color:#f7f1e8;">${idx + 1}. ${escapeHtml(m.name)}${
          m.is_leader
            ? ' <span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:#ffb606;color:#140c08;font-size:11px;font-weight:700;">TEAM LEADER</span>'
            : ''
        }</td>
        <td style="padding:10px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.phone || '—')}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #2b211c;color:#d6c7b4;">${escapeHtml(m.college_year)}</td>
      </tr>`,
    )
    .join('');

  return `
  <div style="background:#0a0709;padding:28px 16px;font-family:'Segoe UI',Arial,sans-serif;color:#f7f1e8;">
    <div style="max-width:620px;margin:0 auto;background:#140e11;border:1px solid #442b1c;border-top:4px solid #ffb606;border-radius:16px;overflow:hidden;">
      <div style="padding:26px 28px;background:linear-gradient(135deg,#1d1012,#120b0d);border-bottom:1px solid #2f2019;">
        <p style="margin:0 0 6px;color:#ffb606;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:700;">SDMIMD Mysuru · Official Entry Pass</p>
        <h1 style="margin:0;font-size:24px;color:#ffffff;">NAISSANCE 2027 — <span style="color:#ff8a3d;">the IGNITE: Beyond Business</span></h1>
        <p style="margin:6px 0 0;color:#d6c7b4;font-size:14px;">${escapeHtml(settings.fest_dates)}</p>
      </div>
      <div style="padding:26px 28px;">
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">
          Dear <strong>${escapeHtml(registration.contact_name)}</strong>, your payment has been verified and your registration for <strong>${escapeHtml(registration.event_name)}</strong> is officially <strong>CONFIRMED</strong>!
        </p>

        <div style="background:#1c1317;border:1px solid #493022;border-radius:12px;padding:18px;margin:18px 0;text-align:center;">
          <div style="font-size:12px;color:#ffb606;letter-spacing:0.1em;text-transform:uppercase;font-weight:700;">Unique Gate Entry QR Pass</div>
          <div style="font-size:26px;font-weight:800;color:#ffffff;letter-spacing:0.06em;margin:6px 0;">${escapeHtml(registration.ref_id)}</div>
          ${
            hasInlineQr
              ? `<img src="cid:entrypassqr" alt="Entry Pass QR Code" width="200" height="200" style="display:block;margin:12px auto;border-radius:10px;border:8px solid #ffffff;background:#ffffff;" />`
              : `<p style="color:#d6c7b4;font-size:13px;">Pass Token: <code>${escapeHtml(registration.entry_token)}</code></p>`
          }
          <p style="margin:8px 0 0;font-size:12px;color:#d6c7b4;">Show this unique QR Pass + valid College ID cards at SDMIMD Gate before <strong>${escapeHtml(settings.reporting_time)}</strong>.</p>
        </div>

        <table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;">
          <tr><td style="padding:6px 0;color:#a89684;">Team / Contingent</td><td style="padding:6px 0;font-weight:600;text-align:right;">${escapeHtml(registration.team_name)}</td></tr>
          <tr><td style="padding:6px 0;color:#a89684;">College</td><td style="padding:6px 0;font-weight:600;text-align:right;">${escapeHtml(registration.college_name)} (${escapeHtml(registration.degree_level)})</td></tr>
          <tr><td style="padding:6px 0;color:#a89684;">Event / Package</td><td style="padding:6px 0;font-weight:600;text-align:right;">${escapeHtml(registration.event_name)}</td></tr>
          <tr><td style="padding:6px 0;color:#a89684;">Account / Bank</td><td style="padding:6px 0;font-weight:600;text-align:right;">${escapeHtml(registration.account_holder_name || '—')} · ${escapeHtml(registration.bank_name || '—')}</td></tr>
          <tr><td style="padding:6px 0;color:#a89684;">Verified Fee</td><td style="padding:6px 0;font-weight:600;text-align:right;">₹${Number(registration.claimed_amount ?? registration.expected_amount).toLocaleString('en-IN')} (${registration.utr_number ? `UTR: ${escapeHtml(registration.utr_number)}` : 'Screenshot Verified'})</td></tr>
        </table>

        <h3 style="margin:20px 0 8px;font-size:15px;color:#ffb606;">Registered Participants (${members.length})</h3>
        <table style="width:100%;border-collapse:collapse;background:#191114;border-radius:8px;overflow:hidden;font-size:13px;">
          <thead>
            <tr style="background:#26191e;text-align:left;">
              <th style="padding:10px 12px;color:#ffb606;">Participant</th>
              <th style="padding:10px 12px;color:#ffb606;">Phone</th>
              <th style="padding:10px 12px;color:#ffb606;">Year</th>
            </tr>
          </thead>
          <tbody>${memberRows}</tbody>
        </table>

        <div style="margin-top:22px;padding:14px 16px;background:#1a1215;border-left:3px solid #f97316;border-radius:6px;font-size:13px;color:#d6c7b4;line-height:1.55;">
          <strong style="color:#ffffff;">Welcome &amp; Important Reporting Guidelines:</strong><br/>
          • Report by <strong>${escapeHtml(settings.reporting_time)}</strong> (${escapeHtml(settings.fest_dates)}) with <strong>valid College ID cards</strong>.<br/>
          • <strong>Formal business attire</strong> is mandatory throughout the fest (Extra-Curricular events take place on 5th Feb 2027).<br/>
          • Carry your own <strong>laptops, chargers &amp; USB drives</strong> (except Extra-Curricular-only participants).<br/>
          • <strong>Breakfast, lunch, food coupons &amp; participation certificates</strong> are provided; off-campus accommodation is available.<br/>
          • One event per student rule applies &amp; registration fees are non-refundable.<br/>
          • <strong>Venue:</strong> ${escapeHtml(settings.venue_address)} (<a href="${escapeHtml(settings.venue_maps_url || 'https://www.sdmimd.ac.in/')}" style="color:#ffb606;">Google Maps</a>)<br/>
          • <strong>Enquiries:</strong> Darshan A S (+91 77950 54898) · Kavana S (+91 97311 53170)
        </div>
      </div>
    </div>
  </div>`;
}

export async function syncToAppsScript({ action, registration, emailSubject, emailHtml, entryQrDataUrl }) {
  const webhookUrl = process.env.APPS_SCRIPT_WEBHOOK_URL?.trim();
  const eventsWebhookUrl = process.env.APPS_SCRIPT_EVENTS_WEBHOOK_URL?.trim();
  let primaryResult = { status: 'NOT_CONFIGURED' };

  const qrBase64 =
    entryQrDataUrl && entryQrDataUrl.startsWith('data:image/png;base64,')
      ? entryQrDataUrl.split(',')[1]
      : '';

  const jobs = [];
  if (webhookUrl) {
    jobs.push(
      fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          secret: process.env.APPS_SCRIPT_SECRET || '',
          action,
          registration,
          email_subject: emailSubject || '',
          email_html: emailHtml || '',
          qr_png_base64: qrBase64,
        }),
      })
        .then(async (resp) => {
          const data = await resp.json().catch(() => ({}));
          primaryResult = { status: data.ok ? data.email_status || 'SYNCED' : 'ERROR', detail: data };
        })
        .catch((err) => {
          primaryResult = { status: 'ERROR', error: err.message };
        }),
    );
  }

  if (eventsWebhookUrl) {
    jobs.push(
      fetch(eventsWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          secret: process.env.APPS_SCRIPT_EVENTS_SECRET || process.env.APPS_SCRIPT_SECRET || '',
          action: 'sync_events_only',
          registration,
        }),
      }).catch(() => {}),
    );
  }

  if (jobs.length) await Promise.allSettled(jobs);
  return primaryResult;
}

function getSmtpTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
    auth: { user, pass },
  });
}

async function sendEmailRecord({ db, action, subject, htmlBody, registration, entryQrDataUrl = null }) {
  const now = new Date().toISOString();
  const appsRes = await syncToAppsScript({
    action,
    registration,
    emailSubject: subject,
    emailHtml: htmlBody,
    entryQrDataUrl,
  });

  if (appsRes.status && appsRes.status.startsWith('SENT')) {
    db.prepare(
      `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at)
       VALUES (?, ?, ?, ?, 'SENT_APPS_SCRIPT', '', ?)`,
    ).run(registration.ref_id, registration.email, subject, htmlBody, now);
    return { status: 'SENT_APPS_SCRIPT' };
  }

  const transporter = getSmtpTransporter();
  if (!transporter) {
    db.prepare(
      `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at)
       VALUES (?, ?, ?, ?, 'QUEUED_PREVIEW', 'SMTP/Apps Script not configured; available in Admin Outbox & Pass Tracker.', ?)`,
    ).run(registration.ref_id, registration.email, subject, htmlBody, now);
    return { status: 'QUEUED_PREVIEW' };
  }

  try {
    const attachments = [];
    if (entryQrDataUrl && entryQrDataUrl.startsWith('data:image/png;base64,')) {
      attachments.push({
        filename: `${registration.ref_id}-pass-qr.png`,
        content: Buffer.from(entryQrDataUrl.split(',')[1], 'base64'),
        cid: 'entrypassqr',
      });
    }

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: registration.email,
      subject,
      html: htmlBody,
      attachments,
    });

    db.prepare(
      `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at)
       VALUES (?, ?, ?, ?, 'SENT', '', ?)`,
    ).run(registration.ref_id, registration.email, subject, htmlBody, now);
    return { status: 'SENT' };
  } catch (err) {
    db.prepare(
      `INSERT INTO email_outbox (ref_id, recipient_email, subject, html_body, delivery_status, error_message, created_at)
       VALUES (?, ?, ?, ?, 'FAILED', ?, ?)`,
    ).run(registration.ref_id, registration.email, subject, htmlBody, err.message || 'SMTP send failed', now);
    return { status: 'FAILED', error: err.message };
  }
}

export async function dispatchRegistrationReceivedEmail({ db, registration, members, settings }) {
  const subject = `[NAISSANCE 2027 Received] Application ${registration.ref_id} — ${registration.event_name}`;
  const htmlBody = buildRegistrationReceivedHtml({ registration, members, settings });
  return sendEmailRecord({ db, action: 'registration_received_email', subject, htmlBody, registration });
}

export async function dispatchConfirmationEmail({ db, registration, members, settings, entryQrDataUrl }) {
  const subject = `[NAISSANCE 2027 Confirmed] Entry Pass ${registration.ref_id} — ${registration.event_name}`;
  const htmlBody = buildConfirmationHtml({
    registration,
    members,
    settings,
    hasInlineQr: Boolean(entryQrDataUrl),
  });
  return sendEmailRecord({ db, action: 'approve_and_email', subject, htmlBody, registration, entryQrDataUrl });
}

export function extractBankCsvMatches(csvText, pendingRegistrations) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const normalizedPending = pendingRegistrations.map((reg) => ({
    ...reg,
    utrClean: String(reg.utr_number || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
  }));

  const matches = [];
  const matchedRefs = new Set();

  for (const reg of normalizedPending) {
    if (!reg.utrClean || reg.utrClean.length < 6) continue;
    for (let idx = 0; idx < lines.length; idx++) {
      const rowUpper = lines[idx].toUpperCase();
      if (rowUpper.includes(reg.utrClean)) {
        const expected = String(reg.claimed_amount ?? reg.expected_amount);
        const amountMatched =
          rowUpper.includes(expected) || rowUpper.includes(`${expected}.00`) || rowUpper.includes(`${expected}.0`);
        matches.push({
          ref_id: reg.ref_id,
          team_name: reg.team_name,
          event_name: reg.event_name,
          utr_number: reg.utr_number,
          expected_amount: reg.expected_amount,
          claimed_amount: reg.claimed_amount ?? reg.expected_amount,
          amount_matched: amountMatched,
          csv_line_number: idx + 1,
          csv_excerpt: lines[idx].slice(0, 140),
        });
        matchedRefs.add(reg.ref_id);
        break;
      }
    }
  }

  return {
    total_lines_scanned: lines.length,
    matched_count: matches.length,
    matches,
    unmatched_pending_count: normalizedPending.length - matchedRefs.size,
  };
}

export function toCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildExcelXls(sheetTitle, headers, rows) {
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
