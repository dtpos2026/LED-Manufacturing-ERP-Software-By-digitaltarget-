# DT Super Admin - setup (Supabase, free plan)

Backend: Supabase project **DT LED Manufacturing ERP** (`https://uxudgunabtlugubnswkj.supabase.co`). Nothing here needs a paid plan.
The tables, security rules (RLS) and the two Edge Functions (`app` for the Windows software, `admin` for staff actions) are already created.
`supabase/schema.sql` and `supabase/functions/` keep a copy of everything.

## One-time steps (about 10 minutes)

1. **Create your login.** Supabase dashboard > Authentication > Users > *Add user* > email `digitaltarget.digital@gmail.com`, a strong password, tick *Auto Confirm User*.
   This email becomes **Super Admin** automatically. Then Authentication > Sign In / Providers: switch **off** "Allow new users to sign up" (so nobody else can register).
2. **Licence signing key.** Double-click `3-SETUP-LICENSE-KEY.bat`. It makes `license-private.pem` and `license-public-key.txt` on YOUR computer.
   - Supabase > Edge Functions > Secrets > Add: name `LICENSE_SIGNING_KEY`, value = full text of `license-private.pem`.
   - Paste the single line from `license-public-key.txt` into `desktop\cloud.config.json` as `"licensePublicKey"`.
   Never send the `.pem` file to anyone.
3. **Panel on the web.** Double-click `2-DEPLOY-PANEL.bat` (Firebase Hosting, free; only the web page lives there, all data is in Supabase). Panel link: https://led-manufacturing-erp-dt.web.app . Or run locally: `cd admin && npm run dev`.
4. **Windows app.** Double-click `1-BUILD-WINDOWS-APP.bat` -> installer in `desktop\release`.

## Daily use
Companies > Licenses > Generate (key is shown once) > give the key to the customer. Devices, Billing, Support chat, Locations, Modules, Themes and Activity Log are all in the panel.
Staff: Authentication > Users > Add user, then Admins & Roles > enter the email and choose a role.

## Free-plan notes
- A free project pauses after ~7 days with no activity. The GitHub workflow `supabase-keepalive.yml` pings it every 3 days; if a project ever pauses, press *Restore* in the dashboard. Customers keep working offline for 14 days.
- No automatic backups on free: Settings > **Download backup (JSON)** now and then.
- Security: the public key in the panel/app is not a secret. Never share the `service_role` key, the database password or `license-private.pem`.
