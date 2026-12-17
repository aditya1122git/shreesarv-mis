# Legacy page comparison

Reviewed on 2026-12-16. Source: `shree-sarv-office-mis-deploy 3/frontend/src/pages`. All 29 supplied JSX pages were read and parsed, including form definitions, state, handlers and API calls. This is a frontend source comparison; the legacy backend implementation was not supplied in this request. Current React/Vite, Express/MongoDB, FontAwesome, Poppins, branding and security controls are retained.

| Reference page | Current location | Workflow coverage / adaptations |
| --- | --- | --- |
| AdminDashboardPage.jsx | Overview | Live scoped task counts, employees, attendance, revenue/expenses, deadlines, activity, notifications; studio summaries below. |
| AdministrationDashboardPage.jsx | Work monitoring | Employee/designation filter, daily/weekly/monthly summaries, submission status, work drill-down, PDF/Excel; limited task assignment/reassignment routes. Other records and confidential personnel data remain protected. |
| AttendanceLeavePage.jsx | Attendance & leave | Camera check-in/out, local face detection, protected selfie preview/download, manual corrections, leave balances/decisions, monthly reports and exports, password-confirmed Super Admin deletion. |
| ClientsPage.jsx | Clients & CRM; Contracts & quotations; Client communications | Client contacts, address/notes, status/search, related projects/contracts/invoices, contract reference numbers and communications. Separate modules share client links. |
| DailySocialDataPage.jsx | Daily social data | Assigned account selector, derived profile metadata, per-day platform metrics, total followers and followers gained, filters, reach comparison, ledger, edits, exports and archive. Manual profile re-entry was removed as requested. |
| DesignSystemPage.jsx | Interface guide | Current Poppins typography, company colours, button/status examples and a working shared form modal. No legacy colour palette is imported. |
| EmployeeDashboardPage.jsx | Overview; My daily work updates; Tasks; Projects | Personal scoped tasks/projects, attendance, notifications, daily reports and profile photo. Module navigation and record cards provide updates and attachments. |
| EmployeeDetailPage.jsx | Employees > View profile / Edit; My profile | Employment/contact/leave/salary data according to role, protected photo, social links, editable employee profile social rows and work history. |
| EmployeesPage.jsx | Employees | Department/status/search filters, table/card directory, create/edit/archive/status, login resets, password-confirmed deletion of unused accounts. Historical accounts are archived rather than deleting their operational records. |
| FacebookPageDetailPage.jsx | Facebook Pages > record details; Content calendar; Daily social data | Linked posts, assigned handlers/team, daily analytics, profile links, history and manual Page metrics. Publishing is recorded locally and retains current approval rules. |
| FacebookPagesPage.jsx | Facebook Pages | Page ID/category/URL, followers/likes, client, primary/team handler fields and scoped directory. |
| FinancePage.jsx | Finance overview; Invoices; Expenses; Payroll | Monthly totals, category breakdown, payment ledger, payment methods/references, invoice tax/subtotal, payroll/disbursement, single-record and module PDF/Excel exports; INR currency retained. |
| IdGeneratorPage.jsx | Employees > Add employee / Bulk employee IDs / Edit | Monotonic IDs, individual/bulk creation, separate generated passwords with visibility controls, role/department assignment and reset/session revocation; retired IDs remain unavailable. |
| LoginPage.jsx | Sign in | Email/Employee ID, case-sensitive single-use image CAPTCHA, current branding and password visibility. Email/SMS OTP deliberately skipped by user instruction. |
| MediaDashboardPage.jsx | Overview; Media & reporters; Daily work reports; Daily social data | Personal reports, assigned tasks/projects, story submission and attachments, daily summary/blockers/plan, own linked social account metrics. |
| MediaReporterPage.jsx | Media & reporters | Story headline, beat, format, reporter, client, location, date, views, URL, editorial notes/decisions, attachments, filters and reporter roster. |
| NotificationsPage.jsx | Notifications; Announcements | Individual/all read, category filters, deadline checks and company broadcasts. |
| PerformancePage.jsx | Performance > Monthly scorecard and saved reviews | Monthly work context, review table/comparison chart, quality rating 0-5, saved composite scores and exports. Current manual reviews remain compatible. See scoring notes below. |
| ProfileSecurityPage.jsx | My profile | Profile photo upload/removal, personal details, Super Admin identity edits, button-opened password modal with confirmation and visibility controls. OTP modes skipped by user instruction. |
| ProjectsPage.jsx | Projects | Client/manager/team, planning/active/status, budget, dates, progress, milestones and linked work; confidential budget hidden from Administration. |
| RolesPermissionsPage.jsx | Roles & access; Employees; System activity | Read/write/manage role permissions, account role/status/reset controls, authentication/activity logs. Fixed Super Admin and Administration roles retain their special boundaries. |
| SocialHandlerDashboardPage.jsx | Overview; Social Accounts; Facebook Pages; Content calendar; Daily social data | Own linked FB/Instagram/X accounts and Pages, content records/calendar, task links, daily created/published work reports and account-specific daily performance. |
| SocialMediaPage.jsx | Social Accounts; Content calendar; Daily social data | Platform badges/profile URLs, account status/archive, content/campaign type, scheduling, engagement/click fields, local reporting. Standalone account form has no employee assignment input. Ownership is linked at employee creation/edit. |
| StaffDirectoryPage.jsx | Employees > Directory view | Department/status/search filters, staff cards, role/social links and profile/edit actions reuse the same employee source. |
| SupportTicketsPage.jsx | IT support | Priority including critical, category, attachments, technician assignment, status/resolution, escalation and activity history. |
| SystemOverviewPage.jsx | System overview; System activity | Live API/database status, environment, uptime and audit records. Legacy PostgreSQL/FastAPI branding and fictional phase progress are replaced by real Express/MongoDB state. |
| TasksPage.jsx | Tasks; Work monitoring | Assignment, project, priorities/deadlines, progress/status including rejection, comments, protected attachments and assignment notifications. |
| VideoEditorDashboardPage.jsx | Overview; Video production; Daily work reports | Assigned projects, raw/edited/final files, versions, revision notes, progress and a daily received/edited/delivered report with history. |
| VideoEditorsPage.jsx | Video production; editor roster; Work monitoring | Editor profiles, client assignment, deadlines, workflow/delivery state, file versions, manager revision/approval and daily output summaries. |

