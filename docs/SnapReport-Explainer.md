# SnapReport

## In-product issue reporting with AI-assisted self-service

**Prototype overview for management and innovation-challenge reviewers**

---

## 1. Executive summary

SnapReport lets a user report a problem from inside the Exterro E-Discovery product, without leaving the page where the problem happened. The user describes the issue in a short chat. SnapReport first searches a curated knowledge base. If an approved article solves the problem, the user is done and no ticket exists. If not, SnapReport offers to create a ticket, collects diagnostics only with the user's consent, and drafts the ticket with an AI risk analysis: severity, priority (P1 to P4), a suggested team and an expected time to respond.

Exterro staff work these tickets in a separate Ticket Portal. When a ticket is resolved, the fix is drafted into a knowledge-base article. Two leads must approve the article before it is published and offered to users. Each resolved ticket can therefore prevent the next one.

The current build is a frontend-only prototype. The assistant, the risk analysis and the data behind it are simulated. Section 11 describes what a production version would add.

## 2. The problem

Support teams in enterprise software see the same patterns repeatedly.

- **Repeated tickets for known issues.** A fix already exists, but the user cannot find it, so a new ticket is opened and a person answers it again.
- **Missing context.** Reports arrive as "it doesn't work". Support has to ask for the page, the error text, the time, a screenshot and the network trace before work can begin.
- **Back-and-forth.** Each missing detail costs a round trip between the user and support. Priority is set by guesswork, and the user does not know who owns the issue or when to expect an answer.

## 3. The solution at a glance

SnapReport has three parts that work together.

| Part | Who uses it | What it does |
|---|---|---|
| SnapReport panel inside the Exterro product | Client users | Opened from a flag icon in the top bar or from a floating "Report a problem" button. Handles the chat, the knowledge-base answer, diagnostics, the ticket draft and ticket tracking. |
| Exterro Ticket Portal | Exterro staff only | Dashboard, ticket list, triage, resolution and replies. |
| Curated knowledge base | Both | Articles created from resolved tickets or written by hand. Only approved articles are suggested to users. |

The overall flow:

Describe → Knowledge base → (if needed) Ticket with context → Triage → Resolution → New knowledge-base article

## 4. The user journey

### 4.1 Steps

1. **Open SnapReport.** The user clicks the flag icon in the top bar, or the floating "Report a problem" button. A panel opens over the product. It has two tabs: **New report** and **My reports**. The user can minimise the panel, or close it with the close button or the Escape key. If a draft exists, SnapReport asks for confirmation before closing.

2. **Describe the problem in chat.** The assistant asks: "Hi, what problem are you running into? Describe it in your own words." Nothing else is requested at this point.

3. **Knowledge-base search.** The assistant searches approved articles. On a strong match it shows a solution card with the article steps and two choices: **This fixed it** and **Still not working**. Choosing **This fixed it** ends the conversation. No ticket is created.

4. **Offer to create a ticket.** If no article matches, or the user chose **Still not working**, the assistant asks whether to create a ticket. The user answers **Yes, create a ticket** or **No, thanks**. SnapReport requests no diagnostics before a yes.

5. **Diagnostics with consent.** A card lists what the user may share. Each item has its own switch (see the table below). The card also shows a privacy statement and a **What will be shared** preview. The user clicks **Share and continue**, or **Skip** to continue with no diagnostics.

6. **Clarifying question.** The assistant may ask one optional question, "Any error message, or when did it start?" The user can answer or choose **No error message**.

7. **AI risk analysis and ticket draft.** SnapReport drafts the ticket and shows its analysis (see section 4.3). The user chooses **Submit**, **Edit details** or **Cancel**.

8. **Ticket created.** After **Submit**, the chat shows the new ticket ID (for example SR-2026-004) with its priority, assigned team and ETA. **Report another issue** starts a new report.

9. **Track the ticket under My reports.** The user follows the ticket there (see section 4.4).

### 4.2 Diagnostics and consent

| Item | What it contains | Notes |
|---|---|---|
| Screenshot | Picture of the current page | Captured only if the user allows it in the browser prompt (Chrome or Edge). |
| HAR logs | Recent network activity and failed requests | Built from requests made by the page. Tokens and emails are masked. |
| Screen recording (video) | Up to 60 seconds while the user reproduces the issue | Captured only if the user allows it in the browser prompt. |
| Recent actions | Last clicks and page changes (up to 50 events from the last 10 minutes), plus field names and error messages | On by default. Typed text is never recorded. |
| Upload image | A PNG or JPG file, up to 5 MB | Added by the user. |

Nothing is collected unless the user selects it and clicks **Share and continue**. The privacy statement on the card tells the user three things: what is collected (only the selected items), who sees it (the user can review and remove attachments before submitting, and only the support team sees what is submitted), and how it is captured.

Before sharing, the **What will be shared** preview shows each captured item with sensitive values masked. SnapReport redacts email addresses, tokens and IP addresses. The raw values are not kept.

