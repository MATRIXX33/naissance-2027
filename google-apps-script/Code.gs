/**
 * NAISSANCE 2027 — the IGNITE: Beyond Business
 * PRIMARY Google Apps Script (NAISSANCE Email ID Spreadsheet)
 *
 * Deployed as Web App from your NAISSANCE Gmail ID (`Execute as: Me`, `Who has access: Anyone`).
 * Linked in Cloudflare Pages -> APPS_SCRIPT_WEBHOOK_URL
 *
 * Functions:
 *   1) Sends BOTH automated emails strictly from your NAISSANCE email ID:
 *      - Email #1 (action === 'registration_received_email'): Thank-you & payment proof receipt
 *      - Email #2 (action === 'approve_and_email'): Verified welcome note + Entry Pass + Gate QR PNG
 *   2) Maintains 12 separate Event tabs (01 IGNIS ... 12 MIND SPARK) across PG, UG & Contingent:
 *      - STRICTLY ONE ROW = ONE MEMBER (Row 1 = Team Leader & M1, Row 2 = M2, Row 3 = M3, etc.)
 *      - Updates cleanly in-place whenever Payment Status or Checked In changes.
 */

const SHARED_SECRET = 'NAISSANCE 2027';
const SENDER_NAME = 'NAISSANCE 2027 · SDMIMD Mysuru';

const EVENT_TAB_NAMES = {
  'ignis': '01 IGNIS (Best Manager)',
  'beyond-paradigm': '02 BEYOND PARADIGM (BMT)',
  'venture-verse': '03 VENTURE VERSE (B-Plan)',
  'aureon': '04 AUREON (Finance)',
  'the-ascension': '05 THE ASCENSION (Mktg)',
  'ignyx': '06 INFERNUS (HR)',
  'glitchx': '07 GLITCHX (Analytics)',
  'wolfs-redemption': '08 WOLFS REDEMPTION (Quiz)',
  'elevate': '09 ELEVATE (Dance)',
  'resonance': '10 RESONANCE (Singing)',
  'parallax': '11 PARALLAX (Photo)',
  'mind-spark': '12 MIND SPARK (Chess)'
};

const MEMBER_ROW_HEADERS = [
  'Ref ID',
  'Category',
  'Payment Status',
  'Event Name',
  'Team Name',
  'College Name',
  'Degree',
  'Member Slot',
  'Participant Name',
  'Participant Phone',
  'College Year',
  'Is Team Leader',
  'Primary Contact Name',
  'Primary Contact Phone',
  'Primary Contact Email',
  'Team Size',
  'Standard Fee (INR)',
  'Amount Transferred (INR)',
  'Account Holder Name',
  'Bank Name',
  'UTR Number',
  'Notes',
  'Entry Token',
  'Checked In',
  'Updated At (IST)'
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const payload = JSON.parse(e.postData.contents || '{}');
    if (SHARED_SECRET && SHARED_SECRET !== 'REPLACE_WITH_YOUR_APPS_SCRIPT_SECRET') {
      if (payload.secret !== SHARED_SECRET) {
        return jsonResponse({ ok: false, error: 'Unauthorized webhook secret.' });
      }
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const reg = payload.registration;
    if (!reg || !reg.ref_id) {
      return jsonResponse({ ok: false, error: 'Missing registration object.' });
    }

    syncTwelveEventTabs(ss, reg);

    let emailStatus = 'SKIPPED';
    const shouldEmail = payload.action === 'approve_and_email' || payload.action === 'registration_received_email';
    if (shouldEmail && payload.email_html && reg.email) {
      try {
        const mailOpts = {
          to: reg.email,
          subject: payload.email_subject || ('[NAISSANCE 2027] ' + reg.ref_id),
          htmlBody: payload.email_html,
          name: SENDER_NAME,
        };
        if (payload.action === 'approve_and_email' && payload.qr_png_base64) {
          const blob = Utilities.newBlob(
            Utilities.base64Decode(payload.qr_png_base64),
            'image/png',
            reg.ref_id + '-entry-pass.png'
          );
          mailOpts.inlineImages = { entrypassqr: blob };
          mailOpts.attachments = [blob];
        }
        MailApp.sendEmail(mailOpts);
        emailStatus = payload.action === 'approve_and_email' ? 'SENT_VERIFIED_PASS' : 'SENT_REGISTRATION_RECEIPT';
      } catch (mailErr) {
        emailStatus = 'FAILED: ' + mailErr.message;
      }
    }

    return jsonResponse({ ok: true, ref_id: reg.ref_id, email_status: emailStatus, synced: '12-events-member-rows' });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

function syncTwelveEventTabs(ss, reg) {
  const nowIst = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MMM-yyyy hh:mm:ss a') + ' IST';
  const regType = String(reg.registration_type || 'TEAM').toUpperCase();

  if (regType === 'CONTINGENT') {
    let items = reg.contingent_events;
    if (!Array.isArray(items)) {
      try { items = JSON.parse(reg.contingent_events_json || '[]'); } catch (err) { items = []; }
    }
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const tabName = EVENT_TAB_NAMES[item.event_id] || item.event_name || item.event_id;
      const sheet = getOrCreateMemberSheet(ss, tabName);
      deleteRowsByRefId(sheet, reg.ref_id);

      const eventDisplay = item.subtitle ? (item.event_name + ' (' + item.subtitle + ')') : (item.event_name || reg.event_name);
      const teams = Array.isArray(item.teams) && item.teams.length > 0
        ? item.teams
        : [{ team_name: reg.team_name, members: reg.members || [] }];

      for (let t = 0; t < teams.length; t++) {
        const teamObj = teams[t];
        const rows = buildMemberRowsForTeam({
          reg: reg,
          category: 'CONTINGENT',
          eventName: eventDisplay,
          teamName: teamObj.team_name || reg.team_name,
          members: teamObj.members || [],
          nowIst: nowIst
        });
        appendBatchRows(sheet, rows);
      }
    }
    return;
  }

  const tabName = EVENT_TAB_NAMES[reg.event_id] || reg.event_name || reg.event_id;
  const sheet = getOrCreateMemberSheet(ss, tabName);
  deleteRowsByRefId(sheet, reg.ref_id);
  const rows = buildMemberRowsForTeam({
    reg: reg,
    category: String(reg.degree_level || 'PG').toUpperCase(),
    eventName: reg.event_name,
    teamName: reg.team_name,
    members: reg.members || [],
    nowIst: nowIst
  });
  appendBatchRows(sheet, rows);
}

function orderMembersLeaderFirst(members) {
  const list = Array.isArray(members) ? members.slice() : [];
  const leaders = [];
  const others = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].is_leader) leaders.push(list[i]);
    else others.push(list[i]);
  }
  return leaders.concat(others);
}