## Account ownership and daily entry

Standalone social profiles can be registered without assigning an employee. While creating/editing a Media Person or Social Media Handler, the employee social rows link ownership automatically. An existing unassigned matching profile is reused; another employee's matching profile cannot be claimed. Handlers and Media Persons select only their own active linked accounts/Pages for new metrics. Existing historical snapshots remain available for numeric corrections. Managers retain monitoring access.

Social metrics store posts, total followers, followers gained, likes/comments/shares, reach/impressions and notes per selected account/day. Daily social work summaries separately store created/published counts. Video reports store daily received/edited/delivered counts; edited count also updates the previous videosCompleted field for compatibility. Delivery can include backlog received on an earlier date, so daily delivered count is not artificially limited by daily received count.

## Scoring and data preservation

The legacy page calls a backend scoring endpoint; its backend formula cannot be established from the supplied JSX. The adapted quality review normalizes quality rating to 0-100 and averages available quality, task/project/video/social completion and recorded attendance dimensions using the existing review score system. Absent operational dimensions are omitted instead of assigning invented defaults. Existing additional manual review dimensions stay intact. Work totals are live; the review values are saved for the selected month.

Employee IDs and emails can still be changed by Super Admin, including their own. Deleting an unused employee requires the Super Admin login password and retires its IDs. Accounts with work, social profiles, attendance or leave history must be archived, preserving historical records. Financial records with payment history remain retained.

Existing Media Person roles receive social-account/Page/metric read access and own-metric write access once at backend startup. This does not create or seed users, change passwords, or reset later role edits. Existing permissions and assignment scopes continue to apply.

## Deliberate exclusions and external dependencies

- Email and SMS OTP recovery/change modes are skipped per the user's explicit instruction. Current-password change and Super Admin reset remain available.
- Meta/X automatic publishing, syncing and API-connection claims are not enabled: no provider integration credentials were supplied. Content calendar, Page updates, uploads and analytics are local/manual records; the interface does not falsely claim API connectivity.
- The old design-kit/roadmap is adapted to a current-theme interface guide and real service overview, without legacy framework/database labels or fictional delivery progress.
- Browser camera hardware and visual layout need a real browser check; automated tests use mocks for camera/face detection. VPS camera access still requires HTTPS (localhost works for local development).

