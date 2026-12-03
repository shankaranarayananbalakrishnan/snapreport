# SnapReport

Reader-facing overview for non-developers: [docs/SnapReport-Explainer.md](docs/SnapReport-Explainer.md).

## 1. Overview

SnapReport is an in-product issue reporting assistant plus an internal ticket portal, built as a **frontend-only Angular 21 prototype**.

- **Product (host app).** A mock of the Exterro E-Discovery product. A user opens the SnapReport panel from the header, describes a problem in a chat, gets a knowledge-base answer when one exists, and otherwise raises a ticket with diagnostics and an AI risk analysis.
- **Ticket Portal** (`/portal`). Exterro staff sign in, triage and resolve tickets, and turn resolved tickets into knowledge-base articles that need two approvals before they become searchable.

> **Developer note.** There is no backend. The "AI" assistant (rule and keyword based), the risk analysis, the knowledge base, the KB drafting agent, notifications, sign-in and the dashboard analytics data are all simulated in the browser. Tickets and settings live in `localStorage`, attachments in IndexedDB. Role checks are route guards only and are not a security boundary. Screenshot, screen recording and the HAR network log are real captures from the browser.

## 2. Run locally

The Angular app is in the `snapreport` subfolder. Requires Node.js (a version supported by Angular 21) and npm.

```bash
cd snapreport
npm install
npx ng serve --open      # http://localhost:4200
```

| Command | Purpose |
|---|---|
| `npx ng test --watch=false` | Run all unit, property and integration tests once (Vitest, fast-check) |
| `npx ng build` | Production build into `dist/` |
| `npm run build:single` | Production build with `--base-href ./`, then inline everything into `dist/SnapReport.html` |

The app uses hash routing (for example `#/portal/tickets`), so it needs no server-side fallback.

**GitHub Pages:** https://shankaranarayananbalakrishnan.github.io/snapreport/ (add `?reset=1` to reset demo data).

Deploy steps:
1. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Push to `main` (or run the "Deploy to GitHub Pages" workflow manually). `.github/workflows/deploy-pages.yml` runs `npm ci`, builds with `--base-href ./` and publishes `dist/snapreport/browser`.

## 3. Product (Exterro E-Discovery host)

The host mimics the Exterro E-Discovery app (dark icon rail and top bar, Legal Holds table). The signed-in demo user is "Exterro User".

- **Report a problem.** A flag icon in the top bar, between Home and Help (`aria-label="Report a problem"`). It opens the SnapReport panel. The panel can be minimised, closed with the close button or Escape (with a confirmation when a draft exists), and has the tabs **New report** and **My reports**.
- **Simulate menu.** The small **Simulate** button at the bottom-left opens "Simulate an issue" with: API failure (500), Network timeout / offline, Simple error message, Slow response, Session expired, JavaScript error, and **Clear simulated issues**. Use it to create realistic errors (for example E-5521) and HAR entries before reporting.
- **Go to Customer Portal.** In the avatar menu. Opens the Ticket Portal in a new tab.
- **Reset.** Open any URL with `?reset=1` (also works after the hash). It shows a "Data reset" toast and restores the seed tickets, knowledge base, notifications and KB cases, and clears the session and the `snapreport.*` storage keys and stored attachments.
- `/snapreport/*` URLs redirect to `/dashboard`. `/` and unknown paths also go to `/dashboard`.

## 4. SnapReport panel

### New report (describe first)

1. **Describe.** The bot asks "Hi, what problem are you running into? Describe it in your own words." Send your description. Nothing else is requested first.
2. **Knowledge-base search.** The assistant searches approved articles. On a strong match it shows the article steps with the chips **This fixed it** and **Still not working**. **This fixed it** ends the flow with no ticket.
3. **Create a ticket?** With no match (or after **Still not working**) it asks whether to create a ticket. Chips: **Yes, create a ticket** and **No, thanks**. Diagnostics are never requested before a yes.
4. **Diagnostics.** A card offers **Screenshot**, **HAR Logs**, **Screen recording (video)** and **Recent actions** toggles (Recent actions is on by default and keeps your last 50 clicks, page changes, field names and error messages from the last 10 minutes, never typed text), **Upload image** (PNG or JPG, up to 5 MB), a **What will be shared** preview with sensitive values masked, **Share and continue** and **Skip**. Capture starts from the **Share and continue** click, so the browser's share prompt appears right away. The card then collapses to an "Attached diagnostics" summary.
5. **Clarify.** An optional question ("Any error message, or when did it start?", chip **No error message**).
6. **AI risk analysis and draft.** The assistant drafts a ticket with a risk analysis (P1 to P4 priority), a suggested team and an SLA-based ETA. Chips: **Submit**, **Edit details**, **Cancel**.
7. **Ticket.** After **Submit** the chat shows the new ticket ID (for example `SR-2026-004`) with priority, team and ETA, and **Report another issue** starts again.

