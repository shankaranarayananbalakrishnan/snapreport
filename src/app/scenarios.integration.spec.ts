import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';
import { DemoSettingsService } from './services/demo-settings.service';
import { MockReportService } from './services/mock-report.service';
import { SnapReportPanelService } from './services/snapreport-panel.service';

const WAIT_MS = 6000;
const TEST_TIMEOUT = 30000;
const NO_MATCH_TEXT = 'Invoice sync fails with E-5521, nobody on the team can work';

async function waitFor(fixture: ComponentFixture<unknown>, cond: () => boolean, ms = WAIT_MS): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    fixture.detectChanges();
    if (cond()) {
      return;
    }
    await new Promise((r) => setTimeout(r, 25));
    await fixture.whenStable();
  }
  fixture.detectChanges();
  throw new Error(`Timed out. URL=${TestBed.inject(Router).url}\n${fixture.nativeElement.textContent}`);
}

function buttonByText(root: ParentNode, text: string): HTMLElement {
  const el = Array.from(root.querySelectorAll<HTMLElement>('button, a')).find((b) =>
    b.textContent?.trim().includes(text),
  );
  if (!el) {
    throw new Error(`No button/link with text "${text}" at ${TestBed.inject(Router).url}`);
  }
  return el;
}

describe('SnapReport demo scenarios (chat assistant in the overlay panel)', () => {
  let fixture: ComponentFixture<App>;
  let root: HTMLElement;
  let router: Router;
  let reports: MockReportService;
  let panel: SnapReportPanelService;
  let navigateSpy: ReturnType<typeof vi.spyOn>;
  let navigateByUrlSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    reports = TestBed.inject(MockReportService);
    panel = TestBed.inject(SnapReportPanelService);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement;
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();
    navigateSpy = vi.spyOn(router, 'navigate');
    navigateByUrlSpy = vi.spyOn(router, 'navigateByUrl');
  });

  const aside = (): HTMLElement => root.querySelector<HTMLElement>('aside[role="dialog"]')!;
  const byLabel = (label: string): HTMLElement => {
    const el = root.querySelector<HTMLElement>(`[aria-label="${label}"]`);
    if (!el) {
      throw new Error(`No element with aria-label "${label}"`);
    }
    return el;
  };

  function expectStillOnDashboard(): void {
    expect(router.url).toBe('/dashboard');
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(navigateByUrlSpy).not.toHaveBeenCalled();
  }

  async function openPanel(): Promise<void> {
    root.querySelector<HTMLElement>('button[aria-label="Report a problem"]')!.click();
    await waitFor(fixture, () => !!aside());
  }

  /** Opens the panel, describes the issue, then ticks Screenshot and HAR and clicks Share and continue. */
  async function describeAndShare(text: string): Promise<void> {
    await openPanel();
    say(text);
    await agreeToTicket();
    await waitFor(fixture, () => aside().querySelectorAll('input[type="checkbox"]').length >= 2);
    const boxes = aside().querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    boxes[0].click();
    boxes[1].click();
    fixture.detectChanges();
    buttonByText(aside(), 'Share and continue').click();
    await waitFor(fixture, () => aside().textContent!.includes('Attached diagnostics'));
    expect(reports.tickets().length).toBeGreaterThan(0);
    expectStillOnDashboard();
  }

  async function describeAndWaitForCard(text: string): Promise<void> {
    await openPanel();
    say(text);
    await agreeToTicket();
    await waitFor(fixture, () => aside().querySelectorAll('input[type="checkbox"]').length >= 2);
  }

  function say(text: string): void {
    const ta = root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message the assistant"]')!;
    ta.value = text;
    ta.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    root.querySelector('form.composer')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  const chipBtn = (label: string): HTMLElement | undefined =>
    Array.from(root.querySelectorAll<HTMLElement>('.chips .chip')).find((c) => c.textContent!.trim() === label);

  /** Answers the "create a ticket?" question; clicks "Still not working" first when a KB card came up. */
  async function agreeToTicket(): Promise<void> {
    await waitFor(fixture, () => !!chipBtn('Yes, create a ticket') || !!chipBtn('Still not working'));
    if (chipBtn('Still not working')) {
      await chip('Still not working');
    }
    await chip('Yes, create a ticket');
  }
  async function chip(label: string): Promise<void> {
    await waitFor(fixture, () => !!chipBtn(label));
    chipBtn(label)!.click();
    fixture.detectChanges();
  }

  async function reachDraft(): Promise<void> {
    await describeAndShare(NO_MATCH_TEXT);
    await waitFor(fixture, () => !!root.querySelector('article[aria-label="Ticket draft"]'));
  }

  async function openMyReportsTab(): Promise<void> {
    await openPanel();
    const tab = Array.from(aside().querySelectorAll<HTMLElement>('.tab')).find((t) =>
      t.textContent!.includes('My reports'),
    )!;
    tab.click();
    await waitFor(fixture, () => !!root.querySelector('sr-my-reports'));
  }

  it(
    'Scenario 1: chat login issue -> KB card -> "This fixed it" -> self-resolved, no ticket',
    async () => {
      const before = reports.tickets().length;
      await openPanel();
      say('I am unable to log in.');
      await waitFor(fixture, () => !!root.querySelector('sr-assistant-chat article.card'));
      expect(root.querySelector('sr-assistant-chat')!.textContent).toContain('AI assistant');

      await chip('This fixed it');
      await waitFor(fixture, () => aside().textContent!.includes('No ticket was created'));

      expect(reports.tickets().length).toBe(before);
      expect(reports.stats().ticketsAvoided).toBe(1);
      expectStillOnDashboard();
    },
    TEST_TIMEOUT,
  );

  it(
    'Scenario 2: E-5521 -> clarifying chips -> drafted ticket card -> Submit -> ticket ID -> My reports',
    async () => {
      await reachDraft();
      const draft = root.querySelector('article[aria-label="Ticket draft"]')!;
      expect(draft.textContent).toMatch(/P[1-4]/);
      expect(draft.textContent).toContain('Team');
      expect(draft.textContent).toContain('Target ETA');

      await chip('Submit');
      await waitFor(fixture, () => aside().textContent!.includes('SR-2026-004'));
      expect(aside().textContent).toMatch(/Ticket SR-2026-004 created/);
      expect(reports.tickets().some((t) => t.id === 'SR-2026-004')).toBe(true);

      // Minimise and restore keep the conversation.
      byLabel('Minimise SnapReport').click();
      await waitFor(fixture, () => panel.state() === 'minimised');
      root.querySelector<HTMLElement>('app-panel-pill button')!.click();
      await waitFor(fixture, () => panel.state() === 'open');
      expect(aside().textContent).toContain('SR-2026-004');

      const tab = Array.from(aside().querySelectorAll<HTMLElement>('.tab')).find((t) =>
        t.textContent!.includes('My reports'),
      )!;
      tab.click();
      await waitFor(fixture, () => !!root.querySelector('sr-my-reports li.card'));
      expect(root.querySelector('sr-my-reports')!.textContent).toContain('SR-2026-004');

      expectStillOnDashboard();
    },
    TEST_TIMEOUT,
  );

  it('close with a ticket draft asks for confirmation; Keep editing preserves it, Discard closes', async () => {
    await reachDraft();

    byLabel('Close SnapReport').click();
    await waitFor(fixture, () => !!root.querySelector('sr-panel-close-confirm'));
    buttonByText(root, 'Keep editing').click();
    await waitFor(fixture, () => !root.querySelector('sr-panel-close-confirm'));
    expect(root.querySelector('article[aria-label="Ticket draft"]')).not.toBeNull();

    byLabel('Close SnapReport').click();
    await waitFor(fixture, () => !!root.querySelector('sr-panel-close-confirm'));
    buttonByText(root, 'Discard and close').click();
    await waitFor(fixture, () => panel.state() === 'closed');
    expect(root.querySelector('aside[role="dialog"]')).toBeNull();
    expectStillOnDashboard();
  }, TEST_TIMEOUT);

  it('opens with one describe prompt and the composer: no diagnostics card and no chips', async () => {
    await openPanel();
    expect(root.querySelector('sr-assistant-chat')).not.toBeNull();
    expect(aside().textContent).toContain('Hi, what problem are you running into? Describe it in your own words.');
    expect(aside().querySelectorAll('input[type="checkbox"]').length).toBe(0);
    expect(root.querySelector('sr-consent-step')).toBeNull();
    expect(root.querySelectorAll('.chips .chip').length).toBe(0);
    const ta = root.querySelector('textarea[aria-label="Message the assistant"]');
    expect(ta).not.toBeNull();
    await waitFor(fixture, () => document.activeElement === ta);
    expectStillOnDashboard();
  });

  it('after the description the bot offers the diagnostics card with Share and continue and Skip', async () => {
    await describeAndWaitForCard('The legal hold export fails every time');
    expect(aside().textContent).toContain('Thanks. Attaching diagnostics helps the support team fix this faster.');
    expect(aside().querySelectorAll('input[type="checkbox"]').length).toBe(3);
    expect(aside().textContent).toContain('Upload image');
    buttonByText(aside(), 'Share and continue');
    buttonByText(aside(), 'Skip').click();
    await waitFor(fixture, () => aside().textContent!.includes('No diagnostics attached'));
    await waitFor(fixture, () => aside().textContent!.includes('Any error message'));
    expect(aside().querySelectorAll('input[type="checkbox"]').length).toBe(0);
    expectStillOnDashboard();
  }, TEST_TIMEOUT);

  it('Share and continue captures the selection and shows Attached diagnostics', async () => {
    await describeAndWaitForCard('The legal hold export fails every time');
    aside().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].click();
    fixture.detectChanges();
    buttonByText(aside(), 'Share and continue').click();
    await waitFor(fixture, () => aside().textContent!.includes('Attached diagnostics'));
    await waitFor(fixture, () => aside().textContent!.includes('Any error message'));
    expect(aside().querySelectorAll('input[type="checkbox"]').length).toBe(0);
    expectStillOnDashboard();
  }, TEST_TIMEOUT);

  it('status questions on the New report tab get an Open My reports hint', async () => {
    await openPanel();
    say('status of SR-2026-001');
    await waitFor(fixture, () => !!Array.from(aside().querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Open My reports'));
    buttonByText(aside(), 'Open My reports').click();
    await waitFor(fixture, () => !!root.querySelector('sr-my-reports'));
    expectStillOnDashboard();
  });

  it('the redaction preview is collapsed behind "What will be shared"', async () => {
    await describeAndWaitForCard('The legal hold export fails every time');
    expect(aside().textContent).not.toContain('What will be shared');
    aside().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[0].click();
    aside().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].click();
    fixture.detectChanges();
    expect(aside().textContent).not.toContain('Redacted');
    buttonByText(aside(), 'What will be shared').click();
    fixture.detectChanges();
    expect(aside().textContent).toContain('Redacted');
    expectStillOnDashboard();
  });
  it('created ticket shows AI priority, team and ETA but no requested-priority wording', async () => {
    await reachDraft();
    await chip('Submit');
    await waitFor(fixture, () => aside().textContent!.includes('SR-2026-004'));
    const text = root.querySelector('sr-assistant-chat')!.textContent!;
    expect(text).toMatch(/Ticket SR-2026-004 created/);
    expect(text).toContain('Target ETA');
    expect(text).not.toMatch(/requested priority/i);
    expectStillOnDashboard();
  }, TEST_TIMEOUT);

  it('My reports tab is organisation-scoped as a card list', async () => {
    await openMyReportsTab();
    await waitFor(fixture, () => aside().textContent!.includes('SR-2026-001'));
    const list = root.querySelector('sr-my-reports')!;
    const text = list.textContent!;
    expect(text).toContain('SR-2026-003');
    expect(text).not.toContain('SR-2026-002');
    expect(list.querySelector('table')).toBeNull();
    expect(list.querySelectorAll('li.card').length).toBeGreaterThan(0);
    expectStillOnDashboard();
  });

  it('ticket details in the panel hide internal notes and priority override', async () => {
    await openMyReportsTab();
    await waitFor(fixture, () => aside().textContent!.includes('SR-2026-001'));
    root.querySelector<HTMLElement>('sr-my-reports button[aria-label="View report SR-2026-001"]')!.click();
    await waitFor(fixture, () => !!root.querySelector('sr-ticket-details'));
    const text = root.querySelector('sr-ticket-details')!.textContent!;
    expect(text).toContain('SR-2026-001');
    expect(text).not.toMatch(/internal notes/i);
    expect(text).not.toMatch(/override/i);
    expectStillOnDashboard();
  });

  it('removed /snapreport routes and unknown routes render content', async () => {
    for (const url of ['/snapreport/report', '/snapreport/reports/NOPE', '/nowhere']) {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(root.textContent!.trim().length, url).toBeGreaterThan(0);
    }
  });
});
