-- NAISSANCE 2027 (SDMIMD Mysuru) — Cloudflare D1 (SQLite) Schema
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

CREATE INDEX IF NOT EXISTS idx_reg_status_type ON registrations(payment_status, registration_type, degree_level);
CREATE INDEX IF NOT EXISTS idx_reg_utr ON registrations(utr_number);
CREATE INDEX IF NOT EXISTS idx_reg_email ON registrations(email);
CREATE INDEX IF NOT EXISTS idx_tm_regid ON team_members(registration_id);
CREATE INDEX IF NOT EXISTS idx_tm_phone ON team_members(phone);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('upi_vpa', 'br94862c@fbl'),
  ('upi_payee_name', 'SDM Institute of Management Development'),
  ('bank_account_name', 'SDM Institute of Management Development'),
  ('bank_account_no', '16890100038823'),
  ('bank_branch', 'The Federal Bank Limited, Jayalakshmipuram, Mysuru'),
  ('bank_ifsc', 'FDRL0001689'),
  ('fest_title', 'NAISSANCE 2027'),
  ('fest_theme', 'the IGNITE: Beyond Business'),
  ('fest_dates', '5th – 6th February 2027'),
  ('registration_deadline', '5th February 2027'),
  ('reporting_time', '8:30 AM IST'),
  ('venue_address', 'SDMIMD, No. 1, Chamundi Hill Road, Siddarthanagar Post, Mysuru – 570011, Karnataka, India'),
  ('venue_maps_url', 'https://maps.google.com/?q=SDMIMD,+No.+1,+Chamundi+Hill+Road,+Siddarthanagar+Post,+Mysuru+570011');

