import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { PortalUser } from '../models/auth.model';
import { ReportDraft } from '../models/report.model';
import { AuthSessionService } from './auth-session.service';
import { DemoSettingsService } from './demo-settings.service';
import { KbCurationService } from './kb-curation.service';
import { MockKnowledgeService } from './mock-knowledge.service';
import { MockReportService } from './mock-report.service';
import { NotificationService } from './notification.service';
import { TicketLifecycleService } from './ticket-lifecycle.service';
import { TicketPortalService, EMPTY_TICKET_FILTERS } from './ticket-portal.service';

const SCENARIO_2_TEXT = 'Our integration returns an unexpected error code E-5521 when syncing invoices';

const EMPTY_DRAFT: ReportDraft = {
  description: SCENARIO_2_TEXT,
  consent: null,
  attachments: [],
  removedAttachments: [],
  searchResults: [],
  searchedDescription: null,
  selectedArticleId: null,
  triedArticleIds: [],
};

async function until(cond: () => boolean, ms = 4000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) {
      throw new Error('Timed out waiting for condition.');
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('extension services (end to end, no UI)', () => {
  let auth: AuthSessionService;
  let reports: MockReportService;
  let portal: TicketPortalService;
  let lifecycle: TicketLifecycleService;
  let curation: KbCurationService;
  let notifications: NotificationService;
  let knowledge: MockKnowledgeService;

  const user = (id: string): PortalUser => auth.users.find((u) => u.id === id)!;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    auth = TestBed.inject(AuthSessionService);
    reports = TestBed.inject(MockReportService);
    portal = TestBed.inject(TicketPortalService);
    lifecycle = TestBed.inject(TicketLifecycleService);
    curation = TestBed.inject(KbCurationService);
    notifications = TestBed.inject(NotificationService);
    knowledge = TestBed.inject(MockKnowledgeService);
  });

  it('scopes tickets by organisation and projects the client view', () => {
    const clientA = user('u-client-a');
    const ids = portal.listFor(clientA, EMPTY_TICKET_FILTERS).map((t) => t.id);
    expect(ids).not.toContain('SR-2026-002');
    expect(portal.getTicketFor(clientA, 'SR-2026-002')).toBeUndefined();

    const view = portal.getTicketFor(clientA, 'SR-2026-001')!;
    expect('priority' in view).toBe(false);
    expect('internalNotes' in view).toBe(false);
  });

  it('runs ticket -> fix -> resolve -> approvals -> published, then resets', async () => {
    const clientA = user('u-client-a');
    const ticket = await firstValueFrom(
      reports.createTicket(
        {
          subject: 'Invoice sync error E-5521',
          description: 'Syncing invoices fails with error code E-5521 every time.',
          priority: 'High',
          category: 'Data',
        },
        EMPTY_DRAFT,
      ),
    );

    // Only support and supportLead are notified.
    for (const u of auth.users) {
      const has = notifications.visibleFor(u).some((n) => n.ticketId === ticket.id);
      expect(has).toBe(u.role === 'support' || u.role === 'supportLead');
    }

    expect(knowledge.search(SCENARIO_2_TEXT).some((r) => r.article.status !== 'approved')).toBe(false);

    expect(lifecycle.applyAction(user('u-support'), ticket.id, { type: 'assign', developerId: 'u-dev' }).ok).toBe(true);
    expect(
      lifecycle.applyAction(user('u-dev'), ticket.id, { type: 'postFix', body: '1. Clear cache\n2. Re-sync' }).ok,
    ).toBe(true);
    expect(reports.getTicket(ticket.id)!.status).toBe('Waiting for Customer');

    const noReason = lifecycle.applyAction(clientA, ticket.id, { type: 'rejectFix', reason: '   ' });
    expect(noReason.ok).toBe(false);
    expect(reports.getTicket(ticket.id)!.status).toBe('Waiting for Customer');

    expect(lifecycle.applyAction(clientA, ticket.id, { type: 'confirmFix' }).ok).toBe(true);
    const resolved = reports.getTicket(ticket.id)!;
    expect(resolved.status).toBe('Resolved');
    const kbCase = curation.caseForTicket(ticket.id)!;
    expect(kbCase).toBeTruthy();
    expect(resolved.kbCaseId).toBe(kbCase.id);

    await until(() => curation.getCase(kbCase.id)!.state === 'pending-approval');
    expect(curation.decide(user('u-support-lead'), kbCase.id, 'approve').ok).toBe(true);
    expect(curation.getCase(kbCase.id)!.state).toBe('pending-approval');
    expect(curation.decide(user('u-eng-lead'), kbCase.id, 'approve').ok).toBe(true);
    expect(curation.getCase(kbCase.id)!.state).toBe('published');

    const hit = knowledge.search(SCENARIO_2_TEXT).find((r) => r.article.id === kbCase.articleId);
    expect(hit).toBeTruthy();

    reports.resetDemo();
    expect(knowledge.search(SCENARIO_2_TEXT).some((r) => r.article.id === kbCase.articleId)).toBe(false);
    expect(curation.cases().length).toBe(0);
    expect(lifecycle.clockOffsetDays()).toBe(0);
  });

  it('resetDemo resets the mock clock', () => {
    lifecycle.runAutoClose(8);
    expect(lifecycle.clockOffsetDays()).toBe(8);
    reports.resetDemo();
    expect(lifecycle.clockOffsetDays()).toBe(0);
  });
});
