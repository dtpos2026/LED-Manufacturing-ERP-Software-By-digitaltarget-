# Changelog

## 1.2.0
- Fix: licence activation failed (server error) - Edge Functions were missing the Buffer import. Software now shows the real server message instead of "check internet".
- Panel: Company Profile page (everything about a company, copyable), "Show key" for licences, OpenStreetMap map of all computers.
- Suspend / payment-pending reason is sent to the software and shown there.

## 1.1.0
- Cloud backend moved from Firebase to Supabase (free plan): licences, devices, billing, support chat, locations, modules, themes, activity log.
- Panel hosted on Firebase Hosting (free); data stays in Supabase. One-command licence key setup (`npm run setup:licence`).
- Panel: "Download backup (JSON)", staff roles from the database.

## 1.0.0
- Offline LED ERP, DT Super Admin panel, demo data, resets, daily/weekly/monthly closing, user guides (EN/UR), invoice preview, direct delete, optional warranty.