INSERT OR IGNORE INTO events (
  id, name, subtitle, category, eligibility, day_label, tagline, description,
  min_members, max_members, team_fee,
  prize_winner, prize_runner, prize_second_runner, prize_third_runner,
  prize_summary, coordinators_json, max_slots, is_open, sort_order, notes
) VALUES
  ('ignis', 'IGNIS', 'Best Manager', 'management', 'PG', 'Days 1 & 2 · 5–6 Feb 2027',
   'The heat of competition. The fire of leadership.',
   'In the world of business, opportunities are sparks, competition is the flame, and every decision determines whether an idea burns bright or fades away. IGNIS brings aspiring managers into an arena where instinct meets intelligence, ambition meets uncertainty, and strategy is tested in the heat of competition.',
   1, 1, 1000, 25000, 0, 0, 0, '₹25,000 Winner',
   '[{"name":"Vura Sai Teja","phone":"+91 9110336996"},{"name":"A S Ashwin","phone":"+91 8259859919"}]',
   60, 1, 1, 'Individual Management Event · Exclusively for Postgraduate (PG) students.'),

  ('beyond-paradigm', 'BEYOND PARADIGM', 'Best Management Team', 'management', 'PG', 'Days 1 & 2 · 5–6 Feb 2027',
   'Synergy Under Uncertainty',
   'BEYOND PARADIGM is Naissance''s flagship Best Management Team arena, built for future executives ready to look past balance sheets and redefine what business can become through high-pressure boardroom simulations.',
   3, 3, 1200, 25000, 15000, 0, 0, '₹25,000 Winner · ₹15,000 Runner',
   '[{"name":"Ananya Shanbag","phone":"+91 9480176063"},{"name":"Aman Singh","phone":"+91 7307947872"},{"name":"Aditi Joshi","phone":"+91 8420089964"}]',
   50, 1, 2, 'Exactly 3 participants per team · Exclusively for PG students.'),

  ('venture-verse', 'VENTURE VERSE', 'Business Plan', 'management', 'PG', 'Days 1 & 2 · 5–6 Feb 2027',
   'Think Big. Build Bold. Make It Happen.',
   'Step into Venture Verse where big thinkers and future founders go head-to-head to turn ideas into businesses that could shake things up. Challenge assumptions, solve real problems, and convince the world why your venture deserves to exist.',
   2, 2, 800, 16000, 12000, 8000, 0, '₹16,000 Winner · ₹12,000 Runner · ₹8,000 2nd Runner',
   '[{"name":"Mithra","phone":"+91 7550123330"},{"name":"Rahul R","phone":"+91 76763 70812"}]',
   50, 1, 3, '2 participants per team · Exclusively for PG students.'),

  ('aureon', 'AUREON', 'Finance', 'management', 'PG', 'Days 1 & 2 · 5–6 Feb 2027',
   'Where Wealth Wears the Crown',
   'Enter Aureon, a golden empire where capital is power and only the sharpest minds earn the right to rule. Decode financial statements, value enterprises, ride out market shocks, and make high-stakes investment calls.',
   2, 2, 800, 16000, 12000, 8000, 0, '₹16,000 Winner · ₹12,000 Runner · ₹8,000 2nd Runner',
   '[{"name":"Aniket Burnwal","phone":"+91 8809635526"},{"name":"Swasthi VH","phone":"+91 9895232600"}]',
   50, 1, 4, '2 participants per team · Exclusively for PG students.'),

  ('the-ascension', 'THE ASCENSION', 'Marketing', 'management', 'PG', 'Days 1 & 2 · 5–6 Feb 2027',
   'Beyond the Obvious',
   'Where creativity meets strategy and bold ideas shape the future of marketing. Decode consumer behaviour, build compelling brand strategies, and tackle real-world marketing disruptions.',
   2, 2, 800, 16000, 12000, 8000, 0, '₹16,000 Winner · ₹12,000 Runner · ₹8,000 2nd Runner',
   '[{"name":"Sohan Monnappa MK","phone":"+91 9686368400"},{"name":"Anurag Das","phone":"+91 9997773072"}]',
   50, 1, 5, '2 participants per team · Exclusively for PG students.'),

   ('ignyx', 'INFERNUS', 'Human Resources', 'management', 'PG', 'Days 1 & 2 · 5–6 Feb 2027',
   'The Rise of the Syndicate',
   'Step into INFERNUS — organisational building where talent becomes strength, strategy fuels growth, and leadership shapes the future across recruitment, talent management, and organisational development.',
   2, 2, 800, 16000, 13000, 11000, 0, '₹16,000 Winner · ₹13,000 Runner · ₹11,000 2nd Runner',
   '[{"name":"Utkarsh","phone":"+91 60020 70942"},{"name":"Kushal M","phone":"+91 9036727962"}]',
   50, 1, 6, '2 participants per team · Exclusively for PG students.'),

  ('glitchx', 'GLITCHX', 'Business Analytics', 'management', 'PG', 'Days 1 & 2 · 5–6 Feb 2027',
   'Will you follow the system, or will you be the glitch that changes it?',
   'Navigate uncertainty, uncover hidden insights, and transform complex data into innovative solutions—questioning assumptions and creating value beyond the obvious.',
   2, 2, 800, 17000, 13000, 10000, 0, '₹17,000 Winner · ₹13,000 Runner · ₹10,000 2nd Runner',
   '[{"name":"Prashanth Raj","phone":"+91 6204609300"},{"name":"Akanksha MH","phone":"+91 9113030376"}]',
   50, 1, 7, '2 participants per team · Exclusively for PG students.'),

  ('wolfs-redemption', 'THE WOLF''S REDEMPTION', 'Business Quiz', 'management', 'PG', 'Days 1 & 2 · 5–6 Feb 2027',
   'Purpose, Foresight & Corporate Intelligence',
   'From rigorous preliminary screening to high-stakes live stage rounds, confront complex market dilemmas, ethical crossroads, and rapid-fire strategic challenges.',
   2, 2, 600, 14000, 10000, 6000, 0, '₹14,000 Winner · ₹10,000 Runner · ₹6,000 2nd Runner',
   '[{"name":"Arnav Mishra","phone":"+91 8318449249"},{"name":"Nitish Singh","phone":"+91 7091809256"}]',
   60, 1, 8, '2 participants per team · Exclusively for PG students.'),

  ('elevate', 'ELEVATE', 'Group Dance', 'extracurricular', 'UG_PG', 'Day 1 Only · 5 Feb 2027',
   'Beyond the Beat',
   'More than a dance competition—ELEVATE celebrates the ability to inspire, innovate, and lead through artistic expression, teamwork, and choreography.',
   4, 6, 1000, 15000, 10000, 0, 0, '₹15,000 Winner · ₹10,000 Runner',
   '[{"name":"Gayatri Kamat","phone":"+91 9380477617"}]',
   35, 1, 9, '4–6 participants per team · Open to UG & PG students · Conducted on Day 1.'),

  ('resonance', 'RESONANCE', 'Solo / Duet Singing', 'extracurricular', 'UG_PG', 'Day 1 Only · 5 Feb 2027',
   'The Power of Voices',
   'Express your creativity through the power of singing, reminding us that meaningful impact begins when voices come together with one purpose.',
   1, 2, 500, 9000, 6000, 0, 0, '₹9,000 Winner · ₹6,000 Runner',
   '[{"name":"Gayatri Kamat","phone":"+91 9380477617"}]',
   50, 1, 10, '1 (Solo) or 2 (Duet) participants · Open to UG & PG students · Conducted on Day 1.'),

  ('parallax', 'PARALLAX', 'Photography', 'extracurricular', 'UG_PG', 'Day 1 Only · 5 Feb 2027',
   'The world changes when you change the angle.',
   'Look beyond the obvious and capture stories that redefine how we see the world. Don''t just capture a moment—change the way the world sees it.',
   1, 2, 500, 9000, 6000, 0, 0, '₹9,000 Winner · ₹6,000 Runner',
   '[{"name":"Praneeth Jain","phone":"+91 8147069017"},{"name":"Thanya Thangamma","phone":"+91 7204478953"}]',
   60, 1, 11, '1–2 participants (editable in Admin) · Open to UG & PG students · Conducted on Day 1.'),

  ('mind-spark', 'MIND SPARK', 'Chess', 'extracurricular', 'UG_PG', 'Day 1 Only · 5 Feb 2027',
   '64 Squares Beyond the Obvious',
   'Turns the chessboard into an arena where ideas are tested and sparks become strategy—reading the board, deciding under uncertainty, and holding nerve when the clock runs low.',
   1, 1, 500, 5000, 4000, 3000, 2000, '₹5,000 Winner · ₹4,000 Runner · ₹3,000 1st Runner · ₹2,000 2nd Runner',
   '[{"name":"PV Vaishnavi","phone":"+91 9393393363"},{"name":"Ullas P","phone":"+91 8197733743"}]',
   80, 1, 12, 'Individual event (editable in Admin) · Open to UG & PG students · Conducted on Day 1.');
