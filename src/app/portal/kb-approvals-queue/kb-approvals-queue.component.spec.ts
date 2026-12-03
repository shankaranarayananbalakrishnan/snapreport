import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthSessionService } from '../../services/auth-session.service';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { KB_CASES_KEY, KbCurationService } from '../../services/kb-curation.service';
import { MockReportService } from '../../services/mock-report.service';
import { NotificationService } from '../../services/notification.service';
import { KbApprovalsQueueComponent } from './kb-approvals-queue.component';

describe('KB approvals: inline actions, notification and cross-tab reload', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [KbApprovalsQueueComponent], providers: [provideRouter([])] });
    TestBed.inject(DemoSettingsService).setFastMode(true);
  });

  async function pendingCase(): Promise<string> {
    const reports = TestBed.inject(MockReportService);
    const ticket = reports.tickets()[0];
    reports.updateTicket(ticket.id, { status: 'Resolved' });
    const curation = TestBed.inject(KbCurationService);
    curation.onTicketResolved(reports.getTicket(ticket.id)!);
    const id = curation.caseForTicket(ticket.id)!.id;
    const start = Date.now();
    while (curation.getCase(id)!.state !== 'pending-approval' && Date.now() - start < 3000) {
      await new Promise((r) => setTimeout(r, 25));
    }
    return id;
  }

  it('lets both leads approve inline, publishes, and notifies leads only', async () => {
    const id = await pendingCase();
    const auth = TestBed.inject(AuthSessionService);
    const notes = TestBed.inject(NotificationService);
    const kb = notes.items().filter((n) => n.kind === 'kb-approval');
    expect(kb.length).toBe(1);
    expect(kb[0].title).toContain('KB draft ready for approval');
    auth.signIn('u-support');
    expect(notes.visibleFor(auth.currentUser()).some((n) => n.kind === 'kb-approval')).toBe(false);
    auth.signIn('u-support-lead');
    expect(notes.visibleFor(auth.currentUser()).some((n) => n.kind === 'kb-approval')).toBe(true);

    const fixture = TestBed.createComponent(KbApprovalsQueueComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const find = (t: string) =>
      Array.from(root.querySelectorAll<HTMLElement>('button, a')).find((b) => b.textContent?.trim() === t);
    expect(find('Review')).toBeTruthy();
    find('Approve')!.click();
    auth.signIn('u-eng-lead');
    fixture.detectChanges();
    find('Approve')!.click();
    expect(TestBed.inject(KbCurationService).getCase(id)!.state).toBe('published');
  });

  it('picks up a case written by another tab after a storage event', async () => {
    const curation = TestBed.inject(KbCurationService);
    const id = await pendingCase();
    const stored = JSON.parse(localStorage.getItem(KB_CASES_KEY)!);
    stored.push({ ...stored[0], id: 'KBC-099', ticketId: 'SR-X' });
    localStorage.setItem(KB_CASES_KEY, JSON.stringify(stored));
    window.dispatchEvent(new StorageEvent('storage', { key: KB_CASES_KEY }));
    expect(curation.getCase('KBC-099')).toBeTruthy();
    expect(curation.getCase(id)).toBeTruthy();
  });
});
