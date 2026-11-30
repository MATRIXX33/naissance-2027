# NAISSANCE 2027 — IGNITE: Beyond Business (SDMIMD Mysuru)

Kinetic event showcase, 4-step interactive registration wizard, **Option 2 Direct UPI + Organizer Verification**, cryptographic **Entry Pass QR**, **Google Sheets Live Sync + Auto Email**, and **Cloudflare Workers + D1** deployment stack for **NAISSANCE 2027** (5th – 6th February 2027, SDMIMD Mysuru).

---

## Run Locally (Immediate Preview)

```powershell
cd C:\Users\haric\.gemini\antigravity\scratch\naissance-2027
npm start
```
- **Public Registration Portal:** `http://localhost:3000/`
- **Organizer Admin Command Desk:** `http://localhost:3000/admin.html` (Default passcode: `NAISSANCE2027`)

---

## Deploy Live on Cloudflare Workers + Cloudflare D1 (Free Public Domain)

1. Install Wrangler CLI if needed (`npm i -g wrangler` or use `npx wrangler`) and authenticate:
   ```powershell
   npx wrangler login
   ```
2. Create your free Cloudflare D1 (SQLite) database:
   ```powershell
   npx wrangler d1 create naissance-2027-db
   ```
   Copy the printed `database_id` into `wrangler.toml` (`database_id = "..."`).
3. Apply the schema and seed all 12 NAISSANCE 2027 events into D1:
   ```powershell
   npx wrangler d1 execute naissance-2027-db --remote --file=schema.sql
   ```
4. Set production secrets in Cloudflare:
   ```powershell
   npx wrangler secret put ADMIN_PASSCODE
   npx wrangler secret put APP_SECRET
   npx wrangler secret put APPS_SCRIPT_WEBHOOK_URL
   npx wrangler secret put APPS_SCRIPT_SECRET
   ```
5. Deploy globally to `https://naissance-2027.<your-subdomain>.workers.dev` (and optionally attach `naissance.sdmimd.ac.in` in Cloudflare Workers → Domains & Routes):
   ```powershell
   npx wrangler deploy
   ```

---

## Connect Live Google Sheets Sync + Auto Confirmation Email

1. Create a new Google Sheet → **Extensions → Apps Script** → paste `google-apps-script/Code.gs`.
2. Set `SHARED_SECRET` inside `Code.gs` to match your `APPS_SCRIPT_SECRET`.
3. Click **Deploy → New deployment → Web app → Execute as: Me → Who has access: Anyone**.
4. Copy the Web App URL into `APPS_SCRIPT_WEBHOOK_URL` (in `.env` for local testing and `npx wrangler secret put APPS_SCRIPT_WEBHOOK_URL` for Cloudflare).
5. Every registration automatically syncs structured rows to **`Team-Wise`** and **`Participant-Wise`** sheets, and clicking **Verify & Approve** in Admin automatically emails the **Official Entry QR Pass** from your Google account!
