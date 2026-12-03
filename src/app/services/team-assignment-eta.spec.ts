import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { PortalUser } from '../models/auth.model';
import { ReportDraft } from '../models/report.model';
import { ClientTicketView, StaffTicketView } from '../models/ticket-portal.model';
import { TEAMS } from '../models/ticket.model';
import { buildTimeline } from '../shared/comment-timeline.component';
import { AuthSessionService } from './auth-session.service';
import { DemoSettingsService } from './demo-settings.service';
import { MockReportService } from './mock-report.service';
import { RiskAnalysisService } from './risk-analysis.service';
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

describe('team assignment and manual ETA', () => {
  let auth: AuthSessionService;
  let reports: MockReportService;
  let portal: TicketPortalService;
  let id: string;
  const user = (uid: string): PortalUser => auth.users.find((u) => u.id === uid)!;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    auth = TestBed.inject(AuthSessionService);
    reports = TestBed.inject(MockReportService);
    portal = TestBed.inject(TicketPortalService);
    const analysis = TestBed.inject(RiskAnalysisService).analyse({ description: 'Something is broken.' });
    const t = await firstValueFrom(
      reports.createTicket(
        { subject: 'Team test', description: 'Something is broken.', priority: 'High', category: 'Data' },
        DRAFT,
        { aiRisk: analysis.risk, etaHours: analysis.etaHours, etaAt: analysis.etaAt },
      ),
    );
    id = t.id;
  });

  it('has QA and Deployment teams, each with at least one member', () => {
    expect(TEAMS.map((t) => t.name)).toEqual(expect.arrayContaining(['QA', 'Deployment']));
    for (const t of TEAMS) {
      expect(portal.membersOf(t.id).length).toBeGreaterThan(0);
    }
    expect(portal.membersOf('qa').map((u) => u.name)).toContain('Nina Gomez');
  });

  it('suggests QA and Deployment teams', () => {
    const risk = TestBed.inject(RiskAnalysisService);
    expect(risk.suggestTeam('Regression found while testing the form')).toBe('qa');
    expect(risk.suggestTeam('Broke after the release of the new version')).toBe('deployment');
  });

  it('client view shows the team, never the developer', () => {
    const support = user('u-support');
    expect(portal.assignTeamAndAssignee(support, id, 'qa', 'u-dev-nina').ok).toBe(true);
    const cv = portal.getTicketFor(user('u-client-a'), id) as ClientTicketView;
    expect(cv.teamName).toBe('QA');
    expect(JSON.stringify(cv)).not.toContain('Nina Gomez');
    expect('assigneeName' in cv).toBe(false);
    expect('assigneeId' in cv).toBe(false);
    const sv = portal.getTicketFor(support, id) as StaffTicketView;
    expect(sv.assigneeName).toBe('Nina Gomez');
    expect(sv.status).toBe('In Progress');
    expect(sv.statusHistory.at(-1)?.status).toBe('In Progress');
    expect(cv.comments.at(-1)?.body).toBe('Assigned to QA');
    expect(sv.internalNotes.at(-1)?.body).toContain('Nina Gomez');
  });

  it('shows the triage team when no team is set', () => {
    const cv = portal.getTicketFor(user('u-client-a'), id) as ClientTicketView;
    expect(cv.teamName).toBe('Support team (triage)');
  });

  it('rejects an assignee outside the chosen team', () => {
    expect(portal.assignTeamAndAssignee(user('u-support'), id, 'qa', 'u-dev').ok).toBe(false);
  });

  it('client timeline labels developer posts with the team', () => {
    const dev = user('u-dev');
    const entries = buildTimeline(
      [{ id: 'c1', authorId: dev.id, authorName: dev.name, authorRole: 'developer', at: new Date().toISOString(), kind: 'fix', body: 'Fixed' }],
      [],
      false,
      'Platform Engineering',
    );
    expect(entries[0].author).toBe('Platform Engineering');
  });

  it('persists a manual ETA, shows it to the client, and survives a priority change', () => {
    const support = user('u-support');
    const eta = new Date(Date.now() + 4 * 3600000).toISOString();
    expect(portal.setEta(support, id, eta, 'Waiting on a patch').ok).toBe(true);
    const cv = portal.getTicketFor(user('u-client-a'), id) as ClientTicketView;
    expect(cv.etaAt).toBe(eta);
    expect(cv.etaSource).toBe('manual');
    expect(cv.comments.at(-1)?.body).toMatch(/^ETA updated to .* by Exterro Support$/);
    const sv = portal.getTicketFor(support, id) as StaffTicketView;
    expect(sv.etaSetBy?.userId).toBe('u-support');
    expect(sv.etaSetAt).toBeTruthy();

    expect(portal.overrideAiPriority(support, id, 'P1', 'urgent').ok).toBe(true);
    expect(reports.getTicket(id)?.etaAt).toBe(eta);
    expect(portal.overrideAiPriority(support, id, 'P2', 'again', true).ok).toBe(true);
    expect(reports.getTicket(id)?.etaSource).toBe('sla');
  });

  it('does not let clients or unassigned developers set the ETA', () => {
    const eta = new Date().toISOString();
    expect(portal.setEta(user('u-client-a'), id, eta).ok).toBe(false);
    expect(portal.setEta(user('u-dev'), id, eta).ok).toBe(false);
    expect(portal.setEta(user('u-support'), id, 'nope').ok).toBe(false);
  });
});
