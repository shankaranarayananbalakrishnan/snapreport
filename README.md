# SnapReport

SnapReport is a frontend-only Angular prototype of in-product issue reporting with self-service support, plus an external ticket portal for clients and Exterro staff. It has two parts.

1. **In-product reporting** ("Northwind Operations Cloud" sample dashboard). A user consents to diagnostics, reviews a redacted share preview, describes a problem and gets knowledge-base suggestions. The user then either resolves the issue without a ticket or raises a support ticket with diagnostics attached.
2. **Exterro Ticket Portal** at `/portal`. Clients and Exterro staff sign in as a mock user, see role-scoped tickets, move a ticket through a defined lifecycle, and turn resolved tickets into knowledge-base articles that need two approvals before they become searchable.

## Run it (from the `snapreport` subfolder)

The Angular app lives in the `snapreport` subfolder of the repository, not in the repository root. Run every command below from inside it.

```bash
cd snapreport
npm install
npx ng serve --open
```

`--open` opens http://localhost:4200 in your browser. Requires Node.js (a version supported by Angular 21) and npm. `npm start` is an alias for `ng serve`.

| Command | Purpose |
|---|---|
| `npm install` | Install dependencies |
| `npx ng serve --open` | Start the dev server on port 4200 and open the browser |
| `npx ng build` | Production build into `dist/` |
| `npx ng test --watch=false` | Run all unit, property and integration tests once (Vitest, fast-check) |

## Honesty notes

This is a demo. Please read before presenting it as anything else.

- **No backend.** There is no server, database, HTTP call (`HttpClient` is not used) or CDN. Everything runs in the browser.
- **Simulated sign-in is not security.** The portal's "Mock sign-in" has no password. Role checks, organisation scoping and hiding of internal fields are enforced only by route guards and Angular services in the browser. Anyone can open the dev tools, edit `localStorage` or switch role. Treat it as a simulation of role-based visibility, not a security boundary.
- **Simulated AI.** "AI-assisted search" is weighted keyword matching against hard-coded knowledge-base articles, wrapped in a timed processing animation. The KB drafting "agent" is a deterministic template (`mock-kb-agent.ts`) behind a 1.2 second delay, not a language model.
- **Simulated capture.** The live screenshot and the HAR from the in-page network recorder are real. If a capture fails or is cancelled, nothing is attached and the UI shows "Screenshot not captured" with retry and upload options. Seed tickets use a static sample SVG (`src/assets/sample-screenshot.svg`) and made-up HAR metadata.
- **Simulated notifications.** Nothing is ever sent. The UI shows "Support team notified" and the portal Notifications page lists in-app records only.
- **Demo metrics.** "Time saved" and "Tickets avoided" are fictional figures labelled "Demo metric".
- **Storage.** State is saved in `localStorage` under the keys `snapreport.tickets`, `snapreport.stats`, `snapreport.session`, `snapreport.notifications`, `snapreport.kb` and `snapreport.kb.cases`. The in-progress draft lives in memory only. If storage is unavailable the app keeps working in memory.

## The Exterro Ticket Portal (`/portal`)

The portal has its own teal-accented shell ("Exterro Support Portal"), separate from the product dashboard and the SnapReport shell. Open it from My Reports ("Open in ticket portal" or "View in portal" on a ticket), or by going to http://localhost:4200/portal.

### Mock sign-in and seeded users

`/portal/login` is an email and password form for the four Exterro staff users. Demo credentials are in [PORTAL_CREDENTIALS.md](PORTAL_CREDENTIALS.md). "Remember me" stores the session in `snapreport.session` (localStorage); otherwise it lasts until reload. To change user, use "Sign out" and sign in again.

| User | Role | Organisation |
|---|---|---|
| Alex Morgan | Client | Acme Corp |
| Bianca Rossi | Client | Brightline Ltd |
| Sam Carter | Support | Exterro |
| Dev Patel | Developer | Exterro |
| Priya Nair | Support Lead | Exterro |
| Sathiaseelan Kuppusamy | Engineering Lead | Exterro |

Alex and Bianca are client users. The other four are the "Exterro roles". Priya Nair and Sathiaseelan Kuppusamy are also the two KB approvers.

