# Shreesarv Office MIS

Company management information system for **Shreesarv Intelligence Tech Pvt Ltd**.

React + Vite frontend, Node.js + Express backend, MongoDB Atlas via Mongoose, Bootstrap 5, FontAwesome and locally bundled Google Poppins. Business records persist in MongoDB. The seven approved reference accounts were seeded previously. Normal startup does not seed accounts or insert demo data.

## Run locally

Use Node.js 22.12+ (Node 24 LTS recommended).

1. Run: npm install
2. Configure the root .env from .env.example. This workspace already has the configured Atlas URI. Keep .env private.
3. Create a MongoDB Atlas database user, allow your machine's IP in Atlas Network Access, and URL-encode special characters in the database password. Use a replica set / Atlas cluster because leave approval uses transactions.
4. Run: npm run dev
5. Open http://localhost:5173. The API runs on http://localhost:5000.

The root .env contains only MONGODB_URI, MONGODB_DB, JWT_SECRET_KEY, PORT and NODE_ENV. PORT is 5000. Bootstrap account settings and CORS_ORIGINS are no longer environment variables; same-origin requests are validated using the actual request host/protocol, including the trusted VPS proxy.

Normal startup only connects MongoDB and starts the server. Account seeding runs only when you explicitly execute npm run seed. That manual command preserves existing users and passwords. Missing approved accounts receive distinct random passwords; credentials are saved privately to backend/private/seed-credentials.json, never logged or served as static files. The previously configured administrator password was retained for its initial creation. After changing a password, use that new password. The six non-admin reference identities retain their original @demo.test email values; update those profiles to company email addresses before operational use.

## Try without Atlas

Run: npm run dev:demo

The opt-in demo starts a temporary MongoDB replica set and sample company records. It prints its demo credentials in the terminal. Open http://localhost:5173 and sign in with SIT001 / ShreesarvDemo@2026. All sample employee accounts use that demo password. The first run needs internet to download a MongoDB binary. Stop with Ctrl+C. This mode overrides the Atlas URI and never touches your company database; its data is discarded when it stops. Never deploy demo mode.

## Legacy feature comparison

See [LEGACY_PARITY.md](LEGACY_PARITY.md) for the supplied ZIP comparison, restored workflows and integration boundaries. Add employee now includes Facebook/Instagram/X usernames and profile links; those same records appear in Social Accounts and employee profiles.

## Included workflows

- New and reset passwords require at least 8 characters, including uppercase, lowercase, a number and a special character. Password fields provide visibility toggles; My Profile opens the password form with Update Password. Super Admin can edit employee IDs and emails, including their own, while keeping existing record assignments.
- Authentication using HTTP-only JWT cookies, password changes, administrator credential resets, session revocation and login rate limiting, and mandatory single-use image CAPTCHA (5-minute expiry).
- Twelve roles, configurable module view/update/manage permissions, protected Super Admin and read-only Administration roles, and server-side record isolation.
- Employees, departments, staff directory, sequential non-reused employee IDs, profile photos and archive/restore through employment status.
- GPS check-in/out with server-side Haversine distance checks, per-user office radius or Anywhere access, Leaflet/OpenStreetMap office map below the Super Admin attendance table, private Media Person check-in/out selfies with Super Admin-only viewing and deletion; preview-only selfies for other roles, IST working hours and late arrival, monthly attendance exports, leave requests and transactional HR approvals with balance deduction. Default shift is 10:00-18:00 IST; leave uses calendar days.
- Tasks, priorities, progress, assignments, project/client links, comments and private attachments. Projects support budgets and milestone checklists.
- Clients, contracts/quotations and communication logs.
- Facebook, Instagram and X accounts, assigned Facebook Pages, content scheduling records and daily social metrics.
- Video assignments, delivery links, uploaded file versions, revision notes and media/reporter submissions.
- IT tickets with assignment, escalation status and resolution notes.
- Invoices, atomic partial/full payments, outstanding balances, categorized expenses, unique employee/month payroll and disbursement, and cash-flow charts.
- Monthly performance reviews, daily work reports, in-app assignments/leave notifications, announcements and deadline reminders.
- Search, status/date filters, pagination, PDF and genuine XLSX downloads, responsive layout and system audit trail.

