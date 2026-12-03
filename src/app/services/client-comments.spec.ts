import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { PortalUser } from '../models/auth.model';
import { ReportDraft } from '../models/report.model';
import { ClientTicketView } from '../models/ticket-portal.model';
import { AuthSessionService } from './auth-session.service';
import { DemoSettingsService } from './demo-settings.service';
import { MockReportService } from './mock-report.service';
import { NotificationService } from './notification.service';
import { TicketLifecycleService } from './ticket-lifecycle.service';
import { TicketPortalService } from './ticket-portal.service';

const DRAFT: ReportDraft = {
  description: 'x',
  consent: null,
  attachments: [],
  removedAttachments: [],
  searchResults: [],
  searchedDescription: null,
  selectedArticleId: null,
  triedArticleIds: [],
};

describe('client comments', () => {
  let auth: AuthSessionService;
  let reports: MockReportService;
  let portal: TicketPortalService;
  let lifecycle: TicketLifecycleService;
  let notifications: NotificationService;
  let id: string;
  const user = (uid: string): PortalUser => auth.users.find((u) => u.id === uid)!;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    auth = TestBed.inject(AuthSessionService);
    reports = TestBed.inject(MockReportService);
    portal = TestBed.inject(TicketPortalService);
    lifecycle = TestBed.inject(TicketLifecycleService);
    notifications = TestBed.inject(NotificationService);
    const t = await firstValueFrom(
      reports.createTicket(
        { subject: 'Comment test ticket', description: 'Something is broken here.', priority: 'High', category: 'Data' },
        DRAFT,
      ),
    );
    id = t.id;
  });

  it('adds a comment visible in product and portal, notifies Support only', () => {
    const client = user('u-client-a');
    expect(lifecycle.addClientComment(client, id, '  Still happening  ').ok).toBe(true);
    const cv = portal.getTicketFor(client, id) as ClientTicketView;
    expect(cv.comments.at(-1)).toMatchObject({ kind: 'client-comment', body: 'Still happening' });
    const sv = portal.getTicketFor(user('u-support'), id)!;
    expect(sv.comments.some((c) => c.kind === 'client-comment')).toBe(true);
    for (const u of auth.users) {
      const hit = notifications.visibleFor(u).some((n) => n.title.startsWith(`New comment on ${id} from `));
      expect(hit).toBe(u.role === 'support' || u.role === 'supportLead');
    }
    expect(reports.getTicket(id)!.status).toBe('Open');
  });

  it('rejects blank and over-length comments', () => {
    const client = user('u-client-a');
    expect(lifecycle.addClientComment(client, id, '   ').ok).toBe(false);
    expect(lifecycle.addClientComment(client, id, 'a'.repeat(2001)).ok).toBe(false);
    expect(reports.getTicket(id)!.comments.length).toBe(0);
  });

  it('blocks commenting on a Resolved ticket', () => {
    reports.updateStatus(id, 'Resolved');
    expect(lifecycle.addClientComment(user('u-client-a'), id, 'hello').ok).toBe(false);
  });

  it('shows staff replies to the client but never internal notes', () => {
    expect(portal.addInternalNote(user('u-support'), id, 'secret note').ok).toBe(true);
    expect(lifecycle.addStaffReply(user('u-support'), id, 'We are on it').ok).toBe(true);
    const cv = portal.getTicketFor(user('u-client-a'), id) as ClientTicketView;
    expect(cv.comments.some((c) => c.kind === 'staff-reply' && c.body === 'We are on it')).toBe(true);
    expect(JSON.stringify(cv)).not.toContain('secret note');
    expect(lifecycle.addStaffReply(user('u-client-a'), id, 'nope').ok).toBe(false);
  });
});