### 4.3 AI risk analysis

For each new ticket, SnapReport scores the report and produces:

- a **severity** (Critical, High, Medium or Low),
- a **priority** from P1 to P4,
- a **suggested team**,
- an **ETA** based on the service-level target for that priority, and
- a short **rationale** that names the main factors behind the score.

The score runs from 0 to 100 and maps to a priority as follows.

| Score | Priority | Severity | ETA from submission |
|---|---|---|---|
| 80 and above | P1 | Critical | 4 hours |
| 60 to 79 | P2 | High | 24 hours |
| 35 to 59 | P3 | Medium | 72 hours |
| Below 35 | P4 | Low | 120 hours |

The user sees the draft before it is submitted and can edit the details.

### 4.4 Tracking under My reports

My reports lists the organisation's tickets, newest first. Each ticket shows:

- its status,
- the **assigned team**, never an individual developer's name (a ticket with no team shows "Support team (triage)"),
- the **ETA**, marked "(updated by support)" when staff changed it, and
- a timeline of comments, including replies from support.

From there the user can:

- **Add a comment**, with an optional PNG or JPG image up to 5 MB. Commenting is blocked on resolved tickets.
- **Ask the assistant** about a ticket in plain language, for example "status of SR-2026-004". The assistant answers questions about status, ETA, who is working on it and comments.
- **Confirm fix** or **Still broken** when the ticket is Waiting for Customer. Confirming resolves the ticket.
- View and download screenshots, recordings, HAR files and uploaded images.

## 5. The support journey in the Ticket Portal

1. **Staff-only sign-in.** Staff sign in at the portal with an email and password. Client users cannot sign in and see a staff-only notice. After five failed attempts, sign-in is disabled for 30 seconds.

2. **Dashboard.** KPI cards show total, open, in progress, pending, resolved and closed tickets, plus average response time and average resolution time. Ticket analytics show status mix, created versus resolved over time, tickets by priority and category, and first-response and resolution time by priority. Filters cover date range and client. Clicking a count card opens the ticket list with the matching status filter.

3. **Ticket list.** The list opens newest first. It can be sorted by priority, ticket, status, SLA or ETA, and submission date. Filters cover client, team, priority, status, stage and assignee. Each row carries a priority badge and a stage badge.

4. **Ticket detail.** The detail page shows the **AI risk analysis** card, the description, a summary of the chat transcript and all attachments, which staff can download one by one or all at once. Staff can **override the AI priority** and give a reason. Under Actions, staff work in this order:
   1. **Assign team.**
   2. **Assignee.** Only members of the chosen team are listed.
   3. **ETA.** Staff set a date and time, or add 4 hours, 1 day or 3 days, with an optional reason. The client sees the updated ETA.
   4. **Status (stage).**

5. **Workflow stages.** A ticket moves through these stages:

   New → Assigned to Dev → Dev In Progress → Assigned to QA → QA In Progress → Waiting for Customer → Resolved

   The Dev In Progress and QA In Progress stages require an assignee.

6. **Resolution report.** To resolve a ticket, staff complete a resolution report with the root cause (RCA), root-cause category, fix description, files changed, fix version, an optional pull-request link and preventive actions. If staff choose to notify the client and request confirmation, the ticket moves to Waiting for Customer and a public fix comment is posted. Otherwise the ticket becomes Resolved at once. A ticket that stays in Waiting for Customer for seven days resolves automatically.

7. **Replies and internal notes.** Staff have two separate channels. A **reply** appears in the client's comment timeline. An **internal note** is visible to Exterro staff only and never reaches the product.

8. **Attachments.** Staff can view and download screenshots, recordings, HAR files and uploaded images from the ticket.

9. **Notifications.** When a client creates a ticket, the portal notifies Support and Support Lead users. A badge counts unread items, and each notification can be marked as read. Notifications appear in the portal only. The prototype sends no email.

## 6. The knowledge-base loop

The knowledge base grows from real fixes. The steps are:

1. **Draft.** When a ticket is resolved, a drafting agent writes a knowledge-base article from the ticket and its resolution. Support roles can also start a draft by hand on a resolved ticket.
2. **Pre-check.** Before anyone reviews the draft, SnapReport redacts email addresses, tokens and IP addresses, and flags duplicate or similar existing articles. Files changed never enter an article.
3. **Dual approval.** Both the **Support Lead** and the **Engineering Lead** must approve the current revision. Reviewers see the draft, the pre-check results and the revision history.
4. **Rejection and redraft.** A reviewer who rejects a draft must give a reason. The rejection produces a new revision, and earlier approvals are discarded. Both leads must then approve the new revision.
5. **Publication.** When both leads approve, the article is published as version 1.0. It records its approvers and published date.
6. **Manual articles.** Staff can also create an article by hand. It follows the same approval rules.
7. **Suggestions to users.** The in-product search uses approved articles only. Drafts, pending articles and rejected articles are never suggested.