Social posts and metrics are entered and tracked internally; there is no automatic Facebook/Instagram/X API publishing or synchronization. Payroll records track company payments, not bank transfers. AI provider chat, OTP email/SMS, biometric face matching and automatic import of the old SQLite database are not implemented. The old OTP/AI UI depended on endpoints absent from the supplied Node backend. Those external integrations need separate provider setup; no placeholder integration is presented as live.

## Commands

- npm run dev - API + frontend development servers.
- npm run build - production frontend build.
- npm start - Express API, also serving frontend/dist after a build.
- npm test - integration tests on an isolated temporary MongoDB replica set; never uses .env Atlas data.
- npm run seed - idempotent roles and seven approved accounts.
- npm run dev:demo - isolated temporary sample workspace.

On Windows PowerShell with script restrictions, use npm.cmd in place of npm.

## Project layout

- frontend/src/pages - React screens.
- frontend/src/components - shared UI and the portal overview hero.
- frontend/src/styles.css - base components and responsive forms/tables.
- frontend/src/styles/portal.css - screenshot-based Shreesarv portal branding and layouts.
- backend/src/config/index.js - the five environment values, MongoDB connection and origin policy.
- backend/src/controllers - request handlers and business workflows.
- backend/src/routes - URL, method and middleware registration.
- backend/src/middleware - authentication, authorization, security/origin checks, uploads, rate limits and errors.
- backend/src/models - business models, shared system models and model exports.
- backend/src/utils - CAPTCHA, validation, files, reports, sessions and consolidated request/date/audit helpers.
- backend/scripts - seed.js for accounts/roles and demo.js for the optional isolated demo.
- backend/tests - isolated MongoDB integration tests.
- shared/modules.js - shared business module definitions and initial role permissions.
- REQUIREMENTS.md - original workflow reference.
- ARCHITECTURE.md and DEPLOYMENT.md - current design and deployment instructions.

The original rewrite used a local recovery archive; that archive is no longer present in this workspace. Do not assume historical SQLite records have been migrated. Old SQL adapters, Tailwind/Lucide components, obsolete per-folder lockfiles/configuration, and Python/PostgreSQL deployment instructions were removed or replaced. The company logo is preserved. Uploaded documents remain private and are stored outside frontend assets.

## Shreesarv theme

The interface follows the supplied Shreesarv portal screenshots: deep navy backgrounds, a light gradient header, orange highlights, blue gradient actions, rounded white cards with orange corner ribbons, and locally bundled Poppins including extra-bold headings. Forms and body text use 14-16px sizing, with larger headings and readable table/navigation labels. Login requires the five-character security code shown in the CAPTCHA image; it expires after five minutes and can be refreshed.

## Hostinger VPS ports

Node runs on port 5000 inside the container. docker-compose.yml publishes 127.0.0.1:5003:5000 on the VPS, so existing host applications on ports 5000, 5001 and 5002 are unaffected. Nginx forwards the MIS domain to 127.0.0.1:5003; use deploy/nginx.conf as the template.

Compose reads MONGODB_URI, MONGODB_DB and JWT_SECRET_KEY from the root .env and requires the URI and secret before starting. It sets production mode and internal port 5000 explicitly. Keep PORT=5000 in .env for local startup; the VPS mapping stays 5003 independently.

From the project directory on the VPS:

```sh
docker compose config --quiet
docker compose up -d --build
docker compose logs -f mis
```

The Compose project and image are named shreesarv_mis. Uploads and private files use persistent local volumes. If migrating an existing Compose deployment with a different project name, retain that project name with `docker compose -p OLD_PROJECT_NAME ...` to reuse its existing volumes. Do not remove volumes when updating the application.

The Docker container is named shreesarv_mis. Run only one local npm start instance on port 5000. If it is already occupied, stop your existing Shreesarv backend terminal with Ctrl+C before starting it again. On the VPS use Docker host port 5003 as described above.

## Legacy page comparison

See [LEGACY_PARITY.md](LEGACY_PARITY.md) for the 29-page workflow mapping, restored daily social/video reports, account ownership rules, performance scoring and deliberate provider exclusions. Employee/card directory, finance ledger, studio rosters and system/interface pages use the current MIS theme. Email/SMS OTP is skipped by request.

