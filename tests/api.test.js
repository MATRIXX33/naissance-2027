import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server.js';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function createTempHarness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'naissance-test-'));
  const server = createAppServer({
    dbPath: path.join(dir, 'test.db'),
    uploadsDir: path.join(dir, 'uploads'),
    adminPasscode: 'TESTPASS99',
    appSecret: 'test-secret-key',
    upiVpa: 'br94862c@fbl',
    upiPayeeName: 'SDM Institute of Management Development',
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

test('NAISSANCE 2027 full workflow: Federal Bank QR, mandatory proof + bank details, duplicate-person lock, PG-only Contingent ₹5,000 Early Bird, dual emails & Category+Arena+Status exports', async () => {
  const { baseUrl, cleanup } = await startHarness();
  try {
    // 1. Bootstrap returns 12 events, INFERNUS, BharatQR VPA, and Contingent pricing
    const bootResp = await fetch(`${baseUrl}/api/public/bootstrap`);
    assert.equal(bootResp.status, 200);
    const boot = await bootResp.json();
    assert.equal(boot.ok, true);
    assert.equal(boot.events.length, 12);
    assert.equal(boot.settings.upi_vpa, 'br94862c@fbl');
    assert.equal(boot.settings.bank_ifsc, 'FDRL0001689');
    assert.equal(boot.settings.bank_account_no, '16890100038823');
    assert.equal(boot.pricing.contingent_early_bird_fee, 5000);
    assert.equal(boot.pricing.contingent_regular_fee, 5500);
    assert.ok(boot.venueQrDataUrl.startsWith('data:image/png;base64,'));

    // Check INFERNUS (HR) name + Utkarsh + Kushal M contacts
    const hrEv = boot.events.find((x) => x.id === 'ignyx');
    assert.equal(hrEv.name, 'INFERNUS');
    assert.equal(hrEv.subtitle, 'Human Resources');
    assert.equal(hrEv.coordinators[0].name, 'Utkarsh');
    assert.equal(hrEv.coordinators[0].phone, '+91 60020 70942');
    assert.equal(hrEv.coordinators[1].name, 'Kushal M');

    // Check official brochure PDF (and removal of old brochure) + QR scanner vendor library
    const pdfResp = await fetch(`${baseUrl}/assets/NAISSANCE-2027-Official-Brochure.pdf`);
    assert.equal(pdfResp.status, 200);
    const oldPdfResp = await fetch(`${baseUrl}/assets/naissance-2027-brochure.pdf`);
    assert.equal(oldPdfResp.status, 404);
    const jsqrResp = await fetch(`${baseUrl}/vendor/jsQR.js`);
    assert.equal(jsqrResp.status, 200);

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
          { name: 'Riya UG', phone: '9876543210', college_year: '3rd Year UG' },
          { name: 'Karan UG', phone: '9876543211', college_year: '3rd Year UG' },
        ],
        leader_index: 0,
      }),
    });
    assert.equal(ugFail.status, 400);

    // 3. Initiate PG registration for Beyond Paradigm (₹1,200)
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
          { name: 'Aarav Mehta', phone: '9876543210', college_year: '1st Year PG / MBA / PGDM' },
          { name: 'Sneha Rao', phone: '9876543211', college_year: '2nd Year PG / MBA / PGDM' },
          { name: 'Vikram Nair', phone: '9876543212', college_year: '2nd Year PG / MBA / PGDM' },
        ],
        leader_index: 1,
      }),
    });
    assert.equal(initResp.status, 201);
    const initData = await initResp.json();
    assert.equal(initData.expected_amount, 1200);
    assert.ok(initData.upi_uri.includes('am=1200.00'));
    assert.ok(initData.upi_uri.includes('br94862c%40fbl'));
    assert.ok(initData.upi_qr_data_url.startsWith('data:image/png;base64,'));

    // 4. Submit payment REJECTS if missing screenshot or bank details
    const noShotFail = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: initData.ref_id,
        account_holder_name: 'Aarav Mehta',
        bank_name: 'Federal Bank',
        utr_number: '432198765432',
        claimed_amount: 1200,
      }),
    });
    assert.equal(noShotFail.status, 400);

    const noBankFail = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: initData.ref_id,
        utr_number: '432198765432',
        claimed_amount: 1200,
        screenshot_data_url: TINY_PNG_DATA_URL,
      }),
    });
    assert.equal(noBankFail.status, 400);

    // PG/UG cannot submit bulk payment
    const bulkPgFail = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: initData.ref_id,
        account_holder_name: 'Aarav Mehta',
        bank_name: 'Federal Bank',
        utr_number: '432198765432',
        claimed_amount: 1200,
        is_bulk_payment: true,
        screenshot_data_url: TINY_PNG_DATA_URL,
      }),
    });
    assert.equal(bulkPgFail.status, 400);

    // Valid payment submission succeeds and creates Email #1 (Registration Received)
    const proofResp = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: initData.ref_id,
        account_holder_name: 'Aarav Mehta',
        bank_name: 'Federal Bank',
        utr_number: '432198765432',
        claimed_amount: 1200,
        screenshot_data_url: TINY_PNG_DATA_URL,
      }),
    });
    assert.equal(proofResp.status, 200);

    // 5. Same person (Sneha Rao or Phone 9876543211) is blocked from registering in another event (409)
    const dupPersonResp = await fetch(`${baseUrl}/api/registrations/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact_name: 'Sneha Rao',
        phone: '9876543211',
        email: 'sneha.other@sdmimd.ac.in',
        college_name: 'SDMIMD Mysuru',
        degree_level: 'PG',
        event_id: 'aureon',
        team_name: 'Duplicate Duo',
        member_count: 2,
        members: [
          { name: 'Sneha Rao', phone: '9876543211', college_year: '2nd Year PG / MBA / PGDM' },
          { name: 'Unique Person', phone: '9123456780', college_year: '2nd Year PG / MBA / PGDM' },
        ],
        leader_index: 0,
      }),
    });
    assert.equal(dupPersonResp.status, 409);

    // Initiate UG event Elevate rejects 4-row roster (requires Leader + Deputy Leader = 2 entries)
    const badElevate = await fetch(`${baseUrl}/api/registrations/initiate`, {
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
          { name: 'Other Person', phone: '9988776655', college_year: '2nd Year UG' },
          { name: 'Dancer Two', phone: '9988776656', college_year: '2nd Year UG' },
          { name: 'Dancer Three', phone: '9988776657', college_year: '2nd Year UG' },
          { name: 'Dancer Four', phone: '9988776658', college_year: '2nd Year UG' },
        ],
        leader_index: 0,
      }),
    });
    assert.equal(badElevate.status, 400);

    // Initiate UG event Elevate with Team Leader + Deputy Leader (2 entries) & crisp PNG QR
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
          member_count: 2,
          members: [
            { name: 'Other Person', phone: '9988776655', college_year: '2nd Year UG' },
            { name: 'Deputy Dancer', phone: '9988776656', college_year: '2nd Year UG' },
          ],
          leader_index: 0,
        }),
      })
    ).json();
    assert.equal(init2.ok, true);
    assert.ok(String(init2.upi_qr_data_url).startsWith('data:image/png;base64,'));

    const dupUtrResp = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: init2.ref_id,
        account_holder_name: 'Other Person',
        bank_name: 'SBI',
        utr_number: '432198765432',
        claimed_amount: 1000,
        screenshot_data_url: TINY_PNG_DATA_URL,
      }),
    });
    assert.equal(dupUtrResp.status, 409);

    const ugSubmitResp = await fetch(`${baseUrl}/api/registrations/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref_id: init2.ref_id,
        account_holder_name: 'Other Person',
        bank_name: 'SBI',
        utr_number: '999888777666',
        claimed_amount: 1000,
        screenshot_data_url: TINY_PNG_DATA_URL,
      }),
    });
    assert.equal(ugSubmitResp.status, 200);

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
          csv_text: 'Date,Desc,Type,Amt\n06-12-2026,UPI/432198765432/Phoenix,CR,1200.00',
        }),
      })
    ).json();
    assert.equal(csvResp.matched_count, 1);

    // 8. Admin approves -> Email #2 (Confirmed Entry Pass + QR) created in outbox!
    const approveResp = await (
      await fetch(`${baseUrl}/api/admin/registrations/${initData.ref_id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ admin_note: 'Verified Federal Bank statement' }),
      })
    ).json();
    assert.equal(approveResp.ok, true);
    assert.equal(approveResp.registration.payment_status, 'PAID');

    // Both Email 1 (for PG + UG) and Email 2 (for PG approval) should exist in outbox (total 3)
    const dash = await (await fetch(`${baseUrl}/api/admin/dashboard`, { headers: { Cookie: cookie } })).json();
    assert.equal(dash.outbox.length, 3);
    const mail1 = dash.outbox.find((m) => m.subject.includes('Received') && m.ref_id === initData.ref_id);
    const mail2 = dash.outbox.find((m) => m.subject.includes('Confirmed') && m.ref_id === initData.ref_id);
    assert.ok(mail1);
    assert.ok(mail2);
    assert.ok(mail1.html_body.includes('thank you for registering'));
    assert.ok(mail1.html_body.includes('Darshan A S'));
    assert.ok(mail2.html_body.includes('cid:entrypassqr'));
    assert.ok(mail2.html_body.includes('Formal business attire'));
    assert.ok(mail2.html_body.includes('Darshan A S'));

    // 9. Tracker returns signed Entry Pass QR + Member #2 as Leader
    const paidTrack = await (
      await fetch(`${baseUrl}/api/registrations/track?ref=${initData.ref_id}&contact=9876543210`)
    ).json();
    assert.equal(paidTrack.registration.payment_status, 'PAID');
    assert.ok(paidTrack.registration.entry_token.startsWith('NAIS27:'));
    assert.ok(paidTrack.registration.entry_qr_data_url.startsWith('data:image/png;base64,'));
    assert.equal(paidTrack.registration.account_holder_name, 'Aarav Mehta');

    // 10. Gate QR Verifier supports BOTH raw token and full scan URL + Check-In
    const fullScanUrl = `${baseUrl}/admin?scan=${encodeURIComponent(paidTrack.registration.entry_token)}`;
    const gateResp = await (
      await fetch(`${baseUrl}/api/admin/verify-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ token_or_ref: fullScanUrl }),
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

    // 11. Public pages clean & brochure visible
    for (const p of ['/', '/theme', '/arenas', '/register', '/rules', '/track']) {
      const pageResp = await fetch(`${baseUrl}${p}`);
      assert.equal(pageResp.status, 200, `Expected 200 on ${p}`);
      const html = await pageResp.text();
      assert.ok(!html.includes('admin.html'), `Public page ${p} must not expose Admin link`);
      assert.ok(!html.includes('Confirmed Teams'), `Confirmed Teams should be removed on ${p}`);
      assert.ok(!/host institution/i.test(html), `Host Institution label must be removed on ${p}`);
      assert.ok(!/general queries/i.test(html), `General Queries label must be replaced on ${p}`);
      assert.ok(html.includes('naissance-logo-clean.png'), `Wide clean phoenix logo must appear on ${p}`);
      assert.ok(html.includes('the IGNITE:'), `Branding should say the IGNITE on ${p}`);
      assert.ok(!html.includes('3,50,000'), `Stale 3,50,000 prize pool must be replaced on ${p}`);
      if (p === '/' || p === '/arenas') {
        assert.ok(html.includes('3,44,000'), `Prize pool should be 3,44,000 on ${p}`);
      }
      if (p === '/register') {
        assert.ok(!html.includes('Darshan A S'), 'Student coordinators must be hidden on /register');
        assert.ok(!html.includes('Kavana S'), 'Student coordinators must be hidden on /register');
        assert.ok(!html.includes('<select id="reg-event"'), 'Dropdown select for event must be removed on /register');
      }
    }
    const bmtEv = boot.events.find((e) => e.id === 'beyond-paradigm');
    assert.ok(bmtEv.coordinators.some((c) => c.name === 'Aditi Joshi' && c.phone === '+91 82170 60175'));
    const elevateEv = boot.events.find((e) => e.id === 'elevate');
    assert.ok(elevateEv.coordinators.some((c) => c.name === 'Yashika' && c.phone === '+91 7259965558'));
    const resonanceEv = boot.events.find((e) => e.id === 'resonance');
    assert.ok(resonanceEv.coordinators.some((c) => c.name === 'Yashika' && c.phone === '+91 7259965558'));
    const photoEv = boot.events.find((e) => e.id === 'parallax');
    assert.equal(photoEv.min_members, 1);
    assert.equal(photoEv.max_members, 1);
    const hrCheck = boot.events.find((e) => e.id === 'ignyx');
    assert.equal(hrCheck.prize_winner, 16000);
    assert.equal(hrCheck.prize_runner, 12000);
    assert.equal(hrCheck.prize_second_runner, 8000);

    const themeHtml = await (await fetch(`${baseUrl}/theme`)).text();
    assert.ok(themeHtml.includes('NAISSANCE-2027-Official-Brochure.pdf'));
    assert.ok(!themeHtml.includes('naissance-2027-brochure.pdf'));
    assert.ok(themeHtml.includes('brochure-canvas'));

    // 12. Contingent is PG-ONLY (rejects UG & rejects Non-Academic), and 8-Academic-Event Contingent applies ₹5,000 Early Bird!
    const contUgFail = await fetch(`${baseUrl}/api/registrations/contingent/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact_name: 'Nikhil Rao',
        phone: '9880011223',
        email: 'nikhil@college.edu',
        college_name: 'Mysuru UG College',
        degree_level: 'UG',
        selected_events: [{ event_id: 'ignis', team_count: 1, teams: [] }],
      }),
    });
    assert.equal(contUgFail.status, 400);

    const contNonAcadFail = await fetch(`${baseUrl}/api/registrations/contingent/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact_name: 'Nikhil Rao',
        phone: '9880011223',
        email: 'nikhil@college.edu',
        college_name: 'St. Aloysius College',
        degree_level: 'PG',
        selected_events: [{
          event_id: 'elevate',
          team_count: 1,
          teams: [{ team_name: 'NoExtra', leader_index: 0, members: [
            { name: 'D1', phone: '9000011101', college_year: '1st Year PG' },
            { name: 'D2', phone: '9000011102', college_year: '1st Year PG' },
            { name: 'D3', phone: '9000011103', college_year: '1st Year PG' },
            { name: 'D4', phone: '9000011104', college_year: '1st Year PG' },
          ] }],
        }],
      }),
    });
    assert.equal(contNonAcadFail.status, 400);

    // Build all 8 Academic events with distinct participant phones
    const academicEvents = boot.events.filter((ev) => ev.category === 'management' && ev.eligibility === 'PG');
    assert.equal(academicEvents.length, 8);
    let phoneCounter = 9000010000;
    const all8AcademicSelected = academicEvents.map((ev) => {
      const members = [];
      for (let i = 0; i < ev.min_members; i++) {
        phoneCounter += 1;
        members.push({
          name: `Student ${ev.id} ${i + 1}`,
          phone: String(phoneCounter),
          college_year: '1st Year PG / MBA / PGDM',
        });
      }
      return {
        event_id: ev.id,
        team_count: 1,
        teams: [{ team_name: `Aloysius ${ev.name}`, leader_index: 0, members }],
      };
    });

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
          degree_level: 'PG',
          selected_events: all8AcademicSelected,
        }),
      })
    ).json();
    assert.equal(contInit.ok, true);
    assert.match(contInit.ref_id, /^NAIS-2027-[A-Z0-9]{6}$/);
    assert.equal(contInit.registration_type, 'CONTINGENT');
    assert.equal(contInit.is_package_discount, true);
    assert.equal(contInit.standard_fee, 6800);
    assert.equal(contInit.expected_amount, 5000);
    assert.equal(contInit.savings, 1800);

    // Optional UTR: blank UTR succeeds when screenshot, account holder, and bank name are provided
    const contProof = await (
      await fetch(`${baseUrl}/api/registrations/submit-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ref_id: contInit.ref_id,
          account_holder_name: 'Nikhil Rao',
          bank_name: 'HDFC Bank',
          utr_number: '',
          claimed_amount: 5000,
          bulk_note: 'Full 12-event PG contingent Early Bird',
          screenshot_data_url: TINY_PNG_DATA_URL,
        }),
      })
    ).json();
    assert.equal(contProof.ok, true);
    assert.equal(contProof.utr_number, '');

    // 13. Combined Category + Arena + Status Export Filtering!
    // Pending filter with Category=CONTINGENT and Arena=aureon must include contInit!
    const contAureonXls = await fetch(
      `${baseUrl}/api/admin/export-teams.csv?status=PENDING_VERIFICATION&category=CONTINGENT&eventId=aureon&format=xls`,
      { headers: { Cookie: cookie } },
    );
    assert.equal(contAureonXls.status, 200);
    const contAureonText = await contAureonXls.text();
    assert.ok(contAureonText.includes('Aloysius Contingent'));
    assert.ok(contAureonText.includes('HDFC Bank'));

    // PAID + Category=PG + Arena=beyond-paradigm includes Phoenix Strategists, excludes Pending Elevate & Pending Contingent
    const pgPaidCsv = await (
      await fetch(`${baseUrl}/api/admin/export-teams.csv?status=PAID&category=PG&eventId=beyond-paradigm&format=csv`, {
        headers: { Cookie: cookie },
      })
    ).text();
    assert.ok(pgPaidCsv.includes('Phoenix Strategists'));
    assert.ok(!pgPaidCsv.includes('StepUp Crew'));
    assert.ok(!pgPaidCsv.includes('Aloysius Contingent'));
  } finally {
    await cleanup();
  }
});