Seed tickets: `SR-2026-001` (Acme, Open, unassigned), `SR-2026-002` (Brightline, In Progress, assigned to Dev Patel) and `SR-2026-003` (Acme, Resolved).

### Routes and role access

| Route | Who can open it |
|---|---|
| `/portal` | Redirects to `/portal/tickets` |
| `/portal/login` | Signed-out users (signed-in users are redirected away) |
| `/portal/tickets`, `/portal/tickets/:id` | Any signed-in user |
| `/portal/notifications` | Support and Support Lead only |
| `/portal/kb` | Redirects to `/portal/kb/approvals` |
| `/portal/kb/approvals`, `/portal/kb/drafts/:id`, `/portal/kb/articles` | Support, Developer, Support Lead, Engineering Lead (not clients) |

A portal route without a session redirects to `/portal/login` and returns you to the requested page after sign-in. A signed-in user who opens a route their role may not use is sent to `/portal/tickets` with the toast "That area isn't available for your role." The header only shows the Notifications link (with unread badge) and the Knowledge Base link to roles that may use them.

### Role-based visibility

| | Client | Support | Developer | Support Lead | Engineering Lead |
|---|---|---|---|---|---|
| Tickets visible | Own organisation only | All | All | All | All |
| Ticket table columns | ID, Title, Status, Assignee | adds Client and Priority | same as Support | same | same |
| Ticket table filters | Status | Client, Status, Assignee, Priority | same | same | same |
| Priority, internal notes, KB case link | Hidden | Visible | Visible | Visible | Visible |
| Change priority | No | Yes | No | Yes | Yes |
| Add internal note | No | Yes | Yes | Yes | Yes |
| Assign a developer | No | Yes | No | Yes | No |
| Post a fix | No | No | Only if assigned | No | Yes |
| Confirm fix or "Fix did not work" | Own organisation, when Waiting for Customer | No | No | No | No |
| Notifications page and badge | No | Yes | No | Yes | No |
| Knowledge Base area | No | Yes | Yes | Yes | Yes |
| Approve or reject KB drafts | No | No | No | Yes | Yes |
| Start a KB draft manually (Resolved ticket without a case) | No | Yes | No | Yes | No |

A client who opens a ticket from another organisation, or an unknown ID, sees "We couldn't find that ticket." exactly as for a missing ticket. Client views are built without priority, internal notes, organisation ID, KB case ID or reopen count, and contain no internal-note text.

An Open ticket with no assignee shows the status "New" and the assignee "Unassigned".

Teams: Support L1, Legal Hold Team, Platform Engineering, Data & Infrastructure, Security & Access, Integrations, QA and Deployment. Staff have `teamIds`; extra seeded members (for example Nina Gomez in QA and Omar Haddad in Deployment) are assignable but have no portal login. Client views show "Assigned to: <team>" (or "Support team (triage)" before triage) and never the developer's name. A manual ETA keeps `etaSource: 'manual'` and is not overwritten by a priority change unless the user confirms.

### Ticket lifecycle

```
Open (shown as "New") -> In Progress -> Waiting for Customer -> Resolved
                              ^                  |
                              +------------------+  ("Fix did not work")
```

1. **Assign.** Support or Support Lead picks a developer under "Assign developer" and clicks **Assign**. An Open ticket becomes In Progress.
2. **Post fix.** The assigned developer, or an Engineering Lead, clicks **Post fix**, enters the fix text (required) and confirms with **Post fix**. The fix is visible to the client and the ticket becomes Waiting for Customer.
3. **Client decision.** A client of the ticket's organisation clicks **Confirm fix** (ticket becomes Resolved) or **Fix did not work** with a required reason (the reopen count goes up and the ticket returns to In Progress).
4. **Auto-close.** A ticket that has been Waiting for Customer for 7 days on the mock clock becomes Resolved automatically.

Only those four transitions are allowed. Each status change adds one entry to the "Status timeline". Actions from the wrong role, on the wrong status, or outside the user's scope are rejected and change nothing. Resolving a ticket, by confirmation or auto-close, starts KB curation.

### Support-only notifications

Creating a ticket creates one notification, "New ticket {ID} from {Organisation}", addressed to the Support and Support Lead roles only. Developers, Engineering Leads and clients get no Notifications link, no badge and an empty list. Visiting `/portal/notifications` as one of them redirects to `/portal/tickets`. **Mark as read** reduces that user's badge by one. Notifications are stored in `snapreport.notifications` and are simulated.