Deploy 4 adds project-wise video logs and bulk daily entry, extended Facebook Page details and media social coverage. Report/workflow constants now live in `shared/modules.js`; password rules remain in `shared/password.js`. See the deploy 4 section in LEGACY_PARITY.md for the comparison and access rules.


Attendance location setup: Super Admin opens Attendance & Leave Management, chooses the office on the map or enters latitude/longitude, and saves it. Each active user defaults to a 20 metre office radius; Super Admin can choose a custom positive radius or Anywhere. Office-restricted users require a reported position within that radius. GPS accuracy is recorded separately and does not reject attendance or expand the allowed radius. Check-in and checkout require a fresh reading, including Anywhere access. No office setting is required for Anywhere users. Use HTTPS on the deployed domain (or localhost for development) so browsers permit camera and geolocation. Coordinates and the applied policy are saved with attendance; Media Person check-in/out selfies are saved privately (JPEG/PNG, up to 5 MB each); only Super Admin can view or delete them. Other roles keep captured selfies in browser memory only. Removing a selfie preserves attendance and GPS, and removes the portrait icon once no selfies remain. Existing stored legacy photos are no longer viewable through attendance routes and are cleaned if their attendance record is deleted.

Social accounts have no per-user count cap. Media Person and Social Media Handler users can add their own profiles from Social Accounts; Super Admin can select either role as owner when adding an account, or add profiles through Employee Management. Daily X forms use Views, Quotes and Reposts; Facebook/Instagram use Shares. Impressions are removed from social entry forms, dashboards and exports; historical database values are retained. Map setup follows the Leaflet tile-layer API: https://leafletjs.com/reference.html#tilelayer .

Attendance selfie UI: the compact preview requests GPS permission and checks radius through /api/attendance/location-check before enabling capture. The live face guide turns green for a clear detected face. Attendance has no map; only Super Admin office setup below the Attendance & Leave table retains Leaflet/OpenStreetMap. Attendance confirmation refreshes GPS and revalidates the same policy on the server.

Super Admin can also set Office radius/Anywhere and a custom radius when creating or editing an employee. HR and employees cannot change attendance location access.

Attendance shifts: the default is 10:00-18:00 IST; Super Admin can set shift times per user in the attendance access table. Startup upgrades the previous 09:30/no-end default pair while retaining other custom shift pairs. Shift settings are saved as a snapshot on check-in, so later changes do not rewrite past lateness. Open attendance shows elapsed hours with an In progress label, refreshing every 30 seconds; completed and manually corrected hours retain their recorded values. Office coordinates/name and personal profile details require Update before editing, followed by Save or Cancel. Attendance requests location automatically through browser permissions, without a separate location button.

Overtime is worked time after the saved shift end; live and completed attendance show its duration alongside lateness. Checkout freezes the recorded duration. Manual corrections retain their entered work hours.

View/edit controls: profile details render as plain text until Update. Employee access, radius and shift controls remain disabled until the row Update button is selected; Save is blue, Cancel discards edits, and saving locks the row again. Role checkboxes follow Update Permission -> Save permissions, with protected system roles always locked. System Overview and Interface Guide pages and navigation have been removed.

Employee IDs now use SIT001, SIT002, etc. Existing accounts have already been migrated to SIT. Prefix-migration code has been removed; user MongoDB IDs, passwords and assignments are preserved, and SIT history/reservation checks prevent reuse. Future generation continues the counter without reusing IDs. In employee forms, Designation selects the access role; department uses the existing configured/used department dropdown. Required controls show an asterisk next to their label.

Employee creation now requires phone, address and an explicitly entered nonnegative salary (zero is allowed). Indian phone numbers use a fixed +91 prefix with ten local digits; API storage uses +91 plus those digits. Bulk employee creation follows the same rules. Manual attendance shows the recording administrator's name and role, retained as a snapshot and included in exports.

PDF reports share a Shreesarv report layout: bundled Poppins fonts and company logo, navy/blue/orange colours, IST dates and times, page numbers, filter metadata, readable attendance tables and structured cards for detailed modules. Notes continue across pages without truncation. PDF exports resolve accessible linked client/project/employee names, while existing role scopes remain enforced. Font licensing is bundled in backend/assets/report-fonts/OFL.txt; the font source is https://github.com/google/fonts/tree/main/ofl/poppins . Docker copies the report assets into the production image.
