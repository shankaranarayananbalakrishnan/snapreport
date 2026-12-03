import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PortalUser } from '../models/auth.model';
import { ClientTicketView, ResolutionInput } from '../models/ticket-portal.model';
import { stageOf } from '../models/ticket.model';
import { AuthSessionService } from './auth-session.service';
import { DemoSettingsService } from './demo-settings.service';
import { MockReportService } from './mock-report.service';
import { TicketLifecycleService } from './ticket-lifecycle.service';
import { TicketPortalService } from './ticket-portal.service';

const RESOLUTION: ResolutionInput = {
  rca: 'The token cache was never invalidated after rotation.',
  rootCauseCategory: 'Code defect',
  fix: 'Invalidate the token cache on rotation and retry the sync.',
  filesChanged: ['src/auth/TokenCache.cs'],
  fixVersion: '4.2.1',
  notifyClient: false,
};

describe('ticket workflow stage', () => {
  let auth: AuthSessionService;
  let reports: MockReportService;
  let lifecycle: TicketLifecycleService;
  let portal: TicketPortalService;
  const user = (id: string): PortalUser => auth.users.find((u) => u.id === id)!;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    auth = TestBed.inject(AuthSessionService);
    reports = TestBed.inject(MockReportService);
    lifecycle = TestBed.inject(TicketLifecycleService);
    portal = TestBed.inject(TicketPortalService);
  });

  const open = () => reports.tickets().find((t) => t.status === 'In Progress' || t.status === 'Open')!;

  it('Assigned to QA sets the team to QA', () => {
    const t = open();
    expect(lifecycle.setStage(user('u-support'), t.id, 'assigned-qa').ok).toBe(true);
    const after = reports.getTicket(t.id)!;
    expect(after.team).toBe('qa');
    expect(after.stage).toBe('assigned-qa');
    expect(after.status).toBe('In Progress');
  });

  it('rejects QA In Progress without an assignee', () => {
    const t = open();
    const res = lifecycle.setStage(user('u-support'), t.id, 'qa-in-progress', { assigneeId: null });
    expect(res.ok).toBe(false);
    expect(stageOf(reports.getTicket(t.id)!)).toBe(stageOf(t));
  });

  it('Dev In Progress needs a dev team when the current team is not one', () => {
    const t = reports.tickets().find((x) => x.status !== 'Resolved')!;
    reports.updateTicket(t.id, { team: 'support-l1' });
    expect(lifecycle.setStage(user('u-support'), t.id, 'dev-in-progress', { assigneeId: 'u-dev' }).ok).toBe(false);
    expect(
      lifecycle.setStage(user('u-support'), t.id, 'dev-in-progress', { team: 'platform-eng', assigneeId: 'u-dev' }).ok,
    ).toBe(true);
    expect(reports.getTicket(t.id)!.assigneeId).toBe('u-dev');
  });

  it('a valid resolve sets stage resolved and status Resolved; support can reopen', () => {
    const t = open();
    expect(lifecycle.setStage(user('u-support'), t.id, 'resolved', { resolution: RESOLUTION }).ok).toBe(true);
    const done = reports.getTicket(t.id)!;
    expect(done.status).toBe('Resolved');
    expect(done.stage).toBe('resolved');
    expect(lifecycle.setStage(user('u-dev'), t.id, 'assigned-dev').ok).toBe(false);
    expect(lifecycle.setStage(user('u-support'), t.id, 'assigned-qa').ok).toBe(true);
    const again = reports.getTicket(t.id)!;
    expect(again.status).toBe('In Progress');
    expect(again.reopenCount).toBe(done.reopenCount + 1);
    expect(again.resolution).toBeDefined();
  });

  it('the client view shows friendly text and no staff names', () => {
    const t = open();
    expect(lifecycle.setStage(user('u-support'), t.id, 'qa-in-progress', { assigneeId: 'u-dev-nina' }).ok).toBe(true);
    const org = reports.getTicket(t.id)!.organisationId;
    const client = auth.users.find((u) => u.role === 'client' && u.organisationId === org)!;
    const view = portal.getTicketFor(client, t.id) as ClientTicketView;
    const text = JSON.stringify(view);
    expect(text).toContain('Your ticket is with the QA team');
    expect(text).not.toContain('Nina Gomez');
    expect('stage' in view).toBe(false);
  });
});