### KB curation and dual approval

1. **Draft.** When a ticket becomes Resolved and has no KB case, a case (`KBC-�`) and a draft article are created. After a short delay (1.2 seconds, scaled by Fast mode) the mock agent writes revision 1 from the ticket text and fix. If the ticket has no error signature or workaround source, the draft says "No error signature captured" and "Add workaround from the fix post". Support roles can also click **Draft KB entry** on a Resolved ticket that has no case.
2. **Pre-check.** Before review, the draft is redacted (emails, tokens, IPv4 addresses) and compared with existing non-retired articles. Articles at or above 0.60 similarity are flagged "Duplicate", and at or above 0.35 "Similar". Flags are informative and do not block approval.
3. **Dual approval.** The case is Pending approval until both the Support Lead (Priya Nair) and the Engineering Lead (Sathiaseelan Kuppusamy) have approved the current revision. Each lead can decide once per revision.
4. **Reject.** **Reject** opens a dialog that requires a reason ("A reason is required to reject."). The article returns to draft, and a new revision is written with the reason and **no carried-over approvals**, so both leads must approve again.
5. **Publish.** With both approvals the article becomes Approved with a version tag (`v1.0`), both approvers, a published date and the source ticket.
6. **Searchable only when approved.** The in-product search uses approved articles only. Drafts, pending and retired articles never appear in suggestions.

Screens: `/portal/kb/approvals` (tabs "Pending my approval", "In progress", "Rejected and redrafting", "Published"), `/portal/kb/drafts/:id` (draft content, Pre-check, Revision history, Approve and Reject) and `/portal/kb/articles` ("Knowledge articles" with status, version, approvers and published date, and "Searchable by Support Agent" on approved items).

### Consent share preview and redaction

In the in-product flow, after you tick Screenshot and/or HAR Logs, a **What will be shared** toggle appears in the diagnostics card. Opening it shows the redacted preview. Only items for the kinds you consented to appear. Sensitive values are masked before display and the raw value is never rendered or stored:

- email addresses keep only the first character (`a***@***`)
- bearer tokens, JWTs and API keys become `[REDACTED_TOKEN]`
- IPv4 addresses become `[REDACTED_IP]`

Each item shows a "Redacted N" chip and the preview shows "Total redactions: N". Nothing is captured until you click **Share and continue**, and the attachment metadata reuses the redacted values.

## Demo script

Tip: open the app with `?reset=1` between runs.

### Chat-first panel (report vs status)

**Report a problem** (flag icon in the top bar, next to Home) opens the New report tab straight into report mode. The bot posts one message, "Hi, what problem are you running into? Describe it in your own words.", and the message composer is focused. There is no diagnostics card and there are no quick-reply chips at the start.

- **Report**: send your description first. The bot replies "Thanks. Attaching diagnostics helps the support team fix this faster." and shows the diagnostics card: Screenshot, HAR Logs and Screen recording (video) toggles, **Upload image** (PNG or JPG, up to 5 MB), a collapsed **What will be shared** preview, **Share and continue** and **Skip**. Live capture starts from the **Share and continue** click, so the browser's screen-share prompt appears right away. The card then collapses into a compact "Attached diagnostics" summary (or "No diagnostics attached" after **Skip**), and the flow continues with the optional error question, then the KB solution card or the drafted ticket. The draft and its risk analysis include the captured attachments and HAR signals. Asking about a ticket here shows a hint with an **Open My reports** button. **Report another issue** starts again at the describe prompt.
- **Status**: lives in the **My reports** tab. The "Ask the assistant" composer (and the button on each report) answers status, ETA and comment questions inline above the composer, with status, comments and timeline cards. **Confirm fix** / **Still broken** work there.
- **My reports** is a sidebar tab in the panel (organisation scoped).
- Each ticket gets an AI priority (P1 to P4), a team, and an SLA-based ETA.

### Scenario 1: self-resolution (no ticket)