function buildMemberRowsForTeam(opts) {
  const reg = opts.reg;
  const ordered = orderMembersLeaderFirst(opts.members);
  const notes = [reg.bulk_note, reg.admin_note].filter(Boolean).join(' | ');
  const amountPaid = reg.claimed_amount != null ? reg.claimed_amount : reg.expected_amount;
  const rows = [];

  for (let i = 0; i < ordered.length; i++) {
    const m = ordered[i] || {};
    const isLeader = Boolean(m.is_leader) || (i === 0 && !ordered.some(function (x) { return Boolean(x && x.is_leader); }));
    const slotLabel = isLeader ? ('M' + (i + 1) + ' (Team Leader)') : ('M' + (i + 1));
    rows.push([
      reg.ref_id,
      opts.category,
      reg.payment_status,
      opts.eventName,
      opts.teamName,
      reg.college_name,
      reg.degree_level,
      slotLabel,
      m.name || '',
      "'" + String(m.phone || ''),
      m.college_year || '',
      isLeader ? 'YES' : 'NO',
      reg.contact_name || '',
      "'" + String(reg.phone || ''),
      reg.email || '',
      ordered.length,
      reg.standard_fee,
      amountPaid,
      reg.account_holder_name || '',
      reg.bank_name || '',
      reg.utr_number ? ("'" + String(reg.utr_number)) : '',
      notes,
      reg.entry_token || '',
      reg.checked_in ? 'YES' : 'NO',
      opts.nowIst
    ]);
  }
  return rows;
}

function getOrCreateMemberSheet(ss, name) {
  const safeName = String(name).slice(0, 99);
  let sheet = ss.getSheetByName(safeName);
  if (!sheet) {
    sheet = ss.insertSheet(safeName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(MEMBER_ROW_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, MEMBER_ROW_HEADERS.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 1 && String(sheet.getRange(1, 8).getValue()).trim() !== 'Member Slot') {
    sheet.clearContents();
    sheet.getRange(1, 1, 1, MEMBER_ROW_HEADERS.length).setValues([MEMBER_ROW_HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function deleteRowsByRefId(sheet, refId) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  const refs = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let r = refs.length - 1; r >= 0; r--) {
    if (String(refs[r][0]).trim() === refId) {
      sheet.deleteRow(r + 2);
    }
  }
}

function appendBatchRows(sheet, rows) {
  if (!rows || rows.length === 0) return;
  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, rows[0].length).setValues(rows);
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