## Read inventory

| File | Bytes | SHA-256 prefix |
| --- | ---: | --- |
| AdminDashboardPage.jsx | 17485 | 5e17c1ddd94f6205 |
| AdministrationDashboardPage.jsx | 33656 | 9601506a723f3e8a |
| AttendanceLeavePage.jsx | 26178 | 42beb10dafa183bb |
| ClientsPage.jsx | 19238 | 78789634b08b5bd4 |
| DailySocialDataPage.jsx | 29017 | 42a7bdab4e7d266b |
| DesignSystemPage.jsx | 5911 | 74d72168b6655e61 |
| EmployeeDashboardPage.jsx | 14582 | 52b046a7d91ec1a7 |
| EmployeeDetailPage.jsx | 17742 | b2caba832f4312af |
| EmployeesPage.jsx | 12716 | d3ee833900ef216a |
| FacebookPageDetailPage.jsx | 12906 | cf4716a259d8de85 |
| FacebookPagesPage.jsx | 8983 | 6cf5df527965fa94 |
| FinancePage.jsx | 28692 | 4ca7b1ead79bb624 |
| IdGeneratorPage.jsx | 25891 | 8f081be581592dc4 |
| LoginPage.jsx | 13938 | a757ab9a2c858d23 |
| MediaDashboardPage.jsx | 15059 | 73815a88551714c3 |
| MediaReporterPage.jsx | 28431 | 309d717a2000bf1f |
| NotificationsPage.jsx | 6592 | 9976b144e5d902b0 |
| PerformancePage.jsx | 9207 | 415dac9643bf843c |
| ProfileSecurityPage.jsx | 18269 | 04aefc9bada32a74 |
| ProjectsPage.jsx | 18048 | 110d2e3c57a3fb03 |
| RolesPermissionsPage.jsx | 11370 | 7af36005b32bd49f |
| SocialHandlerDashboardPage.jsx | 16378 | f0935ecd03bd3f9e |
| SocialMediaPage.jsx | 24639 | e08118ad3fa117bf |
| StaffDirectoryPage.jsx | 18215 | c47413d637bc0279 |
| SupportTicketsPage.jsx | 16992 | 1dd64bcc04fdced8 |
| SystemOverviewPage.jsx | 6725 | d282d33ea92e698c |
| TasksPage.jsx | 18473 | 3df83025328739ec |
| VideoEditorDashboardPage.jsx | 13589 | 849b5c8fedfde32e |
| VideoEditorsPage.jsx | 18857 | 592d373648da82c1 |

## Deploy 4 comparison and updates

All 29 supplied deploy 4 pages were read and parsed. 8 pages differ from deploy 3: `DailySocialDataPage.jsx`, `FacebookPageDetailPage.jsx`, `FacebookPagesPage.jsx`, `MediaDashboardPage.jsx`, `MediaReporterPage.jsx`, `SystemOverviewPage.jsx`, `VideoEditorDashboardPage.jsx`, `VideoEditorsPage.jsx`. The remaining page implementations match the previously reviewed source. Email/SMS OTP remains skipped per the earlier instruction.

- Video editor Overview now includes a project queue, manual own-project creation, update controls, protected file/revision actions and a separate project-wise daily log ledger. Project fields include type, target platform, duration, assigned date, raw/edited links, revision count, manager quality rating, review comments and editor notes. Editors cannot assign other people or self-approve official delivery.
- Daily editor logs support one or multiple rows, assigned/edited/delivered counts, hours, revisions, client, duration, work summary, issues, links and optional existing project. Linked projects must belong to the selected editor. Logs inherit video-production role access and appear within the video workspace, without a duplicate navigation module. Numeric work-report summaries remain separate from project-wise logs so totals do not silently double-count.
- Social/Page daily data supports atomic batches of up to 50 assigned sources. Profile identity is derived from linked accounts/Pages. The newer reference offers free-form profile entry, but this MIS retains the user-requested assigned-account selector and employee-onboarding ownership flow. A failed row prevents the entire batch from being saved; ID sequences can contain gaps after validation failures.
- X views, quotes and reposts are stored separately from reach, impressions and shares. The daily ledger, platform cards and chart expose the extended metrics without removing historical fields.
- Facebook Pages include handle, brand/client, location, website, contact email/phone, language, engagement percentage, manually recorded verified flag and bio. Daily Page entry can be opened from the Page detail or filled for multiple assigned Pages. Verified is a manual record, not an API assertion.
- Media stories include topic/headline, total videos delivered, location and optional Facebook/Instagram/X coverage: handle, post URL, likes/comments, shares/reposts, reach/views, X quotes and notes. Coverage is validated, shown in detail cards, summarized with the same role scope and available in exports/platform filters.