1. On the dashboard, click the **Report a problem** flag icon in the top bar. The panel opens in report mode.
2. Send `I am unable to log in.`.
3. In the diagnostics card that follows, turn on **Screenshot** and **HAR Logs** (open **What will be shared** to see the masked values) and click **Share and continue**, or click **Skip**. Then click the **No error message** chip.
4. A KB-001 solution card appears. Click **This fixed it**.
5. The bot confirms "No ticket was created". My reports still has only the seed tickets.

### Scenario 2: no match, raise a ticket

1. Open the app with `?reset=1` to reset data, then click the **Report a problem** icon.
2. Send `Our integration returns an unexpected error code E-5521 when syncing invoices`.
3. Tick **HAR Logs** and click **Share and continue** (or **Skip**). Answer any chips. No article matches, so the bot drafts a ticket card with AI priority, team and ETA.
4. Click **Submit ticket**. The chat shows `SR-2026-004`, and it is first in **My reports**.

The ticket belongs to Acme Corp and is submitted by the signed-in client, or by Alex Morgan if nobody is signed in. The portal is for Exterro staff only: client sessions are redirected to `/portal/login?notice=staff-only`.
### Scenario 3: the support loop, from ticket to published KB article

Continue from Scenario 2 with ticket `SR-2026-004` created and no one signed in to the portal.