Asking about a ticket status in New report shows a hint with an **Open My reports** button.

### My reports

Lists the organisation's tickets, newest first. Each report shows status, the assigned **team** (never the developer's name), the ETA (with "(updated by support)" when staff changed it) and a comments timeline.

- **Add comment** (optional PNG/JPG up to 5 MB). Blocked on Resolved tickets. Staff replies from the portal appear in the same timeline. Internal notes never reach the product.
- **Confirm fix** and **Still broken** appear when a ticket is Waiting for Customer.
- **Ask the assistant** answers status, ETA, "who is working on it" and comment questions inline (for example "status of SR-2026-004" or "add a comment to SR-2026-004: ...").
- Screenshots, uploaded images, recordings and HAR files can be viewed and downloaded.

## 5. Ticket Portal (Exterro staff only)

Open `/portal` (or **Go to Customer Portal**). A visitor who is not signed in is sent to `/portal/login`. Client users cannot sign in: the portal shows a staff-only notice.

### Sign-in

Email and password for four staff users. Credentials: [PORTAL_CREDENTIALS.md](PORTAL_CREDENTIALS.md). "Remember me" keeps the session across reloads. After 5 failed attempts sign-in is disabled for 30 seconds. Header links depend on role:

| Role | User | Dashboard, Tickets, KB | Notifications |
|---|---|---|---|
| Support | Sam Carter | yes | yes |
| Developer | Dev Patel | yes | no |
| Support Lead | Priya Nair | yes (KB approver) | yes |
| Engineering Lead | Sathiaseelan Kuppusamy | yes (KB approver) | no |

### Routes

| Route | Notes |
|---|---|
| `/portal` | Redirects to `/portal/dashboard` when signed in, else `/portal/login` |
| `/portal/login` | Sign-in |
| `/portal/dashboard` | Staff only |
| `/portal/tickets`, `/portal/tickets/:id` | Signed-in staff |
| `/portal/notifications` | Support and Support Lead only |
| `/portal/kb` | Redirects to `/portal/kb/articles` |
| `/portal/kb/articles`, `/portal/kb/approvals`, `/portal/kb/drafts/:id` | Staff only |

### Dashboard

KPI cards (total, open, in progress, pending, resolved, closed, average response and resolution time) and **Ticket analytics**: status donut, created vs resolved trend, tickets by priority and category, first response and resolution time by priority. Filters: date range (7, 30, 90 days, this year, custom), client and Refresh. The data is generated dummy data. KPI cards for ticket counts open the ticket list with the matching status filter.

### Tickets

The table opens **newest first** and can be sorted by Priority, Ticket, Status, SLA / ETA and Submitted. Filters: Client, Team, Priority, Status, Stage and Assignee. A stage badge shows the current stage.

### Ticket detail

- **AI risk analysis**, description, chat transcript summary and **Attachments** (download each, or **Download all**).
- **Actions**, in order: **Assign team**, then **Assignee** (only members of that team), then **ETA** (date and time, or +4h, +1 day, +3 days, with an optional reason), then **Status** (stage). Stages: New, Assigned to Dev, Dev In Progress, Assigned to QA, QA In Progress, Waiting for Customer, Resolved. Dev and QA in-progress stages need an assignee.
- **Resolve ticket** dialog (resolution report): root cause (RCA), root-cause category, fix description, files changed, fix version, optional PR link and preventive actions. With *Notify client and request confirmation* the ticket moves to Waiting for Customer and a public fix comment is posted. Otherwise it is Resolved and KB curation starts. Clients see only the fix description, fix version and resolved date. RCA, files, PR link and preventive actions are Exterro-only and files changed never enter KB articles.
- **Conversation** timeline with client comments, and **Add reply** (**Send reply**, visible to the client).
- **Internal notes** (Exterro only).
- A client who confirms the fix resolves the ticket. A ticket Waiting for Customer for 7 days on the mock clock resolves automatically.

### Notifications

Creating a ticket creates a notification for Support and Support Lead (in-app only, nothing is sent). A badge counts unread items. **Mark as read** clears one.

### Knowledge Base

