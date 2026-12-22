# Job Signals — Standalone VA & Freelancer Edition

Standalone Next.js + Supabase SaaS for Freelancers & Virtual Assistants:
- Manual job role & tool/keyword signal search
- Searchable dropdown of all **441 LinkedIn industry labels** (with shared `company_industry_cache`)
- Automated **Gmail signal alerts** via daily cron + Resend
- Decision-maker enrichment, CSV export, and 1-click **Copy for AI** (Unlimited Pro)
- **Wise QR** checkout with unique `SIG-XXXX` reference codes, receipt screenshot upload, and 1-click `/admin/payments` approval
- Gated **Cold Outreach AI Prompts PDF** download

## 5-Minute Setup

1. **Create a Supabase project** and paste `supabase/migrations/001_init.sql` into the SQL Editor.
2. **Create 2 Private Storage Buckets** in Supabase Storage:
   - `playbooks` → upload `cold-outreach-ai-prompts-core.pdf` and `cold-outreach-ai-prompts-complete.pdf`
   - `receipts` → stores Wise QR payment screenshots submitted by buyers
3. **Enable Google Auth** (and Magic Link) in Supabase Authentication → Providers, adding `https://your-domain/auth/callback` as Redirect URL.
4. **Copy `.env.example` to `.env.local`** and fill in your Supabase, GetLeads (`$497` Unlimited / `$249` Partner), Resend, `ADMIN_EMAILS`, and `CRON_SECRET` values.
5. **Run locally:**
   ```bash
   npm install
   npm run dev
   ```
   Opens at `http://localhost:3005`.
6. **Deploy to Railway:**
   - Push `job-signals-standalone/` to a GitHub repo and connect it in Railway (**New Project → Deploy from GitHub Repo**).
   - Add all environment variables from `.env.example` in Railway → **Variables**.
   - **Daily Gmail Alerts Cron:** In Railway, add a Cron Job (schedule `0 7 * * *`) that runs:
     ```bash
     curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" "$NEXT_PUBLIC_APP_URL/api/cron/run-watchers"
     ```
     *(Or trigger that same POST endpoint daily via cron-job.org or Supabase `pg_cron`.)*