1. **Client view.** In My Reports, click **Open in ticket portal** (this signs you in as Alex Morgan, Client). `SR-2026-004` is listed with status "New" and assignee "Unassigned". There are no Client or Priority columns and no Notifications or Knowledge Base links.
2. **Other client cannot see it.** In the header, open **Switch role** and choose Bianca Rossi (Client). `SR-2026-004` is not listed. Opening `/portal/tickets/SR-2026-004` shows "We couldn't find that ticket."
3. **Developer is not notified.** Switch to Dev Patel (Developer). There is no Notifications link. The Knowledge Base link is present, and the ticket table now has Client and Priority columns.
4. **Support is notified.** Switch to Sam Carter (Support). The Notifications link shows a badge of 1. Open **Notifications**: "New ticket SR-2026-004 from Acme Corp". Click the title to open the ticket, then optionally click **Mark as read** on the Notifications page.
5. **Assign.** On the ticket, under "Assign team" choose Platform Engineering, then pick Dev Patel in the Assignee select (it lists only that team's members) and click **Assign**. The status becomes In Progress and the Assignee shows "Platform Engineering · Dev Patel". Clients see only "Assigned to: Platform Engineering", never the developer. Staff can also set the ETA on the ticket (date and time, or +4h, +1 day, +3 days, with an optional reason). Clients then see "(updated by support)" next to it.
6. **Post the fix.** Switch to Dev Patel, open the ticket and click **Post fix**. In the "Post a fix" dialog enter the fix text, for example "Rotate the API token" and click **Post fix**. The status becomes Waiting for Customer.
7. **Client confirms.** Switch to Alex Morgan (Client) and open the ticket. Click **Confirm fix**. The status becomes Resolved. (Alternatively, **Fix did not work** with a reason sends the ticket back to In Progress. Or leave the ticket Waiting for Customer; it auto-closes after 7 days.)
8. **Agent drafts the KB entry.** After about a second, Switch to Priya Nair (Support Lead), open **Knowledge Base**, then the tab **Pending my approval**. The new case for `SR-2026-004` appears. Open it to see the draft, the Pre-check summary and the Revision history.
9. **First approval.** Click **Approve** (also available inline in the queue row, or on the resolved ticket's Knowledge base panel; both leads get a 'KB draft ready for approval' notification). The Support Lead shows Approved and the case stays Pending approval. The in-product search still returns no match for the E-5521 text.
10. **Optional rejection.** Switch to Sathiaseelan Kuppusamy (Engineering Lead), open the same case and click **Reject**. Click **Reject** in the dialog with no reason to see "A reason is required to reject.", then enter a reason and click **Reject** again. Revision 2 appears, and Priya's earlier approval no longer counts.
11. **Second approval.** As Sathiaseelan Kuppusamy, click **Approve** on the current revision. If you rejected in step 10, switch to Priya Nair and click **Approve** on revision 2 as well. When both leads have approved the same revision, the case moves to the "Published" tab.
12. **Published article.** Open **Knowledge Base** then **Articles** ("Knowledge articles"). The new article shows status Approved, version `v1.0`, approvers Priya Nair (Support Lead) and Sathiaseelan Kuppusamy (Engineering Lead), and "Searchable by Support Agent".
13. **It is now searchable.** Click **Back to product**, run Scenario 2 again with the same description, and click **Find Solutions**. The new article is returned as a match instead of the no-match state.
14. **Reset.** Open any URL with `?reset=1`. The same description returns no match again.

## Resetting the data (presenters)

The reset is hidden from the UI. Visiting any URL with `?reset=1` removes the parameter, shows a "Data reset" toast and restores the three seed tickets and the seed knowledge base, zeroes the stats, empties the draft, clears every KB case and notification, removes the portal session, resets the mock clock and clears the `snapreport.*` `localStorage` keys. Running it twice gives the same state.

## Flow diagrams to screens and routes

The prototype implements three supplied flow diagrams.

| Flow diagram | What it covers | Screens and routes |
|---|---|---|
| 1. Ticket portal and roles | Client and Exterro users sign in, clients see only their own organisation, Exterro staff see everything plus triage fields | `/portal/login`, `/portal/tickets` (role-based table and filters), `/portal/tickets/:id` (client view or staff view with priority and internal notes), the "Switch role" select in the portal header |
| 2. Ticket lifecycle | A SnapReport ticket moves from New through assignment, developer fix and client confirmation or auto-close, and notifies support only | In-product creation at `/snapreport/ticket/new` and `/snapreport/ticket/confirmation/:id`, then `/portal/tickets/:id` (Assign, Post fix, Confirm fix, Fix did not work, Status timeline), `/portal/notifications` |
| 3. KB curation | A resolved ticket triggers a mock agent draft, a pre-check (redaction and duplicates), dual approval by the leads, then publication so the article becomes searchable | `/portal/kb/approvals`, `/portal/kb/drafts/:id`, `/portal/kb/articles`, then `/snapreport/suggestions` where approved articles are matched |

The consent share preview ("Review what will be shared") is part of the in-product entry point to flow 2, shown on the dashboard's **Report a problem** panel.

## Project structure

```
snapreport/                               (run all commands here)
+-- src/
�   +-- assets/sample-screenshot.svg      Hand-authored sample dashboard image
�   +-- styles.scss                       Design tokens, resets, utilities
�   +-- app/
�       +-- app.ts, app.routes.ts, app.config.ts
�       +-- models/                       Knowledge, report, ticket, auth, portal and KB curation types
�       +-- data/                         Knowledge base, seed tickets, seed users, diagnostics factories
�       +-- services/
�       �   +-- mock-knowledge.service.ts     Keyword search over approved articles
�       �   +-- knowledge-repository.service.ts Article store with status and provenance
�       �   +-- mock-report.service.ts        Capture, tickets, self-resolution, status, reset
�       �   +-- auth-session.service.ts       Mock sign-in, role switch, session
�       �   +-- ticket-portal.service.ts      Role-scoped ticket views, priority and notes
�       �   +-- ticket-lifecycle.service.ts   Assign, post fix, confirm, reject, auto-close, mock clock
�       �   +-- notification.service.ts       Support-only notifications
�       �   +-- kb-curation.service.ts        KB cases, revisions, dual approval, publish
�       �   +-- mock-kb-agent.ts              Template draft and pre-check
�       �   +-- redaction.service.ts          Email, token and IPv4 masking
�       �   +-- context-capture.service.ts    Share preview builder
�       �   +-- report-draft.store.ts         In-memory draft (signals)
�       �   +-- demo-settings.service.ts      Fast mode
�       �   +-- toast.service.ts
�       �   +-- persistence.ts                Safe localStorage helpers and keys
�       +-- guards/                       portal.guards.ts (SnapReport flow), auth.guard.ts, role.guard.ts
�       +-- shared/                       Icon, status chip, attachment card, empty state, toast host
�       +-- components/
�       �   +-- product-dashboard/        Sample SaaS dashboard
�       �   +-- consent-modal/            Consent, share preview and simulated capture
�       �   +-- share-preview/            Masked "what will be shared" list
�       �   +-- portal-layout/            SnapReport header, nav, stepper
�       �   +-- reporting-portal/         Describe the issue
�       �   +-- knowledge-suggestions/    Simulated AI search and results
�       �   +-- solution-feedback/        "Did this resolve your issue?"
�       �   +-- ticket-creation/          Ticket form and confirmation
�       �   +-- my-reports/               Ticket list
�       �   +-- ticket-details/           Ticket view
�       +-- portal/                       Exterro Ticket Portal
�           +-- portal-shell/             Header, role switcher, notification badge
�           +-- portal-login/             Mock sign-in cards
�           +-- ticket-table/             Role-based table and filters
�           +-- portal-ticket-detail/     Ticket view and lifecycle actions
�           +-- notifications/            Support notifications
�           +-- kb-approvals-queue/       KB tabs
�           +-- kb-draft-review/          Draft, pre-check, approve, reject
�           +-- kb-articles/              Article list
```

### All routes

SnapReport flow: `/dashboard`, `/snapreport/report`, `/snapreport/suggestions`, `/snapreport/feedback`, `/snapreport/ticket/new`, `/snapreport/ticket/confirmation/:id`, `/snapreport/reports`, `/snapreport/reports/:id`. Guards redirect deep links that lack the needed draft state.

Ticket portal: `/portal` (to `/portal/tickets`), `/portal/login`, `/portal/tickets`, `/portal/tickets/:id`, `/portal/notifications`, `/portal/kb` (to `/portal/kb/approvals`), `/portal/kb/approvals`, `/portal/kb/drafts/:id`, `/portal/kb/articles`.

`/` and unknown paths redirect to `/dashboard`.

## Tests

```bash
cd snapreport
npx ng test --watch=false
```

Tests use Vitest with jsdom, plus fast-check for property tests (for example search determinism, consent gate, ticket ID uniqueness, reset idempotence, redaction and role scoping). Router-level integration tests cover Scenario 1 and 2 (`src/app/scenarios.integration.spec.ts`), the full Scenario 3 support loop (`src/app/scenario3.integration.spec.ts`) and client isolation (`src/app/client-isolation.integration.spec.ts`).


## Host product UI and live screenshot capture

- **Host product.** The in-product host mimics the Exterro E-Discovery app (dark icon rail, dark top bar, Legal Holds table, purple accent). The signed-in demo user is "Exterro User" (avatar "EU").
- **Report a problem** is a flag icon button in the dark top bar, between Home and Help (`aria-label="Report a problem"`, highlighted while the panel is open). It opens the overlay panel and returns focus to that icon when the panel closes. The avatar menu no longer contains it.
- **Overlay panel.** The panel can be minimised to a pill, closed with Escape (with a close confirmation when a draft exists), and has a My reports tab. `/snapreport` redirects to the dashboard.
- **Live screenshot.** When you consent to Screenshot, the app calls `navigator.mediaDevices.getDisplayMedia` (Chrome/Edge), draws one frame to a canvas and stops the tracks. It is labelled "Live screenshot (captured with your permission)". If the API is unavailable, you cancel or it fails, no screenshot is attached and a "Screenshot not captured" note offers retry or upload.
- **Storage.** Live screenshot data URLs are stripped before tickets are saved to localStorage; My Reports shows the sample when the image is missing.

## Screen recording and network log

- **Screen recording**: an optional consent item records the screen (up to 60 s) with getDisplayMedia and MediaRecorder (Chrome/Edge). The video lives in memory as an object URL for the session only; tickets keep metadata. Without support or permission, no video is attached.
- **Network log (HAR)**: NetworkRecorderService starts at bootstrap and buffers the last 200 requests (10 minutes) from etch, XHR and Performance entries. Consent builds a HAR 1.2 file with Authorization/Cookie headers, tokens, emails and IPs masked, with a Download .har action. No HAR is attached when nothing was recorded.
- Demo menu: **Simulate failing API call** makes a real request that returns 404 so it shows in the HAR.


## Demo script: issue simulator

On the E-Discovery product page (not `/portal`), the small **Demo** button at the bottom-left opens "Simulate an issue".

1. Choose **API failure (500)**: the Legal Holds page shows "Legal hold sync failed (HTTP 500). Error E-5521." and the HAR records a 500.
2. Choose **Simple error message**: a red alert shows error E-4102.
3. Click the **Report a problem** icon in the top bar, describe the issue, and let SnapReport attach the HAR and screenshot.
4. Use **Clear simulated issues** to restore the normal state.

Other items: network timeout (failed request in the HAR), slow response (6 s loading state), session expired, and JavaScript error (with a correlation ID).

## Attachment downloads

Screenshots, uploaded images, screen recordings and HAR files are saved in IndexedDB (database `snapreport`, store `attachments`) when a ticket is created, so they can be viewed and downloaded from My reports and from the Ticket Portal (other tab). Tickets in localStorage keep metadata and a `stored` flag. Reset clears the store. Seed tickets download a generated sample file.

## Comments on reported issues

Clients can add public comments (with an optional PNG/JPG up to 5 MB) from My reports > ticket details or by chat ("add a comment to SR-2026-004: ..."). Comments are blocked on Resolved tickets and notify Support. Staff reply publicly from the Ticket Portal (staff-reply); internal notes never reach the product.

## Cross-tab sync

The product and the portal can run in separate tabs. Tickets, notifications and KB data reload from localStorage on storage events, so comments, replies and status changes appear live in both. Portal sign-in lands on /portal/tickets unless 
eturnUrl is a portal deep link. In chat, a comments icon (with count) opens the timeline and a + in its header opens the composer. The portal ticket page shows the conversation as a timeline with a Client badge, with internal notes kept separate.

## Single-file build and hosting

The app uses hash routing (for example `#/portal/tickets`), so it needs no server-side fallback.

- Run `npm run build:single`. It runs a production build with `--base-href ./` and then `scripts/build-single.mjs`, which inlines the script, CSS, favicon and sample screenshot into `dist/SnapReport.html`.
- Open `dist/SnapReport.html` directly from disk. "Go to Customer Portal" opens `SnapReport.html#/portal/login` in a new tab, and data syncs between tabs through localStorage.
- Presenter reset: `SnapReport.html?reset=1` or `SnapReport.html#/dashboard?reset=1`.
- GitHub Pages: deploy `dist/snapreport/browser` (built with the relative base href), or upload `dist/SnapReport.html` renamed to `index.html`.

Known `file://` limitations:
- Simulated network calls can fail with network errors. They still count as failures in the HAR.
- Some browsers restrict IndexedDB or localStorage on `file://` origins, and storage is not shared with the `ng serve` origin. The app falls back to in-memory behavior where storage is unavailable.
- Middle-click or "open in new tab" on in-app router links may open the folder instead of the page, because of the relative base href. Use the in-page click.

## Deploy to GitHub Pages

1. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Push to `main` (or run the "Deploy to GitHub Pages" workflow manually). The workflow in `.github/workflows/deploy-pages.yml` builds with `--base-href ./` and publishes `dist/snapreport/browser`.
3. Open https://shankaranarayananbalakrishnan.github.io/snapreport/ (add `?reset=1` to reset demo data).

Notes:
- GitHub Pages serves over HTTPS, so browser screen capture (`getDisplayMedia`) works.
- Data is stored per browser (localStorage and IndexedDB). Nothing is shared between users or devices.
- There is no backend. The simulated API failure in the issue simulator is a real request that fails by design.

## Resolution report

Staff resolve a ticket from the portal with the **Resolve ticket** dialog: root cause (RCA), category, fix description, files changed, fix version, optional PR link and preventive actions. With *Notify client and request confirmation* on, the ticket moves to Waiting for Customer and a public fix comment is posted. Otherwise it is Resolved and KB curation starts. Clients see only the fix description, fix version and resolved date. The RCA, files, PR link and preventive actions stay Exterro-only, and files changed never enter KB articles.


## Portal dashboard (`/portal/dashboard`)

Exterro staff see a support analytics dashboard with:

- KPI cards (total, open, in progress, pending, resolved, closed, avg response, avg resolution).
- Ticket analytics: status donut, created vs resolved trend, tickets by priority and category, first response and resolution time by priority.

The page has header filters (date range, client, Refresh) and nothing else. Agent performance, client-wise analytics, additional metrics and the recent tickets table are not part of the dashboard. KPI cards for ticket counts open the ticket list with the matching status filter.

All data is generated dummy data. The date range (7, 30, 90 days, this year or custom) and client filters recompute the KPI cards and charts; Refresh regenerates the view.