- **Articles** (`/portal/kb/articles`, the default). Lists every article with pending-approval items first, with status, version, approvers and published date. The Support Lead and Engineering Lead can **Approve** or **Reject** a pending article inline. **+ New article** creates a manual article.
- **Approvals queue** (`/portal/kb/approvals`, "KB approvals"). Tabs: Pending my approval, In progress, Rejected and redrafting, Published.
- **Draft review** (`/portal/kb/drafts/:id`). Draft content, pre-check (redaction and duplicate or similar flags), revision history, Approve and Reject.
- **Dual approval.** Both the Support Lead and the Engineering Lead must approve the current revision. **Reject** needs a reason ("A reason is required to reject."), writes a new revision and discards earlier approvals. When both approve, the article is published as `v1.0`.
- **Searchable only when approved.** The in-product search uses approved articles only.
- When a ticket is resolved, a mock agent drafts an article after about 1.2 seconds. Support roles can also start a draft manually on a Resolved ticket.

## 6. Demo scripts

Start each run with `?reset=1`.

### Scenario 1: self-resolve through the knowledge base

1. Click the **Report a problem** flag icon.
2. Send `I am unable to load custodians`.
3. A KB article "Unable to load custodians" appears. Click **This fixed it**.
4. The bot confirms no ticket was created. **My reports** still has only the seed tickets.

### Scenario 2: no match, create a ticket

1. Click **Report a problem** and send `Our integration returns an unexpected error code E-5521 when syncing invoices`.
2. No article matches. Click **Yes, create a ticket**.
3. In the diagnostics card tick **HAR Logs** (optionally Screenshot), open **What will be shared**, then click **Share and continue** (or **Skip**).
4. Review the drafted ticket (AI priority, team, ETA) and click **Submit**. The chat shows `SR-2026-004`, which is first in **My reports**.

### Scenario 3: full loop through the portal to a published KB article

Continue after Scenario 2. Open **Go to Customer Portal** from the avatar menu (new tab). Use [PORTAL_CREDENTIALS.md](PORTAL_CREDENTIALS.md) and **Sign out** between users.

1. **Support.** Sign in as Sam Carter. The Notifications badge shows the new ticket. Open `SR-2026-004`. Under Actions choose **Assign team** (for example Platform Engineering), then an assignee, optionally set the ETA, then set Status to **Dev In Progress**.
2. **Resolve.** Click **Resolve ticket**, fill the RCA (at least 20 characters), category and fix description, keep *Notify client and request confirmation* on, and submit. The status becomes Waiting for Customer.
3. **Client.** In the product tab, open **My reports**. The ticket shows the team as assignee and the fix. Click **Confirm fix** (or **Still broken**). The ticket becomes Resolved. The changes show up in the other tab without reload.
4. **KB draft.** After about a second a draft article is created. Sign in as Priya Nair, open **Knowledge Base**. The draft is listed first as pending approval. Click **Approve**.
5. **Second approval.** Sign in as Sathiaseelan Kuppusamy and click **Approve**. The article is now Approved, `v1.0`, with both approvers. (To try rejection, click **Reject**, leave the reason empty to see the error, then give a reason. Both leads must then approve the new revision.)
6. **Searchable.** In the product, report the same description from Scenario 2. The new article is offered as a match.

## 7. Limitations

- **Browser-only storage.** State lives in `localStorage` (keys `snapreport.tickets`, `.stats`, `.session`, `.notifications`, `.kb`, `.kb.cases`) and IndexedDB (attachments). Nothing is shared between browsers, users or devices.
- **Cross-tab sync** works only between tabs of the same browser and origin, through storage events.
- **`file://` use.** `dist/SnapReport.html` can be opened from disk. Some browsers restrict storage on `file://`, storage is not shared with the `ng serve` origin, simulated network calls can fail, and middle-click on in-app links may open the folder instead of the page.
- **Capture** (`getDisplayMedia`, Chrome or Edge) needs HTTPS or `localhost`. If capture is unavailable or cancelled, nothing is attached and the UI offers retry or upload. Screen recordings last up to 60 seconds and live only in memory for the session.
- **Not secure.** Sign-in compares a hash in the browser, and role checks are client-side only.
- **Simulated everything else.** Search, AI analysis, KB agent, notifications and dashboard metrics are not real services.

## Guided tour

A 15-step tour walks through creating and issuing a legal hold. Start it from the Help (?) icon in the header (**Take the Create Legal Hold tour**), from the **Simulate** menu (**Start guided tour**), or from the first-visit prompt on the Legal Holds page. The page dims except for the highlighted element. Use Next and Back, press Escape or **Skip tour** to leave, or **Restart** to begin again. The SnapReport button and pill are hidden while the tour runs. Finishing it issues a real (mock) hold and returns to the listing.
