import { AiRisk, Ticket } from '../models/ticket.model';
import { ORG_ACME, ORG_BRIGHTLINE } from './mock-users';
import { buildHarAttachment, buildScreenshotAttachment } from './mock-diagnostics';

export const CURRENT_USER = { name: 'Alex Morgan', email: 'alex.morgan@northwind.example' };

const BIANCA = { name: 'Bianca Rossi', email: 'bianca.rossi@brightline.example' };

const T1 = new Date('2026-03-02T09:15:00.000Z');
const T2 = new Date('2026-03-05T13:40:00.000Z');
const T3 = new Date('2026-03-09T08:05:00.000Z');

function risk(
  severity: AiRisk['severity'],
  priority: AiRisk['priority'],
  score: number,
  team: AiRisk['suggestedTeam'],
  at: Date,
  factors: AiRisk['factors'],
  rationale: string,
): AiRisk {
  return { severity, priority, score, factors, rationale, suggestedTeam: team, analysedAt: at.toISOString() };
}

/** Fixed seed tickets, newest first. Use `buildSeedTickets()` to get an independent copy. */
export const SEED_TICKETS: readonly Ticket[] = [
  {
    id: 'SR-2026-003',
    organisationId: ORG_ACME,
    assigneeId: 'u-dev',
    productVersion: '4.2.0',
    comments: [],
    internalNotes: [],
    reopenCount: 0,
    team: 'data-infra',
    aiRisk: risk('Low', 'P4', 25, 'data-infra', T3, [{ label: 'Workaround available', weight: -10, detail: 'Filters can be reset.' }, { label: 'Users affected', weight: 12, detail: 'The team is affected.' }], 'Score 25/100 gives P4. Main factors: Users affected (+12), Workaround available (-10).'),
    etaHours: 120,
    etaAt: '2026-03-14T08:05:00.000Z',
    conversation: { summary: 'Order records missing from the Orders table; resolved after filter review.', messages: [{ from: 'user', text: 'Several order records are missing from the Orders table.' }, { from: 'bot', text: 'I have drafted a ticket for Data & Infrastructure.' }] },
    closure: { kind: 'confirmed', at: '2026-03-10T08:45:00.000Z' },
    resolution: {
      rca: 'A saved Orders view filter excluded records older than seven days after a view migration, so last week\'s orders were hidden but not deleted.',
      rootCauseCategory: 'Configuration',
      fix: 'Reset the saved Orders view filter to the default and restored the date range. All order records are visible again.',
      filesChanged: ['config/views/orders-default.json', 'src/orders/OrdersFilterService.cs'],
      fixVersion: '4.2.1',
      prLink: 'https://git.example.com/snapreport/platform/pull/1482',
      preventive: 'Added a migration check that preserves saved view filters and a regression test for the date range.',
      resolvedBy: { userId: 'u-dev', name: 'Dev Patel' },
      resolvedAt: '2026-03-09T15:20:00.000Z',
    },
    title: 'Missing records',
    description:
      'Several order records from last week no longer appear in the Orders table. They were visible yesterday and nobody on the team deleted them.',
    category: 'Data',
    priority: 'Low',
    status: 'Resolved',
    submittedAt: T3.toISOString(),
    submittedBy: CURRENT_USER,
    attachments: [buildScreenshotAttachment(T3)],
    suggestedArticleIds: ['KB-003'],
    statusHistory: [
      { status: 'Open', at: T3.toISOString() },
      { status: 'In Progress', at: '2026-03-09T10:30:00.000Z' },
      { status: 'Resolved', at: '2026-03-09T15:20:00.000Z' },
    ],
  },
  {
    id: 'SR-2026-002',
    organisationId: ORG_BRIGHTLINE,
    assigneeId: 'u-dev',
    productVersion: '4.2.0',
    comments: [],
    internalNotes: [
      {
        id: 'note-002-1',
        authorId: 'u-support',
        authorName: 'Sam Carter',
        at: '2026-03-05T16:05:00.000Z',
        body: 'Token refresh returns 401 for this tenant. Assigned to Dev Patel to check the identity provider config.',
      },
    ],
    reopenCount: 0,
    team: 'security-access',
    aiRisk: risk('High', 'P2', 60, 'security-access', T2, [{ label: 'Blocking', weight: 25, detail: 'The user cannot sign in.' }, { label: 'Security / access', weight: 15, detail: 'Mentions login and unauthorized errors.' }, { label: 'Failed requests', weight: 5, detail: '3 failed network requests in the HAR.' }, { label: 'Server errors', weight: 5, detail: 'A 401 pattern appears on token refresh.' }], 'Score 60/100 gives P2. Main factors: Blocking (+25), Security / access (+15), Failed requests (+5).'),
    etaHours: 24,
    etaAt: '2026-03-06T13:40:00.000Z',
    conversation: { summary: 'Client cannot sign in after returning to the app; unauthorized message.', messages: [{ from: 'user', text: 'I am unable to log in after returning this morning.' }, { from: 'bot', text: 'Is this blocking your work?' }, { from: 'user', text: 'Yes, blocking' }] },
    title: 'Login issue',
    description:
      'I am unable to log in after returning to the application this morning. The page keeps sending me back to the sign-in form with an unauthorized message.',
    category: 'Authentication',
    priority: 'Medium',
    status: 'In Progress',
    submittedAt: T2.toISOString(),
    submittedBy: BIANCA,
    attachments: [buildScreenshotAttachment(T2), buildHarAttachment(T2)],
    suggestedArticleIds: ['KB-001'],
    statusHistory: [
      { status: 'Open', at: T2.toISOString() },
      { status: 'In Progress', at: '2026-03-05T16:10:00.000Z' },
    ],
  },
  {
    id: 'SR-2026-001',
    organisationId: ORG_ACME,
    assigneeId: null,
    productVersion: '4.2.0',
    comments: [],
    internalNotes: [
      {
        id: 'note-001-1',
        authorId: 'u-support',
        authorName: 'Sam Carter',
        at: '2026-03-02T11:00:00.000Z',
        body: 'HAR shows slow dashboard API calls. Check whether this matches the known cache issue before assigning.',
      },
    ],
    reopenCount: 0,
    team: 'platform-eng',
    aiRisk: risk('Medium', 'P3', 47, 'platform-eng', T1, [{ label: 'Users affected', weight: 12, detail: 'The team is affected.' }, { label: 'Failed requests', weight: 5, detail: '3 failed network requests in the HAR.' }, { label: 'Server errors', weight: 10, detail: 'The HAR shows 5xx responses.' }], 'Score 47/100 gives P3. Main factors: Users affected (+12), Server errors (+10), Failed requests (+5).'),
    etaHours: 72,
    etaAt: '2026-03-05T09:15:00.000Z',
    conversation: { summary: 'Dashboard spinner for over a minute; other pages load normally.', messages: [{ from: 'user', text: 'The dashboard shows a spinner for more than a minute.' }, { from: 'bot', text: 'Who is affected?' }, { from: 'user', text: 'My team' }] },
    title: 'Dashboard loading issue',
    description:
      'The main dashboard shows a spinner for more than a minute and sometimes stays blank. Other pages load normally.',
    category: 'Performance',
    priority: 'High',
    status: 'Open',
    submittedAt: T1.toISOString(),
    submittedBy: CURRENT_USER,
    attachments: [buildScreenshotAttachment(T1), buildHarAttachment(T1)],
    suggestedArticleIds: ['KB-002'],
    statusHistory: [{ status: 'Open', at: T1.toISOString() }],
  },
];

/** Returns a deep copy of the seed tickets so callers can mutate safely. */
export function buildSeedTickets(): Ticket[] {
  return structuredClone(SEED_TICKETS) as Ticket[];
}
