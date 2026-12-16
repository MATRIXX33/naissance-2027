import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, 'naissance.db');

export const SEED_EVENTS = [
  {
    id: 'ignis',
    name: 'IGNIS',
    subtitle: 'Best Manager',
    category: 'management',
    eligibility: 'PG',
    day_label: 'Days 1 & 2 · 5–6 Feb 2027',
    tagline: 'The heat of competition. The fire of leadership.',
    description:
      'In the world of business, opportunities are sparks, competition is the flame, and every decision determines whether an idea burns bright or fades away. IGNIS brings aspiring managers into an arena where instinct meets intelligence, ambition meets uncertainty, and strategy is tested in the heat of competition. From igniting unconventional ventures and capturing market opportunities to navigating crises and protecting profitability, participants must adapt, outmanoeuvre challenges and make every decision count.',
    min_members: 1,
    max_members: 1,
    team_fee: 1000,
    prize_winner: 25000,
    prize_runner: 0,
    prize_second_runner: 0,
    prize_third_runner: 0,
    prize_summary: '₹25,000 Winner',
    coordinators: [
      { name: 'Vura Sai Teja', phone: '+91 9110336996' },
      { name: 'A S Ashwin', phone: '+91 8259859919' },
    ],
    max_slots: 60,
    is_open: 1,
    sort_order: 1,
    notes: 'Individual Management Event · Exclusively for Postgraduate (PG) students.',
  },
  {
    id: 'beyond-paradigm',
    name: 'BEYOND PARADIGM',
    subtitle: 'Best Management Team',
    category: 'management',
    eligibility: 'PG',
    day_label: 'Days 1 & 2 · 5–6 Feb 2027',
    tagline: 'Synergy Under Uncertainty',
    description:
      "BEYOND PARADIGM is Naissance's flagship Best Management Team arena, built for future executives ready to look past balance sheets and redefine what business can become. Thrown into high-pressure boardroom simulations where profit collides with purpose and precedent disappears, your team will be pushed to the limit: think with razor-sharp clarity under ambiguity, innovate bold yet workable breakthroughs, and lead as one with unshakeable ethical conviction.",
    min_members: 3,
    max_members: 3,
    team_fee: 1200,
    prize_winner: 25000,
    prize_runner: 15000,
    prize_second_runner: 0,
    prize_third_runner: 0,
    prize_summary: '₹25,000 Winner · ₹15,000 Runner',
    coordinators: [
      { name: 'Ananya Shanbag', phone: '+91 9480176063' },
      { name: 'Aman Singh', phone: '+91 7307947872' },
      { name: 'Aditi Joshi', phone: '+91 82170 60175' },
    ],
    max_slots: 50,
    is_open: 1,
    sort_order: 2,
    notes: 'Exactly 3 participants per team · Exclusively for PG students.',
  },
  {
    id: 'venture-verse',
    name: 'VENTURE VERSE',
    subtitle: 'Business Plan',
    category: 'management',
    eligibility: 'PG',
    day_label: 'Days 1 & 2 · 5–6 Feb 2027',
    tagline: 'Think Big. Build Bold. Make It Happen.',
    description:
      'Step into Venture Verse where big thinkers and future founders go head-to-head to turn ideas into businesses that could shake things up! Challenge assumptions, solve real problems, make your strategy count, and convince the world why your venture deserves to exist. No playing safe. No thinking small. Just ambition, innovation and the courage to build beyond business as usual.',
    min_members: 2,
    max_members: 2,
    team_fee: 800,
    prize_winner: 16000,
    prize_runner: 12000,
    prize_second_runner: 8000,
    prize_third_runner: 0,
    prize_summary: '₹16,000 Winner · ₹12,000 Runner · ₹8,000 2nd Runner',
    coordinators: [
      { name: 'Mithra', phone: '+91 7550123330' },
      { name: 'Rahul R', phone: '+91 76763 70812' },
    ],
    max_slots: 50,
    is_open: 1,
    sort_order: 3,
    notes: '2 participants per team · Exclusively for PG students.',
  },
  {
    id: 'aureon',
    name: 'AUREON',
    subtitle: 'Finance',
    category: 'management',
    eligibility: 'PG',
    day_label: 'Days 1 & 2 · 5–6 Feb 2027',
    tagline: 'Where Wealth Wears the Crown',
    description:
      'Enter Aureon, a golden empire where capital is power, every decision carries weight and only the sharpest minds earn the right to rule. Every round tests participants under pressure, the way fire tests gold—from decoding financial statements and valuing enterprises to riding out market shocks and making high-stakes investment calls. Think like an investor, act like a strategist and lead like a sovereign.',
    min_members: 2,
    max_members: 2,
    team_fee: 800,
    prize_winner: 16000,
    prize_runner: 12000,
    prize_second_runner: 8000,
    prize_third_runner: 0,
    prize_summary: '₹16,000 Winner · ₹12,000 Runner · ₹8,000 2nd Runner',
    coordinators: [
      { name: 'Aniket Burnwal', phone: '+91 8809635526' },
      { name: 'Swasthi VH', phone: '+91 9895232600' },
    ],
    max_slots: 50,
    is_open: 1,
    sort_order: 4,
    notes: '2 participants per team · Exclusively for PG students.',
  },
  {
    id: 'the-ascension',
    name: 'THE ASCENSION',
    subtitle: 'Marketing',
    category: 'management',
    eligibility: 'PG',
    day_label: 'Days 1 & 2 · 5–6 Feb 2027',
    tagline: 'Beyond the Obvious',
    description:
      'Step beyond conventional thinking and enter The Ascension: Beyond the Obvious, where creativity meets strategy and bold ideas shape the future of marketing. From decoding consumer behaviour and building compelling brand strategies to tackling real-world marketing challenges, every round tests clarity of thought, creative problem-solving and decisive choices under uncertainty.',
    min_members: 2,
    max_members: 2,
    team_fee: 800,
    prize_winner: 16000,
    prize_runner: 12000,
    prize_second_runner: 8000,
    prize_third_runner: 0,
    prize_summary: '₹16,000 Winner · ₹12,000 Runner · ₹8,000 2nd Runner',
    coordinators: [
      { name: 'Sohan Monnappa MK', phone: '+91 9686368400' },
      { name: 'Anurag Das', phone: '+91 9997773072' },
    ],
    max_slots: 50,
    is_open: 1,
    sort_order: 5,
    notes: '2 participants per team · Exclusively for PG students.',
  },
  {
    id: 'ignyx',
    name: 'INFERNUS',
    subtitle: 'Human Resources',
    category: 'management',
    eligibility: 'PG',
    day_label: 'Days 1 & 2 · 5–6 Feb 2027',
    tagline: 'The Rise of the Syndicate',
    description:
      'Inspired by the power of a single spark, INFERNUS invites you on an extraordinary journey of transformation, leadership and organisational excellence. Navigate the challenges of recruitment, talent management, teamwork and organisational development. Overcome unexpected obstacles, make critical decisions and transform individual potential into collective power.',
    min_members: 2,
    max_members: 2,
    team_fee: 800,
    prize_winner: 16000,
    prize_runner: 12000,
    prize_second_runner: 8000,
    prize_third_runner: 0,
    prize_summary: '₹16,000 Winner · ₹12,000 Runner · ₹8,000 2nd Runner',
    coordinators: [
      { name: 'Utkarsh', phone: '+91 60020 70942' },
      { name: 'Kushal M', phone: '+91 9036727962' },
    ],
    max_slots: 50,
    is_open: 1,
    sort_order: 6,
    notes: '2 participants per team · Exclusively for PG students.',
  },
  {
    id: 'glitchx',
    name: 'GLITCHX',
    subtitle: 'Business Analytics',
    category: 'management',
    eligibility: 'PG',
    day_label: 'Days 1 & 2 · 5–6 Feb 2027',
    tagline: 'Will you follow the system, or will you be the glitch that changes it?',
    description:
      'Imagine a world where businesses run on patterns, decisions are driven by data, and success depends on knowing what lies ahead—until the system breaks. At GLITCHX, navigate uncertainty, uncover hidden insights and transform complex data into innovative solutions. Not just analysing numbers, but questioning assumptions and creating value beyond the obvious.',
    min_members: 2,
    max_members: 2,
    team_fee: 800,
    prize_winner: 17000,
    prize_runner: 13000,
    prize_second_runner: 10000,
    prize_third_runner: 0,
    prize_summary: '₹17,000 Winner · ₹13,000 Runner · ₹10,000 2nd Runner',
    coordinators: [
      { name: 'Prashanth Raj', phone: '+91 6204609300' },
      { name: 'Akanksha MH', phone: '+91 9113030376' },
    ],
    max_slots: 50,
    is_open: 1,
    sort_order: 7,
    notes: '2 participants per team · Exclusively for PG students.',
  },
  {
    id: 'wolfs-redemption',
    name: "THE WOLF'S REDEMPTION",
    subtitle: 'Business Quiz',
    category: 'management',
    eligibility: 'PG',
    day_label: 'Days 1 & 2 · 5–6 Feb 2027',
    tagline: 'Purpose, Foresight & Corporate Intelligence',
    description:
      "The anchor was raised, the uncharted waters were crossed, and the pack once hunted purely for conquest. In The Wolf's Redemption, the hunt evolves into a quest for purpose, foresight, and responsible enterprise. From rigorous preliminary screening to high-stakes live stage rounds, confront complex market dilemmas, ethical crossroads, and rapid-fire strategic challenges.",
    min_members: 2,
    max_members: 2,
    team_fee: 600,
    prize_winner: 14000,
    prize_runner: 10000,
    prize_second_runner: 6000,
    prize_third_runner: 0,
    prize_summary: '₹14,000 Winner · ₹10,000 Runner · ₹6,000 2nd Runner',
    coordinators: [
      { name: 'Arnav Mishra', phone: '+91 8318449249' },
      { name: 'Nitish Singh', phone: '+91 7091809256' },
    ],
    max_slots: 60,
    is_open: 1,
    sort_order: 8,
    notes: '2 participants per team · Exclusively for PG students.',
  },
  {
    id: 'elevate',
    name: 'ELEVATE',
    subtitle: 'Group Dance',
    category: 'extracurricular',
    eligibility: 'UG_PG',
    day_label: 'Day 1 Only · 5 Feb 2027',
    tagline: 'Beyond the Beat',
    description:
      'More than just a dance competition, ELEVATE celebrates the ability to inspire, innovate and lead through artistic expression. With every beat and movement, participants push creative boundaries, demonstrating how passion, teamwork and imagination can create extraordinary experiences.',
    min_members: 4,
    max_members: 6,
    team_fee: 1000,
    prize_winner: 15000,
    prize_runner: 10000,
    prize_second_runner: 0,
    prize_third_runner: 0,
    prize_summary: '₹15,000 Winner · ₹10,000 Runner',
    coordinators: [
      { name: 'Gayatri Kamat', phone: '+91 9380477617' },
      { name: 'Yashika', phone: '+91 7259965558' },
    ],
    max_slots: 35,
    is_open: 1,
    sort_order: 9,
    notes: '4–6 performing members (submit Team Name, Team Leader & Deputy Leader contacts) · Open to UG & PG · Day 1.',
  },
  {
    id: 'resonance',
    name: 'RESONANCE',
    subtitle: 'Solo / Duet Singing',
    category: 'extracurricular',
    eligibility: 'UG_PG',
    day_label: 'Day 1 Only · 5 Feb 2027',
    tagline: 'The Power of Voices',
    description:
      'Music has the power to connect people, challenge perspectives and inspire change. RESONANCE provides a platform for participants to express their creativity through the power of singing, reminding us that meaningful impact begins when different voices come together with one purpose.',
    min_members: 1,
    max_members: 2,
    team_fee: 500,
    prize_winner: 9000,
    prize_runner: 6000,
    prize_second_runner: 0,
    prize_third_runner: 0,
    prize_summary: '₹9,000 Winner · ₹6,000 Runner',
    coordinators: [
      { name: 'Gayatri Kamat', phone: '+91 9380477617' },
      { name: 'Yashika', phone: '+91 7259965558' },
    ],
    max_slots: 50,
    is_open: 1,
    sort_order: 10,
    notes: '1 (Solo) or 2 (Duet) participants · Open to UG & PG students · Conducted on Day 1.',
  },
  {
    id: 'parallax',
    name: 'PARALLAX',
    subtitle: 'Photography',
    category: 'extracurricular',
    eligibility: 'UG_PG',
    day_label: 'Day 1 Only · 5 Feb 2027',
    tagline: 'The world changes when you change the angle.',
    description:
      "PARALLAX is an invitation to look beyond the obvious, challenge conventional thinking and capture stories that redefine how we see the world. Freeze moments that reflect innovation, bold ideas, responsible leadership, and meaningful change. Don't just capture a moment—change the way the world sees it.",
    min_members: 1,
    max_members: 1,
    team_fee: 500,
    prize_winner: 9000,
    prize_runner: 6000,
    prize_second_runner: 0,
    prize_third_runner: 0,
    prize_summary: '₹9,000 Winner · ₹6,000 Runner',
    coordinators: [
      { name: 'Praneeth Jain', phone: '+91 8147069017' },
      { name: 'Thanya Thangamma', phone: '+91 7204478953' },
    ],
    max_slots: 60,
    is_open: 1,
    sort_order: 11,
    notes: 'Solo event (1 participant) · Open to UG & PG students · Conducted on Day 1.',
  },
  {
    id: 'mind-spark',
    name: 'MIND SPARK',
    subtitle: 'Chess',
    category: 'extracurricular',
    eligibility: 'UG_PG',
    day_label: 'Day 1 Only · 5 Feb 2027',
    tagline: '64 Squares Beyond the Obvious',
    description:
      'Mind Spark turns the chessboard into an arena where ideas are tested and sparks become strategy. Players must read the board, question assumptions, and decide under uncertainty—turning insight into original, workable strategies, adapting when the position shifts, and holding nerve when the clock runs low.',
    min_members: 1,
    max_members: 1,
    team_fee: 500,
    prize_winner: 5000,
    prize_runner: 4000,
    prize_second_runner: 3000,
    prize_third_runner: 2000,
    prize_summary: '₹5,000 Winner · ₹4,000 Runner · ₹3,000 1st Runner · ₹2,000 2nd Runner',
    coordinators: [
      { name: 'PV Vaishnavi', phone: '+91 9393393363' },
      { name: 'Ullas P', phone: '+91 8197733743' },
    ],
    max_slots: 80,
    is_open: 1,
    sort_order: 12,
    notes: 'Individual event (editable in Admin) · Open to UG & PG students · Conducted on Day 1.',
  },
];

