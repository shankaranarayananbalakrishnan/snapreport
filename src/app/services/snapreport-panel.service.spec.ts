import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AiAssistantService } from './ai-assistant.service';
import { DemoSettingsService } from './demo-settings.service';
import { ReportDraftStore } from './report-draft.store';
import { SnapReportPanelService } from './snapreport-panel.service';

describe('SnapReportPanelService (chat-first)', () => {
  let panel: SnapReportPanelService;
  let store: ReportDraftStore;
  let ai: AiAssistantService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    TestBed.inject(DemoSettingsService).setFastMode(true);
    panel = TestBed.inject(SnapReportPanelService);
    store = TestBed.inject(ReportDraftStore);
    ai = TestBed.inject(AiAssistantService);
  });

  it('opens directly in report mode with one greeting, no chips and no diagnostics card', () => {
    panel.open();
    expect(panel.state()).toBe('open');
    expect(panel.flowStep()).toBe('chat');
    expect(ai.messages().length).toBe(1);
    const first = ai.messages()[0];
    expect(first.from).toBe('bot');
    expect(first.text).toBe('Hi, what problem are you running into? Describe it in your own words.');
    expect(first.chips).toBeUndefined();
    expect(first.card).toBeUndefined();
    expect(ai.diagnosticsOpen()).toBe(false);
  });

  it('minimises and restores without losing the conversation', () => {
    panel.open();
    const count = ai.messages().length;
    panel.minimise();
    expect(panel.state()).toBe('minimised');
    panel.open();
    expect(panel.state()).toBe('open');
    expect(ai.messages().length).toBe(count);
  });

  it('closes at once without a draft', () => {
    panel.open();
    panel.requestClose();
    expect(panel.state()).toBe('closed');
  });

  it('asks for confirmation when attachments exist, and discards only on confirm', () => {
    panel.open();
    store.setConsentAndAttachments({ screenshot: true, har: false }, [
      {
        id: 'a1',
        kind: 'screenshot',
        fileName: 's.png',
        sizeBytes: 10,
        capturedAt: new Date().toISOString(),
        mimeType: 'image/png',
        meta: {},
        simulated: true,
      },
    ]);
    panel.requestClose();
    expect(panel.state()).toBe('open');
    expect(panel.confirmingClose()).toBe(true);

    panel.cancelClose();
    expect(panel.confirmingClose()).toBe(false);

    panel.requestClose();
    let cancelled = false;
    panel.registerCancel(() => (cancelled = true));
    panel.confirmClose();
    expect(panel.state()).toBe('closed');
    expect(store.draft().consent).toBeNull();
    expect(cancelled).toBe(true);
  });

  it('forceClose skips confirmation', () => {
    panel.open();
    panel.registerDirty('ticket-form', true);
    expect(panel.hasDraftInProgress()).toBe(true);
    panel.forceClose();
    expect(panel.state()).toBe('closed');
    expect(panel.hasDraftInProgress()).toBe(false);
  });

  it('always allows entering the chat', () => {
    panel.open();
    expect(panel.canEnter('chat')).toEqual({ ok: true });
    panel.goTo('chat');
    expect(panel.flowStep()).toBe('chat');
  });

  it('offers diagnostics after the description, and Skip continues without them', async () => {
    panel.open();
    ai.send('The legal hold export fails every time');
    await ai.idle();
    expect(ai.diagnosticsOpen()).toBe(false);
    ai.send('Yes, create a ticket');
    await ai.idle();
    expect(ai.diagnosticsOpen()).toBe(true);
    expect(ai.messages().at(-1)?.text).toBe('Thanks. Attaching diagnostics helps the support team fix this faster.');
    expect(ai.messages().at(-1)?.card?.type).toBe('diagnostics');
    ai.completeDiagnostics([]);
    await ai.idle();
    expect(ai.diagnosticsOpen()).toBe(false);
    expect(ai.messages().some((m) => m.text === 'No diagnostics attached.')).toBe(true);
    expect(ai.messages().at(-1)?.text).toContain('Any error message');
  });

  it('status intents on the New report tab get a hint, and are answered in the My reports thread', async () => {
    panel.open();
    ai.send('status of SR-2026-001');
    await ai.idle();
    expect(ai.messages().at(-1)?.card?.type).toBe('openReports');
    expect(ai.diagnosticsOpen()).toBe(false);

    panel.askAssistant('status of SR-2026-001');
    await ai.idle();
    expect(ai.statusMessages().length).toBe(2);
    expect(ai.messages().length).toBe(3);
    expect(panel.tab()).toBe('report');
  });
  it('keeps separate state per tab and shows a report', () => {
    panel.open();
    panel.showReport('TKT-9');
    expect(panel.tab()).toBe('reports');
    expect(panel.reportsView()).toEqual({ step: 'details', ticketId: 'TKT-9' });
    expect(panel.canGoBack()).toBe(true);

    panel.back();
    expect(panel.reportsView()).toEqual({ step: 'list' });

    panel.switchTab('report');
    expect(panel.flowStep()).toBe('chat');
  });

  it('pill label reflects typing and capture progress', () => {
    panel.open();
    panel.setCapturePercent(40);
    expect(panel.pill().label).toBe('Capturing... 40%');
    expect(panel.pill().busy).toBe(true);
    panel.setCapturePercent(null);
    expect(panel.pill().label).toBe('Assistant');
  });
});
