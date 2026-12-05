# LED Bulb Manufacturing ERP + DT Super Admin
Developed by **Digital Target - Software & Technologies**.

| Folder | What |
|---|---|
| `desktop/` | Windows offline ERP (Electron + React + SQLite) |
| `admin/` | DT Super Admin web panel (React + Firebase): companies, licences, devices, modules, themes, billing, support, activity log, admins |
| `functions/` | Firebase Cloud Functions: licence verify/generate/renew/suspend/revoke, devices, admin roles, billing |
| `firebase/` | Firestore rules, indexes, rules tests, scripts |
| `packages/contracts/` | Shared theme / licence / module schemas |

```bash
npm install
npm run build:contracts
npm test
npm run dev -w desktop      # run the ERP in Electron (needs a desktop display)
```
Windows installer: built by the `Desktop build` GitHub Action (`npm run dist -w desktop` on Windows).
See `docs/ARCHITECTURE.md` for the plan.

Super Admin setup, deploy and security model: `docs/SUPER_ADMIN.md`.