export function initDatabase(dbPath = DEFAULT_DB_PATH, configDefaults = {}) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      category TEXT NOT NULL,
      eligibility TEXT NOT NULL,
      day_label TEXT NOT NULL,
      tagline TEXT NOT NULL,
      description TEXT NOT NULL,
      min_members INTEGER NOT NULL,
      max_members INTEGER NOT NULL,
      team_fee INTEGER NOT NULL,
      prize_winner INTEGER NOT NULL DEFAULT 0,
      prize_runner INTEGER NOT NULL DEFAULT 0,
      prize_second_runner INTEGER NOT NULL DEFAULT 0,
      prize_third_runner INTEGER NOT NULL DEFAULT 0,
      prize_summary TEXT NOT NULL,
      coordinators_json TEXT NOT NULL,
      max_slots INTEGER NOT NULL DEFAULT 60,
      is_open INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref_id TEXT UNIQUE NOT NULL,
      event_id TEXT NOT NULL REFERENCES events(id),
      event_name TEXT NOT NULL,
      team_name TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      college_name TEXT NOT NULL,
      degree_level TEXT NOT NULL,
      member_count INTEGER NOT NULL,
      standard_fee INTEGER NOT NULL,
      expected_amount INTEGER NOT NULL,
      claimed_amount INTEGER,
      utr_number TEXT,
      account_holder_name TEXT NOT NULL DEFAULT '',
      bank_name TEXT NOT NULL DEFAULT '',
      is_bulk_payment INTEGER NOT NULL DEFAULT 0,
      bulk_note TEXT NOT NULL DEFAULT '',
      screenshot_data TEXT NOT NULL DEFAULT '',
      payment_status TEXT NOT NULL DEFAULT 'DRAFT',
      entry_token TEXT,
      checked_in INTEGER NOT NULL DEFAULT 0,
      checked_in_at TEXT,
      admin_note TEXT NOT NULL DEFAULT '',
      registration_type TEXT NOT NULL DEFAULT 'TEAM',
      contingent_events_json TEXT NOT NULL DEFAULT '[]',
      approved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS team_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      member_order INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      college_year TEXT NOT NULL,
      is_leader INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS email_outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref_id TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      html_body TEXT NOT NULL,
      delivery_status TEXT NOT NULL,
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  const regCols = db.prepare(`PRAGMA table_info(registrations)`).all().map((c) => c.name);
  if (!regCols.includes('registration_type')) {
    db.exec(`ALTER TABLE registrations ADD COLUMN registration_type TEXT NOT NULL DEFAULT 'TEAM'`);
  }
  if (!regCols.includes('contingent_events_json')) {
    db.exec(`ALTER TABLE registrations ADD COLUMN contingent_events_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!regCols.includes('account_holder_name')) {
    db.exec(`ALTER TABLE registrations ADD COLUMN account_holder_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!regCols.includes('bank_name')) {
    db.exec(`ALTER TABLE registrations ADD COLUMN bank_name TEXT NOT NULL DEFAULT ''`);
  }
  const memCols = db.prepare(`PRAGMA table_info(team_members)`).all().map((c) => c.name);
  if (!memCols.includes('phone')) {
    db.exec(`ALTER TABLE team_members ADD COLUMN phone TEXT NOT NULL DEFAULT ''`);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_reg_status_type ON registrations(payment_status, registration_type, degree_level);
    CREATE INDEX IF NOT EXISTS idx_reg_utr ON registrations(utr_number);
    CREATE INDEX IF NOT EXISTS idx_reg_email ON registrations(email);
    CREATE INDEX IF NOT EXISTS idx_tm_regid ON team_members(registration_id);
    CREATE INDEX IF NOT EXISTS idx_tm_phone ON team_members(phone);
  `);

  const defaultSettings = {
    upi_vpa: configDefaults.upiVpa || 'br94862c@fbl',
    upi_payee_name: configDefaults.upiPayeeName || 'SDM Institute of Management Development',
    bank_account_name: 'SDM Institute of Management Development',
    bank_account_no: '16890100038823',
    bank_branch: 'The Federal Bank Limited, Jayalakshmipuram, Mysuru',
    bank_ifsc: 'FDRL0001689',
    fest_title: 'NAISSANCE 2027',
    fest_theme: 'the IGNITE: Beyond Business',
    fest_dates: '5th – 6th February 2027',
    registration_deadline: '5th February 2027',
    reporting_time: '8:30 AM IST',
    venue_address: 'SDMIMD, No. 1, Chamundi Hill Road, Siddarthanagar Post, Mysuru – 570011, Karnataka, India',
    venue_maps_url: 'https://maps.google.com/?q=SDMIMD,+No.+1,+Chamundi+Hill+Road,+Siddarthanagar+Post,+Mysuru+570011',
  };

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, String(v));
  }

  const eventCount = db.prepare('SELECT COUNT(*) AS count FROM events').get().count;
  if (eventCount === 0) {
    const insertEvent = db.prepare(`
      INSERT INTO events (
        id, name, subtitle, category, eligibility, day_label, tagline, description,
        min_members, max_members, team_fee,
        prize_winner, prize_runner, prize_second_runner, prize_third_runner,
        prize_summary, coordinators_json, max_slots, is_open, sort_order, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const ev of SEED_EVENTS) {
      insertEvent.run(
        ev.id,
        ev.name,
        ev.subtitle,
        ev.category,
        ev.eligibility,
        ev.day_label,
        ev.tagline,
        ev.description,
        ev.min_members,
        ev.max_members,
        ev.team_fee,
        ev.prize_winner,
        ev.prize_runner,
        ev.prize_second_runner,
        ev.prize_third_runner,
        ev.prize_summary,
        JSON.stringify(ev.coordinators),
        ev.max_slots,
        ev.is_open,
        ev.sort_order,
        ev.notes,
      );
    }
  }

  return db;
}

