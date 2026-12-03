import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AiAssistantService, DIAG_PROMPT, GREETING, TICKET_QUESTION } from './ai-assistant.service';
import { ReportDraftStore } from './report-draft.store';
import { AuthSessionService } from './auth-session.service';
import { DemoSettingsService } from './demo-settings.service';
import { MockReportService } from './mock-report.service';
import { TicketLifecycleService } from './ticket-lifecycle.service';

describe('AiAssistantService (simulated)', () => {
  let bot: AiAssistantService;
  let reports: MockReportService;
  let auth: AuthSessionService;
  let lifecycle: TicketLifecycleService;

  const say = async (text: string): Promise<void> => {
    bot.send(text);
    await bot.idle();
  };
  const ask = async (text: string): Promise<void> => {
    bot.askStatus(text);
    await bot.idle();
  };
  const last = () => bot.messages()[bot.messages().length - 1];
  const lastStatus = () => bot.statusMessages()[bot.statusMessages().length - 1];

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    bot = TestBed.inject(AiAssistantService);
    reports = TestBed.inject(MockReportService);
    auth = TestBed.inject(AuthSessionService);
    lifecycle = TestBed.inject(TicketLifecycleService);
    reports.resetDemo();
    bot.start();
  });

  const NO_MATCH = 'Invoice sync fails with E-5521, nobody on the team can work';
  const MATCH = 'I am unable to log in, it says unauthorized';

  it('a KB match self-resolves without a diagnostics card or ticket', async () => {
    const before = reports.ticketCount();
    expect(bot.messages().map((m) => m.text)).toEqual([GREETING]);
    expect(bot.diagnosticsOpen()).toBe(false);
    await say(MATCH);
    expect(last().card?.type).toBe('solution');
    expect(bot.diagnosticsOpen()).toBe(false);
    await say('This fixed it');
    expect(last().text).toContain('Glad that helped.');
    expect(last().chips).toContain('Report another issue');
    expect(bot.messages().some((m) => m.card?.type === 'diagnostics')).toBe(false);
    expect(reports.ticketCount()).toBe(before);
    expect(reports.stats().ticketsAvoided).toBe(1);
  });

  it('no match, then No, thanks: no diagnostics and no ticket', async () => {
    const before = reports.ticketCount();
    await say(NO_MATCH);
    expect(last().text).toBe(TICKET_QUESTION);
    expect(last().chips).toEqual(['Yes, create a ticket', 'No, thanks']);
    await say('No, thanks');
    expect(last().text).toBe('No problem. You can describe another issue any time.');
    expect(last().chips).toContain('Report another issue');
    expect(bot.diagnosticsOpen()).toBe(false);
    expect(bot.messages().some((m) => m.card?.type === 'diagnostics')).toBe(false);
    expect(reports.ticketCount()).toBe(before);
  });

  it('a match, then Still not working, asks the yes/no question before any diagnostics', async () => {
    await say(MATCH);
    expect(last().card?.type).toBe('solution');
    await say('Still not working');
    expect(last().text).toBe(TICKET_QUESTION);
    expect(bot.diagnosticsOpen()).toBe(false);
    await say('yes');
    expect(last().card?.type).toBe('diagnostics');
    expect(bot.diagnosticsOpen()).toBe(true);
    bot.completeDiagnostics([]);
    await bot.idle();
    await say('No error message');
    expect(last().card?.type).toBe('draft');
    expect(bot.draft()?.description).toContain('Tried KB-');
    expect(bot.draft()?.description).toContain('did not fix');
    const before = reports.ticketCount();
    await say('Submit');
    expect(reports.ticketCount()).toBe(before + 1);
    expect(reports.tickets()[0].suggestedArticleIds.length).toBe(1);
  });

  it('no match, Yes, diagnostics card, draft, then Submit creates the ticket', async () => {
    const before = reports.ticketCount();
    await say(NO_MATCH);
    expect(last().text).toBe(TICKET_QUESTION);
    expect(bot.diagnosticsOpen()).toBe(false);
    await say('Yes, create a ticket');
    expect(last().text).toBe(DIAG_PROMPT);
    expect(last().card?.type).toBe('diagnostics');
    // Diagnostics are captured after consent; the draft and risk analysis must see them.
    const store = TestBed.inject(ReportDraftStore);
    const har = {
      id: 'h1',
      kind: 'har' as const,
      fileName: 'network.har',
      sizeBytes: 10,
      capturedAt: new Date().toISOString(),
      mimeType: 'application/json',
      meta: {},
      simulated: true,
    };
    store.setConsentAndAttachments({ screenshot: false, har: true }, [har]);
    bot.completeDiagnostics([har]);
    await bot.idle();
    expect(last().card?.type).toBe('draft');
    const d = bot.draft();
    expect(d?.attachmentCount).toBe(1);
    expect(['P1', 'P2']).toContain(d?.risk.priority);
    expect(d?.team).toBe('integrations');
    await say('Submit');
    expect(last().card?.type).toBe('created');
    expect(reports.ticketCount()).toBe(before + 1);
    const t = reports.tickets()[0];
    expect(t.team).toBe('integrations');
    expect(t.aiRisk?.score).toBeGreaterThanOrEqual(60);
    expect(t.etaAt).toBeTruthy();
    expect(t.conversation?.messages.length).toBeGreaterThan(2);
  });
  it('answers a status query with status and ETA', async () => {
    await ask('status of SR-2026-001');
    const card = lastStatus().card;
    expect(card?.type).toBe('status');
    expect(lastStatus().text).toContain('Open');
    expect(lastStatus().text).toContain('ETA');
    await ask('status of SR-2026-002');
    expect(lastStatus().text).toContain('could not find');
  });

  it('points status questions on the report chat to My reports', async () => {
    await say('status of SR-2026-001');
    expect(last().card?.type).toBe('openReports');
  });

  it('confirms a fix through the chat and resolves the ticket', async () => {
    const support = auth.users.find((u) => u.id === 'u-support')!;
    const dev = auth.users.find((u) => u.id === 'u-dev')!;
    expect(lifecycle.applyAction(support, 'SR-2026-001', { type: 'assign', developerId: dev.id }).ok).toBe(true);
    expect(lifecycle.applyAction(dev, 'SR-2026-001', { type: 'postFix', body: 'Cache cleared.' }).ok).toBe(true);
    await ask('when will SR-2026-001 be fixed?');
    expect(lastStatus().chips).toContain('Confirm fix');
    await ask('Confirm fix');
    expect(reports.getTicket('SR-2026-001')?.status).toBe('Resolved');
  });
});
