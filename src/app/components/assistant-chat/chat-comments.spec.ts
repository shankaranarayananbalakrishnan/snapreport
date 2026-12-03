import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ReportDraft } from '../../models/report.model';
import { AiAssistantService } from '../../services/ai-assistant.service';
import { AuthSessionService } from '../../services/auth-session.service';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { MockReportService } from '../../services/mock-report.service';
import { TicketLifecycleService } from '../../services/ticket-lifecycle.service';
import { TicketPortalService } from '../../services/ticket-portal.service';
import { ClientTicketView } from '../../models/ticket-portal.model';
import { buildTimeline } from '../../shared/comment-timeline.component';
import { AssistantChatComponent } from './assistant-chat.component';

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

describe('chat ticket comments', () => {
  let ai: AiAssistantService;
  let reports: MockReportService;
  let lifecycle: TicketLifecycleService;
  let auth: AuthSessionService;
  let id: string;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    ai = TestBed.inject(AiAssistantService);
    reports = TestBed.inject(MockReportService);
    lifecycle = TestBed.inject(TicketLifecycleService);
    auth = TestBed.inject(AuthSessionService);
    const t = await firstValueFrom(
      reports.createTicket(
        { subject: 'Chat comment ticket', description: 'Something is broken here.', priority: 'High', category: 'Data' },
        DRAFT,
      ),
    );
    id = t.id;
    ai.start();
    await ai.idle();
  });

  const last = () => ai.statusMessages().at(-1)!;
  const staff = () => auth.users.find((u) => u.id === 'u-support')!;

  it('status card is followed by Show comments, which renders staff and fix entries in order without internal notes', async () => {
    TestBed.inject(TicketPortalService).addInternalNote(staff(), id, 'secret note');
    lifecycle.addStaffReply(staff(), id, 'We are looking');
    const dev = auth.users.find((u) => u.role === 'developer')!;
    reports.updateTicket(id, {
      comments: [
        ...reports.getTicket(id)!.comments,
        { id: 'fx1', authorId: dev.id, authorName: dev.name, authorRole: 'developer', at: new Date(Date.now() + 1000).toISOString(), kind: 'fix', body: 'Fix deployed' },
      ],
    });
    ai.askStatus(`status of ${id}`);
    await ai.idle();
    expect(last().card?.type).toBe('status');

    ai.askStatus('comments');
    await ai.idle();
    expect(last().card).toEqual({ type: 'comments', ticketId: id });

    const view = TestBed.inject(TicketPortalService).getTicketFor(auth.currentClient(), id) as ClientTicketView;
    const entries = buildTimeline(view.comments, view.statusHistory);
    const bodies = entries.map((e) => e.body);
    expect(bodies.indexOf('We are looking')).toBeLessThan(bodies.indexOf('Fix deployed'));
    expect(JSON.stringify(entries)).not.toContain('secret note');
    expect(entries.find((e) => e.type === 'fix')?.badge).toBe('Developer');
  });

  it('Add comment opens the composer and posting adds a comment', async () => {
    ai.askStatus(`add comment to ${id}`);
    await ai.idle();
    expect(last().card).toEqual({ type: 'commentComposer', ticketId: id });
    expect(ai.composer()?.messageId).toBe(last().id);

    expect(await ai.submitComment(id, '   ')).toBeTruthy();
    expect(await ai.submitComment(id, 'Still broken')).toBeNull();
    await ai.idle();
    expect(last().text).toBe(`Comment added to ${id}. The support team has been notified.`);
    expect(ai.composer()).toBeNull();
    expect(reports.getTicket(id)!.comments.at(-1)?.body).toBe('Still broken');
  });

  it('Resolved ticket does not open the composer', async () => {
    reports.updateStatus(id, 'Resolved');
    ai.askStatus(`add comment to ${id}`);
    await ai.idle();
    expect(last().card).toBeUndefined();
    expect(last().text).toContain('resolved');
  });

  it('comments icon opens the timeline, "+" opens the composer and is hidden when Resolved', async () => {
    const fixture = TestBed.createComponent(AssistantChatComponent);
    fixture.componentRef.setInput('thread', 'status');
    fixture.detectChanges();
    await ai.idle();
    ai.askStatus(`status of ${id}`);
    await ai.idle();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const icon = el.querySelector<HTMLButtonElement>('button[aria-label^="Comments ("]')!;
    expect(icon.getAttribute('aria-label')).toBe('Comments (0)');
    expect(el.textContent).not.toContain('Show comments');

    icon.click();
    await ai.idle();
    fixture.detectChanges();
    expect(last().card).toEqual({ type: 'comments', ticketId: id });
    const plus = el.querySelector<HTMLButtonElement>('button[aria-label="Add comment"]')!;
    plus.click();
    await ai.idle();
    fixture.detectChanges();
    expect(last().card).toEqual({ type: 'commentComposer', ticketId: id });

    reports.updateStatus(id, 'Resolved');
    ai.askStatus(`comments for ${id}`);
    await ai.idle();
    fixture.detectChanges();
    const cards = el.querySelectorAll('article.card');
    expect(cards[cards.length - 1].querySelector('button[aria-label="Add comment"]')).toBeNull();
  });

  it('picks up a client comment written by another tab via a storage event', () => {
    const before = reports.getTicket(id)!.comments.length;
    const stored = JSON.parse(localStorage.getItem('snapreport.tickets')!) as { id: string; comments: unknown[] }[];
    stored.find((t) => t.id === id)!.comments.push({
      id: 'x1', authorId: 'c', authorName: 'Client', authorRole: 'client', at: new Date().toISOString(), kind: 'client-comment', body: 'From other tab',
    });
    localStorage.setItem('snapreport.tickets', JSON.stringify(stored));
    window.dispatchEvent(new StorageEvent('storage', { key: 'snapreport.tickets' }));
    expect(reports.getTicket(id)!.comments.length).toBe(before + 1);
    const view = TestBed.inject(TicketPortalService).getTicketFor(staff(), id)!;
    const entries = buildTimeline(view.comments, view.statusHistory, true);
    expect(entries.find((e) => e.body === 'From other tab')?.badge).toBe('Client');
  });
});