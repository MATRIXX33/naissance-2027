/**
 * NAISSANCE 2027 — the IGNITE: Beyond Business
 * SECONDARY Google Apps Script (Separate Email ID — 12 Individual Arena Tabs)
 *
 * Creates & maintains 12 separate tabs — one sheet per event — across PG, UG & Contingent orders!
 * Event heads can track ONLY their own arena cleanly without touching the main finance sheet.
 */

const SHARED_SECRET = 'NAISSANCE 2027';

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

const EVENT_HEADERS = [
  'Row Key', 'Ref ID', 'Mode', 'Payment Status', 'Team Name', 'College', 'Degree',
  'Primary Contact', 'Contact Phone', 'Contact Email', 'Team Leader', 'Participants (Name | Phone | Year)',
  'Account Holder Name', 'Bank Name', 'UTR Number', 'Amount Transferred (INR)', 'Checked In', 'Updated At (IST)'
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
        const sheet = getOrCreateEventSheet(ss, tabName);
        const teams = Array.isArray(item.teams) && item.teams.length > 0 ? item.teams : [{ team_name: reg.team_name, members: reg.members || [] }];

        for (let t = 0; t < teams.length; t++) {
          const teamObj = teams[t];
          const members = teamObj.members || [];
          const leader = members.find((m) => m.is_leader) || members[0];
          const roster = members.map((m, idx) => (idx + 1) + '. ' + m.name + ' (' + (m.phone || '-') + ') [' + m.college_year + ']').join(' | ');
          const rowKey = reg.ref_id + ':' + item.event_id + ':' + (t + 1);

          upsertByRowKey(sheet, rowKey, [
            rowKey,
            reg.ref_id,
            'CONTINGENT',
            reg.payment_status,
            teamObj.team_name || reg.team_name,
            reg.college_name,
            reg.degree_level,
            reg.contact_name,
            "'" + String(reg.phone || ''),
            reg.email,
            leader ? leader.name + ' (' + (leader.phone || '-') + ')' : reg.contact_name,
            roster,
            reg.account_holder_name || '',
            reg.bank_name || '',
            "'" + String(reg.utr_number || ''),
            reg.claimed_amount != null ? reg.claimed_amount : reg.expected_amount,
            reg.checked_in ? 'YES' : 'NO',
            nowIst,
          ]);
        }
      }
    } else {
      const tabName = EVENT_TAB_NAMES[reg.event_id] || reg.event_name || reg.event_id;
      const sheet = getOrCreateEventSheet(ss, tabName);
      const members = reg.members || [];
      const leader = members.find((m) => m.is_leader) || members[0];
      const roster = members.map((m, idx) => (idx + 1) + '. ' + m.name + ' (' + (m.phone || '-') + ') [' + m.college_year + ']').join(' | ');

      upsertByRowKey(sheet, reg.ref_id, [
        reg.ref_id,
        reg.ref_id,
        reg.degree_level,
        reg.payment_status,
        reg.team_name,
        reg.college_name,
        reg.degree_level,
        reg.contact_name,
        "'" + String(reg.phone || ''),
        reg.email,
        leader ? leader.name + ' (' + (leader.phone || '-') + ')' : reg.contact_name,
        roster,
        reg.account_holder_name || '',
        reg.bank_name || '',
        "'" + String(reg.utr_number || ''),
        reg.claimed_amount != null ? reg.claimed_amount : reg.expected_amount,
        reg.checked_in ? 'YES' : 'NO',
        nowIst,
      ]);
    }

    return jsonResponse({ ok: true, ref_id: reg.ref_id, synced: '12-events-tabs' });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateEventSheet(ss, name) {
  const safeName = String(name).slice(0, 31);
  let sheet = ss.getSheetByName(safeName);
  if (!sheet) {
    sheet = ss.insertSheet(safeName);
    sheet.appendRow(EVENT_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, EVENT_HEADERS.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(EVENT_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, EVENT_HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function upsertByRowKey(sheet, rowKey, rowValues) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let r = 0; r < keys.length; r++) {
      if (String(keys[r][0]).trim() === rowKey) {
        sheet.getRange(r + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return;
      }
    }
  }
  sheet.appendRow(rowValues);
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
