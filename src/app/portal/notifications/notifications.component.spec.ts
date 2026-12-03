import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ReportDraft } from '../../models/report.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { MockReportService } from '../../services/mock-report.service';
import { NotificationService } from '../../services/notification.service';
import { TicketLifecycleService } from '../../services/ticket-lifecycle.service';
import { NotificationsComponent } from './notifications.component';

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

describe('NotificationsComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [NotificationsComponent], providers: [provideRouter([])] });
    TestBed.inject(DemoSettingsService).setFastMode(true);
    TestBed.inject(AuthSessionService).signIn('u-support');
  });

  it('renders the real title and excerpt for a created ticket and the text of a comment notification', async () => {
    const reports = TestBed.inject(MockReportService);
    const t = await firstValueFrom(
      reports.createTicket(
        { subject: 'Export job hangs at 90%', description: 'The export never finishes for large cases.', priority: 'High', category: 'Data' },
        DRAFT,
      ),
    );
    const client = TestBed.inject(AuthSessionService).users.find((u) => u.id === 'u-client-a')!;
    TestBed.inject(TicketLifecycleService).addClientComment(client, t.id, 'Still failing after retry');

    const fixture = TestBed.createComponent(NotificationsComponent);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Export job hangs at 90%');
    expect(text).toContain('The export never finishes for large cases.');
    expect(text).toContain('Still failing after retry');
    expect((fixture.nativeElement as HTMLElement).querySelector(`a[href="/portal/tickets/${t.id}"]`)).not.toBeNull();
  });

  it('prunes notifications for missing tickets and derives from open unassigned seed tickets', () => {
    const reports = TestBed.inject(MockReportService);
    const service = TestBed.inject(NotificationService);
    const derived = service.items();
    for (const n of derived) {
      const t = reports.getTicket(n.ticketId)!;
      expect(t.status).toBe('Open');
      expect(t.assigneeId).toBeNull();
    }
    service.reconcile([]);
    expect(service.items().length).toBe(0);
  });
});
