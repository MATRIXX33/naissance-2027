/**
 * NAISSANCE 2027 — the IGNITE: Beyond Business
 * Google Apps Script Auto-Sync & Confirmation Mailer
 *
 * Automatically maintains SEPARATE category sheets in your Google Spreadsheet:
 *   1) "PG Registrations"       (PG single-team entries)
 *   2) "UG Registrations"       (UG single-team entries)
 *   3) "Contingent Bulk Orders" (Contingent multi-event bulk delegations + per-team members)
 *   4) "Participant-Wise"       (1 row per student across PG, UG, and Contingent)
 *
 * Also sends branded HTML Confirmation Emails automatically when Admin clicks Verified!
 */

const SHARED_SECRET = 'NAISSANCE 2027';
const SENDER_NAME = 'NAISSANCE 2027 · SDMIMD Mysuru';
const PG_SHEET_NAME = 'PG Registrations';
const UG_SHEET_NAME = 'UG Registrations';
const CONTINGENT_SHEET_NAME = 'Contingent Bulk Orders';
const PARTICIPANT_SHEET_NAME = 'Participant-Wise';

const TEAM_HEADERS = [
  'Ref ID', 'Payment Status', 'Event Name', 'Team Name', 'College', 'Degree',
  'Primary Contact', 'Phone', 'Email', 'Member Count', 'Team Leader',
  'Member 1 Name', 'Member 1 Year',
  'Member 2 Name', 'Member 2 Year',
  'Member 3 Name', 'Member 3 Year',
  'Member 4 Name', 'Member 4 Year',
  'Member 5 Name', 'Member 5 Year',
  'Member 6 Name', 'Member 6 Year',
  'Standard Fee (INR)', 'Amount Transferred (INR)', 'UTR Number',
  'Combined / Bulk Transfer', 'Notes', 'Entry Token', 'Checked In', 'Updated At (IST)'
];

const CONTINGENT_HEADERS = [
  'Ref ID', 'Payment Status', 'Delegation Track', 'Contingent / College Name',
  'Contingent Head', 'Phone', 'Email', 'Total Arenas', 'Total Teams', 'Total Participants',
  'Selected Arenas & Teams', 'Teams & Members Breakdown',
  'Calculated Package Fee (INR)', 'Amount Transferred (INR)', 'UTR Number',
  'Transfer / Coordinator Note', 'Entry Token', 'Checked In', 'Updated At (IST)'
];

const PARTICIPANT_HEADERS = [
  'Ref ID', 'Category', 'Payment Status', 'Event Name', 'Team Name', 'Participant #',
  'Participant Name', 'College Year', 'Is Team Leader', 'College', 'Degree',
  'Primary Contact Phone', 'Primary Contact Email', 'Checked In', 'Updated At (IST)'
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

    upsertCategoryRow(ss, reg);
    upsertParticipantRows(ss, reg);

    let emailStatus = 'SKIPPED';
    if (payload.action === 'approve_and_email' && payload.email_html && reg.email) {
      try {
        const mailOpts = {
          to: reg.email,
          subject: payload.email_subject || ('[NAISSANCE 2027 Confirmed] ' + reg.ref_id),
          htmlBody: payload.email_html,
          name: SENDER_NAME,
        };
        if (payload.qr_png_base64) {
          const blob = Utilities.newBlob(
            Utilities.base64Decode(payload.qr_png_base64),
            'image/png',
            reg.ref_id + '-entry-pass.png'
          );
          mailOpts.inlineImages = { entrypassqr: blob };
          mailOpts.attachments = [blob];
        }
        MailApp.sendEmail(mailOpts);
        emailStatus = 'SENT_VIA_APPS_SCRIPT';
      } catch (mailErr) {
        emailStatus = 'FAILED: ' + mailErr.message;
      }
    }

    return jsonResponse({ ok: true, ref_id: reg.ref_id, email_status: emailStatus });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

function upsertRowByRef(sheet, refId, rowValues) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const refs = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let r = 0; r < refs.length; r++) {
      if (String(refs[r][0]).trim() === refId) {
        sheet.getRange(r + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return;
      }
    }
  }
  sheet.appendRow(rowValues);
}

