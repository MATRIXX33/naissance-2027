import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server.js';

function createTempHarness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'naissance-test-'));
  const server = createAppServer({
    dbPath: path.join(dir, 'test.db'),
    uploadsDir: path.join(dir, 'uploads'),
    adminPasscode: 'TESTPASS99',
    appSecret: 'test-secret-key',
    upiVpa: 'testfest@upi',
    upiPayeeName: 'Test NAISSANCE',
  });
  return { dir, server };
}

async function startHarness() {
  const { dir, server } = createTempHarness();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    cleanup: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      server.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('NAISSANCE 2027 Cloudflare-parity Option 2 registration, bulk/negotiated approval, structured Team & Participant CSV exports, and gate check-in', async () => {
  const { baseUrl, cleanup } = await startHarness();
  try {
    // 1. Bootstrap returns all 12 events
    const bootResp = await fetch(`${baseUrl}/api/public/bootstrap`);
    assert.equal(bootResp.status, 200);
    const boot = await bootResp.json();
    assert.equal(boot.ok, true);
    assert.equal(boot.events.length, 12);
    assert.ok(boot.venueQrDataUrl.startsWith('data:image/png;base64,'));

    // 2. Management event rejects UG applicant
    const ugFail = await fetch(`${baseUrl}/api/registrations/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact_name: 'Riya UG',
        phone: '9876543210',
        email: 'riya@college.edu',
        college_name: 'Mysuru UG College',
        degree_level: 'UG',
        event_id: 'aureon',
        team_name: 'BullRun',
        member_count: 2,
        members: [
          { name: 'Riya UG', college_year: '3rd Year UG' },
          { name: 'Karan UG', college_year: '3rd Year UG' },
        ],
        leader_index: 0,
      }),
    });
    assert.equal(ugFail.status, 400);

    // 3. Initiate registration for Beyond Paradigm (3 members, Member #2 is leader, fixed fee ₹900)
    const initResp = await fetch(`${baseUrl}/api/registrations/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact_name: 'Aarav Mehta',
        phone: '+91 9876543210',
        email: 'aarav@sdmimd.ac.in',
        college_name: 'SDMIMD Mysuru',
        degree_level: 'PG',
        event_id: 'beyond-paradigm',
        team_name: 'Phoenix Strategists',
        member_count: 3,
        members: [
          { name: 'Aarav Mehta', college_year: '1st Year PG / MBA / PGDM' },
          { name: 'Sneha Rao', college_year: '2nd Year PG / MBA / PGDM' },
          { name: 'Vikram Nair', college_year: '2nd Year PG / MBA / PGDM' },
        ],
        leader_index: 1,
      }),
    });
    assert.equal(initResp.status, 201);
    const initData = await initResp.json();
    assert.equal(initData.expected_amount, 1200);
    assert.ok(initData.upi_uri.includes('am=1200.00'));
    assert.ok(initData.upi_qr_data_url.startsWith('data:image/png;base64,'));

    // 4. Submit UPI UTR Proof (negotiated amount ₹750)
    const proofResp = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: initData.ref_id,
        utr_number: '432198765432',
        claimed_amount: 750,
        is_bulk_payment: false,
      }),
    });
    assert.equal(proofResp.status, 200);

    // 5. Duplicate non-bulk UTR is blocked (409); Bulk shared UTR works when is_bulk_payment=true
    const init2 = await (
      await fetch(`${baseUrl}/api/registrations/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_name: 'Other Person',
          phone: '9988776655',
          email: 'other@college.edu',
          college_name: 'Other College',
          degree_level: 'UG',
          event_id: 'elevate',
          team_name: 'StepUp Crew',
          member_count: 4,
          members: [
            { name: 'P1', college_year: '2nd Year UG' },
            { name: 'P2', college_year: '2nd Year UG' },
            { name: 'P3', college_year: '2nd Year UG' },
            { name: 'P4', college_year: '2nd Year UG' },
          ],
          leader_index: 0,
        }),
      })
    ).json();

    const dupUtrResp = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: init2.ref_id,
        utr_number: '432198765432',
        claimed_amount: 800,
        is_bulk_payment: false,
      }),
    });
    assert.equal(dupUtrResp.status, 409);

    const bulkSubmitResp = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: init2.ref_id,
        utr_number: '999888777666',
        claimed_amount: 1400,
        is_bulk_payment: true,
        bulk_note: 'Spoke to Kavana · combined 2 teams transfer',
      }),
    });
    assert.equal(bulkSubmitResp.status, 200);

    // 6. Tracker blocks wrong contact & hides Entry QR while pending
    const badTrack = await fetch(`${baseUrl}/api/registrations/track?ref=${initData.ref_id}&contact=wrong@x.com`);
    assert.equal(badTrack.status, 403);

    const pendingTrack = await (
      await fetch(`${baseUrl}/api/registrations/track?ref=${initData.ref_id}&contact=aarav@sdmimd.ac.in`)
    ).json();
    assert.equal(pendingTrack.registration.payment_status, 'PENDING_VERIFICATION');
    assert.equal(pendingTrack.registration.entry_qr_data_url, null);

    // 7. Admin login & Bank CSV Auto-Matcher
    const unauthDash = await fetch(`${baseUrl}/api/admin/dashboard`);
    assert.equal(unauthDash.status, 401);

    const loginResp = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'TESTPASS99' }),
    });
    assert.equal(loginResp.status, 200);
    const cookie = loginResp.headers.get('set-cookie').split(';')[0];

    const csvResp = await (
      await fetch(`${baseUrl}/api/admin/csv-match`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          csv_text: 'Date,Desc,Type,Amt\n30-11-2026,UPI/432198765432/Phoenix,CR,750.00',
        }),
      })
    ).json();
    assert.equal(csvResp.matched_count, 1);
    assert.equal(csvResp.matches[0].ref_id, initData.ref_id);
    assert.equal(csvResp.matches[0].amount_matched, true);

    // 8. Admin approves with negotiated fee & note -> Entry QR Pass & Email Outbox created
    const approveResp = await (
      await fetch(`${baseUrl}/api/admin/registrations/${initData.ref_id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ custom_fee: 750, admin_note: 'Negotiated bulk rate approved' }),
      })
    ).json();
    assert.equal(approveResp.ok, true);
    assert.equal(approveResp.registration.payment_status, 'PAID');

    // 9. Tracker returns signed Entry Pass QR + Member #2 as Leader
    const paidTrack = await (
      await fetch(`${baseUrl}/api/registrations/track?ref=${initData.ref_id}&contact=9876543210`)
    ).json();
    assert.equal(paidTrack.registration.payment_status, 'PAID');
    assert.ok(paidTrack.registration.entry_token.startsWith('NAIS27:'));
    assert.ok(paidTrack.registration.entry_qr_data_url.startsWith('data:image/png;base64,'));
    const leader = paidTrack.registration.members.find((m) => m.is_leader === 1);
    assert.equal(leader.name, 'Sneha Rao');

    // 10. Gate QR Verifier + Check-In
    const gateResp = await (
      await fetch(`${baseUrl}/api/admin/verify-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ token_or_ref: paidTrack.registration.entry_token }),
      })
    ).json();
    assert.equal(gateResp.ok, true);
    assert.equal(gateResp.signature_verified, true);

    const checkinResp = await (
      await fetch(`${baseUrl}/api/admin/registrations/${initData.ref_id}/checkin`, {
        method: 'POST',
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(checkinResp.checked_in, true);

    // 11. Both structured CSV exports (Team-Wise and Participant-Wise) work cleanly
    const teamsCsv = await (await fetch(`${baseUrl}/api/admin/export-teams.csv`, { headers: { Cookie: cookie } })).text();
    assert.ok(teamsCsv.includes('Member 1 Name,Member 1 Year,Member 2 Name'));
    assert.ok(teamsCsv.includes('Phoenix Strategists'));

    const partCsv = await (await fetch(`${baseUrl}/api/admin/export-participants.csv`, { headers: { Cookie: cookie } })).text();
    assert.ok(partCsv.includes('Participant Name,College Year / Roster,Role'));
    assert.ok(partCsv.includes('Sneha Rao'));
    assert.ok(partCsv.includes('TEAM LEADER'));

    // 12. Outbox contains confirmation email
    const dash = await (await fetch(`${baseUrl}/api/admin/dashboard`, { headers: { Cookie: cookie } })).json();
    assert.equal(dash.kpis.paid_count, 1);
    assert.equal(dash.kpis.verified_revenue, 750);
    assert.equal(dash.outbox.length, 1);

    // 13. Subpage clean URLs, IGNYX coordinator, zero forbidden text & the IGNITE branding
    const ignyxEv = boot.events.find((x) => x.id === 'ignyx');
    assert.equal(ignyxEv.coordinators[0].name, 'Utkarsh');
    assert.equal(ignyxEv.coordinators[0].phone, '+91 60020 70942');

    for (const p of ['/', '/theme', '/arenas', '/register', '/rules', '/track']) {
      const pageResp = await fetch(`${baseUrl}${p}`);
      assert.equal(pageResp.status, 200, `Expected 200 on ${p}`);
      const html = await pageResp.text();
      assert.ok(!html.includes('motion-toggle'), `Pause button should be removed on ${p}`);
      assert.ok(!html.includes('admin.html'), `Public page ${p} must not expose Admin link`);
      assert.ok(!html.includes('add-calendar-btn'), `Add Dates ICS should be removed on ${p}`);
      assert.ok(!html.includes('Confirmed Teams'), `Confirmed Teams should be removed on ${p}`);
      assert.ok(!/negotiat/i.test(html), `Negotiated wording should be removed on ${p}`);
      assert.ok(html.includes('the IGNITE:'), `Branding should say the IGNITE on ${p}`);
    }

    // Check all 12 static event artwork files exist
    for (const ev of boot.events) {
      const artResp = await fetch(`${baseUrl}/assets/events/${ev.id}.jpg`);
      assert.equal(artResp.status, 200, `Missing static event banner for ${ev.id}`);
    }

    // 14. Contingent Bulk Order initiation with per-team members + leaders, UPI QR, submission & verification
    const contUgFail = await fetch(`${baseUrl}/api/registrations/contingent/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact_name: 'Nikhil Rao',
        phone: '9880011223',
        email: 'nikhil@college.edu',
        college_name: 'Mysuru UG College',
        degree_level: 'UG',
        selected_events: [{ event_id: 'ignis', team_count: 1 }],
      }),
    });
    assert.equal(contUgFail.status, 400);

    const contInit = await (
      await fetch(`${baseUrl}/api/registrations/contingent/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_name: 'Nikhil Rao',
          phone: '9880011223',
          email: 'nikhil@college.edu',
          college_name: 'St. Aloysius College',
          team_name: 'Aloysius Contingent',
          degree_level: 'MIXED',
          delegation_notes: '1 ignis team + 2 aureon teams',
          selected_events: [
            {
              event_id: 'ignis',
              team_count: 1,
              teams: [
                {
                  team_name: 'Aloysius Ignis Solo',
                  leader_index: 0,
                  members: [{ name: 'Nikhil Rao', college_year: '1st Year PG / MBA / PGDM' }],
                },
              ],
            },
            {
              event_id: 'aureon',
              team_count: 2,
              teams: [
                {
                  team_name: 'Aloysius Bulls 1',
                  leader_index: 1,
                  members: [
                    { name: 'Rohan D', college_year: '2nd Year PG / MBA / PGDM' },
                    { name: 'Meera K', college_year: '2nd Year PG / MBA / PGDM' },
                  ],
                },
                {
                  team_name: 'Aloysius Bulls 2',
                  leader_index: 0,
                  members: [
                    { name: 'Tara S', college_year: '1st Year PG / MBA / PGDM' },
                    { name: 'Kabir M', college_year: '1st Year PG / MBA / PGDM' },
                  ],
                },
              ],
            },
          ],
        }),
      })
    ).json();
    assert.equal(contInit.ok, true);
    assert.equal(contInit.registration_type, 'CONTINGENT');
    assert.equal(contInit.standard_fee, 1000 + 800 * 2); // ₹2600
    assert.equal(contInit.total_teams, 3);

    const dynQr = await (
      await fetch(`${baseUrl}/api/public/upi-qr?amount=1350&ref=${encodeURIComponent(contInit.ref_id)}`)
    ).json();
    assert.equal(dynQr.ok, true);
    assert.ok(dynQr.upi_uri.includes('am=1350.00'));
    assert.ok(dynQr.upi_qr_data_url.startsWith('data:image/png;base64,'));

    const contProof = await (
      await fetch(`${baseUrl}/api/registrations/submit-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ref_id: contInit.ref_id,
          utr_number: 'CONT99887766',
          claimed_amount: 1350,
          is_bulk_payment: true,
          bulk_note: 'Combined contingent transfer 1350',
        }),
      })
    ).json();
    assert.equal(contProof.ok, true);

    const contApprove = await (
      await fetch(`${baseUrl}/api/admin/registrations/${contInit.ref_id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({}),
      })
    ).json();
    assert.equal(contApprove.ok, true);
    assert.equal(contApprove.registration.payment_status, 'PAID');
    assert.equal(contApprove.registration.claimed_amount, 1350);
    assert.equal(contApprove.registration.members.length, 5);

    // 15. Separate Category Downloads (PG, UG, CONTINGENT) in CSV & Excel (.xls)
    const pgCsv = await (await fetch(`${baseUrl}/api/admin/export-teams.csv?category=PG&format=csv`, { headers: { Cookie: cookie } })).text();
    assert.ok(pgCsv.includes('Phoenix Strategists'));
    assert.ok(!pgCsv.includes('Aloysius Contingent'));

    const contXls = await fetch(`${baseUrl}/api/admin/export-teams.csv?category=CONTINGENT&format=xls`, { headers: { Cookie: cookie } });
    assert.equal(contXls.status, 200);
    assert.ok(contXls.headers.get('content-type').includes('application/vnd.ms-excel'));
    const contXlsText = await contXls.text();
    assert.ok(contXlsText.includes('Aloysius Contingent'));
    assert.ok(contXlsText.includes('Meera K'));

    // Check slot reduction on both ignis (1) and aureon (2)
    const bootAfter = await (await fetch(`${baseUrl}/api/public/bootstrap`)).json();
    const ignisAfter = bootAfter.events.find((x) => x.id === 'ignis');
    const aureonAfter = bootAfter.events.find((x) => x.id === 'aureon');
    assert.equal(ignisAfter.registered_count, 1);
    assert.equal(aureonAfter.registered_count, 2);
  } finally {
    await cleanup();
  }
});