### Shared configuration consolidation

`shared/workflows.js` was merged into `shared/modules.js`; its consumers were updated and the redundant file removed. `modules.js` is the shared definition of form fields, workflow counters, roles and module metadata used by React and Express. `shared/password.js` remains the single shared password-policy module, imported by both frontend fields and backend validation/seeding. Keeping security policy separate avoids coupling it to the much larger module catalogue and does not create any extra runtime process.

### Deploy 4 read inventory

| Page | Bytes | SHA-256 prefix | Changed since deploy 3 |
| --- | ---: | --- | --- |
| AdminDashboardPage.jsx | 17485 | 5e17c1ddd94f6205 | No |
| AdministrationDashboardPage.jsx | 33656 | 9601506a723f3e8a | No |
| AttendanceLeavePage.jsx | 26178 | 42beb10dafa183bb | No |
| ClientsPage.jsx | 19238 | 78789634b08b5bd4 | No |
| DailySocialDataPage.jsx | 46214 | 71255f6c23469f0a | Yes |
| DesignSystemPage.jsx | 5911 | 74d72168b6655e61 | No |
| EmployeeDashboardPage.jsx | 14582 | 52b046a7d91ec1a7 | No |
| EmployeeDetailPage.jsx | 17742 | b2caba832f4312af | No |
| EmployeesPage.jsx | 12716 | d3ee833900ef216a | No |
| FacebookPageDetailPage.jsx | 23335 | e9be310b7739ffb0 | Yes |
| FacebookPagesPage.jsx | 25381 | 174e6fbba735d452 | Yes |
| FinancePage.jsx | 28692 | 4ca7b1ead79bb624 | No |
| IdGeneratorPage.jsx | 25891 | 8f081be581592dc4 | No |
| LoginPage.jsx | 13938 | a757ab9a2c858d23 | No |
| MediaDashboardPage.jsx | 24825 | 78ecfb886d5dab79 | Yes |
| MediaReporterPage.jsx | 48547 | fd2b00af34d08e84 | Yes |
| NotificationsPage.jsx | 6592 | 9976b144e5d902b0 | No |
| PerformancePage.jsx | 9207 | 415dac9643bf843c | No |
| ProfileSecurityPage.jsx | 18269 | 04aefc9bada32a74 | No |
| ProjectsPage.jsx | 18048 | 110d2e3c57a3fb03 | No |
| RolesPermissionsPage.jsx | 11370 | 7af36005b32bd49f | No |
| SocialHandlerDashboardPage.jsx | 16378 | f0935ecd03bd3f9e | No |
| SocialMediaPage.jsx | 24639 | e08118ad3fa117bf | No |
| StaffDirectoryPage.jsx | 18215 | c47413d637bc0279 | No |
| SupportTicketsPage.jsx | 16992 | 1dd64bcc04fdced8 | No |
| SystemOverviewPage.jsx | 6723 | 42a3039cc960bb57 | Yes |
| TasksPage.jsx | 18473 | 3df83025328739ec | No |
| VideoEditorDashboardPage.jsx | 25490 | 777266422662ee5d | Yes |
| VideoEditorsPage.jsx | 48498 | e75f017985b4ba1d | Yes |


2026-12-17 requested changes supersede the old selfie-storage and impressions behavior above: attendance now uses fresh GPS with Haversine checks and profile-managed office/radius/Anywhere settings; selfies are transient browser previews, and attendance photo view/download routes are removed. Legacy file cleanup remains solely for old record deletion. Social account creation is unlimited for each Media Person/Social Media Handler and is available to self and Super Admin. Impressions are excluded throughout social entry and display; X uses Quotes and Reposts in both single and bulk daily forms.