function upsertCategoryRow(ss, reg) {
  const nowIst = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MMM-yyyy hh:mm:ss a') + ' IST';
  const members = reg.members || [];
  const regType = String(reg.registration_type || 'TEAM').toUpperCase();

  if (regType === 'CONTINGENT') {
    const sheet = getOrCreateSheet(ss, CONTINGENT_SHEET_NAME, CONTINGENT_HEADERS);
    let contItems = reg.contingent_events;
    if (!Array.isArray(contItems)) {
      try { contItems = JSON.parse(reg.contingent_events_json || '[]'); } catch (err) { contItems = []; }
    }
    const totalTeams = contItems.reduce((sum, item) => sum + (Number(item.team_count) || 1), 0);
    const arenasText = contItems.map((c) => c.event_name + ' x' + (c.team_count || 1) + ' (Rs.' + (c.subtotal || 0) + ')').join(' | ');
    const rosterText = members.map((m, idx) => (idx + 1) + '. ' + m.name + ' [' + m.college_year + ']' + (m.is_leader ? ' *LEADER' : '')).join('\n');

    const rowValues = [
      reg.ref_id,
      reg.payment_status,
      reg.degree_level,
      reg.team_name + ' — ' + reg.college_name,
      reg.contact_name,
      "'" + String(reg.phone || ''),
      reg.email,
      contItems.length,
      totalTeams || reg.member_count,
      members.length || reg.member_count,
      arenasText || reg.event_name,
      rosterText,
      reg.standard_fee,
      reg.claimed_amount != null ? reg.claimed_amount : reg.expected_amount,
      "'" + String(reg.utr_number || ''),
      [reg.bulk_note, reg.admin_note].filter(Boolean).join(' | '),
      reg.entry_token || '',
      reg.checked_in ? 'YES' : 'NO',
      nowIst,
    ];
    upsertRowByRef(sheet, reg.ref_id, rowValues);
    return;
  }

  const sheetName = String(reg.degree_level || 'PG').toUpperCase() === 'UG' ? UG_SHEET_NAME : PG_SHEET_NAME;
  const sheet = getOrCreateSheet(ss, sheetName, TEAM_HEADERS);
  const leader = members.find((m) => m.is_leader) || members[0];
  const memberCols = [];
  for (let i = 0; i < 6; i++) {
    memberCols.push(members[i] ? members[i].name : '');
    memberCols.push(members[i] ? members[i].college_year : '');
  }

  const rowValues = [
    reg.ref_id,
    reg.payment_status,
    reg.event_name,
    reg.team_name,
    reg.college_name,
    reg.degree_level,
    reg.contact_name,
    "'" + String(reg.phone || ''),
    reg.email,
    reg.member_count,
    leader ? leader.name + ' (' + leader.college_year + ')' : '',
    ...memberCols,
    reg.standard_fee,
    reg.claimed_amount != null ? reg.claimed_amount : reg.expected_amount,
    "'" + String(reg.utr_number || ''),
    reg.is_bulk_payment ? 'YES' : 'NO',
    [reg.bulk_note, reg.admin_note].filter(Boolean).join(' | '),
    reg.entry_token || '',
    reg.checked_in ? 'YES' : 'NO',
    nowIst,
  ];
  upsertRowByRef(sheet, reg.ref_id, rowValues);
}

function upsertParticipantRows(ss, reg) {
  const sheet = getOrCreateSheet(ss, PARTICIPANT_SHEET_NAME, PARTICIPANT_HEADERS);
  const members = reg.members || [];
  const nowIst = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MMM-yyyy hh:mm:ss a') + ' IST';
  const category = String(reg.registration_type || 'TEAM').toUpperCase() === 'CONTINGENT'
    ? 'CONTINGENT'
    : String(reg.degree_level || 'PG').toUpperCase();

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const refs = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let r = refs.length - 1; r >= 0; r--) {
      if (String(refs[r][0]).trim() === reg.ref_id) {
        sheet.deleteRow(r + 2);
      }
    }
  }

  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    sheet.appendRow([
      reg.ref_id,
      category,
      reg.payment_status,
      reg.event_name,
      reg.team_name,
      i + 1,
      m.name,
      m.college_year,
      m.is_leader ? 'LEADER' : 'MEMBER',
      reg.college_name,
      reg.degree_level,
      "'" + String(reg.phone || ''),
      reg.email,
      reg.checked_in ? 'YES' : 'NO',
      nowIst,
    ]);
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