export function getSettingsMap(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export function formatEventRow(row, db) {
  if (!row) return null;
  let activeCount = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM registrations WHERE event_id = ? AND registration_type != 'CONTINGENT' AND payment_status IN ('PENDING_VERIFICATION', 'PAID')`,
    )
    .get(row.id).cnt;
  let paidCount = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM registrations WHERE event_id = ? AND registration_type != 'CONTINGENT' AND payment_status = 'PAID'`,
    )
    .get(row.id).cnt;

  const contingentRows = db
    .prepare(
      `SELECT payment_status, contingent_events_json FROM registrations WHERE registration_type = 'CONTINGENT' AND payment_status IN ('PENDING_VERIFICATION', 'PAID')`,
    )
    .all();
  for (const cr of contingentRows) {
    try {
      const items = JSON.parse(cr.contingent_events_json || '[]');
      const hit = items.find((x) => x.event_id === row.id);
      if (hit) {
        const cnt = Math.max(1, Number(hit.team_count) || 1);
        activeCount += cnt;
        if (cr.payment_status === 'PAID') paidCount += cnt;
      }
    } catch {}
  }

  return {
    ...row,
    coordinators: JSON.parse(row.coordinators_json || '[]'),
    registered_count: activeCount,
    paid_count: paidCount,
    slots_remaining: Math.max(0, row.max_slots - activeCount),
    total_prize_pool:
      row.prize_winner + row.prize_runner + row.prize_second_runner + row.prize_third_runner,
  };
}

export function generateUniqueRefId(db) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let i = 0; i < 10; i++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let b = 0; b < 6; b++) code += alphabet[bytes[b] % alphabet.length];
    const ref = `NAIS-2027-${code}`;
    const existing = db.prepare('SELECT 1 FROM registrations WHERE ref_id = ?').get(ref);
    if (!existing) return ref;
  }
  return `NAIS-2027-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function signEntryToken(refId, eventId, secret) {
  const payload = `${refId}|${eventId}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 12).toUpperCase();
  return `NAIS27:${refId}:${eventId.toUpperCase()}:${sig}`;
}

export function verifyEntryToken(token, secret) {
  const parts = String(token || '').trim().split(':');
  if (parts.length !== 4 || parts[0] !== 'NAIS27') return { valid: false };
  const [, refId, eventUpper, sig] = parts;
  const expected = signEntryToken(refId, eventUpper.toLowerCase(), secret).split(':')[3];
  if (sig.length !== expected.length) return { valid: false };
  const valid = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  return { valid, refId, eventId: eventUpper.toLowerCase() };
}
