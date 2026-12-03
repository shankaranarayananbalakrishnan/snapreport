import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PortalUser } from '../models/auth.model';
import { ResolutionInput } from '../models/ticket-portal.model';
import { ClientTicketView } from '../models/ticket-portal.model';
import { AuthSessionService } from './auth-session.service';
import { DemoSettingsService } from './demo-settings.service';
import { KbCurationService } from './kb-curation.service';
import { MockKbAgent } from './mock-kb-agent';
import { MockReportService } from './mock-report.service';
import { TicketLifecycleService } from './ticket-lifecycle.service';
import { TicketPortalService } from './ticket-portal.service';

const VALID: ResolutionInput = {
  rca: 'The token cache was never invalidated after rotation.',
  rootCauseCategory: 'Code defect',
  fix: 'Invalidate the token cache on rotation and retry the sync.',
  filesChanged: ['src/auth/TokenCache.cs'],
  fixVersion: '4.2.1',
  prLink: 'https://git.example.com/pr/1',
  preventive: 'Add a cache invalidation test.',
  notifyClient: true,
};

describe('staff resolution report', () => {
  let auth: AuthSessionService;
  let reports: MockReportService;
  let lifecycle: TicketLifecycleService;
  let portal: TicketPortalService;
  let curation: KbCurationService;
  const user = (id: string): PortalUser => auth.users.find((u) => u.id === id)!;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    auth = TestBed.inject(AuthSessionService);
    reports = TestBed.inject(MockReportService);
    lifecycle = TestBed.inject(TicketLifecycleService);
    portal = TestBed.inject(TicketPortalService);
    curation = TestBed.inject(KbCurationService);
  });

  const open = () => reports.tickets().find((t) => t.status === 'In Progress' || t.status === 'Open')!;

  it('blocks a resolve without an RCA', () => {
    const t = open();
    const res = lifecycle.applyAction(user('u-support'), t.id, { type: 'resolve', input: { ...VALID, rca: '  ' } });
    expect(res.ok).toBe(false);
    expect(reports.getTicket(t.id)!.status).toBe(t.status);
    expect(reports.getTicket(t.id)!.resolution).toBeUndefined();
  });

  it('blocks Code defect without files', () => {
    const t = open();
    const res = lifecycle.applyAction(user('u-support'), t.id, {
      type: 'resolve',
      input: { ...VALID, filesChanged: [' '] },
    });
    expect(res.ok).toBe(false);
  });

  it('with confirmation: Waiting for Customer plus a public fix comment', () => {
    const t = open();
    expect(lifecycle.applyAction(user('u-support'), t.id, { type: 'resolve', input: VALID }).ok).toBe(true);
    const after = reports.getTicket(t.id)!;
    expect(after.status).toBe('Waiting for Customer');
    expect(after.resolution?.rca).toBe(VALID.rca);
    const fix = after.comments.filter((c) => c.kind === 'fix').pop()!;
    expect(fix.body).toContain(VALID.fix);
    expect(fix.body).toContain('4.2.1');
  });

  it('without confirmation: Resolved and a KB case, with no files in the draft', () => {
    const t = open();
    const input = { ...VALID, notifyClient: false };
    expect(lifecycle.applyAction(user('u-support'), t.id, { type: 'resolve', input }).ok).toBe(true);
    const after = reports.getTicket(t.id)!;
    expect(after.status).toBe('Resolved');
    expect(after.closure?.reason).toBe('resolved-by-staff');
    expect(curation.caseForTicket(t.id)).toBeTruthy();
    const draft = TestBed.inject(MockKbAgent).draft(after);
    expect(JSON.stringify(draft)).not.toContain('TokenCache.cs');
    expect(draft.workaround[0]).toContain('Invalidate the token cache');
    expect(draft.affectedVersion).toContain('4.2.1');
  });

  it('client projection hides RCA, files, PR and preventive actions', () => {
    const t = open();
    lifecycle.applyAction(user('u-support'), t.id, { type: 'resolve', input: VALID });
    const view = portal.getTicketFor(user('u-client-a'), t.id) ?? portal.getTicketFor(
      user('u-client-b'),
      t.id,
    );
    const json = JSON.stringify(view);
    expect((view as ClientTicketView).resolution?.fixVersion).toBe('4.2.1');
    for (const secret of [VALID.rca, 'TokenCache.cs', 'git.example.com', VALID.preventive!]) {
      expect(json).not.toContain(secret);
    }
  });

  it('seed SR-2026-003 has a resolution and old tickets without one load', () => {
    expect(reports.getTicket('SR-2026-003')?.resolution?.rootCauseCategory).toBeTruthy();
    expect(reports.tickets().some((t) => !t.resolution)).toBe(true);
  });
});