The Knowledge Base area has an **Articles** list, which shows pending items first, and an **Approvals** queue with the tabs Pending my approval, In progress, Rejected and redrafting, and Published.

## 7. Roles

The prototype has one client role and four staff roles.

| Role | Product (SnapReport panel) | Dashboard, Tickets, Knowledge Base | Notifications | Knowledge-base approval |
|---|---|---|---|---|
| Client user | Reports problems, adds comments, confirms fixes. Sees team, ETA, public comments and the fix summary. | No access | No | No |
| Support | Not applicable | Yes | Yes | No |
| Developer / QA | Not applicable | Yes | No | No |
| Support Lead | Not applicable | Yes | Yes | Yes (one of two approvers) |
| Engineering Lead | Not applicable | Yes | No | Yes (one of two approvers) |

Support roles can also start a knowledge-base draft from a resolved ticket.

## 8. Privacy and trust

- **Consent for each item.** Screenshot, network log, screen recording and recent actions are separate switches. Nothing is collected until the user clicks **Share and continue**.
- **Redaction.** Email addresses, tokens and IP addresses are masked before anything is shown or stored. The user sees the masked result in the **What will be shared** preview.
- **No typed text.** Recent actions record clicks, page changes, field names and error messages. They never record what the user types.
- **Review before submit.** The user can review and remove attachments before submitting.
- **Internal-only fields stay internal.** Clients see the fix description, fix version and resolved date. They do not see the root-cause analysis, files changed, pull-request link, preventive actions or internal notes.
- **No developer names for clients.** Clients see the assigned team only.

## 9. Business value

The prototype is designed to produce these outcomes. The prototype does not measure them against real customers.

- **Fewer repetitive tickets.** Users get an approved answer in the chat before a ticket exists.
- **Faster triage.** Each ticket arrives with context, a proposed priority, a suggested team and an ETA, so support spends less time asking for basics.
- **Less back-and-forth.** The user sees the team, ETA and replies in one place and can ask the assistant for status.
- **A knowledge base that grows from real fixes.** Every resolved ticket can become an article, and a two-lead approval keeps the quality controlled.
- **Visibility.** The dashboard reports ticket volume, status mix, response time and resolution time by priority.

The numbers on the dashboard in this prototype are generated sample data. They are illustrative and do not reflect real tickets or real performance.

## 10. Demo walkthrough

Reviewers can follow either scenario in the live prototype. A **Simulate** button at the bottom-left of the product opens a "Simulate an issue" menu. It can produce an API failure (500), a network timeout or offline state, a simple error message, a slow response, an expired session and a JavaScript error. Use it to create realistic errors and network entries before reporting, so the diagnostics contain real content.

### Scenario A: the issue is solved through the knowledge base

1. Click the flag icon in the top bar.
2. Send: "I am unable to load custodians".
3. SnapReport shows the article "Unable to load custodians".
4. Click **This fixed it**.
5. The assistant confirms that no ticket was created.

### Scenario B: a new issue becomes a ticket and then a knowledge-base article

1. Click the flag icon and send: "Our integration returns an unexpected error code E-5521 when syncing invoices".
2. No article matches. Click **Yes, create a ticket**.
3. In the diagnostics card, select **HAR Logs** (and optionally Screenshot), open **What will be shared**, and click **Share and continue**.
4. Review the AI priority, team and ETA, and click **Submit**. The chat shows the ticket ID.
5. Open the Ticket Portal from the avatar menu and sign in as a Support user. The notification badge shows the new ticket.
6. Open the ticket. Assign a team, then an assignee, optionally set the ETA, and set the status to Dev In Progress.
7. Click **Resolve ticket**, complete the resolution report, keep the option to notify the client, and submit. The ticket moves to Waiting for Customer.
8. In the product, open **My reports** and click **Confirm fix**. The ticket becomes Resolved.
9. A draft article appears in the Knowledge Base. Sign in as the Support Lead and approve it. Then sign in as the Engineering Lead and approve it. The article is published as version 1.0.
10. Report the same issue again in the product. SnapReport now offers the new article.

## 11. Prototype scope and next steps

**What the prototype is.** SnapReport runs entirely in the browser. It has no backend. The assistant uses rules and keywords, not a language model. The risk analysis, knowledge-base drafting agent, notifications, sign-in and dashboard data are simulated. Tickets and settings are stored in the browser's local storage, and attachments in the browser's database, so nothing is shared between browsers or devices. Role checks happen in the browser and are not a security boundary. The screenshot, screen recording and network log are real captures from the browser.

**What production would add.**

- A real AI model for conversation, knowledge-base retrieval, risk analysis and article drafting.
- A backend with shared storage, access control and audit trails.
- Single sign-on (SSO) for clients and staff, with server-enforced roles.
- Integration with Exterro's existing ticketing system, so tickets, statuses and comments flow both ways.
- Real notifications by email or chat, and real operational reporting in place of sample data.
